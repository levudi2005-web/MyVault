import { Hono } from 'hono'
import { folderCreateSchema, folderUpdateSchema } from '../../shared/schemas'
import type { AppBindings } from '../env'
import { all, first, run } from '../lib/db'
import { ApiError } from '../lib/errors'
import { createId, nowIso } from '../lib/ids'
import { mapFolder, type FolderRow } from '../lib/mappers'
import { jsonCreated, jsonOk } from '../lib/response'
import { parseBody, requireParam } from '../lib/validate'
import { requireAuth } from '../middleware/auth'

export const folderRoutes = new Hono<AppBindings>()

folderRoutes.use('*', requireAuth)

async function assertFolderOwnership(db: AppBindings['Bindings']['DB'], userId: string, folderId: string) {
  const row = await first<{ id: string }>(
    db.prepare('SELECT id FROM folders WHERE id = ? AND user_id = ? LIMIT 1').bind(folderId, userId),
  )
  if (!row) throw ApiError.notFound('Folder not found')
  return row.id
}

/** Walks up the parent chain to keep the tree acyclic (folders are user-owned, so depth is small). */
async function assertNoCycle(
  db: AppBindings['Bindings']['DB'],
  userId: string,
  folderId: string,
  parentId: string,
): Promise<void> {
  if (folderId === parentId) throw ApiError.validation('A folder cannot be its own parent')
  let cursor: string | null = parentId
  for (let depth = 0; cursor && depth < 100; depth += 1) {
    const row: { parent_id: string | null } | null = await first<{ parent_id: string | null }>(
      db.prepare('SELECT parent_id FROM folders WHERE id = ? AND user_id = ?').bind(cursor, userId),
    )
    if (!row) throw ApiError.notFound('Parent folder not found')
    if (row.parent_id === folderId) throw ApiError.validation('Cannot move a folder inside its own subtree')
    cursor = row.parent_id
  }
}

folderRoutes.get('/', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const parentId = new URL(c.req.url).searchParams.get('parentId')
  const rows = parentId
    ? await all<FolderRow>(
        c.env.DB.prepare('SELECT * FROM folders WHERE user_id = ? AND parent_id = ? ORDER BY updated_at DESC').bind(
          user.id,
          parentId,
        ),
      )
    : await all<FolderRow>(
        c.env.DB.prepare('SELECT * FROM folders WHERE user_id = ? ORDER BY updated_at DESC').bind(user.id),
      )
  return jsonOk(c, rows.map(mapFolder))
})

folderRoutes.get('/:id', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  const row = await first<FolderRow>(
    c.env.DB.prepare('SELECT * FROM folders WHERE id = ? AND user_id = ?').bind(id, user.id),
  )
  if (!row) throw ApiError.notFound('Folder not found')
  return jsonOk(c, mapFolder(row))
})

folderRoutes.post('/', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const body = await parseBody(c, folderCreateSchema)
  if (body.parentId) await assertFolderOwnership(c.env.DB, user.id, body.parentId)

  const id = createId('fld')
  const now = nowIso()
  await c.env.DB.prepare(
    `INSERT INTO folders (id, user_id, parent_id, name_cipher, name_iv, is_starred, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      user.id,
      body.parentId ?? null,
      body.name.ciphertext,
      body.name.iv,
      body.isStarred ? 1 : 0,
      now,
      now,
    )
    .run()

  return jsonCreated(c, {
    id,
    parentId: body.parentId ?? null,
    name: { ciphertext: body.name.ciphertext, iv: body.name.iv },
    isStarred: Boolean(body.isStarred),
    createdAt: now,
    updatedAt: now,
  })
})

folderRoutes.patch('/:id', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  const body = await parseBody(c, folderUpdateSchema)
  await assertFolderOwnership(c.env.DB, user.id, id)

  if (body.parentId) {
    await assertFolderOwnership(c.env.DB, user.id, body.parentId)
    await assertNoCycle(c.env.DB, user.id, id, body.parentId)
  }

  const changes = await run(
    c.env.DB.prepare(
      `UPDATE folders SET
         name_cipher = COALESCE(?, name_cipher),
         name_iv = COALESCE(?, name_iv),
         parent_id = CASE WHEN ? = 1 THEN ? ELSE parent_id END,
         is_starred = COALESCE(?, is_starred),
         updated_at = ?
       WHERE id = ? AND user_id = ?`,
    ).bind(
      body.name?.ciphertext ?? null,
      body.name?.iv ?? null,
      body.parentId === undefined ? 0 : 1,
      body.parentId ?? null,
      body.isStarred === undefined ? null : body.isStarred ? 1 : 0,
      nowIso(),
      id,
      user.id,
    ),
  )
  if (changes === 0) throw ApiError.notFound('Folder not found')

  const row = await first<FolderRow>(
    c.env.DB.prepare('SELECT * FROM folders WHERE id = ? AND user_id = ?').bind(id, user.id),
  )
  if (!row) throw ApiError.notFound('Folder not found')
  return jsonOk(c, mapFolder(row))
})

folderRoutes.delete('/:id', async (c) => {
  const user = c.get('user')
  if (!user) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  await assertFolderOwnership(c.env.DB, user.id, id)
  // Children cascade; files keep their rows and simply lose the folder reference.
  const changes = await run(c.env.DB.prepare('DELETE FROM folders WHERE id = ? AND user_id = ?').bind(id, user.id))
  if (changes === 0) throw ApiError.notFound('Folder not found')
  return jsonOk(c, { deleted: true })
})
