-- MyVault consolidated schema (generated from database/migrations by scripts/build-schema.sh).
-- Apply migrations with wrangler; use this file only to review or bootstrap tests.

-- >>> database/migrations/0001_init.sql
-- MyVault D1 schema — migration 0001: core identity, crypto material, sessions.
-- Applied by: wrangler d1 migrations apply myvault-db --local|--remote
-- All timestamps are ISO-8601 UTC strings produced by SQLite strftime().
PRAGMA foreign_keys = ON;

CREATE TABLE roles (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 2 AND 40),
  name        TEXT NOT NULL,
  description TEXT,
  is_system   INTEGER NOT NULL DEFAULT 1 CHECK (is_system IN (0, 1)),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE permissions (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 2 AND 64),
  description TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE role_permissions (
  role_id       TEXT NOT NULL REFERENCES roles (id) ON UPDATE CASCADE ON DELETE CASCADE,
  permission_id TEXT NOT NULL REFERENCES permissions (id) ON UPDATE CASCADE ON DELETE CASCADE,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (role_id, permission_id)
) STRICT;

CREATE TABLE plans (
  id                  TEXT PRIMARY KEY,
  slug                TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 2 AND 40),
  name                TEXT NOT NULL,
  storage_limit_bytes INTEGER NOT NULL CHECK (storage_limit_bytes >= 0),
  max_file_size_bytes INTEGER NOT NULL CHECK (max_file_size_bytes >= 0),
  max_shares          INTEGER NOT NULL DEFAULT 20 CHECK (max_shares >= 0),
  price_cents         INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  currency            TEXT NOT NULL DEFAULT 'USD' CHECK (length(currency) = 3),
  is_active           INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  sort_order          INTEGER NOT NULL DEFAULT 0,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE users (
  id                 TEXT PRIMARY KEY,
  email              TEXT NOT NULL COLLATE NOCASE UNIQUE,
  display_name       TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  password_hash      TEXT NOT NULL,
  role_id            TEXT NOT NULL REFERENCES roles (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  status             TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'deleted')),
  email_verified     INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1)),
  failed_login_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
  locked_until       TEXT,
  last_login_at      TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX idx_users_role ON users (role_id);
CREATE INDEX idx_users_status ON users (status);


-- One personal vault per user. Stores only opaque key material: the server cannot decrypt it.
CREATE TABLE vaults (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL UNIQUE REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  name           TEXT NOT NULL DEFAULT 'Personal Vault',
  kdf_algorithm  TEXT NOT NULL DEFAULT 'PBKDF2-SHA256' CHECK (kdf_algorithm = 'PBKDF2-SHA256'),
  kdf_iterations INTEGER NOT NULL CHECK (kdf_iterations BETWEEN 100000 AND 2000000),
  kdf_salt_auth  TEXT NOT NULL,
  kdf_salt_kek   TEXT NOT NULL,
  wrapped_key    TEXT NOT NULL,
  wrapped_key_iv TEXT NOT NULL,
  key_version    INTEGER NOT NULL DEFAULT 1 CHECK (key_version >= 1),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- Recovery key wraps the same vault key. verifier_hash only proves possession of the recovery key.
CREATE TABLE recovery_records (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  wrapped_key    TEXT NOT NULL,
  wrapped_key_iv TEXT NOT NULL,
  kdf_salt       TEXT NOT NULL,
  kdf_iterations INTEGER NOT NULL CHECK (kdf_iterations BETWEEN 100000 AND 2000000),
  verifier_hash  TEXT NOT NULL CHECK (length(verifier_hash) = 64),
  key_version    INTEGER NOT NULL DEFAULT 1 CHECK (key_version >= 1),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  used_at        TEXT,
  revoked_at     TEXT
) STRICT;

CREATE INDEX idx_recovery_user ON recovery_records (user_id, created_at DESC);

CREATE TABLE devices (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  name             TEXT NOT NULL,
  platform         TEXT NOT NULL DEFAULT 'unknown',
  fingerprint_hash TEXT,
  trust_level      TEXT NOT NULL DEFAULT 'untrusted' CHECK (trust_level IN ('trusted', 'untrusted')),
  last_seen_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  revoked_at       TEXT,
  CHECK (fingerprint_hash IS NULL OR length(fingerprint_hash) BETWEEN 16 AND 128)
) STRICT;

CREATE UNIQUE INDEX ux_devices_fingerprint ON devices (user_id, fingerprint_hash) WHERE fingerprint_hash IS NOT NULL;
CREATE INDEX idx_devices_user ON devices (user_id, last_seen_at DESC);

CREATE TABLE sessions (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  device_id    TEXT REFERENCES devices (id) ON UPDATE CASCADE ON DELETE SET NULL,
  token_hash   TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  ip           TEXT NOT NULL DEFAULT 'unknown',
  user_agent   TEXT NOT NULL DEFAULT 'unknown',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_used_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at   TEXT NOT NULL,
  revoked_at   TEXT
) STRICT;

CREATE INDEX idx_sessions_user ON sessions (user_id, expires_at);
CREATE INDEX idx_sessions_expiry ON sessions (expires_at);

CREATE TABLE auth_tokens (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  purpose    TEXT NOT NULL CHECK (purpose IN ('email_verify', 'password_reset', 'mfa')),
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  expires_at TEXT NOT NULL,
  used_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX idx_auth_tokens_user ON auth_tokens (user_id, purpose, expires_at);

CREATE TABLE subscriptions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  plan_id     TEXT NOT NULL REFERENCES plans (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'canceled', 'trialing')),
  started_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ends_at     TEXT,
  canceled_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- A user has at most one active subscription; history is kept for downgrades/auditing.
CREATE UNIQUE INDEX ux_subscriptions_active ON subscriptions (user_id) WHERE status IN ('active', 'trialing');
CREATE INDEX idx_subscriptions_plan ON subscriptions (plan_id);

-- Denormalised quota counters keep upload checks O(1) and are updated in the same D1 batch as file rows.
CREATE TABLE user_quotas (
  user_id             TEXT PRIMARY KEY REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  plan_id             TEXT NOT NULL REFERENCES plans (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  storage_used_bytes  INTEGER NOT NULL DEFAULT 0 CHECK (storage_used_bytes >= 0),
  storage_limit_bytes INTEGER NOT NULL CHECK (storage_limit_bytes >= 0),
  file_count          INTEGER NOT NULL DEFAULT 0 CHECK (file_count >= 0),
  share_count         INTEGER NOT NULL DEFAULT 0 CHECK (share_count >= 0),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE folders (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  parent_id   TEXT REFERENCES folders (id) ON UPDATE CASCADE ON DELETE CASCADE,
  name_cipher TEXT NOT NULL,
  name_iv     TEXT NOT NULL,
  is_starred  INTEGER NOT NULL DEFAULT 0 CHECK (is_starred IN (0, 1)),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (parent_id IS NULL OR parent_id <> id)
) STRICT;

CREATE INDEX idx_folders_user_parent ON folders (user_id, parent_id);
CREATE INDEX idx_folders_user_updated ON folders (user_id, updated_at DESC);

CREATE TABLE encrypted_files (
  id                  TEXT PRIMARY KEY,
  user_id             TEXT NOT NULL REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  folder_id           TEXT REFERENCES folders (id) ON UPDATE CASCADE ON DELETE SET NULL,
  name_cipher         TEXT NOT NULL,
  name_iv             TEXT NOT NULL,
  mime_type           TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes          INTEGER NOT NULL CHECK (size_bytes > 0),
  original_size_bytes INTEGER NOT NULL CHECK (original_size_bytes >= 0),
  r2_key              TEXT NOT NULL UNIQUE,
  content_iv          TEXT,
  checksum            TEXT,
  key_version         INTEGER NOT NULL DEFAULT 1 CHECK (key_version >= 1),
  is_starred          INTEGER NOT NULL DEFAULT 0 CHECK (is_starred IN (0, 1)),
  status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX idx_files_user_status ON encrypted_files (user_id, status, updated_at DESC);
CREATE INDEX idx_files_folder ON encrypted_files (user_id, folder_id);
CREATE INDEX idx_files_user_updated ON encrypted_files (user_id, updated_at DESC);

CREATE TABLE vault_items (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  item_type   TEXT NOT NULL CHECK (item_type IN ('password', 'totp', 'note', 'generic')),
  category    TEXT NOT NULL DEFAULT 'general',
  ciphertext  TEXT NOT NULL,
  iv          TEXT NOT NULL,
  key_version INTEGER NOT NULL DEFAULT 1 CHECK (key_version >= 1),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX idx_vault_items_user_type ON vault_items (user_id, item_type, updated_at DESC);

CREATE TABLE shares (
  id                    TEXT PRIMARY KEY,
  owner_id              TEXT NOT NULL REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  file_id               TEXT NOT NULL REFERENCES encrypted_files (id) ON UPDATE CASCADE ON DELETE CASCADE,
  token_hash            TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  permission            TEXT NOT NULL DEFAULT 'view' CHECK (permission IN ('view', 'download')),
  name_cipher           TEXT NOT NULL,
  name_iv               TEXT NOT NULL,
  wrapped_file_key      TEXT NOT NULL,
  wrapped_file_key_iv   TEXT NOT NULL,
  kdf_salt              TEXT,
  kdf_iterations        INTEGER,
  is_password_protected INTEGER NOT NULL DEFAULT 0 CHECK (is_password_protected IN (0, 1)),
  expires_at            TEXT,
  max_downloads         INTEGER CHECK (max_downloads IS NULL OR max_downloads >= 1),
  download_count        INTEGER NOT NULL DEFAULT 0 CHECK (download_count >= 0),
  revoked_at            TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (is_password_protected = 0 OR (kdf_salt IS NOT NULL AND kdf_iterations IS NOT NULL))
) STRICT;

CREATE INDEX idx_shares_owner ON shares (owner_id, created_at DESC);
CREATE INDEX idx_shares_file ON shares (file_id);

CREATE TABLE share_access_logs (
  id         TEXT PRIMARY KEY,
  share_id   TEXT NOT NULL REFERENCES shares (id) ON UPDATE CASCADE ON DELETE CASCADE,
  action     TEXT NOT NULL CHECK (action IN ('metadata', 'unlock', 'download', 'failed_password', 'expired')),
  ip_hash    TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX idx_share_access_share ON share_access_logs (share_id, created_at DESC);

CREATE TABLE user_settings (
  user_id                 TEXT PRIMARY KEY REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  language                TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'vi', 'zh')),
  theme                   TEXT NOT NULL DEFAULT 'light' CHECK (theme = 'light'),
  session_timeout_minutes INTEGER NOT NULL DEFAULT 15 CHECK (session_timeout_minutes BETWEEN 0 AND 720),
  auto_lock_seconds       INTEGER NOT NULL DEFAULT 300 CHECK (auto_lock_seconds BETWEEN 30 AND 3600),
  notifications_enabled   INTEGER NOT NULL DEFAULT 1 CHECK (notifications_enabled IN (0, 1)),
  updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- Audit trail: append-only, no FK to users so history survives account deletion.
-- actor_email / actor_role are snapshots taken at write time.
CREATE TABLE audit_logs (
  id           TEXT PRIMARY KEY,
  actor_id     TEXT,
  actor_email  TEXT,
  actor_role   TEXT,
  action       TEXT NOT NULL,
  target_type  TEXT,
  target_id    TEXT,
  ip_hash      TEXT,
  user_agent   TEXT,
  metadata     TEXT CHECK (metadata IS NULL OR json_valid(metadata)),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX idx_audit_created ON audit_logs (created_at DESC);
CREATE INDEX idx_audit_actor ON audit_logs (actor_id, created_at DESC);
CREATE INDEX idx_audit_action ON audit_logs (action, created_at DESC);
CREATE INDEX idx_audit_target ON audit_logs (target_type, target_id);

CREATE TRIGGER trg_audit_logs_no_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only');
END;

CREATE TRIGGER trg_audit_logs_no_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only');
END;

CREATE TABLE system_settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  description TEXT,
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by  TEXT REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL
) STRICT;

-- Fixed-window rate limiting so limits work across Worker isolates.
CREATE TABLE rate_limits (
  bucket       TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0)
) STRICT;

CREATE INDEX idx_rate_limits_window ON rate_limits (window_start);

CREATE TABLE qr_history (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('generated', 'scanned')),
  ciphertext TEXT NOT NULL,
  iv         TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX idx_qr_history_user ON qr_history (user_id, created_at DESC);

-- Keep updated_at honest for the hot tables touched by the API.
CREATE TRIGGER trg_users_touch AFTER UPDATE ON users
BEGIN
  UPDATE users SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.id AND OLD.updated_at = NEW.updated_at;
END;

CREATE TRIGGER trg_files_touch AFTER UPDATE ON encrypted_files
BEGIN
  UPDATE encrypted_files SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.id AND OLD.updated_at = NEW.updated_at;
END;

CREATE TRIGGER trg_folders_touch AFTER UPDATE ON folders
BEGIN
  UPDATE folders SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.id AND OLD.updated_at = NEW.updated_at;
END;

CREATE TRIGGER trg_vault_items_touch AFTER UPDATE ON vault_items
BEGIN
  UPDATE vault_items SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.id AND OLD.updated_at = NEW.updated_at;
END;

-- >>> database/migrations/0002_indexes.sql
-- Migration 0002: hot-path indexes + housekeeping support.
PRAGMA foreign_keys = ON;

-- Active sessions are queried on every authenticated request.
CREATE INDEX idx_sessions_active ON sessions (user_id, expires_at) WHERE revoked_at IS NULL;

-- Expired/redeemed auth tokens can be swept in bulk.
CREATE INDEX idx_auth_tokens_expiry ON auth_tokens (expires_at);

-- Pending uploads older than N minutes get garbage-collected (DB row + R2 object).
CREATE INDEX idx_files_pending_created ON encrypted_files (created_at) WHERE status = 'pending';

-- Admin user list sorts by recent activity.
CREATE INDEX idx_users_last_login ON users (last_login_at DESC);

-- Public share resolution only cares about live tokens.
CREATE INDEX idx_shares_live ON shares (token_hash) WHERE revoked_at IS NULL;

CREATE INDEX idx_share_access_created ON share_access_logs (created_at DESC);
CREATE INDEX idx_audit_metadata_action ON audit_logs (action, actor_id, created_at DESC);

-- >>> database/migrations/0003_views.sql
-- Migration 0003: read-only views used by the admin dashboard and quota checks.
PRAGMA foreign_keys = ON;

CREATE VIEW v_user_storage AS
SELECT
  u.id                      AS user_id,
  u.email                   AS email,
  u.status                  AS status,
  p.slug                    AS plan_slug,
  p.name                    AS plan_name,
  q.storage_used_bytes      AS storage_used_bytes,
  q.storage_limit_bytes     AS storage_limit_bytes,
  q.file_count              AS file_count,
  q.share_count             AS share_count,
  CASE
    WHEN q.storage_limit_bytes = 0 THEN 0
    ELSE ROUND((q.storage_used_bytes * 100.0) / q.storage_limit_bytes, 2)
  END                       AS utilization_pct
FROM users u
JOIN user_quotas q ON q.user_id = u.id
JOIN plans p ON p.id = q.plan_id;

-- A share is "live" when it is not revoked, not expired, and has downloads left.
CREATE VIEW v_active_shares AS
SELECT
  s.id,
  s.owner_id,
  s.file_id,
  s.permission,
  s.is_password_protected,
  s.expires_at,
  s.max_downloads,
  s.download_count,
  s.created_at
FROM shares s
WHERE s.revoked_at IS NULL
  AND (s.expires_at IS NULL OR s.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  AND (s.max_downloads IS NULL OR s.download_count < s.max_downloads);

CREATE VIEW v_admin_overview AS
SELECT
  (SELECT COUNT(*) FROM users WHERE status <> 'deleted')      AS users,
  (SELECT COUNT(*) FROM users WHERE status = 'active')        AS active_users,
  (SELECT COUNT(*) FROM users WHERE status = 'suspended')     AS suspended_users,
  (SELECT COUNT(*) FROM encrypted_files WHERE status = 'active') AS files,
  (SELECT COUNT(*) FROM v_active_shares)                      AS active_shares,
  (SELECT COALESCE(SUM(storage_used_bytes), 0) FROM user_quotas) AS storage_used_bytes;
