import { createInitialSchedule } from "./sm2";
import type { ExtractedConceptDraft, StudyConcept } from "./types";

const STORAGE_KEY = "studyloop.concepts.v1";

export function loadStoredConcepts(): StudyConcept[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudyConcept[]) : [];
  } catch {
    return [];
  }
}

export function saveStoredConcepts(concepts: StudyConcept[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(concepts));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearStoredConcepts(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function materializeExtractedConcepts(
  drafts: ExtractedConceptDraft[],
  deckTitle: string,
  now: Date = new Date()
): StudyConcept[] {
  const deckId = `deck-${now.getTime()}`;
  return drafts.map((draft, idx) => ({
    id: `${deckId}-c${idx + 1}-${Math.random().toString(36).slice(2, 6)}`,
    deckId,
    deckTitle: deckTitle.trim() || "Study Deck",
    title: draft.title,
    summary: draft.summary,
    sourceQuote: draft.sourceQuote,
    pageNumber: draft.pageNumber,
    rubric: draft.rubric,
    schedule: createInitialSchedule(now),
    pastMisconceptions: [],
    attempts: [],
    createdAt: now.toISOString(),
  }));
}
