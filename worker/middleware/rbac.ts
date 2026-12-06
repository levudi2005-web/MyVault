import type { MiddlewareHandler } from 'hono'
import type { PermissionSlug } from '../../shared/constants'
import type { AppBindings } from '../env'
import { ApiError } from '../lib/errors'

/** Passes when the authenticated user holds at least one of the given permissions. */
export function requirePermission(...slugs: PermissionSlug[]): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    const user = c.get('user')
    if (!user) throw ApiError.unauthorized()
    if (user.role === 'super_admin') {
      await next()
      return
    }
    const granted = slugs.some((slug) => user.permissions.includes(slug))
    if (!granted) throw ApiError.forbidden(`Missing permission: ${slugs.join(' or ')}`)
    await next()
  }
}

export function requireRole(...roles: string[]): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    const user = c.get('user')
    if (!user) throw ApiError.unauthorized()
    if (!roles.includes(user.role)) throw ApiError.forbidden('This action requires a different role')
    await next()
  }
}

export function hasPermission(userPermissions: string[], slug: PermissionSlug): boolean {
  return userPermissions.includes(slug)
}
