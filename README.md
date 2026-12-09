# Kortexa

Kortexa is an ultra-low-token, ₹0-infrastructure AI Agent and multi-mode workspace monorepo built for Indian engineering students and daily personal/family users. It pairs a **React + TypeScript + Vite** frontend on **Cloudflare Pages** with a **Hono** backend on **Cloudflare Workers**, **Turso (`libSQL`)** edge persistence, multi-provider **FreeLLMRouter** orchestration, an optional **Python FastAPI** symbolic math and OCR microservice (`math-ocr-service/`), and local/bridge helpers (`bridge/`, `local-bridge/`).

---

## Core Architecture & Token Efficiency

Kortexa is engineered around a **5-Layer Token & Prompt Reduction Pipeline** and a **6-Gate Token Funnel** that resolves routine, deterministic, local, and previously verified requests at **0 server tokens**—and compresses novel model calls down to **~45–180 tokens** while rendering rich, structured output in the UI.

### 5-Layer Token & Prompt Reduction Pipeline

1. **Layer 1 — Edge & Browser Offload (`0` server tokens):** Runs client-side tasks directly in the browser via Web Speech API (STT/TTS), `PptxGenJS` `.pptx` assembly, KaTeX rendering, `SQLite` WASM sandboxing, and WebGPU/WASM local models (`@huggingface/transformers` in `localAi.worker.ts`) with automatic mobile fallback.
2. **Layer 2 — Deterministic Code & Symbolic Math (`0` LLM tokens):** Executes exact arithmetic, algebra/calculus (`SymPy`), equation OCR (`RapidLaTeXOCR`), 75% Attendance Guard calculations, CGPA/SGPA projections, UPI/SMS expense regex parsing, group split-bill debt minimization, `.ics` calendar exports, and Gmail/WhatsApp action links deterministically with zero hallucination.
3. **Layer 3 — Canonical Memory & Compile-Once Workflows (`0` tokens on hit):** Normalizes queries, splits compound prompts (`AND` / `plus`) into atomic sub-queries, looks up `SHA-256` canonical hashes and `👍` verified campus entries in Turso (`@libsql/client/web`), and replays pre-compiled `workflow_recipes` without re-invoking an LLM.
4. **Layer 4 — Input Compression & Context Pruning (`60%–85%` input cut):** Extracts only top-ranked document chunks via BM25/retrieval and strips conversational filler while locking numbers, uppercase technical acronyms (`DBMS`, `SQL`, `BST`, `OS`, `AI`), negative constraints (`not`, `without`, `only`, `except`), and fenced ```` ```code``` ```` blocks.
5. **Layer 5 — FreeLLMRouter & Compact Pipe Output (`~45–180` tokens):** Classifies uncached sub-tasks by task type (`fast`, `coder`, `vision`, `audio`, `image`), routes each to its specialized free-tier model pool, enforces compact pipe-delimited responses (`AIM|`, `ALGO|`, `CODE|`, `VIVA|`, `SLIDE|`), and expands them into rich Markdown, KaTeX, and copyable code cards in `OutputRenderer.tsx`.

---

## Quota, Rate Limits & BYOK Rules

* **Per-User Daily Budget:** **10,000 tokens/day** per user (`token_limit DEFAULT 10000` in `daily_quotas`), tracking both `tokens_used` and `tokens_remaining` per UTC day alongside a **3-second per-user cooldown** on novel LLM calls.
* **Zero-Token Protection:** Browser-side tools, deterministic calculators/parsers, Turso cache hits, and repeat workflow runs do **not** deduct from the `10,000`-token daily quota.
* **BYOK (Bring Your Own Key) Bypass:** Users can configure their own provider API keys in the **BYOK** modal to bypass shared-pool cooldowns and server daily limits.
* **Free-Tier Rate-Limit Awareness:** Tracks per-minute (`RPM`/`TPM`) and daily (`RPD`/`TPD`/Neurons) limits plus provider response headers (`x-ratelimit-remaining-*` / `Retry-After`) to rotate cleanly across providers and models without `429` failures.

---

## FreeLLMRouter Task Aliases & Provider Mapping

| Alias / Role | Purpose | Providers & Model Targets |
| :--- | :--- | :--- |
| `kortexa-fast` | Concise Q&A, study notes, Exam Sniper ranking, 7:30 AM Daily Briefs | Groq (`openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3-8-27b`, `llama-3.1-8b-instant`), Google AI Studio (`gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`), OpenRouter (`openrouter/free` / `:free`), Workers AI |
| `kortexa-coder` | Multi-language code generation, error debugging, SQL normalization checks, workflow recipes | OpenRouter `:free` coding/reasoning models, Groq, custom OpenAI-compatible endpoints |
| `kortexa-vision` | Photo math fallback, diagrams, scanned notes, multimodal inputs | Google AI Studio multimodal models, OpenRouter vision `:free` models, `math-ocr-service/` |
| `kortexa-audio` | Audio and lecture transcription | Groq Whisper (`whisper-large-v3-turbo`, `whisper-large-v3`) & browser speech helpers |
| `kortexa-image` | Concept visuals & diagrams | Cloudflare Workers AI (`@cf/black-forest-labs/flux-1-schnell` via `env.AI`) |

---

## Features Across Student Mode, Family/Personal Mode & Studio

* **Student Mode:** Exam Sniper (PDF $\rightarrow$ top ranked questions cached for classmates), Lab & Viva Builder, 75% Attendance Guard, CGPA/SGPA Predictor, Symbolic & Photo Math Solver, Multi-Language Code Generator, Stuck Code & Error Debugger, DSA Step Visualizer, SQL Sandbox & 1NF–BCNF Checker, Resume ATS Scorer, SM-2 Flashcards, Browser Note Summarizer & Translator, Offline Audio Transcriber, PDF Merger/Splitter & Audio Reader, and 1-Tap Lab Record Exporter.
* **Family / Personal & Workspace Tools:** Pinned **7:30 AM Daily Brief** (`0 2 * * *` UTC cron), Cited Web Search, Smart UPI/SMS Expense Parser, Split-Bill Settler, `.ics` Calendar Scheduler, Contact-Aware Gmail & WhatsApp Action Automators, Compile-Once Workflows, Voice/Text-to-`.pptx` Builder (`PptBuilder.tsx`), `FLUX.1` Image Generator, Narrated Explainer Video Builder, and Studio/Forge agent workspace views.

---

## Repository Structure

```text
kortexa/
├── bridge/               # Bridge utilities & scripts
├── db/                   # Turso/libSQL schema (db/schema.sql) & SQL migrations
├── docs/                 # Architecture docs, mascot assets & smoke-test guides
├── edge-api/             # Hono backend for Cloudflare Workers (gates, router, routes, crons)
├── frontend/             # React + TypeScript + Vite app for Cloudflare Pages
├── local-bridge/         # Local MCP / verification / bridge server
├── math-ocr-service/     # Python FastAPI service for SymPy math, OCR & PDF extraction
├── scripts/              # Build and smoke-test scripts
├── package.json          # Root pnpm workspace scripts
└── pnpm-workspace.yaml   # Workspace definitions ("frontend", "edge-api")
