/**
 * Billing routes and feature gating.
 *
 * Checkout uses hosted payment links (Razorpay or Stripe) configured per plan
 * in env: CHECKOUT_URL_PRO_MONTHLY, CHECKOUT_URL_PRO_YEARLY, CHECKOUT_URL_MAX_MONTHLY,
 * CHECKOUT_URL_MAX_YEARLY. Kortexa never handles card details.
 *
 * Upgrades happen only through POST /billing/webhook, verified with
 * BILLING_WEBHOOK_SECRET (HMAC-SHA256 of the raw body, hex, in
 * `x-razorpay-signature` or `x-kortexa-signature`). The payload must carry
 * notes.kortexa_user_id and notes.plan.
 */
import { Hono } from "hono";
import type { Context, Next } from "hono";
import type { Database } from "../gates";
import { entitlements, isPlanId, PLANS, type Feature, type PlanId } from "./plans";

export const billingRouter = new Hono();

const db = (c: Context) => c.env.DB as Database;
const today = () => new Date().toISOString().slice(0, 10);

export async function planFor(c: Context): Promise<PlanId> {
  const userId = c.get("userId") as number | undefined;
  if (!userId) return "free";
  try {
    const row = (await db(c).query("SELECT plan, plan_renews_at FROM users WHERE id = ?", [userId])).rows[0];
    const plan = row?.plan;
    if (!isPlanId(plan) || plan === "free") return "free";
    if (row.plan_renews_at && Date.parse(String(row.plan_renews_at)) < Date.now()) {
      // Lapsed: drop back to Free limits.
      await db(c).query("UPDATE users SET plan = 'free', token_limit = ? WHERE id = ?", [PLANS.free.dailyTokens, userId]).catch(() => undefined);
      return "free";
    }
    return plan;
  } catch {
    return "free"; // column not migrated yet: everyone is on Free
  }
}

async function usage(c: Context, feature: Feature): Promise<number> {
  try {
    const row = (await db(c).query("SELECT uses FROM feature_usage WHERE user_id = ? AND day_utc = ? AND feature = ?", [c.get("userId"), today(), feature])).rows[0];
    return Number(row?.uses ?? 0);
  } catch { return 0; }
}

export async function recordFeatureUse(c: Context, feature: Feature) {
  try {
    await db(c).query(
      `INSERT INTO feature_usage (user_id, day_utc, feature, uses) VALUES (?, ?, ?, 1)
       ON CONFLICT(user_id, day_utc, feature) DO UPDATE SET uses = uses + 1`,
      [c.get("userId"), today(), feature]);
  } catch { /* Usage metering is best-effort before migration. */ }
}

/** Returns a 402 response when the user's plan does not allow one more use today. */
export async function checkFeature(c: Context, feature: Feature): Promise<Response | null> {
  const plan = await planFor(c);
  const limit = PLANS[plan].limits[feature];
  if (limit === Number.POSITIVE_INFINITY) return null;
  const used = limit > 0 ? await usage(c, feature) : 0;
  if (limit > 0 && used < limit) return null;
  const upgradeTo: PlanId = PLANS.pro.limits[feature] > limit ? "pro" : "max";
  return c.json({
    error: limit === 0
      ? `${featureLabel[feature]} ${/s$/.test(featureLabel[feature]) ? "are" : "is"} part of Kortexa ${PLANS[upgradeTo].name}.`
      : `You've used today's ${limit} ${featureLabel[feature].toLowerCase()} on ${PLANS[plan].name}. It resets at midnight UTC.`,
    diagnostics: { code: "PLAN_REQUIRED", feature, plan, limit, used, upgradeTo, retryable: false },
  }, 402);
}

/** Middleware form of checkFeature that also meters successful uses. */
export const requireFeature = (feature: Feature) => async (c: Context, next: Next) => {
  const blocked = await checkFeature(c, feature);
  if (blocked) return blocked;
  await next();
  if (c.res.status < 400) await recordFeatureUse(c, feature);
};

export const featureLabel: Record<Feature, string> = {
  deep_trace: "Deep Trace",
  studio_forge: "Studio agent runs",
  image_gen: "Image creations",
  video_gen: "Video creations",
  research: "Research runs",
  connectors: "Connectors",
  plugins: "Plugins & custom skills",
  projects: "Projects",
  agent_bridge: "App bridge actions",
  priority_models: "Priority model answers",
};

billingRouter.get("/plan", async c => {
  const plan = await planFor(c);
  const usageRows = await db(c).query("SELECT feature, uses FROM feature_usage WHERE user_id = ? AND day_utc = ?", [c.get("userId"), today()]).catch(() => ({ rows: [] as any[] }));
  let renews: string | null = null;
  try { renews = (await db(c).query("SELECT plan_renews_at FROM users WHERE id = ?", [c.get("userId")])).rows[0]?.plan_renews_at ?? null; } catch { /* pre-migration */ }
  return c.json({ ...entitlements(plan), renewsAt: plan === "free" ? null : renews,
    usage: Object.fromEntries(usageRows.rows.map((row: any) => [row.feature, Number(row.uses)])) });
});

billingRouter.post("/checkout", async c => {
  const body = await c.req.json().catch(() => ({})) as { plan?: unknown; cycle?: unknown };
  if (body.plan !== "pro" && body.plan !== "max") return c.json({ error: "Choose the Pro or Max plan." }, 400);
  const cycle = body.cycle === "yearly" ? "YEARLY" : "MONTHLY";
  const base = (c.env as Record<string, unknown>)[`CHECKOUT_URL_${body.plan.toUpperCase()}_${cycle}`];
  if (typeof base !== "string" || !/^https:\/\//.test(base)) {
    return c.json({ error: "Payments aren't switched on yet. Kortexa Pro and Max open soon. Join the waitlist and we'll email you.",
      diagnostics: { code: "CHECKOUT_NOT_CONFIGURED", retryable: false } }, 503);
  }
  const url = new URL(base);
  url.searchParams.set("notes[kortexa_user_id]", String(c.get("userId")));
  url.searchParams.set("notes[plan]", body.plan);
  url.searchParams.set("client_reference_id", String(c.get("userId")));
  return c.json({ url: url.toString() });
});

billingRouter.post("/waitlist", async c => {
  const body = await c.req.json().catch(() => ({})) as { plan?: unknown };
  const plan = isPlanId(body.plan) ? body.plan : "pro";
  await db(c).query("INSERT OR IGNORE INTO billing_events (id, user_id, plan, provider) VALUES (?, ?, ?, 'waitlist')",
    [`waitlist-${c.get("userId")}-${plan}`, c.get("userId"), plan]).catch(() => undefined);
  return c.json({ ok: true });
});

async function hmacHex(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return [...new Uint8Array(signature)].map(b => b.toString(16).padStart(2, "0")).join("");
}
const safeEqual = (a: string, b: string) => a.length === b.length && [...a].reduce((d, ch, i) => d | (ch.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;

/** Payment provider webhook. Mounted outside session auth in index.ts. */
export async function billingWebhook(c: Context) {
  const secret = (c.env as Record<string, unknown>).BILLING_WEBHOOK_SECRET;
  if (typeof secret !== "string" || secret.length < 16) return c.json({ error: "Webhook not configured" }, 503);
  const raw = await c.req.text();
  const signature = c.req.header("x-razorpay-signature") || c.req.header("x-kortexa-signature") || "";
  if (!safeEqual(await hmacHex(secret, raw), signature.toLowerCase())) return c.json({ error: "Invalid signature" }, 401);
  let event: any;
  try { event = JSON.parse(raw); } catch { return c.json({ error: "Invalid JSON" }, 400); }
  const entity = event?.payload?.payment_link?.entity ?? event?.payload?.payment?.entity ?? event?.data?.object ?? event;
  const notes = entity?.notes ?? entity?.metadata ?? {};
  const userId = Number(notes.kortexa_user_id ?? entity?.client_reference_id);
  const plan = notes.plan;
  if (!Number.isSafeInteger(userId) || !isPlanId(plan) || plan === "free") return c.json({ error: "Missing user or plan" }, 422);
  const eventId = String(event?.id ?? entity?.id ?? crypto.randomUUID());
  const yearly = Number(entity?.amount ?? 0) >= PLANS[plan].priceYearlyInr * 100 * 0.9;
  const renews = new Date(Date.now() + (yearly ? 366 : 31) * 86_400_000).toISOString();
  const database = c.env.DB as Database;
  const inserted = await database.query(
    "INSERT OR IGNORE INTO billing_events (id, user_id, plan, provider, amount_minor, currency) VALUES (?, ?, ?, ?, ?, ?)",
    [eventId, userId, plan, c.req.header("x-razorpay-signature") ? "razorpay" : "custom", Number(entity?.amount ?? 0) || null, entity?.currency ?? "INR"]);
  if ((inserted as any)?.meta?.changes === 0) return c.json({ ok: true, duplicate: true });
  await database.query("UPDATE users SET plan = ?, plan_renews_at = ?, token_limit = ? WHERE id = ?", [plan, renews, PLANS[plan].dailyTokens, userId]);
  return c.json({ ok: true });
}
