-- Kortexa plans: free / pro / max. Applied once by scripts/migrate-local.sh (column check).
ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT 'free';
ALTER TABLE users ADD COLUMN plan_renews_at TEXT;
CREATE TABLE IF NOT EXISTS billing_events (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  plan TEXT NOT NULL,
  provider TEXT NOT NULL,
  amount_minor INTEGER,
  currency TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS feature_usage (
  user_id INTEGER NOT NULL,
  day_utc TEXT NOT NULL,
  feature TEXT NOT NULL,
  uses INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day_utc, feature)
);
