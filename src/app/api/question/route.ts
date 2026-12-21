import { NextResponse } from "next/server";
import { z } from "zod";
import { generateAdaptiveQuestion } from "@/lib/llm";
import { getAdaptiveQuestionDepth, getMasteryTier } from "@/lib/sm2";
import type { StudyConcept } from "@/lib/types";

const QuestionRequestSchema = z.object({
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
    pastMisconceptions: z
      .array(
        z.object({
          key: z.string().optional(),
          label: z.string(),
          explanation: z.string(),
          correction: z.string(),
        })
      )
      .default([]),
    attempts: z.array(z.any()).default([]),
    createdAt: z.string(),
  }),
  depthTier: z.enum(["recall", "explain", "apply"]).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = QuestionRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid question generation payload." },
        { status: 400 }
      );
    }

    const concept = parsed.data.concept as StudyConcept;
    const depthTier =
      parsed.data.depthTier ?? getAdaptiveQuestionDepth(getMasteryTier(concept));

    const question = await generateAdaptiveQuestion(concept, depthTier);
    if (!question.question || !question.question.trim()) {
      return NextResponse.json(
        { error: "Question generator returned an empty prompt. Please retry." },
        { status: 502 }
      );
    }
    return NextResponse.json({
      ...question,
      question: question.question.trim(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to generate question.",
      },
      { status: 500 }
    );
  }
}
