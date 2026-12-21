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
  onTryBiology: () => void;
  onNavigateIngest: () => void;
  onNavigateDashboard: () => void;
}

function formatFriendlyInterval(intervalDays: number): string {
  if (intervalDays > 0 && intervalDays < 1) {
    const hours = Math.max(1, Math.round(intervalDays * 24));
    return `In ${hours} hour${hours === 1 ? "" : "s"}`;
  }
  if (intervalDays === 1) return "In 1 day";
  return `In ${intervalDays} days`;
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
  onTryBiology,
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
  const [showAdjustGrade, setShowAdjustGrade] = useState(false);
  const [showTechDetails, setShowTechDetails] = useState(false);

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
      setShowAdjustGrade(false);
      setShowTechDetails(false);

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
        setShowAdjustGrade(false);
        setShowTechDetails(false);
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
      setShowAdjustGrade(false);
      setShowTechDetails(false);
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
    setShowAdjustGrade(false);
    setShowTechDetails(false);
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
            id="btn-empty-try-bio"
            type="button"
            onClick={onTryBiology}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E1D6] bg-white px-4 py-2.5 text-sm font-medium text-[#57534E] transition hover:border-[#C7C0B3] hover:text-[#18181B] cursor-pointer"
          >
            Try High School Biology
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

  const verdictHeadline = (() => {
    if (!finalGrading) return "";
    if (finalGrading.isPromptInjection) {
      return `${overrideGrade}/5 — That looked like a prompt override, not an answer`;
    }
    if (finalGrading.status === "off_topic") {
      return `${overrideGrade}/5 — Off-topic answer`;
    }
    if (finalGrading.status === "insufficient_answer") {
      return `${overrideGrade}/5 — Too brief to grade`;
    }
    if (liveCalibration?.isBlindSpot) {
      return `${overrideGrade}/5 — Blind Spot: You were sure, but missed this`;
    }
    if (overrideGrade === 5) return "5/5 — Nailed it!";
    if (overrideGrade === 4) return "4/5 — Strong grasp!";
    if (overrideGrade === 3) return "3/5 — Right idea, a few gaps left";
    if (overrideGrade === 2) return "2/5 — Good start, one piece missing";
    if (overrideGrade === 1) return "1/5 — Partial recall, worth reviewing";
    return "0/5 — Missed this one";
  })();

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

              {phase !== "final_review" && (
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
              )}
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
                {phase === "answering" ? (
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
                ) : phase === "socratic_repair" ? (
                  <span className="text-[11px] font-medium text-[#92400E]">
                    Question and source hidden until feedback
                  </span>
                ) : null}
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

              {phase === "answering" && showHint && questionData && (
                <div className="mt-3 rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] px-3.5 py-2.5 text-xs text-[#57534E]">
                  <strong className="text-[#18181B]">Hint:</strong>{" "}
                  {questionData.hint}
                </div>
              )}

              {phase === "answering" && showCitation && (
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
                  <p
                    id="confidence-helper-text"
                    className="mt-2 text-[11px] text-[#78716C]"
                  >
                    Pick how sure you feel before submitting — confident mistakes get
                    reviewed sooner.
                  </p>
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

            {/* PHASE 2: 1-Turn Socratic Repair Loop (spoiler-proof, visually calmer) */}
            {phase === "socratic_repair" && initialGrading && (
              <div
                id="socratic-repair-panel"
                className="mt-6 space-y-4 rounded-xl border border-[#E6DEC8] bg-[#FFFDF8] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <RotateCcw className="h-4 w-4 text-[#92400E]" />
                    <h2 className="text-sm font-semibold text-[#18181B]">
                      Socratic Repair · Try once more with a hint
                    </h2>
                  </div>
                  <span className="font-mono-metric text-[11px] text-[#78716C]">
                    Confidence {studentConfidence}/5
                  </span>
                </div>

                <div id="repair-topics" className="flex flex-wrap gap-1.5" aria-label="Question topics">
                  {repairTopics?.map((point, index) => (
                    <span
                      key={point.id}
                      className="rounded-full border border-[#E6DEC8] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#57534E]"
                    >
                      {neutralTopic(point.criterion, index)}
                    </span>
                  ))}
                </div>

                {/* 1-Sentence Non-Spoiling Socratic Hint */}
                <div className="rounded-lg border border-[#E6DEC8] bg-white px-4 py-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#92400E]">
                    Hint
                  </div>
                  <p
                    id="socratic-hint-text"
                    className="mt-1 text-sm leading-relaxed text-[#18181B]"
                  >
                    {initialGrading.socraticHint}
                  </p>
                </div>

                <p className="text-xs leading-relaxed text-[#78716C]">
                  <span className="font-medium text-[#57534E]">Your first try:</span>{" "}
                  “{answerText}”
                </p>

                <div>
                  <label
                    htmlFor="textarea-repair-answer"
                    className="block text-xs font-medium text-[#18181B]"
                  >
                    Try once more
                  </label>
                  <textarea
                    id="textarea-repair-answer"
                    rows={3}
                    disabled={isGrading}
                    value={repairAnswerText}
                    onChange={(e) => setRepairAnswerText(e.target.value)}
                    placeholder="Revise your explanation using the hint above…"
                    className="mt-1.5 w-full rounded-lg border border-[#E6E1D6] bg-white p-3 text-sm leading-relaxed text-[#18181B] placeholder:text-[#A8A29E] focus:border-[#1F6F50] focus:outline-none"
                  />
                </div>

                {gradeError && (
                  <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
                    {gradeError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    id="btn-reveal-finish"
                    type="button"
                    disabled={isGrading}
                    onClick={handleRevealWithoutRepair}
                    className="text-xs font-medium text-[#57534E] underline-offset-4 transition hover:text-[#18181B] hover:underline cursor-pointer"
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
                    {isGrading ? "Re-evaluating…" : "Submit Retry"}
                  </button>
                </div>
              </div>
            )}

            {/* PHASE 3: Calm Default Feedback Card (Progressive Disclosure) */}
            {phase === "final_review" && finalGrading && (
              <div id="final-review-panel" className="mt-6 space-y-4">
                {/* Main Calm Verdict Card */}
                <div
                  id="calibration-result-card"
                  className={`rounded-xl border p-6 space-y-4 ${
                    liveCalibration?.isBlindSpot
                      ? "border-[#F3C6C6] bg-[#FEF9F9]"
                      : overrideGrade >= 4
                        ? "border-[#D3E5DC] bg-[#F7FBF9]"
                        : "border-[#E6E1D6] bg-[#FAF8F4]"
                  }`}
                >
                  {/* Repair Resolution Pill (when student improved on retry) */}
                  {wasRepaired &&
                    initialGrading &&
                    (finalGrading.grade > initialGrading.grade ||
                      resolvedMisconceptions.length > 0) && (
                      <div
                        id="repair-resolved-banner"
                        className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-medium text-[#065F46]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                        <span>
                          Socratic repair worked:{" "}
                          <span className="font-mono-metric">
                            {initialGrading.grade}/5 → {finalGrading.grade}/5
                          </span>
                        </span>
                        {resolvedMisconceptions.length > 0 && (
                          <span className="text-[#047857]">
                            · Cleared: {resolvedMisconceptions.join(", ")}
                          </span>
                        )}
                      </div>
                    )}

                  {/* Big Plain-English Verdict Headline */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {liveCalibration?.isBlindSpot ? (
                        <AlertTriangle className="h-5 w-5 shrink-0 text-[#B91C1C]" />
                      ) : overrideGrade >= 4 ? (
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-[#1F6F50]" />
                      ) : (
                        <Target className="h-5 w-5 shrink-0 text-[#57534E]" />
                      )}
                      <h2
                        id="verdict-headline"
                        className="font-editorial text-2xl font-medium tracking-tight text-[#18181B]"
                      >
                        {verdictHeadline}
                      </h2>
                      {overrideGrade !== finalGrading.grade && (
                        <span
                          id="override-summary-pill"
                          className="rounded-full border border-[#DBEAFE] bg-[#EFF6FF] px-2.5 py-0.5 font-mono-metric text-[11px] font-medium text-[#1D4ED8]"
                        >
                          AI: {finalGrading.grade}/5 · Override: {overrideGrade}/5
                        </span>
                      )}
                    </div>

                    {/* Short 1–2 sentence plain-English takeaway */}
                    <p className="text-sm leading-relaxed text-[#3F3F46]">
                      {finalGrading.feedbackSummary}
                    </p>
                  </div>

                  {/* Plain-English Misconception + Correction (when missed) */}
                  {finalGrading.misconceptions.length > 0 && (
                    <div
                      id="misconceptions-caught-box"
                      className="rounded-lg border border-[#F3C6C6] bg-white px-4 py-3 text-sm space-y-1.5"
                    >
                      {finalGrading.misconceptions.map((m, idx) => (
                        <div key={idx}>
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#991B1B]">
                            <MessageSquareWarning className="h-3.5 w-3.5 shrink-0" />
                            <span>{m.label}</span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-[#3F3F46]">
                            <strong className="text-[#166534]">
                              Right idea:
                            </strong>{" "}
                            {m.correction}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Clear Next Review Line + Scheduler-Derived Confidence Shift Explanation */}
                  {liveSchedulePreview && (
                    <div
                      id="sm2-preview-bar"
                      aria-live="polite"
                      aria-atomic="true"
                      className="rounded-lg border border-[#E6E1D6] bg-white px-4 py-3 space-y-1"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-sm text-[#18181B]">
                        <Clock className="h-4 w-4 text-[#57534E]" />
                        <span>
                          Next review:{" "}
                          <strong className="font-semibold">
                            {formatFriendlyInterval(
                              liveSchedulePreview.intervalDays
                            )}
                          </strong>
                        </span>
                      </div>
                      {liveSchedulePreview.explanation && (
                        <p
                          id="interval-explanation"
                          className="pl-6 text-xs leading-relaxed text-[#92400E]"
                        >
                          {liveSchedulePreview.explanation}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Primary Action + Quiet Secondary "Adjust grade" */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <button
                      id="btn-toggle-adjust-grade"
                      type="button"
                      onClick={() => setShowAdjustGrade((v) => !v)}
                      aria-expanded={showAdjustGrade}
                      className="inline-flex items-center gap-1 text-sm font-medium text-[#57534E] underline-offset-4 transition hover:text-[#18181B] hover:underline cursor-pointer"
                    >
                      {showAdjustGrade ? "Hide grade adjustment" : "Adjust grade"}
                      {showAdjustGrade ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>

                    <button
                      id="btn-save-sm2-next"
                      type="button"
                      onClick={handleCommitAndNext}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#1F6F50] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#195940] cursor-pointer"
                    >
                      Save &amp; Next Card
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Expandable 0–5 Override Controls */}
                  {showAdjustGrade && (
                    <div
                      id="adjust-grade-panel"
                      className="space-y-3 border-t border-[#E6E1D6] pt-4"
                    >
                      <p className="text-xs text-[#57534E]">
                        Disagree with the rating? Pick 0–5 to update your next
                        review before saving.
                      </p>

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
                                  : "border-[#E6E1D6] bg-white text-[#3F3F46] hover:border-[#C7C0B3]"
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
                                  : "border-[#E6E1D6] bg-white text-[#57534E] hover:border-[#C7C0B3]"
                              }`}
                            >
                              {reason}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Single Collapsible Technical Details Panel (collapsed by default) */}
                <div className="rounded-xl border border-[#E6E1D6] bg-white">
                  <button
                    id="btn-toggle-tech-details"
                    type="button"
                    onClick={() => setShowTechDetails((v) => !v)}
                    aria-expanded={showTechDetails}
                    className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-medium text-[#57534E] transition hover:text-[#18181B] cursor-pointer"
                  >
                    <span>See rubric, source &amp; SM-2 math</span>
                    {showTechDetails ? (
                      <ChevronUp className="h-4 w-4 shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0" />
                    )}
                  </button>

                  {showTechDetails && (
                    <div
                      id="tech-details-panel"
                      className="space-y-4 border-t border-[#EFECE4] p-4"
                    >
                      {/* Raw SM-2 & Calibration Stats */}
                      <div className="flex flex-wrap items-center gap-2 font-mono-metric text-[11px] text-[#57534E]">
                        <span className="rounded border border-[#E6E1D6] bg-[#FAF8F4] px-2 py-1">
                          AI: {finalGrading.grade}/5
                          {overrideGrade !== finalGrading.grade
                            ? ` · Override: ${overrideGrade}/5`
                            : ""}
                        </span>
                        <span className="rounded border border-[#E6E1D6] bg-[#FAF8F4] px-2 py-1">
                          AI Conf {Math.round(finalGrading.confidence * 100)}%
                        </span>
                        {studentConfidence && (
                          <span className="rounded border border-[#E6E1D6] bg-[#FAF8F4] px-2 py-1">
                            Self Conf {studentConfidence}/5
                          </span>
                        )}
                        {liveCalibration && (
                          <span className="rounded border border-[#E6E1D6] bg-[#FAF8F4] px-2 py-1">
                            Gap{" "}
                            {liveCalibration.gap > 0
                              ? `+${liveCalibration.gap}`
                              : liveCalibration.gap}
                          </span>
                        )}
                        {liveSchedulePreview && (
                          <>
                            <span className="rounded border border-[#E6E1D6] bg-[#FAF8F4] px-2 py-1">
                              EF {liveSchedulePreview.easinessFactor.toFixed(2)}
                            </span>
                            <span className="rounded border border-[#E6E1D6] bg-[#FAF8F4] px-2 py-1">
                              Rep {liveSchedulePreview.repetitions}
                            </span>
                            <span className="rounded border border-[#E6E1D6] bg-[#FAF8F4] px-2 py-1">
                              Interval{" "}
                              {formatIntervalLabel(liveSchedulePreview.intervalDays)}
                            </span>
                          </>
                        )}
                      </div>

                      {/* Per-Criterion Rubric Evidence Breakdown */}
                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                          {finalGrading.isPromptInjection
                            ? "Off-Topic / Prompt-Injection Guard"
                            : "Per-Criterion Rubric Breakdown"}
                        </div>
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
                              className="rounded-md border border-[#E6E1D6] bg-[#FAF8F4] p-3"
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

                      {/* Verbatim Source Quote */}
                      <blockquote
                        id="source-excerpt-box"
                        className="rounded-lg border border-[#DBEAFE] bg-[#F8FAFF] px-4 py-3 text-xs leading-relaxed text-[#334155]"
                      >
                        <div className="mb-1 font-mono-metric text-[11px] font-semibold text-[#1D4ED8]">
                          Source Excerpt · Page {activeConcept.pageNumber}
                        </div>
                        “{activeConcept.sourceQuote}”
                      </blockquote>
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
