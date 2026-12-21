# StudyLoop

**Conceptual Spaced Repetition with Evidence-First Grading, Confidence Calibration, and 1-Turn Socratic Repair**

Built for **ForgeHacks December 2026** (Track: *AI + Education*).

StudyLoop replaces passive keyword flashcards with a closed-loop conceptual mastery engine: students paste lecture notes or upload a PDF, StudyLoop extracts atomic concepts with exact page citations and conceptual rubrics, asks adaptive depth-calibrated questions, probes "Illusion of Competence" blind spots via confidence calibration, guides learners through a 1-turn Socratic repair loop before spoiling answers, and schedules future reviews using deterministic SuperMemo SM-2 math.

---

## Core Capabilities

- **Page-Preserving PDF & Notes Ingestion (`src/lib/pdf.ts`)**: Extracts text page-by-page via `unpdf`, preserving `[Page N]` markers for verbatim source quotes and handling empty, oversized (>10 MB), corrupt, or scanned-image PDFs cleanly.
- **Prompt-Engineered AI Layer (`src/lib/llm.ts`, `src/lib/schemas.ts`)**:
  - Provider-agnostic adapter supporting **Gemini**, **OpenAI**, and **Groq**, validated against strict **Zod** JSON schemas with automatic single-turn schema repair.
  - Isolates untrusted PDF/note text and student responses inside XML delimiters (`<lecture_notes>`, `<rubric>`, `<student_answer>`, `<past_misconceptions>`) with tag-escaping to resist prompt injection.
  - Few-shot conceptual grading examples + **Chain-of-Evidence** ordering (`evidenceChecks` emitted *before* the `0–5` grade), explicitly rejecting off-topic/injection inputs.
  - **Honest Demo Mode**: Automatically falls back to a deterministic semantic-paraphrase & misconception heuristic when no API key is configured, clearly badged `"Demo Mode — Add API key for live LLM"`.
- **"Illusion of Competence" Confidence Calibration (`src/lib/sm2.ts`)**:
  - Students rate their confidence (`1–5`) before submitting.
  - Attempts are classified into 4 quadrants: **Mastered**, **Blind Spot ⚠️** (high confidence + low score), **Lucky / Underconfident**, and **Needs Work**.
  - Blind Spots receive an urgent shorter SM-2 review interval (`6h`) and extra easiness penalty.
- **1-Turn Socratic Repair Loop (`src/components/StudySessionView.tsx`)**:
  - On partial/missed answers (`grade < 4`), StudyLoop shows which rubric points were hit plus a 1-sentence non-spoiling Socratic hint, letting the student **"Try Once More"** (or **"Reveal & Finish"**) and highlighting resolved misconceptions.
- **Human-in-the-Loop Override & Adaptive Ladder (`src/lib/study-engine.ts`)**:
  - Students can override the AI's `0–5` grade with live SM-2 interval preview before saving.
  - Question cognitive depth scales with mastery (`Low → Recall`, `Medium → Explain`, `High → Apply/Edge-case`) and feeds past misconceptions back into future prompts.
- **Zero-Friction Judge Demo**: One-click **"Load Sample Lecture"** (OS 301: 7 concepts across 4 pages) + browser `localStorage` persistence with no login wall.

---

## Architecture

```mermaid
flowchart LR
    U[Student / Judge] -->|Upload PDF or Paste Notes| ING["/api/ingest/pdf + /api/extract"]
    ING -->|Page-Cited Concepts & Rubrics| LS[(Browser localStorage)]
    LS -->|Due Card + Mastery Tier + Past Misconceptions| Q["/api/question"]
    Q -->|Adaptive Depth Prompt| U
    U -->|Confidence 1-5 + Free-Text Answer| G["/api/grade"]
    G -->|XML-Isolated Prompt + Zod Schema| LLM["Live LLM (Gemini/OpenAI/Groq) or Demo Heuristic"]
    LLM -->|Grade < 4 on Turn 1| SR["1-Turn Socratic Repair Hint"]
    SR -->|Try Once More| G
    LLM -->|Evidence Checks + Misconceptions| HITL["Human-in-the-Loop 0-5 Override"]
    HITL -->|Final Grade + Confidence Calibration| SM2["Deterministic SM-2 Engine (Blind Spot Weighting)"]
    SM2 -->|Updated Interval & EF| LS
    LS --> DASH["Mastery Dashboard (Queue, 4-Quadrant Matrix, Forecast)"]
```

---

## Local Setup

```bash
npm install
cp .env.example .env.local # Optional: add GEMINI_API_KEY, OPENAI_API_KEY, or GROQ_API_KEY
npm run dev
```

Open `http://localhost:3000`. Without an API key, StudyLoop runs in **Demo Mode** using the deterministic local heuristic so judges can test the entire loop immediately.

### Environment Variables (`.env.example`)

| Variable | Description | Default |
| --- | --- | --- |
| `LLM_PROVIDER` | `auto`, `gemini`, `openai`, `groq`, or `demo` | `auto` |
| `LLM_MODEL` | Optional model override for the active provider | Provider default (`gemini-2.5-flash`, `gpt-4o-mini`, `llama-3.3-70b-versatile`) |
| `GEMINI_API_KEY` | Google Gemini API key | — |
| `OPENAI_API_KEY` | OpenAI API key | — |
| `GROQ_API_KEY` | Groq API key | — |

---

## Verification Commands

```bash
npm run typecheck   # tsc --noEmit
npm test            # Vitest unit tests (SM-2, calibration, XML/Zod, PDF, heuristic)
npm run build       # Production Next.js build
npm run lint        # ESLint
```
