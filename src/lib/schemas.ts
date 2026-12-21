import { z } from "zod";
import { selectRubric } from "./rubric";
import type { RubricPoint } from "./types";

export const RubricPointSchema = z.object({
  id: z.string().min(1),
  criterion: z.string().min(3).max(160),
  keyIdea: z.string().min(5).max(400),
});

export const ExtractedConceptSchema = z.object({
  title: z.string().min(2).max(120),
  summary: z.string().min(10).max(500),
  sourceQuote: z.string().min(8).max(600),
  pageNumber: z.number().int().min(1).default(1),
  rubric: z.array(RubricPointSchema).min(2).max(5).refine(
    (points) => new Set(points.map((p) => p.id.trim())).size === points.length &&
      points.every((p) => p.id.trim().length > 0),
    "Each criterion needs a unique, nonempty ID."
  ),
});

export const ConceptExtractionOutputSchema = z.object({
  status: z.enum(["ok", "insufficient_input"]),
  reason: z.string().optional(),
  deckTitle: z.string().min(2).max(120).optional(),
  concepts: z.array(ExtractedConceptSchema).max(10).default([]),
});

// Each visible ask owns exactly one ID. No separate, potentially wider list.
export function questionSchemaFor(rubric: RubricPoint[]) {
  return z.object({
    parts: z.array(z.object({
      rubricPointId: z.string().min(1),
      ask: z.string().trim().min(10).max(400),
    })).min(1).max(3),
    targetMisconceptionFocus: z.string().nullable().default(null),
    hint: z.string().trim().min(3).max(300),
  }).refine(({ parts }) =>
    selectRubric(rubric, parts.map((p) => p.rubricPointId)) !== null &&
    new Set(parts.map((p) => p.ask.toLowerCase())).size === parts.length,
    "Use distinct questions and distinct IDs from the provided rubric."
  );
}

export const EvidenceCheckSchema = z.object({
  rubricPointId: z.string().min(1),
  criterion: z.string().min(1),
  status: z.enum(["hit", "partial", "missed"]),
  evidence: z.string().min(3).max(400),
});

export const MisconceptionSchema = z.object({
  key: z.string().trim().min(2).max(80).optional(),
  label: z.string().min(3).max(140),
  explanation: z.string().min(5).max(400),
  correction: z.string().min(5).max(400),
});

/**
 * Notice field order: evidenceChecks & misconceptions MUST be emitted
 * before the final 0-5 grade (chain-of-evidence prompting).
 */
export const GradingOutputSchema = z.object({
  status: z.enum(["graded", "off_topic", "insufficient_answer"]),
  evidenceChecks: z.array(EvidenceCheckSchema),
  misconceptions: z.array(MisconceptionSchema).default([]),
  strengths: z.array(z.string()).default([]),
  socraticHint: z.string().min(5).max(320).default("Revisit which cause-and-effect link is missing in your explanation."),
  grade: z.number().int().min(0).max(5),
  confidence: z.number().min(0).max(1),
  feedbackSummary: z.string().min(5).max(600),
});

export function gradingSchemaFor(rubric: RubricPoint[]) {
  return GradingOutputSchema.refine(({ evidenceChecks, status, grade }) => {
    if (status !== "graded") {
      if (grade !== 0) return false;
      if (!evidenceChecks.length) return true;
    }
    return evidenceChecks.length === rubric.length &&
      selectRubric(rubric, evidenceChecks.map((check) => check.rubricPointId)) !== null;
  }, "Return exactly one evidence check per requested ID. Off-topic answers score zero.");
}

export function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  // Strip optional markdown code fence
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const sliced = candidate.slice(firstBrace, lastBrace + 1);
      return JSON.parse(sliced);
    }
    throw new Error("Model output did not contain a valid JSON object.");
  }
}

export function parseWithSchema<T>(
  raw: string,
  schema: z.ZodType<T>
): { ok: true; data: T } | { ok: false; error: string } {
  try {
    const json = extractJsonObject(raw);
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
        .join("; ");
      return { ok: false, error: `Schema validation failed: ${issues}` };
    }
    return { ok: true, data: parsed.data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to parse JSON.",
    };
  }
}
