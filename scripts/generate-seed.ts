#!/usr/bin/env node
/**
 * Generates database/seed.sql with demo accounts and E2EE-consistent demo data.
 *
 * Run: node scripts/generate-seed.ts
 * The generated seed is idempotent: it clears demo tables first (audit triggers are
 * temporarily dropped because audit_logs is append-only by design).
 *
 * Every demo user shares the same flow as the browser client:
 *   authHash = PBKDF2-SHA256(masterPassword, saltAuth, 310000)      -> stored as Argon2id(authHash)
 *   KEK      = PBKDF2-SHA256(masterPassword, saltKek, 310000)       -> AES-GCM wraps the vault key
 *   vaultKey = 32 random bytes, also wrapped by the recovery key
 */
import { writeFileSync } from 'node:fs'
import { argon2id } from 'hash-wasm'
import { ARGON2_DEFAULTS, KDF_DEFAULTS, ROLE_PERMISSIONS } from '../shared/constants.ts'

const enc = new TextEncoder()
const now = new Date().toISOString()
const b64 = (data) => Buffer.from(data instanceof Uint8Array ? data : new Uint8Array(data)).toString('base64')
const b64url = (data) => Buffer.from(data).toString('base64url')
const randomBytes = (length) => crypto.getRandomValues(new Uint8Array(length))
const q = (value) => (value === null || value === undefined ? 'NULL' : `'${String(value).replace(/'/g, "''")}'`)
const num = (value) => (value === null || value === undefined ? 'NULL' : String(value))
const iso = (value) => q(new Date(value).toISOString())

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', typeof value === 'string' ? enc.encode(value) : value)
  return Buffer.from(digest).toString('hex')
}

async function deriveAesKey(password, salt, iterations = KDF_DEFAULTS.iterations) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

async function aesEncrypt(key, plaintext) {
  const iv = randomBytes(12)
  const data = typeof plaintext === 'string' ? enc.encode(plaintext) : plaintext
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data)
  return { ciphertext: b64(ciphertext), iv: b64(iv) }
}

async function authHashFor(masterPassword, saltAuth) {
  const base = await crypto.subtle.importKey('raw', enc.encode(masterPassword), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltAuth, iterations: KDF_DEFAULTS.iterations, hash: 'SHA-256' },
    base,
    KDF_DEFAULTS.keyLength * 8,
  )
  return b64(bits)
}

async function argon2Hash(authHash) {
  return argon2id({
    password: authHash,
    salt: randomBytes(16),
    parallelism: ARGON2_DEFAULTS.parallelism,
    iterations: ARGON2_DEFAULTS.iterations,
    memorySize: ARGON2_DEFAULTS.memorySizeKiB,
    hashLength: ARGON2_DEFAULTS.hashLength,
    outputType: 'encoded',
  })
}

const lines = []
const write = (sql) => lines.push(sql)

const ROLES = [
  ['role_super_admin', 'super_admin', 'Super Admin', 'Full control over users, roles, quotas and system settings.'],
  ['role_admin', 'admin', 'Admin', 'Manage users, quotas and review audit logs. Cannot read encrypted data.'],
  ['role_user', 'user', 'User', 'Standard vault owner. Access is limited to their own data.'],
]

const PERMISSION_DESCRIPTIONS = {
  'users.read': 'List and inspect user profiles',
  'users.write': 'Edit user profiles and account status',
  'users.delete': 'Soft-delete accounts',
  'roles.read': 'Read roles and role permissions',
  'roles.write': 'Change role permission matrix',
  'plans.read': 'Read storage plans',
  'plans.write': 'Create or update storage plans',
  'quotas.read': 'Inspect storage quotas',
  'quotas.write': 'Override user quotas and plan assignment',
  'sessions.read': 'List active sessions and devices',
  'sessions.revoke': 'Revoke sessions and devices',
  'audit.read': 'Read the append-only audit trail',
  'system_settings.read': 'Read system settings',
  'system_settings.write': 'Change system settings',
  'files.metadata.read': 'Read file metadata (never ciphertext)',
}

const PLANS = [
  {
    id: 'plan_free',
    slug: 'free',
    name: 'Free',
    storage: 100 * 1024 * 1024,
    maxFile: 25 * 1024 * 1024,
    maxShares: 20,
    price: 0,
    sort: 0,
  },
  {
    id: 'plan_pro',
    slug: 'pro',
    name: 'Pro',
    storage: 10 * 1024 * 1024 * 1024,
    maxFile: 200 * 1024 * 1024,
    maxShares: 200,
    price: 499,
    sort: 1,
  },
  {
    id: 'plan_business',
    slug: 'business',
    name: 'Business',
    storage: 100 * 1024 * 1024 * 1024,
    maxFile: 200 * 1024 * 1024,
    maxShares: 1000,
    price: 1999,
    sort: 2,
  },
]

const SYSTEM_SETTINGS = [
  ['allow_registration', 'true', 'Allow new users to create a vault'],
  ['turnstile_required', 'false', 'Require Cloudflare Turnstile on register/login/recovery'],
  ['share_link_base', 'https://myvault.pages.dev', 'Public base URL used when displaying share links'],
  ['max_login_attempts', '5', 'Failed logins before the account is temporarily locked'],
  ['lockout_minutes', '15', 'Lockout duration in minutes'],
  ['maintenance_mode', 'false', 'Reject API traffic with 503 when true'],
]

/** Demo accounts. The master password is only used to generate real client-side crypto material. */
const DEMO_USERS = [
  {
    id: 'usr_super_admin',
    email: 'admin@myvault.local',
    displayName: 'Minh Admin',
    roleId: 'role_super_admin',
    role: 'super_admin',
    planId: 'plan_business',
    status: 'active',
    password: 'SuperAdmin!2026',
  },
  {
    id: 'usr_admin',
    email: 'moderator@myvault.local',
    displayName: 'Lan Moderator',
    roleId: 'role_admin',
    role: 'admin',
    planId: 'plan_pro',
    status: 'active',
    password: 'Moderator!2026',
  },
  {
    id: 'usr_demo',
    email: 'demo@myvault.local',
    displayName: 'Demo User',
    roleId: 'role_user',
    role: 'user',
    planId: 'plan_free',
    status: 'active',
    password: 'DemoUser!2026',
  },
  {
    id: 'usr_alice',
    email: 'alice@myvault.local',
    displayName: 'Alice Nguyen',
    roleId: 'role_user',
    role: 'user',
    planId: 'plan_pro',
    status: 'active',
    password: 'AliceVault!2026',
  },
  {
    id: 'usr_suspended',
    email: 'suspended@myvault.local',
    displayName: 'Suspended User',
    roleId: 'role_user',
    role: 'user',
    planId: 'plan_free',
    status: 'suspended',
    password: 'Suspended!2026',
  },
]

const DEMO_SHARE_PASSWORD = 'ShareDemo!2026'

async function main() {
  write('-- MyVault demo seed — GENERATED FILE, do not edit by hand.')
  write('-- Regenerate with: node scripts/generate-seed.ts')
  write('-- Demo master passwords and share links are listed at the bottom of this file.')
  write('PRAGMA foreign_keys = ON;')
  write('')

  write('-- 1) Reset demo data. audit_logs is append-only, so its guards are dropped temporarily.')
  write('DROP TRIGGER IF EXISTS trg_audit_logs_no_update;')
  write('DROP TRIGGER IF EXISTS trg_audit_logs_no_delete;')
  const resetTables = [
    'qr_history',
    'share_access_logs',
    'shares',
    'vault_items',
    'encrypted_files',
    'folders',
    'user_settings',
    'user_quotas',
    'subscriptions',
    'sessions',
    'devices',
    'auth_tokens',
    'recovery_records',
    'vaults',
    'audit_logs',
    'users',
    'system_settings',
    'rate_limits',
    'plans',
    'role_permissions',
    'permissions',
    'roles',
  ]
  for (const table of resetTables) write(`DELETE FROM ${table};`)
  write('')

  write('-- 2) RBAC catalogue (mirrors shared/constants.ts).')
  for (const [id, slug, name, description] of ROLES) {
    write(`INSERT INTO roles (id, slug, name, description, is_system) VALUES (${q(id)}, ${q(slug)}, ${q(name)}, ${q(description)}, 1);`)
  }
  const permissionSlugs = Object.keys(PERMISSION_DESCRIPTIONS)
  for (const slug of permissionSlugs) {
    const id = `perm_${slug.replace(/\./g, '_')}`
    write(`INSERT INTO permissions (id, slug, description) VALUES (${q(id)}, ${q(slug)}, ${q(PERMISSION_DESCRIPTIONS[slug])});`)
  }
  for (const [roleSlug, granted] of Object.entries(ROLE_PERMISSIONS)) {
    for (const slug of granted) {
      write(
        `INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.slug = ${q(roleSlug)} AND p.slug = ${q(slug)};`,
      )
    }
  }
  write('')

  write('-- 3) Plans and system settings.')
  for (const plan of PLANS) {
    write(
      `INSERT INTO plans (id, slug, name, storage_limit_bytes, max_file_size_bytes, max_shares, price_cents, currency, is_active, sort_order, created_at, updated_at) VALUES (${q(plan.id)}, ${q(plan.slug)}, ${q(plan.name)}, ${num(plan.storage)}, ${num(plan.maxFile)}, ${num(plan.maxShares)}, ${num(plan.price)}, 'USD', 1, ${num(plan.sort)}, ${iso(now)}, ${iso(now)});`,
    )
  }
  for (const [key, value, description] of SYSTEM_SETTINGS) {
    write(
      `INSERT INTO system_settings (key, value, description, updated_at) VALUES (${q(key)}, ${q(value)}, ${q(description)}, ${iso(now)});`,
    )
  }
  write('-- 4) Users + E2EE key material. password_hash = Argon2id(clientAuthHash).')
  const planById = new Map(PLANS.map((plan) => [plan.id, plan]))
  const vaultKeys = new Map()
  const credentials = []

  for (const [index, user] of DEMO_USERS.entries()) {
    const created = new Date(Date.UTC(2026, 3, 2 + index * 2, 9, 30, 0)).toISOString()
    const lastLogin = user.status === 'active' ? new Date(Date.UTC(2026, 4, 10, 7, 45, 0)).toISOString() : null
    const plan = planById.get(user.planId)

    const saltAuth = randomBytes(16)
    const saltKek = randomBytes(16)
    const authHash = await authHashFor(user.password, saltAuth)
    const passwordHash = await argon2Hash(authHash)
    const kek = await deriveAesKey(user.password, saltKek)
    const vaultKeyRaw = randomBytes(32)
    const vaultKey = await crypto.subtle.importKey('raw', vaultKeyRaw, 'AES-GCM', false, ['encrypt', 'decrypt'])
    const vaultWrap = await aesEncrypt(kek, vaultKeyRaw)

    const recoveryKey = `MYVAULT-${b64url(randomBytes(20))}`
    const recoveryVerifier = await sha256Hex(recoveryKey)
    const recoverySalt = randomBytes(16)
    const recoveryKek = await deriveAesKey(recoveryKey, recoverySalt)
    const recoveryWrap = await aesEncrypt(recoveryKek, vaultKeyRaw)

    vaultKeys.set(user.id, { vaultKey, vaultKeyRaw })
    credentials.push({ email: user.email, password: user.password, recoveryKey })

    write(
      `INSERT INTO users (id, email, display_name, password_hash, role_id, status, email_verified, last_login_at, created_at, updated_at) VALUES (${q(user.id)}, ${q(user.email)}, ${q(user.displayName)}, ${q(passwordHash)}, ${q(user.roleId)}, ${q(user.status)}, 1, ${lastLogin ? iso(lastLogin) : 'NULL'}, ${iso(created)}, ${iso(created)});`,
    )
    write(
      `INSERT INTO vaults (id, user_id, kdf_iterations, kdf_salt_auth, kdf_salt_kek, wrapped_key, wrapped_key_iv, key_version, created_at, updated_at) VALUES (${q(`vault_${user.id}`)}, ${q(user.id)}, ${num(KDF_DEFAULTS.iterations)}, ${q(b64(saltAuth))}, ${q(b64(saltKek))}, ${q(vaultWrap.ciphertext)}, ${q(vaultWrap.iv)}, 1, ${iso(created)}, ${iso(created)});`,
    )
    write(
      `INSERT INTO recovery_records (id, user_id, wrapped_key, wrapped_key_iv, kdf_salt, kdf_iterations, verifier_hash, key_version, created_at) VALUES (${q(`rec_${user.id}`)}, ${q(user.id)}, ${q(recoveryWrap.ciphertext)}, ${q(recoveryWrap.iv)}, ${q(b64(recoverySalt))}, ${num(KDF_DEFAULTS.iterations)}, ${q(recoveryVerifier)}, 1, ${iso(created)});`,
    )
    write(
      `INSERT INTO subscriptions (id, user_id, plan_id, status, started_at) VALUES (${q(`sub_${user.id}`)}, ${q(user.id)}, ${q(user.planId)}, 'active', ${iso(created)});`,
    )
    write(
      `INSERT INTO user_quotas (user_id, plan_id, storage_used_bytes, storage_limit_bytes, file_count, share_count, updated_at) VALUES (${q(user.id)}, ${q(user.planId)}, 0, ${num(plan.storage)}, 0, 0, ${iso(created)});`,
    )
    write(
      `INSERT INTO user_settings (user_id, language, theme, session_timeout_minutes, auto_lock_seconds, notifications_enabled) VALUES (${q(user.id)}, 'en', 'light', 15, 300, 1);`,
    )
    if (user.status === 'active') {
      write(
        `INSERT INTO devices (id, user_id, name, platform, fingerprint_hash, trust_level, last_seen_at, created_at) VALUES (${q(`dev_${user.id}`)}, ${q(user.id)}, 'Chrome on Linux', 'web', ${q(await sha256Hex(`demo-device-${user.id}`))}, 'trusted', ${iso(lastLogin)}, ${iso(created)});`,
      )
    }
  }
  write('')

  write('-- 5) Demo library for demo@myvault.local (names/payloads encrypted with the demo vault key).')
  const demoVault = vaultKeys.get('usr_demo')
  const demoFolderWork = await aesEncrypt(demoVault.vaultKey, 'Work')
  const demoFolderPersonal = await aesEncrypt(demoVault.vaultKey, 'Personal')
  const createdDemo = new Date(Date.UTC(2026, 4, 2, 10, 0, 0)).toISOString()

  write(
    `INSERT INTO folders (id, user_id, parent_id, name_cipher, name_iv, is_starred, created_at, updated_at) VALUES ('folder_demo_work', 'usr_demo', NULL, ${q(demoFolderWork.ciphertext)}, ${q(demoFolderWork.iv)}, 1, ${iso(createdDemo)}, ${iso(createdDemo)});`,
  )
  write(
    `INSERT INTO folders (id, user_id, parent_id, name_cipher, name_iv, is_starred, created_at, updated_at) VALUES ('folder_demo_personal', 'usr_demo', NULL, ${q(demoFolderPersonal.ciphertext)}, ${q(demoFolderPersonal.iv)}, 0, ${iso(createdDemo)}, ${iso(createdDemo)});`,
  )

  const demoFiles = [
    { id: 'file_demo_passport', folder: 'folder_demo_work', name: 'Passport-scan.pdf', mime: 'application/pdf', size: 1_258_291, original: 1_220_000, starred: 1 },
    { id: 'file_demo_plan', folder: 'folder_demo_work', name: 'Q3-project-plan.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 548_112, original: 540_000, starred: 0 },
    { id: 'file_demo_notes', folder: 'folder_demo_personal', name: 'Recovery-codes.txt', mime: 'text/plain', size: 2_048, original: 1_800, starred: 0 },
    { id: 'file_demo_photo', folder: 'folder_demo_personal', name: 'Team-offsite.jpg', mime: 'image/jpeg', size: 3_884_032, original: 3_800_000, starred: 1 },
  ]

  let demoStorage = 0
  for (const [index, file] of demoFiles.entries()) {
    const name = await aesEncrypt(demoVault.vaultKey, file.name)
    const contentIv = b64(randomBytes(12))
    const created = new Date(Date.UTC(2026, 4, 3 + index, 8, 20, 0)).toISOString()
    demoStorage += file.size
    write(
      `INSERT INTO encrypted_files (id, user_id, folder_id, name_cipher, name_iv, mime_type, size_bytes, original_size_bytes, r2_key, content_iv, checksum, key_version, is_starred, status, created_at, updated_at) VALUES (${q(file.id)}, 'usr_demo', ${q(file.folder)}, ${q(name.ciphertext)}, ${q(name.iv)}, ${q(file.mime)}, ${num(file.size)}, ${num(file.original)}, ${q(`demo/usr_demo/${file.id}`)}, ${q(contentIv)}, NULL, 1, ${num(file.starred)}, 'active', ${iso(created)}, ${iso(created)});`,
    )
  }

  const demoItems = [
    { id: 'item_demo_github', type: 'password', category: 'work', payload: { title: 'GitHub', username: 'demo-user', password: 'Gh!Demo#2026', url: 'https://github.com', notes: '2FA enabled (TOTP item below).' } },
    { id: 'item_demo_gmail', type: 'password', category: 'personal', payload: { title: 'Gmail', username: 'demo@myvault.local', password: 'Mail!Demo#2026', url: 'https://mail.google.com', notes: 'Recovery codes in Recovery-codes.txt' } },
    { id: 'item_demo_wifi', type: 'note', category: 'personal', payload: { title: 'Guest Wi-Fi', body: 'SSID: MyVault-Guest\nPassword: welcome-2026\nRotate on the 1st of each month.' } },
    { id: 'item_demo_aws', type: 'totp', category: 'work', payload: { title: 'AWS root', secret: 'JBSWY3DPEHPK3PXP', issuer: 'Amazon Web Services', account: 'demo@myvault.local', digits: 6, period: 30 } },
    { id: 'item_demo_card', type: 'generic', category: 'finance', payload: { title: 'Visa debit', cardholder: 'DEMO USER', number: '4111 1111 1111 1111', expiry: '09/29', cvv: '123' } },
  ]
  for (const [index, item] of demoItems.entries()) {
    const payload = await aesEncrypt(demoVault.vaultKey, JSON.stringify(item.payload))
    const created = new Date(Date.UTC(2026, 4, 5, 6, 5 + index, 0)).toISOString()
    write(
      `INSERT INTO vault_items (id, user_id, item_type, category, ciphertext, iv, key_version, created_at, updated_at) VALUES (${q(item.id)}, 'usr_demo', ${q(item.type)}, ${q(item.category)}, ${q(payload.ciphertext)}, ${q(payload.iv)}, 1, ${iso(created)}, ${iso(created)});`,
    )
  }
  write('')

  write('-- 6) Shares: one open link (key in URL fragment) and one password-protected link.')
  const shareKeyRaw = randomBytes(32)
  const shareKey = await crypto.subtle.importKey('raw', shareKeyRaw, 'AES-GCM', false, ['encrypt'])
  const openWrap = await aesEncrypt(shareKey, demoVault.vaultKeyRaw)
  const shareSalt = randomBytes(16)
  const shareKek = await deriveAesKey(DEMO_SHARE_PASSWORD, shareSalt)
  const lockedWrap = await aesEncrypt(shareKek, demoVault.vaultKeyRaw)
  const openToken = 'DemoOpenShareToken2026AAAA1111BBBB'
  const lockedToken = 'DemoPassShareToken2026CCCC2222DDDD'
  const openName = await aesEncrypt(demoVault.vaultKey, 'Recovery-codes.txt')
  const lockedName = await aesEncrypt(demoVault.vaultKey, 'Passport-scan.pdf')
  const shareCreated = new Date(Date.UTC(2026, 4, 9, 11, 0, 0)).toISOString()

  write(
    `INSERT INTO shares (id, owner_id, file_id, token_hash, permission, name_cipher, name_iv, wrapped_file_key, wrapped_file_key_iv, kdf_salt, kdf_iterations, is_password_protected, expires_at, max_downloads, download_count, created_at, updated_at) VALUES ('share_demo_open', 'usr_demo', 'file_demo_notes', ${q(await sha256Hex(openToken))}, 'download', ${q(openName.ciphertext)}, ${q(openName.iv)}, ${q(openWrap.ciphertext)}, ${q(openWrap.iv)}, NULL, NULL, 0, ${iso(new Date(Date.parse(now) + 30 * 86_400_000))}, 5, 1, ${iso(shareCreated)}, ${iso(shareCreated)});`,
  )
  write(
    `INSERT INTO shares (id, owner_id, file_id, token_hash, permission, name_cipher, name_iv, wrapped_file_key, wrapped_file_key_iv, kdf_salt, kdf_iterations, is_password_protected, expires_at, max_downloads, download_count, created_at, updated_at) VALUES ('share_demo_locked', 'usr_demo', 'file_demo_passport', ${q(await sha256Hex(lockedToken))}, 'view', ${q(lockedName.ciphertext)}, ${q(lockedName.iv)}, ${q(lockedWrap.ciphertext)}, ${q(lockedWrap.iv)}, ${q(b64(shareSalt))}, ${num(KDF_DEFAULTS.iterations)}, 1, NULL, NULL, 0, ${iso(shareCreated)}, ${iso(shareCreated)});`,
  )
  write(
    `INSERT INTO share_access_logs (id, share_id, action, ip_hash, user_agent, created_at) VALUES ('sal_0001', 'share_demo_open', 'metadata', ${q(await sha256Hex('demo-ip-1'))}, 'Mozilla/5.0 (demo)', ${iso(new Date(Date.UTC(2026, 4, 10, 8, 5, 0)))});`,
  )
  write(
    `INSERT INTO share_access_logs (id, share_id, action, ip_hash, user_agent, created_at) VALUES ('sal_0002', 'share_demo_open', 'download', ${q(await sha256Hex('demo-ip-1'))}, 'Mozilla/5.0 (demo)', ${iso(new Date(Date.UTC(2026, 4, 10, 8, 6, 0)))});`,
  )
  write('')

  write('-- 7) Quota counters for the seeded library.')
  write(
    `UPDATE user_quotas SET storage_used_bytes = ${num(demoStorage)}, file_count = ${num(demoFiles.length)}, share_count = 2, updated_at = ${iso(shareCreated)} WHERE user_id = 'usr_demo';`,
  )
  write('')

  write('-- 8) Audit trail samples (append-only afterwards).')
  const auditRows = [
    ['audit_0001', 'usr_super_admin', 'admin@myvault.local', 'super_admin', 'auth.register', 'user', 'usr_super_admin', 2880, { ipHash: await sha256Hex('demo-ip-admin') }],
    ['audit_0002', 'usr_demo', 'demo@myvault.local', 'user', 'auth.register', 'user', 'usr_demo', 2160, { ipHash: await sha256Hex('demo-ip-demo') }],
    ['audit_0003', 'usr_demo', 'demo@myvault.local', 'user', 'auth.login', 'session', null, 180, { method: 'authHash' }],
    ['audit_0004', 'usr_demo', 'demo@myvault.local', 'user', 'file.upload', 'file', 'file_demo_photo', 120, { sizeBytes: 3_884_032 }],
    ['audit_0005', 'usr_demo', 'demo@myvault.local', 'user', 'share.create', 'share', 'share_demo_open', 90, { permission: 'download' }],
    ['audit_0006', 'usr_super_admin', 'admin@myvault.local', 'super_admin', 'admin.user_role', 'user', 'usr_admin', 60, { from: 'user', to: 'admin' }],
    ['audit_0007', null, null, null, 'auth.login_failed', 'user', 'usr_suspended', 45, { reason: 'account_suspended' }],
    ['audit_0008', 'usr_super_admin', 'admin@myvault.local', 'super_admin', 'admin.user_status', 'user', 'usr_suspended', 30, { from: 'active', to: 'suspended' }],
  ]
  for (const [id, actorId, actorEmail, actorRole, action, targetType, targetId, minutesAgo, metadata] of auditRows) {
    const createdAt = new Date(Date.parse(now) - minutesAgo * 60_000).toISOString()
    write(
      `INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, target_type, target_id, ip_hash, user_agent, metadata, created_at) VALUES (${q(id)}, ${q(actorId)}, ${q(actorEmail)}, ${q(actorRole)}, ${q(action)}, ${q(targetType)}, ${q(targetId)}, ${q(metadata.ipHash ?? null)}, ${q('Mozilla/5.0 (demo)')}, ${q(JSON.stringify(metadata))}, ${iso(createdAt)});`,
    )
  }
  write('')

  write('-- 9) Restore append-only audit guards.')
  write(
    [
      'CREATE TRIGGER trg_audit_logs_no_update',
      'BEFORE UPDATE ON audit_logs',
      'BEGIN',
      "  SELECT RAISE(ABORT, 'audit_logs is append-only');",
      'END;',
    ].join('\n'),
  )
  write(
    [
      'CREATE TRIGGER trg_audit_logs_no_delete',
      'BEFORE DELETE ON audit_logs',
      'BEGIN',
      "  SELECT RAISE(ABORT, 'audit_logs is append-only');",
      'END;',
    ].join('\n'),
  )
  write('')

  write('/*')
  write('Demo credentials — development only, never use in production.')
  for (const cred of credentials) {
    write(`  ${cred.email} | master password: ${cred.password} | recovery key: ${cred.recoveryKey}`)
  }
  write(`  Public share (open):     /s/${openToken}#k=${b64url(shareKeyRaw)}`)
  write(`  Public share (password): /s/${lockedToken}  password: ${DEMO_SHARE_PASSWORD}`)
  write('  Seeded R2 objects are metadata-only placeholders: downloads return 404 until you upload real ciphertext.')
  write('*/')

  writeFileSync(new URL('../database/seed.sql', import.meta.url), `${lines.join('\n')}\n`, 'utf8')
  console.log(`database/seed.sql generated (${lines.length} lines, ${credentials.length} demo users).`)
  console.log(`seeded storage used by usr_demo: ${demoStorage} bytes`)
}

await main()
