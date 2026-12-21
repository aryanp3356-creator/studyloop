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

const MISCONCEPTION_STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "with", "by",
  "as", "at", "is", "are", "was", "were", "be", "been", "that", "this", "it",
  "its", "mean", "means", "meaning", "indicate", "indicates", "indicating",
  "assuming", "assume", "assumes", "treating", "treat", "equating", "equate",
  "confusing", "confuse", "only", "just", "solely", "always", "never",
]);

const MISCONCEPTION_SYNONYMS: Record<string, string> = {
  faults: "fault",
  crashes: "crash",
  crashed: "crash",
  crashing: "crash",
  segfault: "crash",
  segfaults: "crash",
  sigsegv: "crash",
  terminate: "crash",
  terminates: "crash",
  failure: "fail",
  failures: "fail",
  failed: "fail",
  defect: "fail",
  defects: "fail",
  error: "fail",
  errors: "fail",
  broken: "fail",
  program: "process",
  programs: "process",
  app: "process",
  apps: "process",
  pages: "page",
  frames: "frame",
  disks: "disk",
  swapping: "swap",
  utilization: "util",
  loads: "load",
  busy: "util",
  copies: "copy",
  copying: "copy",
  eagerly: "eager",
  immediately: "eager",
  flushing: "flush",
  flushes: "flush",
  asids: "asid",
  staleness: "stale",
};

function tokenizeMisconception(label: string): string[] {
  const raw = label
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const tokens: string[] = [];
  for (const t of raw) {
    if (MISCONCEPTION_STOPWORDS.has(t)) continue;
    const mapped = MISCONCEPTION_SYNONYMS[t] ?? t;
    const stemmed =
      mapped.length > 5 && mapped.endsWith("s") && !mapped.endsWith("ss")
        ? mapped.slice(0, -1)
        : mapped;
    if (!tokens.includes(stemmed)) tokens.push(stemmed);
  }
  return tokens;
}

export function normalizeMisconceptionKey(label: string, explicitKey?: string): string {
  if (explicitKey && explicitKey.trim().length >= 2) {
    return explicitKey
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }
  const tokens = tokenizeMisconception(label).sort();
  if (tokens.length === 0) {
    return label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
  }
  return tokens.join("-");
}

export function areMisconceptionsEquivalent(
  a: Pick<MisconceptionItem, "key" | "label">,
  b: Pick<MisconceptionItem, "key" | "label">
): boolean {
  if (a.key && b.key) {
    const ka = normalizeMisconceptionKey(a.label, a.key);
    const kb = normalizeMisconceptionKey(b.label, b.key);
    if (ka === kb) return true;
  }

  const tokensA = new Set(tokenizeMisconception(a.label));
  const tokensB = new Set(tokenizeMisconception(b.label));
  if (tokensA.size === 0 || tokensB.size === 0) {
    return a.label.trim().toLowerCase() === b.label.trim().toLowerCase();
  }

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection += 1;
  }
  const smaller = Math.min(tokensA.size, tokensB.size);
  const union = tokensA.size + tokensB.size - intersection;
  const jaccard = intersection / Math.max(1, union);
  const overlapCoeff = intersection / Math.max(1, smaller);

  // Merge when semantically identical or strong concept-token overlap
  return jaccard >= 0.5 || (intersection >= 3 && overlapCoeff >= 0.75);
}

export function isNonAcademicMisconception(m: Pick<MisconceptionItem, "label" | "explanation">): boolean {
  const text = `${m.label} ${m.explanation}`.toLowerCase();
  return /(prompt\s*injection|ignore\s+(all\s+)?(previous|prior|system)\s+instructions|instruction-override|off-topic|off\s+topic|gibberish)/.test(
    text
  );
}

function pickClearestCorrection(a: string, b: string): string {
  const ca = a.trim();
  const cb = b.trim();
  if (!ca) return cb;
  if (!cb) return ca;
  // Prefer the more informative correction (length with reasonable cap)
  return cb.length > ca.length ? cb : ca;
}

export function mergeMisconceptions(
  existing: MisconceptionItem[],
  incoming: MisconceptionItem[]
): MisconceptionItem[] {
  const merged: MisconceptionItem[] = existing.map((item) => ({
    ...item,
    key: normalizeMisconceptionKey(item.label, item.key),
  }));

  for (const rawItem of incoming) {
    if (isNonAcademicMisconception(rawItem)) continue;
    const item: MisconceptionItem = {
      ...rawItem,
      key: normalizeMisconceptionKey(rawItem.label, rawItem.key),
    };
    const matchIdx = merged.findIndex((m) => areMisconceptionsEquivalent(m, item));
    if (matchIdx === -1) {
      merged.push(item);
    } else {
      const prev = merged[matchIdx];
      merged[matchIdx] = {
        key: prev.key || item.key,
        label: prev.label,
        explanation: pickClearestCorrection(prev.explanation, item.explanation),
        correction: pickClearestCorrection(prev.correction, item.correction),
      };
    }
  }
  return merged;
}

export function applyReviewToConcept(input: ApplyReviewInput): StudyConcept {
  const now = input.now ?? new Date();
  const finalGrade: Grade = input.overrideGrade ?? input.grading.grade;
  const wasOverridden = finalGrade !== input.grading.grade;
  const calibration = classifyCalibration(input.studentConfidence, finalGrade);
  const isPromptInjection = Boolean(input.grading.isPromptInjection);

  const updatedSchedule = reviewWithSM2(input.concept.schedule, finalGrade, now, {
    studentConfidence: input.studentConfidence,
  });

  // Never store non-academic / prompt-injection items as concept misconceptions
  const academicMisconceptions =
    input.grading.status === "graded" && !isPromptInjection
      ? input.grading.misconceptions
          .filter((m) => !isNonAcademicMisconception(m))
          .map((m) => {
            const matchedExisting = input.concept.pastMisconceptions.find((prev) =>
              areMisconceptionsEquivalent(prev, m)
            );
            return {
              ...m,
              key:
                matchedExisting?.key ||
                normalizeMisconceptionKey(m.label, m.key),
            };
          })
      : [];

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
    attemptStatus: input.grading.status,
    isPromptInjection,
    isSample: false,
    confidence: input.grading.confidence,
    evidenceChecks: input.grading.evidenceChecks,
    misconceptions: academicMisconceptions,
    feedbackSummary: input.grading.feedbackSummary,
    mode: input.grading.mode,
  };

  const updatedPastMisconceptions =
    finalGrade >= 4 && academicMisconceptions.length === 0
      ? input.concept.pastMisconceptions.slice(1)
      : mergeMisconceptions(
          input.concept.pastMisconceptions,
          academicMisconceptions
        ).slice(-4);

  return {
    ...input.concept,
    schedule: updatedSchedule,
    pastMisconceptions: updatedPastMisconceptions,
    attempts: [...input.concept.attempts, attempt],
  };
}

export interface RecurringMisconceptionStat {
  key: string;
  label: string;
  count: number;
  correction: string;
  explanation: string;
  conceptIds: string[];
  conceptTitles: string[];
  lastSeenAt: string;
  isSampleOnly: boolean;
}

export function getRecurringMisconceptions(
  concepts: StudyConcept[]
): RecurringMisconceptionStat[] {
  const entries: RecurringMisconceptionStat[] = [];

  const recordItem = (
    concept: StudyConcept,
    m: MisconceptionItem,
    timestamp: string,
    isSample: boolean
  ) => {
    if (isNonAcademicMisconception(m)) return;
    const key = normalizeMisconceptionKey(m.label, m.key);
    if (!key) return;

    const existing = entries.find(
      (e) =>
        (e.conceptIds.includes(concept.id) &&
          areMisconceptionsEquivalent({ key: e.key, label: e.label }, { key, label: m.label })) ||
        e.key === key
    );

    if (!existing) {
      entries.push({
        key,
        label: m.label,
        count: 1,
        correction: m.correction,
        explanation: m.explanation,
        conceptIds: [concept.id],
        conceptTitles: [concept.title],
        lastSeenAt: timestamp,
        isSampleOnly: isSample,
      });
    } else {
      existing.count += 1;
      existing.isSampleOnly = existing.isSampleOnly && isSample;
      if (!existing.conceptIds.includes(concept.id)) {
        existing.conceptIds.push(concept.id);
        existing.conceptTitles.push(concept.title);
      }
      existing.correction = pickClearestCorrection(existing.correction, m.correction);
      existing.explanation = pickClearestCorrection(existing.explanation, m.explanation);
      if (timestamp > existing.lastSeenAt) {
        existing.lastSeenAt = timestamp;
      }
    }
  };

  for (const concept of concepts) {
    if (concept.attempts.length > 0) {
      for (const attempt of concept.attempts) {
        // Strictly exclude prompt-injection, off-topic, and insufficient-answer attempts
        if (
          attempt.isPromptInjection ||
          attempt.attemptStatus === "off_topic" ||
          attempt.attemptStatus === "insufficient_answer"
        ) {
          continue;
        }
        for (const m of attempt.misconceptions) {
          recordItem(concept, m, attempt.timestamp, Boolean(attempt.isSample));
        }
      }
    } else {
      for (const m of concept.pastMisconceptions) {
        recordItem(concept, m, concept.createdAt, false);
      }
    }
  }

  return entries.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return b.lastSeenAt.localeCompare(a.lastSeenAt);
  });
}

export interface BlindSpotConceptSummary {
  conceptId: string;
  conceptTitle: string;
  studentConfidence: StudentConfidence;
  aiGrade: Grade;
  finalGrade: Grade;
  wasOverridden: boolean;
  isSample: boolean;
  timestamp: string;
}

export interface OverrideAuditEntry {
  conceptId: string;
  conceptTitle: string;
  aiGrade: Grade;
  finalGrade: Grade;
  overrideReason?: string;
  timestamp: string;
}

export interface CalibrationMatrixStats {
  totalAttempts: number;
  sampleAttemptsCount: number;
  liveAttemptsCount: number;
  counts: Record<CalibrationQuadrant, number>;
  blindSpotCount: number;
  averageGap: number;
  blindSpotConcepts: BlindSpotConceptSummary[];
  recentOverrides: OverrideAuditEntry[];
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
  let sampleAttemptsCount = 0;
  let liveAttemptsCount = 0;
  let gapSum = 0;
  const blindSpotConcepts: BlindSpotConceptSummary[] = [];
  const recentOverrides: OverrideAuditEntry[] = [];

  for (const concept of concepts) {
    for (const attempt of concept.attempts) {
      totalAttempts += 1;
      if (attempt.isSample) {
        sampleAttemptsCount += 1;
      } else {
        liveAttemptsCount += 1;
      }
      counts[attempt.calibrationQuadrant] += 1;
      gapSum += attempt.calibrationGap;
      if (attempt.calibrationQuadrant === "blind_spot") {
        blindSpotConcepts.push({
          conceptId: concept.id,
          conceptTitle: concept.title,
          studentConfidence: attempt.studentConfidence,
          aiGrade: attempt.aiGrade,
          finalGrade: attempt.finalGrade,
          wasOverridden: attempt.wasOverridden,
          isSample: Boolean(attempt.isSample),
          timestamp: attempt.timestamp,
        });
      }
      if (attempt.wasOverridden) {
        recentOverrides.push({
          conceptId: concept.id,
          conceptTitle: concept.title,
          aiGrade: attempt.aiGrade,
          finalGrade: attempt.finalGrade,
          overrideReason: attempt.overrideReason,
          timestamp: attempt.timestamp,
        });
      }
    }
  }

  blindSpotConcepts.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  recentOverrides.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return {
    totalAttempts,
    sampleAttemptsCount,
    liveAttemptsCount,
    counts,
    blindSpotCount: counts.blind_spot,
    averageGap:
      totalAttempts > 0 ? Math.round((gapSum / totalAttempts) * 100) / 100 : 0,
    blindSpotConcepts,
    recentOverrides: recentOverrides.slice(0, 5),
  };
}
