-- MyVault demo seed — GENERATED FILE, do not edit by hand.
-- Regenerate with: node scripts/generate-seed.ts
-- Demo master passwords and share links are listed at the bottom of this file.
PRAGMA foreign_keys = ON;

-- 1) Reset demo data. audit_logs is append-only, so its guards are dropped temporarily.
DROP TRIGGER IF EXISTS trg_audit_logs_no_update;
DROP TRIGGER IF EXISTS trg_audit_logs_no_delete;
DELETE FROM qr_history;
DELETE FROM share_access_logs;
DELETE FROM shares;
DELETE FROM vault_items;
DELETE FROM encrypted_files;
DELETE FROM folders;
DELETE FROM user_settings;
DELETE FROM user_quotas;
DELETE FROM subscriptions;
DELETE FROM sessions;
DELETE FROM devices;
DELETE FROM auth_tokens;
DELETE FROM recovery_records;
DELETE FROM vaults;
DELETE FROM audit_logs;
DELETE FROM users;
DELETE FROM system_settings;
DELETE FROM rate_limits;
DELETE FROM plans;
DELETE FROM role_permissions;
DELETE FROM permissions;
DELETE FROM roles;

-- 2) RBAC catalogue (mirrors shared/constants.ts).
INSERT INTO roles (id, slug, name, description, is_system) VALUES ('role_super_admin', 'super_admin', 'Super Admin', 'Full control over users, roles, quotas and system settings.', 1);
INSERT INTO roles (id, slug, name, description, is_system) VALUES ('role_admin', 'admin', 'Admin', 'Manage users, quotas and review audit logs. Cannot read encrypted data.', 1);
INSERT INTO roles (id, slug, name, description, is_system) VALUES ('role_user', 'user', 'User', 'Standard vault owner. Access is limited to their own data.', 1);
INSERT INTO permissions (id, slug, description) VALUES ('perm_users_read', 'users.read', 'List and inspect user profiles');
INSERT INTO permissions (id, slug, description) VALUES ('perm_users_write', 'users.write', 'Edit user profiles and account status');
INSERT INTO permissions (id, slug, description) VALUES ('perm_users_delete', 'users.delete', 'Soft-delete accounts');
INSERT INTO permissions (id, slug, description) VALUES ('perm_roles_read', 'roles.read', 'Read roles and role permissions');
INSERT INTO permissions (id, slug, description) VALUES ('perm_roles_write', 'roles.write', 'Change role permission matrix');
INSERT INTO permissions (id, slug, description) VALUES ('perm_plans_read', 'plans.read', 'Read storage plans');
INSERT INTO permissions (id, slug, description) VALUES ('perm_plans_write', 'plans.write', 'Create or update storage plans');
INSERT INTO permissions (id, slug, description) VALUES ('perm_quotas_read', 'quotas.read', 'Inspect storage quotas');
INSERT INTO permissions (id, slug, description) VALUES ('perm_quotas_write', 'quotas.write', 'Override user quotas and plan assignment');
INSERT INTO permissions (id, slug, description) VALUES ('perm_sessions_read', 'sessions.read', 'List active sessions and devices');
INSERT INTO permissions (id, slug, description) VALUES ('perm_sessions_revoke', 'sessions.revoke', 'Revoke sessions and devices');
INSERT INTO permissions (id, slug, description) VALUES ('perm_audit_read', 'audit.read', 'Read the append-only audit trail');
INSERT INTO permissions (id, slug, description) VALUES ('perm_system_settings_read', 'system_settings.read', 'Read system settings');
INSERT INTO permissions (id, slug, description) VALUES ('perm_system_settings_write', 'system_settings.write', 'Change system settings');
INSERT INTO permissions (id, slug, description) VALUES ('perm_files_metadata_read', 'files.metadata.read', 'Read file metadata (never ciphertext)');
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'users.read';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'users.write';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'users.delete';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'roles.read';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'roles.write';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'plans.read';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'plans.write';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'quotas.read';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'quotas.write';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'sessions.read';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'sessions.revoke';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'audit.read';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'system_settings.read';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'system_settings.write';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'super_admin' AND p.slug = 'files.metadata.read';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'users.read';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'users.write';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'plans.read';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'quotas.read';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'quotas.write';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'sessions.read';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'sessions.revoke';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'audit.read';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'system_settings.read';
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = 'admin' AND p.slug = 'files.metadata.read';

-- 3) Plans and system settings.
INSERT INTO plans (id, slug, name, storage_limit_bytes, max_file_size_bytes, max_shares, price_cents, currency, is_active, sort_order, created_at, updated_at) VALUES ('plan_free', 'free', 'Free', 104857600, 26214400, 20, 0, 'USD', 1, 0, '2026-12-05T14:43:13.838Z', '2026-12-05T14:43:13.838Z');
INSERT INTO plans (id, slug, name, storage_limit_bytes, max_file_size_bytes, max_shares, price_cents, currency, is_active, sort_order, created_at, updated_at) VALUES ('plan_pro', 'pro', 'Pro', 10737418240, 209715200, 200, 499, 'USD', 1, 1, '2026-12-05T14:43:13.838Z', '2026-12-05T14:43:13.838Z');
INSERT INTO plans (id, slug, name, storage_limit_bytes, max_file_size_bytes, max_shares, price_cents, currency, is_active, sort_order, created_at, updated_at) VALUES ('plan_business', 'business', 'Business', 107374182400, 209715200, 1000, 1999, 'USD', 1, 2, '2026-12-05T14:43:13.838Z', '2026-12-05T14:43:13.838Z');
INSERT INTO system_settings (key, value, description, updated_at) VALUES ('allow_registration', 'true', 'Allow new users to create a vault', '2026-12-05T14:43:13.838Z');
INSERT INTO system_settings (key, value, description, updated_at) VALUES ('turnstile_required', 'false', 'Require Cloudflare Turnstile on register/login/recovery', '2026-12-05T14:43:13.838Z');
INSERT INTO system_settings (key, value, description, updated_at) VALUES ('share_link_base', 'https://myvault.pages.dev', 'Public base URL used when displaying share links', '2026-12-05T14:43:13.838Z');
INSERT INTO system_settings (key, value, description, updated_at) VALUES ('max_login_attempts', '5', 'Failed logins before the account is temporarily locked', '2026-12-05T14:43:13.838Z');
INSERT INTO system_settings (key, value, description, updated_at) VALUES ('lockout_minutes', '15', 'Lockout duration in minutes', '2026-12-05T14:43:13.838Z');
INSERT INTO system_settings (key, value, description, updated_at) VALUES ('maintenance_mode', 'false', 'Reject API traffic with 503 when true', '2026-12-05T14:43:13.838Z');
-- 4) Users + E2EE key material. password_hash = Argon2id(clientAuthHash).
INSERT INTO users (id, email, display_name, password_hash, role_id, status, email_verified, last_login_at, created_at, updated_at) VALUES ('usr_super_admin', 'admin@myvault.local', 'Minh Admin', '$argon2id$v=19$m=19456,t=3,p=1$25SWmqmuNbS9PXScjWI33g$g/K/ArA0eu0C9n0rJXSmwjQYIjF/oDrsFhePWS74fRM', 'role_super_admin', 'active', 1, '2026-05-10T07:45:00.000Z', '2026-04-02T09:30:00.000Z', '2026-04-02T09:30:00.000Z');
INSERT INTO vaults (id, user_id, kdf_iterations, kdf_salt_auth, kdf_salt_kek, wrapped_key, wrapped_key_iv, key_version, created_at, updated_at) VALUES ('vault_usr_super_admin', 'usr_super_admin', 310000, 'b2d5QdXEVcDL0AC+ghpNJA==', 'IsxUbgQqxZn/autf8JoIyQ==', 'vcS/BvSqKpDPHZ80XqxEEl14b37EQf9tFz5J4Sr7seFj0dtCdLJp5kxhTOLQH0i1', 'YxlboVg2KpKlYj4I', 1, '2026-04-02T09:30:00.000Z', '2026-04-02T09:30:00.000Z');
INSERT INTO recovery_records (id, user_id, wrapped_key, wrapped_key_iv, kdf_salt, kdf_iterations, verifier_hash, key_version, created_at) VALUES ('rec_usr_super_admin', 'usr_super_admin', 'NLlGE8HXzPdDBMeW4KrFqFx6ozGXehFo7PtW8hq5h1m5okArYSNj3uOIk2Y92nOB', 'A4sNBzVX2XC6CKVA', 'g8oSFdNnjUvz86tSPTqx1Q==', 310000, '9a5a454a8980f4183cabd6677354dc755c1d5102dc1fa033094f0a436b32affe', 1, '2026-04-02T09:30:00.000Z');
INSERT INTO subscriptions (id, user_id, plan_id, status, started_at) VALUES ('sub_usr_super_admin', 'usr_super_admin', 'plan_business', 'active', '2026-04-02T09:30:00.000Z');
INSERT INTO user_quotas (user_id, plan_id, storage_used_bytes, storage_limit_bytes, file_count, share_count, updated_at) VALUES ('usr_super_admin', 'plan_business', 0, 107374182400, 0, 0, '2026-04-02T09:30:00.000Z');
INSERT INTO user_settings (user_id, language, theme, session_timeout_minutes, auto_lock_seconds, notifications_enabled) VALUES ('usr_super_admin', 'en', 'light', 15, 300, 1);
INSERT INTO devices (id, user_id, name, platform, fingerprint_hash, trust_level, last_seen_at, created_at) VALUES ('dev_usr_super_admin', 'usr_super_admin', 'Chrome on Linux', 'web', 'de2d17d3e949570c86e97de58ea0054d8c5bee8a2b1a96575b3ae825964ffcec', 'trusted', '2026-05-10T07:45:00.000Z', '2026-04-02T09:30:00.000Z');
INSERT INTO users (id, email, display_name, password_hash, role_id, status, email_verified, last_login_at, created_at, updated_at) VALUES ('usr_admin', 'moderator@myvault.local', 'Lan Moderator', '$argon2id$v=19$m=19456,t=3,p=1$colS2iNc0GwTVPH1vl/Ruw$y+/DKa0jlkHEhQegtl4F9F9tJY6cJKN3kzx0CnNBuWY', 'role_admin', 'active', 1, '2026-05-10T07:45:00.000Z', '2026-04-04T09:30:00.000Z', '2026-04-04T09:30:00.000Z');
INSERT INTO vaults (id, user_id, kdf_iterations, kdf_salt_auth, kdf_salt_kek, wrapped_key, wrapped_key_iv, key_version, created_at, updated_at) VALUES ('vault_usr_admin', 'usr_admin', 310000, '2XbCZPkH2Wbrjsz0m3bXfg==', 'CTpovjSav/XCgG+kpKQcww==', 'V3wi4qEfDaO9eELpssWJIK0b8gO4hTz/k35bio8BmE3VKeqbh78yn9K22wWoI9Ot', '28+UYw5Eb7up+QCG', 1, '2026-04-04T09:30:00.000Z', '2026-04-04T09:30:00.000Z');
INSERT INTO recovery_records (id, user_id, wrapped_key, wrapped_key_iv, kdf_salt, kdf_iterations, verifier_hash, key_version, created_at) VALUES ('rec_usr_admin', 'usr_admin', 'wzLtPdjXwr3oXJyvqjn9bgzoHI+bVEi3V1IUwjsE3DoVe58yTs9YecvK2pcPcq2n', 'enjHf8zvv8Jt7wVr', '69+VPxBw2kaxOZCNemrjDg==', 310000, '142f59b1934e71333f14d3ce5f2a4a9521fc29387beed6f0a194d42e7d086ba1', 1, '2026-04-04T09:30:00.000Z');
INSERT INTO subscriptions (id, user_id, plan_id, status, started_at) VALUES ('sub_usr_admin', 'usr_admin', 'plan_pro', 'active', '2026-04-04T09:30:00.000Z');
INSERT INTO user_quotas (user_id, plan_id, storage_used_bytes, storage_limit_bytes, file_count, share_count, updated_at) VALUES ('usr_admin', 'plan_pro', 0, 10737418240, 0, 0, '2026-04-04T09:30:00.000Z');
INSERT INTO user_settings (user_id, language, theme, session_timeout_minutes, auto_lock_seconds, notifications_enabled) VALUES ('usr_admin', 'en', 'light', 15, 300, 1);
INSERT INTO devices (id, user_id, name, platform, fingerprint_hash, trust_level, last_seen_at, created_at) VALUES ('dev_usr_admin', 'usr_admin', 'Chrome on Linux', 'web', 'd1223c36ff2b14d95adccbc8d1822df8dc18458034821508fdde19d2e3e409e5', 'trusted', '2026-05-10T07:45:00.000Z', '2026-04-04T09:30:00.000Z');
INSERT INTO users (id, email, display_name, password_hash, role_id, status, email_verified, last_login_at, created_at, updated_at) VALUES ('usr_demo', 'demo@myvault.local', 'Demo User', '$argon2id$v=19$m=19456,t=3,p=1$FjfIdC8bAmQb7y6tPiFrAw$S3oiuUZIAbg4x1GIRzB0XIsPXBvslHPfPaZMEyzy8YY', 'role_user', 'active', 1, '2026-05-10T07:45:00.000Z', '2026-04-06T09:30:00.000Z', '2026-04-06T09:30:00.000Z');
INSERT INTO vaults (id, user_id, kdf_iterations, kdf_salt_auth, kdf_salt_kek, wrapped_key, wrapped_key_iv, key_version, created_at, updated_at) VALUES ('vault_usr_demo', 'usr_demo', 310000, 'CwkiCBXOobzMkCgFe2wsBg==', 'ChIs3OnWo/SkiSoLIU8fjQ==', '6K+OUqwwnjruRhhxx6fddaERBo/V/7vCz2PHpRurWVd+DsqHS2qByTpBMZksW3wG', 'lWQhb2vYsnpJb9QW', 1, '2026-04-06T09:30:00.000Z', '2026-04-06T09:30:00.000Z');
INSERT INTO recovery_records (id, user_id, wrapped_key, wrapped_key_iv, kdf_salt, kdf_iterations, verifier_hash, key_version, created_at) VALUES ('rec_usr_demo', 'usr_demo', '9pUh2aaa5HSod2NFISPTJGKLkzaBuYZtlpecVZBtOb93UxWiYT5ccFz/Vc37Wz+G', 'EwP9Kzk+3qki6XkM', 'd9nCM7qg6Ew/qyTOx2n5wQ==', 310000, '375d22c1042a69d5eab0275a0f49ceb99def09f4840ff0588b1ab4fe9d01329b', 1, '2026-04-06T09:30:00.000Z');
INSERT INTO subscriptions (id, user_id, plan_id, status, started_at) VALUES ('sub_usr_demo', 'usr_demo', 'plan_free', 'active', '2026-04-06T09:30:00.000Z');
INSERT INTO user_quotas (user_id, plan_id, storage_used_bytes, storage_limit_bytes, file_count, share_count, updated_at) VALUES ('usr_demo', 'plan_free', 0, 104857600, 0, 0, '2026-04-06T09:30:00.000Z');
INSERT INTO user_settings (user_id, language, theme, session_timeout_minutes, auto_lock_seconds, notifications_enabled) VALUES ('usr_demo', 'en', 'light', 15, 300, 1);
INSERT INTO devices (id, user_id, name, platform, fingerprint_hash, trust_level, last_seen_at, created_at) VALUES ('dev_usr_demo', 'usr_demo', 'Chrome on Linux', 'web', '8278b74f9b7edcd9c1a40368586040550b51bb3579bbb2e1a6f4b8e03c145b12', 'trusted', '2026-05-10T07:45:00.000Z', '2026-04-06T09:30:00.000Z');
INSERT INTO users (id, email, display_name, password_hash, role_id, status, email_verified, last_login_at, created_at, updated_at) VALUES ('usr_alice', 'alice@myvault.local', 'Alice Nguyen', '$argon2id$v=19$m=19456,t=3,p=1$VUIV/jiF1F52Q6VaPh0YOQ$Swk15JIIMSRcW2ObBShyvqn+5Z3iil6QQsyTxvb6Vz8', 'role_user', 'active', 1, '2026-05-10T07:45:00.000Z', '2026-04-08T09:30:00.000Z', '2026-04-08T09:30:00.000Z');
INSERT INTO vaults (id, user_id, kdf_iterations, kdf_salt_auth, kdf_salt_kek, wrapped_key, wrapped_key_iv, key_version, created_at, updated_at) VALUES ('vault_usr_alice', 'usr_alice', 310000, 'kveEB256cktsOC2/7js2Wg==', 'QmNoxNfux1PWtGGa8WxhHQ==', 'FyIszGXT7n34pYX1KvB3Xf14UBj08OnP9ALReq8kvNd+yzHj4DixlpTSoRuW0JWs', 'PqiaerZVO7yWp86u', 1, '2026-04-08T09:30:00.000Z', '2026-04-08T09:30:00.000Z');
INSERT INTO recovery_records (id, user_id, wrapped_key, wrapped_key_iv, kdf_salt, kdf_iterations, verifier_hash, key_version, created_at) VALUES ('rec_usr_alice', 'usr_alice', 'sHGK+mnSi//xAYcTAYqBptQ6ud6NBQ0zXY3uJZ3/P80mockQcXmcGu+GK6LJZTZc', 'xeAIMh0+gG3nUJZv', 'wsT0W/SAPQXFP9KHrCwBCQ==', 310000, '3172452a4bae8da75d22fb5bedbd6e709f3bb17b6c16c396d861ac95c6539fb1', 1, '2026-04-08T09:30:00.000Z');
INSERT INTO subscriptions (id, user_id, plan_id, status, started_at) VALUES ('sub_usr_alice', 'usr_alice', 'plan_pro', 'active', '2026-04-08T09:30:00.000Z');
INSERT INTO user_quotas (user_id, plan_id, storage_used_bytes, storage_limit_bytes, file_count, share_count, updated_at) VALUES ('usr_alice', 'plan_pro', 0, 10737418240, 0, 0, '2026-04-08T09:30:00.000Z');
INSERT INTO user_settings (user_id, language, theme, session_timeout_minutes, auto_lock_seconds, notifications_enabled) VALUES ('usr_alice', 'en', 'light', 15, 300, 1);
INSERT INTO devices (id, user_id, name, platform, fingerprint_hash, trust_level, last_seen_at, created_at) VALUES ('dev_usr_alice', 'usr_alice', 'Chrome on Linux', 'web', '68386f4d40bb5bf3d773846cc82062fdde6c76ab7504d1a452a0daddc0e187b1', 'trusted', '2026-05-10T07:45:00.000Z', '2026-04-08T09:30:00.000Z');
INSERT INTO users (id, email, display_name, password_hash, role_id, status, email_verified, last_login_at, created_at, updated_at) VALUES ('usr_suspended', 'suspended@myvault.local', 'Suspended User', '$argon2id$v=19$m=19456,t=3,p=1$xkDYBuLLJWpjn32kqo8WeA$W93p4S1+edrbGjevQJXFsmO1wBodRjgJirFavUeP63o', 'role_user', 'suspended', 1, NULL, '2026-04-10T09:30:00.000Z', '2026-04-10T09:30:00.000Z');
INSERT INTO vaults (id, user_id, kdf_iterations, kdf_salt_auth, kdf_salt_kek, wrapped_key, wrapped_key_iv, key_version, created_at, updated_at) VALUES ('vault_usr_suspended', 'usr_suspended', 310000, 'AlmNwLvDOiGkI7eWdGkrYg==', 'ajbp0O/LLYMSA0a3NtlFjw==', '9Gvpcs37okMsovat1VjHgGmEDTqMKY1SFf0ixo7g7kHIkOrN9Ipju+A9E1fIi6rU', '2E7zUqkP8xGo8A5f', 1, '2026-04-10T09:30:00.000Z', '2026-04-10T09:30:00.000Z');
INSERT INTO recovery_records (id, user_id, wrapped_key, wrapped_key_iv, kdf_salt, kdf_iterations, verifier_hash, key_version, created_at) VALUES ('rec_usr_suspended', 'usr_suspended', 'UgDmDROgH9oOAf0bD9CF82PYD3JzOpmSGj/i+xd7Up6d2wmm2AqCmqpSdbwiOs4S', 'zncHvhVT8BGsudTe', 't0h42UVR+FpxYZAPzEwLgw==', 310000, '01f3636ad903e47ca9f8eadfb3b2dbbe8e389823212aeea95fac5233de1d8744', 1, '2026-04-10T09:30:00.000Z');
INSERT INTO subscriptions (id, user_id, plan_id, status, started_at) VALUES ('sub_usr_suspended', 'usr_suspended', 'plan_free', 'active', '2026-04-10T09:30:00.000Z');
INSERT INTO user_quotas (user_id, plan_id, storage_used_bytes, storage_limit_bytes, file_count, share_count, updated_at) VALUES ('usr_suspended', 'plan_free', 0, 104857600, 0, 0, '2026-04-10T09:30:00.000Z');
INSERT INTO user_settings (user_id, language, theme, session_timeout_minutes, auto_lock_seconds, notifications_enabled) VALUES ('usr_suspended', 'en', 'light', 15, 300, 1);

-- 5) Demo library for demo@myvault.local (names/payloads encrypted with the demo vault key).
INSERT INTO folders (id, user_id, parent_id, name_cipher, name_iv, is_starred, created_at, updated_at) VALUES ('folder_demo_work', 'usr_demo', NULL, 'faBJwXbWLXg/2bfjYI6a2iTI854=', 'BTL+KiHSSNCNUJM4', 1, '2026-05-02T10:00:00.000Z', '2026-05-02T10:00:00.000Z');
INSERT INTO folders (id, user_id, parent_id, name_cipher, name_iv, is_starred, created_at, updated_at) VALUES ('folder_demo_personal', 'usr_demo', NULL, 'yTv/aURmPF6CxEwmOx4UQpb41Mpz7JE8', 'lacYorHcTcKGZ/8r', 0, '2026-05-02T10:00:00.000Z', '2026-05-02T10:00:00.000Z');
INSERT INTO encrypted_files (id, user_id, folder_id, name_cipher, name_iv, mime_type, size_bytes, original_size_bytes, r2_key, content_iv, checksum, key_version, is_starred, status, created_at, updated_at) VALUES ('file_demo_passport', 'usr_demo', 'folder_demo_work', 'G52HV4wvDmVD+/4NUZYrsTgax5/g9DO0fcB5SCT9fQje', 'HrsXXi37UJ4e3dhD', 'application/pdf', 1258291, 1220000, 'demo/usr_demo/file_demo_passport', 'NES+ceQhBzfdEkje', NULL, 1, 1, 'active', '2026-05-03T08:20:00.000Z', '2026-05-03T08:20:00.000Z');
INSERT INTO encrypted_files (id, user_id, folder_id, name_cipher, name_iv, mime_type, size_bytes, original_size_bytes, r2_key, content_iv, checksum, key_version, is_starred, status, created_at, updated_at) VALUES ('file_demo_plan', 'usr_demo', 'folder_demo_work', 'fJODw6Pp/IeHvx08mntpZ15nwiQysFJaZ7/xrrlcCcYQ6sqo', 'b/FCYXcsVg54aBm+', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 548112, 540000, 'demo/usr_demo/file_demo_plan', 'VLIH2YtebJ1Qpyj4', NULL, 1, 0, 'active', '2026-05-04T08:20:00.000Z', '2026-05-04T08:20:00.000Z');
INSERT INTO encrypted_files (id, user_id, folder_id, name_cipher, name_iv, mime_type, size_bytes, original_size_bytes, r2_key, content_iv, checksum, key_version, is_starred, status, created_at, updated_at) VALUES ('file_demo_notes', 'usr_demo', 'folder_demo_personal', 'BFzmehBMlEck+97SSFfse/C6nArCX/BtQuhysZktdMKO5g==', 'xZ0mZIZvrKT/UVM4', 'text/plain', 2048, 1800, 'demo/usr_demo/file_demo_notes', '2RCT0AxVrJ+alKgt', NULL, 1, 0, 'active', '2026-05-05T08:20:00.000Z', '2026-05-05T08:20:00.000Z');
INSERT INTO encrypted_files (id, user_id, folder_id, name_cipher, name_iv, mime_type, size_bytes, original_size_bytes, r2_key, content_iv, checksum, key_version, is_starred, status, created_at, updated_at) VALUES ('file_demo_photo', 'usr_demo', 'folder_demo_personal', 'vHDqdlxmW9233R3tRHd1rg9pH8l/ip9a/pslZhcVxJA=', 'rb6KcOK12WDdUzH2', 'image/jpeg', 3884032, 3800000, 'demo/usr_demo/file_demo_photo', 'BhdhSR43ji9XrUfJ', NULL, 1, 1, 'active', '2026-05-06T08:20:00.000Z', '2026-05-06T08:20:00.000Z');
INSERT INTO vault_items (id, user_id, item_type, category, ciphertext, iv, key_version, created_at, updated_at) VALUES ('item_demo_github', 'usr_demo', 'password', 'work', '5d8zxiXApk9NADzE7bhGt6VN599qAORxk8iwzfC0d+kV0edbWXdtH86S3QMb/amqIAGVencLuZTz/1y+JaoyZdHytmWOZeip0P70as21lQtlt2nHCxgGVQgZ42rWp5+rmDOsUURWfYIFZVOWqASmIha+9+JD8Z/Ix3GHx3yBGu3O68eUoYP+OvRsZwNMKOT6D2WuUy27Xw==', 'CL02vJ977Xo8FrIR', 1, '2026-05-05T06:05:00.000Z', '2026-05-05T06:05:00.000Z');
INSERT INTO vault_items (id, user_id, item_type, category, ciphertext, iv, key_version, created_at, updated_at) VALUES ('item_demo_gmail', 'usr_demo', 'password', 'personal', 'jRiezLMRm+kFp9sexyEkdcxvXSLgnpJyhv2HUIQ5816IWJSiAAA7FsXOSySb5OP3fdy0tgATo6S2e4A7n6P9ZNLVrgPwD9TYs4/vhygBOpGxWtHnHcuOJGk4yoEU6lORj8yY4062EH2rooq7owWg90uCaT9F8K0eq6D+P0SDjQFN7qnWsFBeUFvxrh8pnNHdGnenbRfG/99DD6ERLbK0eeJJzaBDeDHHlAKZgQ==', 'kJM1Y0UUzQ/6If/e', 1, '2026-05-05T06:06:00.000Z', '2026-05-05T06:06:00.000Z');
INSERT INTO vault_items (id, user_id, item_type, category, ciphertext, iv, key_version, created_at, updated_at) VALUES ('item_demo_wifi', 'usr_demo', 'note', 'personal', '6ygbzNtsqb4kyT/CEbE26B7c98z+JmnC56/SF2f++vXqMiuQoB3yMV+w6Rhj7M87Vo+aIOowJL7oJTmQ2prBI87crR0izP3fntDdTg+Y5TGBN9ruvOlqeIouGUszHQz2uSJorxr2D1STh0ejlT3cRYtnCtMbeambiSDkOwsr', 'gLAYsjgDlKb0pHyC', 1, '2026-05-05T06:07:00.000Z', '2026-05-05T06:07:00.000Z');
INSERT INTO vault_items (id, user_id, item_type, category, ciphertext, iv, key_version, created_at, updated_at) VALUES ('item_demo_aws', 'usr_demo', 'totp', 'work', 'FVDUuD5f/Kxm5FCqa1GXUa+ZS9VLHTB8VshobUabjfO/gEHLHSB5BdprkfcSVbVe5gp5b9My5XlSPe3SzuYx+YarsBsxOjbLl1N0maHn5qmSVo+IZcExXLAlwfXCfbKX+AdcWbLoUNjrmrtCP9oIukHJeAfARTZYR7HGroJOKmRdr61zOgwXudZjtRSEbsYq8EnrYtU=', 'yg7oBhk4WRl1osJR', 1, '2026-05-05T06:08:00.000Z', '2026-05-05T06:08:00.000Z');
INSERT INTO vault_items (id, user_id, item_type, category, ciphertext, iv, key_version, created_at, updated_at) VALUES ('item_demo_card', 'usr_demo', 'generic', 'finance', 'NPaUO7fxta4CSotsNa1iWFbxcvIiLYpkbSjGSa8wF/DN1kUqjbdrN6UcF0zB8jRBcOr+wTHM8a87E0vbWs9aqWdVyqIUBlYOak4V1wUMWzAz+KGuvWZRR61vA9n7hl0Oqv2UaVlNv4XwBd4B6o88BJA9gAmaXazfWYn6', 'uzncqZitIJJiFuYw', 1, '2026-05-05T06:09:00.000Z', '2026-05-05T06:09:00.000Z');

-- 6) Shares: one open link (key in URL fragment) and one password-protected link.
INSERT INTO shares (id, owner_id, file_id, token_hash, permission, name_cipher, name_iv, wrapped_file_key, wrapped_file_key_iv, kdf_salt, kdf_iterations, is_password_protected, expires_at, max_downloads, download_count, created_at, updated_at) VALUES ('share_demo_open', 'usr_demo', 'file_demo_notes', 'ce70acef9072763a8ba789958d5916f917c02a83606bd71d56f0832e9011a3cd', 'download', 'NQJVr2VED01Syxfvw3zVty1wziP0XIgKAizjExiGXrkurw==', 'Vv9ifa0QLBeG+ev2', '6lpT+6561kppvkSDm6t5TA/hUqDeG/Tl91MjhOZJH7lkM1eT0pT3oILK8WX11Lb8', 'qcuoBS+KhQ7lTEjA', NULL, NULL, 0, '2027-01-04T14:43:13.838Z', 5, 1, '2026-05-09T11:00:00.000Z', '2026-05-09T11:00:00.000Z');
INSERT INTO shares (id, owner_id, file_id, token_hash, permission, name_cipher, name_iv, wrapped_file_key, wrapped_file_key_iv, kdf_salt, kdf_iterations, is_password_protected, expires_at, max_downloads, download_count, created_at, updated_at) VALUES ('share_demo_locked', 'usr_demo', 'file_demo_passport', 'f1292933a10f48d83797477e03f295824151ca41db78aaf8a4288902e78b5ff4', 'view', 'DKyga/Wh22RS8gAtQoOda/vjnh5v+UlZlQ/ZOHd3quAg', '/ZbXsYxJaY85W8Ok', 'xj2whbnmVuol8UKqVQIiZeQteAFGNiAEOYHGwkWb3syCM+hnpElNfmii7Xz4CVjk', 'NjAVob1njnI+WOrm', '/WO4BbMoiKggoCyd/yV8bg==', 310000, 1, NULL, NULL, 0, '2026-05-09T11:00:00.000Z', '2026-05-09T11:00:00.000Z');
INSERT INTO share_access_logs (id, share_id, action, ip_hash, user_agent, created_at) VALUES ('sal_0001', 'share_demo_open', 'metadata', '1e2038d106729a9c504aef93bebd13298943465048f929f3866a72f1c28965c6', 'Mozilla/5.0 (demo)', '2026-05-10T08:05:00.000Z');
INSERT INTO share_access_logs (id, share_id, action, ip_hash, user_agent, created_at) VALUES ('sal_0002', 'share_demo_open', 'download', '1e2038d106729a9c504aef93bebd13298943465048f929f3866a72f1c28965c6', 'Mozilla/5.0 (demo)', '2026-05-10T08:06:00.000Z');

-- 7) Quota counters for the seeded library.
UPDATE user_quotas SET storage_used_bytes = 5692483, file_count = 4, share_count = 2, updated_at = '2026-05-09T11:00:00.000Z' WHERE user_id = 'usr_demo';

-- 8) Audit trail samples (append-only afterwards).
INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, target_type, target_id, ip_hash, user_agent, metadata, created_at) VALUES ('audit_0001', 'usr_super_admin', 'admin@myvault.local', 'super_admin', 'auth.register', 'user', 'usr_super_admin', '58119651ceac77f827da487ea00bb36eedb9b89458ceb41527075037914d2df5', 'Mozilla/5.0 (demo)', '{"ipHash":"58119651ceac77f827da487ea00bb36eedb9b89458ceb41527075037914d2df5"}', '2026-12-03T14:43:13.838Z');
INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, target_type, target_id, ip_hash, user_agent, metadata, created_at) VALUES ('audit_0002', 'usr_demo', 'demo@myvault.local', 'user', 'auth.register', 'user', 'usr_demo', '2653fec12976b84452c3879e696d49257ec93f53b04d1f14f8736c8bd264841d', 'Mozilla/5.0 (demo)', '{"ipHash":"2653fec12976b84452c3879e696d49257ec93f53b04d1f14f8736c8bd264841d"}', '2026-12-04T02:43:13.838Z');
INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, target_type, target_id, ip_hash, user_agent, metadata, created_at) VALUES ('audit_0003', 'usr_demo', 'demo@myvault.local', 'user', 'auth.login', 'session', NULL, NULL, 'Mozilla/5.0 (demo)', '{"method":"authHash"}', '2026-12-05T11:43:13.838Z');
INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, target_type, target_id, ip_hash, user_agent, metadata, created_at) VALUES ('audit_0004', 'usr_demo', 'demo@myvault.local', 'user', 'file.upload', 'file', 'file_demo_photo', NULL, 'Mozilla/5.0 (demo)', '{"sizeBytes":3884032}', '2026-12-05T12:43:13.838Z');
INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, target_type, target_id, ip_hash, user_agent, metadata, created_at) VALUES ('audit_0005', 'usr_demo', 'demo@myvault.local', 'user', 'share.create', 'share', 'share_demo_open', NULL, 'Mozilla/5.0 (demo)', '{"permission":"download"}', '2026-12-05T13:13:13.838Z');
INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, target_type, target_id, ip_hash, user_agent, metadata, created_at) VALUES ('audit_0006', 'usr_super_admin', 'admin@myvault.local', 'super_admin', 'admin.user_role', 'user', 'usr_admin', NULL, 'Mozilla/5.0 (demo)', '{"from":"user","to":"admin"}', '2026-12-05T13:43:13.838Z');
INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, target_type, target_id, ip_hash, user_agent, metadata, created_at) VALUES ('audit_0007', NULL, NULL, NULL, 'auth.login_failed', 'user', 'usr_suspended', NULL, 'Mozilla/5.0 (demo)', '{"reason":"account_suspended"}', '2026-12-05T13:58:13.838Z');
INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, target_type, target_id, ip_hash, user_agent, metadata, created_at) VALUES ('audit_0008', 'usr_super_admin', 'admin@myvault.local', 'super_admin', 'admin.user_status', 'user', 'usr_suspended', NULL, 'Mozilla/5.0 (demo)', '{"from":"active","to":"suspended"}', '2026-12-05T14:13:13.838Z');

-- 9) Restore append-only audit guards.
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

/*
Demo credentials — development only, never use in production.
  admin@myvault.local | master password: SuperAdmin!2026 | recovery key: MYVAULT-ZKYfGgX5m5cqNSoKvPvcjrt7NX0
  moderator@myvault.local | master password: Moderator!2026 | recovery key: MYVAULT-hYmB3X4mZi54OS7SHdtd5OLguAk
  demo@myvault.local | master password: DemoUser!2026 | recovery key: MYVAULT-yD5_SWbd4Tle7UONP_g38hlYnMg
  alice@myvault.local | master password: AliceVault!2026 | recovery key: MYVAULT-a9k_y8h2W3jSE_UvaKU7onV6cuo
  suspended@myvault.local | master password: Suspended!2026 | recovery key: MYVAULT-BRP7ZsQh955G9gH4TnnYBIJYZng
  Public share (open):     /s/DemoOpenShareToken2026AAAA1111BBBB#k=nxUhP0JOCYfasX3boLt3noJQLvgRiw2oXL5plSoRf9Q
  Public share (password): /s/DemoPassShareToken2026CCCC2222DDDD  password: ShareDemo!2026
  Seeded R2 objects are metadata-only placeholders: downloads return 404 until you upload real ciphertext.
*/
