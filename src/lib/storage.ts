import { createInitialSchedule, getScheduleDueAt } from "./sm2";
import type { ExtractedConceptDraft, StudyConcept } from "./types";

const STORAGE_KEY = "studyloop.concepts.v1";

// The original OS 301 deck had exactly these three synthetic reviews.
// Preserve explicit flags and never infer from a display title or an ID prefix.
const seededAttempts = new Map([
  ["sample-page-faults", "att-sample-pf-1"],
  ["sample-tlb-locality", "att-sample-tlb-1"],
  ["sample-cow-fork", "att-sample-cow-1"],
]);

export function normalizeStoredConcept(concept: StudyConcept): StudyConcept {
  const dueAt = getScheduleDueAt(concept.schedule);
  const seed = concept.deckId === "deck-sample-os" && seededAttempts.get(concept.id);
  const attempts = Array.isArray(concept.attempts) ? concept.attempts : [];
  return {
    ...concept,
    schedule: {
      ...concept.schedule,
      dueAt,
      nextReviewAt: dueAt,
    },
    pastMisconceptions: Array.isArray(concept.pastMisconceptions)
      ? concept.pastMisconceptions
      : [],
    attempts: seed ? attempts.map((attempt) =>
      attempt?.id === seed && attempt.isSample === undefined
        ? { ...attempt, isSample: true }
        : attempt
    ) : attempts,
  };
}

export function loadStoredConcepts(onFailure?: () => void): StudyConcept[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error("Invalid study data");
    return (parsed as StudyConcept[]).map(normalizeStoredConcept);
  } catch {
    onFailure?.();
    return [];
  }
}

export function saveStoredConcepts(concepts: StudyConcept[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(concepts));
    return true;
  } catch {
    return false;
  }
}

export function clearStoredConcepts(): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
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
