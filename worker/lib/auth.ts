import { SESSION_TTL_SECONDS } from '../../shared/constants'
import type { AuthUser, D1Database } from '../env'
import type { deviceSchema } from '../../shared/schemas'
import type { z } from 'zod'
import { hashToken, sha256Hex } from './crypto'
import { all, first } from './db'
import { createId, isoInSeconds, nowIso, randomToken } from './ids'

export interface ResolvedSession {
  user: AuthUser
  sessionId: string
  deviceId: string | null
  lastUsedAt: string
}

interface SessionAuthRow {
  id: string
  email: string
  display_name: string
  role_id: string
  role: AuthUser['role']
  status: AuthUser['status']
  email_verified: number
  created_at: string
  last_login_at: string | null
  permissions: string | null
  session_id: string
  session_expires_at: string
  device_id: string | null
  last_used_at: string
}

export async function resolveSession(
  db: D1Database,
  token: string,
  pepper: string,
): Promise<ResolvedSession | null> {
  const tokenHash = await hashToken(token, pepper)
  const row = await first<SessionAuthRow>(
    db
      .prepare(
        `SELECT u.id, u.email, u.display_name, u.role_id, r.slug AS role, u.status, u.email_verified,
                u.created_at, u.last_login_at,
                (SELECT group_concat(p.slug) FROM role_permissions rp
                   JOIN permissions p ON p.id = rp.permission_id
                  WHERE rp.role_id = u.role_id) AS permissions,
                s.id AS session_id, s.expires_at AS session_expires_at, s.device_id, s.last_used_at
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           JOIN roles r ON r.id = u.role_id
          WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
          LIMIT 1`,
      )
      .bind(tokenHash, nowIso()),
  )
  if (!row) return null
  if (row.status !== 'active') return null

  // Touch the session at most once a minute to keep read paths cheap.
  if (Date.now() - Date.parse(row.last_used_at) > 60_000) {
    await db
      .prepare('UPDATE sessions SET last_used_at = ? WHERE id = ?')
      .bind(nowIso(), row.session_id)
      .run()
  }

  return {
    user: {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      role: row.role,
      roleId: row.role_id,
      status: row.status,
      emailVerified: row.email_verified === 1,
      permissions: row.permissions ? row.permissions.split(',') : [],
      createdAt: row.created_at,
      lastLoginAt: row.last_login_at,
    },
    sessionId: row.session_id,
    deviceId: row.device_id,
    lastUsedAt: row.last_used_at,
  }
}

export function bearerToken(header: string | undefined): string | null {
  if (!header) return null
  const match = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/i.exec(header.trim())
  return match ? match[1]! : null
}

export interface IssuedSession {
  id: string
  token: string
  expiresAt: string
}

export async function createSession(
  db: D1Database,
  userId: string,
  deviceId: string | null,
  ip: string,
  userAgent: string,
  pepper: string,
): Promise<IssuedSession> {
  const token = randomToken(32)
  const tokenHash = await hashToken(token, pepper)
  const id = createId('ses')
  const expiresAt = isoInSeconds(SESSION_TTL_SECONDS)
  await db
    .prepare(
      `INSERT INTO sessions (id, user_id, device_id, token_hash, ip, user_agent, created_at, last_used_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, userId, deviceId, tokenHash, ip.slice(0, 90), userAgent.slice(0, 300), nowIso(), nowIso(), expiresAt)
    .run()
  return { id, token, expiresAt }
}

export async function revokeSession(db: D1Database, sessionId: string): Promise<void> {
  await db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').bind(nowIso(), sessionId).run()
}

export async function revokeAllSessions(db: D1Database, userId: string, exceptSessionId?: string): Promise<void> {
  await db
    .prepare(
      `UPDATE sessions SET revoked_at = ?
        WHERE user_id = ? AND revoked_at IS NULL AND (? IS NULL OR id <> ?)`,
    )
    .bind(nowIso(), userId, exceptSessionId ?? null, exceptSessionId ?? null)
    .run()
}

export type DeviceInput = z.infer<typeof deviceSchema>

/** Devices are keyed by a client-generated fingerprint; without one we fall back to the UA string. */
export async function upsertDevice(
  db: D1Database,
  userId: string,
  device: DeviceInput | undefined,
  userAgent: string,
  pepper: string,
): Promise<string> {
  const name = device?.name ?? 'Unknown device'
  const platform = device?.platform ?? 'web'
  const fingerprintSource = device?.fingerprint ?? userAgent
  const fingerprintHash = await sha256Hex(`${pepper}:device:${userId}:${fingerprintSource}`)

  const existing = await first<{ id: string }>(
    db.prepare('SELECT id FROM devices WHERE user_id = ? AND fingerprint_hash = ? LIMIT 1').bind(userId, fingerprintHash),
  )
  const now = nowIso()
  if (existing) {
    await db
      .prepare('UPDATE devices SET name = ?, platform = ?, last_seen_at = ?, revoked_at = NULL WHERE id = ?')
      .bind(name, platform, now, existing.id)
      .run()
    return existing.id
  }

  const id = createId('dev')
  await db
    .prepare(
      `INSERT INTO devices (id, user_id, name, platform, fingerprint_hash, trust_level, last_seen_at, created_at)
       VALUES (?, ?, ?, ?, ?, 'untrusted', ?, ?)`,
    )
    .bind(id, userId, name, platform, fingerprintHash, now, now)
    .run()
  return id
}

export async function listActiveSessions(db: D1Database, userId: string) {
  return all<{ id: string; device_id: string | null; last_used_at: string; expires_at: string }>(
    db
      .prepare('SELECT id, device_id, last_used_at, expires_at FROM sessions WHERE user_id = ? AND revoked_at IS NULL')
      .bind(userId),
  )
}
