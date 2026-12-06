import type { MiddlewareHandler } from 'hono'
import type { AppBindings } from '../env'
import { bearerToken, resolveSession } from '../lib/auth'
import { tokenPepper } from '../lib/crypto'
import { ApiError } from '../lib/errors'
import { enforceRateLimit } from '../lib/rate-limit'

const PUBLIC_SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export const requireAuth: MiddlewareHandler<AppBindings> = async (c, next) => {
  const token = bearerToken(c.req.header('authorization'))
  if (!token) throw ApiError.unauthorized('Sign in to continue')

  const resolved = await resolveSession(c.env.DB, token, tokenPepper(c.env))
  if (!resolved) throw ApiError.unauthorized('Your session has expired, please sign in again')
  if (resolved.user.status !== 'active') throw ApiError.forbidden('This account is not active')

  c.set('user', resolved.user)
  c.set('sessionId', resolved.sessionId)

  // Authenticated traffic gets a generous per-session limit; public routes have their own buckets.
  if (!PUBLIC_SAFE_METHODS.has(c.req.method)) {
    await enforceRateLimit(c.env.DB, `default:${resolved.user.id}`, 'default')
  }
  await next()
}

export const attachRequestId: MiddlewareHandler<AppBindings> = async (c, next) => {
  const incoming = c.req.header('x-request-id')
  const requestId = incoming && /^[A-Za-z0-9_-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID()
  c.set('requestId', requestId)
  c.header('X-Request-Id', requestId)
  await next()
}
