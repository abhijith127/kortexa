# Kortexa Cortex: task-aware models, quality and token reach

Code: `edge-api/src/cortex/taskRouter.ts` (server), `frontend/src/lib/taskLayout.ts` (adaptive layout).

## 1. How a request flows (fastest and cheapest first)

1. **0-token layer.** The maths engine, attendance/CGPA/unit skills, repo cache and semantic cache answer with no model call.
2. **Classify (<1 ms).** `classifyTask()` tags the prompt: quick, explain, study, code, research, writing, planning, image, video, deck or doc.
3. **Plan.** `cortexPlan(task, plan, depth)` picks the model lane, the output cap, and whether a review pass runs.
4. **Answer style.** About 60 tokens of task-specific format rules: direct answer first, short numbered steps, an example, a takeaway.
5. **Review (paid plans, hard tasks).** A second pass fixes errors in the draft and tightens it. If the review fails, the draft is kept.
6. **Cache.** Good answers are stored, so the next student asking the same thing pays 0 tokens.

## 2. Which model does which task

| Task | Lane | Free | Pro | Max |
|---|---|---|---|---|
| Quick reply | kortexa-fast (Groq / Gemini Flash-Lite / OpenRouter free) | 220t | 220t | 220t |
| Explain | kortexa-fast | 650t, single pass | 650t (1.2k Deep) + review | 650t (1.2k Deep) + review |
| Study (viva, PYQs, notes) | kortexa-fast | 700t, single pass | 900t (1.6k Deep) + review | 1.8k (3.2k Deep) + review |
| Code | kortexa-coder (gpt-oss-120b, Qwen-Coder) | 700t | 1.4k (2.2k Deep) + review | 2.8k (5k Deep) + review |
| Research | kortexa-fast + web search | 700t | 1.1k (2k Deep) + review | 2.2k (4k Deep) + review, unlimited runs |
| Writing / planning | kortexa-fast | 700t | 700t | 700t (Deep 1.3k) |
| Doc / report | kortexa-fast | 700t | 1.6k (2.2k Deep) + review | 3.2k (5.8k Deep) + review |
| Deck (PPT) | AI outline → PPTX built in the browser | basic deck | themes + AI images | longer decks |
| Image | Workers AI FLUX-schnell → HF FLUX fallback | 3/day | 30/day | 100/day |
| Video | Explainer rendered in the browser (slides + motion) | — | 5/day + voiceover | 25/day + voiceover |
| Vision / PDF | kortexa-vision (Gemini Flash) | ✓ | ✓ | ✓ |

The output caps are hard ceilings. Most answers stop well short of them because the style rules keep replies tight.

## 3. Why the tokens reach everyone

- **About 40–60% of student prompts never reach a model**, thanks to the 0-token skills and the caches.
- **Output caps by plan.** Free answers stay short and clear. That's where most of the cost goes, because output tokens cost 4–8× more than input.
- **Small prompt overhead.** The style instruction is about 60 tokens, and history is compacted to a rolling summary.
- **Review only where it pays.** The extra call runs only for paid plans on hard tasks, never on quick replies.
- **Media runs in the browser.** PPTX, explainer videos and DOCX exports are rendered on the user's device: the AI writes the outline and the device builds the file.
- **Provider pool with failover.** Free tiers from several providers, rotated with cooldowns. BYOK users spend their own key.

## 4. Adaptive workspace (templates A–E mixed)

| Situation | Layout |
|---|---|
| No conversation yet | **C: Bento home** (starter tiles as a bento grid) |
| explain / study / writing / quick | **E: Focus** (one calm reading column) |
| code / research / planning | **B: Cockpit** (skills rail + context and token panel) |
| deck / doc / image / video with an artifact | **D: Studio Split** (chat + live artifact) |
| Everywhere | **A: Aurora Glass** material, background and cursor |

You can still pin any layout from the top bar's layout switcher; "Adaptive" is the default.

## 5. Honest limits

Free open models with plan → draft → review get close to top models on everyday study, explanations and small code tasks. Long multi-file projects and long agent runs still need a premium model. Those go to Max users' priority lanes or to BYOK.
