import type { Context } from "hono";
import type { Database } from "../gates";

export interface SupabaseIdentity {
  id: string;
  email: string;
  name: string;
}

export async function resolveSupabaseIdentity(
  token: string,
  supabaseUrl: string,
  supabaseAnonKey: string,
): Promise<SupabaseIdentity | null> {
  const url = `${supabaseUrl.replace(/\/+$/, "")}/auth/v1/user`;
  let response: Response | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, attempt * 250));
    response = await fetch(url, {
      headers: { apikey: supabaseAnonKey, authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(3500),
    }).catch(() => undefined);
    if (response?.ok) break;
    if (response?.status === 401 || response?.status === 403) return null;
    if (response && response.status < 500 && ![408, 429].includes(response.status)) break;
    await response?.body?.cancel().catch(() => undefined);
  }
  if (!response?.ok) throw new Error(response ? `Supabase Auth HTTP ${response.status}` : "Supabase Auth connection failed");

  const user = await response.json() as {
    id?: string;
    email?: string;
    email_confirmed_at?: string | null;
    confirmed_at?: string | null;
    user_metadata?: Record<string, unknown>;
  };
  if (!user.id || !user.email || (!user.email_confirmed_at && !user.confirmed_at)) return null;

  const metadataName = user.user_metadata?.full_name ?? user.user_metadata?.name;
  const name = typeof metadataName === "string" && metadataName.trim()
    ? metadataName.trim()
    : user.email.split("@")[0];

  return { id: user.id, email: user.email.trim().toLowerCase(), name };
}

export async function getOrCreateDatabaseUser(
  db: Database,
  identity: SupabaseIdentity,
): Promise<number | null> {
  const existing = await db.query(
    "SELECT id FROM users WHERE auth_provider_id = ? LIMIT 1",
    [identity.id],
  );
  if (existing.rows.length > 0) return Number(existing.rows[0].id);

  const matchingEmail = await db.query(
    "SELECT id, auth_provider_id FROM users WHERE lower(email) = ? LIMIT 1",
    [identity.email],
  );
  if (matchingEmail.rows.length > 0) {
    const user = matchingEmail.rows[0];
    if (user.auth_provider_id && user.auth_provider_id !== identity.id) return null;

    await db.query(
      "UPDATE users SET auth_provider_id = ? WHERE id = ? AND auth_provider_id IS NULL",
      [identity.id, user.id],
    );
    const linked = await db.query(
      "SELECT id FROM users WHERE auth_provider_id = ? LIMIT 1",
      [identity.id],
    );
    return linked.rows.length > 0 ? Number(linked.rows[0].id) : null;
  }

  await db.query(
    `INSERT INTO users (auth_provider_id, email, name)
     VALUES (?, ?, ?)
     ON CONFLICT(auth_provider_id) DO NOTHING`,
    [identity.id, identity.email, identity.name],
  );
  const created = await db.query(
    "SELECT id FROM users WHERE auth_provider_id = ? LIMIT 1",
    [identity.id],
  );
  return created.rows.length > 0 ? Number(created.rows[0].id) : null;
}

export function getAuthenticatedUserId(context: Context): number {
  return context.get("userId");
}
