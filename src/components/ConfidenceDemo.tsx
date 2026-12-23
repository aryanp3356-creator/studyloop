"use client";

import { useState } from "react";
import { ArrowRight, BookOpen, Upload } from "lucide-react";
import { createInitialSchedule, formatIntervalLabel, previewReview } from "@/lib/sm2";
import type { StudentConfidence } from "@/lib/types";

export const exampleAnswer = "A page fault is a hardware failure that causes a segfault and crashes the process.";

const levels = [1, 2, 3, 4, 5] as const;

export function ConfidenceDemo({ start, biology, ingest, sample }: {
  start: (confidence: StudentConfidence) => void;
  biology: () => void;
  ingest: () => void;
  sample: () => void;
}) {
  const [confidence, setConfidence] = useState<StudentConfidence>(5);
  const preview = previewReview(createInitialSchedule(), 1, confidence);
  const urgent = preview.intervalDays < 1;

  return (
    <div className="grid items-center gap-9 py-3 sm:py-10 lg:grid-cols-2 lg:gap-14">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#1F6F50]">Confidence check</p>
        <h1 className="font-editorial mt-5 text-5xl leading-[1.04] tracking-tight sm:text-6xl">
          Catch the mistakes you’re <em className="text-[#1F6F50]">sure</em> you got right.
        </h1>
        <p className="mt-5 max-w-md leading-relaxed text-[#57534E]">
          Explain what you remember. StudyLoop checks your answer against your notes and brings confident mistakes back sooner.
        </p>
        <div className="mt-7 flex flex-wrap gap-3 text-sm font-semibold">
          <button id="btn-empty-go-ingest" onClick={ingest} className="flex cursor-pointer items-center gap-2 rounded-lg bg-[#1F6F50] px-4 py-3 text-white hover:bg-[#17563D]">
            <Upload size={16} /> Use my PDF or notes
          </button>
          <button id="btn-empty-try-bio" onClick={biology} className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#D8D3C9] bg-white px-4 py-3 hover:bg-[#F3EFE6]">
            <BookOpen size={16} /> Try High School Biology
          </button>
        </div>
        <button id="btn-empty-load-sample" onClick={sample} className="mt-5 cursor-pointer text-sm font-semibold text-[#1F6F50] underline underline-offset-4">
          Load Sample Lecture (OS 301)
        </button>
      </div>

      <section aria-label="Interactive scheduling example" className="overflow-hidden rounded-2xl border border-[#DDD9CD] bg-white shadow-[0_16px_42px_-24px_#174D3640]">
        <div className="bg-[#123F32] p-6 text-white sm:p-8">
          <div className="flex flex-wrap justify-between gap-2 text-xs font-semibold text-[#C3E8D7]">
            <span>OS 301 · Example answer</span><span>Illustrative grade · 1/5</span>
          </div>
          <blockquote className="font-editorial mt-5 text-2xl leading-snug">“{exampleAnswer}”</blockquote>
        </div>
        <div className="space-y-5 p-6 sm:p-8">
          <fieldset>
            <legend className="text-sm font-semibold">How sure were you?</legend>
            <div className="mt-3 grid grid-cols-5 gap-2">
              {levels.map(n => (
                <button key={n} aria-pressed={n === confidence} onClick={() => setConfidence(n)}
                  className="cursor-pointer rounded-lg border border-[#DDD9CD] py-2.5 font-semibold hover:border-[#1F6F50] aria-pressed:border-[#1F6F50] aria-pressed:bg-[#1F6F50] aria-pressed:text-white">
                  {n}
                </button>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-xs text-[#57534E]"><span>Guessing</span><span>Certain</span></div>
          </fieldset>
          <div aria-live="polite" id="example-interval" className="rounded-xl bg-[#F7F5EF] p-4">
            <div className="flex items-center justify-between gap-2 text-sm">
              <strong>{urgent ? "Blind spot" : "Known gap"}</strong>
              <span>Review in <b>{formatIntervalLabel(preview.intervalDays, false)}</b></span>
            </div>
            <div className="my-3 h-2 overflow-hidden rounded-full bg-[#E6E1D6]" aria-hidden="true">
              <div style={{ width: preview.intervalDays * 100 + "%" }} className="h-full rounded-full bg-[#1F6F50] motion-safe:transition-[width]" />
            </div>
            <p className="text-xs leading-relaxed text-[#57534E]">
              {urgent ? "High confidence moves this review 18 hours earlier. Try a lower rating." : "You spotted the uncertainty. Try a 5 to see what changes."}
            </p>
          </div>
          <button id="try-example" onClick={() => start(confidence)} className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#123F32] px-4 py-3 text-sm font-semibold text-white hover:bg-[#1F6F50]">
            Try this answer <ArrowRight size={16} />
          </button>
          <p className="text-center text-xs text-[#57534E]">Edit the answer before grading. Your result may differ.</p>
        </div>
      </section>
    </div>
  );
}
