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
