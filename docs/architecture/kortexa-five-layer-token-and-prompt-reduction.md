# Kortexa five-layer token and prompt-reduction architecture

This document describes the intended request path and records what the repository currently implements. “Zero tokens” below means zero LLM-provider tokens; browser work, database reads, deterministic compute, and service calls can still consume local resources or incur non-LLM costs. Token reduction percentages and short-answer budgets are targets, not measured guarantees.

## Request path

```text
Browser / local tools
  → deterministic handlers
  → canonical cache and workflow recipes
  → input compression and context selection
  → task alias and provider routing
  → compact pipe response
  → React block renderer
```

Requests should stop at the earliest layer that can answer correctly. A cache hit or deterministic result does not need to reach the LLM router.

## Layer 1 — Edge and browser offload

**Goal:** perform supported work in the browser or at the static edge, with no server-side LLM tokens.

| Capability | Repository state |
| --- | --- |
| Browser speech input | Implemented with Web Speech recognition where available; audio recording can use the Whisper endpoint, with browser recognition as fallback (`frontend/src/components/PromptBar.tsx`). |
| Browser speech output | Implemented with `speechSynthesis` in Audio Reader and Explainer Video. |
| Local summarization/translation | The shipped Note Summarizer and Note Translator route through AI; they are not local/offline. Moving them to WebGPU is a follow-up, not a claimed Layer 1 saving. |
| PowerPoint generation | Implemented in-browser with PptxGenJS (`frontend/src/components/PptBuilder.tsx`). |
| Local SQL sandbox | Implemented with SQLite WASM through `sql.js` (`frontend/src/components/SqlSandbox.tsx`). |
| WebGPU / Transformers.js summarization or translation | Not shipped. `localAi.worker.ts` is unused and its optional import/heuristics are not production inference. Keep these as a follow-up requiring a declared model dependency, download/storage policy, capability checks, and quality/performance evaluation. |
| KaTeX rendering | Not present in the inspected frontend dependencies or source. |
| Cloudflare Pages deployment | No Pages-specific deployment config was found in the inspected repository. The Edge API has its own Wrangler Worker config. |

## Layer 2 — Deterministic code and math execution

**Goal:** answer bounded, verifiable tasks without an LLM call.

Implemented deterministic paths include arithmetic and date/math helpers, the 75% attendance guard, CGPA calculations, UPI/SMS and expense parsing, split-bill settlement, contact/action links, and calendar `.ics` generation. The edge routes return deterministic results before calling `FreeLLMRouter` where a matching handler applies (`edge-api/src/gates/deterministic.ts`, `edge-api/src/router/kortexaRouter.ts`, and `frontend/src/components/icsCalendar.ts`).

The Math OCR service uses SymPy when installed and has Tesseract/Pillow OCR support. **RapidLaTeXOCR is not present** in the inspected source or dependencies; equation OCR should be described as the existing Tesseract-based path, with SymPy handling parsed expressions.

## Layer 3 — Canonical memory and compile-once workflows

**Goal:** normalize intent, split compound questions, reuse cached answers, stitch partial hits, and execute reusable recipes without repeated LLM work.

The D1-backed `CacheGate` hashes a lowercase, whitespace-normalized query after stripping common filler, keyed by mode and scope. Word order is intentionally retained: sorting keywords would conflate semantically different prompts (especially negated constraints). Personal/numeric and supplied-document questions are user-scoped. New unverified generic answers also remain user-scoped; after two verifications, generic answers are copied to a shared key. Exact shared hits and approximate shared hits require verification, and approximate hits additionally require high, unambiguous lexical similarity. Cache upserts preserve verification counts. The schema has no campus/course identifier, so the shared scope is general rather than campus/course-specific.

`POST /process` uses `splitCompoundPrompt` for supported conjunctions, resolves deterministic clauses locally, checks each remaining clause in cache, and sends only misses to the LLM. Results are stitched. This is active route behavior, not just a helper. Workflow compilation and zero-token repeat execution are represented in `edge-api/src/gates/workflows.ts`, though compile-once execution remains incomplete as described below.

**Current integration limits:** ordinary `CacheGate.lookup` and `store` calls remain in the chat path, with cache hits returning before quota deduction and LLM routing. Compound processing uses `CacheGate.lookup` per remaining clause and stitches deterministic, cached, and generated pipe output in the response. The separate `canonicalizeQuery` and `stitchResults` helpers are not called by this route. The cache is wired through the Worker database interface/D1 in this deployment; a Turso/libSQL remote connection is not configured here. Workflow execution reports zero LLM tokens on repeats, but the compiled object is not used by `executeCompiled`, which reparses the recipe JSON. Thus, compound routing is integrated, while remote Turso and true pre-compiled recipe execution remain incomplete.

## Layer 4 — Input compression and context pruning

**Goal:** reduce input while preserving meaning-critical details; a 60%–85% reduction is an optimization target, not a guaranteed ratio.

`CompressorGate` skips prompts under 20 whitespace-delimited tokens. For longer prompts it removes selected greetings/hedges/filler and duplicate lines, protects fenced and inline code during cleanup, and preserves numbers, configured acronyms, and negations. Labeled `Context:`, `Notes:`, `Syllabus:`, `Document:`, `Extracted PDF text:`, `Source text:`, `Source notes:`, and `Web snippets:` sections are reduced to at most three lexical-overlap-ranked chunks totaling about 300 tokens (1,200 characters); this is term-overlap ranking, not BM25. History is attached only for anaphoric prompts and limited to the last user/assistant pair; no older rolling summary is injected. The frontend no longer truncates a prompt before it reaches the route. The API still rejects prompts above its 20,000-character request limit.

The Math OCR service exposes a separate BM25 endpoint for documents. The inspected chat path does not invoke that endpoint as part of prompt compression. Compression quality and token savings have not been benchmarked in this repository.

## Layer 5 — Task-routed generation and UI expansion

**Goal:** reserve provider tokens for novel work, route by task, and return concise structured content the UI can expand.

`FreeLLMRouter` maps `kortexa-fast`, `kortexa-coder`, `kortexa-vision`, `kortexa-audio`, and `kortexa-image` to task pools and configured provider models (`edge-api/src/gates/freeLLMRouter.ts`). Text output caps are 140 tokens for fast/explain, 280 for coder, and 120 for vision; the provider request receives that cap and a response reporting completion usage above it is rejected before returning to the user, with provider failover attempted. The compact pipe directive asks for relevant tags only. The “about 45–130 tokens” range is an answer-size target, not a guaranteed response length.

Quota accounting no longer reserves a guessed prompt/output amount or estimates usage from characters. `daily_quotas.tokens_used` changes only when a provider returns a valid `usage.total_tokens`; when usage is absent, the response marks it unreported and the quota counter is left alone. Novel calls use a separate per-user 3-second cooldown, so the cooldown does not masquerade as token usage. BYOK responses are excluded from the platform quota. Deterministic/cache responses exit before quota lookup or mutation.

For a local development trace, set `localStorage.setItem("kortexa-dev-trace", "1")` in the browser console and send a request. `POST /process` includes an opt-in trace only for localhost or a development Worker, reporting layer, token cost (`null` when provider usage is absent), and request ID. Disable with `localStorage.removeItem("kortexa-dev-trace")`. This trace is diagnostic instrumentation, not a measured 75% success claim. No production traffic baseline has been collected, so the 75% target remains unverified.

The supported pipe markers are `AIM|`, `ALGO|`, `CODE|`, `VIVA|`, `SLIDE|`, `DEF|`, `RULE|`, and `EX|`. Backend and App parsers recognize all eight; `OutputRenderer.tsx` expands definition, rule/constraint, and worked-example tags into styled study cards. The system prompt asks for those compact tags on concept explanations. Short answers aim for about 45–130 tokens; this is guidance, not an enforced limit.

## Worked example: DBMS 3NF and attendance (28/35)

Prompt: “Explain DBMS 3NF and check my attendance: I attended 28 of 35 classes. Can I miss one more?”

1. **Layer 1:** the browser captures and submits the prompt; this itself uses no server-side LLM tokens.
2. **Layer 2:** attendance is deterministic: `28 / 35 = 80%`. At a 75% target, `floor(28 / 0.75 - 35) = 2` additional absences are safe, so one more absence keeps the student above the target. This subtask uses 0 LLM tokens.
3. **Layer 3:** the compound router solves attendance locally, checks the 3NF sub-query in D1, and returns a cache hit without an LLM call. On a miss, it routes only the 3NF clause.
4. **Layer 4:** for a prompt with a labeled DBMS source section, the compressor retains at most three high-overlap chunks (up to 1,200 characters), preserving `DBMS`, `3NF`, `28`, `35`, and “one more.” Actual savings depend on the supplied source and have not been benchmarked.
5. **Layer 5:** a novel 3NF explanation routes through `kortexa-fast`, capped at 140 output tokens, and can return `DEF|`, `RULE|`, and `EX|` cards. The attendance part remains 0 LLM tokens. The quota meter changes only if provider usage metadata reports `total_tokens`.

This comparison is illustrative, not a benchmark. If the 3NF sub-answer is cached, the combined request uses 0 LLM tokens. If that explanation is novel, Layer 4 and compact output reduce—but do not eliminate—LLM usage.

## Source map

- Browser and presentation: `frontend/src/components/PromptBar.tsx`, `AudioReader.tsx`, `PptBuilder.tsx`, `SqlSandbox.tsx`, `workers/localAi.worker.ts`, `App.tsx`, `OutputRenderer.tsx`.
- Deterministic and routing: `edge-api/src/gates/deterministic.ts`, `compressor.ts`, `tursoCache.ts`, `workflows.ts`, `freeLLMRouter.ts`, `edge-api/src/router/kortexaRouter.ts`.
- Math OCR: `math-ocr-service/main.py` and `math-ocr-service/requirements.txt`.
