import { Hono } from 'hono'
import { pageQuerySchema, qrHistoryCreateSchema, vaultItemCreateSchema, vaultItemUpdateSchema } from '../../shared/schemas'
import type { QrHistoryItemDto } from '../../shared/types'
import type { AppBindings } from '../env'
import { all, count, first, run } from '../lib/db'
import { ApiError } from '../lib/errors'
import { createId, nowIso } from '../lib/ids'
import { mapVaultItem, type VaultItemRow } from '../lib/mappers'
import { jsonCreated, jsonItems, jsonOk, pageMeta } from '../lib/response'
import { parseBody, parseQuery, requireParam } from '../lib/validate'
import { requireAuth } from '../middleware/auth'

export const vaultRoutes = new Hono<AppBindings>()

vaultRoutes.use('*', requireAuth)

async function findOwnedItem(db: AppBindings['Bindings']['DB'], userId: string, itemId: string) {
  const row = await first<VaultItemRow>(
    db.prepare('SELECT * FROM vault_items WHERE id = ? AND user_id = ?').bind(itemId, userId),
  )
  if (!row) throw ApiError.notFound('Vault item not found')
  return row
}

vaultRoutes.get('/items', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const query = parseQuery(c, pageQuerySchema)
  const params = new URL(c.req.url).searchParams
  const type = params.get('type')
  const category = params.get('category')

  const filters: string[] = ['user_id = ?']
  const values: unknown[] = [user.id]
  if (type) {
    filters.push('item_type = ?')
    values.push(type)
  }
  if (category) {
    filters.push('category = ?')
    values.push(category)
  }
  const where = filters.join(' AND ')
  const offset = (query.page - 1) * query.pageSize

  const [rows, total] = await Promise.all([
    all<VaultItemRow>(
      c.env.DB.prepare(
        `SELECT * FROM vault_items WHERE ${where} ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
      ).bind(...values, query.pageSize, offset),
    ),
    count(c.env.DB.prepare(`SELECT COUNT(*) AS total FROM vault_items WHERE ${where}`).bind(...values)),
  ])

  return jsonItems(c, rows.map(mapVaultItem), pageMeta(query.page, query.pageSize, total))
})

vaultRoutes.get('/items/:id', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  return jsonOk(c, mapVaultItem(await findOwnedItem(c.env.DB, user.id, id)))
})

vaultRoutes.post('/items', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const body = await parseBody(c, vaultItemCreateSchema)
  const id = createId('vit')
  const now = nowIso()
  await c.env.DB.prepare(
    `INSERT INTO vault_items (id, user_id, item_type, category, ciphertext, iv, key_version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, user.id, body.type, body.category, body.ciphertext, body.iv, body.keyVersion, now, now)
    .run()

  return jsonCreated(c, {
    id,
    type: body.type,
    category: body.category,
    ciphertext: body.ciphertext,
    iv: body.iv,
    keyVersion: body.keyVersion,
    createdAt: now,
    updatedAt: now,
  })
})

vaultRoutes.patch('/items/:id', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  const body = await parseBody(c, vaultItemUpdateSchema)
  await findOwnedItem(c.env.DB, user.id, id)

  const changes = await run(
    c.env.DB.prepare(
      `UPDATE vault_items SET
         category = COALESCE(?, category),
         ciphertext = COALESCE(?, ciphertext),
         iv = COALESCE(?, iv),
         key_version = COALESCE(?, key_version),
         updated_at = ?
       WHERE id = ? AND user_id = ?`,
    ).bind(
      body.category ?? null,
      body.ciphertext ?? null,
      body.iv ?? null,
      body.keyVersion ?? null,
      nowIso(),
      id,
      user.id,
    ),
  )
  if (changes === 0) throw ApiError.notFound('Vault item not found')
  return jsonOk(c, mapVaultItem(await findOwnedItem(c.env.DB, user.id, id)))
})

vaultRoutes.delete('/items/:id', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  const changes = await run(
    c.env.DB.prepare('DELETE FROM vault_items WHERE id = ? AND user_id = ?').bind(id, user.id),
  )
  if (changes === 0) throw ApiError.notFound('Vault item not found')
  return jsonOk(c, { deleted: true })
})

vaultRoutes.get('/qr-history', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const rows = await all<{ id: string; kind: QrHistoryItemDto['kind']; ciphertext: string; iv: string; created_at: string }>(
    c.env.DB.prepare('SELECT id, kind, ciphertext, iv, created_at FROM qr_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').bind(
      user.id,
    ),
  )
  return jsonOk(c, rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    ciphertext: row.ciphertext,
    iv: row.iv,
    createdAt: row.created_at,
  })))
})

vaultRoutes.post('/qr-history', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const body = await parseBody(c, qrHistoryCreateSchema)
  const id = createId('qrh')
  const now = nowIso()
  await c.env.DB.prepare(
    'INSERT INTO qr_history (id, user_id, kind, ciphertext, iv, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(id, user.id, body.kind, body.ciphertext, body.iv, now)
    .run()
  return jsonCreated(c, { id, kind: body.kind, ciphertext: body.ciphertext, iv: body.iv, createdAt: now })
})

vaultRoutes.delete('/qr-history/:id', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  const changes = await run(
    c.env.DB.prepare('DELETE FROM qr_history WHERE id = ? AND user_id = ?').bind(id, user.id),
  )
  if (changes === 0) throw ApiError.notFound('QR history entry not found')
  return jsonOk(c, { deleted: true })
})
