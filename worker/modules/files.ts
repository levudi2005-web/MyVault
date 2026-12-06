import { Hono } from 'hono'
import { AUDIT_ACTIONS, API_PREFIX, MAX_ENCRYPTED_FILE_BYTES } from '../../shared/constants'
import { fileInitSchema, fileListQuerySchema, fileUpdateSchema } from '../../shared/schemas'
import type { FileInitResult } from '../../shared/types'
import type { AppBindings } from '../env'
import { writeAudit } from '../lib/audit'
import { all, count, first, run } from '../lib/db'
import { ApiError } from '../lib/errors'
import { createId, nowIso } from '../lib/ids'
import { mapFile, type FileRow } from '../lib/mappers'
import { assertCanUpload, loadQuota } from '../lib/quotas'
import { jsonCreated, jsonItems, jsonOk, pageMeta } from '../lib/response'
import { parseBody, parseQuery, requireParam } from '../lib/validate'
import { requireAuth } from '../middleware/auth'

export const fileRoutes = new Hono<AppBindings>()

fileRoutes.use('*', requireAuth)

async function findOwnedFile(db: AppBindings['Bindings']['DB'], userId: string, fileId: string) {
  const row = await first<FileRow>(
    db.prepare('SELECT * FROM encrypted_files WHERE id = ? AND user_id = ?').bind(fileId, userId),
  )
  if (!row) throw ApiError.notFound('File not found')
  return row
}

async function assertFolderOwnership(db: AppBindings['Bindings']['DB'], userId: string, folderId: string) {
  const row = await first<{ id: string }>(
    db.prepare('SELECT id FROM folders WHERE id = ? AND user_id = ? LIMIT 1').bind(folderId, userId),
  )
  if (!row) throw ApiError.notFound('Folder not found')
}

/** Releases a previously reserved quota slot when an upload cannot complete. */
async function releaseQuota(db: AppBindings['Bindings']['DB'], userId: string, sizeBytes: number) {
  await run(
    db.prepare(
      `UPDATE user_quotas SET storage_used_bytes = MAX(0, storage_used_bytes - ?),
              file_count = MAX(0, file_count - 1), updated_at = ? WHERE user_id = ?`,
    ).bind(sizeBytes, nowIso(), userId),
  )
}

fileRoutes.get('/', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const query = parseQuery(c, fileListQuerySchema)
  const offset = (query.page - 1) * query.pageSize

  const filters: string[] = ['user_id = ?']
  const params: unknown[] = [user.id]
  if (query.folderId) {
    filters.push('folder_id = ?')
    params.push(query.folderId)
  }
  if (query.starred !== undefined) {
    filters.push('is_starred = ?')
    params.push(query.starred ? 1 : 0)
  }
  if (query.status) {
    filters.push('status = ?')
    params.push(query.status)
  }
  const where = filters.join(' AND ')
  const order = query.sort === 'size' ? 'size_bytes' : query.sort === 'created' ? 'created_at' : 'updated_at'
  const direction = query.order === 'asc' ? 'ASC' : 'DESC'

  const [rows, total] = await Promise.all([
    all<FileRow>(
      c.env.DB.prepare(`SELECT * FROM encrypted_files WHERE ${where} ORDER BY ${order} ${direction} LIMIT ? OFFSET ?`).bind(
        ...params,
        query.pageSize,
        offset,
      ),
    ),
    count(c.env.DB.prepare(`SELECT COUNT(*) AS total FROM encrypted_files WHERE ${where}`).bind(...params)),
  ])

  return jsonItems(c, rows.map(mapFile), pageMeta(query.page, query.pageSize, total))
})

fileRoutes.post('/init', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const body = await parseBody(c, fileInitSchema)

  const quota = await loadQuota(c.env.DB, user.id)
  assertCanUpload(quota, body.sizeBytes)
  if (body.folderId) await assertFolderOwnership(c.env.DB, user.id, body.folderId)

  const id = createId('file')
  const now = nowIso()

  // Reserve the quota slot atomically; a competing upload cannot oversell the plan.
  const reserved = await run(
    c.env.DB.prepare(
      `UPDATE user_quotas
          SET storage_used_bytes = storage_used_bytes + ?, file_count = file_count + 1, updated_at = ?
        WHERE user_id = ? AND storage_used_bytes + ? <= storage_limit_bytes`,
    ).bind(body.sizeBytes, now, user.id, body.sizeBytes),
  )
  if (reserved === 0) throw ApiError.quota('Not enough storage left in your plan')

  try {
    await run(
      c.env.DB.prepare(
        `INSERT INTO encrypted_files
           (id, user_id, folder_id, name_cipher, name_iv, size_bytes, original_size_bytes, mime_type,
            status, key_version, r2_key, checksum, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, ?, ?, ?, ?)`,
      ).bind(
        id,
        user.id,
        body.folderId ?? null,
        body.name.ciphertext,
        body.name.iv,
        body.sizeBytes,
        body.originalSizeBytes,
        body.mimeType,
        `u/${user.id}/${id}`,
        body.checksum ?? null,
        now,
        now,
      ),
    )
  } catch (error) {
    await releaseQuota(c.env.DB, user.id, body.sizeBytes)
    throw error
  }

  const result: FileInitResult = {
    file: mapFile(await findOwnedFile(c.env.DB, user.id, id)),
    uploadUrl: `${API_PREFIX}/files/${id}/content`,
  }
  return jsonCreated(c, result)
})

fileRoutes.put('/:id/content', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  const row = await findOwnedFile(c.env.DB, user.id, id)
  if (row.status !== 'pending') throw ApiError.conflict('This file already has an uploaded payload')

  const declaredHeader = c.req.header('content-length')
  const declared = declaredHeader === undefined ? null : Number.parseInt(declaredHeader, 10)
  if (declared !== null && (!Number.isFinite(declared) || declared !== Number(row.size_bytes))) {
    throw ApiError.validation('Payload size does not match the declared size')
  }
  if (declared !== null && declared > MAX_ENCRYPTED_FILE_BYTES) {
    throw ApiError.validation('Payload exceeds the maximum encrypted file size')
  }

  const payload = c.req.raw.body
  if (!payload) throw ApiError.validation('Upload body is empty')

  // Stream the ciphertext straight into R2. Buffering it would pin the whole file inside
  // the isolate (128 MiB memory limit) and cap real uploads far below the plan limit, so
  // the authoritative size check reads the R2 metadata right after the write instead.
  const r2Key = row.r2_key ?? `u/${user.id}/${id}`
  await c.env.BUCKET.put(r2Key, payload, {
    httpMetadata: { contentType: 'application/octet-stream' },
  })

  const stored = await c.env.BUCKET.head(r2Key)
  if (!stored || Number(stored.size) !== Number(row.size_bytes)) {
    await c.env.BUCKET.delete(r2Key).catch((error: unknown) => {
      console.warn('r2_rollback_failed', { fileId: id, message: String(error) })
    })
    await releaseQuota(c.env.DB, user.id, Number(row.size_bytes))
    await run(c.env.DB.prepare('DELETE FROM encrypted_files WHERE id = ? AND user_id = ?').bind(id, user.id))
    if (!stored) throw ApiError.internal('Upload verification failed, please retry')
    throw ApiError.validation('Payload size does not match the declared size')
  }

  const now = nowIso()
  await run(
    c.env.DB.prepare(
      `UPDATE encrypted_files SET status = 'active', r2_key = ?, original_size_bytes = COALESCE(original_size_bytes, ?),
              updated_at = ? WHERE id = ? AND user_id = ?`,
    ).bind(r2Key, Number(stored.size), now, id, user.id),
  )

  await writeAudit(c, {
    action: AUDIT_ACTIONS.fileUpload,
    targetType: 'file',
    targetId: id,
    metadata: { sizeBytes: Number(row.size_bytes) },
  })

  const updated = await findOwnedFile(c.env.DB, user.id, id)
  return jsonOk(c, mapFile(updated))
})

fileRoutes.get('/:id', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  const row = await findOwnedFile(c.env.DB, user.id, id)
  return jsonOk(c, mapFile(row))
})

fileRoutes.get('/:id/download', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  const row = await findOwnedFile(c.env.DB, user.id, id)
  if (row.status !== 'active') throw ApiError.conflict('This file has no stored payload')

  const r2Key = row.r2_key ?? `u/${user.id}/${id}`
  const object = await c.env.BUCKET.get(r2Key)
  if (!object) throw ApiError.notFound('Stored payload not found')

  await writeAudit(c, {
    action: AUDIT_ACTIONS.fileDownload,
    targetType: 'file',
    targetId: row.id,
    metadata: { sizeBytes: Number(row.size_bytes) },
  })

  return new Response(object.body, {
    status: 200,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(object.size ?? row.size_bytes),
      'Cache-Control': 'private, no-store',
      'Content-Disposition': 'attachment',
      'X-Content-Type-Options': 'nosniff',
    },
  })
})

fileRoutes.patch('/:id', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  const body = await parseBody(c, fileUpdateSchema)
  await findOwnedFile(c.env.DB, user.id, id)
  if (body.folderId) await assertFolderOwnership(c.env.DB, user.id, body.folderId)

  const changes = await run(
    c.env.DB.prepare(
      `UPDATE encrypted_files SET
         name_cipher = COALESCE(?, name_cipher),
         name_iv = COALESCE(?, name_iv),
         folder_id = CASE WHEN ? = 1 THEN ? ELSE folder_id END,
         is_starred = COALESCE(?, is_starred),
         updated_at = ?
       WHERE id = ? AND user_id = ?`,
    ).bind(
      body.name?.ciphertext ?? null,
      body.name?.iv ?? null,
      body.folderId === undefined ? 0 : 1,
      body.folderId ?? null,
      body.isStarred === undefined ? null : body.isStarred ? 1 : 0,
      nowIso(),
      id,
      user.id,
    ),
  )
  if (changes === 0) throw ApiError.notFound('File not found')

  await writeAudit(c, { action: AUDIT_ACTIONS.fileUpdate, targetType: 'file', targetId: id })
  const updated = await findOwnedFile(c.env.DB, user.id, id)
  return jsonOk(c, mapFile(updated))
})

fileRoutes.delete('/:id', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  const row = await findOwnedFile(c.env.DB, user.id, id)

  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM encrypted_files WHERE id = ? AND user_id = ?').bind(id, user.id),
    c.env.DB.prepare(
      `UPDATE user_quotas
          SET storage_used_bytes = MAX(0, storage_used_bytes - ?),
              file_count = MAX(0, file_count - 1),
              updated_at = ?
        WHERE user_id = ?`,
    ).bind(Number(row.size_bytes), nowIso(), user.id),
  ])

  try {
    await c.env.BUCKET.delete(row.r2_key ?? `u/${user.id}/${id}`)
  } catch (error) {
    console.warn('r2_delete_failed', { fileId: id, message: error instanceof Error ? error.message : String(error) })
  }

  await writeAudit(c, {
    action: AUDIT_ACTIONS.fileDelete,
    targetType: 'file',
    targetId: id,
    metadata: { sizeBytes: Number(row.size_bytes) },
  })
  return jsonOk(c, { deleted: true })
})
