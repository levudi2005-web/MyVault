-- MyVault reference data — required by every deployment (roles, permissions, plans, system settings).
-- Kept separate from database/seed.sql so production never receives the demo accounts.
-- Every statement is INSERT OR IGNORE, so this file is safe to apply on every boot.
PRAGMA foreign_keys = ON;

-- 2) RBAC catalogue (mirrors shared/constants.ts).
INSERT OR IGNORE INTO roles (id, slug, name, description, is_system) VALUES ('role_super_admin', 'super_admin', 'Super Admin', 'Full control over users, roles, quotas and system settings.', 1);
INSERT OR IGNORE INTO roles (id, slug, name, description, is_system) VALUES ('role_admin', 'admin', 'Admin', 'Manage users, quotas and review audit logs. Cannot read encrypted data.', 1);
INSERT OR IGNORE INTO roles (id, slug, name, description, is_system) VALUES ('role_user', 'user', 'User', 'Standard vault owner. Access is limited to their own data.', 1);
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_users_read', 'users.read', 'List and inspect user profiles');
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_users_write', 'users.write', 'Edit user profiles and account status');
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_users_delete', 'users.delete', 'Soft-delete accounts');
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_roles_read', 'roles.read', 'Read roles and role permissions');
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_roles_write', 'roles.write', 'Change role permission matrix');
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_plans_read', 'plans.read', 'Read storage plans');
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_plans_write', 'plans.write', 'Create or update storage plans');
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_quotas_read', 'quotas.read', 'Inspect storage quotas');
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_quotas_write', 'quotas.write', 'Override user quotas and plan assignment');
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_sessions_read', 'sessions.read', 'List active sessions and devices');
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_sessions_revoke', 'sessions.revoke', 'Revoke sessions and devices');
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_audit_read', 'audit.read', 'Read the append-only audit trail');
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_system_settings_read', 'system_settings.read', 'Read system settings');
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_system_settings_write', 'system_settings.write', 'Change system settings');
INSERT OR IGNORE INTO permissions (id, slug, description) VALUES ('perm_files_metadata_read', 'files.metadata.read', 'Read file metadata (never ciphertext)');
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'users.read';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'users.write';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'users.delete';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'roles.read';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'roles.write';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'plans.read';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'plans.write';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'quotas.read';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'quotas.write';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'sessions.read';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'sessions.revoke';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'audit.read';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'system_settings.read';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'system_settings.write';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'files.metadata.read';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'users.read';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'users.write';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'plans.read';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'quotas.read';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'quotas.write';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'sessions.read';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'sessions.revoke';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'audit.read';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'system_settings.read';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'files.metadata.read';

-- 3) Plans and system settings.
INSERT OR IGNORE INTO plans (id, slug, name, storage_limit_bytes, max_file_size_bytes, max_shares, price_cents, currency, is_active, sort_order, created_at, updated_at) VALUES ('plan_free', 'free', 'Free', 104857600, 26214400, 20, 0, 'USD', 1, 0, '2026-12-05T14:43:13.838Z', '2026-12-05T14:43:13.838Z');
INSERT OR IGNORE INTO plans (id, slug, name, storage_limit_bytes, max_file_size_bytes, max_shares, price_cents, currency, is_active, sort_order, created_at, updated_at) VALUES ('plan_pro', 'pro', 'Pro', 10737418240, 209715200, 200, 499, 'USD', 1, 1, '2026-12-05T14:43:13.838Z', '2026-12-05T14:43:13.838Z');
INSERT OR IGNORE INTO plans (id, slug, name, storage_limit_bytes, max_file_size_bytes, max_shares, price_cents, currency, is_active, sort_order, created_at, updated_at) VALUES ('plan_business', 'business', 'Business', 107374182400, 209715200, 1000, 1999, 'USD', 1, 2, '2026-12-05T14:43:13.838Z', '2026-12-05T14:43:13.838Z');
INSERT OR IGNORE INTO system_settings (key, value, description, updated_at) VALUES ('allow_registration', 'true', 'Allow new users to create a vault', '2026-12-05T14:43:13.838Z');
INSERT OR IGNORE INTO system_settings (key, value, description, updated_at) VALUES ('turnstile_required', 'false', 'Require Cloudflare Turnstile on register/login/recovery', '2026-12-05T14:43:13.838Z');
INSERT OR IGNORE INTO system_settings (key, value, description, updated_at) VALUES ('max_login_attempts', '5', 'Failed logins before the account is temporarily locked', '2026-12-05T14:43:13.838Z');
INSERT OR IGNORE INTO system_settings (key, value, description, updated_at) VALUES ('lockout_minutes', '15', 'Lockout duration in minutes', '2026-12-05T14:43:13.838Z');
INSERT OR IGNORE INTO system_settings (key, value, description, updated_at) VALUES ('maintenance_mode', 'false', 'Reject API traffic with 503 when true', '2026-12-05T14:43:13.838Z');
