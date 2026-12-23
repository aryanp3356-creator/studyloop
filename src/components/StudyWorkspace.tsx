"use client";

import React, { useEffect, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Cpu,
  FilePlus2,
  Info,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { buildSampleOSDeck } from "@/lib/sample-lectures";
import { getCardStatus, getScheduleDueMs, selectNextDueConcept } from "@/lib/sm2";
import {
  clearStoredConcepts,
  loadStoredConcepts,
  materializeExtractedConcepts,
  saveStoredConcepts,
} from "@/lib/storage";
import { applyReviewToConcept } from "@/lib/study-engine";
import type {
  ExtractedConceptDraft,
  Grade,
  GradingResult,
  LLMRuntimeStatus,
  QuestionDepth,
  StudentConfidence,
  StudyConcept,
} from "@/lib/types";
import { DashboardView } from "./DashboardView";
import { IngestView } from "./IngestView";
import { StudySessionView } from "./StudySessionView";

type ActiveTab = "study" | "ingest" | "dashboard";

type RuntimeBadgeState =
  | { phase: "checking" }
  | { phase: "ready"; status: LLMRuntimeStatus }
  | { phase: "unavailable" };

export function StudyWorkspace() {
  const [concepts, setConcepts] = useState<StudyConcept[]>([]);
  const [storageIssue, setStorageIssue] = useState<"read" | "write" | "clear" | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("study");
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(null);
  const [runtimeBadge, setRuntimeBadge] = useState<RuntimeBadgeState>({
    phase: "checking",
  });
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [prefillBioToken, setPrefillBioToken] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    Promise.resolve().then(() => {
      if (!active) return;
      const loaded = loadStoredConcepts(() => setStorageIssue("read"));
      setConcepts(loaded);
      const initialDue = selectNextDueConcept(loaded, null, new Date());
      setSelectedConceptId(initialDue?.id ?? null);
      setHydrated(true);
    });

    fetch("/api/status", { signal: controller.signal, cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<LLMRuntimeStatus>) : Promise.reject(new Error("Status failed"))))
      .then((data) => {
        if (!active) return;
        setRuntimeBadge({ phase: "ready", status: data });
      })
      .catch(() => {
        if (!active || controller.signal.aborted) return;
        setRuntimeBadge({ phase: "unavailable" });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!concepts.length) return;
    // Refresh derived queues at the next deadline without replacing the active answer.
    const now = Date.now();
    let delay = 60_000;
    for (const card of concepts) {
      const remaining = getScheduleDueMs(card.schedule) - now;
      if (remaining > 0) delay = Math.min(delay, remaining);
    }
    function refresh() {
      setConcepts(current => current.slice());
      const due = selectNextDueConcept(concepts, null, new Date());
      if (due) setSelectedConceptId(current => current ?? due.id);
    }
    const timer = window.setTimeout(refresh, delay + 10);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [concepts]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const dueCount = concepts.filter(c => getCardStatus(c.schedule).isDue).length;

  function persist(next: StudyConcept[]) {
    setConcepts(next);
    // Leave unreadable local data untouched until an explicit reset.
    if (storageIssue === "read") return false;
    const ok = saveStoredConcepts(next);
    setStorageIssue(ok ? null : "write");
    return ok;
  }

  function handleLoadSampleLecture() {
    const now = new Date();
    const sample = buildSampleOSDeck(now);
    const otherDecks = concepts.filter(c => c.deckId !== "deck-sample-os");
    if (otherDecks.length !== concepts.length &&
        !window.confirm("Replace OS 301 and its review history with fresh examples? Your other decks will stay.")) return;
    persist([...sample, ...otherDecks]);
    const firstDue = selectNextDueConcept(sample, null, now);
    setSelectedConceptId(firstDue?.id ?? null);
    setActiveTab("study");
    setToast(null);
  }

  function handleResetAll() {
    if (!window.confirm("Delete all decks and review history in this browser? This cannot be undone.")) return;
    if (!clearStoredConcepts()) {
      if (storageIssue !== "read") setStorageIssue("clear");
      return;
    }
    setStorageIssue(null);
    setConcepts([]);
    setSelectedConceptId(null);
    setToast("Cleared local study data.");
  }

  function handleAddExtractedConcepts(
    drafts: ExtractedConceptDraft[],
    deckTitle: string
  ) {
    const materialized = materializeExtractedConcepts(drafts, deckTitle);
    persist([...materialized, ...concepts]);
    setSelectedConceptId(materialized[0]?.id ?? null);
    setActiveTab("study");
    setToast(
      `Added ${materialized.length} extracted concepts from "${deckTitle}".`
    );
  }

  function handleSaveAttempt(payload: {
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
  }) {
    const now = new Date();
    const updatedConcepts = concepts.map((c) =>
      c.id === payload.conceptId
        ? applyReviewToConcept({
            concept: c,
            question: payload.question,
            depthTier: payload.depthTier,
            studentAnswer: payload.studentAnswer,
            studentConfidence: payload.studentConfidence,
            grading: payload.grading,
            overrideGrade: payload.overrideGrade,
            overrideReason: payload.overrideReason,
            wasRepaired: payload.wasRepaired,
            initialGradeBeforeRepair: payload.initialGradeBeforeRepair,
            resolvedMisconceptions: payload.resolvedMisconceptions,
            now,
          })
        : c
    );

    const saved = persist(updatedConcepts);
    // Strictly select only cards whose exact dueAt <= now (never reopen a 6h Blind Spot!)
    const nextDue = selectNextDueConcept(updatedConcepts, payload.conceptId, now);
    setSelectedConceptId(nextDue?.id ?? null);

    setToast(saved ? "Review saved. Schedule updated." : null);
  }

  function handleDrillConcept(conceptId: string) {
    setSelectedConceptId(conceptId);
    setActiveTab("study");
  }

  const badgeTone =
    runtimeBadge.phase === "ready"
      ? runtimeBadge.status.mode === "live"
        ? "border-[#D3E5DC] bg-[#F1F8F4] text-[#166534]"
        : "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]"
      : "border-[#E6E1D6] bg-white text-[#57534E]";

  const badgeText =
    runtimeBadge.phase === "checking"
      ? "Checking AI status…"
      : runtimeBadge.phase === "unavailable"
        ? "AI status unavailable"
        : runtimeBadge.status.mode === "live"
          ? `Live · ${runtimeBadge.status.provider.toUpperCase()}`
          : "Demo Mode";

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4] text-[#18181B]">
      {/* Top Editorial Navigation Bar */}
      <header className="sticky top-0 z-20 border-b border-[#E6E1D6] bg-[#FAF8F4]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6 lg:flex-nowrap">
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1F6F50] text-sm font-bold text-white">
              S
            </div>
            <div className="flex items-baseline whitespace-nowrap">
              <span className="font-editorial text-lg font-semibold tracking-tight text-[#18181B]">
                StudyLoop
              </span>
            </div>
          </div>

          {/* Primary Tabs */}
          <nav
            aria-label="Workspace sections"
            className="order-last flex w-full items-center justify-between gap-1 rounded-lg min-[850px]:order-none min-[850px]:w-auto border border-[#E6E1D6] bg-white p-1"
          >
            <button
              id="nav-tab-study"
              type="button"
              onClick={() => setActiveTab("study")}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-1.5 sm:px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                activeTab === "study"
                  ? "bg-[#18181B] text-white"
                  : "text-[#57534E] hover:text-[#18181B]"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Study
              {concepts.length > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.2 font-mono-metric text-[10px] ${
                    activeTab === "study"
                      ? "bg-[#1F6F50] text-white"
                      : "bg-[#F1F8F4] text-[#166534]"
                  }`}
                >
                  {dueCount}
                </span>
              )}
            </button>

            <button
              id="nav-tab-ingest"
              type="button"
              onClick={() => setActiveTab("ingest")}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-1.5 sm:px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                activeTab === "ingest"
                  ? "bg-[#18181B] text-white"
                  : "text-[#57534E] hover:text-[#18181B]"
              }`}
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              Add notes
            </button>

            <button
              id="nav-tab-dashboard"
              type="button"
              onClick={() => setActiveTab("dashboard")}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-1.5 sm:px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                activeTab === "dashboard"
                  ? "bg-[#18181B] text-white"
                  : "text-[#57534E] hover:text-[#18181B]"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Dashboard
            </button>
          </nav>

          {/* Runtime Badge & Quick Demo Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              id="btn-runtime-status"
              type="button"
              onClick={() => setShowStatusModal(true)}
              data-status-phase={runtimeBadge.phase}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${badgeTone}`}
            >
              {runtimeBadge.phase === "checking" ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
              ) : (
                <Cpu className="h-3 w-3 shrink-0" />
              )}
              {badgeText}
            </button>

            {!hydrated ? null : concepts.length === 0 ? (
              <button
                id="btn-header-load-sample"
                type="button"
                onClick={handleLoadSampleLecture}
                className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#1F6F50] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#195940] sm:inline-flex cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Load Sample
              </button>
            ) : (
              <button
                id="btn-reset-demo"
                type="button"
                onClick={handleResetAll}
                title="Delete all saved decks and reviews"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#E6E1D6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#57534E] transition hover:border-[#C7C0B3] hover:text-[#18181B] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6 sm:py-6">
        {storageIssue && (
          <div role="alert" className="mb-5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            {storageIssue === "read" ? "Couldn’t read study history. Existing data is untouched. This session won’t be saved."
              : storageIssue === "clear" ? "Couldn’t clear browser storage. Your session is still open."
              : "Couldn’t save to this browser. Changes may be lost when you leave."}
            {storageIssue === "write" && <button className="ml-3 cursor-pointer font-semibold underline" onClick={() => persist(concepts)}>Retry save</button>}
          </div>
        )}
        {!hydrated ? (
          <div className="py-12 text-center text-sm text-[#78716C]">
            Loading study workspace…
          </div>
        ) : activeTab === "study" ? (
          <StudySessionView
            concepts={concepts}
            selectedConceptId={selectedConceptId}
            onSelectConcept={setSelectedConceptId}
            onSaveAttempt={handleSaveAttempt}
            onLoadSampleLecture={handleLoadSampleLecture}
            onTryBiology={() => {
              setPrefillBioToken((n) => n + 1);
              setActiveTab("ingest");
            }}
            onNavigateIngest={() => setActiveTab("ingest")}
            onNavigateDashboard={() => setActiveTab("dashboard")}
          />
        ) : activeTab === "ingest" ? (
          <IngestView
            key={`ingest-${prefillBioToken}`}
            onAddExtractedConcepts={handleAddExtractedConcepts}
            onLoadSampleOSDeck={handleLoadSampleLecture}
            prefillBioToken={prefillBioToken}
          />
        ) : (
          <DashboardView
            concepts={concepts}
            onDrillConcept={handleDrillConcept}
            onLoadSampleLecture={handleLoadSampleLecture}
          />
        )}
      </main>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed bottom-4 right-4 z-30 max-w-[calc(100vw-2rem)] rounded-lg border border-[#D3E5DC] bg-[#18181B] px-4 py-2.5 text-xs font-medium text-white shadow-lg max-sm:sr-only"
        >
          {toast}
        </div>
      )}

      {/* Runtime / API Key Info Modal */}
      {showStatusModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E6E1D6] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-[#1F6F50]" />
                <h2 className="font-editorial text-lg font-medium text-[#18181B]">
                  AI Runtime &amp; Provider Configuration
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowStatusModal(false)}
                className="rounded p-1 text-[#78716C] hover:bg-[#FAF8F4] hover:text-[#18181B] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs leading-relaxed text-[#57534E]">
              <p>
                Current mode:{" "}
                <strong className="text-[#18181B]">
                  {runtimeBadge.phase === "checking"
                    ? "Checking configured AI provider…"
                    : runtimeBadge.phase === "unavailable"
                      ? "Unable to reach /api/status"
                      : runtimeBadge.status.mode === "live"
                        ? `Live LLM (${runtimeBadge.status.provider} · ${runtimeBadge.status.model})`
                        : "Demo Mode (Local Deterministic Heuristic)"}
                </strong>
              </p>
              <p>
                To enable live LLM concept extraction, adaptive questioning, and
                rubric grading, add one of the following environment variables in{" "}
                <code className="rounded bg-[#FAF8F4] px-1.5 py-0.5 font-mono-metric text-[#18181B]">
                  .env.local
                </code>{" "}
                (or Vercel Environment Variables) and restart/redeploy:
              </p>
              <pre className="overflow-x-auto rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] p-3 font-mono-metric text-[11px] text-[#18181B]">
{`GEMINI_API_KEY=...
# or OPENAI_API_KEY=...
# or GROQ_API_KEY=...
# optional: LLM_PROVIDER=gemini|openai|groq`}
              </pre>
              <p className="text-[11px] text-[#78716C]">
                All SM-2 math, PDF page extraction, confidence calibration, and
                localStorage persistence run deterministically in both Live and
                Demo modes.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
