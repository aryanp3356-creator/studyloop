# StudyLoop — Know what you actually know.

**Live Demo:** https://studyloop-ruby.vercel.app/  
**Track:** ForgeHacks December 2026 · *AI + Education*

**Catch the mistakes you’re sure you got right.** Explain a concept in your own words, compare your confidence with the evidence, and see when to review it.

## Which topic would you skip tonight?

A student with twenty minutes before an exam may skip the topic they feel most certain about. StudyLoop asks for confidence before showing feedback. When an explanation misses the mechanism, that confidence can change the review order.

**What you can verify**

- Change only confidence in the interactive example. A confident miss brings the same low score back 18 hours earlier.
- Import a lecture. Live extraction keeps an AI excerpt only when it appears on the cited page after whitespace normalization. This verifies the quotation, not the interpretation.
- Save a review and open the dashboard. The hint summary counts first-attempt blind spots separately from strong retries, excludes seeded history and ignores manual overrides. A better retry shows immediate improvement. Long-term retention still needs testing.

## Judge quickstart

**30-second walkthrough**

Change confidence from 5 to 2 on the opening example. The same 1/5 grade moves from a six-hour review to one day. Choose 5 again and click **Try this answer** to edit the example and grade it. The preview illustrates the scheduler. The actual grader evaluates the submitted text. If offered a hint, retry or reveal, then compare confidence and grade before saving.

**Manual walkthrough from an empty workspace**

1. Open the [live app](https://studyloop-ruby.vercel.app/) and choose **Load Sample Lecture (OS 301)**. Seven cards include three seeded reviews labeled **Sample History**.
2. On **Demand Paging & Page Faults**, select **5 Certain** and try “A page fault always means the RAM chip failed.”
3. A low score at high confidence flags a **Blind Spot**. Compare the proposed review with the ordinary one-day interval. Try an override, then restore the original rating and save. The six-hour review belongs in **Upcoming** until it is due.
4. On a partial answer, use the hint and retry once. Neutral topic labels keep verdicts hidden until final feedback. Check the source and each scored idea after the retry.

*(To test PDF ingestion, click **Ingest** and upload any selectable-text PDF ≤ 10 MB.)*

---

## Why This Isn't a Thin Wrapper

- **Deterministic SM-2 with exact `dueAt` timestamps (`src/lib/sm2.ts`)**: Real easiness factor, repetitions, intervals, Blind Spot `-0.15` EF penalty + `6h` urgent interval, strict `dueAt <= Date.now()` due gating, and local-calendar-day 14-day forecast grouping.
- **Question-specific grading** — Each question part carries a validated rubric ID. Both attempts use the same subset. The grading prompt excludes the student's confidence, and the scheduler compares review intervals with and without confidence. Schema checks validate IDs and response shape. Students can challenge the model's judgment.
- **Prompt-Injection Isolation**: Untrusted PDF notes, rubrics, known misconceptions, and student answers are XML-escaped inside `<lecture_notes>`, `<rubric>`, `<known_misconceptions>`, and `<student_answer>` delimiters. Prompt-injection and off-topic attempts skip Socratic Repair and are excluded from the recurring misconception list.
- **Self-Improving Misconception Deduplication (`src/lib/study-engine.ts`)**: Canonical keys + fuzzy equivalence merging collapse reworded repeats (e.g., *"Page fault means program crash or hardware defect"* + *"Page faults indicate hardware failure and crashes"*) into one recurring entry (`2×`) fed back into future prompts.
- **Anti-Leak Socratic Repair (`src/components/StudySessionView.tsx`)**: Entering 1-turn repair automatically collapses and hides the source quote and rubric hint until the student retries or clicks **Reveal & Finish**.
- **Human-in-the-Loop Audit Trail**: Original AI grades remain distinct from student overrides (`AI: 5/5 · Override: 4/5`) in both review cards and the Mastery Dashboard.

---

## Architecture

```mermaid
flowchart LR
    U[Student / Judge] -->|Upload PDF or Paste Notes| ING["/api/ingest/pdf + /api/extract"]
    ING -->|Page-Cited Concepts & Rubrics| LS[(Browser localStorage)]
    LS -->|Exact dueAt <= now + Mastery Tier| Q["/api/question (AbortController + retry)"]
    Q -->|Adaptive Depth Prompt| U
    U -->|Confidence 1-5 + Free-Text Answer| G["/api/grade"]
    G -->|XML-Isolated Prompt + Zod Schema| LLM["Live LLM (Gemini/OpenAI/Groq) or Demo Heuristic"]
    LLM -->|Genuine Grade 1-3| SR["1-Turn Socratic Repair (Source Hidden)"]
    SR -->|Try Once More| G
    LLM -->|Off-Topic / Injection / Grade 0 or 4-5| HITL["Evidence Breakdown + AI vs Override"]
    SR -->|Reveal & Finish| HITL
    HITL -->|Final Grade + Confidence Calibration| SM2["Exact-Time SM-2 (6h Urgent Blind Spot)"]
    SM2 -->|dueAt UTC ISO + Deduplicated Keys| LS
    LS --> DASH["Mastery Dashboard (Queue, 4-Quadrant Matrix, Local Forecast)"]
```

---

## Deliberate Non-Goals (v1)

- **No auth / user accounts / hosted DB**: Review history stays in this browser. Live extraction and grading send relevant content to the server and model provider. Use non-sensitive material.
- **No keyword-only auto-grading shortcuts**: Even in Demo Mode (when no API key is configured), the UI explicitly badges `"Demo Mode — Add API key for live LLM"` and uses semantic paraphrase clusters + misconception detectors rather than exact keyword matching.
- **No multi-turn chatbot drift**: StudyLoop caps repair to **1 focused Socratic turn** so learners spend time recalling, not chatting.

## Honest Limitations

- **Browser-local persistence**: Data is stored in `localStorage` per browser/origin; clearing site data or switching devices starts fresh.
- **Long lectures**: Split notes longer than 28,000 characters into sections before extracting. StudyLoop flags oversized input without silently discarding later pages.
- **Scanned-image PDFs require OCR**: `unpdf` extracts embedded selectable text only; image-only PDFs return a clean error instructing the student to run OCR or paste text.
- **Demo Mode heuristics vs. Live LLM**: Without `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `GROQ_API_KEY`, the local fallback covers core OS/biology paraphrase and misconception patterns—add an API key for open-ended grading across arbitrary subjects.

---

## Local Setup & Environment Variables

```bash
npm install
cp .env.example .env.local # Optional: add GEMINI_API_KEY, OPENAI_API_KEY, or GROQ_API_KEY
npm run dev
```

| Variable | Description | Default |
| --- | --- | --- |
| `LLM_PROVIDER` | `auto`, `gemini`, `openai`, `groq`, or `demo` | `auto` |
| `LLM_MODEL` | Optional model override | `gemini-2.5-flash` / `gpt-4o-mini` / `llama-3.3-70b-versatile` |
| `GEMINI_API_KEY` | Google Gemini API key | — |
| `OPENAI_API_KEY` | OpenAI API key | — |
| `GROQ_API_KEY` | Groq API key | — |

## Verification

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint
npm test            # Vitest unit & regression tests
npm run build       # Production Next.js build
```
