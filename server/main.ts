/**
 * Self-hosted entrypoint: runs the existing Hono Worker app on plain Node via
 * @hono/node-server, backed by SQLite + filesystem instead of D1/R2.
 *
 *   node dist-server/server.mjs      (built with `npm run build:server`)
 *
 * Environment:
 *   PORT            HTTP port (default 8787)
 *   HOST            bind address (default 0.0.0.0)
 *   ENVIRONMENT     'production' | 'development' | 'test'
 *   APP_ORIGIN      public origin used for CORS, e.g. https://usad.duckdns.org
 *   SHARE_LINK_BASE public share base URL (defaults to APP_ORIGIN)
 *   TOKEN_PEPPER    required outside development/test (>= 16 chars)
 *   ARGON2_MEMORY_KIB / ARGON2_ITERATIONS  Argon2id tuning
 *   DATA_DIR        writable directory for the SQLite file + blobs (default ./data)
 */
import { serve } from '@hono/node-server'
import { app } from '../worker/index'
import { bootstrap } from './bootstrap'

const { env, close } = bootstrap()
const port = Number.parseInt(process.env.PORT ?? '', 10) || 8787
const hostname = process.env.HOST ?? '0.0.0.0'

const server = serve(
  {
    fetch: (request) => app.fetch(request, env),
    port,
    hostname,
  },
  (info) => {
    console.log('server_listening', { port: info.port, hostname, environment: env.ENVIRONMENT })
  },
)

const shutdown = (signal: string) => {
  console.log('server_shutdown', { signal })
  server.close(() => {
    close()
    process.exit(0)
  })
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
