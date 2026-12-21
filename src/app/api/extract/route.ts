import { NextResponse } from "next/server";
import { z } from "zod";
import { extractConcepts } from "@/lib/llm";

const ExtractRequestSchema = z.object({
  notesText: z.string(),
  deckTitleHint: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = ExtractRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid extraction request body." },
        { status: 400 }
      );
    }

    const result = await extractConcepts(
      parsed.data.notesText,
      parsed.data.deckTitleHint
    );
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to extract concepts from notes.",
      },
      { status: 500 }
    );
  }
}
