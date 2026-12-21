import type {
  CalibrationQuadrant,
  CardDueStatus,
  Grade,
  MasteryTier,
  QuestionDepth,
  SM2Schedule,
  StudentConfidence,
  StudyConcept,
} from "./types";

export const MS_PER_HOUR = 3_600_000;
export const MS_PER_DAY = 86_400_000;
export const BLIND_SPOT_INTERVAL_DAYS = 0.25; // 6 hours urgent review
export const BLIND_SPOT_EF_PENALTY = 0.15;
export const MIN_EASINESS_FACTOR = 1.3;
export const DEFAULT_EASINESS_FACTOR = 2.5;

export const GRADE_METADATA: Record<
  Grade,
  { short: string; label: string; description: string }
> = {
  0: {
    short: "Blackout",
    label: "0 · Complete blackout",
    description: "No recall of the concept or core mechanism.",
  },
  1: {
    short: "Missed",
    label: "1 · Incorrect",
    description: "Recognized the concept only after seeing feedback.",
  },
  2: {
    short: "Flawed",
    label: "2 · Misconception / Gap",
    description: "Partial intuition, but a critical misconception or missing mechanism.",
  },
  3: {
    short: "Hard Pass",
    label: "3 · Recalled with effort",
    description: "Core idea is right, with minor omissions or imprecise phrasing.",
  },
  4: {
    short: "Good",
    label: "4 · Solid understanding",
    description: "Accurate explanation covering the main rubric criteria.",
  },
  5: {
    short: "Mastered",
    label: "5 · Fluent mastery",
    description: "Crisp, complete conceptual synthesis with no misconceptions.",
  },
};

export const CONFIDENCE_METADATA: Record<
  StudentConfidence,
  { short: string; label: string }
> = {
  1: { short: "Guessing", label: "1 · Pure guess" },
  2: { short: "Shaky", label: "2 · Shaky recall" },
  3: { short: "Unsure", label: "3 · Somewhat sure" },
  4: { short: "Confident", label: "4 · Pretty sure" },
  5: { short: "Certain", label: "5 · 100% certain" },
};

export interface CalibrationClassification {
  quadrant: CalibrationQuadrant;
  gap: number;
  isBlindSpot: boolean;
  label: string;
}

export function classifyCalibration(
  studentConfidence: StudentConfidence,
  grade: Grade
): CalibrationClassification {
  const highConfidence = studentConfidence >= 4;
  const highScore = grade >= 3;
  const gap = studentConfidence - grade;

  if (highConfidence && highScore) {
    return {
      quadrant: "mastered",
      gap,
      isBlindSpot: false,
      label: "Mastered (Well-calibrated)",
    };
  }
  if (highConfidence && !highScore) {
    return {
      quadrant: "blind_spot",
      gap,
      isBlindSpot: true,
      label: "Blind Spot (Illusion of Competence)",
    };
  }
  if (!highConfidence && highScore) {
    return {
      quadrant: "underconfident",
      gap,
      isBlindSpot: false,
      label: "Lucky / Underconfident",
    };
  }
  return {
    quadrant: "needs_work",
    gap,
    isBlindSpot: false,
    label: "Needs Work (Known Gap)",
  };
}

export function formatIntervalLabel(intervalDays: number, markUrgent = true): string {
  if (intervalDays > 0 && intervalDays < 1) {
    const hours = Math.max(1, Math.round(intervalDays * 24));
    return markUrgent ? `${hours}h (urgent)` : `${hours}h`;
  }
  if (intervalDays === 1) return "1 day";
  return `${intervalDays} days`;
}

export function previewReview(
  schedule: SM2Schedule,
  grade: Grade,
  confidence: StudentConfidence,
  now = new Date()
) {
  const baseline = reviewWithSM2(schedule, grade, now);
  const adjusted = reviewWithSM2(schedule, grade, now, { studentConfidence: confidence });
  const explanation = baseline.intervalDays === adjusted.intervalDays
    ? null
    : `You were ${confidence}/5 sure and rated ${grade}/5 — moving review from ${formatIntervalLabel(baseline.intervalDays, false)} to ${formatIntervalLabel(adjusted.intervalDays, false)}.`;
  return { ...adjusted, explanation };
}

export function assertValidGrade(grade: number): asserts grade is Grade {
  if (!Number.isInteger(grade) || grade < 0 || grade > 5) {
    throw new Error(`Invalid SM-2 grade "${grade}". Expected integer 0–5.`);
  }
}

export function getScheduleDueAt(
  schedule: Pick<SM2Schedule, "nextReviewAt"> & { dueAt?: string }
): string {
  return schedule.dueAt || schedule.nextReviewAt;
}

export function getScheduleDueMs(
  schedule: Pick<SM2Schedule, "nextReviewAt"> & { dueAt?: string }
): number {
  const ms = new Date(getScheduleDueAt(schedule)).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export function getLocalDayStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getLocalDayDiff(from: Date, to: Date): number {
  const fromUtcMidnight = Date.UTC(
    from.getFullYear(),
    from.getMonth(),
    from.getDate()
  );
  const toUtcMidnight = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((toUtcMidnight - fromUtcMidnight) / MS_PER_DAY);
}

export function createInitialSchedule(now: Date = new Date()): SM2Schedule {
  const dueIso = now.toISOString();
  return {
    easinessFactor: DEFAULT_EASINESS_FACTOR,
    intervalDays: 0,
    repetitions: 0,
    lastReviewedAt: null,
    dueAt: dueIso,
    nextReviewAt: dueIso,
  };
}

export interface ReviewSM2Options {
  studentConfidence?: StudentConfidence;
}

/**
 * Deterministic SuperMemo SM-2 algorithm mapped from 0-5 mastery grades,
 * enhanced with "Illusion of Competence" Blind Spot weighting:
 *
 * - EF' = max(1.3, EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)))
 * - If q < 3 (recall lapse): repetitions reset to 0, intervalDays = 1.
 * - If Blind Spot (high confidence >= 4 AND q < 3):
 *     urgent shorter review interval (0.25 days / 6 hours) + extra -0.15 EF penalty.
 * - If q >= 3:
 *     rep 0 -> 1 day
 *     rep 1 -> 6 days
 *     rep >= 2 -> round(prevInterval * EF')
 */
export function reviewWithSM2(
  schedule: SM2Schedule,
  grade: Grade,
  now: Date = new Date(),
  options?: ReviewSM2Options
): SM2Schedule {
  assertValidGrade(grade);

  const delta = 0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02);
  let rawEf = schedule.easinessFactor + delta;

  const isBlindSpot =
    options?.studentConfidence !== undefined &&
    classifyCalibration(options.studentConfidence, grade).isBlindSpot;

  if (isBlindSpot) {
    rawEf -= BLIND_SPOT_EF_PENALTY;
  }

  const easinessFactor = Math.max(
    MIN_EASINESS_FACTOR,
    Math.round(rawEf * 100) / 100
  );

  let repetitions: number;
  let intervalDays: number;

  if (grade < 3) {
    repetitions = 0;
    intervalDays = isBlindSpot ? BLIND_SPOT_INTERVAL_DAYS : 1;
  } else {
    if (schedule.repetitions === 0) {
      intervalDays = 1;
    } else if (schedule.repetitions === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(schedule.intervalDays * easinessFactor));
    }
    repetitions = schedule.repetitions + 1;
  }

  const dueIso = new Date(
    now.getTime() + Math.round(intervalDays * MS_PER_DAY)
  ).toISOString();

  return {
    easinessFactor,
    intervalDays,
    repetitions,
    lastReviewedAt: now.toISOString(),
    dueAt: dueIso,
    nextReviewAt: dueIso,
  };
}

export interface CardStatusInfo {
  status: CardDueStatus;
  isDue: boolean;
  daysOverdue: number;
  daysUntilDue: number;
  hoursUntilDue: number;
  relativeLabel: string;
}

/**
 * Exact timestamp due enforcement:
 * - A card is due ONLY when dueAt <= now.getTime().
 * - A future 6h Blind Spot is strictly `status: "scheduled", isDue: false, relativeLabel: "In 6h"`.
 */
export function getCardStatus(
  schedule: SM2Schedule,
  now: Date = new Date()
): CardStatusInfo {
  const nowMs = now.getTime();
  const dueMs = getScheduleDueMs(schedule);

  if (dueMs > nowMs) {
    const remainingMs = dueMs - nowMs;
    const hoursUntilDue = Math.max(1, Math.ceil(remainingMs / MS_PER_HOUR));
    const daysUntilDue =
      remainingMs < MS_PER_DAY
        ? 0
        : Math.max(1, Math.round(remainingMs / MS_PER_DAY));
    const relativeLabel =
      remainingMs < MS_PER_DAY ? `In ${hoursUntilDue}h` : `In ${daysUntilDue}d`;

    return {
      status: "scheduled",
      isDue: false,
      daysOverdue: 0,
      daysUntilDue,
      hoursUntilDue,
      relativeLabel,
    };
  }

  const startOfLocalToday = getLocalDayStart(now).getTime();

  if (dueMs < startOfLocalToday) {
    const daysOverdue = Math.max(
      1,
      Math.ceil((startOfLocalToday - dueMs) / MS_PER_DAY)
    );
    return {
      status: "overdue",
      isDue: true,
      daysOverdue,
      daysUntilDue: 0,
      hoursUntilDue: 0,
      relativeLabel: `${daysOverdue}d late`,
    };
  }

  if (schedule.lastReviewedAt === null) {
    return {
      status: "new",
      isDue: true,
      daysOverdue: 0,
      daysUntilDue: 0,
      hoursUntilDue: 0,
      relativeLabel: "New",
    };
  }

  return {
    status: "due_today",
    isDue: true,
    daysOverdue: 0,
    daysUntilDue: 0,
    hoursUntilDue: 0,
    relativeLabel: "Due",
  };
}

export function sortDueQueue(
  concepts: StudyConcept[],
  now: Date = new Date()
): StudyConcept[] {
  const priority: Record<CardDueStatus, number> = {
    overdue: 0,
    due_today: 1,
    new: 2,
    scheduled: 3,
  };

  return [...concepts].sort((a, b) => {
    const sa = getCardStatus(a.schedule, now);
    const sb = getCardStatus(b.schedule, now);
    if (priority[sa.status] !== priority[sb.status]) {
      return priority[sa.status] - priority[sb.status];
    }
    if (sa.daysOverdue !== sb.daysOverdue) {
      return sb.daysOverdue - sa.daysOverdue;
    }
    return getScheduleDueMs(a.schedule) - getScheduleDueMs(b.schedule);
  });
}

/**
 * Selects the next strictly-DUE concept (excluding excludeConceptId when possible).
 * Returns null if no cards are currently due (never prematurely reopens a 6h Blind Spot).
 */
export function selectNextDueConcept(
  concepts: StudyConcept[],
  excludeConceptId?: string | null,
  now: Date = new Date()
): StudyConcept | null {
  const sorted = sortDueQueue(concepts, now);
  const dueOthers = sorted.filter(
    (c) => c.id !== excludeConceptId && getCardStatus(c.schedule, now).isDue
  );
  if (dueOthers.length > 0) return dueOthers[0];

  const anyDue = sorted.filter((c) => getCardStatus(c.schedule, now).isDue);
  return anyDue[0] ?? null;
}

export interface ForecastDay {
  dateKey: string;
  label: string;
  count: number;
  dueNowCount: number;
  scheduledCount: number;
  isToday: boolean;
  conceptTitles: string[];
}

/**
 * 14-day review forecast grouped strictly by LOCAL calendar day boundaries
 * so "Today" always matches the user's local calendar.
 * - Currently due/overdue cards count toward buckets[0] ("Today").
 * - Future cards (including a 6h Blind Spot scheduled later today or past midnight)
 *   land in the exact local calendar day matching their `dueAt` timestamp.
 */
export function getReviewForecast(
  concepts: StudyConcept[],
  days: number = 14,
  now: Date = new Date()
): ForecastDay[] {
  const localToday = getLocalDayStart(now);

  const buckets: ForecastDay[] = Array.from({ length: days }, (_, idx) => {
    const dayDate = new Date(
      localToday.getFullYear(),
      localToday.getMonth(),
      localToday.getDate() + idx
    );
    const dateKey = formatLocalDateKey(dayDate);
    const label =
      idx === 0
        ? "Today"
        : idx === 1
          ? "Tom"
          : dayDate.toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            });
    return {
      dateKey,
      label,
      count: 0,
      dueNowCount: 0,
      scheduledCount: 0,
      isToday: idx === 0,
      conceptTitles: [],
    };
  });

  for (const concept of concepts) {
    const status = getCardStatus(concept.schedule, now);
    if (status.isDue) {
      buckets[0].count += 1;
      buckets[0].dueNowCount += 1;
      buckets[0].conceptTitles.push(concept.title);
      continue;
    }

    const dueDate = new Date(getScheduleDueMs(concept.schedule));
    const dayOffset = getLocalDayDiff(localToday, dueDate);
    if (dayOffset >= 0 && dayOffset < days) {
      buckets[dayOffset].count += 1;
      buckets[dayOffset].scheduledCount += 1;
      buckets[dayOffset].conceptTitles.push(concept.title);
    }
  }

  return buckets;
}

/**
 * Adaptive mastery tier used to select question cognitive depth:
 * - low    -> Recall / Define
 * - medium -> Explain / Compare
 * - high   -> Apply / Edge-case
 */
export function getMasteryTier(concept: Pick<StudyConcept, "schedule" | "attempts">): MasteryTier {
  const { repetitions, easinessFactor } = concept.schedule;
  const lastAttempt = concept.attempts[concept.attempts.length - 1];

  if (lastAttempt && lastAttempt.finalGrade < 3) {
    return "low";
  }

  if (repetitions >= 3 && easinessFactor >= 2.35) {
    return "high";
  }

  if (repetitions >= 1 || (lastAttempt && lastAttempt.finalGrade >= 3)) {
    return "medium";
  }

  return "low";
}

export function getAdaptiveQuestionDepth(tier: MasteryTier): QuestionDepth {
  switch (tier) {
    case "low":
      return "recall";
    case "medium":
      return "explain";
    case "high":
      return "apply";
  }
}

export function getMasteryScorePercent(concept: Pick<StudyConcept, "schedule" | "attempts">): number {
  const { repetitions, easinessFactor } = concept.schedule;
  const lastAttempt = concept.attempts[concept.attempts.length - 1];
  if (concept.attempts.length === 0 && repetitions === 0) {
    return 15;
  }
  const repScore = Math.min(45, repetitions * 14);
  const efScore = Math.max(0, Math.min(25, ((easinessFactor - 1.3) / 1.4) * 25));
  const gradeScore = lastAttempt ? (lastAttempt.finalGrade / 5) * 30 : 12;
  return Math.round(Math.min(100, Math.max(5, repScore + efScore + gradeScore)));
}
