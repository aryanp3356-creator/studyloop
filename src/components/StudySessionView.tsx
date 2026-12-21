"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookMarked,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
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
  reviewWithSM2,
  sortDueQueue,
} from "@/lib/sm2";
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
}: StudySessionViewProps) {
  const sortedQueue = useMemo(() => sortDueQueue(concepts), [concepts]);
  const dueConcepts = useMemo(
    () => sortedQueue.filter((c) => getCardStatus(c.schedule).isDue),
    [sortedQueue]
  );

  const activeConcept = useMemo(() => {
    if (selectedConceptId) {
      const found = concepts.find((c) => c.id === selectedConceptId);
      if (found) return found;
    }
    return sortedQueue[0] ?? null;
  }, [concepts, selectedConceptId, sortedQueue]);

  const [questionData, setQuestionData] = useState<GeneratedQuestion | null>(null);
  const [isLoadingQuestion, setIsLoadingQuestion] = useState(false);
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

  // Load adaptive question whenever activeConcept changes
  useEffect(() => {
    let cancelled = false;
    async function loadQ() {
      await Promise.resolve();
      if (cancelled) return;

      if (!activeConcept) {
        setQuestionData(null);
        setIsLoadingQuestion(false);
        return;
      }

      setIsLoadingQuestion(true);
      setQuestionData(null);
      setPhase("answering");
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

      try {
        const tier = getMasteryTier(activeConcept);
        const depth = getAdaptiveQuestionDepth(tier);
        const res = await fetch("/api/question", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ concept: activeConcept, depthTier: depth }),
        });
        const data = await res.json();
        if (!cancelled && res.ok) {
          setQuestionData(data);
        }
      } catch {
        if (!cancelled) {
          const depth = getAdaptiveQuestionDepth(getMasteryTier(activeConcept));
          setQuestionData({
            question: `Explain the core mechanism of ${activeConcept.title} in your own words.`,
            depthTier: depth,
            targetMisconceptionFocus:
              activeConcept.pastMisconceptions[0]?.label ?? null,
            hint: activeConcept.rubric.map((r) => r.criterion).join(" · "),
            rubricPointIdsTargeted: activeConcept.rubric.map((r) => r.id),
            mode: "demo",
            provider: "local-heuristic",
          });
        }
      } finally {
        if (!cancelled) setIsLoadingQuestion(false);
      }
    }

    loadQ();
    return () => {
      cancelled = true;
    };
  }, [activeConcept?.id, activeConcept?.attempts.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleRegenerateQuestion() {
    if (!activeConcept) return;
    setIsLoadingQuestion(true);
    try {
      const depth = getAdaptiveQuestionDepth(getMasteryTier(activeConcept));
      const res = await fetch("/api/question", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ concept: activeConcept, depthTier: depth }),
      });
      if (res.ok) {
        setQuestionData(await res.json());
      }
    } finally {
      setIsLoadingQuestion(false);
    }
  }

  async function handleInitialSubmit() {
    if (!activeConcept || !questionData) return;
    if (!studentConfidence) {
      setConfidenceReminder(true);
      return;
    }
    if (!answerText.trim()) return;

    setConfidenceReminder(false);
    setGradeError(null);
    setIsGrading(true);

    try {
      const res = await fetch("/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          concept: activeConcept,
          question: questionData.question,
          studentAnswer: answerText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setGradeError(data.error || "Grading failed.");
        return;
      }

      const grading = data as GradingResult;
      setInitialGrading(grading);

      if (grading.grade < 4) {
        // Enter 1-Turn Socratic Repair Loop without spoiling the full correction
        setPhase("socratic_repair");
        setRepairAnswerText("");
      } else {
        setFinalGrading(grading);
        setOverrideGrade(grading.grade);
        setOverrideReason("");
        setPhase("final_review");
      }
    } catch {
      setGradeError("Network error while grading your explanation.");
    } finally {
      setIsGrading(false);
    }
  }

  async function handleRepairSubmit() {
    if (!activeConcept || !questionData || !initialGrading || !repairAnswerText.trim()) {
      return;
    }

    setGradeError(null);
    setIsGrading(true);

    try {
      const prevMisLabels = initialGrading.misconceptions.map((m) => m.label);
      const res = await fetch("/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          concept: activeConcept,
          question: questionData.question,
          studentAnswer: repairAnswerText,
          previousMisconceptionLabels: prevMisLabels,
        }),
      });
      const data = await res.json();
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
      setGradeError("Network error while grading repaired explanation.");
    } finally {
      setIsGrading(false);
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
      ? reviewWithSM2(activeConcept.schedule, overrideGrade, new Date(), {
          studentConfidence,
        })
      : null;

  const liveCalibration =
    studentConfidence && phase === "final_review"
      ? classifyCalibration(studentConfidence, overrideGrade)
      : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      {/* Main Study Stage */}
      <div className="space-y-5">
        {activeConcept && (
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
            {questionData?.targetMisconceptionFocus && (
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
                  Conceptual Prompt
                </span>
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
              </div>

              {isLoadingQuestion ? (
                <div className="mt-3 flex items-center gap-2 py-3 text-sm text-[#78716C]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#1F6F50]" />
                  Calibrating question to your mastery tier…
                </div>
              ) : (
                <p
                  id="study-question-text"
                  className="mt-2.5 font-editorial text-xl leading-relaxed text-[#18181B]"
                >
                  {questionData?.question}
                </p>
              )}

              {showHint && questionData && (
                <div className="mt-3 rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] px-3.5 py-2.5 text-xs text-[#57534E]">
                  <strong className="text-[#18181B]">Hint:</strong>{" "}
                  {questionData.hint}
                </div>
              )}

              {showCitation && (
                <blockquote className="mt-3 rounded-lg border border-[#DBEAFE] bg-[#F8FAFF] px-4 py-3 text-xs leading-relaxed text-[#334155]">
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
                {/* Confidence Calibration Selector */}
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
                  <label
                    htmlFor="textarea-student-answer"
                    className="sr-only"
                  >
                    Your conceptual explanation
                  </label>
                  <textarea
                    id="textarea-student-answer"
                    rows={5}
                    value={answerText}
                    onChange={(e) => setAnswerText(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                        e.preventDefault();
                        handleInitialSubmit();
                      }
                    }}
                    placeholder="Explain the mechanism in your own words (paraphrasing is encouraged; avoid copying buzzwords without explaining how they work)…"
                    className="w-full rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] p-3.5 text-sm leading-relaxed text-[#18181B] placeholder:text-[#A8A29E] focus:border-[#1F6F50] focus:bg-white focus:outline-none"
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
                    onClick={handleRegenerateQuestion}
                    disabled={isLoadingQuestion}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534E] transition hover:text-[#18181B] cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    New Prompt
                  </button>

                  <button
                    id="btn-submit-answer"
                    type="button"
                    onClick={handleInitialSubmit}
                    disabled={isGrading || isLoadingQuestion || !answerText.trim()}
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
                      1-Turn Socratic Repair · Almost there — refine your thinking
                    </h2>
                  </div>
                  <span className="rounded border border-[#FDE68A] bg-[#FEF3C7] px-2 py-0.5 font-mono-metric text-[11px] font-medium text-[#92400E]">
                    Initial check: {initialGrading.grade}/5 · Confidence{" "}
                    {studentConfidence}/5
                  </span>
                </div>

                {/* Show what was hit vs what needs attention WITHOUT spoiling full correction */}
                <div className="flex flex-wrap gap-1.5">
                  {initialGrading.evidenceChecks.map((check) => {
                    const isHit = check.status === "hit";
                    return (
                      <span
                        key={check.rubricPointId}
                        className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium ${
                          isHit
                            ? "border-[#D3E5DC] bg-[#F1F8F4] text-[#166534]"
                            : "border-[#FDE68A] bg-white text-[#92400E]"
                        }`}
                      >
                        {isHit ? "✓ Hit:" : "○ Refine:"} {check.criterion}
                      </span>
                    );
                  })}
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
                      <div className="flex items-center gap-2 font-mono-metric text-xs">
                        <span className="rounded bg-white px-2 py-0.5 text-[#3F3F46] border border-[#E6E1D6]">
                          Conf {studentConfidence}/5
                        </span>
                        <span className="rounded bg-white px-2 py-0.5 text-[#3F3F46] border border-[#E6E1D6]">
                          Score {overrideGrade}/5
                        </span>
                        <span className="rounded bg-white px-2 py-0.5 text-[#3F3F46] border border-[#E6E1D6]">
                          Gap {liveCalibration.gap > 0 ? `+${liveCalibration.gap}` : liveCalibration.gap}
                        </span>
                      </div>
                    </div>
                    {liveCalibration.isBlindSpot && (
                      <p className="mt-1.5 text-xs text-[#991B1B]">
                        High confidence paired with a low rubric score indicates an{" "}
                        <strong>Illusion of Competence</strong>. SM-2 automatically
                        weights Blind Spots with an urgent shorter review interval (
                        <span className="font-mono-metric">6h</span> instead of{" "}
                        <span className="font-mono-metric">1 day</span>).
                      </p>
                    )}
                  </div>
                )}

                {/* Rubric Evidence Breakdown */}
                <div className="rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
                        Evidence-First Rubric Breakdown
                      </h3>
                      <p className="mt-0.5 text-sm text-[#18181B]">
                        {finalGrading.feedbackSummary}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 font-mono-metric text-xs">
                      <span className="rounded border border-[#E6E1D6] bg-white px-2 py-1 text-[#57534E]">
                        AI Grade {finalGrading.grade}/5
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
                      <span className="rounded-full border border-[#DBEAFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-medium text-[#1D4ED8]">
                        Overridden ({finalGrading.grade} → {overrideGrade})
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
                      <div className="font-mono-metric text-xs text-[#57534E]">
                        Next review:{" "}
                        <strong className="text-[#18181B]">
                          {formatIntervalLabel(liveSchedulePreview.intervalDays)}
                        </strong>{" "}
                        · EF {liveSchedulePreview.easinessFactor.toFixed(2)} · Rep{" "}
                        {liveSchedulePreview.repetitions}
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
            <span className="rounded-full bg-[#F1F8F4] px-2 py-0.5 font-mono-metric text-[11px] font-medium text-[#166534]">
              {dueConcepts.length} due
            </span>
          </div>

          <div className="mt-3 space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
            {sortedQueue.map((concept) => {
              const status = getCardStatus(concept.schedule);
              const isSelected = activeConcept?.id === concept.id;
              const tier = getMasteryTier(concept);
              const hasMisconception = concept.pastMisconceptions.length > 0;

              return (
                <button
                  key={concept.id}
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
                            : "bg-white text-[#78716C]"
                      }`}
                    >
                      {status.status === "overdue"
                        ? `${status.daysOverdue}d late`
                        : status.status === "new"
                          ? "New"
                          : status.isDue
                            ? "Due"
                            : `In ${status.daysUntilDue}d`}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#78716C]">
                    <span className="capitalize">{tier} · p.{concept.pageNumber}</span>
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
