# Kortexa token economics: serving lakhs to crores of users

_Written 14 Dec 2026. Prices are third-party reports of provider price pages and change often. Re-check each provider's own pricing page before you commit money. ₹88 = US$1 is an assumption._

## 1. What you have today

`edge-api/.dev.vars` has 11 AI providers. Each has one free-tier key, except Cohere, which has two.

| Provider | Keys | What the free tier means at scale |
|---|---|---|
| Groq | 1 | Limits apply per **organisation**, not per key. The free tier is roughly 1,000 requests a day and about 200k tokens a day per model, and there are reports of further cuts. |
| Google AI Studio (Gemini) | 1 | Limits apply per **project**. Free-tier prompts may be used to train Google's models. |
| Cerebras | 1 | The open 1M-tokens-a-day tier reportedly ended in 2026. New accounts get a small starter credit. |
| OpenRouter, SambaNova, GitHub Models, Cohere (2), Hugging Face, Requesty, NVIDIA NIM | 1 each | These are trial or developer quotas, meant for prototyping. |

**Bottom line:** all 11 free keys together might cover a few hundred active users a day. They cannot serve lakhs.

Do **not** create many accounts or keys to multiply free quotas. Providers count limits per organisation or project, and splitting usage across accounts breaks their terms, which can get every key banned at once.

Keep the free keys for development and as last-resort overflow.

## 2. The good news: you don't need money up front

Pay-as-you-go APIs bill **after** use, so your users' subscriptions pay for their own tokens. A cheap model is all you need:

| Model (paid API) | Input / output per 1M tokens | Blended cost* |
|---|---|---|
| Gemini 2.5 Flash-Lite | $0.10 / $0.40 | ≈ ₹17 per 1M tokens |
| gpt-oss-120b on Groq | $0.15–0.33 / $0.60–0.71 (a recent price rise was reported) | ≈ ₹40 per 1M tokens (conservative) |

\*Assumes 70% input tokens and 30% output tokens, which is typical after Kortexa's prompt compression.

## 3. Cost per user per month

| | Daily cap | Typical use | Typical cost | Worst case (cap used every day) | Net revenue† |
|---|---|---|---|---|---|
| **Free** | 5k tokens/day on the Lite model (proposed, down from 10k) | 3k/day, about 15% of users active daily | ₹1.5 per active user | ₹2.6 | ₹0 |
| **Pro ₹199** | 100k/day | 25k/day | ₹30 | ₹120 | ₹165 |
| **Max ₹499** | 300k/day | 60k/day | ₹72 | ₹360 | ₹415 |

†After 18% GST (included in the price) and about 2% payment-gateway fees.

Even a Pro user who hits the cap every single day costs less than they pay, so **Pro and Max are safe**. The only real cost is free users, which is why the free tier leans on 0-token tools.

### At scale

Assumptions: 15% of registered users are active each day, and 3% become paying users.

| Registered users | Free AI cost / month (Lite) | Paying users | Revenue / month | Paid AI cost / month |
|---|---|---|---|---|
| 1 lakh | ≈ ₹23k | 3,000 | ≈ ₹5 lakh | ≈ ₹1 lakh |
| 10 lakh | ≈ ₹2.3 lakh | 30,000 | ≈ ₹50 lakh | ≈ ₹10 lakh |
| 1 crore | ≈ ₹23 lakh | 3 lakh | ≈ ₹5 crore | ≈ ₹1 crore |

## 4. Architecture for lakhs to crores of users

1. **Routing ladder:** every prompt tries the cheapest path first.
   1. On-device answer, 0 tokens.
   2. Math engine or skills, 0 tokens.
   3. Exact or semantic cache, 0 tokens.
   4. Lite model.
   5. Standard model.
   6. Premium model, for Deep Trace only and paid users only.

   Layers 1–4 already exist; the semantic cache is still to build.
2. **Paid provider accounts with hard spend caps:** Gemini (paid tier) as the primary, Groq (Dev tier) as the fast path, and OpenRouter as the fallback gateway. Set a monthly spend limit in each console.
3. **Global budget circuit breaker:** keep a daily ₹ budget in Workers KV.
   - At 80% of the budget, free users drop to 0-token tools and cache only.
   - Paid users are never throttled.
4. **Semantic cache:** students ask the same syllabus questions. Embed prompts with Workers AI and store them in Vectorize, then reuse any answer with similarity ≥ 0.95. Expect 20–40% fewer AI calls.
5. **Batch API at 50% off:** for work that isn't urgent, such as flashcards, notes, the weekly recap and lab records. Queue it and deliver within minutes.
6. **Output caps by tier:**
   - Free: max 600 output tokens.
   - Pro: 2k.
   - Max: 8k.
   - Long chats get a summarised history instead of resending everything.
7. **Metering at scale:** today's D1 counters are fine up to about a few lakh users. Beyond that:
   - Keep per-user counters in a Durable Object (sharded by user id), flushed to D1 in batches.
   - Write analytics to Workers Analytics Engine.
8. **Abuse control:** one free account per verified Google login or phone number, per-minute rate limits (already in place), and bot detection on sign-up.
9. **BYOK (bring your own key):** Pro users can paste their own free Gemini or Groq key for **unlimited** use that costs Kortexa nothing. The router already supports BYOK.

## 5. Paid features worth paying for (cheap for Kortexa to serve)

How Kortexa compares (India prices reported in Dec 2026):
- ChatGPT Go ≈ ₹399
- Gemini AI Plus ≈ ₹399
- Gemini AI Pro ≈ ₹1,950
- Claude Pro ≈ ₹1,999

**Kortexa Pro at ₹199 is half the price of the cheapest rival, and Max at ₹499 is about a quarter of the "Pro" tier elsewhere.**

| Feature | Cost to serve | Plan |
|---|---|---|
| Unlimited 0-token tools (maths, attendance, CGPA, conversions) | ₹0 | Free |
| 100k AI tokens a day, plus **unlimited with your own key (BYOK)** | low | Pro |
| Deep Trace answers (premium reasoning), 20 a day | medium | Pro |
| Projects, memory, connectors, plugins, skills | ≈ ₹0 | Pro |
| Exam pack: past-paper (PYQ) topic ranking, viva builder, lab records, cheat sheets (batch-generated, cached) | low | Pro |
| Chat with your PDFs and notes (embeddings ≈ ₹0.01 a page) | low | Pro |
| Export to PDF, DOCX or PPT; no ads; longer history; priority queue | ≈ ₹0 | Pro |
| 300k tokens a day; app bridge; research runs; 3 family/study-group seats | medium | Max |
| Optional **Kortexa Lite ₹99**: 30k tokens a day plus the exam pack | low | Student |

## 6. Rollout

1. **Now:** keep free keys for development only. Ship BYOK in Pro. Cut free AI to 5k tokens a day on the Lite model.
2. **Before launch:** open paid accounts with Gemini and Groq and set spend caps. Add the budget circuit breaker.
3. **At about 10k users:** add the semantic cache and Batch API jobs.
4. **At about 5 lakh users:** move metering to Durable Objects and Analytics Engine.
