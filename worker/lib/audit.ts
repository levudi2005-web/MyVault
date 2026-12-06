import type { D1PreparedStatement, AuthUser } from '../env'
import { hashIp, tokenPepper } from './crypto'
import { createId, nowIso } from './ids'
import { clientIp } from './rate-limit'
import type { AppContext } from './response'

export interface AuditActor {
  id: string | null
  email: string | null
  role: string | null
}

export interface AuditEntry {
  action: string
  targetType?: string | null
  targetId?: string | null
  metadata?: Record<string, unknown> | null
  /** Overrides the session user, e.g. for failed logins where nobody is authenticated. */
  actor?: AuditActor | null
  /** Some flows know the e-mail before authentication succeeds. */
  email?: string | null
}

function actorFromUser(user: AuthUser | null | undefined): AuditActor {
  if (!user) return { id: null, email: null, role: null }
  return { id: user.id, email: user.email, role: user.role }
}

/**
 * Builds (but does not run) an audit INSERT so callers can include it in a D1 batch
 * transaction together with the change it describes.
 */
export async function auditStatement(c: AppContext, entry: AuditEntry): Promise<D1PreparedStatement> {
  const user = c.get('user')
  const actor = entry.actor ?? actorFromUser(user)
  const email = actor.email ?? entry.email ?? null
  const ip = clientIp(c)
  const ipHash = ip === 'unknown' ? null : await hashIp(ip, tokenPepper(c.env))
  const userAgent = (c.req.header('user-agent') ?? 'unknown').slice(0, 300)
  const metadata = entry.metadata ? JSON.stringify(entry.metadata) : null

  return c.env.DB.prepare(
    `INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, target_type, target_id, ip_hash, user_agent, metadata, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    createId('aud'),
    actor.id,
    email,
    actor.role,
    entry.action,
    entry.targetType ?? null,
    entry.targetId ?? null,
    ipHash,
    userAgent,
    metadata,
    nowIso(),
  )
}

export async function writeAudit(c: AppContext, entry: AuditEntry): Promise<void> {
  try {
    const statement = await auditStatement(c, entry)
    await statement.run()
  } catch (error) {
    // Auditing must never break the request path; log so it shows up in Workers logs.
    console.error('audit_write_failed', { action: entry.action, error: String(error) })
  }
}
