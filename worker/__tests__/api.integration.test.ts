/**
 * End-to-end Worker tests against a real SQLite database (schema.sql + seed.sql)
 * and an in-memory R2 bucket. No network and no Cloudflare account required.
 *
 * Run with `npm run test:api` from the repository root (paths resolve from CWD).
 */
/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { ERRORS } from '../../shared/constants'
import { createApp } from '../app'
import type { Env } from '../env'
import { hashToken } from '../lib/crypto'
import { MemoryR2, SqliteD1 } from './d1-sqlite'

const PEPPER = 'vitest-pepper-0123456789abcdef'
const BASE = 'http://localhost/api/v1'

type App = ReturnType<typeof createApp>

interface ParsedResponse {
  status: number
  json: any
  headers: Headers
}

let app: App
let env: Env
let db: DatabaseSync
let bucket: MemoryR2
let userToken: string
let superAdminToken: string

function readSql(relativePath: string): string {
  if (!existsSync(relativePath)) {
    throw new Error(`Cannot read ${relativePath}; run the tests from the repository root (npm run test:api)`)
  }
  return readFileSync(relativePath, 'utf8')
}

async function seedSession(database: DatabaseSync, userId: string, id: string): Promise<string> {
  const token = `vitest-session-token-${id}-0123456789`
  const tokenHash = await hashToken(token, PEPPER)
  const now = new Date().toISOString()
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
  database
    .prepare(
      `INSERT INTO sessions (id, user_id, device_id, token_hash, ip, user_agent, created_at, last_used_at, expires_at)
       VALUES (?, ?, NULL, ?, '127.0.0.1', 'vitest', ?, ?, ?)`,
    )
    .run(id, userId, tokenHash, now, now, expiresAt)
  return token
}

async function call(
  path: string,
  options: {
    method?: string
    token?: string
    body?: unknown
    raw?: BodyInit
    headers?: Record<string, string>
  } = {},
): Promise<ParsedResponse> {
  const headers = new Headers(options.headers)
  let body: BodyInit | undefined
  if (options.raw !== undefined) {
    body = options.raw
  } else if (options.body !== undefined) {
    headers.set('content-type', 'application/json')
    body = JSON.stringify(options.body)
  }
  if (options.token) headers.set('authorization', `Bearer ${options.token}`)

  const response = await app.fetch(
    new Request(`${BASE}${path}`, { method: options.method ?? (body ? 'POST' : 'GET'), body, headers }),
    env,
  )
  const text = await response.text()
  let json: unknown = null
  try {
    json = text.length > 0 ? JSON.parse(text) : null
  } catch {
    json = null
  }
  return { status: response.status, json, headers: response.headers }
}

const nameCipher = { ciphertext: 'ZW5jcnlwdGVkLW5hbWU=', iv: 'AAAAAAAAAAAAAAAA' }

beforeAll(async () => {
  // Hono's logger middleware is noisy under Vitest.
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})

  db = new DatabaseSync(':memory:')
  db.exec(readSql('database/schema.sql'))
  db.exec(readSql('database/seed.sql'))

  bucket = new MemoryR2()
  env = {
    DB: new SqliteD1(db),
    BUCKET: bucket,
    ENVIRONMENT: 'test',
    APP_ORIGIN: 'http://localhost:5173',
    SHARE_LINK_BASE: 'http://localhost:5173',
    TOKEN_PEPPER: PEPPER,
  }

  app = createApp()
  userToken = await seedSession(db, 'usr_demo', 'ses_vitest_user')
  superAdminToken = await seedSession(db, 'usr_super_admin', 'ses_vitest_admin')
})

describe('health and meta', () => {
  it('serves health without authentication', async () => {
    const response = await app.fetch(new Request(`${BASE}/meta/health`), env)
    expect(response.status).toBe(200)
  })

  it('rejects unauthenticated access to the account API', async () => {
    const { status, json } = await call('/users/me')
    expect(status).toBe(401)
    expect(json.error.code).toBe('UNAUTHORIZED')
  })
})

describe('account endpoints', () => {
  it('returns the current user with quota', async () => {
    const { status, json } = await call('/users/me', { token: userToken })
    expect(status).toBe(200)
    expect(json.data.user.email).toBe('demo@myvault.local')
    expect(json.data.quota.planSlug).toBe('free')
    expect(json.data.quota.maxShares).toBeGreaterThan(0)
  })

  it('reads and updates user settings', async () => {
    const before = await call('/users/me/settings', { token: userToken })
    expect(before.status).toBe(200)

    const updated = await call('/users/me/settings', {
      method: 'PUT',
      token: userToken,
      body: {
        language: 'vi',
        theme: 'light',
        sessionTimeoutMinutes: 30,
        autoLockSeconds: 120,
        notificationsEnabled: false,
      },
    })
    expect(updated.status).toBe(200)

    const after = await call('/users/me/settings', { token: userToken })
    expect(after.json.data.language).toBe('vi')
    expect(after.json.data.autoLockSeconds).toBe(120)
    expect(after.json.data.notificationsEnabled).toBe(false)
  })

  it('lists sessions and devices', async () => {
    const sessions = await call('/users/me/sessions', { token: userToken })
    expect(sessions.status).toBe(200)
    expect(sessions.json.data.length).toBeGreaterThan(0)
    expect(sessions.json.data.some((session: { isCurrent: boolean }) => session.isCurrent)).toBe(true)

    const devices = await call('/users/me/devices', { token: userToken })
    expect(devices.status).toBe(200)
    expect(Array.isArray(devices.json.data)).toBe(true)
  })
})

describe('files lifecycle', () => {
  const payload = new Uint8Array(1024).fill(42)
  let fileId = ''

  it('rejects a file larger than the plan allows', async () => {
    const { status, json } = await call('/files/init', {
      method: 'POST',
      token: userToken,
      body: {
        name: nameCipher,
        mimeType: 'application/octet-stream',
        sizeBytes: 26 * 1024 * 1024,
        originalSizeBytes: 26 * 1024 * 1024,
      },
    })
    expect(status).toBe(413)
    expect(json.error.code).toBe('QUOTA_EXCEEDED')
  })

  it('initialises an upload and reserves quota', async () => {
    const before = await call('/users/me/quota', { token: userToken })
    const usedBefore = before.json.data.storageUsedBytes

    const { status, json } = await call('/files/init', {
      method: 'POST',
      token: userToken,
      body: {
        name: nameCipher,
        mimeType: 'application/octet-stream',
        sizeBytes: payload.byteLength,
        originalSizeBytes: 512,
        checksum: 'deadbeef',
      },
    })
    expect(status).toBe(201)
    expect(json.data.file.status).toBe('pending')
    expect(json.data.uploadUrl).toContain('/files/')
    fileId = json.data.file.id

    const after = await call('/users/me/quota', { token: userToken })
    expect(after.json.data.storageUsedBytes).toBe(usedBefore + payload.byteLength)
    expect(after.json.data.fileCount).toBeGreaterThan(before.json.data.fileCount)
  })

  it('rejects a payload whose size does not match the reservation', async () => {
    const { status, json } = await call(`/files/${fileId}/content`, {
      method: 'PUT',
      token: userToken,
      raw: new Uint8Array(10),
      headers: { 'content-length': '10' },
    })
    expect(status).toBe(422)
    expect(json.error.code).toBe('VALIDATION_ERROR')
  })

  it('stores the ciphertext and marks the file active', async () => {
    const { status, json } = await call(`/files/${fileId}/content`, {
      method: 'PUT',
      token: userToken,
      raw: payload,
      headers: { 'content-length': String(payload.byteLength) },
    })
    expect(status).toBe(200)
    expect(json.data.status).toBe('active')
    expect(bucket.keys()).toContain(`u/usr_demo/${fileId}`)

    const listed = await call('/files?status=active', { token: userToken })
    expect(listed.status).toBe(200)
    expect(listed.json.items.some((file: { id: string }) => file.id === fileId)).toBe(true)
  })

  it('downloads the stored payload unchanged', async () => {
    const response = await app.fetch(
      new Request(`${BASE}/files/${fileId}/download`, {
        headers: { authorization: `Bearer ${userToken}` },
      }),
      env,
    )
    expect(response.status).toBe(200)
    const buffer = await response.arrayBuffer()
    expect(new Uint8Array(buffer)).toEqual(payload)
  })

  it('updates metadata and stars a file', async () => {
    const { status, json } = await call(`/files/${fileId}`, {
      method: 'PATCH',
      token: userToken,
      body: { isStarred: true },
    })
    expect(status).toBe(200)
    expect(json.data.isStarred).toBe(true)
  })

  it('hides files that belong to another account', async () => {
    const { status } = await call(`/files/${fileId}`, { token: superAdminToken })
    expect(status).toBe(404)
  })

  it('exposes a share for the uploaded file and serves it publicly', async () => {
    const created = await call('/shares', {
      method: 'POST',
      token: userToken,
      body: {
        fileId,
        permission: 'download',
        name: nameCipher,
        wrappedFileKey: { ciphertext: 'd3JhcHBlZC1maWxlLWtleQ==', iv: 'BBBBBBBBBBBBBBBB' },
        maxDownloads: 1,
      },
    })
    expect(created.status).toBe(201)
    const token: string = created.json.data.token
    expect(token.length).toBeGreaterThan(20)
    const shareId: string = created.json.data.id

    const metadata = await app.fetch(new Request(`${BASE}/s/${token}`), env)
    expect(metadata.status).toBe(200)
    const metadataBody = (await metadata.json()) as { data: { sizeBytes: number } }
    expect(metadataBody.data.sizeBytes).toBe(payload.byteLength)

    const firstDownload = await app.fetch(new Request(`${BASE}/s/${token}/download`), env)
    expect(firstDownload.status).toBe(200)
    expect((await firstDownload.arrayBuffer()).byteLength).toBe(payload.byteLength)

    // maxDownloads = 1, so the second call must be refused.
    const secondDownload = await app.fetch(new Request(`${BASE}/s/${token}/download`), env)
    expect(secondDownload.status).toBe(410)

    const revoked = await call(`/shares/${shareId}`, { method: 'PATCH', token: userToken, body: { revoked: true } })
    expect(revoked.status).toBe(200)
    expect(revoked.json.data.revokedAt).not.toBeNull()
  })

  it('deletes the file and releases quota', async () => {
    const before = await call('/users/me/quota', { token: userToken })
    const { status } = await call(`/files/${fileId}`, { method: 'DELETE', token: userToken })
    expect(status).toBe(200)

    const after = await call('/users/me/quota', { token: userToken })
    expect(after.json.data.storageUsedBytes).toBe(before.json.data.storageUsedBytes - payload.byteLength)
    expect(bucket.keys()).not.toContain(`u/usr_demo/${fileId}`)
  })
})

describe('admin endpoints', () => {
  it('blocks regular users from admin routes', async () => {
    const { status, json } = await call('/admin/stats', { token: userToken })
    expect(status).toBe(403)
    expect(json.error.code).toBe('FORBIDDEN')
  })

  it('returns platform statistics', async () => {
    const { status, json } = await call('/admin/stats', { token: superAdminToken })
    expect(status).toBe(200)
    expect(json.data.users).toBe(5)
    expect(json.data.planBreakdown.length).toBeGreaterThan(0)
  })

  it('lists, filters and reads users', async () => {
    const list = await call('/admin/users?search=demo', { token: superAdminToken })
    expect(list.status).toBe(200)
    expect(list.json.items.length).toBe(1)
    expect(list.json.meta.total).toBe(1)

    const detail = await call('/admin/users/usr_demo', { token: superAdminToken })
    expect(detail.status).toBe(200)
    expect(detail.json.data.email).toBe('demo@myvault.local')
  })

  it('updates a user profile and status', async () => {
    const { status, json } = await call('/admin/users/usr_alice', {
      method: 'PATCH',
      token: superAdminToken,
      body: { displayName: 'Alice Updated', status: 'suspended' },
    })
    expect(status).toBe(200)
    expect(json.data.displayName).toBe('Alice Updated')
    expect(json.data.status).toBe('suspended')
  })

  it('refuses to let an admin mutate a super admin', async () => {
    const adminToken = await seedSession(db, 'usr_admin', 'ses_vitest_moderator')
    const read = await call('/admin/users/usr_super_admin', { token: adminToken })
    expect(read.status).toBe(200)

    const blocked = await call('/admin/users/usr_super_admin', {
      method: 'PATCH',
      token: adminToken,
      body: { displayName: 'Nope' },
    })
    expect(blocked.status).toBe(403)
  })
})

describe('admin governance', () => {
  it('changes a plan through the quota endpoint', async () => {
    const { status, json } = await call('/admin/users/usr_demo/quota', {
      method: 'PATCH',
      token: superAdminToken,
      body: { planSlug: 'pro' },
    })
    expect(status).toBe(200)
    expect(json.data.storageLimitBytes).toBeGreaterThan(0)

    const quota = await call('/users/me/quota', { token: userToken })
    expect(quota.json.data.planSlug).toBe('pro')

    const subscription = db
      .prepare("SELECT COUNT(*) AS total FROM subscriptions WHERE user_id = 'usr_demo' AND status = 'active'")
      .get() as { total: number }
    expect(Number(subscription.total)).toBe(1)
  })

  it('returns roles and permissions', async () => {
    const roles = await call('/admin/roles', { token: superAdminToken })
    expect(roles.status).toBe(200)
    expect(roles.json.data.map((role: { slug: string }) => role.slug)).toEqual(
      expect.arrayContaining(['super_admin', 'admin', 'user']),
    )

    const permissions = await call('/admin/permissions', { token: superAdminToken })
    expect(permissions.status).toBe(200)
    expect(permissions.json.data.length).toBeGreaterThan(0)
  })

  it('rewrites role permissions and rejects unknown ones', async () => {
    const known = await call('/admin/roles', { token: superAdminToken })
    const userRole = known.json.data.find((role: { slug: string }) => role.slug === 'user')
    const original: string[] = userRole.permissions

    const rejected = await call('/admin/roles/user/permissions', {
      method: 'PUT',
      token: superAdminToken,
      body: { permissions: ['not.a.permission'] },
    })
    expect(rejected.status).toBe(422)
    expect(rejected.json.error.code).toBe('VALIDATION_ERROR')

    const updated = await call('/admin/roles/user/permissions', {
      method: 'PUT',
      token: superAdminToken,
      body: { permissions: original },
    })
    expect(updated.status, JSON.stringify(updated.json)).toBe(200)
    expect([...updated.json.data.permissions].sort()).toEqual([...original].sort())
  })

  it('creates and updates plans', async () => {
    const created = await call('/admin/plans', {
      method: 'POST',
      token: superAdminToken,
      body: {
        slug: 'team',
        name: 'Team',
        storageLimitBytes: 500 * 1024 * 1024,
        maxFileSizeBytes: 50 * 1024 * 1024,
        maxShares: 50,
        priceCents: 500,
        currency: 'USD',
        isActive: true,
      },
    })
    expect(created.status).toBe(201)
    expect(created.json.data.slug).toBe('team')

    const updated = await call(`/admin/plans/${created.json.data.id}`, {
      method: 'PATCH',
      token: superAdminToken,
      body: {
        slug: 'team',
        name: 'Team Plus',
        storageLimitBytes: 1024 * 1024 * 1024,
        maxFileSizeBytes: 100 * 1024 * 1024,
        maxShares: 100,
        priceCents: 900,
        currency: 'USD',
        isActive: true,
      },
    })
    expect(updated.status).toBe(200)
    expect(updated.json.data.name).toBe('Team Plus')
  })
})

describe('admin settings and audit', () => {
  it('toggles maintenance mode for non-exempt routes', async () => {
    const on = await call('/admin/settings/maintenance_mode', {
      method: 'PUT',
      token: superAdminToken,
      body: { value: 'true' },
    })
    expect(on.status).toBe(200)

    const blocked = await call('/users/me', { token: userToken })
    expect(blocked.status).toBe(503)
    expect(blocked.json.error.code).toBe('MAINTENANCE')

    const health = await app.fetch(new Request(`${BASE}/meta/health`), env)
    expect(health.status).toBe(200)

    await call('/admin/settings/maintenance_mode', {
      method: 'PUT',
      token: superAdminToken,
      body: { value: 'false' },
    })
    const restored = await call('/users/me', { token: userToken })
    expect(restored.status).toBe(200)
  })

  it('lists audit events', async () => {
    const { status, json } = await call('/admin/audit?action=file.', { token: superAdminToken })
    expect(status).toBe(200)
    expect(json.items.length).toBeGreaterThan(0)
    expect(json.items[0].action.startsWith('file.')).toBe(true)
  })

  it('rejects self role changes and self deletion', async () => {
    const self = await call('/admin/users/usr_super_admin', {
      method: 'PATCH',
      token: superAdminToken,
      body: { role: 'user' },
    })
    expect(self.status).toBe(422)
    expect(self.json.error.code).toBe('VALIDATION_ERROR')

    const selfDelete = await call('/admin/users/usr_super_admin', { method: 'DELETE', token: superAdminToken })
    expect(selfDelete.status).toBe(422)
  })

  it('revokes sessions when suspending an account', async () => {
    await seedSession(db, 'usr_alice', 'ses_vitest_alice')
    const before = db
      .prepare("SELECT COUNT(*) AS total FROM sessions WHERE user_id = 'usr_alice' AND revoked_at IS NULL")
      .get() as { total: number }
    expect(Number(before.total)).toBeGreaterThan(0)

    await call('/admin/users/usr_alice', {
      method: 'PATCH',
      token: superAdminToken,
      body: { status: 'suspended' },
    })

    const after = db
      .prepare("SELECT COUNT(*) AS total FROM sessions WHERE user_id = 'usr_alice' AND revoked_at IS NULL")
      .get() as { total: number }
    expect(Number(after.total)).toBe(0)
  })
})

describe('authentication flow', () => {
  const email = 'nova@myvault.local'
  const authHash = 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVphYmNkZWZnaGk='
  const wrappedKey = {
    ciphertext: 'd3JhcHBlZC1rZXktY2lwaGVydGV4dA==',
    iv: 'AAAAAAAAAAAAAAAA',
    keyVersion: 1,
  }

  it('returns vault material from prelogin without leaking it for unknown emails', async () => {
    const known = await call('/auth/prelogin', { method: 'POST', body: { email: 'demo@myvault.local' } })
    expect(known.status).toBe(200)
    expect(known.json.data.vault.iterations).toBe(310000)
    expect(known.json.data.turnstileRequired).toBe(false)

    const unknown = await call('/auth/prelogin', { method: 'POST', body: { email: 'ghost@myvault.local' } })
    expect(unknown.status).toBe(200)
    expect(unknown.json.data.vault).toBeNull()
  })

  it('registers a new vault, issues a session and refuses duplicates', async () => {
    const payload = {
      email,
      displayName: 'Nova Tester',
      authHash,
      vault: {
        algorithm: 'PBKDF2-SHA256',
        iterations: 310000,
        saltAuth: 'c2FsdC1hdXRoLXNhbHQ=',
        saltKek: 'c2FsdC1rZWstc2FsdA==',
        wrappedKey,
      },
      recovery: {
        kdfSalt: 'cmVjb3Zlcnktc2FsdA==',
        kdfIterations: 310000,
        wrappedKey,
        verifier: 'a'.repeat(64),
      },
    }

    const created = await call('/auth/register', { method: 'POST', body: payload })
    expect(created.status).toBe(201)
    expect(created.json.data.user.email).toBe(email)
    expect(created.json.data.user.role).toBe('user')
    expect(created.json.data.quota.planSlug).toBe('free')
    expect(created.json.data.session.token.length).toBeGreaterThan(20)

    const duplicate = await call('/auth/register', { method: 'POST', body: payload })
    expect(duplicate.status).toBe(409)
    expect(duplicate.json.error.code).toBe('CONFLICT')
  })

  it('signs in with the same auth hash and rejects a wrong one', async () => {
    const wrong = await call('/auth/login', {
      method: 'POST',
      body: { email, authHash: 'd3JvbmctYXV0aC1oYXNoLXZhbHVlLXRoYXQtaXMtbG9uZy1lbm91Z2g=' },
    })
    expect(wrong.status).toBe(401)

    const login = await call('/auth/login', { method: 'POST', body: { email, authHash } })
    expect(login.status).toBe(200)
    expect(login.json.data.session.id).toBeDefined()
    expect(login.json.data.session.expiresAt).toBeDefined()

    const me = await call('/auth/me', { token: login.json.data.session.token })
    expect(me.status).toBe(200)
    expect(me.json.data.user.email).toBe(email)

    const logout = await call('/auth/logout', { method: 'POST', token: login.json.data.session.token })
    expect(logout.status).toBe(200)
    expect(logout.json.data.revoked).toBe(true)

    const afterLogout = await call('/users/me', { token: login.json.data.session.token })
    expect(afterLogout.status).toBe(401)
  })

  it('refuses to log in a suspended account', async () => {
    const { status, json } = await call('/auth/login', {
      method: 'POST',
      body: { email: 'suspended@myvault.local', authHash },
    })
    expect(status).toBe(403)
    expect(json.error.code).toBe('ACCOUNT_SUSPENDED')
  })
})

/**
 * Regression tests for the hardening described in SECURITY_AUDIT.md. Each case pins a
 * behaviour that used to fail open, so a future refactor cannot silently undo it.
 */
describe('security regressions', () => {
  const payload = new Uint8Array(64).fill(7)
  const wrappedFileKey = { ciphertext: 'd3JhcHBlZC1maWxlLWtleQ==', iv: 'BBBBBBBBBBBBBBBB' }

  async function uploadFile(): Promise<string> {
    const init = await call('/files/init', {
      method: 'POST',
      token: userToken,
      body: {
        name: nameCipher,
        mimeType: 'application/octet-stream',
        sizeBytes: payload.byteLength,
        originalSizeBytes: payload.byteLength,
      },
    })
    expect(init.status, JSON.stringify(init.json)).toBe(201)
    const fileId: string = init.json.data.file.id
    const stored = await call(`/files/${fileId}/content`, {
      method: 'PUT',
      token: userToken,
      raw: payload,
      headers: { 'content-length': String(payload.byteLength) },
    })
    expect(stored.status, JSON.stringify(stored.json)).toBe(200)
    return fileId
  }

  async function createShare(fileId: string, permission: 'view' | 'download'): Promise<string> {
    const created = await call('/shares', {
      method: 'POST',
      token: userToken,
      body: { fileId, permission, name: nameCipher, wrappedFileKey },
    })
    expect(created.status, JSON.stringify(created.json)).toBe(201)
    return created.json.data.token
  }

  it('fails closed when token hashing would use a public pepper in production', async () => {
    const publicPepper: Env = { ...env, ENVIRONMENT: 'production', TOKEN_PEPPER: 'dev-only-pepper-change-me' }
    const rejected = await app.fetch(new Request(`${BASE}/s/unknown-share-token`), publicPepper)
    expect(rejected.status).toBe(500)
    const body = (await rejected.json()) as { error: { code: string } }
    expect(body.error.code).toBe(ERRORS.internal)

    const noPepper: Env = { ...env, ENVIRONMENT: 'production', TOKEN_PEPPER: undefined }
    const missing = await app.fetch(new Request(`${BASE}/s/unknown-share-token`), noPepper)
    expect(missing.status).toBe(500)
  })

  it('does not echo arbitrary origins in production CORS responses', async () => {
    const production: Env = { ...env, ENVIRONMENT: 'production' }
    const blocked = await app.fetch(
      new Request(`${BASE}/meta/health`, { headers: { origin: 'https://evil.example' } }),
      production,
    )
    expect(blocked.status).toBe(200)
    expect(blocked.headers.get('access-control-allow-origin')).toBeNull()

    const allowed = await app.fetch(
      new Request(`${BASE}/meta/health`, { headers: { origin: 'http://localhost:5173' } }),
      production,
    )
    expect(allowed.headers.get('access-control-allow-origin')).toBe('http://localhost:5173')

    // Dev-only defaults are not allowlisted once the environment is production.
    const devOnly = await app.fetch(
      new Request(`${BASE}/meta/health`, { headers: { origin: 'http://localhost:4173' } }),
      production,
    )
    expect(devOnly.headers.get('access-control-allow-origin')).toBeNull()
  })


  it('refuses to download a file through a view-only share link', async () => {
    const fileId = await uploadFile()
    const token = await createShare(fileId, 'view')

    const metadata = await app.fetch(new Request(`${BASE}/s/${token}`), env)
    expect(metadata.status).toBe(200)

    const download = await app.fetch(new Request(`${BASE}/s/${token}/download`), env)
    expect(download.status).toBe(403)
    expect(((await download.json()) as { error: { code: string } }).error.code).toBe(ERRORS.forbidden)
  })

  it('keeps the active share counter aligned across revoke and restore cycles', async () => {
    const fileId = await uploadFile()
    await createShare(fileId, 'download')
    const listed = await call(`/shares?fileId=${fileId}`, { token: userToken })
    const shareId: string = listed.json.items[0]?.id ?? ''
    expect(shareId).not.toBe('')

    const before = (await call('/users/me/quota', { token: userToken })).json.data.shareCount as number

    for (let cycle = 0; cycle < 2; cycle += 1) {
      const revoked = await call(`/shares/${shareId}`, {
        method: 'PATCH',
        token: userToken,
        body: { revoked: true },
      })
      expect(revoked.status).toBe(200)
      const afterRevoke = (await call('/users/me/quota', { token: userToken })).json.data.shareCount
      expect(afterRevoke).toBe(before - 1)

      const restored = await call(`/shares/${shareId}`, {
        method: 'PATCH',
        token: userToken,
        body: { revoked: false },
      })
      expect(restored.status).toBe(200)
      const afterRestore = (await call('/users/me/quota', { token: userToken })).json.data.shareCount
      expect(afterRestore).toBe(before)
    }

    const activeInDb = db
      .prepare("SELECT COUNT(*) AS total FROM shares WHERE owner_id = 'usr_demo' AND revoked_at IS NULL")
      .get() as { total: number }
    const quotaInDb = db
      .prepare("SELECT share_count AS total FROM user_quotas WHERE user_id = 'usr_demo'")
      .get() as { total: number }
    expect(Number(quotaInDb.total)).toBe(Number(activeInDb.total))
  })

  it('stops serving a public link once the owner is suspended', async () => {
    const fileId = await uploadFile()
    const token = await createShare(fileId, 'download')

    const live = await app.fetch(new Request(`${BASE}/s/${token}`), env)
    expect(live.status).toBe(200)

    const suspend = await call('/admin/users/usr_demo', {
      method: 'PATCH',
      token: superAdminToken,
      body: { status: 'suspended' },
    })
    expect(suspend.status, JSON.stringify(suspend.json)).toBe(200)

    const blocked = await app.fetch(new Request(`${BASE}/s/${token}`), env)
    expect(blocked.status).toBe(410)
    expect(((await blocked.json()) as { error: { code: string } }).error.code).toBe(ERRORS.shareRevoked)

    const unsuspend = await call('/admin/users/usr_demo', {
      method: 'PATCH',
      token: superAdminToken,
      body: { status: 'active' },
    })
    expect(unsuspend.status).toBe(200)
  })


  it('stops a delegated roles.write admin from widening its own role', async () => {
    const roles = (await call('/admin/roles', { token: superAdminToken })).json.data as Array<{
      slug: string
      permissions: string[]
    }>
    const adminPermissions = [...roles.find((role) => role.slug === 'admin')!.permissions]
    const userPermissions = [...roles.find((role) => role.slug === 'user')!.permissions]

    const grant = await call('/admin/roles/admin/permissions', {
      method: 'PUT',
      token: superAdminToken,
      body: { permissions: [...adminPermissions, 'roles.read', 'roles.write'] },
    })
    expect(grant.status, JSON.stringify(grant.json)).toBe(200)

    try {
      const adminToken = await seedSession(db, 'usr_admin', 'ses_vitest_escalation')

      const ownRole = await call('/admin/roles/admin/permissions', {
        method: 'PUT',
        token: adminToken,
        body: { permissions: [...adminPermissions, 'roles.read', 'roles.write', 'system_settings.write'] },
      })
      expect(ownRole.status).toBe(403)
      expect(ownRole.json.error.code).toBe(ERRORS.forbidden)

      const beyondOwnRights = await call('/admin/roles/user/permissions', {
        method: 'PUT',
        token: adminToken,
        body: { permissions: [...userPermissions, 'users.delete'] },
      })
      expect(beyondOwnRights.status).toBe(403)
      expect(beyondOwnRights.json.error.code).toBe(ERRORS.forbidden)
    } finally {
      const restored = await call('/admin/roles/admin/permissions', {
        method: 'PUT',
        token: superAdminToken,
        body: { permissions: adminPermissions },
      })
      expect(restored.status).toBe(200)
    }
  })

  it('refuses account recovery for a suspended account', async () => {
    const wrapped = { ciphertext: 'd3JhcHBlZC1rZXktY2lwaGVydGV4dA==', iv: 'AAAAAAAAAAAAAAAA', keyVersion: 1 }
    const { status, json } = await call('/auth/recover', {
      method: 'POST',
      body: {
        email: 'suspended@myvault.local',
        recoveryVerifier: 'a'.repeat(64),
        authHash: 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVphYmNkZWZnaGk=',
        vault: {
          algorithm: 'PBKDF2-SHA256',
          iterations: 310000,
          saltAuth: 'c2FsdC1hdXRoLXNhbHQ=',
          saltKek: 'c2FsdC1rZWstc2FsdA==',
          wrappedKey: wrapped,
        },
        recovery: {
          kdfSalt: 'cmVjb3Zlcnktc2FsdA==',
          kdfIterations: 310000,
          wrappedKey: wrapped,
          verifier: 'a'.repeat(64),
        },
      },
    })
    expect(status).toBe(403)
    expect(json.error.code).toBe('ACCOUNT_SUSPENDED')
  })

  it('resets email verification when the address changes', async () => {
    // The suspend test above revoked the original session, so mint a fresh one.
    const token = await seedSession(db, 'usr_demo', 'ses_vitest_email')
    db.prepare("UPDATE users SET email_verified = 1 WHERE id = 'usr_demo'").run()
    const updated = await call('/users/me', {
      method: 'PATCH',
      token,
      body: { email: 'demo.renamed@myvault.local' },
    })
    expect(updated.status, JSON.stringify(updated.json)).toBe(200)

    const row = db.prepare("SELECT email, email_verified FROM users WHERE id = 'usr_demo'").get() as {
      email: string
      email_verified: number
    }
    expect(row.email).toBe('demo.renamed@myvault.local')
    expect(Number(row.email_verified)).toBe(0)

    const restore = await call('/users/me', {
      method: 'PATCH',
      token,
      body: { email: 'demo@myvault.local' },
    })
    expect(restore.status).toBe(200)
  })
})
