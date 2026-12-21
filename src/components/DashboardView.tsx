"use client";

import React, { useMemo } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Compass,
  Gauge,
  MessageSquareWarning,
  Sparkles,
} from "lucide-react";
import {
  formatIntervalLabel,
  getCardStatus,
  getMasteryScorePercent,
  getMasteryTier,
  getReviewForecast,
  sortDueQueue,
} from "@/lib/sm2";
import {
  getCalibrationStats,
  getRecurringMisconceptions,
} from "@/lib/study-engine";
import type { StudyConcept } from "@/lib/types";

interface DashboardViewProps {
  concepts: StudyConcept[];
  onDrillConcept: (conceptId: string) => void;
  onLoadSampleLecture: () => void;
}

export function DashboardView({
  concepts,
  onDrillConcept,
  onLoadSampleLecture,
}: DashboardViewProps) {
  const sorted = useMemo(() => sortDueQueue(concepts), [concepts]);
  const dueQueue = useMemo(
    () => sorted.filter((c) => getCardStatus(c.schedule).isDue),
    [sorted]
  );
  const masteredCount = useMemo(
    () => concepts.filter((c) => getMasteryTier(c) === "high").length,
    [concepts]
  );
  const overrideCount = useMemo(
    () =>
      concepts.reduce(
        (sum, c) => sum + c.attempts.filter((a) => a.wasOverridden).length,
        0
      ),
    [concepts]
  );
  const forecast = useMemo(() => getReviewForecast(concepts, 14), [concepts]);
  const maxForecast = Math.max(1, ...forecast.map((d) => d.count));
  const recurringMisconceptions = useMemo(
    () => getRecurringMisconceptions(concepts),
    [concepts]
  );
  const calibration = useMemo(() => getCalibrationStats(concepts), [concepts]);

  if (concepts.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-[#E6E1D6] bg-white p-10 text-center shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
        <Gauge className="mx-auto h-8 w-8 text-[#1F6F50]" />
        <h1 className="mt-3 font-editorial text-2xl font-medium text-[#18181B]">
          Mastery Dashboard is waiting for your first deck
        </h1>
        <p className="mt-2 text-sm text-[#57534E]">
          Load the sample Operating Systems lecture or ingest your own notes to track
          SM-2 intervals, blind spots, and misconceptions.
        </p>
        <button
          type="button"
          onClick={onLoadSampleLecture}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#1F6F50] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#195940] cursor-pointer"
        >
          <Sparkles className="h-4 w-4" />
          Load Sample Lecture
        </button>
      </div>
    );
  }

  return (
    <div id="mastery-dashboard" className="space-y-6">
      {/* KPI Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E6E1D6] bg-white p-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="flex items-center justify-between text-xs font-medium text-[#57534E]">
            <span>Due Today / Overdue</span>
            <CalendarClock className="h-4 w-4 text-[#1F6F50]" />
          </div>
          <div
            id="kpi-due-count"
            className="mt-2 font-mono-metric text-2xl font-semibold text-[#18181B]"
          >
            {dueQueue.length}
            <span className="ml-1.5 text-xs font-normal text-[#78716C]">
              / {concepts.length} concepts
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E1D6] bg-white p-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="flex items-center justify-between text-xs font-medium text-[#57534E]">
            <span>High Mastery Concepts</span>
            <CheckCircle2 className="h-4 w-4 text-[#1F6F50]" />
          </div>
          <div
            id="kpi-mastered-count"
            className="mt-2 font-mono-metric text-2xl font-semibold text-[#18181B]"
          >
            {masteredCount}
            <span className="ml-1.5 text-xs font-normal text-[#78716C]">
              ({Math.round((masteredCount / Math.max(1, concepts.length)) * 100)}%)
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[#FCA5A5] bg-[#FFFDFC] p-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="flex items-center justify-between text-xs font-medium text-[#991B1B]">
            <span>Blind Spots (High Conf · Low Score)</span>
            <AlertTriangle className="h-4 w-4 text-[#B91C1C]" />
          </div>
          <div
            id="kpi-blind-spot-count"
            className="mt-2 font-mono-metric text-2xl font-semibold text-[#B91C1C]"
          >
            {calibration.blindSpotCount}
            <span className="ml-1.5 text-xs font-normal text-[#78716C]">
              across {calibration.totalAttempts} reviews
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E1D6] bg-white p-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="flex items-center justify-between text-xs font-medium text-[#57534E]">
            <span>Human-in-the-Loop Overrides</span>
            <Compass className="h-4 w-4 text-[#1D4ED8]" />
          </div>
          <div
            id="kpi-override-count"
            className="mt-2 font-mono-metric text-2xl font-semibold text-[#18181B]"
          >
            {overrideCount}
            <span className="ml-1.5 text-xs font-normal text-[#78716C]">
              avg gap{" "}
              {calibration.averageGap > 0
                ? `+${calibration.averageGap}`
                : calibration.averageGap}
            </span>
          </div>
        </div>
      </section>

      {/* Main Grid: Due Queue + 4-Quadrant Calibration Matrix */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Due Today Queue */}
        <section className="rounded-xl border border-[#E6E1D6] bg-white p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="flex items-center justify-between border-b border-[#EFECE4] pb-3">
            <div>
              <h2 className="font-editorial text-lg font-medium text-[#18181B]">
                Due-Today Queue
              </h2>
              <p className="text-xs text-[#57534E]">
                Prioritized by overdue SM-2 urgency and Blind Spot traps.
              </p>
            </div>
            <span className="rounded-full bg-[#F1F8F4] px-2.5 py-0.5 font-mono-metric text-xs font-medium text-[#166534]">
              {dueQueue.length} ready
            </span>
          </div>

          {dueQueue.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#57534E]">
              All concepts are scheduled ahead—check the 14-day forecast or ingest new
              notes.
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {dueQueue.map((concept) => {
                const status = getCardStatus(concept.schedule);
                const tier = getMasteryTier(concept);
                return (
                  <div
                    key={concept.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-[#18181B]">
                          {concept.title}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono-metric text-[10px] font-medium ${
                            status.status === "overdue"
                              ? "bg-[#FEF2F2] text-[#B91C1C]"
                              : "bg-[#ECFDF5] text-[#166534]"
                          }`}
                        >
                          {status.status === "overdue"
                            ? `${status.daysOverdue}d overdue`
                            : status.status === "new"
                              ? "New"
                              : "Due today"}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono-metric text-[11px] text-[#78716C]">
                        p.{concept.pageNumber} · EF{" "}
                        {concept.schedule.easinessFactor.toFixed(2)} · {tier} tier
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDrillConcept(concept.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#18181B] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#27272A] cursor-pointer"
                    >
                      Study
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 4-Quadrant Confidence Calibration Matrix */}
        <section
          id="calibration-matrix-card"
          className="rounded-xl border border-[#E6E1D6] bg-white p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04)]"
        >
          <div className="border-b border-[#EFECE4] pb-3">
            <h2 className="font-editorial text-lg font-medium text-[#18181B]">
              “Illusion of Competence” Calibration Matrix
            </h2>
            <p className="text-xs text-[#57534E]">
              Self-rated confidence (1–5) vs. rubric mastery (0–5). Blind Spots trigger
              urgent 6h SM-2 intervals.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#991B1B]">
                <span>Blind Spot ⚠️</span>
                <span className="font-mono-metric text-base">
                  {calibration.counts.blind_spot}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#7F1D1D]">
                High confidence (4–5) · Low score (0–2)
              </p>
            </div>

            <div className="rounded-lg border border-[#D3E5DC] bg-[#F1F8F4] p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#166534]">
                <span>Mastered</span>
                <span className="font-mono-metric text-base">
                  {calibration.counts.mastered}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#166534]">
                High confidence (4–5) · Pass (3–5)
              </p>
            </div>

            <div className="rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#3F3F46]">
                <span>Needs Work</span>
                <span className="font-mono-metric text-base">
                  {calibration.counts.needs_work}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#78716C]">
                Low confidence (1–3) · Low score (0–2)
              </p>
            </div>

            <div className="rounded-lg border border-[#DBEAFE] bg-[#EFF6FF] p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#1D4ED8]">
                <span>Lucky / Underconfident</span>
                <span className="font-mono-metric text-base">
                  {calibration.counts.underconfident}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#1E40AF]">
                Low confidence (1–3) · Pass (3–5)
              </p>
            </div>
          </div>

          {calibration.blindSpotConcepts.length > 0 && (
            <div className="mt-3 rounded-lg border border-[#FECACA] bg-[#FFFDFC] px-3 py-2 text-xs text-[#991B1B]">
              <span className="font-semibold">Recent Blind Spot:</span>{" "}
              <button
                type="button"
                onClick={() =>
                  onDrillConcept(calibration.blindSpotConcepts[0].conceptId)
                }
                className="underline hover:text-[#7F1D1D] cursor-pointer"
              >
                {calibration.blindSpotConcepts[0].conceptTitle}
              </button>{" "}
              (felt {calibration.blindSpotConcepts[0].studentConfidence}/5, scored{" "}
              {calibration.blindSpotConcepts[0].finalGrade}/5)
            </div>
          )}
        </section>
      </div>

      {/* 14-Day Review Forecast Chart */}
      <section className="rounded-xl border border-[#E6E1D6] bg-white p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
        <div className="flex items-center justify-between border-b border-[#EFECE4] pb-3">
          <div>
            <h2 className="font-editorial text-lg font-medium text-[#18181B]">
              14-Day SM-2 Review Forecast
            </h2>
            <p className="text-xs text-[#57534E]">
              Upcoming review load calculated deterministically from each concept’s
              easiness factor and interval.
            </p>
          </div>
        </div>

        <div
          className="mt-5 grid gap-1.5 items-end h-36"
          style={{
            gridTemplateColumns: `repeat(${forecast.length}, minmax(0, 1fr))`,
          }}
        >
          {forecast.map((day) => {
            const pct = day.count === 0 ? 6 : Math.max(18, (day.count / maxForecast) * 100);
            return (
              <div
                key={day.dateKey}
                title={
                  day.count > 0
                    ? `${day.label}: ${day.conceptTitles.join(", ")}`
                    : `${day.label}: 0 reviews`
                }
                className="flex h-full flex-col items-center justify-end gap-1.5"
              >
                <span className="font-mono-metric text-[10px] text-[#57534E]">
                  {day.count > 0 ? day.count : ""}
                </span>
                <div
                  className={`w-full rounded-t-md transition-all ${
                    day.count === 0
                      ? "bg-[#EFECE4]"
                      : day.isToday
                        ? "bg-[#1F6F50]"
                        : "bg-[#6CA98F]"
                  }`}
                  style={{ height: `${pct}%` }}
                />
                <span
                  className={`truncate text-[10px] ${
                    day.isToday
                      ? "font-semibold text-[#1F6F50]"
                      : "text-[#78716C]"
                  }`}
                >
                  {day.label}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom Grid: Concept Mastery Heatmap + Top Recurring Misconceptions */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Concept Mastery Breakdown / Heatmap */}
        <section className="rounded-xl border border-[#E6E1D6] bg-white p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="border-b border-[#EFECE4] pb-3">
            <h2 className="font-editorial text-lg font-medium text-[#18181B]">
              Concept Mastery Breakdown
            </h2>
            <p className="text-xs text-[#57534E]">
              Click any concept tile to jump directly into an adaptive drill.
            </p>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {concepts.map((concept) => {
              const score = getMasteryScorePercent(concept);
              const tier = getMasteryTier(concept);
              const barColor =
                tier === "high"
                  ? "bg-[#1F6F50]"
                  : tier === "medium"
                    ? "bg-[#D97706]"
                    : "bg-[#B91C1C]";
              const tileBg =
                tier === "high"
                  ? "border-[#D3E5DC] bg-[#F8FCFA]"
                  : tier === "medium"
                    ? "border-[#FDE68A] bg-[#FFFDF7]"
                    : "border-[#E6E1D6] bg-[#FAF8F4]";

              return (
                <button
                  key={concept.id}
                  type="button"
                  onClick={() => onDrillConcept(concept.id)}
                  className={`rounded-lg border p-3 text-left transition hover:border-[#18181B] cursor-pointer ${tileBg}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-[#18181B]">
                      {concept.title}
                    </span>
                    <span className="font-mono-metric text-xs font-semibold text-[#3F3F46]">
                      {score}%
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E6E1D6]">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${score}%` }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between font-mono-metric text-[10px] text-[#78716C]">
                    <span>
                      EF {concept.schedule.easinessFactor.toFixed(2)} · Rep{" "}
                      {concept.schedule.repetitions}
                    </span>
                    <span>
                      {concept.schedule.intervalDays > 0
                        ? formatIntervalLabel(concept.schedule.intervalDays)
                        : "Unreviewed"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Top Recurring Misconceptions */}
        <section className="rounded-xl border border-[#E6E1D6] bg-white p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="border-b border-[#EFECE4] pb-3">
            <h2 className="font-editorial text-lg font-medium text-[#18181B]">
              Top Recurring Misconceptions
            </h2>
            <p className="text-xs text-[#57534E]">
              Automatically surfaced from past attempts and fed back into future
              question generation.
            </p>
          </div>

          {recurringMisconceptions.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#57534E]">
              No recurring misconceptions logged yet.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {recurringMisconceptions.slice(0, 5).map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-[#FECACA] bg-[#FEF2F2]/60 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#991B1B]">
                      <MessageSquareWarning className="h-3.5 w-3.5 shrink-0" />
                      <span>{item.label}</span>
                    </div>
                    <span className="shrink-0 rounded-full bg-white px-2 py-0.5 font-mono-metric text-[10px] font-medium text-[#991B1B] border border-[#FECACA]">
                      {item.count}×
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#3F3F46]">
                    <strong>Correction:</strong> {item.correction}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#78716C]">
                      Concept: {item.conceptTitles.join(", ")}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDrillConcept(item.conceptIds[0])}
                      className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Re-drill →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
