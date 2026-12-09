-- Original Forge schema. Follow with 0005_forge_catalog.sql for the current catalog and usage log.
ALTER TABLE daily_quotas ADD COLUMN rollover_tokens INTEGER NOT NULL DEFAULT 0 CHECK (rollover_tokens BETWEEN 0 AND 25000);
ALTER TABLE daily_quotas ADD COLUMN tokens_saved_total INTEGER NOT NULL DEFAULT 0 CHECK (tokens_saved_total >= 0);

CREATE TABLE IF NOT EXISTS forge_component_vault (
  intent_hash TEXT PRIMARY KEY,
  file_path TEXT NOT NULL,
  content TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1))
);

CREATE TABLE IF NOT EXISTS byok_usage_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  tokens_used INTEGER NOT NULL CHECK (tokens_used >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO forge_component_vault (intent_hash, file_path, content, verified) VALUES
  ('325a2c3def394b7014835d2f5d2729b8511ceb715902a3878ea914349d1846ce', 'src/auth/verifyToken.ts', 'import { jwtVerify, type JWTVerifyOptions, type KeyLike } from "jose";

export async function verifyToken(token: string, key: KeyLike | Uint8Array, options: JWTVerifyOptions) {
  if (!options.issuer || !options.audience || !options.algorithms?.length) throw new Error("Configure issuer, audience, and signing algorithms.");
  return (await jwtVerify(token, key, options)).payload;
}
', 1),
  ('7a158743d14070c71f83368faeb531236b34e844f3ab0165fd7da6136f042e42', 'src/auth/google.ts', 'import type { SupabaseClient } from "@supabase/supabase-js";

export async function signInWithGoogle(client: SupabaseClient, redirectTo: string) {
  const { error } = await client.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
  if (error) throw error;
}
', 1),
  ('2e01a0a7955a95ab2b168e24fcd787353879e8ba3edff8c47b188f7edd2bdb75', 'src/components/Navbar.tsx', 'export function Navbar({ links }: { links: { title: string; href: string }[] }) {
  return <nav aria-label="Main navigation">{links.map(link => <a key={link.href} href={link.href}>{link.title}</a>)}</nav>;
}
', 1),
  ('d82a731e7d289f180d60f661342db729130dbdaaee715a3aefa78d8fceb1057a', 'src/components/RecordTable.tsx', 'type Row = { id: string; name: string };
export function RecordTable({ rows, create, edit, remove }: { rows: Row[]; create: () => void; edit: (id: string) => void; remove: (id: string) => void }) {
  return <><button onClick={create}>Add record</button><table><thead><tr><th scope="col">Name</th><th scope="col">Actions</th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.id}><td>{row.name}</td><td><button onClick={() => edit(row.id)}>Edit</button><button onClick={() => remove(row.id)}>Remove</button></td></tr>)}</tbody></table></>;
}
', 1),
  ('2eca2e8965361e3325299564b134bc1f5ab4fe550ee292b30e20c7d9181ffbee', 'src/components/ThemeToggle.tsx', 'export function ThemeToggle({ dark, onChange }: { dark: boolean; onChange: (dark: boolean) => void }) {
  return <button type="button" aria-pressed={dark} onClick={() => onChange(!dark)}>{dark ? "Use light theme" : "Use dark theme"}</button>;
}
', 1),
  ('791406bf9d450fa0fa5a892a1398520b01bccf98a886327fa7ec0471a4461015', 'src/lib/apiClient.ts', 'export async function readJSON<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`Request failed with HTTP ${response.status}`);
  return await response.json() as T;
}
', 1);
