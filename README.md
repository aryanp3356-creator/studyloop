# StudyLoop — Know what you actually know.

**Live Demo:** https://studyloop-ruby.vercel.app/  
**Track:** ForgeHacks December 2026 · *AI + Education*

StudyLoop turns passive lecture notes and PDFs into an **evidence-first conceptual spaced-repetition loop**. Instead of keyword flashcards, it extracts page-cited atomic concepts, asks mastery-calibrated free-text questions, measures **Confidence vs. Actual Understanding** to catch Blind Spots, runs a **1-turn Socratic Repair Loop** before spoiling answers, and updates an exact-timestamp SuperMemo **SM-2** schedule.

---

## 15-Second Judge Quickstart

1. Open **https://studyloop-ruby.vercel.app/** (no login required).
2. Click **Load Sample Lecture (OS 301)** — loads 7 concepts across 4 pages (clearly tagged `Sample History` on seeded reviews).
3. Pick your **Confidence (`1–5`)** before answering.
4. Try typing a plausible-sounding wrong answer on *Demand Paging & Page Faults* (e.g., *"A page fault is a hardware failure that crashes the process"*) with confidence `5`:
   - StudyLoop hides the **Source Excerpt**, shows which rubric points were hit, gives a **1-sentence Socratic hint**, and lets you **Try Once More** (or **Reveal & Finish**).
   - A confident-but-wrong **Blind Spot ⚠️** schedules an urgent **`6h`** review (`In 6h`, not immediately re-queued).
5. Override the AI's `0–5` rating if you disagree (`AI: X/5 · Override: Y/5`), save to SM-2, and check the **Dashboard** for the **4-Quadrant Calibration Matrix**, **14-Day Local Forecast**, and **Deduplicated Misconceptions**.

*(To test PDF ingestion, click **Ingest** and upload any selectable-text PDF ≤ 10 MB.)*

---

## Why This Isn't a Thin Wrapper

- **Deterministic SM-2 with exact `dueAt` timestamps (`src/lib/sm2.ts`)**: Real easiness factor, repetitions, intervals, Blind Spot `-0.15` EF penalty + `6h` urgent interval, strict `dueAt <= Date.now()` due gating, and local-calendar-day 14-day forecast grouping.
- **Chain-of-Evidence Grading (`src/lib/llm.ts`, `src/lib/schemas.ts`)**: Strict Zod schemas force the model to emit per-criterion `evidenceChecks`, canonical `misconceptions`, and a non-spoiling `socraticHint` *before* emitting the `0–5` grade.
- **Prompt-Injection Isolation**: Untrusted PDF notes, rubrics, known misconceptions, and student answers are XML-escaped inside `<lecture_notes>`, `<rubric>`, `<known_misconceptions>`, and `<student_answer>` delimiters. Prompt-injection and off-topic attempts skip Socratic Repair and are excluded from academic analytics.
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

- **No auth / user accounts / hosted DB**: Zero login wall lets hackathon judges experience the full loop in under 15 seconds while keeping personal notes private on-device.
- **No keyword-only auto-grading shortcuts**: Even in Demo Mode (when no API key is configured), the UI explicitly badges `"Demo Mode — Add API key for live LLM"` and uses semantic paraphrase clusters + misconception detectors rather than exact keyword matching.
- **No multi-turn chatbot drift**: StudyLoop caps repair to **1 focused Socratic turn** so learners spend time recalling, not chatting.

## Honest Limitations

- **Browser-local persistence**: Data is stored in `localStorage` per browser/origin; clearing site data or switching devices starts fresh.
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
