import { Hono } from 'hono'
import { AUDIT_ACTIONS, PERMISSIONS, type RoleSlug, type UserStatus } from '../../shared/constants'
import {
  adminQuotaUpdateSchema,
  adminUserUpdateSchema,
  listQuerySchema,
  planUpsertSchema,
  rolePermissionsSchema,
  systemSettingUpsertSchema,
} from '../../shared/schemas'
import type { AdminStats, AdminUserRow, RoleDto } from '../../shared/types'
import type { AppBindings, D1PreparedStatement } from '../env'
import { auditStatement, writeAudit } from '../lib/audit'
import { all, count, first, run } from '../lib/db'
import { ApiError } from '../lib/errors'
import { createId, nowIso } from '../lib/ids'
import { mapAuditLog, mapPlan, mapSystemSetting, type AuditRow, type PlanRow } from '../lib/mappers'
import { jsonCreated, jsonItems, jsonOk, pageMeta, type AppContext } from '../lib/response'
import { upsertSystemSetting } from '../lib/settings'
import { parseBody, parseQuery, requireParam, requireSlug } from '../lib/validate'
import { requireAuth } from '../middleware/auth'
import { requirePermission } from '../middleware/rbac'

export const adminRoutes = new Hono<AppBindings>()

adminRoutes.use('*', requireAuth)

interface AdminUserRecord {
  id: string
  email: string
  display_name: string
  role: RoleSlug
  status: UserStatus
  created_at: string
  last_login_at: string | null
  plan_slug: string | null
  storage_used_bytes: number | null
  storage_limit_bytes: number | null
  file_count: number | null
  share_count: number | null
  session_count: number
}

/** One query shape for both the list and the detail view so the mapper stays in sync. */
const ADMIN_USER_SELECT = `
SELECT u.id, u.email, u.display_name, r.slug AS role, u.status, u.created_at, u.last_login_at,
       p.slug AS plan_slug, q.storage_used_bytes, q.storage_limit_bytes, q.file_count, q.share_count,
       (SELECT COUNT(*) FROM sessions s
         WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > ?) AS session_count
  FROM users u
  JOIN roles r ON r.id = u.role_id
  LEFT JOIN user_quotas q ON q.user_id = u.id
  LEFT JOIN plans p ON p.id = q.plan_id`

function mapAdminUser(row: AdminUserRecord): AdminUserRow {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    status: row.status,
    planSlug: row.plan_slug ?? 'free',
    storageUsedBytes: Number(row.storage_used_bytes ?? 0),
    storageLimitBytes: Number(row.storage_limit_bytes ?? 0),
    fileCount: Number(row.file_count ?? 0),
    shareCount: Number(row.share_count ?? 0),
    sessionCount: Number(row.session_count ?? 0),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  }
}

async function loadAdminUser(c: AppContext, id: string) {
  const row = await first<AdminUserRecord>(
    c.env.DB.prepare(`${ADMIN_USER_SELECT} WHERE u.id = ?`).bind(nowIso(), id),
  )
  if (!row) throw ApiError.notFound('User not found')
  return row
}

/** Admins may not touch super admins, and nobody may demote their own account here. */
async function assertTargetManageable(c: AppContext, id: string) {
  const actor = c.get('user')
  if (!actor) throw ApiError.unauthorized()
  const target = await loadAdminUser(c, id)
  if (target.role === 'super_admin' && actor.role !== 'super_admin') {
    throw ApiError.forbidden('Only a super admin can manage a super admin')
  }
  return target
}

adminRoutes.get('/stats', requirePermission(PERMISSIONS.usersRead), async (c) => {
  const overview = await first<{
    users: number
    active_users: number
    suspended_users: number
    files: number
    active_shares: number
    storage_used_bytes: number
  }>(c.env.DB.prepare('SELECT * FROM v_admin_overview'))

  const now = nowIso()
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

  const [sessions, auditEvents, signups, planRows] = await Promise.all([
    count(
      c.env.DB.prepare('SELECT COUNT(*) AS total FROM sessions WHERE revoked_at IS NULL AND expires_at > ?').bind(now),
    ),
    count(c.env.DB.prepare('SELECT COUNT(*) AS total FROM audit_logs WHERE created_at >= ?').bind(dayAgo)),
    count(c.env.DB.prepare('SELECT COUNT(*) AS total FROM users WHERE created_at >= ?').bind(weekAgo)),
    all<{ plan: string; users: number }>(
      c.env.DB.prepare(
        `SELECT p.slug AS plan, COUNT(q.user_id) AS users
           FROM plans p
           LEFT JOIN user_quotas q ON q.plan_id = p.id
          GROUP BY p.slug
          ORDER BY users DESC`,
      ),
    ),
  ])

  const stats: AdminStats = {
    users: Number(overview?.users ?? 0),
    activeUsers: Number(overview?.active_users ?? 0),
    suspendedUsers: Number(overview?.suspended_users ?? 0),
    files: Number(overview?.files ?? 0),
    shares: Number(overview?.active_shares ?? 0),
    storageUsedBytes: Number(overview?.storage_used_bytes ?? 0),
    sessions,
    auditEvents24h: auditEvents,
    signups7d: signups,
    planBreakdown: planRows.map((row) => ({ plan: row.plan, users: Number(row.users) })),
  }
  return jsonOk(c, stats)
})

adminRoutes.get('/users', requirePermission(PERMISSIONS.usersRead), async (c) => {
  const query = parseQuery(c, listQuerySchema)
  const offset = (query.page - 1) * query.pageSize
  const filters: string[] = []
  const values: unknown[] = [nowIso()]

  if (query.search) {
    filters.push('(u.email LIKE ? OR u.display_name LIKE ?)')
    values.push(`%${query.search}%`, `%${query.search}%`)
  }
  if (query.status) {
    filters.push('u.status = ?')
    values.push(query.status)
  }
  if (query.role) {
    filters.push('r.slug = ?')
    values.push(query.role)
  }
  const planSlug = new URL(c.req.url).searchParams.get('plan')
  if (planSlug) {
    filters.push('p.slug = ?')
    values.push(planSlug)
  }
  const where = filters.length > 0 ? ` WHERE ${filters.join(' AND ')}` : ''
  const orderBy = query.sort === 'email' ? 'u.email' : query.sort === 'lastLogin' ? 'u.last_login_at' : 'u.created_at'
  const direction = query.order === 'asc' ? 'ASC' : 'DESC'

  const rows = await all<AdminUserRecord>(
    c.env.DB.prepare(`${ADMIN_USER_SELECT}${where} ORDER BY ${orderBy} ${direction} LIMIT ? OFFSET ?`).bind(
      ...values,
      query.pageSize,
      offset,
    ),
  )

  const totalStatement = c.env.DB.prepare(
    `SELECT COUNT(*) AS total FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN user_quotas q ON q.user_id = u.id
       LEFT JOIN plans p ON p.id = q.plan_id${where}`,
  ).bind(...values.slice(1))
  const total = await count(totalStatement)

  return jsonItems(c, rows.map(mapAdminUser), pageMeta(query.page, query.pageSize, total))
})

adminRoutes.get('/users/:id', requirePermission(PERMISSIONS.usersRead), async (c) => {
  const id = requireParam(c, 'id')
  const target = await loadAdminUser(c, id)
  return jsonOk(c, mapAdminUser(target))
})

adminRoutes.patch('/users/:id', requirePermission(PERMISSIONS.usersWrite), async (c) => {
  const actor = c.get('user')
  if (!actor) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  const body = await parseBody(c, adminUserUpdateSchema)
  const target = await assertTargetManageable(c, id)

  if (target.id === actor.id && body.role && body.role !== target.role) {
    throw ApiError.validation('You cannot change your own role')
  }
  if (body.role === 'super_admin' && actor.role !== 'super_admin') {
    throw ApiError.forbidden('Only a super admin can grant the super admin role')
  }

  let roleId: string | null = null
  if (body.role) {
    const role = await first<{ id: string }>(c.env.DB.prepare('SELECT id FROM roles WHERE slug = ?').bind(body.role))
    if (!role) throw ApiError.validation('Unknown role')
    roleId = role.id
  }

  const now = nowIso()
  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE users SET
         display_name = COALESCE(?, display_name),
         role_id = COALESCE(?, role_id),
         status = COALESCE(?, status),
         updated_at = ?
       WHERE id = ?`,
    ).bind(body.displayName ?? null, roleId, body.status ?? null, now, id),
  ]

  // Suspending or deleting an account must kill every live credential immediately.
  if (body.status && body.status !== 'active') {
    statements.push(
      c.env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(now, id),
      c.env.DB.prepare('UPDATE devices SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(now, id),
    )
  }

  statements.push(
    await auditStatement(c, {
      action: body.role && body.role !== target.role ? AUDIT_ACTIONS.adminUserRole : AUDIT_ACTIONS.adminUserStatus,
      targetType: 'user',
      targetId: id,
      metadata: { role: body.role ?? target.role, status: body.status ?? target.status },
    }),
  )

  await c.env.DB.batch(statements)
  const updated = await loadAdminUser(c, id)
  return jsonOk(c, mapAdminUser(updated))
})

adminRoutes.delete('/users/:id', requirePermission(PERMISSIONS.usersDelete), async (c) => {
  const actor = c.get('user')
  if (!actor) throw ApiError.unauthorized()
  const id = requireParam(c, 'id')
  if (id === actor.id) throw ApiError.validation('You cannot delete your own account here')
  if (actor.role !== 'super_admin') throw ApiError.forbidden('Only a super admin can delete accounts')
  const target = await assertTargetManageable(c, id)

  // Soft delete keeps the audit trail and frees the e-mail for support-driven recovery.
  const now = nowIso()
  await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE users SET status = 'deleted', email = ?, updated_at = ? WHERE id = ?",
    ).bind(`deleted+${id}@invalid.local`, now, id),
    c.env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(now, id),
    c.env.DB.prepare('UPDATE devices SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(now, id),
    c.env.DB.prepare('UPDATE shares SET revoked_at = ? WHERE owner_id = ? AND revoked_at IS NULL').bind(now, id),
    await auditStatement(c, {
      action: AUDIT_ACTIONS.userDelete,
      targetType: 'user',
      targetId: id,
      metadata: { email: target.email },
    }),
  ])

  return jsonOk(c, { deleted: true })
})

adminRoutes.patch('/users/:id/quota', requirePermission(PERMISSIONS.quotasWrite), async (c) => {
  const id = requireParam(c, 'id')
  const body = await parseBody(c, adminQuotaUpdateSchema)
  const target = await assertTargetManageable(c, id)

  const current = await first<{ plan_id: string; storage_limit_bytes: number }>(
    c.env.DB.prepare('SELECT plan_id, storage_limit_bytes FROM user_quotas WHERE user_id = ?').bind(id),
  )
  if (!current) throw ApiError.notFound('Quota record not found')

  let planId = current.plan_id
  let storageLimit = Number(current.storage_limit_bytes)
  if (body.planSlug) {
    const plan = await first<PlanRow>(c.env.DB.prepare('SELECT * FROM plans WHERE slug = ?').bind(body.planSlug))
    if (!plan) throw ApiError.validation('Unknown plan')
    planId = plan.id
    storageLimit = Number(plan.storage_limit_bytes)
  }
  if (body.storageLimitBytes !== undefined) storageLimit = body.storageLimitBytes

  const now = nowIso()
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE user_quotas SET plan_id = ?, storage_limit_bytes = ?, updated_at = ? WHERE user_id = ?').bind(
      planId,
      storageLimit,
      now,
      id,
    ),
    c.env.DB.prepare(
      `UPDATE subscriptions SET status = 'canceled', canceled_at = ?, ends_at = ?, updated_at = ?
        WHERE user_id = ? AND status IN ('active', 'trialing')`,
    ).bind(now, now, now, id),
    c.env.DB.prepare(
      `INSERT INTO subscriptions (id, user_id, plan_id, status, started_at, created_at, updated_at)
       VALUES (?, ?, ?, 'active', ?, ?, ?)`,
    ).bind(createId('sub'), id, planId, now, now, now),
    await auditStatement(c, {
      action: AUDIT_ACTIONS.quotaUpdate,
      targetType: 'user',
      targetId: id,
      metadata: { email: target.email, planId, storageLimitBytes: storageLimit },
    }),
  ])

  return jsonOk(c, { planId, storageLimitBytes: storageLimit })
})

adminRoutes.get('/roles', requirePermission(PERMISSIONS.rolesRead), async (c) => {
  const rows = await all<{ id: string; slug: RoleSlug; name: string; description: string | null; permissions: string | null }>(
    c.env.DB.prepare(
      `SELECT r.id, r.slug, r.name, r.description,
              (SELECT group_concat(p.slug) FROM role_permissions rp
                 JOIN permissions p ON p.id = rp.permission_id
                WHERE rp.role_id = r.id) AS permissions
         FROM roles r
        ORDER BY CASE r.slug WHEN 'super_admin' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END`,
    ),
  )
  const roles: RoleDto[] = rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    permissions: row.permissions ? row.permissions.split(',') : [],
  }))
  return jsonOk(c, roles)
})

adminRoutes.get('/permissions', requirePermission(PERMISSIONS.rolesRead), async (c) => {
  const rows = await all<{ id: string; slug: string; description: string | null }>(
    c.env.DB.prepare('SELECT id, slug, description FROM permissions ORDER BY slug ASC'),
  )
  return jsonOk(c, rows)
})

adminRoutes.put('/roles/:slug/permissions', requirePermission(PERMISSIONS.rolesWrite), async (c) => {
  const slug = requireSlug(c.req.param('slug'))
  const body = await parseBody(c, rolePermissionsSchema)
  const actor = c.get('user')
  if (!actor) throw ApiError.unauthorized()
  const role = await first<{ id: string }>(c.env.DB.prepare('SELECT id FROM roles WHERE slug = ?').bind(slug))
  if (!role) throw ApiError.notFound('Role not found')
  if (slug === 'super_admin') throw ApiError.validation('Super admin permissions cannot be reduced')

  const requested = [...new Set(body.permissions)]

  // Defence in depth: a delegated `roles.write` holder must not be able to widen its own
  // role, nor attach permissions it does not already hold (which would be self-elevation).
  if (actor.role !== 'super_admin') {
    if (actor.role === slug) throw ApiError.forbidden('You cannot change the permissions of your own role')
    const elevated = requested.filter((permission) => !actor.permissions.includes(permission))
    if (elevated.length > 0) {
      throw ApiError.forbidden(`You cannot grant permissions you do not hold: ${elevated.join(', ')}`)
    }
  }
  const known = await all<{ id: string; slug: string }>(c.env.DB.prepare('SELECT id, slug FROM permissions'))
  const bySlug = new Map(known.map((row) => [row.slug, row.id]))
  const unknown = requested.filter((permission) => !bySlug.has(permission))
  if (unknown.length > 0) throw ApiError.validation('Unknown permissions', { unknown })

  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare('DELETE FROM role_permissions WHERE role_id = ?').bind(role.id),
  ]
  for (const permission of requested) {
    statements.push(
      c.env.DB.prepare('INSERT INTO role_permissions (role_id, permission_id, created_at) VALUES (?, ?, ?)').bind(
        role.id,
        bySlug.get(permission),
        nowIso(),
      ),
    )
  }
  statements.push(
    await auditStatement(c, {
      action: AUDIT_ACTIONS.adminRolePermissions,
      targetType: 'role',
      targetId: role.id,
      metadata: { role: slug, permissions: requested },
    }),
  )
  await c.env.DB.batch(statements)

  return jsonOk(c, { role: slug, permissions: requested })
})

adminRoutes.get('/plans', requirePermission(PERMISSIONS.plansRead), async (c) => {
  const rows = await all<PlanRow>(c.env.DB.prepare('SELECT * FROM plans ORDER BY sort_order ASC, price_cents ASC'))
  return jsonOk(c, rows.map(mapPlan))
})

adminRoutes.post('/plans', requirePermission(PERMISSIONS.plansWrite), async (c) => {
  const body = await parseBody(c, planUpsertSchema)
  const existing = await first<{ id: string }>(c.env.DB.prepare('SELECT id FROM plans WHERE slug = ?').bind(body.slug))
  const id = existing?.id ?? createId('plan')
  const now = nowIso()

  await run(
    c.env.DB.prepare(
      `INSERT INTO plans
         (id, slug, name, storage_limit_bytes, max_file_size_bytes, max_shares, price_cents, currency,
          is_active, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (slug) DO UPDATE SET
         name = excluded.name,
         storage_limit_bytes = excluded.storage_limit_bytes,
         max_file_size_bytes = excluded.max_file_size_bytes,
         max_shares = excluded.max_shares,
         price_cents = excluded.price_cents,
         currency = excluded.currency,
         is_active = excluded.is_active,
         updated_at = excluded.updated_at`,
    ).bind(
      id,
      body.slug,
      body.name,
      body.storageLimitBytes,
      body.maxFileSizeBytes,
      body.maxShares,
      body.priceCents,
      body.currency,
      body.isActive ? 1 : 0,
      body.priceCents > 0 ? 10 : 0,
      now,
      now,
    ),
  )

  await writeAudit(c, {
    action: AUDIT_ACTIONS.adminPlanWrite,
    targetType: 'plan',
    targetId: id,
    metadata: { slug: body.slug, created: !existing },
  })

  const row = await first<PlanRow>(c.env.DB.prepare('SELECT * FROM plans WHERE slug = ?').bind(body.slug))
  if (!row) throw ApiError.internal('Plan disappeared after write')
  return existing ? jsonOk(c, mapPlan(row)) : jsonCreated(c, mapPlan(row))
})

adminRoutes.patch('/plans/:id', requirePermission(PERMISSIONS.plansWrite), async (c) => {
  const id = requireParam(c, 'id')
  const body = await parseBody(c, planUpsertSchema)
  const existing = await first<PlanRow>(c.env.DB.prepare('SELECT * FROM plans WHERE id = ?').bind(id))
  if (!existing) throw ApiError.notFound('Plan not found')

  const changes = await run(
    c.env.DB.prepare(
      `UPDATE plans SET slug = ?, name = ?, storage_limit_bytes = ?, max_file_size_bytes = ?,
              max_shares = ?, price_cents = ?, currency = ?, is_active = ?, updated_at = ?
        WHERE id = ?`,
    ).bind(
      body.slug,
      body.name,
      body.storageLimitBytes,
      body.maxFileSizeBytes,
      body.maxShares,
      body.priceCents,
      body.currency,
      body.isActive ? 1 : 0,
      nowIso(),
      id,
    ),
  )
  if (changes === 0) throw ApiError.notFound('Plan not found')

  await writeAudit(c, {
    action: AUDIT_ACTIONS.adminPlanWrite,
    targetType: 'plan',
    targetId: id,
    metadata: { slug: body.slug, updated: true },
  })

  const row = await first<PlanRow>(c.env.DB.prepare('SELECT * FROM plans WHERE id = ?').bind(id))
  if (!row) throw ApiError.notFound('Plan not found')
  return jsonOk(c, mapPlan(row))
})

adminRoutes.get('/settings', requirePermission(PERMISSIONS.systemRead), async (c) => {
  const rows = await all<{ key: string; value: string; description: string | null; updated_at: string }>(
    c.env.DB.prepare('SELECT key, value, description, updated_at FROM system_settings ORDER BY key ASC'),
  )
  return jsonOk(c, rows.map(mapSystemSetting))
})

adminRoutes.put('/settings/:key', requirePermission(PERMISSIONS.systemWrite), async (c) => {
  const key = requireParam(c, 'key')
  const body = await parseBody(c, systemSettingUpsertSchema)
  const actor = c.get('user')
  if (!actor) throw ApiError.unauthorized()

  // upsertSystemSetting invalidates the per-isolate settings cache, so maintenance
  // mode / registration toggles take effect on the next request.
  await upsertSystemSetting(c.env.DB, key, body.value, body.description ?? null, actor.id)
  await writeAudit(c, {
    action: AUDIT_ACTIONS.adminSettingsWrite,
    targetType: 'system_setting',
    targetId: key,
    metadata: { value: body.value },
  })
  return jsonOk(c, { key, value: body.value })
})

adminRoutes.get('/audit', requirePermission(PERMISSIONS.auditRead), async (c) => {
  const query = parseQuery(c, listQuerySchema)
  const offset = (query.page - 1) * query.pageSize
  const filters: string[] = []
  const values: unknown[] = []

  if (query.action) {
    filters.push('action LIKE ?')
    values.push(`${query.action}%`)
  }
  if (query.actor) {
    filters.push('(actor_email LIKE ? OR actor_id = ?)')
    values.push(`%${query.actor}%`, query.actor)
  }
  if (query.userId) {
    filters.push('target_id = ?')
    values.push(query.userId)
  }
  if (query.from) {
    filters.push('created_at >= ?')
    values.push(query.from)
  }
  if (query.to) {
    filters.push('created_at <= ?')
    values.push(query.to)
  }
  const where = filters.length > 0 ? filters.join(' AND ') : '1 = 1'

  const [rows, total] = await Promise.all([
    all<AuditRow>(
      c.env.DB.prepare(`SELECT * FROM audit_logs WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`).bind(
        ...values,
        query.pageSize,
        offset,
      ),
    ),
    count(c.env.DB.prepare(`SELECT COUNT(*) AS total FROM audit_logs WHERE ${where}`).bind(...values)),
  ])

  return jsonItems(c, rows.map(mapAuditLog), pageMeta(query.page, query.pageSize, total))
})
