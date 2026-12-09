-- Upgrade the original Forge tables without losing vault entries or usage.
ALTER TABLE forge_component_vault RENAME TO forge_component_vault_legacy;
ALTER TABLE byok_usage_logs RENAME TO byok_usage_logs_legacy;

CREATE TABLE IF NOT EXISTS forge_component_vault (
  intent_hash TEXT PRIMARY KEY,
  category TEXT,
  title TEXT,
  code_json TEXT NOT NULL,
  verified_count INTEGER NOT NULL DEFAULT 1 CHECK (verified_count >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS byok_usage_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  tokens_estimated INTEGER NOT NULL CHECK (tokens_estimated >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_byok_usage_user_created ON byok_usage_logs(user_id, created_at);

INSERT INTO forge_component_vault (intent_hash, category, title, code_json, verified_count)
SELECT intent_hash, 'Imported', file_path, json_object('files', json_object(file_path, content)), verified
FROM forge_component_vault_legacy;

INSERT INTO byok_usage_logs (id, user_id, provider, tokens_estimated, created_at)
SELECT CAST(id AS TEXT), CAST(user_id AS TEXT), provider, tokens_used, created_at
FROM byok_usage_logs_legacy;

DROP TABLE forge_component_vault_legacy;
DROP TABLE byok_usage_logs_legacy;

INSERT INTO forge_component_vault (intent_hash, category, title, code_json, verified_count) VALUES
  ('325a2c3def394b7014835d2f5d2729b8511ceb715902a3878ea914349d1846ce', 'Auth', 'JWT auth', '{"files": {"src/auth/verifyToken.ts": "import { jwtVerify, type JWTVerifyOptions, type KeyLike } from \"jose\";\n\nexport async function verifyToken(token: string, key: KeyLike | Uint8Array, options: JWTVerifyOptions) {\n  if (!options.issuer || !options.audience || !options.algorithms?.length) throw new Error(\"Configure issuer, audience, and signing algorithms.\");\n  return (await jwtVerify(token, key, options)).payload;\n}\n"}}', 1),
  ('7a158743d14070c71f83368faeb531236b34e844f3ab0165fd7da6136f042e42', 'Auth', 'Supabase login', '{"files": {"src/auth/google.ts": "import type { SupabaseClient } from \"@supabase/supabase-js\";\n\nexport async function signInWithGoogle(client: SupabaseClient, redirectTo: string) {\n  const { error } = await client.auth.signInWithOAuth({ provider: \"google\", options: { redirectTo } });\n  if (error) throw error;\n}\n"}}', 1),
  ('2e01a0a7955a95ab2b168e24fcd787353879e8ba3edff8c47b188f7edd2bdb75', 'UI', 'Navbar', '{"files": {"src/components/Navbar.tsx": "export function Navbar({ links }: { links: { title: string; href: string }[] }) {\n  return <nav aria-label=\"Main navigation\">{links.map(link => <a key={link.href} href={link.href}>{link.title}</a>)}</nav>;\n}\n"}}', 1),
  ('d82a731e7d289f180d60f661342db729130dbdaaee715a3aefa78d8fceb1057a', 'UI', 'CRUD table', '{"files": {"src/components/RecordTable.tsx": "type Row = { id: string; name: string };\nexport function RecordTable({ rows, create, edit, remove }: { rows: Row[]; create: () => void; edit: (id: string) => void; remove: (id: string) => void }) {\n  return <><button onClick={create}>Add record</button><table><thead><tr><th scope=\"col\">Name</th><th scope=\"col\">Actions</th></tr></thead>\n    <tbody>{rows.map(row => <tr key={row.id}><td>{row.name}</td><td><button onClick={() => edit(row.id)}>Edit</button><button onClick={() => remove(row.id)}>Remove</button></td></tr>)}</tbody></table></>;\n}\n"}}', 1),
  ('2eca2e8965361e3325299564b134bc1f5ab4fe550ee292b30e20c7d9181ffbee', 'UI', 'Theme toggle', '{"files": {"src/components/ThemeToggle.tsx": "export function ThemeToggle({ dark, onChange }: { dark: boolean; onChange: (dark: boolean) => void }) {\n  return <button type=\"button\" aria-pressed={dark} onClick={() => onChange(!dark)}>{dark ? \"Use light theme\" : \"Use dark theme\"}</button>;\n}\n"}}', 1),
  ('791406bf9d450fa0fa5a892a1398520b01bccf98a886327fa7ec0471a4461015', 'Data', 'API client', '{"files": {"src/lib/apiClient.ts": "export async function readJSON<T>(url: string, init?: RequestInit): Promise<T> {\n  const response = await fetch(url, init);\n  if (!response.ok) throw new Error(`Request failed with HTTP ${response.status}`);\n  return await response.json() as T;\n}\n"}}', 1)
ON CONFLICT(intent_hash) DO UPDATE SET category = excluded.category, title = excluded.title;
