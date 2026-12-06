import { Hono } from 'hono'
import { AUDIT_ACTIONS } from '../../shared/constants'
import { settingsSchema, updateProfileSchema } from '../../shared/schemas'
import type { AppBindings } from '../env'
import { writeAudit } from '../lib/audit'
import { revokeAllSessions } from '../lib/auth'
import { all, first, run } from '../lib/db'
import { ApiError } from '../lib/errors'
import { nowIso } from '../lib/ids'
import { mapDevice, mapSession, type DeviceRow, type SessionRow, type SettingsRow } from '../lib/mappers'
import { publicUserFromAuth, quotaInfo, settingsFromRow } from '../lib/presenters'
import { loadQuota } from '../lib/quotas'
import { jsonOk } from '../lib/response'
import { parseBody, requireParam } from '../lib/validate'
import { requireAuth } from '../middleware/auth'

export const accountRoutes = new Hono<AppBindings>()

accountRoutes.use('*', requireAuth)

accountRoutes.get('/me', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const quota = await loadQuota(c.env.DB, user.id)
  return jsonOk(c, { user: publicUserFromAuth(user), quota: quotaInfo(quota) })
})

accountRoutes.patch('/me', async (c) => {
  const authUser = c.get('user')
  if (!authUser) throw ApiError.unauthorized()
  const body = await parseBody(c, updateProfileSchema)

  if (body.email && body.email !== authUser.email) {
    const taken = await first<{ id: string }>(
      c.env.DB.prepare('SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1').bind(body.email, authUser.id),
    )
    if (taken) throw ApiError.conflict('That email address is already in use')
  }

  // An e-mail change resets verification: the new address has not been proven yet.
  const emailChanged = Boolean(body.email && body.email !== authUser.email)

  await c.env.DB.prepare(
    `UPDATE users
        SET display_name = COALESCE(?, display_name),
            email = COALESCE(?, email),
            email_verified = CASE WHEN ? = 1 THEN 0 ELSE email_verified END,
            updated_at = ?
      WHERE id = ?`,
  )
    .bind(body.displayName ?? null, body.email ?? null, emailChanged ? 1 : 0, nowIso(), authUser.id)
    .run()

  await writeAudit(c, {
    action: AUDIT_ACTIONS.userUpdate,
    targetType: 'user',
    targetId: authUser.id,
    metadata: { emailChanged, displayNameChanged: body.displayName !== undefined },
  })
  return jsonOk(c, { updated: true })
})

accountRoutes.get('/me/quota', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  return jsonOk(c, quotaInfo(await loadQuota(c.env.DB, user.id)))
})

accountRoutes.get('/me/settings', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const row = await first<SettingsRow>(c.env.DB.prepare('SELECT * FROM user_settings WHERE user_id = ?').bind(user.id))
  if (!row) throw ApiError.notFound('Settings not found')
  return jsonOk(c, settingsFromRow(row))
})

accountRoutes.put('/me/settings', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const body = await parseBody(c, settingsSchema)
  await c.env.DB.prepare(
    `INSERT INTO user_settings (user_id, language, theme, session_timeout_minutes, auto_lock_seconds, notifications_enabled, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET
       language = excluded.language,
       theme = excluded.theme,
       session_timeout_minutes = excluded.session_timeout_minutes,
       auto_lock_seconds = excluded.auto_lock_seconds,
       notifications_enabled = excluded.notifications_enabled,
       updated_at = excluded.updated_at`,
  )
    .bind(
      user.id,
      body.language,
      body.theme,
      body.sessionTimeoutMinutes,
      body.autoLockSeconds,
      body.notificationsEnabled ? 1 : 0,
      nowIso(),
    )
    .run()
  return jsonOk(c, body)
})


accountRoutes.get('/me/sessions', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const currentSessionId = c.get('sessionId')
  const rows = await all<SessionRow>(
    c.env.DB.prepare('SELECT * FROM sessions WHERE user_id = ? ORDER BY last_used_at DESC').bind(user.id),
  )
  return jsonOk(c, rows.map((row) => mapSession(row, currentSessionId)))
})

accountRoutes.delete('/me/sessions', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  await revokeAllSessions(c.env.DB, user.id, c.get('sessionId') ?? undefined)
  await writeAudit(c, {
    action: AUDIT_ACTIONS.sessionRevoke,
    targetType: 'user',
    targetId: user.id,
    metadata: { scope: 'all' },
  })
  return jsonOk(c, { revoked: true })
})

accountRoutes.delete('/me/sessions/:id', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const sessionId = requireParam(c, 'id')
  const changes = await run(
    c.env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL').bind(
      nowIso(),
      sessionId,
      user.id,
    ),
  )
  if (changes === 0) throw ApiError.notFound('Session not found')
  await writeAudit(c, { action: AUDIT_ACTIONS.sessionRevoke, targetType: 'session', targetId: sessionId })
  return jsonOk(c, { revoked: true })
})

accountRoutes.get('/me/devices', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const session = await first<{ device_id: string | null }>(
    c.env.DB.prepare('SELECT device_id FROM sessions WHERE id = ?').bind(c.get('sessionId')),
  )
  const rows = await all<DeviceRow>(
    c.env.DB.prepare('SELECT * FROM devices WHERE user_id = ? ORDER BY last_seen_at DESC').bind(user.id),
  )
  return jsonOk(c, rows.map((row) => mapDevice(row, session?.device_id ?? null)))
})

accountRoutes.delete('/me/devices/:id', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const deviceId = requireParam(c, 'id')
  const now = nowIso()
  const changes = await run(
    c.env.DB.prepare('UPDATE devices SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL').bind(
      now,
      deviceId,
      user.id,
    ),
  )
  if (changes === 0) throw ApiError.notFound('Device not found')
  await c.env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE device_id = ? AND revoked_at IS NULL')
    .bind(now, deviceId)
    .run()
  await writeAudit(c, { action: AUDIT_ACTIONS.deviceRevoke, targetType: 'device', targetId: deviceId })
  return jsonOk(c, { revoked: true })
})
