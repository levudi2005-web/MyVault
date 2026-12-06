import { Hono } from 'hono'
import { AUDIT_ACTIONS, ERRORS, type UserStatus } from '../../shared/constants'
import { pageQuerySchema, shareCreateSchema, shareUpdateSchema } from '../../shared/schemas'
import type { ShareDto } from '../../shared/types'
import type { AppBindings } from '../env'
import { auditStatement, writeAudit } from '../lib/audit'
import { hashIp, hashToken, tokenPepper } from '../lib/crypto'
import { all, count, first, run } from '../lib/db'
import { ApiError } from '../lib/errors'
import { createId, isExpired, nowIso, randomToken } from '../lib/ids'
import { mapPublicShare, mapShare, type ShareRow } from '../lib/mappers'
import { assertCanShare, loadQuota } from '../lib/quotas'
import { clientIp, enforceRateLimit } from '../lib/rate-limit'
import { jsonCreated, jsonItems, jsonOk, pageMeta, type AppContext } from '../lib/response'
import { parseBody, parseQuery, requireParam } from '../lib/validate'
import { requireAuth } from '../middleware/auth'

export const shareRoutes = new Hono<AppBindings>()
export const publicShareRoutes = new Hono<AppBindings>()

shareRoutes.use('*', requireAuth)

interface ShareFileRow {
  id: string
  user_id: string
  folder_id: string | null
  r2_key: string
  size_bytes: number
  mime_type: string
  status: string
}

interface ShareWithOwnerRow extends ShareRow {
  owner_status: UserStatus
}

async function findOwnedShare(db: AppBindings['Bindings']['DB'], ownerId: string, shareId: string) {
  const row = await first<ShareRow>(db.prepare('SELECT * FROM shares WHERE id = ? AND owner_id = ?').bind(shareId, ownerId))
  if (!row) throw ApiError.notFound('Share not found')
  return row
}

/** The owner's status travels with the token lookup so suspended accounts stop serving files. */
async function loadShareByToken(db: AppBindings['Bindings']['DB'], token: string, pepper: string) {
  const tokenHash = await hashToken(token, pepper)
  return first<ShareWithOwnerRow>(
    db
      .prepare(
        `SELECT s.*, u.status AS owner_status
           FROM shares s
           JOIN users u ON u.id = s.owner_id
          WHERE s.token_hash = ?
          LIMIT 1`,
      )
      .bind(tokenHash),
  )
}

async function loadShareFile(db: AppBindings['Bindings']['DB'], share: ShareRow) {
  return first<ShareFileRow>(
    db
      .prepare('SELECT id, user_id, folder_id, r2_key, size_bytes, mime_type, status FROM encrypted_files WHERE id = ?')
      .bind(share.file_id),
  )
}

type ShareAccessAction = 'metadata' | 'unlock' | 'download' | 'failed_password' | 'expired'

async function logShareAccess(c: AppContext, shareId: string, action: ShareAccessAction): Promise<void> {
  try {
    const ip = clientIp(c)
    const ipHash = ip === 'unknown' ? null : await hashIp(ip, tokenPepper(c.env))
    await run(
      c.env.DB.prepare(
        'INSERT INTO share_access_logs (id, share_id, action, ip_hash, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(
        createId('sal'),
        shareId,
        action,
        ipHash,
        (c.req.header('user-agent') ?? 'unknown').slice(0, 300),
        nowIso(),
      ),
    )
  } catch (error) {
    console.error('share_access_log_failed', { shareId, action, error: String(error) })
  }
}

shareRoutes.get('/', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const query = parseQuery(c, pageQuerySchema)
  const params = new URL(c.req.url).searchParams
  const fileId = params.get('fileId')
  const state = params.get('state')
  const offset = (query.page - 1) * query.pageSize

  const filters: string[] = ['owner_id = ?']
  const values: unknown[] = [user.id]
  if (fileId) {
    filters.push('file_id = ?')
    values.push(fileId)
  }
  if (state === 'active') {
    filters.push("revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)")
    values.push(nowIso())
  } else if (state === 'revoked') {
    filters.push('revoked_at IS NOT NULL')
  }
  const where = filters.join(' AND ')

  const [rows, total] = await Promise.all([
    all<ShareRow>(
      c.env.DB.prepare(`SELECT * FROM shares WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`).bind(
        ...values,
        query.pageSize,
        offset,
      ),
    ),
    count(c.env.DB.prepare(`SELECT COUNT(*) AS total FROM shares WHERE ${where}`).bind(...values)),
  ])

  return jsonItems(c, rows.map(mapShare), pageMeta(query.page, query.pageSize, total))
})

shareRoutes.post('/', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const body = await parseBody(c, shareCreateSchema)

  const file = await first<ShareFileRow>(
    c.env.DB.prepare(
      "SELECT id, user_id, folder_id, r2_key, size_bytes, mime_type, status FROM encrypted_files WHERE id = ? AND user_id = ? AND status = 'active'",
    ).bind(body.fileId, user.id),
  )
  if (!file) throw ApiError.notFound('File not found')

  const quota = await loadQuota(c.env.DB, user.id)
  assertCanShare(quota, quota.shareCount)

  const token = randomToken(24)
  const tokenHash = await hashToken(token, tokenPepper(c.env))
  const id = createId('shr')
  const now = nowIso()
  const isPasswordProtected = body.kdf ? 1 : 0

  const quotaStatement = c.env.DB.prepare(
    `UPDATE user_quotas SET share_count = share_count + 1, updated_at = ?
      WHERE user_id = ? AND share_count < ?`,
  ).bind(now, user.id, quota.maxShares)

  const results = await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO shares
         (id, owner_id, file_id, token_hash, permission, name_cipher, name_iv, wrapped_file_key, wrapped_file_key_iv,
          kdf_salt, kdf_iterations, is_password_protected, expires_at, max_downloads, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      id,
      user.id,
      file.id,
      tokenHash,
      body.permission,
      body.name.ciphertext,
      body.name.iv,
      body.wrappedFileKey.ciphertext,
      body.wrappedFileKey.iv,
      body.kdf?.salt ?? null,
      body.kdf?.iterations ?? null,
      isPasswordProtected,
      body.expiresAt ?? null,
      body.maxDownloads ?? null,
      now,
      now,
    ),
    quotaStatement,
    await auditStatement(c, {
      action: AUDIT_ACTIONS.shareCreate,
      targetType: 'share',
      targetId: id,
      metadata: { fileId: file.id, permission: body.permission },
    }),
  ])

  const quotaChanges = results[1]?.meta.changes ?? 0
  if (quotaChanges === 0) {
    // Roll the insert back so a failed quota claim does not leave an unusable share behind.
    await run(c.env.DB.prepare('DELETE FROM shares WHERE id = ?').bind(id))
    throw ApiError.quota('You have reached the active share limit of your plan')
  }

  const row = await first<ShareRow>(c.env.DB.prepare('SELECT * FROM shares WHERE id = ?').bind(id))
  if (!row) throw ApiError.internal('Share disappeared after write')
  const dto: ShareDto = { ...mapShare(row), token }
  return jsonCreated(c, dto)
})

shareRoutes.patch('/:id', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  const body = await parseBody(c, shareUpdateSchema)
  const share = await findOwnedShare(c.env.DB, user.id, id)
  const now = nowIso()

  const revoking = body.revoked === true && share.revoked_at === null
  const restoring = body.revoked === false && share.revoked_at !== null

  // Re-activating a link must claim a fresh slot on the plan, otherwise repeated
  // revoke/restore cycles would let a user exceed maxShares while keeping one share
  // and would keep decrementing the counter below the real active share count.
  let claimedShareSlot = false
  if (restoring) {
    const quota = await loadQuota(c.env.DB, user.id)
    assertCanShare(quota, quota.shareCount)
    const claimed = await run(
      c.env.DB.prepare(
        `UPDATE user_quotas SET share_count = share_count + 1, updated_at = ?
          WHERE user_id = ? AND share_count < ?`,
      ).bind(now, user.id, quota.maxShares),
    )
    if (claimed === 0) throw ApiError.quota('You have reached the active share limit of your plan')
    claimedShareSlot = true
  }

  const statements: Parameters<AppBindings['Bindings']['DB']['batch']>[0] = []

  if (revoking) {
    statements.push(
      c.env.DB.prepare(
        `UPDATE user_quotas SET share_count = MAX(0, share_count - 1), updated_at = ?
          WHERE user_id = ? AND EXISTS (SELECT 1 FROM shares WHERE id = ? AND revoked_at IS NULL)`,
      ).bind(now, user.id, id),
    )
  }

  statements.push(
    c.env.DB.prepare(
      `UPDATE shares SET
         permission = COALESCE(?, permission),
         expires_at = CASE WHEN ? = 1 THEN ? ELSE expires_at END,
         max_downloads = CASE WHEN ? = 1 THEN ? ELSE max_downloads END,
         revoked_at = CASE
           WHEN ? = 1 THEN ?
           WHEN ? = 1 THEN NULL
           ELSE revoked_at
         END,
         updated_at = ?
       WHERE id = ? AND owner_id = ?`,
    ).bind(
      body.permission ?? null,
      body.expiresAt === undefined ? 0 : 1,
      body.expiresAt ?? null,
      body.maxDownloads === undefined ? 0 : 1,
      body.maxDownloads ?? null,
      revoking ? 1 : 0,
      now,
      restoring ? 1 : 0,
      now,
      id,
      user.id,
    ),
  )

  statements.push(
    await auditStatement(c, {
      action: AUDIT_ACTIONS.shareRevoke,
      targetType: 'share',
      targetId: id,
      metadata: { revoked: revoking, restored: restoring },
    }),
  )

  await c.env.DB.batch(statements).catch(async (error: unknown) => {
    if (claimedShareSlot) {
      // Best-effort compensation so a failed update cannot leak a share slot.
      await run(
        c.env.DB.prepare(
          'UPDATE user_quotas SET share_count = MAX(0, share_count - 1), updated_at = ? WHERE user_id = ?',
        ).bind(nowIso(), user.id),
      )
    }
    throw error
  })

  const row = await findOwnedShare(c.env.DB, user.id, id)
  return jsonOk(c, mapShare(row))
})

shareRoutes.delete('/:id', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  const share = await findOwnedShare(c.env.DB, user.id, id)
  const now = nowIso()

  const statements: Parameters<AppBindings['Bindings']['DB']['batch']>[0] = []
  if (share.revoked_at === null) {
    statements.push(
      c.env.DB.prepare(
        `UPDATE user_quotas SET share_count = MAX(0, share_count - 1), updated_at = ?
          WHERE user_id = ? AND EXISTS (SELECT 1 FROM shares WHERE id = ? AND revoked_at IS NULL)`,
      ).bind(now, user.id, id),
    )
  }
  statements.push(c.env.DB.prepare('DELETE FROM shares WHERE id = ? AND owner_id = ?').bind(id, user.id))

  await c.env.DB.batch(statements)
  await writeAudit(c, {
    action: AUDIT_ACTIONS.shareRevoke,
    targetType: 'share',
    targetId: id,
    metadata: { deleted: true },
  })
  return jsonOk(c, { deleted: true })
})

/** Public endpoints: no session, rate limited per IP. The token is the only credential. */
async function resolvePublicShare(c: AppContext) {
  const token = requireParam(c, 'token')
  const share = await loadShareByToken(c.env.DB, token, tokenPepper(c.env))
  if (!share) throw ApiError.notFound('This link does not exist')
  if (share.owner_status !== 'active') {
    throw new ApiError(ERRORS.shareRevoked, 'This link is no longer available', 410)
  }
  if (share.revoked_at) throw new ApiError(ERRORS.shareRevoked, 'This link has been revoked', 410)
  if (isExpired(share.expires_at)) {
    await logShareAccess(c, share.id, 'expired')
    throw new ApiError(ERRORS.shareExpired, 'This link has expired', 410)
  }
  if (share.max_downloads !== null && share.download_count >= share.max_downloads) {
    throw new ApiError(ERRORS.shareExhausted, 'This link has reached its download limit', 410)
  }
  const file = await loadShareFile(c.env.DB, share)
  if (!file || file.status !== 'active') throw ApiError.notFound('The shared file is no longer available')
  return { token, share, file }
}

publicShareRoutes.get('/:token', async (c) => {
  await enforceRateLimit(c.env.DB, `share:${clientIp(c)}`, 'sharePublic')
  const { token, share, file } = await resolvePublicShare(c)
  await logShareAccess(c, share.id, 'metadata')
  return jsonOk(c, mapPublicShare(share, Number(file.size_bytes), file.mime_type, token))
})

publicShareRoutes.get('/:token/download', async (c) => {
  await enforceRateLimit(c.env.DB, `share-dl:${clientIp(c)}`, 'sharePublic')
  const { share, file } = await resolvePublicShare(c)
  if (share.permission !== 'download') {
    throw ApiError.forbidden('This link only allows in-browser preview, not download')
  }

  // Atomic claim guards against concurrent downloads slipping past max_downloads.
  const now = nowIso()
  const claimed = await run(
    c.env.DB.prepare(
      `UPDATE shares SET download_count = download_count + 1, updated_at = ?
        WHERE id = ? AND revoked_at IS NULL
          AND (expires_at IS NULL OR expires_at > ?)
          AND (max_downloads IS NULL OR download_count < max_downloads)`,
    ).bind(now, share.id, now),
  )
  if (claimed === 0) throw new ApiError(ERRORS.shareExhausted, 'This link has reached its download limit', 410)

  const object = await c.env.BUCKET.get(file.r2_key)
  if (!object) throw ApiError.notFound('The shared file is no longer available')

  await logShareAccess(c, share.id, 'download')

  return new Response(object.body, {
    status: 200,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(object.size ?? file.size_bytes),
      'Content-Disposition': 'attachment',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
})
