"use client";

import { useState } from "react";
import { ArrowRight, BookOpen, Upload } from "lucide-react";
import { createInitialSchedule, previewReview } from "@/lib/sm2";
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
    <div className="grid items-center gap-7 py-1 sm:py-5 min-[900px]:grid-cols-2 lg:gap-12 xl:py-9">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#1F6F50]">Confidence check</p>
        <h1 className="font-editorial mt-4 text-balance text-[2.55rem] leading-[1.04] tracking-tight sm:text-5xl xl:text-[3.75rem]">
          Catch the mistakes you’re <em className="text-[#1F6F50]">sure</em> you got right.
        </h1>
        <p className="mt-4 max-w-md text-pretty leading-relaxed text-[#57534E]">
          Explain what you remember. StudyLoop checks your answer against your notes and brings confident mistakes back sooner.
        </p>
        <div className="mt-6 flex flex-wrap gap-2 text-sm font-semibold">
          <button id="btn-empty-go-ingest" onClick={ingest} className="flex cursor-pointer items-center gap-2 rounded-lg bg-[#1F6F50] px-4 py-3 text-white hover:bg-[#17563D]">
            <Upload size={16} /> Use my PDF or notes
          </button>
          <button id="btn-empty-try-bio" onClick={biology} className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#D8D3C9] bg-white px-4 py-3 hover:bg-[#F3EFE6]">
            <BookOpen size={16} /> Try biology
          </button>
        </div>
        <button id="btn-empty-load-sample" onClick={sample} className="mt-5 cursor-pointer text-sm font-semibold text-[#1F6F50] underline underline-offset-4">
          Practice with sample questions
        </button>
      </div>

      <section aria-label="Interactive scheduling example" className="overflow-hidden rounded-2xl border border-[#DDD9CD] bg-white shadow-[0_16px_42px_-24px_#174D3640]">
        <div className="bg-[#123F32] p-5 text-white sm:px-7 sm:py-6">
          <div className="flex flex-wrap justify-between gap-2 text-xs font-semibold text-[#C3E8D7]">
            <span>Computer science · Sample answer</span><span>Example grade · 1/5</span>
          </div>
          <blockquote className="font-editorial mt-4 text-pretty text-xl leading-snug sm:text-2xl">“{exampleAnswer}”</blockquote>
        </div>
        <div className="space-y-4 p-5 sm:px-7 sm:py-6">
          <fieldset>
            <legend className="text-sm font-semibold">How sure are you?</legend>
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
          <div aria-live="polite" aria-atomic="true" id="example-interval"
            className={`rounded-xl border p-4 ${urgent ? "border-[#EAC8A1] bg-[#FFF5E7] text-[#8B390F]" : "border-[#C6DFD3] bg-[#EEF7F2] text-[#14543C]"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
              <span>{["Guessing", "Shaky", "Unsure", "Confident", "Certain"][confidence - 1]}</span>
              <span className="rounded-full bg-white/80 px-2.5 py-1 text-xs">{urgent ? "Blind Spot" : "Needs practice"}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
              <span className="text-sm">Review in</span>
              <strong className="font-editorial text-4xl leading-none tracking-tight">{urgent ? `${preview.intervalDays * 24} hours` : "1 day"}</strong>
            </div>
            <div className="my-3 h-2 overflow-hidden rounded-full bg-black/10" aria-hidden="true">
              <div style={{ width: preview.intervalDays * 100 + "%" }} className="h-full rounded-full bg-current motion-safe:transition-[width]" />
            </div>
            <p className="text-xs leading-relaxed">
              {urgent ? "Same grade, 18 hours sooner. Try a 1 to compare." : "Same grade, full day. Try a 5 to compare."}
            </p>
          </div>
          <button id="try-example" onClick={() => start(confidence)} className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#123F32] px-4 py-3 text-sm font-semibold text-white hover:bg-[#1F6F50]">
            Try this answer <ArrowRight size={16} />
          </button>
          <p className="text-center text-xs text-[#57534E]">You can edit the example before you submit it.</p>
        </div>
      </section>
    </div>
  );
}
