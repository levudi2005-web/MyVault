import { Hono } from 'hono'
import { AUDIT_ACTIONS } from '../../shared/constants'
import {
  changePasswordSchema,
  loginSchema,
  preloginSchema,
  recoverSchema,
  registerSchema,
} from '../../shared/schemas'
import type { AuthResult, PreloginResult } from '../../shared/types'
import type { AppBindings } from '../env'
import { auditStatement, writeAudit } from '../lib/audit'
import { createSession, revokeAllSessions, revokeSession, upsertDevice } from '../lib/auth'
import { argon2Options, hashAuthHash, sha256Hex, timingSafeEqual, tokenPepper, verifyAuthHash } from '../lib/crypto'
import { first } from '../lib/db'
import { ApiError } from '../lib/errors'
import { createId, isoInSeconds, nowIso } from '../lib/ids'
import type { SettingsRow, UserRow, VaultRow } from '../lib/mappers'
import { publicUserFromRow, quotaInfo, settingsFromRow, vaultMaterial } from '../lib/presenters'
import { loadDefaultPlan, loadQuota } from '../lib/quotas'
import { clientIp, enforceRateLimit } from '../lib/rate-limit'
import { jsonOk, type AppContext } from '../lib/response'
import { loadSystemSettings } from '../lib/settings'
import { verifyTurnstile } from '../lib/turnstile'
import { parseBody } from '../lib/validate'
import { requireAuth } from '../middleware/auth'

export const authRoutes = new Hono<AppBindings>()

interface UserSecretRow extends UserRow {
  password_hash: string
  failed_login_count: number
  locked_until: string | null
}

const USER_WITH_ROLE_SELECT = `
  SELECT u.id, u.email, u.display_name, u.password_hash, u.role_id, r.slug AS role, u.status,
         u.email_verified, u.failed_login_count, u.locked_until, u.created_at, u.last_login_at,
         (SELECT group_concat(p.slug) FROM role_permissions rp
            JOIN permissions p ON p.id = rp.permission_id
           WHERE rp.role_id = u.role_id) AS permissions
    FROM users u
    JOIN roles r ON r.id = u.role_id`

async function findUserByEmail(db: AppBindings['Bindings']['DB'], email: string) {
  return first<UserSecretRow>(db.prepare(`${USER_WITH_ROLE_SELECT} WHERE u.email = ? LIMIT 1`).bind(email))
}

async function findUserById(db: AppBindings['Bindings']['DB'], id: string) {
  return first<UserSecretRow>(db.prepare(`${USER_WITH_ROLE_SELECT} WHERE u.id = ? LIMIT 1`).bind(id))
}

async function findVault(db: AppBindings['Bindings']['DB'], userId: string) {
  return first<VaultRow>(db.prepare('SELECT * FROM vaults WHERE user_id = ? LIMIT 1').bind(userId))
}

async function findSettings(db: AppBindings['Bindings']['DB'], userId: string) {
  return first<SettingsRow>(db.prepare('SELECT * FROM user_settings WHERE user_id = ? LIMIT 1').bind(userId))
}

async function findRoleId(db: AppBindings['Bindings']['DB'], slug: string) {
  const row = await first<{ id: string }>(db.prepare('SELECT id FROM roles WHERE slug = ? LIMIT 1').bind(slug))
  if (!row) throw ApiError.internal(`Role ${slug} is not provisioned`)
  return row.id
}

async function buildAuthResult(
  c: AppContext,
  userId: string,
  issued: { id: string; token: string; expiresAt: string },
): Promise<AuthResult> {
  const user = await findUserById(c.env.DB, userId)
  if (!user) throw ApiError.internal('User disappeared while signing in')
  const [vault, quota, settingsRow] = await Promise.all([
    findVault(c.env.DB, userId),
    loadQuota(c.env.DB, userId),
    findSettings(c.env.DB, userId),
  ])
  if (!vault) throw ApiError.internal('Vault material missing')

  return {
    user: publicUserFromRow(user),
    session: { id: issued.id, token: issued.token, expiresAt: issued.expiresAt },
    vault: vaultMaterial(vault),
    quota: quotaInfo(quota),
    settings: settingsRow
      ? settingsFromRow(settingsRow)
      : { language: 'en', theme: 'light', sessionTimeoutMinutes: 15, autoLockSeconds: 300, notificationsEnabled: true },
  }
}

function deviceFromRequest(body: { device?: { name: string; platform: string; fingerprint?: string } }) {
  return body.device
}

function userAgentOf(c: AppContext): string {
  return c.req.header('user-agent') ?? 'unknown'
}

authRoutes.post('/prelogin', async (c) => {
  const body = await parseBody(c, preloginSchema)
  await enforceRateLimit(c.env.DB, `prelogin:${clientIp(c)}`, 'auth')
  await enforceRateLimit(c.env.DB, `prelogin:email:${body.email}`, 'auth')

  const settings = await loadSystemSettings(c.env.DB)
  const user = await findUserByEmail(c.env.DB, body.email)
  const vault = user && user.status === 'active' ? await findVault(c.env.DB, user.id) : null

  const result: PreloginResult = {
    email: body.email,
    vault: vault ? vaultMaterial(vault) : null,
    turnstileRequired: settings.turnstileRequired || Boolean(c.env.TURNSTILE_SECRET),
  }
  return jsonOk(c, result)
})

authRoutes.post('/register', async (c) => {
  const body = await parseBody(c, registerSchema)
  const ip = clientIp(c)
  await enforceRateLimit(c.env.DB, `register:${ip}`, 'auth')
  await enforceRateLimit(c.env.DB, `register:email:${body.email}`, 'auth')

  const settings = await loadSystemSettings(c.env.DB)
  if (!settings.allowRegistration) {
    throw new ApiError('REGISTRATION_DISABLED', 'Registration is currently closed', 403)
  }
  await verifyTurnstile(c, body.turnstileToken)

  const existing = await first<{ id: string }>(
    c.env.DB.prepare('SELECT id FROM users WHERE email = ? LIMIT 1').bind(body.email),
  )
  if (existing) throw ApiError.conflict('An account with this email already exists')

  const [roleId, plan] = await Promise.all([findRoleId(c.env.DB, 'user'), loadDefaultPlan(c.env.DB)])
  const passwordHash = await hashAuthHash(body.authHash, argon2Options(c.env))

  const now = nowIso()
  const userId = createId('usr')
  const deviceId = createId('dev')
  const fingerprintSource = deviceFromRequest(body)?.fingerprint ?? userAgentOf(c)
  const fingerprintHash = await sha256Hex(`${tokenPepper(c.env)}:device:${userId}:${fingerprintSource}`)
  const audit = await auditStatement(c, {
    action: AUDIT_ACTIONS.authRegister,
    targetType: 'user',
    targetId: userId,
    actor: { id: userId, email: body.email, role: 'user' },
    metadata: { plan: plan.slug },
  })

  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO users (id, email, display_name, password_hash, role_id, status, email_verified, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'active', 0, ?, ?)`,
    ).bind(userId, body.email, body.displayName, passwordHash, roleId, now, now),
    c.env.DB.prepare(
      `INSERT INTO vaults (id, user_id, kdf_algorithm, kdf_iterations, kdf_salt_auth, kdf_salt_kek, wrapped_key, wrapped_key_iv, key_version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      createId('vault'),
      userId,
      body.vault.algorithm,
      body.vault.iterations,
      body.vault.saltAuth,
      body.vault.saltKek,
      body.vault.wrappedKey.ciphertext,
      body.vault.wrappedKey.iv,
      body.vault.wrappedKey.keyVersion,
      now,
      now,
    ),
    c.env.DB.prepare(
      `INSERT INTO recovery_records (id, user_id, wrapped_key, wrapped_key_iv, kdf_salt, kdf_iterations, verifier_hash, key_version, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      createId('rec'),
      userId,
      body.recovery.wrappedKey.ciphertext,
      body.recovery.wrappedKey.iv,
      body.recovery.kdfSalt,
      body.recovery.kdfIterations,
      body.recovery.verifier,
      body.recovery.wrappedKey.keyVersion,
      now,
    ),
    c.env.DB.prepare(
      `INSERT INTO subscriptions (id, user_id, plan_id, status, started_at, created_at, updated_at)
       VALUES (?, ?, ?, 'active', ?, ?, ?)`,
    ).bind(createId('sub'), userId, plan.id, now, now, now),
    c.env.DB.prepare(
      `INSERT INTO user_quotas (user_id, plan_id, storage_used_bytes, storage_limit_bytes, file_count, share_count, updated_at)
       VALUES (?, ?, 0, ?, 0, 0, ?)`,
    ).bind(userId, plan.id, plan.storage_limit_bytes, now),
    c.env.DB.prepare(
      `INSERT INTO user_settings (user_id, language, theme, session_timeout_minutes, auto_lock_seconds, notifications_enabled, updated_at)
       VALUES (?, 'en', 'light', 15, 300, 1, ?)`,
    ).bind(userId, now),
    c.env.DB.prepare(
      `INSERT INTO devices (id, user_id, name, platform, fingerprint_hash, trust_level, last_seen_at, created_at)
       VALUES (?, ?, ?, ?, ?, 'trusted', ?, ?)`,
    ).bind(
      deviceId,
      userId,
      deviceFromRequest(body)?.name ?? 'First device',
      deviceFromRequest(body)?.platform ?? 'web',
      fingerprintHash,
      now,
      now,
    ),
    audit,
  ])

  const issued = await createSession(c.env.DB, userId, deviceId, ip, userAgentOf(c), tokenPepper(c.env))
  await c.env.DB.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?')
    .bind(now, now, userId)
    .run()

  return c.json({ data: await buildAuthResult(c, userId, issued) }, 201)
})

authRoutes.post('/login', async (c) => {
  const body = await parseBody(c, loginSchema)
  const ip = clientIp(c)
  await enforceRateLimit(c.env.DB, `login:${ip}`, 'auth')
  await enforceRateLimit(c.env.DB, `login:email:${body.email}`, 'auth')

  const settings = await loadSystemSettings(c.env.DB)
  await verifyTurnstile(c, body.turnstileToken)

  const user = await findUserByEmail(c.env.DB, body.email)
  if (!user) throw ApiError.unauthorized('Email or master password is incorrect')
  if (user.status === 'suspended') {
    throw new ApiError('ACCOUNT_SUSPENDED', 'This account has been suspended. Contact an administrator.', 403)
  }
  if (user.status === 'deleted') {
    throw new ApiError('ACCOUNT_DELETED', 'This account no longer exists', 403)
  }

  if (user.locked_until && Date.parse(user.locked_until) > Date.now()) {
    const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(user.locked_until) - Date.now()) / 1000))
    throw new ApiError('ACCOUNT_LOCKED', 'Too many failed attempts. Try again later.', 429, { retryAfterSeconds })
  }

  const valid = await verifyAuthHash(body.authHash, user.password_hash)
  if (!valid) {
    const attempts = Number(user.failed_login_count) + 1
    const lockedUntil = attempts >= settings.maxLoginAttempts ? isoInSeconds(settings.lockoutMinutes * 60) : null
    await c.env.DB.prepare(
      'UPDATE users SET failed_login_count = ?, locked_until = ?, updated_at = ? WHERE id = ?',
    )
      .bind(attempts, lockedUntil, nowIso(), user.id)
      .run()
    const failedAudit = await auditStatement(c, {
      action: AUDIT_ACTIONS.authLoginFailed,
      targetType: 'user',
      targetId: user.id,
      actor: { id: user.id, email: user.email, role: user.role },
      metadata: { attempts, lockedUntil },
    })
    await failedAudit.run()
    throw ApiError.unauthorized('Email or master password is incorrect')
  }

  const deviceId = await upsertDevice(c.env.DB, user.id, deviceFromRequest(body), userAgentOf(c), tokenPepper(c.env))
  const now = nowIso()
  await c.env.DB.prepare(
    'UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?',
  )
    .bind(now, now, user.id)
    .run()
  const issued = await createSession(c.env.DB, user.id, deviceId, ip, userAgentOf(c), tokenPepper(c.env))
  const loginAudit = await auditStatement(c, {
    action: AUDIT_ACTIONS.authLogin,
    targetType: 'user',
    targetId: user.id,
    actor: { id: user.id, email: user.email, role: user.role },
    metadata: { sessionId: issued.id, deviceId },
  })
  await loginAudit.run()

  return jsonOk(c, await buildAuthResult(c, user.id, issued))
})

authRoutes.post('/logout', requireAuth, async (c) => {
  const sessionId = c.get('sessionId')
  if (sessionId) await revokeSession(c.env.DB, sessionId)
  await writeAudit(c, { action: AUDIT_ACTIONS.authLogout, targetType: 'session', targetId: sessionId })
  return jsonOk(c, { revoked: true })
})

authRoutes.get('/me', requireAuth, async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const [vault, quota, settingsRow] = await Promise.all([
    findVault(c.env.DB, user.id),
    loadQuota(c.env.DB, user.id),
    findSettings(c.env.DB, user.id),
  ])
  if (!vault) throw ApiError.internal('Vault material missing')
  return jsonOk(c, {
    user,
    vault: vaultMaterial(vault),
    quota: quotaInfo(quota),
    settings: settingsRow
      ? settingsFromRow(settingsRow)
      : { language: 'en', theme: 'light', sessionTimeoutMinutes: 15, autoLockSeconds: 300, notificationsEnabled: true },
  })
})

authRoutes.post('/recover', async (c) => {
  const body = await parseBody(c, recoverSchema)
  const ip = clientIp(c)
  await enforceRateLimit(c.env.DB, `recover:${ip}`, 'auth')
  await enforceRateLimit(c.env.DB, `recover:email:${body.email}`, 'auth')

  await verifyTurnstile(c, body.turnstileToken)

  const user = await findUserByEmail(c.env.DB, body.email)
  if (!user || user.status === 'deleted') {
    throw ApiError.unauthorized('Recovery key or email is not valid')
  }
  // A suspended account must not be able to rotate its master password or restore access.
  if (user.status === 'suspended') {
    throw new ApiError('ACCOUNT_SUSPENDED', 'This account has been suspended. Contact an administrator.', 403)
  }

  const recovery = await first<{ id: string; verifier_hash: string }>(
    c.env.DB.prepare(
      `SELECT id, verifier_hash FROM recovery_records
        WHERE user_id = ? AND revoked_at IS NULL AND used_at IS NULL
        ORDER BY created_at DESC LIMIT 1`,
    ).bind(user.id),
  )
  if (!recovery || !timingSafeEqual(recovery.verifier_hash, body.recoveryVerifier.toLowerCase())) {
    const failed = await auditStatement(c, {
      action: 'auth.recover_failed',
      targetType: 'user',
      targetId: user.id,
      actor: { id: user.id, email: user.email, role: user.role },
      metadata: { reason: 'invalid_recovery_key' },
    })
    await failed.run()
    throw ApiError.unauthorized('Recovery key or email is not valid')
  }

  const passwordHash = await hashAuthHash(body.authHash, argon2Options(c.env))
  const now = nowIso()
  const audit = await auditStatement(c, {
    action: AUDIT_ACTIONS.authRecover,
    targetType: 'user',
    targetId: user.id,
    actor: { id: user.id, email: user.email, role: user.role },
  })

  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE users SET password_hash = ?, failed_login_count = 0, locked_until = NULL,
              last_login_at = ?, updated_at = ? WHERE id = ?`,
    ).bind(passwordHash, now, now, user.id),
    c.env.DB.prepare(
      `UPDATE vaults SET kdf_algorithm = ?, kdf_iterations = ?, kdf_salt_auth = ?, kdf_salt_kek = ?,
              wrapped_key = ?, wrapped_key_iv = ?, key_version = ?, updated_at = ? WHERE user_id = ?`,
    ).bind(
      body.vault.algorithm,
      body.vault.iterations,
      body.vault.saltAuth,
      body.vault.saltKek,
      body.vault.wrappedKey.ciphertext,
      body.vault.wrappedKey.iv,
      body.vault.wrappedKey.keyVersion,
      now,
      user.id,
    ),
    c.env.DB.prepare(
      'UPDATE recovery_records SET used_at = ? WHERE user_id = ? AND used_at IS NULL AND revoked_at IS NULL',
    ).bind(now, user.id),
    c.env.DB.prepare(
      `INSERT INTO recovery_records (id, user_id, wrapped_key, wrapped_key_iv, kdf_salt, kdf_iterations, verifier_hash, key_version, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      createId('rec'),
      user.id,
      body.recovery.wrappedKey.ciphertext,
      body.recovery.wrappedKey.iv,
      body.recovery.kdfSalt,
      body.recovery.kdfIterations,
      body.recovery.verifier,
      body.recovery.wrappedKey.keyVersion,
      now,
    ),
    c.env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(now, user.id),
    audit,
  ])

  const issued = await createSession(c.env.DB, user.id, null, ip, userAgentOf(c), tokenPepper(c.env))
  return jsonOk(c, await buildAuthResult(c, user.id, issued))
})

authRoutes.post('/change-password', requireAuth, async (c) => {
  const body = await parseBody(c, changePasswordSchema)
  const authUser = c.get('user')
  if (!authUser) throw ApiError.unauthorized()
  await enforceRateLimit(c.env.DB, `change-password:${authUser.id}`, 'sensitive')

  const user = await findUserById(c.env.DB, authUser.id)
  if (!user) throw ApiError.unauthorized()

  const valid = await verifyAuthHash(body.currentAuthHash, user.password_hash)
  if (!valid) {
    const failed = await auditStatement(c, {
      action: 'auth.password_change_failed',
      targetType: 'user',
      targetId: user.id,
      metadata: { reason: 'wrong_current_password' },
    })
    await failed.run()
    throw ApiError.unauthorized('Current master password is incorrect')
  }

  const passwordHash = await hashAuthHash(body.authHash, argon2Options(c.env))
  const now = nowIso()
  const sessionId = c.get('sessionId')
  const audit = await auditStatement(c, {
    action: AUDIT_ACTIONS.authPasswordChange,
    targetType: 'user',
    targetId: user.id,
  })

  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').bind(passwordHash, now, user.id),
    c.env.DB.prepare(
      `UPDATE vaults SET kdf_algorithm = ?, kdf_iterations = ?, kdf_salt_auth = ?, kdf_salt_kek = ?,
              wrapped_key = ?, wrapped_key_iv = ?, key_version = ?, updated_at = ? WHERE user_id = ?`,
    ).bind(
      body.vault.algorithm,
      body.vault.iterations,
      body.vault.saltAuth,
      body.vault.saltKek,
      body.vault.wrappedKey.ciphertext,
      body.vault.wrappedKey.iv,
      body.vault.wrappedKey.keyVersion,
      now,
      user.id,
    ),
    c.env.DB.prepare(
      'UPDATE recovery_records SET used_at = ? WHERE user_id = ? AND used_at IS NULL AND revoked_at IS NULL',
    ).bind(now, user.id),
    c.env.DB.prepare(
      `INSERT INTO recovery_records (id, user_id, wrapped_key, wrapped_key_iv, kdf_salt, kdf_iterations, verifier_hash, key_version, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      createId('rec'),
      user.id,
      body.recovery.wrappedKey.ciphertext,
      body.recovery.wrappedKey.iv,
      body.recovery.kdfSalt,
      body.recovery.kdfIterations,
      body.recovery.verifier,
      body.recovery.wrappedKey.keyVersion,
      now,
    ),
    audit,
  ])

  await revokeAllSessions(c.env.DB, user.id, sessionId ?? undefined)
  return jsonOk(c, { updated: true })
})
