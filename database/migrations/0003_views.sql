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
