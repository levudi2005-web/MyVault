import type { MiddlewareHandler } from 'hono'
import type { AppBindings } from '../env'
import { ApiError } from '../lib/errors'
import { loadSystemSettings } from '../lib/settings'

/**
 * Paths that must stay reachable while maintenance mode is on.
 * Admin routes stay open so operators can lift maintenance mode again; they are
 * still protected by the authentication + RBAC middleware chain.
 */
const ALLOWED_PREFIXES = ['/health', '/api/v1/meta', '/api/v1/auth', '/api/v1/admin']

export const maintenanceGate: MiddlewareHandler<AppBindings> = async (c, next) => {
  const path = new URL(c.req.url).pathname
  if (ALLOWED_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    await next()
    return
  }
  const settings = await loadSystemSettings(c.env.DB)
  if (settings.maintenanceMode) {
    throw new ApiError('MAINTENANCE', 'MyVault is in maintenance mode. Please try again soon.', 503)
  }
  await next()
}
