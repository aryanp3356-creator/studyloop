"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookMarked,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  HelpCircle,
  Loader2,
  MessageSquareWarning,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Target,
  Upload,
} from "lucide-react";
import {
  classifyCalibration,
  CONFIDENCE_METADATA,
  formatIntervalLabel,
  getAdaptiveQuestionDepth,
  getCardStatus,
  getMasteryTier,
  GRADE_METADATA,
  previewReview,
  sortDueQueue,
} from "@/lib/sm2";
import { neutralTopic, selectRubric } from "@/lib/rubric";
import type {
  GeneratedQuestion,
  Grade,
  GradingResult,
  QuestionDepth,
  StudentConfidence,
  StudyConcept,
} from "@/lib/types";

interface StudySessionViewProps {
  concepts: StudyConcept[];
  selectedConceptId: string | null;
  onSelectConcept: (id: string) => void;
  onSaveAttempt: (payload: {
    conceptId: string;
    question: string;
    depthTier: QuestionDepth;
    studentAnswer: string;
    studentConfidence: StudentConfidence;
    grading: GradingResult;
    overrideGrade: Grade;
    overrideReason?: string;
    wasRepaired?: boolean;
    initialGradeBeforeRepair?: Grade;
    resolvedMisconceptions?: string[];
  }) => void;
  onLoadSampleLecture: () => void;
  onNavigateIngest: () => void;
  onNavigateDashboard: () => void;
}

const DEPTH_BADGE_STYLES: Record<
  QuestionDepth,
  { label: string; className: string }
> = {
  recall: {
    label: "Low Mastery · Recall / Define",
    className: "border-[#E6E1D6] bg-[#FAF8F4] text-[#57534E]",
  },
  explain: {
    label: "Medium Mastery · Explain / Compare",
    className: "border-[#DBEAFE] bg-[#EFF6FF] text-[#1D4ED8]",
  },
  apply: {
    label: "High Mastery · Apply / Edge-Case",
    className: "border-[#D3E5DC] bg-[#F1F8F4] text-[#166534]",
  },
};

const OVERRIDE_REASONS = [
  "AI was too strict",
  "AI was too lenient",
  "Self-assessed conceptual gap",
];

type SessionPhase = "answering" | "socratic_repair" | "final_review";

export function StudySessionView({
  concepts,
  selectedConceptId,
  onSelectConcept,
  onSaveAttempt,
  onLoadSampleLecture,
  onNavigateIngest,
  onNavigateDashboard,
}: StudySessionViewProps) {
  const sortedQueue = useMemo(() => sortDueQueue(concepts), [concepts]);
  const dueConcepts = useMemo(
    () => sortedQueue.filter((c) => getCardStatus(c.schedule).isDue),
    [sortedQueue]
  );

  // If selectedConceptId is explicitly provided, show it (supports manual early drill).
  // If null, show the "All caught up" state when no cards are due.
  const activeConcept = useMemo(() => {
    if (selectedConceptId) {
      return concepts.find((c) => c.id === selectedConceptId) ?? null;
    }
    return null;
  }, [concepts, selectedConceptId]);

  const soonestUpcoming = useMemo(() => {
    const scheduled = sortedQueue.filter((c) => !getCardStatus(c.schedule).isDue);
    return scheduled[0] ?? null;
  }, [sortedQueue]);

  const [questionData, setQuestionData] = useState<GeneratedQuestion | null>(null);
  const [isLoadingQuestion, setIsLoadingQuestion] = useState(false);
  const [questionError, setQuestionError] = useState<string | null>(null);

  const [showCitation, setShowCitation] = useState(false);
  const [showHint, setShowHint] = useState(false);

  const [studentConfidence, setStudentConfidence] =
    useState<StudentConfidence | null>(null);
  const [confidenceReminder, setConfidenceReminder] = useState(false);
  const [answerText, setAnswerText] = useState("");
  const [isGrading, setIsGrading] = useState(false);
  const [gradeError, setGradeError] = useState<string | null>(null);

  const [phase, setPhase] = useState<SessionPhase>("answering");
  const [initialGrading, setInitialGrading] = useState<GradingResult | null>(null);
  const [repairAnswerText, setRepairAnswerText] = useState("");
  const [finalGrading, setFinalGrading] = useState<GradingResult | null>(null);
  const [wasRepaired, setWasRepaired] = useState(false);
  const [resolvedMisconceptions, setResolvedMisconceptions] = useState<string[]>([]);

  const [overrideGrade, setOverrideGrade] = useState<Grade>(3);
  const [overrideReason, setOverrideReason] = useState<string>("");

  const requestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const fetchQuestionForConcept = useCallback(async (concept: StudyConcept) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const reqId = ++requestIdRef.current;

    setIsLoadingQuestion(true);
    setQuestionError(null);
    setQuestionData(null);

    const depth = getAdaptiveQuestionDepth(getMasteryTier(concept));

    const tryOnce = async (): Promise<GeneratedQuestion> => {
      const res = await fetch("/api/question", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ concept, depthTier: depth }),
        signal: controller.signal,
      });
      const data = (await res.json()) as Partial<GeneratedQuestion> & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const trimmedQ =
        typeof data.question === "string" ? data.question.trim() : "";
      if (!trimmedQ) {
        throw new Error("Question generator returned empty text.");
      }
      const targets = selectRubric(concept.rubric, data.rubricPointIdsTargeted);
      if (!targets) throw new Error("The question has no valid rubric. Try again.");
      return {
        question: trimmedQ,
        depthTier: data.depthTier ?? depth,
        targetMisconceptionFocus: data.targetMisconceptionFocus ?? null,
        hint:
          typeof data.hint === "string" && data.hint.trim()
            ? data.hint.trim()
            : "Try explaining one step at a time.",
        rubricPointIdsTargeted: targets.map((point) => point.id),
        mode: data.mode === "live" ? "live" : "demo",
        provider: data.provider || "local-heuristic",
      };
    };

    try {
      let generated: GeneratedQuestion;
      try {
        generated = await tryOnce();
      } catch (firstErr) {
        if (controller.signal.aborted || reqId !== requestIdRef.current) return;
        // Automatic single retry on empty/failed generation
        generated = await tryOnce().catch((secondErr) => {
          throw secondErr instanceof Error ? secondErr : firstErr;
        });
      }

      if (controller.signal.aborted || reqId !== requestIdRef.current) return;
      setQuestionData(generated);
      setQuestionError(null);
    } catch (err) {
      if (controller.signal.aborted || reqId !== requestIdRef.current) return;
      setQuestionData(null);
      setQuestionError(
        err instanceof Error
          ? err.message
          : "Could not generate a question right now."
      );
    } finally {
      if (!controller.signal.aborted && reqId === requestIdRef.current) {
        setIsLoadingQuestion(false);
      }
    }
  }, []);

  // Load adaptive question whenever activeConcept changes
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setPhase("answering");
      setIsGrading(false);
      setAnswerText("");
      setRepairAnswerText("");
      setStudentConfidence(null);
      setConfidenceReminder(false);
      setInitialGrading(null);
      setFinalGrading(null);
      setWasRepaired(false);
      setResolvedMisconceptions([]);
      setGradeError(null);
      setShowCitation(false);
      setShowHint(false);

      if (!activeConcept) {
        abortControllerRef.current?.abort();
        setQuestionData(null);
        setQuestionError(null);
        setIsLoadingQuestion(false);
        return;
      }

      fetchQuestionForConcept(activeConcept);
    });

    return () => {
      active = false;
      abortControllerRef.current?.abort();
    };
  }, [activeConcept?.id, fetchQuestionForConcept]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleRetryQuestion() {
    if (!activeConcept) return;
    fetchQuestionForConcept(activeConcept);
  }

  async function handleInitialSubmit() {
    if (
      !activeConcept ||
      !questionData ||
      !questionData.question.trim() ||
      questionError
    ) {
      return;
    }
    if (!studentConfidence) {
      setConfidenceReminder(true);
      return;
    }
    if (!answerText.trim()) return;

    setConfidenceReminder(false);
    setGradeError(null);
    setIsGrading(true);
    const signal = abortControllerRef.current?.signal;

    try {
      const res = await fetch("/api/grade", {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          concept: activeConcept,
          question: questionData.question,
          rubricPointIdsTargeted: questionData.rubricPointIdsTargeted,
          studentAnswer: answerText,
        }),
      });
      const data = await res.json();
      if (signal?.aborted) return;
      if (!res.ok) {
        setGradeError(data.error || "Grading failed.");
        return;
      }

      const grading = data as GradingResult;
      setInitialGrading(grading);

      // Skip Socratic Repair for prompt injection, off-topic, insufficient, or grade 0 responses
      const shouldSkipRepair =
        Boolean(grading.isPromptInjection) ||
        grading.status !== "graded" ||
        grading.grade === 0 ||
        grading.grade >= 4;

      if (!shouldSkipRepair) {
        // Prevent Socratic Repair from leaking answers: auto-collapse source quote & hint
        setShowCitation(false);
        setShowHint(false);
        setPhase("socratic_repair");
        setRepairAnswerText("");
      } else {
        setFinalGrading(grading);
        setOverrideGrade(grading.grade);
        setOverrideReason("");
        setPhase("final_review");
      }
    } catch {
      if (signal?.aborted) return;
      setGradeError("Network error while grading your explanation.");
    } finally {
      if (!signal?.aborted) setIsGrading(false);
    }
  }

  async function handleRepairSubmit() {
    if (!activeConcept || !questionData || !initialGrading || !repairAnswerText.trim()) {
      return;
    }

    setGradeError(null);
    setIsGrading(true);
    const signal = abortControllerRef.current?.signal;

    try {
      const prevMisLabels = initialGrading.misconceptions.map((m) => m.label);
      const res = await fetch("/api/grade", {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          concept: activeConcept,
          question: questionData.question,
          rubricPointIdsTargeted: questionData.rubricPointIdsTargeted,
          studentAnswer: repairAnswerText,
          previousMisconceptionLabels: prevMisLabels,
        }),
      });
      const data = await res.json();
      if (signal?.aborted) return;
      if (!res.ok) {
        setGradeError(data.error || "Repair grading failed.");
        return;
      }

      const repaired = data as GradingResult & { resolvedMisconceptions?: string[] };
      setFinalGrading(repaired);
      setWasRepaired(true);
      setResolvedMisconceptions(repaired.resolvedMisconceptions ?? []);
      setOverrideGrade(repaired.grade);
      setOverrideReason("");
      setPhase("final_review");
    } catch {
      if (signal?.aborted) return;
      setGradeError("Network error while grading repaired explanation.");
    } finally {
      if (!signal?.aborted) setIsGrading(false);
    }
  }

  function handleRevealWithoutRepair() {
    if (!initialGrading) return;
    setFinalGrading(initialGrading);
    setWasRepaired(false);
    setResolvedMisconceptions([]);
    setOverrideGrade(initialGrading.grade);
    setOverrideReason("");
    setPhase("final_review");
  }

  function handleCommitAndNext() {
    if (!activeConcept || !questionData || !finalGrading || !studentConfidence) {
      return;
    }

    const effectiveAnswer =
      wasRepaired && repairAnswerText.trim() ? repairAnswerText : answerText;

    onSaveAttempt({
      conceptId: activeConcept.id,
      question: questionData.question,
      depthTier: questionData.depthTier,
      studentAnswer: effectiveAnswer,
      studentConfidence,
      grading: finalGrading,
      overrideGrade,
      overrideReason:
        overrideGrade !== finalGrading.grade
          ? overrideReason || "Manual student calibration"
          : undefined,
      wasRepaired,
      initialGradeBeforeRepair: wasRepaired ? initialGrading?.grade : undefined,
      resolvedMisconceptions,
    });
  }

  // Empty workspace state
  if (concepts.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-[#E6E1D6] bg-white p-10 text-center shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#D3E5DC] bg-[#F1F8F4] text-[#1F6F50]">
          <BookMarked className="h-5 w-5" />
        </div>
        <h1 className="mt-4 font-editorial text-3xl font-medium tracking-tight text-[#18181B]">
          Start a focused study loop
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#57534E]">
          Paste lecture notes or upload a PDF to extract atomic concepts with page
          citations—or load a ready-made Operating Systems lecture in one click.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            id="btn-empty-load-sample"
            type="button"
            onClick={onLoadSampleLecture}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1F6F50] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#195940] cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            Load Sample Lecture (OS 301)
          </button>
          <button
            id="btn-empty-go-ingest"
            type="button"
            onClick={onNavigateIngest}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] px-4 py-2.5 text-sm font-medium text-[#18181B] transition hover:bg-[#F3EFE6] cursor-pointer"
          >
            <Upload className="h-4 w-4 text-[#57534E]" />
            Ingest PDF or Notes
          </button>
        </div>
      </div>
    );
  }

  const liveSchedulePreview =
    activeConcept && studentConfidence
      ? previewReview(activeConcept.schedule, overrideGrade, studentConfidence)
      : null;

  const liveCalibration =
    studentConfidence && phase === "final_review"
      ? classifyCalibration(studentConfidence, overrideGrade)
      : null;

  const questionReady =
    Boolean(questionData && questionData.question.trim().length > 0) &&
    !isLoadingQuestion &&
    !questionError;

  const repairTopics = activeConcept && questionData && phase === "socratic_repair"
    ? selectRubric(activeConcept.rubric, questionData.rubricPointIdsTargeted)
    : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      {/* Main Study Stage */}
      <div className="space-y-5">
        {!activeConcept ? (
          <div
            id="all-caught-up-card"
            className="rounded-xl border border-[#D3E5DC] bg-white p-10 text-center shadow-[0_1px_2px_rgba(24,24,27,0.04)]"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#D3E5DC] bg-[#F1F8F4] text-[#1F6F50]">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <h1 className="mt-4 font-editorial text-2xl font-medium text-[#18181B]">
              You’re caught up for now
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#57534E]">
              Every concept has an exact SM-2 review timestamp in the future.
              {soonestUpcoming && (
                <>
                  {" "}
                  Next up: <strong>{soonestUpcoming.title}</strong>{" "}
                  <span className="font-mono-metric font-medium text-[#18181B]">
                    ({getCardStatus(soonestUpcoming.schedule).relativeLabel})
                  </span>
                  .
                </>
              )}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onNavigateDashboard}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1F6F50] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#195940] cursor-pointer"
              >
                <BarChart3 className="h-4 w-4" />
                View Mastery Dashboard
              </button>
              {soonestUpcoming && (
                <button
                  type="button"
                  onClick={() => onSelectConcept(soonestUpcoming.id)}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] px-4 py-2.5 text-sm font-medium text-[#18181B] transition hover:bg-[#F3EFE6] cursor-pointer"
                >
                  <Clock className="h-4 w-4 text-[#57534E]" />
                  Practice Early
                </button>
              )}
            </div>
          </div>
        ) : (
          <article className="rounded-xl border border-[#E6E1D6] bg-white p-6 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
            {/* Card Meta Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE4] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
                  <span className="font-medium text-[#57534E]">
                    {activeConcept.deckTitle}
                  </span>
                  <span>·</span>
                  <span className="rounded border border-[#DBEAFE] bg-[#EFF6FF] px-1.5 py-0.5 font-mono-metric text-[11px] font-medium text-[#1D4ED8]">
                    Page {activeConcept.pageNumber}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                      DEPTH_BADGE_STYLES[
                        questionData?.depthTier ??
                          getAdaptiveQuestionDepth(getMasteryTier(activeConcept))
                      ].className
                    }`}
                  >
                    {
                      DEPTH_BADGE_STYLES[
                        questionData?.depthTier ??
                          getAdaptiveQuestionDepth(getMasteryTier(activeConcept))
                      ].label
                    }
                  </span>
                  {activeConcept.attempts.some((a) => a.isSample) && (
                      <span className="rounded border border-[#E6E1D6] bg-[#FAF8F4] px-1.5 py-0.5 text-[10px] font-medium text-[#78716C]">
                        Sample History
                      </span>
                    )}
                </div>
                <h1 className="mt-1.5 font-editorial text-2xl font-medium tracking-tight text-[#18181B]">
                  {activeConcept.title}
                </h1>
              </div>

              <div className="flex items-center gap-2 font-mono-metric text-xs text-[#57534E]">
                <span className="rounded-md border border-[#E6E1D6] bg-[#FAF8F4] px-2.5 py-1">
                  EF {activeConcept.schedule.easinessFactor.toFixed(2)}
                </span>
                <span className="rounded-md border border-[#E6E1D6] bg-[#FAF8F4] px-2.5 py-1">
                  Rep {activeConcept.schedule.repetitions}
                </span>
                {activeConcept.schedule.intervalDays > 0 && (
                  <span className="rounded-md border border-[#E6E1D6] bg-[#FAF8F4] px-2.5 py-1">
                    {formatIntervalLabel(activeConcept.schedule.intervalDays)}
                  </span>
                )}
              </div>
            </div>

            {/* Adaptive Misconception Focus Callout */}
            {phase !== "socratic_repair" && questionData?.targetMisconceptionFocus && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
                <Target className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                <div>
                  <span className="font-semibold">
                    Self-Improving Adaptive Focus:
                  </span>{" "}
                  Targeting past misconception —{" "}
                  <em>“{questionData.targetMisconceptionFocus}”</em>
                </div>
              </div>
            )}

            {/* Question Prompt */}
            <div className="mt-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                  {phase === "socratic_repair" ? "One more try" : "Conceptual Prompt"}
                </span>

                {/* Hide source citation & rubric hint during Socratic Repair to prevent answer leaks */}
                {phase !== "socratic_repair" ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowHint((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#57534E] transition hover:text-[#18181B] cursor-pointer"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      {showHint ? "Hide Rubric Focus" : "Rubric Focus"}
                    </button>
                    <button
                      id="btn-toggle-citation"
                      type="button"
                      onClick={() => setShowCitation((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] transition hover:underline cursor-pointer"
                    >
                      Source Quote (p.{activeConcept.pageNumber})
                      {showCitation ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] font-medium text-[#B45309]">
                    Question and source hidden until feedback
                  </span>
                )}
              </div>

              {/* Even a valid "why" question can state the outcome in its premise. */}
              {phase === "socratic_repair" ? (
                <p className="mt-2.5 font-editorial text-xl leading-relaxed text-[#18181B]">
                  Use the hint to revise your explanation in your own words.
                </p>
              ) : isLoadingQuestion ? (
                <div className="mt-3 flex items-center gap-2 py-3 text-sm text-[#78716C]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#1F6F50]" />
                  Calibrating question to your mastery tier…
                </div>
              ) : questionError ? (
                <div
                  id="question-error-card"
                  role="alert"
                  className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3.5 text-sm text-[#991B1B]"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <div className="font-semibold">
                        Failed to generate a prompt
                      </div>
                      <p className="text-xs">{questionError}</p>
                    </div>
                  </div>
                  <button
                    id="btn-retry-question"
                    type="button"
                    onClick={handleRetryQuestion}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#991B1B] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#7F1D1D] cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                </div>
              ) : (
                <p
                  id="study-question-text"
                  className="mt-2.5 font-editorial text-xl leading-relaxed text-[#18181B]"
                >
                  {questionData?.question}
                </p>
              )}

              {phase !== "socratic_repair" && showHint && questionData && (
                <div className="mt-3 rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] px-3.5 py-2.5 text-xs text-[#57534E]">
                  <strong className="text-[#18181B]">Hint:</strong>{" "}
                  {questionData.hint}
                </div>
              )}

              {phase !== "socratic_repair" && showCitation && (
                <blockquote
                  id="source-excerpt-box"
                  className="mt-3 rounded-lg border border-[#DBEAFE] bg-[#F8FAFF] px-4 py-3 text-xs leading-relaxed text-[#334155]"
                >
                  <div className="mb-1 font-mono-metric text-[11px] font-semibold text-[#1D4ED8]">
                    Source Excerpt · Page {activeConcept.pageNumber}
                  </div>
                  “{activeConcept.sourceQuote}”
                </blockquote>
              )}
            </div>

            {/* PHASE 1: Answering + Confidence Calibration Picker */}
            {phase === "answering" && (
              <div className="mt-6 space-y-4">
                <div
                  className={`rounded-lg border p-3.5 transition ${
                    confidenceReminder
                      ? "border-[#FCA5A5] bg-[#FEF2F2]"
                      : "border-[#E6E1D6] bg-[#FAF8F4]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#18181B]">
                      Before submitting: How sure are you?{" "}
                      <span className="font-normal text-[#57534E]">
                        (Confidence Calibration)
                      </span>
                    </span>
                    {confidenceReminder && (
                      <span className="text-xs font-medium text-[#B91C1C]">
                        Pick 1–5 to track blind spots
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5 grid grid-cols-5 gap-1.5">
                    {([1, 2, 3, 4, 5] as StudentConfidence[]).map((conf) => {
                      const active = studentConfidence === conf;
                      return (
                        <button
                          key={conf}
                          id={`btn-confidence-${conf}`}
                          aria-pressed={active}
                          disabled={isGrading}
                          type="button"
                          onClick={() => {
                            setStudentConfidence(conf);
                            setConfidenceReminder(false);
                          }}
                          className={`rounded-md border px-2 py-1.5 text-center transition cursor-pointer ${
                            active
                              ? "border-[#1F6F50] bg-[#1F6F50] text-white shadow-xs"
                              : "border-[#E6E1D6] bg-white text-[#3F3F46] hover:border-[#C7C0B3]"
                          }`}
                        >
                          <div className="font-mono-metric text-xs font-semibold">
                            {conf}
                          </div>
                          <div
                            className={`text-[10px] ${
                              active ? "text-[#D3E5DC]" : "text-[#78716C]"
                            }`}
                          >
                            {CONFIDENCE_METADATA[conf].short}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label htmlFor="textarea-student-answer" className="sr-only">
                    Your conceptual explanation
                  </label>
                  <textarea
                    id="textarea-student-answer"
                    rows={5}
                    disabled={isGrading || !questionReady}
                    value={answerText}
                    onChange={(e) => setAnswerText(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                        e.preventDefault();
                        handleInitialSubmit();
                      }
                    }}
                    placeholder="Explain the mechanism in your own words (paraphrasing is encouraged; avoid copying buzzwords without explaining how they work)…"
                    className="w-full rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] p-3.5 text-sm leading-relaxed text-[#18181B] placeholder:text-[#A8A29E] focus:border-[#1F6F50] focus:bg-white focus:outline-none disabled:opacity-60"
                  />
                </div>

                {gradeError && (
                  <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
                    {gradeError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={handleRetryQuestion}
                    disabled={isGrading || isLoadingQuestion}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534E] transition hover:text-[#18181B] cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    New Prompt
                  </button>

                  <button
                    id="btn-submit-answer"
                    type="button"
                    onClick={handleInitialSubmit}
                    disabled={isGrading || !questionReady || !answerText.trim()}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#1F6F50] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#195940] disabled:opacity-45 cursor-pointer"
                  >
                    {isGrading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    {isGrading ? "Evaluating Concept…" : "Check Understanding"}
                  </button>
                </div>
              </div>
            )}

            {/* PHASE 2: 1-Turn Socratic Repair Loop */}
            {phase === "socratic_repair" && initialGrading && (
              <div
                id="socratic-repair-panel"
                className="mt-6 space-y-4 rounded-xl border border-[#FDE68A] bg-[#FFFDF7] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <RotateCcw className="h-4 w-4 text-[#B45309]" />
                    <h2 className="text-sm font-semibold text-[#92400E]">
                      Socratic Repair · Try once more with a hint
                    </h2>
                  </div>
                  <span className="rounded border border-[#FDE68A] bg-[#FEF3C7] px-2 py-0.5 font-mono-metric text-[11px] font-medium text-[#92400E]">
                    Confidence{" "}
                    {studentConfidence}/5
                  </span>
                </div>

                <div id="repair-topics" className="flex flex-wrap gap-1.5" aria-label="Question topics">
                  {repairTopics?.map((point, index) => (
                    <span
                      key={point.id}
                      className="rounded-md border border-[#E6E1D6] bg-white px-2.5 py-1 text-xs font-medium text-[#57534E]"
                    >
                      {neutralTopic(point.criterion, index)}
                    </span>
                  ))}
                </div>

                {/* 1-Sentence Non-Spoiling Socratic Hint */}
                <div className="rounded-lg border border-[#F59E0B]/30 bg-white p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#B45309]">
                    Socratic Hint
                  </div>
                  <p
                    id="socratic-hint-text"
                    className="mt-1 text-sm leading-relaxed text-[#18181B]"
                  >
                    {initialGrading.socraticHint}
                  </p>
                </div>

                <div className="rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] px-3 py-2 text-xs text-[#57534E]">
                  <strong>Your first attempt:</strong> {answerText}
                </div>

                <div>
                  <label
                    htmlFor="textarea-repair-answer"
                    className="block text-xs font-semibold text-[#18181B]"
                  >
                    Try Once More (incorporate the hint above):
                  </label>
                  <textarea
                    id="textarea-repair-answer"
                    rows={4}
                    disabled={isGrading}
                    value={repairAnswerText}
                    onChange={(e) => setRepairAnswerText(e.target.value)}
                    placeholder="Revise or expand your explanation targeting the missing mechanism…"
                    className="mt-1.5 w-full rounded-lg border border-[#E6E1D6] bg-white p-3 text-sm leading-relaxed text-[#18181B] placeholder:text-[#A8A29E] focus:border-[#1F6F50] focus:outline-none"
                  />
                </div>

                {gradeError && (
                  <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
                    {gradeError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    id="btn-reveal-finish"
                    type="button"
                    disabled={isGrading}
                    onClick={handleRevealWithoutRepair}
                    className="rounded-lg border border-[#E6E1D6] bg-white px-3.5 py-2 text-xs font-medium text-[#57534E] transition hover:bg-[#FAF8F4] hover:text-[#18181B] cursor-pointer"
                  >
                    Reveal &amp; Finish
                  </button>

                  <button
                    id="btn-submit-repair"
                    type="button"
                    onClick={handleRepairSubmit}
                    disabled={isGrading || !repairAnswerText.trim()}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#1F6F50] px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-[#195940] disabled:opacity-45 cursor-pointer"
                  >
                    {isGrading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    {isGrading ? "Re-evaluating…" : "Submit Repaired Answer"}
                  </button>
                </div>
              </div>
            )}

            {/* PHASE 3: Full Evidence Breakdown, Calibration & Human-in-the-Loop Override */}
            {phase === "final_review" && finalGrading && (
              <div id="final-review-panel" className="mt-6 space-y-5">
                {/* Repair Resolution Banner */}
                {wasRepaired &&
                  initialGrading &&
                  (finalGrading.grade > initialGrading.grade ||
                    resolvedMisconceptions.length > 0) && (
                    <div
                      id="repair-resolved-banner"
                      className="flex items-start gap-2.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-3.5 text-sm text-[#065F46]"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
                      <div>
                        <div className="font-semibold">
                          Socratic Repair Resolved! Grade improved{" "}
                          <span className="font-mono-metric">
                            {initialGrading.grade}/5 → {finalGrading.grade}/5
                          </span>
                        </div>
                        {resolvedMisconceptions.length > 0 && (
                          <div className="mt-0.5 text-xs">
                            Cleared misconception:{" "}
                            <strong>{resolvedMisconceptions.join(", ")}</strong>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                {/* Confidence Calibration Card */}
                {liveCalibration && studentConfidence && (
                  <div
                    id="calibration-result-card"
                    className={`rounded-lg border p-4 ${
                      liveCalibration.isBlindSpot
                        ? "border-[#FCA5A5] bg-[#FEF2F2]"
                        : liveCalibration.quadrant === "mastered"
                          ? "border-[#D3E5DC] bg-[#F1F8F4]"
                          : "border-[#E6E1D6] bg-[#FAF8F4]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {liveCalibration.isBlindSpot ? (
                          <AlertTriangle className="h-4 w-4 text-[#B91C1C]" />
                        ) : (
                          <Target className="h-4 w-4 text-[#1F6F50]" />
                        )}
                        <span className="text-sm font-semibold text-[#18181B]">
                          Confidence Calibration: {liveCalibration.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 font-mono-metric text-xs">
                        <span className="rounded border border-[#E6E1D6] bg-white px-2 py-0.5 text-[#3F3F46]">
                          Conf {studentConfidence}/5
                        </span>
                        <span className="rounded border border-[#E6E1D6] bg-white px-2 py-0.5 text-[#3F3F46]">
                          {overrideGrade !== finalGrading.grade
                            ? `AI: ${finalGrading.grade}/5 · Override: ${overrideGrade}/5`
                            : `AI: ${finalGrading.grade}/5`}
                        </span>
                        <span className="rounded border border-[#E6E1D6] bg-white px-2 py-0.5 text-[#3F3F46]">
                          Gap{" "}
                          {liveCalibration.gap > 0
                            ? `+${liveCalibration.gap}`
                            : liveCalibration.gap}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Rubric Evidence Breakdown */}
                <div className="rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
                        {finalGrading.isPromptInjection
                          ? "Off-Topic / Prompt-Injection Guard"
                          : "Evidence-First Rubric Breakdown"}
                      </h3>
                      <p className="mt-0.5 text-sm text-[#18181B]">
                        {finalGrading.feedbackSummary}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 font-mono-metric text-xs">
                      <span className="rounded border border-[#E6E1D6] bg-white px-2 py-1 text-[#57534E]">
                        AI: {finalGrading.grade}/5
                      </span>
                      <span className="rounded border border-[#E6E1D6] bg-white px-2 py-1 text-[#57534E]">
                        Conf {Math.round(finalGrading.confidence * 100)}%
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {finalGrading.evidenceChecks.map((check) => {
                      const badge =
                        check.status === "hit"
                          ? "border-[#D3E5DC] bg-[#F1F8F4] text-[#166534]"
                          : check.status === "partial"
                            ? "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
                            : "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]";
                      return (
                        <div
                          key={check.rubricPointId}
                          className="rounded-md border border-[#E6E1D6] bg-white p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#18181B]">
                              {check.criterion}
                            </span>
                            <span
                              className={`rounded border px-2 py-0.5 font-mono-metric text-[10px] font-semibold uppercase ${badge}`}
                            >
                              {check.status}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[#57534E]">
                            {check.evidence}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Misconceptions Caught */}
                {finalGrading.misconceptions.length > 0 && (
                  <div
                    id="misconceptions-caught-box"
                    className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-4 space-y-2"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#991B1B]">
                      <MessageSquareWarning className="h-4 w-4" />
                      Misconceptions Caught
                    </div>
                    {finalGrading.misconceptions.map((m, idx) => (
                      <div
                        key={idx}
                        className="rounded-md border border-[#FECACA] bg-white p-3 text-xs"
                      >
                        <div className="font-semibold text-[#991B1B]">
                          {m.label}
                        </div>
                        <p className="mt-1 text-[#57534E]">{m.explanation}</p>
                        <p className="mt-1.5 text-[#166534]">
                          <strong>Correction:</strong> {m.correction}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Human-in-the-Loop Grade Override + Live SM-2 Preview */}
                <div className="rounded-xl border border-[#E6E1D6] bg-white p-4 shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#18181B]">
                        Human-in-the-Loop SM-2 Rating
                      </h3>
                      <p className="text-xs text-[#57534E]">
                        Keep the AI’s grade or override 0–5 before updating your
                        spaced-repetition schedule.
                      </p>
                    </div>
                    {overrideGrade !== finalGrading.grade && (
                      <span
                        id="override-summary-pill"
                        className="rounded-full border border-[#DBEAFE] bg-[#EFF6FF] px-2.5 py-0.5 font-mono-metric text-[11px] font-medium text-[#1D4ED8]"
                      >
                        AI: {finalGrading.grade}/5 · Override: {overrideGrade}/5
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-6 gap-1.5">
                    {([0, 1, 2, 3, 4, 5] as Grade[]).map((g) => {
                      const active = overrideGrade === g;
                      return (
                        <button
                          key={g}
                          id={`btn-grade-${g}`}
                          aria-pressed={active}
                          type="button"
                          onClick={() => setOverrideGrade(g)}
                          className={`rounded-lg border px-2 py-2 text-center transition cursor-pointer ${
                            active
                              ? "border-[#18181B] bg-[#18181B] text-white"
                              : "border-[#E6E1D6] bg-[#FAF8F4] text-[#3F3F46] hover:border-[#C7C0B3]"
                          }`}
                        >
                          <div className="font-mono-metric text-sm font-semibold">
                            {g}
                          </div>
                          <div
                            className={`text-[10px] ${
                              active ? "text-[#D4D4D8]" : "text-[#78716C]"
                            }`}
                          >
                            {GRADE_METADATA[g].short}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {overrideGrade !== finalGrading.grade && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-[#78716C]">Reason:</span>
                      {OVERRIDE_REASONS.map((reason) => (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => setOverrideReason(reason)}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] transition cursor-pointer ${
                            overrideReason === reason
                              ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                              : "border-[#E6E1D6] bg-[#FAF8F4] text-[#57534E] hover:border-[#C7C0B3]"
                          }`}
                        >
                          {reason}
                        </button>
                      ))}
                    </div>
                  )}

                  {liveSchedulePreview && (
                    <div
                      id="sm2-preview-bar"
                      className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFECE4] pt-3"
                    >
                      <div aria-live="polite" aria-atomic="true" className="font-mono-metric text-xs text-[#57534E]">
                        Next review:{" "}
                        <strong className="text-[#18181B]">
                          {formatIntervalLabel(liveSchedulePreview.intervalDays)}
                        </strong>{" "}
                        · EF {liveSchedulePreview.easinessFactor.toFixed(2)} · Rep{" "}
                        {liveSchedulePreview.repetitions}
                        {liveSchedulePreview.explanation && (
                          <p id="interval-explanation" className="mt-1 font-sans text-xs leading-relaxed text-[#92400E]">
                            {liveSchedulePreview.explanation}
                          </p>
                        )}
                      </div>

                      <button
                        id="btn-save-sm2-next"
                        type="button"
                        onClick={handleCommitAndNext}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#1F6F50] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#195940] cursor-pointer"
                      >
                        Save to SM-2 &amp; Next Card
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </article>
        )}
      </div>

      {/* Right Queue Sidebar */}
      <aside className="space-y-4">
        <div className="rounded-xl border border-[#E6E1D6] bg-white p-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="flex items-center justify-between border-b border-[#EFECE4] pb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
              Study Queue
            </h2>
            <span
              id="sidebar-due-badge"
              className="rounded-full bg-[#F1F8F4] px-2 py-0.5 font-mono-metric text-[11px] font-medium text-[#166534]"
            >
              {dueConcepts.length} due
            </span>
          </div>

          <div className="mt-3 max-h-[540px] space-y-1.5 overflow-y-auto pr-1">
            {sortedQueue.map((concept) => {
              const status = getCardStatus(concept.schedule);
              const isSelected = activeConcept?.id === concept.id;
              const tier = getMasteryTier(concept);
              const hasMisconception = concept.pastMisconceptions.length > 0;
              const isSampleOnly =
                concept.attempts.length > 0 &&
                concept.attempts.every((a) => a.isSample);

              return (
                <button
                  key={concept.id}
                  data-queue-concept-id={concept.id}
                  data-due-status={status.status}
                  data-is-due={status.isDue ? "true" : "false"}
                  type="button"
                  onClick={() => onSelectConcept(concept.id)}
                  className={`w-full rounded-lg border p-2.5 text-left transition cursor-pointer ${
                    isSelected
                      ? "border-[#1F6F50] bg-[#F1F8F4]"
                      : "border-transparent bg-[#FAF8F4] hover:border-[#E6E1D6]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold leading-snug text-[#18181B]">
                      {concept.title}
                    </span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 font-mono-metric text-[10px] font-medium ${
                        status.status === "overdue"
                          ? "bg-[#FEF2F2] text-[#B91C1C]"
                          : status.isDue
                            ? "bg-[#ECFDF5] text-[#166534]"
                            : status.hoursUntilDue > 0 &&
                                status.hoursUntilDue <= 12
                              ? "bg-[#FFFBEB] text-[#B45309]"
                              : "bg-white text-[#78716C]"
                      }`}
                    >
                      {status.relativeLabel}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#78716C]">
                    <span className="capitalize">
                      {tier} · p.{concept.pageNumber}
                      {isSampleOnly ? " · sample" : ""}
                    </span>
                    {hasMisconception && (
                      <span className="inline-flex items-center gap-0.5 text-[#B45309]">
                        <ShieldAlert className="h-3 w-3" />
                        trap
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
