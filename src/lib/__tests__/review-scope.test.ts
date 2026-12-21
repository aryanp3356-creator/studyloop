import { describe, expect, it } from "vitest";
import { gradeStudentAnswer } from "../llm";
import { buildSampleOSDeck } from "../sample-lectures";
import { neutralTopic, selectRubric } from "../rubric";
import { gradingSchemaFor, questionSchemaFor } from "../schemas";
import { previewReview } from "../sm2";
import { normalizeStoredConcept } from "../storage";

const deck = buildSampleOSDeck();
const thrashing = deck[3];
const prompt = "What causes thrashing? What happens to CPU utilization?";
const answer = "Combined working sets exceed available physical RAM frames, causing continuous evictions and faults. CPU utilization drops sharply because threads block waiting on disk paging I/O.";

describe("Question scope", () => {
  it("never penalizes unasked mitigation", async () => {
    const result = await gradeStudentAnswer(thrashing, prompt, answer, ["th-r1", "th-r2"]);
    expect(result.evidenceChecks.map((check) => check.rubricPointId)).toEqual(["th-r1", "th-r2"]);
    expect(result.grade).toBe(5);
  });

  it("scores a requested but omitted criterion", async () => {
    const result = await gradeStudentAnswer(thrashing, prompt + " How can the OS mitigate it?",
      answer, ["th-r1", "th-r2", "th-r3"]);
    expect(result.evidenceChecks[2]).toMatchObject({ rubricPointId: "th-r3", status: "missed" });
    expect(result.grade).toBeLessThan(5);
  });

  it("rejects invented, repeated and missing targets instead of grading the whole deck", async () => {
    const schema = questionSchemaFor(thrashing.rubric);
    for (const ids of [[], ["bogus"], ["th-r1", "th-r1"]]) {
      expect(schema.safeParse({
        parts: ids.map((rubricPointId, i) => ({ rubricPointId, ask: `What is mechanism ${i}?` })),
        hint: "Think about active pages.",
      }).success).toBe(false);
      await expect(gradeStudentAnswer(thrashing, prompt, answer, ids)).rejects.toThrow(/rubric/);
    }
    expect(selectRubric(thrashing.rubric, undefined)).toBeNull();
  });

  it("rejects missing, extra and duplicate live evidence checks", async () => {
    const grade = await gradeStudentAnswer(thrashing, prompt, answer, ["th-r1", "th-r2"]);
    const schema = gradingSchemaFor(thrashing.rubric.slice(0, 2));
    const [a, b] = grade.evidenceChecks;
    expect(schema.safeParse(grade).success).toBe(true);
    for (const evidenceChecks of [[a], [a, a], [a, b, { ...b, rubricPointId: "th-r3" }]]) {
      expect(schema.safeParse({ ...grade, evidenceChecks }).success).toBe(false);
    }
  });

  it("uses neutral topics even when a generated criterion gives away the answer", () => {
    expect(neutralTopic("CPU utilization collapses", 1)).toBe("CPU utilization");
    expect(neutralTopic("CPU utilization increases", 1)).toBe("CPU utilization");
    expect(neutralTopic("Heat always flows from hot to cold", 1)).toBe("Part 2");
    expect(neutralTopic("Core mechanism: decreases / sharply", 0)).toBe("Core mechanism");
  });
});

describe("Review preview and v1 history", () => {
  it("explains interval changes only while confidence changes the effective schedule", () => {
    const preview = previewReview(thrashing.schedule, 0, 5);
    expect(preview.explanation).toContain("from 1 day to 6h");
    expect(previewReview(thrashing.schedule, 1, 5).explanation).toContain("rated 1/5");
    expect(previewReview(thrashing.schedule, 4, 5).explanation).toBeNull();
    expect(previewReview(thrashing.schedule, 0, 3).explanation).toBeNull();
  });

  it("migrates all three historical OS seeds, preserving real attempts and explicit flags", () => {
    const mixed = deck.filter((c) => c.attempts.length).map((card) => {
      const old = { ...card.attempts[0], isSample: undefined };
      const mine = { ...old, id: "att-123" };
      const normalized = normalizeStoredConcept({ ...card, attempts: [old, mine] });
      expect(normalized.attempts[1].isSample).toBeUndefined();
      expect(normalizeStoredConcept(normalized)).toEqual(normalized);
      expect(normalizeStoredConcept({ ...card, deckId: "custom", attempts: [old] })
        .attempts[0].isSample).toBeUndefined();
      expect(normalizeStoredConcept({ ...card, attempts: [{ ...old, isSample: false }] })
        .attempts[0].isSample).toBe(false);
      return normalized.attempts[0].isSample;
    });
    expect(mixed).toEqual([true, true, true]);
  });
});
