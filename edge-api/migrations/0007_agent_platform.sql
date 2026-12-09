CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, preset TEXT NOT NULL DEFAULT 'general' CHECK(preset IN ('general','student_lab','agency_client')),
  root_path TEXT, rules_md TEXT NOT NULL DEFAULT '', active_mode TEXT NOT NULL DEFAULT 'mindspace' CHECK(active_mode IN ('mindspace','forge')),
  files_json TEXT NOT NULL DEFAULT '{}', revision INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE(id,user_id)
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, user_id INTEGER NOT NULL, title TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('mindspace','forge')), execution_mode TEXT NOT NULL DEFAULT 'plan' CHECK(execution_mode IN ('plan','agent')),
  compacted_summary TEXT, token_usage_json TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  FOREIGN KEY(workspace_id,user_id) REFERENCES workspaces(id,user_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS session_messages (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('user','assistant','system','tool')), content TEXT NOT NULL,
  attachments_json TEXT, mentions_json TEXT, token_count INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS memory_entries (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, workspace_id TEXT,
  tier TEXT NOT NULL CHECK(tier IN ('session','project','long_term')), category TEXT NOT NULL DEFAULT 'general',
  content TEXT NOT NULL, token_estimate INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, FOREIGN KEY(workspace_id,user_id) REFERENCES workspaces(id,user_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, workspace_id TEXT,
  slug TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL, invocation_mode TEXT NOT NULL DEFAULT 'auto_and_slash',
  allowed_tools_json TEXT NOT NULL DEFAULT '[]', frontmatter_json TEXT NOT NULL DEFAULT '{}', body_md TEXT NOT NULL,
  references_json TEXT NOT NULL DEFAULT '{}', scripts_json TEXT NOT NULL DEFAULT '{}',
  scope TEXT NOT NULL DEFAULT 'global', source_type TEXT NOT NULL DEFAULT 'custom', source_ref TEXT,
  enabled INTEGER NOT NULL DEFAULT 1, token_cost INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  FOREIGN KEY(workspace_id,user_id) REFERENCES workspaces(id,user_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS skills_slug_scope ON skills(user_id, coalesce(workspace_id,''), slug);
CREATE TABLE IF NOT EXISTS plugins (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, workspace_id TEXT,
  slug TEXT NOT NULL, name TEXT NOT NULL, version TEXT NOT NULL DEFAULT '1.0.0', description TEXT NOT NULL DEFAULT '',
  author_json TEXT NOT NULL DEFAULT '{}', manifest_json TEXT NOT NULL, permissions_json TEXT NOT NULL DEFAULT '{}',
  scope TEXT NOT NULL DEFAULT 'global', enabled INTEGER NOT NULL DEFAULT 1, installed_at INTEGER NOT NULL,
  FOREIGN KEY(workspace_id,user_id) REFERENCES workspaces(id,user_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS hooks (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, workspace_id TEXT, plugin_id TEXT REFERENCES plugins(id) ON DELETE CASCADE,
  event TEXT NOT NULL, matcher TEXT NOT NULL DEFAULT '*', handler_type TEXT NOT NULL, handler_config_json TEXT NOT NULL,
  timeout_ms INTEGER NOT NULL DEFAULT 10000, blocking INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL,
  FOREIGN KEY(workspace_id,user_id) REFERENCES workspaces(id,user_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS mcp_servers (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, workspace_id TEXT,
  name TEXT NOT NULL, transport TEXT NOT NULL, endpoint_url TEXT, bridge_command TEXT, auth_type TEXT NOT NULL DEFAULT 'none', auth_secret_ref TEXT,
  capabilities_json TEXT NOT NULL DEFAULT '{}', tools_json TEXT NOT NULL DEFAULT '[]', enabled_tools_json TEXT NOT NULL DEFAULT '[]',
  permission_default TEXT NOT NULL DEFAULT 'ask', enabled INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL,
  FOREIGN KEY(workspace_id,user_id) REFERENCES workspaces(id,user_id) ON DELETE CASCADE
);
-- The previous Forge checkpoint table remains readable by existing clients.
CREATE TABLE IF NOT EXISTS session_checkpoints (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  turn_index INTEGER NOT NULL, label TEXT NOT NULL, summary TEXT NOT NULL, file_snapshots_json TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS artifacts (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('diff','diagram','slides','image_spec','video_spec','report','dataset','code')),
  title TEXT NOT NULL, mime_type TEXT NOT NULL, structured_spec_json TEXT, content_text TEXT, storage_url TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, workspace_id TEXT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  turn_index INTEGER NOT NULL, stage TEXT NOT NULL, model_alias TEXT, provider TEXT, tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0, tokens_saved INTEGER NOT NULL DEFAULT 0, latency_ms INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('ok','blocked','repaired','error')), details_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS platform_workspace_owner ON workspaces(user_id,updated_at);
CREATE INDEX IF NOT EXISTS platform_session_workspace ON sessions(workspace_id,user_id,updated_at);
CREATE INDEX IF NOT EXISTS platform_messages_session ON session_messages(session_id,created_at);
CREATE INDEX IF NOT EXISTS platform_memory_owner ON memory_entries(user_id,workspace_id,tier);
CREATE INDEX IF NOT EXISTS platform_audit_session ON audit_logs(session_id,created_at);
CREATE INDEX IF NOT EXISTS platform_checkpoint_session ON session_checkpoints(session_id,created_at);
CREATE INDEX IF NOT EXISTS platform_artifact_session ON artifacts(session_id,created_at);
