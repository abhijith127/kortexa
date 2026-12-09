-- Cloudflare D1 schema for kortexa monorepo
-- Complete schema supporting 31 features across Student & Family modes
-- Version: 2.0 - Complete implementation

-- ========================================
-- USERS TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  auth_provider_id TEXT, -- Supabase Auth user ID
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  usn TEXT UNIQUE, -- University Serial Number for students
  mode_pref TEXT NOT NULL DEFAULT 'student', -- 'student' or 'family'
  byok_json TEXT, -- BYOK API keys JSON
  rpm_limit INTEGER NOT NULL DEFAULT 60, -- Requests per minute limit
  tpm_limit INTEGER NOT NULL DEFAULT 30000, -- Tokens per minute limit
  token_limit INTEGER NOT NULL DEFAULT 10000, -- Daily token quota
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_auth_provider_id ON users(auth_provider_id);
CREATE INDEX IF NOT EXISTS idx_users_usn ON users(usn);
CREATE INDEX IF NOT EXISTS idx_users_mode_pref ON users(mode_pref);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at);

-- ========================================
-- DAILY QUOTAS TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS daily_quotas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  day_utc TEXT NOT NULL,
  tokens_used INTEGER NOT NULL DEFAULT 0,
  tokens_remaining INTEGER NOT NULL DEFAULT 10000,
  rollover_tokens INTEGER NOT NULL DEFAULT 0 CHECK (rollover_tokens BETWEEN 0 AND 25000),
  tokens_saved_total INTEGER NOT NULL DEFAULT 0 CHECK (tokens_saved_total >= 0),
  rpm_used INTEGER NOT NULL DEFAULT 0,
  tpm_used INTEGER NOT NULL DEFAULT 0,
  last_llm_at TEXT,
  cooldown_until TEXT,
  UNIQUE(user_id, day_utc),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_daily_quotas_user_day ON daily_quotas(user_id, day_utc);
CREATE INDEX IF NOT EXISTS idx_daily_quotas_last_llm ON daily_quotas(last_llm_at);
CREATE INDEX IF NOT EXISTS idx_daily_quotas_cooldown ON daily_quotas(cooldown_until);

-- ========================================
-- CAMPUS CACHE TABLE (Gate 3)
-- ========================================
CREATE TABLE IF NOT EXISTS campus_cache (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cache_key TEXT NOT NULL UNIQUE, -- SHA-256 hash of normalized query
  mode TEXT NOT NULL, -- 'student' or 'family'
  topic TEXT NOT NULL, -- 'exam', 'lab', 'pyq', etc.
  question_norm TEXT NOT NULL, -- Normalized question text
  pipe_payload TEXT, -- Pipe-delimited response (AIM|, ALGO|, CODE|, etc.)
  verified_count INTEGER NOT NULL DEFAULT 0,
  student_usn TEXT, -- USN of student who verified
  cache_type TEXT NOT NULL DEFAULT 'static', -- 'static', 'pyq', 'lab', 'brief'
  expires_at TEXT, -- Optional expiration
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_campus_cache_mode ON campus_cache(mode);
CREATE INDEX IF NOT EXISTS idx_campus_cache_topic ON campus_cache(topic);
CREATE INDEX IF NOT EXISTS idx_campus_cache_created ON campus_cache(created_at);
CREATE INDEX IF NOT EXISTS idx_campus_cache_type ON campus_cache(cache_type);

-- ========================================
-- WORKFLOW RECIPES TABLE (Gate 4)
-- ========================================
CREATE TABLE IF NOT EXISTS workflow_recipes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  trigger_type TEXT NOT NULL, -- 'manual', 'scheduled', 'webhook'
  recipe_json TEXT NOT NULL,
  run_count INTEGER NOT NULL DEFAULT 0,
  last_run_at TEXT,
  next_run_at TEXT, -- For scheduled workflows
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_workflow_recipes_user ON workflow_recipes(user_id);
CREATE INDEX IF NOT EXISTS idx_workflow_recipes_trigger ON workflow_recipes(trigger_type);
CREATE INDEX IF NOT EXISTS idx_workflow_recipes_next_run ON workflow_recipes(next_run_at);

-- ========================================
-- CONTACTS TABLE (Family/Personal Mode)
-- ========================================
CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  label TEXT NOT NULL, -- 'mom', 'dad', 'friend', 'group'
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  whatsapp_id TEXT,
  gmail_address TEXT,
  upi_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_contacts_user ON contacts(user_id);
CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(email);
CREATE INDEX IF NOT EXISTS idx_contacts_phone ON contacts(phone);

-- ========================================
-- ATTENDANCE LOGS TABLE (Student Mode - Gate 2)
-- ========================================
CREATE TABLE IF NOT EXISTS attendance_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  subject TEXT NOT NULL,
  attended INTEGER NOT NULL DEFAULT 0,
  total_classes INTEGER NOT NULL DEFAULT 0,
  target_pct INTEGER NOT NULL DEFAULT 75,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_attendance_logs_user ON attendance_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_attendance_logs_updated ON attendance_logs(updated_at);

-- ========================================
-- EXPENSES TABLE (Family/Personal Mode - Gate 2)
-- ========================================
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  category TEXT NOT NULL DEFAULT 'misc',
  merchant TEXT NOT NULL,
  note TEXT,
  shared_with TEXT, -- Comma-separated contact IDs
  tx_date TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_expenses_user ON expenses(user_id);
CREATE INDEX IF NOT EXISTS idx_expenses_tx_date ON expenses(tx_date);
CREATE INDEX IF NOT EXISTS idx_expenses_category ON expenses(category);

-- =================================-------
-- DAILY BRIEFS TABLE (Scheduled Cron)
-- ========================================
CREATE TABLE IF NOT EXISTS daily_briefs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  brief_date TEXT NOT NULL,
  summary_json TEXT NOT NULL,
  content_hash TEXT NOT NULL, -- For deduplication
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_daily_briefs_user ON daily_briefs(user_id);
CREATE INDEX IF NOT EXISTS idx_daily_briefs_date ON daily_briefs(brief_date);
CREATE INDEX IF NOT EXISTS idx_daily_briefs_hash ON daily_briefs(content_hash);

-- =================================-------
-- CONTACTS GROUP MEMBERS
-- ========================================
CREATE TABLE IF NOT EXISTS contact_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  group_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_contact_groups_user ON contact_groups(user_id);

CREATE TABLE IF NOT EXISTS group_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL,
  contact_id INTEGER NOT NULL,
  FOREIGN KEY (group_id) REFERENCES contact_groups(id) ON DELETE CASCADE,
  FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
);

-- =================================-------
-- LABS & VIVA BUILDER TABLE
-- =================================-------
CREATE TABLE IF NOT EXISTS labs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  subject TEXT NOT NULL,
  lab_name TEXT NOT NULL,
  experiment_title TEXT NOT NULL,
  objective TEXT,
  theory TEXT,
  procedure TEXT,
  precautions TEXT,
  results TEXT,
  observations TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_labs_user ON labs(user_id);
CREATE INDEX IF NOT EXISTS idx_labs_subject ON labs(subject);

CREATE TABLE IF NOT EXISTS viva_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lab_id INTEGER NOT NULL,
  question TEXT NOT NULL,
  answer TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (lab_id) REFERENCES labs(id) ON DELETE CASCADE
);

-- =================================-------
-- EXAM SNIPER TABLE (PYQ Cache)
-- =================================-------
CREATE TABLE IF NOT EXISTS exam_snipers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  subject TEXT NOT NULL,
  exam_type TEXT, -- 'semester', 'final', 'midterm'
  year TEXT,
  question_hash TEXT NOT NULL, -- Hash of normalized question
  question_text TEXT NOT NULL,
  subject_code TEXT,
  marks INTEGER,
  difficulty TEXT, -- 'easy', 'medium', 'hard'
  source TEXT, -- PDF, web, etc.
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_exam_snipers_user ON exam_snipers(user_id);
CREATE INDEX IF NOT EXISTS idx_exam_snipers_subject ON exam_snipers(subject);
CREATE INDEX IF NOT EXISTS idx_exam_snipers_hash ON exam_snipers(question_hash);

-- =================================-------
-- FLASHCARDS TABLE (SM-2 Algorithm)
-- ========================================
CREATE TABLE IF NOT EXISTS flashcards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  subject TEXT,
  deck_name TEXT DEFAULT 'default',
  next_review TEXT NOT NULL, -- ISO date string
  review_interval INTEGER DEFAULT 1,
  ease_factor REAL DEFAULT 2.5,
  repetitions INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_flashcards_user ON flashcards(user_id);
CREATE INDEX IF NOT EXISTS idx_flashcards_next_review ON flashcards(next_review);
CREATE INDEX IF NOT EXISTS idx_flashcards_deck ON flashcards(deck_name);

-- =================================-------
-- EXPENSE SETTLEMENTS TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS expense_settlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  expense_id INTEGER NOT NULL,
  settled_by INTEGER NOT NULL, -- Contact ID who paid
  settled_for INTEGER NOT NULL, -- Contact ID who received
  amount INTEGER NOT NULL,
  settled_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE,
  FOREIGN KEY (settled_by) REFERENCES contacts(id) ON DELETE CASCADE,
  FOREIGN KEY (settled_for) REFERENCES contacts(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_settlements_user ON expense_settlements(user_id);
CREATE INDEX IF NOT EXISTS idx_settlements_expense ON expense_settlements(expense_id);

-- =================================-------
-- CALENDAR EVENTS TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS calendar_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  location TEXT,
  is_all_day INTEGER DEFAULT 0,
  attendees TEXT, -- Comma-separated contact IDs
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_user ON calendar_events(user_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_start ON calendar_events(start_time);

-- =================================-------
-- EMAILS & MESSAGES TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS emails (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  subject TEXT NOT NULL,
  body TEXT,
  recipients TEXT, -- Comma-separated contact IDs
  gmail_thread_id TEXT,
  sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_emails_user ON emails(user_id);
CREATE INDEX IF NOT EXISTS idx_emails_thread ON emails(gmail_thread_id);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  contact_phone TEXT NOT NULL,
  direction TEXT NOT NULL, -- 'inbound', 'outbound'
  message_text TEXT NOT NULL,
  whatsapp_message_id TEXT,
  sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_messages_user ON messages(user_id);
CREATE INDEX IF NOT EXISTS idx_messages_contact ON messages(contact_phone);

-- =================================-------
-- IMAGE GENERATION TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS image_generations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  prompt TEXT NOT NULL,
  negative_prompt TEXT,
  model TEXT NOT NULL, -- 'flux', 'dall-e', etc.
  width INTEGER DEFAULT 1024,
  height INTEGER DEFAULT 1024,
  steps INTEGER DEFAULT 20,
  seed INTEGER,
  image_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'completed', 'failed'
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_image_gen_user ON image_generations(user_id);
CREATE INDEX IF NOT EXISTS idx_image_gen_status ON image_generations(status);

-- =================================-------
-- VIDEO GENERATION TABLE
-- ========================================
CREATE TABLE IF NOT EXISTS video_generations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  script TEXT NOT NULL,
  slides_json TEXT NOT NULL, -- Slide configuration
  narration TEXT,
  model TEXT NOT NULL,
  video_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_video_gen_user ON video_generations(user_id);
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

INSERT OR IGNORE INTO forge_component_vault (intent_hash, category, title, code_json, verified_count) VALUES
  ('325a2c3def394b7014835d2f5d2729b8511ceb715902a3878ea914349d1846ce', 'Auth', 'JWT auth', '{"files": {"src/auth/verifyToken.ts": "import { jwtVerify, type JWTVerifyOptions, type KeyLike } from \"jose\";\n\nexport async function verifyToken(token: string, key: KeyLike | Uint8Array, options: JWTVerifyOptions) {\n  if (!options.issuer || !options.audience || !options.algorithms?.length) throw new Error(\"Configure issuer, audience, and signing algorithms.\");\n  return (await jwtVerify(token, key, options)).payload;\n}\n"}}', 1),
  ('7a158743d14070c71f83368faeb531236b34e844f3ab0165fd7da6136f042e42', 'Auth', 'Supabase login', '{"files": {"src/auth/google.ts": "import type { SupabaseClient } from \"@supabase/supabase-js\";\n\nexport async function signInWithGoogle(client: SupabaseClient, redirectTo: string) {\n  const { error } = await client.auth.signInWithOAuth({ provider: \"google\", options: { redirectTo } });\n  if (error) throw error;\n}\n"}}', 1),
  ('2e01a0a7955a95ab2b168e24fcd787353879e8ba3edff8c47b188f7edd2bdb75', 'UI', 'Navbar', '{"files": {"src/components/Navbar.tsx": "export function Navbar({ links }: { links: { title: string; href: string }[] }) {\n  return <nav aria-label=\"Main navigation\">{links.map(link => <a key={link.href} href={link.href}>{link.title}</a>)}</nav>;\n}\n"}}', 1),
  ('d82a731e7d289f180d60f661342db729130dbdaaee715a3aefa78d8fceb1057a', 'UI', 'CRUD table', '{"files": {"src/components/RecordTable.tsx": "type Row = { id: string; name: string };\nexport function RecordTable({ rows, create, edit, remove }: { rows: Row[]; create: () => void; edit: (id: string) => void; remove: (id: string) => void }) {\n  return <><button onClick={create}>Add record</button><table><thead><tr><th scope=\"col\">Name</th><th scope=\"col\">Actions</th></tr></thead>\n    <tbody>{rows.map(row => <tr key={row.id}><td>{row.name}</td><td><button onClick={() => edit(row.id)}>Edit</button><button onClick={() => remove(row.id)}>Remove</button></td></tr>)}</tbody></table></>;\n}\n"}}', 1),
  ('2eca2e8965361e3325299564b134bc1f5ab4fe550ee292b30e20c7d9181ffbee', 'UI', 'Theme toggle', '{"files": {"src/components/ThemeToggle.tsx": "export function ThemeToggle({ dark, onChange }: { dark: boolean; onChange: (dark: boolean) => void }) {\n  return <button type=\"button\" aria-pressed={dark} onClick={() => onChange(!dark)}>{dark ? \"Use light theme\" : \"Use dark theme\"}</button>;\n}\n"}}', 1),
  ('791406bf9d450fa0fa5a892a1398520b01bccf98a886327fa7ec0471a4461015', 'Data', 'API client', '{"files": {"src/lib/apiClient.ts": "export async function readJSON<T>(url: string, init?: RequestInit): Promise<T> {\n  const response = await fetch(url, init);\n  if (!response.ok) throw new Error(`Request failed with HTTP ${response.status}`);\n  return await response.json() as T;\n}\n"}}', 1);
