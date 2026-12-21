import { describe, expect, it } from "vitest";
import {
  assertValidGrade,
  BLIND_SPOT_INTERVAL_DAYS,
  classifyCalibration,
  createInitialSchedule,
  DEFAULT_EASINESS_FACTOR,
  formatIntervalLabel,
  getAdaptiveQuestionDepth,
  getCardStatus,
  getMasteryScorePercent,
  getMasteryTier,
  getReviewForecast,
  MIN_EASINESS_FACTOR,
  MS_PER_DAY,
  reviewWithSM2,
  sortDueQueue,
} from "../sm2";
import {
  applyReviewToConcept,
  getCalibrationStats,
  getRecurringMisconceptions,
} from "../study-engine";
import type { GradingResult, StudyConcept } from "../types";

function makeConcept(overrides: Partial<StudyConcept> = {}): StudyConcept {
  const now = new Date("2026-12-20T12:00:00.000Z");
  return {
    id: "c-1",
    deckId: "deck-1",
    deckTitle: "Operating Systems",
    title: "Virtual Memory",
    summary: "Indirection between virtual and physical addresses.",
    sourceQuote: "Each process operates in its own virtual address space.",
    pageNumber: 1,
    rubric: [
      {
        id: "r1",
        criterion: "Process isolation",
        keyIdea: "Processes cannot directly address other processes' physical frames.",
      },
      {
        id: "r2",
        criterion: "MMU translation",
        keyIdea: "Hardware MMU + page tables map virtual pages to physical frames.",
      },
    ],
    schedule: createInitialSchedule(now),
    pastMisconceptions: [],
    attempts: [],
    createdAt: now.toISOString(),
    ...overrides,
  };
}

describe("SM-2 Spaced Repetition Engine", () => {
  const baseDate = new Date("2026-12-20T12:00:00.000Z");

  it("initializes new cards as immediately due with default EF 2.5", () => {
    const schedule = createInitialSchedule(baseDate);
    expect(schedule.easinessFactor).toBe(DEFAULT_EASINESS_FACTOR);
    expect(schedule.intervalDays).toBe(0);
    expect(schedule.repetitions).toBe(0);
    expect(schedule.lastReviewedAt).toBeNull();

    const status = getCardStatus(schedule, baseDate);
    expect(status.status).toBe("new");
    expect(status.isDue).toBe(true);
  });

  it("follows standard SM-2 intervals (1 -> 6 -> round(6 * EF')) for passing grades", () => {
    let s = createInitialSchedule(baseDate);

    s = reviewWithSM2(s, 5, baseDate);
    expect(s.repetitions).toBe(1);
    expect(s.intervalDays).toBe(1);
    expect(s.easinessFactor).toBe(2.6);
    expect(new Date(s.nextReviewAt).getTime() - baseDate.getTime()).toBe(1 * MS_PER_DAY);

    const day1 = new Date(baseDate.getTime() + 1 * MS_PER_DAY);
    s = reviewWithSM2(s, 4, day1);
    expect(s.repetitions).toBe(2);
    expect(s.intervalDays).toBe(6);
    expect(s.easinessFactor).toBe(2.6);

    const day7 = new Date(day1.getTime() + 6 * MS_PER_DAY);
    s = reviewWithSM2(s, 4, day7);
    expect(s.repetitions).toBe(3);
    expect(s.intervalDays).toBe(16);
  });

  it("resets repetitions to 0 and interval to 1 day on lapse (grade < 3)", () => {
    let s = createInitialSchedule(baseDate);
    s = reviewWithSM2(s, 5, baseDate);
    s = reviewWithSM2(s, 5, new Date(baseDate.getTime() + 1 * MS_PER_DAY));

    const failDate = new Date(baseDate.getTime() + 7 * MS_PER_DAY);
    const lapsed = reviewWithSM2(s, 2, failDate);

    expect(lapsed.repetitions).toBe(0);
    expect(lapsed.intervalDays).toBe(1);
    expect(lapsed.easinessFactor).toBeLessThan(s.easinessFactor);
  });

  it("weights Blind Spots (high confidence + low score) with urgent shorter interval and extra EF penalty", () => {
    const start = createInitialSchedule(baseDate);
    const normalLapse = reviewWithSM2(start, 1, baseDate, { studentConfidence: 2 });
    const blindSpotLapse = reviewWithSM2(start, 1, baseDate, { studentConfidence: 5 });

    expect(normalLapse.intervalDays).toBe(1);
    expect(blindSpotLapse.intervalDays).toBe(BLIND_SPOT_INTERVAL_DAYS);
    expect(blindSpotLapse.intervalDays).toBeLessThan(normalLapse.intervalDays);
    expect(blindSpotLapse.easinessFactor).toBeLessThan(normalLapse.easinessFactor);
    expect(formatIntervalLabel(blindSpotLapse.intervalDays)).toBe("6h (urgent)");
  });

  it("classifies Confidence Calibration into the 4 quadrants accurately", () => {
    expect(classifyCalibration(5, 5)).toMatchObject({
      quadrant: "mastered",
      gap: 0,
      isBlindSpot: false,
    });
    expect(classifyCalibration(4, 1)).toMatchObject({
      quadrant: "blind_spot",
      gap: 3,
      isBlindSpot: true,
    });
    expect(classifyCalibration(2, 4)).toMatchObject({
      quadrant: "underconfident",
      gap: -2,
      isBlindSpot: false,
    });
    expect(classifyCalibration(2, 1)).toMatchObject({
      quadrant: "needs_work",
      gap: 1,
      isBlindSpot: false,
    });
  });

  it("clamps easinessFactor at MIN_EASINESS_FACTOR (1.3) even after repeated zeros", () => {
    let s = createInitialSchedule(baseDate);
    for (let i = 0; i < 10; i++) {
      s = reviewWithSM2(s, 0, new Date(baseDate.getTime() + i * MS_PER_DAY), {
        studentConfidence: 5,
      });
    }
    expect(s.easinessFactor).toBe(MIN_EASINESS_FACTOR);
    expect(s.repetitions).toBe(0);
  });

  it("rejects out-of-range or non-integer grades", () => {
    expect(() => assertValidGrade(-1)).toThrow();
    expect(() => assertValidGrade(6)).toThrow();
    expect(() => assertValidGrade(3.5)).toThrow();
  });

  it("classifies overdue, due_today, and scheduled statuses accurately", () => {
    const overdueConcept = makeConcept({
      id: "overdue",
      schedule: {
        easinessFactor: 2.5,
        intervalDays: 1,
        repetitions: 1,
        lastReviewedAt: "2026-12-17T12:00:00.000Z",
        nextReviewAt: "2026-12-18T12:00:00.000Z",
      },
    });
    const dueTodayConcept = makeConcept({
      id: "due-today",
      schedule: {
        easinessFactor: 2.5,
        intervalDays: 1,
        repetitions: 1,
        lastReviewedAt: "2026-12-19T12:00:00.000Z",
        nextReviewAt: "2026-12-20T18:00:00.000Z",
      },
    });
    const scheduledConcept = makeConcept({
      id: "future",
      schedule: {
        easinessFactor: 2.5,
        intervalDays: 6,
        repetitions: 2,
        lastReviewedAt: "2026-12-20T10:00:00.000Z",
        nextReviewAt: "2026-12-26T10:00:00.000Z",
      },
    });

    expect(getCardStatus(overdueConcept.schedule, baseDate)).toMatchObject({
      status: "overdue",
      isDue: true,
      daysOverdue: 2,
    });
    expect(getCardStatus(dueTodayConcept.schedule, baseDate)).toMatchObject({
      status: "due_today",
      isDue: true,
    });
    expect(getCardStatus(scheduledConcept.schedule, baseDate)).toMatchObject({
      status: "scheduled",
      isDue: false,
      daysUntilDue: 6,
    });

    const sorted = sortDueQueue(
      [scheduledConcept, dueTodayConcept, overdueConcept],
      baseDate
    );
    expect(sorted.map((c) => c.id)).toEqual(["overdue", "due-today", "future"]);
  });

  it("builds a 14-day review forecast putting overdue + due_today cards into Today", () => {
    const concepts = [
      makeConcept({ id: "due-now" }),
      makeConcept({
        id: "day-3",
        title: "TLB",
        schedule: {
          easinessFactor: 2.5,
          intervalDays: 3,
          repetitions: 1,
          lastReviewedAt: baseDate.toISOString(),
          nextReviewAt: new Date(baseDate.getTime() + 3 * MS_PER_DAY).toISOString(),
        },
      }),
    ];

    const forecast = getReviewForecast(concepts, 7, baseDate);
    expect(forecast).toHaveLength(7);
    expect(forecast[0].count).toBe(1);
    expect(forecast[0].label).toBe("Today");
    expect(forecast[3].count).toBe(1);
    expect(forecast[3].conceptTitles).toEqual(["TLB"]);
  });

  it("computes adaptive mastery tiers (low -> recall, medium -> explain, high -> apply)", () => {
    const low = makeConcept();
    expect(getMasteryTier(low)).toBe("low");
    expect(getAdaptiveQuestionDepth(getMasteryTier(low))).toBe("recall");

    const medium = makeConcept({
      schedule: {
        easinessFactor: 2.5,
        intervalDays: 6,
        repetitions: 2,
        lastReviewedAt: baseDate.toISOString(),
        nextReviewAt: new Date(baseDate.getTime() + 6 * MS_PER_DAY).toISOString(),
      },
    });
    expect(getMasteryTier(medium)).toBe("medium");
    expect(getAdaptiveQuestionDepth(getMasteryTier(medium))).toBe("explain");

    const high = makeConcept({
      schedule: {
        easinessFactor: 2.6,
        intervalDays: 16,
        repetitions: 3,
        lastReviewedAt: baseDate.toISOString(),
        nextReviewAt: new Date(baseDate.getTime() + 16 * MS_PER_DAY).toISOString(),
      },
    });
    expect(getMasteryTier(high)).toBe("high");
    expect(getAdaptiveQuestionDepth(getMasteryTier(high))).toBe("apply");
    expect(getMasteryScorePercent(high)).toBeGreaterThan(75);
  });
});

describe("Human-in-the-Loop Override, Calibration Matrix & Socratic Repair", () => {
  const now = new Date("2026-12-20T15:00:00.000Z");

  const sampleGrading: GradingResult = {
    status: "graded",
    evidenceChecks: [
      {
        rubricPointId: "r1",
        criterion: "Process isolation",
        status: "hit",
        evidence: "Student explained private address spaces.",
      },
      {
        rubricPointId: "r2",
        criterion: "MMU translation",
        status: "partial",
        evidence: "Mentioned page lookup but omitted MMU hardware.",
      },
    ],
    misconceptions: [
      {
        label: "Virtual memory means swap disk only",
        explanation: "Conflated virtual address spaces with swap storage.",
        correction: "Virtual memory maps virtual pages to RAM frames via page tables even without swap.",
      },
    ],
    strengths: ["Clear intuition on process isolation"],
    socraticHint: "Does per-process address translation still isolate memory in RAM even if swap is disabled?",
    grade: 2,
    confidence: 0.84,
    feedbackSummary: "Strong isolation intuition, but clarify MMU + RAM mapping.",
    mode: "demo",
    provider: "local-heuristic",
  };

  it("applies student override grade to SM-2 schedule while preserving original AI grade audit", () => {
    const concept = makeConcept();
    const updated = applyReviewToConcept({
      concept,
      question: "How does virtual memory isolate processes?",
      depthTier: "recall",
      studentAnswer: "Each process sees its own virtual addresses mapped to frames.",
      studentConfidence: 4,
      grading: sampleGrading,
      overrideGrade: 4,
      overrideReason: "AI was too strict on hardware naming",
      now,
    });

    expect(updated.attempts).toHaveLength(1);
    expect(updated.attempts[0].aiGrade).toBe(2);
    expect(updated.attempts[0].finalGrade).toBe(4);
    expect(updated.attempts[0].wasOverridden).toBe(true);
    expect(updated.attempts[0].calibrationQuadrant).toBe("mastered");
    expect(updated.attempts[0].blindSpotAdjusted).toBe(false);
    expect(updated.schedule.repetitions).toBe(1);
    expect(updated.schedule.intervalDays).toBe(1);
  });

  it("tracks Blind Spots, Socratic repairs, and aggregates Calibration Matrix stats", () => {
    const concept = makeConcept();
    const blindAttempt = applyReviewToConcept({
      concept,
      question: "Q1",
      depthTier: "recall",
      studentAnswer: "It uses swap disk.",
      studentConfidence: 5,
      grading: sampleGrading,
      now,
    });

    expect(blindAttempt.attempts[0].calibrationQuadrant).toBe("blind_spot");
    expect(blindAttempt.attempts[0].blindSpotAdjusted).toBe(true);
    expect(blindAttempt.schedule.intervalDays).toBe(BLIND_SPOT_INTERVAL_DAYS);

    const repairedGrading: GradingResult = {
      ...sampleGrading,
      misconceptions: [],
      grade: 4,
      evidenceChecks: sampleGrading.evidenceChecks.map((e) => ({
        ...e,
        status: "hit" as const,
      })),
    };
    const repaired = applyReviewToConcept({
      concept: blindAttempt,
      question: "Q1",
      depthTier: "recall",
      studentAnswer: "Hardware MMU maps virtual pages to physical RAM frames even without swap.",
      studentConfidence: 3,
      grading: repairedGrading,
      wasRepaired: true,
      initialGradeBeforeRepair: 2,
      resolvedMisconceptions: ["Virtual memory means swap disk only"],
      now: new Date(now.getTime() + 5000),
    });

    expect(repaired.attempts[1].wasRepaired).toBe(true);
    expect(repaired.attempts[1].resolvedMisconceptions).toEqual([
      "Virtual memory means swap disk only",
    ]);
    expect(repaired.pastMisconceptions).toHaveLength(0);

    const matrix = getCalibrationStats([repaired]);
    expect(matrix.totalAttempts).toBe(2);
    expect(matrix.counts.blind_spot).toBe(1);
    expect(matrix.counts.underconfident).toBe(1);
    expect(matrix.blindSpotCount).toBe(1);
  });

  it("aggregates recurring misconceptions across attempts and concepts", () => {
    const concept = makeConcept();
    const afterOne = applyReviewToConcept({
      concept,
      question: "Q1",
      depthTier: "recall",
      studentAnswer: "It uses swap disk.",
      studentConfidence: 4,
      grading: sampleGrading,
      now,
    });
    const afterTwo = applyReviewToConcept({
      concept: afterOne,
      question: "Q2",
      depthTier: "recall",
      studentAnswer: "Still swap disk.",
      studentConfidence: 4,
      grading: sampleGrading,
      now: new Date(now.getTime() + 1000),
    });

    const stats = getRecurringMisconceptions([afterTwo]);
    expect(stats).toHaveLength(1);
    expect(stats[0].label).toBe("Virtual memory means swap disk only");
    expect(stats[0].count).toBe(2);
    expect(stats[0].conceptTitles).toEqual(["Virtual Memory"]);
  });
});
