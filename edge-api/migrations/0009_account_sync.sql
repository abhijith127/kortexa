-- Account sync: chats, settings and creations follow the user across devices.
CREATE TABLE IF NOT EXISTS user_sync (
  user_id INTEGER NOT NULL,
  sync_key TEXT NOT NULL,
  payload TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, sync_key)
);
