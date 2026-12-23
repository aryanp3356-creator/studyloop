"use client";

import { NOTES_LIMIT } from "@/lib/limits";
import React, { useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  SAMPLE_BIOLOGY_LECTURE_NOTES,
  SAMPLE_OS_LECTURE_NOTES,
} from "@/lib/sample-lectures";
import type { ExtractedConceptDraft } from "@/lib/types";

interface IngestViewProps {
  onAddExtractedConcepts: (drafts: ExtractedConceptDraft[], deckTitle: string) => void;
  onLoadSampleOSDeck: () => void;
  prefillBioToken?: number;
}

export function IngestView({
  onAddExtractedConcepts,
  onLoadSampleOSDeck,
  prefillBioToken = 0,
}: IngestViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [deckTitleHint, setDeckTitleHint] = useState(() =>
    prefillBioToken > 0 ? "BIO 204 · Cellular Respiration & GPCRs" : ""
  );
  const [notesText, setNotesText] = useState(() =>
    prefillBioToken > 0 ? SAMPLE_BIOLOGY_LECTURE_NOTES : ""
  );
  const excess = notesText.trim().length - NOTES_LIMIT;
  const [pdfMeta, setPdfMeta] = useState<{
    fileName: string;
    totalPages: number;
    charCount: number;
  } | null>(null);
  const [isParsingPdf, setIsParsingPdf] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [extractInfo, setExtractInfo] = useState<{
    deckTitle: string;
    mode: "live" | "demo";
    provider: string;
    concepts: ExtractedConceptDraft[];
  } | null>(null);

  function fillBiologyNotes() {
    setErrorMsg(null);
    setExtractInfo(null);
    setPdfMeta(null);
    setDeckTitleHint("BIO 204 · Cellular Respiration & GPCRs");
    setNotesText(SAMPLE_BIOLOGY_LECTURE_NOTES);
  }

  async function handlePdfUpload(file: File) {
    setErrorMsg(null);
    setPdfMeta(null);
    setExtractInfo(null);
    setIsParsingPdf(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/ingest/pdf", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || "Could not extract text from this PDF.");
        return;
      }

      setNotesText(data.formattedText);
      setPdfMeta({
        fileName: data.fileName || file.name,
        totalPages: data.totalPages,
        charCount: data.charCount,
      });
      if (!deckTitleHint.trim()) {
        setDeckTitleHint(
          (data.fileName || file.name).replace(/\.pdf$/i, "").replace(/[-_]+/g, " ")
        );
      }
    } catch {
      setErrorMsg("Network error while uploading PDF. Please try again.");
    } finally {
      setIsParsingPdf(false);
    }
  }

  async function handleExtract() {
    setErrorMsg(null);
    setExtractInfo(null);
    setIsExtracting(true);

    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notesText,
          deckTitleHint: deckTitleHint.trim() || undefined,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || "Extraction failed.");
        return;
      }

      if (data.status === "insufficient_input" || !data.concepts?.length) {
        setErrorMsg(
          data.reason ||
            "Not enough conceptual material was found. Add a few detailed paragraphs and try again."
        );
        return;
      }

      setExtractInfo({
        deckTitle: data.deckTitle || deckTitleHint || "Study Deck",
        mode: data.mode,
        provider: data.provider,
        concepts: data.concepts,
      });
    } catch {
      setErrorMsg("Unexpected error while extracting concepts.");
    } finally {
      setIsExtracting(false);
    }
  }

  function handleRemoveDraft(id: string) {
    if (!extractInfo) return;
    setExtractInfo({
      ...extractInfo,
      concepts: extractInfo.concepts.filter((c) => c.id !== id),
    });
  }

  function handleCommitDeck() {
    if (!extractInfo || extractInfo.concepts.length === 0) return;
    onAddExtractedConcepts(extractInfo.concepts, extractInfo.deckTitle);
    setExtractInfo(null);
    setNotesText("");
    setDeckTitleHint("");
    setPdfMeta(null);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Quick-start card */}
      <section className="rounded-xl border border-[#E6E1D6] bg-white p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="font-editorial text-2xl font-medium tracking-tight text-[#18181B]">
              Add study notes
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              Upload a PDF or paste your notes. Check the topics and quotes before you start.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              id="btn-load-sample-lecture"
              type="button"
              onClick={onLoadSampleOSDeck}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#1F6F50] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#195940] cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              Load Sample Lecture
            </button>
            <button
              id="btn-ingest-try-bio"
              type="button"
              onClick={fillBiologyNotes}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E6E1D6] bg-white px-3.5 py-2.5 text-sm font-medium text-[#57534E] transition hover:border-[#C7C0B3] hover:text-[#18181B] cursor-pointer"
            >
              Try High School Biology
            </button>
          </div>
        </div>
      </section>

      {/* PDF Upload & Notes Form */}
      <section className="rounded-xl border border-[#E6E1D6] bg-white p-6 shadow-[0_1px_2px_rgba(24,24,27,0.04)] space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="input-deck-title"
              className="block text-xs font-semibold uppercase tracking-wider text-[#57534E]"
            >
              Course / Deck Title (optional)
            </label>
            <input
              id="input-deck-title"
              type="text"
              value={deckTitleHint}
              onChange={(e) => setDeckTitleHint(e.target.value)}
              placeholder="e.g., BIO 204 · Cellular Respiration"
              className="mt-1.5 w-full rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] px-3 py-2 text-sm text-[#18181B] placeholder:text-[#716D65] focus:border-[#1F6F50] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-col justify-end">
            <input
              ref={fileInputRef}
              id="input-pdf-upload"
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handlePdfUpload(f);
                e.currentTarget.value = "";
              }}
            />
            <button
              id="btn-upload-pdf"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isParsingPdf || isExtracting}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-dashed border-[#C7C0B3] bg-[#FAF8F4] px-4 py-2 text-sm font-medium text-[#18181B] transition hover:border-[#1F6F50] hover:bg-[#F3EFE6] disabled:opacity-60 cursor-pointer"
            >
              {isParsingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#1F6F50]" />
              ) : (
                <Upload className="h-4 w-4 text-[#1F6F50]" />
              )}
              {isParsingPdf ? "Extracting PDF pages…" : "Upload Lecture PDF (≤ 10 MB)"}
            </button>
          </div>
        </div>

        {pdfMeta && (
          <div className="flex items-center gap-2.5 rounded-lg border border-[#D3E5DC] bg-[#F1F8F4] px-3.5 py-2.5 text-xs text-[#166534]">
            <FileText className="h-4 w-4 shrink-0" />
            <span>
              Extracted <strong>{pdfMeta.fileName}</strong> ·{" "}
              <span className="font-mono-metric">{pdfMeta.totalPages}</span> page(s) ·{" "}
              <span className="font-mono-metric">
                {pdfMeta.charCount.toLocaleString()}
              </span>{" "}
              characters with <code className="font-mono-metric">[Page N]</code> citations
              preserved.
            </span>
          </div>
        )}

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="textarea-lecture-notes"
              className="text-xs font-semibold uppercase tracking-wider text-[#57534E]"
            >
              Lecture Text ({notesText.trim() ? `${notesText.trim().split(/\s+/).length} words` : "empty"})
            </label>
            <div className="flex items-center gap-2 text-xs">
              <button
                id="btn-fill-bio-notes"
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setExtractInfo(null);
                  setPdfMeta(null);
                  setDeckTitleHint("BIO 204 · Cellular Respiration & GPCRs");
                  setNotesText(SAMPLE_BIOLOGY_LECTURE_NOTES);
                }}
                className="rounded-md border border-[#E6E1D6] bg-[#FAF8F4] px-2.5 py-1 font-medium text-[#57534E] transition hover:border-[#C7C0B3] hover:text-[#18181B] cursor-pointer"
              >
                Fill Cell Bio Notes
              </button>
              <button
                id="btn-fill-os-notes"
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setExtractInfo(null);
                  setPdfMeta(null);
                  setDeckTitleHint("OS 301 · Virtual Memory");
                  setNotesText(SAMPLE_OS_LECTURE_NOTES);
                }}
                className="rounded-md border border-[#E6E1D6] bg-[#FAF8F4] px-2.5 py-1 font-medium text-[#57534E] transition hover:border-[#C7C0B3] hover:text-[#18181B] cursor-pointer"
              >
                Fill OS Notes
              </button>
            </div>
          </div>

          <textarea
            id="textarea-lecture-notes"
            rows={9}
            value={notesText}
            onChange={(e) => { setExtractInfo(null); setNotesText(e.target.value); }}
            readOnly={isExtracting || isParsingPdf}
            placeholder="Paste lecture notes or upload a PDF above. Use optional [Page 1], [Page 2] markers to track exact source page citations..."
            className="mt-1.5 w-full rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] p-3.5 text-sm leading-relaxed text-[#18181B] placeholder:text-[#716D65] focus:border-[#1F6F50] focus:bg-white focus:outline-none"
          />
        </div>

        {excess > 0 && (
          <p role="alert" id="notes-over-limit" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
            These notes exceed the 28,000 character limit by {excess.toLocaleString()}.
            Split them into smaller sections and extract each separately. Nothing has been cut.
          </p>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-[#F5C6C6] bg-[#FEF2F2] p-3.5 text-sm text-[#991B1B]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-[#625E57]">
            Use non-sensitive notes. Live grading and extraction send content to the AI provider.
          </p>
          <button
            id="btn-extract-concepts"
            type="button"
            onClick={handleExtract}
            disabled={isExtracting || isParsingPdf || excess > 0 || !notesText.trim()}
            className="inline-flex shrink-0 justify-center items-center gap-2 rounded-lg bg-[#1F6F50] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#27272A] disabled:opacity-45 cursor-pointer"
          >
            {isExtracting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <BookOpen className="h-4 w-4" />
            )}
            {isExtracting ? "Finding topics…" : "Find study topics"}
          </button>
        </div>
      </section>

      {/* Extraction Preview */}
      {extractInfo && (
        <section className="rounded-xl border border-[#D3E5DC] bg-white p-6 shadow-[0_1px_2px_rgba(24,24,27,0.04)] space-y-4">
          <div className="flex flex-col gap-3 border-b border-[#EFECE4] pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#1F6F50]" />
                <h2 className="font-editorial text-xl font-medium text-[#18181B]">
                  Study topics ({extractInfo.concepts.length})
                </h2>
                <span className="rounded-full border border-[#E6E1D6] bg-[#FAF8F4] px-2 py-0.5 font-mono-metric text-[11px] text-[#57534E]">
                  {extractInfo.mode === "live"
                    ? `Live · ${extractInfo.provider}`
                    : "Demo heuristic"}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#57534E]">
                <strong>{extractInfo.deckTitle}</strong> · {extractInfo.mode === "live"
                  ? "Only excerpts matched to the cited page are shown. Check the key points before studying."
                  : "Review the quotes and key points before studying."}
              </p>
            </div>
            <button
              id="btn-commit-extracted-deck"
              type="button"
              onClick={handleCommitDeck}
              disabled={extractInfo.concepts.length === 0}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#1F6F50] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#195940] disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add {extractInfo.concepts.length} to Study Queue
            </button>
          </div>

          <div className="space-y-3">
            {extractInfo.concepts.map((concept) => (
              <div
                key={concept.id}
                className="rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-[#18181B]">
                        {concept.title}
                      </h3>
                      <span className="rounded border border-[#DBEAFE] bg-[#EFF6FF] px-1.5 py-0.5 font-mono-metric text-[11px] text-[#1D4ED8]">
                        Page {concept.pageNumber}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#57534E]">{concept.summary}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveDraft(concept.id)}
                    title="Remove concept"
                    className="rounded p-1 text-[#625E57] transition hover:bg-[#EFECE4] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <blockquote className="mt-2.5 border-l-2 border-[#C7C0B3] pl-3 text-xs italic text-[#57534E]">
                  “{concept.sourceQuote}”
                </blockquote>

                <details className="mt-3">
                  <summary className="cursor-pointer text-xs font-semibold text-[#1F6F50]">What your answer should cover</summary>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                  {concept.rubric.map((r) => (
                    <span
                      key={r.id}
                      className="rounded-md border border-[#E6E1D6] bg-white px-2 py-1 text-[11px] text-[#3F3F46]"
                    >
                      {r.criterion}
                    </span>
                  ))}
                  </div>
                </details>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
