import { NextResponse } from "next/server";
import { getLLMRuntimeStatus } from "@/lib/llm";

export async function GET() {
  return NextResponse.json(getLLMRuntimeStatus());
}
