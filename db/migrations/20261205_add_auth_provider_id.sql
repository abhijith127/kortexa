ALTER TABLE users ADD COLUMN auth_provider_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_auth_provider_id
  ON users(auth_provider_id);
