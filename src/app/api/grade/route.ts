import { NextResponse } from "next/server";
import { z } from "zod";
import { selectRubric } from "@/lib/rubric";
import { gradeStudentAnswer } from "@/lib/llm";
import type { StudyConcept } from "@/lib/types";

const GradeRequestSchema = z.object({
  concept: z.object({
    id: z.string(),
    deckId: z.string(),
    deckTitle: z.string(),
    title: z.string(),
    summary: z.string(),
    sourceQuote: z.string(),
    pageNumber: z.number().int().min(1),
    rubric: z.array(
      z.object({
        id: z.string(),
        criterion: z.string(),
        keyIdea: z.string(),
      })
    ),
    schedule: z.object({
      easinessFactor: z.number(),
      intervalDays: z.number(),
      repetitions: z.number().int(),
      lastReviewedAt: z.string().nullable(),
      dueAt: z.string().optional(),
      nextReviewAt: z.string(),
    }),
    pastMisconceptions: z.array(z.any()).default([]),
    attempts: z.array(z.any()).default([]),
    createdAt: z.string(),
  }),
  question: z.string().trim().min(1),
  rubricPointIdsTargeted: z.array(z.string().min(1)).min(1),
  studentAnswer: z.string(),
  previousMisconceptionLabels: z.array(z.string()).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = GradeRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid grading request payload." },
        { status: 400 }
      );
    }

    const ids = parsed.data.rubricPointIdsTargeted;
    if (!selectRubric(parsed.data.concept.rubric, ids)) {
      return NextResponse.json(
        { error: "Invalid question rubric. Generate a new prompt." },
        { status: 400 }
      );
    }
    const result = await gradeStudentAnswer(
      parsed.data.concept as StudyConcept,
      parsed.data.question,
      parsed.data.studentAnswer,
      ids
    );

    const prevLabels = parsed.data.previousMisconceptionLabels ?? [];
    const currentLabels = new Set(
      result.misconceptions.map((m) => m.label.trim().toLowerCase())
    );
    const resolvedMisconceptions =
      result.grade >= 3
        ? prevLabels.filter((label) => !currentLabels.has(label.trim().toLowerCase()))
        : [];

    return NextResponse.json({
      ...result,
      resolvedMisconceptions,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to grade student answer.",
      },
      { status: 500 }
    );
  }
}
