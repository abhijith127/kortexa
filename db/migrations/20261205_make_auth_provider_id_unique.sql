DROP INDEX IF EXISTS idx_users_auth_provider_id;

CREATE UNIQUE INDEX idx_users_auth_provider_id
  ON users(auth_provider_id);
