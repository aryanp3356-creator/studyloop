"use client";

import React, { useMemo } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Compass,
  Gauge,
  MessageSquareWarning,
  Sparkles,
} from "lucide-react";
import {
  classifyCalibration,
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
  const upcomingSoon = useMemo(
    () =>
      sorted
        .filter((c) => !getCardStatus(c.schedule).isDue)
        .slice(0, 3),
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

  const personal = concepts.flatMap(card => card.attempts).filter(a =>
    !a.isSample && !a.isPromptInjection && a.attemptStatus === "graded"
  );
  const misses = personal.filter(a =>
    classifyCalibration(a.studentConfidence, a.initialGradeBeforeRepair ?? a.aiGrade).isBlindSpot
  );
  const repaired = misses.filter(a => a.wasRepaired && a.aiGrade >= 4);

  if (concepts.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-[#E6E1D6] bg-white p-10 text-center shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
        <Gauge className="mx-auto h-8 w-8 text-[#1F6F50]" />
        <h1 className="mt-3 font-editorial text-2xl font-medium text-[#18181B]">
          See your progress here
        </h1>
        <p className="mt-2 text-sm text-[#57534E]">
          Try the sample lesson or add notes to see what’s due and where you need practice.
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
      <section className="grid grid-cols-2 gap-3 min-[900px]:grid-cols-4">
        <div className="rounded-xl border border-[#E6E1D6] bg-white p-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="flex items-center justify-between text-xs font-medium text-[#57534E]">
            <span>Due now</span>
            <CalendarClock className="h-4 w-4 text-[#1F6F50]" />
          </div>
          <div
            id="kpi-due-count"
            className="mt-2 font-mono-metric text-2xl font-semibold text-[#18181B]"
          >
            {dueQueue.length}
            <span className="ml-1.5 text-xs font-normal text-[#625E57]">
              / {concepts.length} concepts
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E1D6] bg-white p-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="flex items-center justify-between text-xs font-medium text-[#57534E]">
            <span>Strong topics</span>
            <CheckCircle2 className="h-4 w-4 text-[#1F6F50]" />
          </div>
          <div
            id="kpi-mastered-count"
            className="mt-2 font-mono-metric text-2xl font-semibold text-[#18181B]"
          >
            {masteredCount}
            <span className="ml-1.5 text-xs font-normal text-[#625E57]">
              ({Math.round((masteredCount / Math.max(1, concepts.length)) * 100)}%)
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[#FCA5A5] bg-[#FFFDFC] p-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="flex items-center justify-between text-xs font-medium text-[#991B1B]">
            <span>Blind spots</span>
            <AlertTriangle className="h-4 w-4 text-[#B91C1C]" />
          </div>
          <div
            id="kpi-blind-spot-count"
            className="mt-2 font-mono-metric text-2xl font-semibold text-[#B91C1C]"
          >
            {calibration.blindSpotCount}
            <span className="ml-1.5 text-xs font-normal text-[#625E57]">
              across {calibration.totalAttempts} reviews
              {calibration.sampleAttemptsCount > 0 &&
                ` (${calibration.sampleAttemptsCount} sample)`}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E1D6] bg-white p-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="flex items-center justify-between text-xs font-medium text-[#57534E]">
            <span>Grades you changed</span>
            <Compass className="h-4 w-4 text-[#1D4ED8]" />
          </div>
          <div
            id="kpi-override-count"
            className="mt-2 font-mono-metric text-2xl font-semibold text-[#18181B]"
          >
            {overrideCount}
          </div>
        </div>
      </section>

      {personal.length > 0 && (
        <section className="rounded-xl border border-[#D3E5DC] bg-[#F1F8F4] p-5">
          <h2 className="font-editorial text-xl">Your first attempts</h2>
          <p className="mt-1 text-sm leading-relaxed">
            You had <strong>{misses.length} confident {misses.length === 1 ? "miss" : "misses"}</strong>{" "}
            in {personal.length} graded {personal.length === 1 ? "answer" : "answers"}.
            {misses.some(a => a.wasRepaired) && <> On retry, <strong>{repaired.length}</strong> reached 4/5 or higher.</>}
          </p>
          <p className="mt-2 text-xs text-[#57534E]">
            A confident miss means you felt at least 4/5 sure and scored below 3. This count skips sample history and uses your original grades.
          </p>
        </section>
      )}

      {/* Main Grid: Due Queue + 4-Quadrant Calibration Matrix */}
      <div className="grid gap-5 min-[900px]:grid-cols-2">
        {/* Due Today Queue */}
        <section className="rounded-xl border border-[#E6E1D6] bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="flex items-center justify-between border-b border-[#EFECE4] pb-3">
            <div>
              <h2 className="font-editorial text-xl font-medium text-[#18181B]">
                Review now
              </h2>
              <p className="text-xs text-[#57534E]">
                Start with a topic below. Later reviews are listed under Upcoming.
              </p>
            </div>
            <span className="rounded-full bg-[#F1F8F4] px-2.5 py-0.5 font-mono-metric text-xs font-medium text-[#166534]">
              {dueQueue.length} due
            </span>
          </div>

          {dueQueue.length === 0 ? (
            <div className="py-6 text-center text-sm text-[#57534E]">
              No concepts are due right now.
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {dueQueue.map((concept) => {
                const status = getCardStatus(concept.schedule);
                const tier = getMasteryTier(concept);
                return (
                  <div
                    key={concept.id}
                    data-due-queue-item={concept.id}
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
                          {status.relativeLabel}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono-metric text-[11px] text-[#625E57]">
                        Page {concept.pageNumber} · {tier === "high" ? "Strong" : tier === "medium" ? "Building" : "Learning"}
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

          {upcomingSoon.length > 0 && (
            <div className="mt-4 border-t border-[#EFECE4] pt-3">
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#625E57]">
                <Clock className="h-3.5 w-3.5" />
                Upcoming
              </div>
              <div className="space-y-1.5">
                {upcomingSoon.map((concept) => {
                  const status = getCardStatus(concept.schedule);
                  const isUrgent =
                    status.hoursUntilDue > 0 && status.hoursUntilDue <= 12;
                  return (
                    <div
                      key={concept.id}
                      data-upcoming-item={concept.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-[#EFECE4] bg-white px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-[#3F3F46]">
                        {concept.title}
                      </span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 font-mono-metric text-[10px] font-medium ${
                          isUrgent
                            ? "bg-[#FFFBEB] text-[#B45309]"
                            : "bg-[#FAF8F4] text-[#625E57]"
                        }`}
                      >
                        {status.relativeLabel}
                        {isUrgent ? " · urgent" : ""}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* 4-Quadrant Confidence Calibration Matrix */}
        <section
          id="calibration-matrix-card"
          className="rounded-xl border border-[#E6E1D6] bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#EFECE4] pb-3">
            <div>
              <h2 className="font-editorial text-xl font-medium text-[#18181B]">
                Confidence vs. results
              </h2>
              <p className="text-xs text-[#57534E]">
                When you feel sure but score below 3, you’ll review again in 6 hours.
              </p>
            </div>
            {calibration.sampleAttemptsCount > 0 && (
              <span
                id="sample-history-badge"
                className="rounded-full border border-[#E6E1D6] bg-[#FAF8F4] px-2 py-0.5 text-[10px] font-medium text-[#57534E]"
              >
                Includes {calibration.sampleAttemptsCount} Sample History
              </span>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#991B1B]">
                <span>Blind spot</span>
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
              <p className="mt-1 text-[11px] text-[#625E57]">
                Low confidence (1–3) · Low score (0–2)
              </p>
            </div>

            <div className="rounded-lg border border-[#DBEAFE] bg-[#EFF6FF] p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#1D4ED8]">
                <span>Better than expected</span>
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
              (felt {calibration.blindSpotConcepts[0].studentConfidence}/5,{" "}
              {calibration.blindSpotConcepts[0].wasOverridden
                ? `AI: ${calibration.blindSpotConcepts[0].aiGrade}/5 · Override: ${calibration.blindSpotConcepts[0].finalGrade}/5`
                : `AI: ${calibration.blindSpotConcepts[0].aiGrade}/5`}
              )
              {calibration.blindSpotConcepts[0].isSample && (
                <span className="ml-1.5 rounded border border-[#E6E1D6] bg-white px-1.5 py-0.2 text-[10px] text-[#625E57]">
                  Sample History
                </span>
              )}
            </div>
          )}

          {calibration.recentOverrides.length > 0 && (
            <div
              id="recent-overrides-list"
              className="mt-3 rounded-lg border border-[#DBEAFE] bg-[#F8FAFF] px-3 py-2.5 text-xs text-[#1E3A8A]"
            >
              <div className="font-semibold text-[#1D4ED8]">
                Grades you changed
              </div>
              <div className="mt-1 space-y-1">
                {calibration.recentOverrides.slice(0, 3).map((ov, i) => (
                  <div
                    key={i}
                    className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="truncate font-medium text-[#18181B]">
                      {ov.conceptTitle}
                    </span>
                    <span className="font-mono-metric text-[#1D4ED8]">
                      AI: {ov.aiGrade}/5 · Override: {ov.finalGrade}/5
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 14-Day Review Forecast Chart */}
      <section className="min-w-0 overflow-x-auto rounded-xl border border-[#E6E1D6] bg-white p-5">
        <div className="flex items-center justify-between border-b border-[#EFECE4] pb-3">
          <div>
            <h2 className="font-editorial text-xl font-medium text-[#18181B]">
              The next 14 days
            </h2>
            <p className="text-xs text-[#57534E]">
              Reviews scheduled each day in your time zone.
            </p>
          </div>
        </div>

        {/* Extra bottom padding & leading so descenders like the "y" in "Today" are never clipped */}
        <div
          id="review-forecast-chart"
          className="mt-5 grid h-44 min-w-[620px] items-end gap-1.5 pb-4"
          style={{
            gridTemplateColumns: `repeat(${forecast.length}, minmax(0, 1fr))`,
          }}
        >
          {forecast.map((day) => {
            const pct =
              day.count === 0 ? 6 : Math.max(18, (day.count / maxForecast) * 100);
            const detail =
              day.count > 0
                ? `${day.label} (${day.dateKey}): ${day.dueNowCount} due now, ${day.scheduledCount} scheduled — ${day.conceptTitles.join(", ")}`
                : `${day.label} (${day.dateKey}): 0 reviews`;
            return (
              <div
                key={day.dateKey}
                title={detail}
                className="flex h-full flex-col items-center justify-end gap-1.5 overflow-visible"
              >
                <span className="font-mono-metric text-[10px] leading-none text-[#57534E]">
                  {day.count > 0 ? day.count : ""}
                </span>
                <div className="flex w-full flex-1 items-end">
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
                </div>
                <span
                  className={`whitespace-nowrap pb-0.5 text-[10px] leading-tight ${
                    day.isToday
                      ? "font-semibold text-[#1F6F50]"
                      : "text-[#625E57]"
                  }`}
                >
                  {day.label}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom Grid: Concept Mastery Heatmap + Mistakes to revisit */}
      <div className="grid gap-5 min-[900px]:grid-cols-2">
        {/* Progress by topic / Heatmap */}
        <section className="rounded-xl border border-[#E6E1D6] bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="border-b border-[#EFECE4] pb-3">
            <h2 className="font-editorial text-xl font-medium text-[#18181B]">
              Progress by topic
            </h2>
            <p className="text-xs text-[#57534E]">
              Choose a topic to practice it now.
            </p>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {concepts.map((concept) => {
              const score = getMasteryScorePercent(concept);
              const tier = getMasteryTier(concept);
              const status = getCardStatus(concept.schedule);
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
                  <div className="flex flex-wrap items-start justify-between gap-2">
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
                  <div className="mt-2 flex items-center justify-between font-mono-metric text-[10px] text-[#625E57]">
                    <span>
                      Page {concept.pageNumber}
                    </span>
                    <span>
                      {!status.isDue
                        ? status.relativeLabel
                        : concept.schedule.intervalDays > 0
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
        <section
          id="recurring-misconceptions-card"
          className="rounded-xl border border-[#E6E1D6] bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04)]"
        >
          <div className="border-b border-[#EFECE4] pb-3">
            <h2 className="font-editorial text-xl font-medium text-[#18181B]">
              Mistakes to revisit
            </h2>
            <p className="text-xs text-[#57534E]">
              Similar mistakes are grouped together so you can spot patterns.
            </p>
          </div>

          {recurringMisconceptions.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#57534E]">
              No repeated mistakes yet.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {recurringMisconceptions.slice(0, 5).map((item) => (
                <div
                  key={item.key}
                  data-misconception-key={item.key}
                  className="rounded-lg border border-[#FECACA] bg-[#FEF2F2]/60 p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#991B1B]">
                      <MessageSquareWarning className="h-3.5 w-3.5 shrink-0" />
                      <span>{item.label}</span>
                      {item.isSampleOnly && (
                        <span className="rounded border border-[#E6E1D6] bg-white px-1.5 py-0.2 text-[10px] font-normal text-[#625E57]">
                          Sample History
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 rounded-full border border-[#FECACA] bg-white px-2 py-0.5 font-mono-metric text-[10px] font-medium text-[#991B1B]">
                      {item.count}×
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#3F3F46]">
                    <strong>Correction:</strong> {item.correction}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#625E57]">
                      Concept: {item.conceptTitles.join(", ")}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDrillConcept(item.conceptIds[0])}
                      className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Practice →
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
