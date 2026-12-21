export type Grade = 0 | 1 | 2 | 3 | 4 | 5;

export type StudentConfidence = 1 | 2 | 3 | 4 | 5;

export type CalibrationQuadrant =
  | "mastered"
  | "blind_spot"
  | "underconfident"
  | "needs_work";

export type MasteryTier = "low" | "medium" | "high";

export type QuestionDepth = "recall" | "explain" | "apply";

export type EvidenceStatus = "hit" | "partial" | "missed";

export type CardDueStatus = "new" | "overdue" | "due_today" | "scheduled";

export interface RubricPoint {
  id: string;
  criterion: string;
  keyIdea: string;
}

export interface EvidenceCheck {
  rubricPointId: string;
  criterion: string;
  status: EvidenceStatus;
  evidence: string;
}

export interface MisconceptionItem {
  key?: string;
  label: string;
  explanation: string;
  correction: string;
}

export interface SM2Schedule {
  easinessFactor: number;
  intervalDays: number;
  repetitions: number;
  lastReviewedAt: string | null;
  /** Exact UTC ISO timestamp when this card becomes due for review. */
  dueAt: string;
  /** Mirror of dueAt kept for backward compatibility with stored v1 decks. */
  nextReviewAt: string;
}

export interface AttemptRecord {
  id: string;
  timestamp: string;
  question: string;
  depthTier: QuestionDepth;
  studentAnswer: string;
  studentConfidence: StudentConfidence;
  calibrationQuadrant: CalibrationQuadrant;
  calibrationGap: number; // studentConfidence - finalGrade
  blindSpotAdjusted: boolean;
  aiGrade: Grade;
  finalGrade: Grade;
  wasOverridden: boolean;
  overrideReason?: string;
  wasRepaired?: boolean;
  initialGradeBeforeRepair?: Grade;
  resolvedMisconceptions?: string[];
  attemptStatus?: "graded" | "off_topic" | "insufficient_answer";
  isPromptInjection?: boolean;
  isSample?: boolean;
  confidence: number;
  evidenceChecks: EvidenceCheck[];
  misconceptions: MisconceptionItem[];
  feedbackSummary: string;
  mode: "live" | "demo";
}

export interface StudyConcept {
  id: string;
  deckId: string;
  deckTitle: string;
  title: string;
  summary: string;
  sourceQuote: string;
  pageNumber: number;
  rubric: RubricPoint[];
  schedule: SM2Schedule;
  pastMisconceptions: MisconceptionItem[];
  attempts: AttemptRecord[];
  createdAt: string;
}

export interface ExtractedConceptDraft {
  id: string;
  title: string;
  summary: string;
  sourceQuote: string;
  pageNumber: number;
  rubric: RubricPoint[];
}

export interface GeneratedQuestion {
  question: string;
  depthTier: QuestionDepth;
  targetMisconceptionFocus: string | null;
  hint: string;
  rubricPointIdsTargeted: string[];
  mode: "live" | "demo";
  provider: string;
}

export interface GradingResult {
  status: "graded" | "off_topic" | "insufficient_answer";
  isPromptInjection?: boolean;
  evidenceChecks: EvidenceCheck[];
  misconceptions: MisconceptionItem[];
  strengths: string[];
  socraticHint: string;
  grade: Grade;
  confidence: number;
  feedbackSummary: string;
  mode: "live" | "demo";
  provider: string;
}

export interface LLMRuntimeStatus {
  mode: "live" | "demo";
  provider: "gemini" | "openai" | "groq" | "local-heuristic";
  model: string;
  configuredProviders: Array<"gemini" | "openai" | "groq">;
}
