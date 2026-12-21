import { classifyCalibration, reviewWithSM2 } from "./sm2";
import type {
  AttemptRecord,
  CalibrationQuadrant,
  Grade,
  GradingResult,
  MisconceptionItem,
  QuestionDepth,
  StudentConfidence,
  StudyConcept,
} from "./types";

export interface ApplyReviewInput {
  concept: StudyConcept;
  question: string;
  depthTier: QuestionDepth;
  studentAnswer: string;
  studentConfidence: StudentConfidence;
  grading: GradingResult;
  overrideGrade?: Grade;
  overrideReason?: string;
  wasRepaired?: boolean;
  initialGradeBeforeRepair?: Grade;
  resolvedMisconceptions?: string[];
  now?: Date;
}

export function mergeMisconceptions(
  existing: MisconceptionItem[],
  incoming: MisconceptionItem[]
): MisconceptionItem[] {
  const byKey = new Map<string, MisconceptionItem>();
  for (const item of existing) {
    byKey.set(item.label.trim().toLowerCase(), item);
  }
  for (const item of incoming) {
    const key = item.label.trim().toLowerCase();
    if (key) {
      byKey.set(key, item);
    }
  }
  return Array.from(byKey.values());
}

export function applyReviewToConcept(input: ApplyReviewInput): StudyConcept {
  const now = input.now ?? new Date();
  const finalGrade: Grade = input.overrideGrade ?? input.grading.grade;
  const wasOverridden = finalGrade !== input.grading.grade;
  const calibration = classifyCalibration(input.studentConfidence, finalGrade);

  const updatedSchedule = reviewWithSM2(input.concept.schedule, finalGrade, now, {
    studentConfidence: input.studentConfidence,
  });

  const attempt: AttemptRecord = {
    id: `att-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now.toISOString(),
    question: input.question,
    depthTier: input.depthTier,
    studentAnswer: input.studentAnswer,
    studentConfidence: input.studentConfidence,
    calibrationQuadrant: calibration.quadrant,
    calibrationGap: calibration.gap,
    blindSpotAdjusted: calibration.isBlindSpot,
    aiGrade: input.grading.grade,
    finalGrade,
    wasOverridden,
    overrideReason: wasOverridden ? input.overrideReason : undefined,
    wasRepaired: input.wasRepaired,
    initialGradeBeforeRepair: input.initialGradeBeforeRepair,
    resolvedMisconceptions: input.resolvedMisconceptions,
    confidence: input.grading.confidence,
    evidenceChecks: input.grading.evidenceChecks,
    misconceptions: input.grading.misconceptions,
    feedbackSummary: input.grading.feedbackSummary,
    mode: input.grading.mode,
  };

  // If the student achieved high mastery (>=4) with no new misconceptions, keep past
  // misconceptions in historical attempts for analytics, while clearing resolved items
  // from active misconception targeting.
  const updatedPastMisconceptions =
    finalGrade >= 4 && input.grading.misconceptions.length === 0
      ? input.concept.pastMisconceptions.slice(1)
      : mergeMisconceptions(
          input.concept.pastMisconceptions,
          input.grading.misconceptions
        ).slice(-4);

  return {
    ...input.concept,
    schedule: updatedSchedule,
    pastMisconceptions: updatedPastMisconceptions,
    attempts: [...input.concept.attempts, attempt],
  };
}

export interface RecurringMisconceptionStat {
  label: string;
  count: number;
  correction: string;
  explanation: string;
  conceptIds: string[];
  conceptTitles: string[];
  lastSeenAt: string;
}

export function getRecurringMisconceptions(
  concepts: StudyConcept[]
): RecurringMisconceptionStat[] {
  const map = new Map<string, RecurringMisconceptionStat>();

  for (const concept of concepts) {
    if (concept.attempts.length > 0) {
      for (const attempt of concept.attempts) {
        for (const m of attempt.misconceptions) {
          const key = m.label.trim().toLowerCase();
          if (!key) continue;
          const existing = map.get(key);
          if (!existing) {
            map.set(key, {
              label: m.label,
              count: 1,
              correction: m.correction,
              explanation: m.explanation,
              conceptIds: [concept.id],
              conceptTitles: [concept.title],
              lastSeenAt: attempt.timestamp,
            });
          } else {
            existing.count += 1;
            if (!existing.conceptIds.includes(concept.id)) {
              existing.conceptIds.push(concept.id);
              existing.conceptTitles.push(concept.title);
            }
            if (attempt.timestamp > existing.lastSeenAt) {
              existing.lastSeenAt = attempt.timestamp;
              existing.correction = m.correction;
              existing.explanation = m.explanation;
            }
          }
        }
      }
    } else {
      for (const m of concept.pastMisconceptions) {
        const key = m.label.trim().toLowerCase();
        if (!key) continue;
        if (!map.has(key)) {
          map.set(key, {
            label: m.label,
            count: 1,
            correction: m.correction,
            explanation: m.explanation,
            conceptIds: [concept.id],
            conceptTitles: [concept.title],
            lastSeenAt: concept.createdAt,
          });
        }
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return b.lastSeenAt.localeCompare(a.lastSeenAt);
  });
}

export interface BlindSpotConceptSummary {
  conceptId: string;
  conceptTitle: string;
  studentConfidence: StudentConfidence;
  finalGrade: Grade;
  timestamp: string;
}

export interface CalibrationMatrixStats {
  totalAttempts: number;
  counts: Record<CalibrationQuadrant, number>;
  blindSpotCount: number;
  averageGap: number;
  blindSpotConcepts: BlindSpotConceptSummary[];
}

export function getCalibrationStats(
  concepts: StudyConcept[]
): CalibrationMatrixStats {
  const counts: Record<CalibrationQuadrant, number> = {
    mastered: 0,
    blind_spot: 0,
    underconfident: 0,
    needs_work: 0,
  };
  let totalAttempts = 0;
  let gapSum = 0;
  const blindSpotConcepts: BlindSpotConceptSummary[] = [];

  for (const concept of concepts) {
    for (const attempt of concept.attempts) {
      totalAttempts += 1;
      counts[attempt.calibrationQuadrant] += 1;
      gapSum += attempt.calibrationGap;
      if (attempt.calibrationQuadrant === "blind_spot") {
        blindSpotConcepts.push({
          conceptId: concept.id,
          conceptTitle: concept.title,
          studentConfidence: attempt.studentConfidence,
          finalGrade: attempt.finalGrade,
          timestamp: attempt.timestamp,
        });
      }
    }
  }

  blindSpotConcepts.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return {
    totalAttempts,
    counts,
    blindSpotCount: counts.blind_spot,
    averageGap:
      totalAttempts > 0 ? Math.round((gapSum / totalAttempts) * 100) / 100 : 0,
    blindSpotConcepts,
  };
}
