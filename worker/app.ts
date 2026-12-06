import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import { secureHeaders } from 'hono/secure-headers'
import { API_PREFIX } from '../shared/constants'
import type { ApiErrorBody } from '../shared/types'
import type { AppBindings } from './env'
import { isDevEnvironment } from './lib/environment'
import { ApiError } from './lib/errors'
import { jsonOk, type AppContext } from './lib/response'
import { attachRequestId } from './middleware/auth'
import { maintenanceGate } from './middleware/maintenance'
import { accountRoutes } from './modules/account'
import { adminRoutes } from './modules/admin'
import { authRoutes } from './modules/auth'
import { fileRoutes } from './modules/files'
import { folderRoutes } from './modules/folders'
import { metaRoutes } from './modules/meta'
import { publicShareRoutes, shareRoutes } from './modules/shares'
import { vaultRoutes } from './modules/vault'

const DEFAULT_DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173']

function resolveOrigin(origin: string, env: AppBindings['Bindings']): string | null {
  const dev = isDevEnvironment(env)
  const allowed = new Set<string>()
  if (dev) for (const candidate of DEFAULT_DEV_ORIGINS) allowed.add(candidate)
  if (env.APP_ORIGIN) allowed.add(env.APP_ORIGIN.replace(/\/$/, ''))
  if (env.SHARE_LINK_BASE) {
    try {
      allowed.add(new URL(env.SHARE_LINK_BASE).origin)
    } catch {
      // Ignore malformed configuration instead of breaking every request.
    }
  }
  // An explicit allowlist match always wins; everything else is development-only.
  if (allowed.has(origin)) return origin
  if (!dev) return null
  return origin
}

function errorResponse(c: AppContext, error: ApiError, requestId: string | undefined) {
  const body: ApiErrorBody = {
    error: { code: error.code, message: error.message, details: error.details },
    requestId,
  }
  return c.json(body, error.status as 400)
}

export function createApp() {
  const app = new Hono<AppBindings>()

  app.use('*', attachRequestId)
  app.use('*', logger())
  app.use('*', secureHeaders())
  app.use('*', async (c, next) => {
    const middleware = cors({
      origin: (origin) => resolveOrigin(origin, c.env),
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Authorization', 'Content-Type', 'X-Request-Id'],
      exposeHeaders: ['X-Request-Id', 'Retry-After'],
      maxAge: 86_400,
    })
    return middleware(c, next)
  })
  app.use('*', maintenanceGate)

  app.get('/', (c) => jsonOk(c, { name: 'MyVault API', version: 'v1', docs: '/api/v1/meta/health' }))
  app.get('/health', (c) => jsonOk(c, { status: 'ok' }))

  app.route(`${API_PREFIX}/meta`, metaRoutes)
  app.route(`${API_PREFIX}/auth`, authRoutes)
  app.route(`${API_PREFIX}/users`, accountRoutes)
  app.route(`${API_PREFIX}/folders`, folderRoutes)
  app.route(`${API_PREFIX}/files`, fileRoutes)
  app.route(`${API_PREFIX}/vault`, vaultRoutes)
  app.route(`${API_PREFIX}/shares`, shareRoutes)
  app.route(`${API_PREFIX}/s`, publicShareRoutes)
  app.route(`${API_PREFIX}/admin`, adminRoutes)

  app.notFound((c) => {
    const body: ApiErrorBody = {
      error: { code: 'NOT_FOUND', message: `No route for ${c.req.method} ${new URL(c.req.url).pathname}` },
      requestId: c.get('requestId'),
    }
    return c.json(body, 404)
  })

  app.onError((error, c) => {
    const requestId = c.get('requestId')
    if (error instanceof ApiError) return errorResponse(c, error, requestId)

    console.error('unhandled_error', {
      requestId,
      path: new URL(c.req.url).pathname,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })

    const apiError = ApiError.internal(
      isDevEnvironment(c.env) ? String(error) : 'Unexpected server error',
    )
    return errorResponse(c, apiError, requestId)
  })

  return app
}
