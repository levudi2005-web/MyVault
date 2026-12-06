/**
 * Bootstraps the Hono API for plain Node (self-hosted / Docker):
 *  - opens a persistent SQLite database (replaces Cloudflare D1)
 *  - mounts a filesystem object store (replaces Cloudflare R2)
 *  - builds the `Env` bindings from environment variables
 *  - applies `database/schema.sql` once, when the database is empty
 *  - re-applies `database/reference.sql` (roles, permissions, plans, system
 *    settings) on every boot; it only contains INSERT OR IGNORE statements
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Env } from '../worker/env'
import { FsR2 } from './fs-r2'
import { SqliteD1 } from './sqlite-d1'

export interface BootstrapResult {
  env: Env
  close(): void
}

function envOrUndefined(value: string | undefined): string | undefined {
  if (value === undefined) return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function hasCoreTables(db: DatabaseSync): boolean {
  const row = db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'users'").get() as
    | { n: number | bigint }
    | undefined
  return Number(row?.n ?? 0) > 0
}

export function bootstrap(): BootstrapResult {
  const cwd = process.cwd()
  const dataDir = envOrUndefined(process.env.DATA_DIR) ?? join(cwd, 'data')
  const blobDir = join(dataDir, 'blobs')
  const dbPath = envOrUndefined(process.env.DB_PATH) ?? join(dataDir, 'myvault.sqlite')
  const schemaPath = envOrUndefined(process.env.SCHEMA_PATH) ?? join(cwd, 'database', 'schema.sql')
  const referencePath = envOrUndefined(process.env.REFERENCE_PATH) ?? join(cwd, 'database', 'reference.sql')

  mkdirSync(dataDir, { recursive: true })
  mkdirSync(blobDir, { recursive: true })

  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA journal_mode = WAL;')
  db.exec('PRAGMA foreign_keys = ON;')
  db.exec('PRAGMA busy_timeout = 5000;')

  if (!hasCoreTables(db)) {
    const schema = readFileSync(schemaPath, 'utf8')
    db.exec(schema)
    console.log('db_initialized', { dbPath, schemaPath })
  }

  // Reference rows (roles, permissions, plans, settings) are required for
  // registration and admin screens, so they are (re)applied on every boot.
  try {
    db.exec(readFileSync(referencePath, 'utf8'))
    console.log('db_reference_applied', { referencePath })
  } catch (error) {
    console.error('db_reference_failed', { referencePath, message: String(error) })
  }

  const appOrigin = envOrUndefined(process.env.APP_ORIGIN)
  const env: Env = {
    DB: new SqliteD1(db),
    BUCKET: new FsR2(blobDir),
    ENVIRONMENT: envOrUndefined(process.env.ENVIRONMENT) ?? 'production',
    APP_ORIGIN: appOrigin,
    SHARE_LINK_BASE: envOrUndefined(process.env.SHARE_LINK_BASE) ?? appOrigin,
    TURNSTILE_SITE_KEY: envOrUndefined(process.env.TURNSTILE_SITE_KEY),
    TURNSTILE_SECRET: envOrUndefined(process.env.TURNSTILE_SECRET),
    TOKEN_PEPPER: envOrUndefined(process.env.TOKEN_PEPPER),
    ARGON2_MEMORY_KIB: envOrUndefined(process.env.ARGON2_MEMORY_KIB),
    ARGON2_ITERATIONS: envOrUndefined(process.env.ARGON2_ITERATIONS),
  }

  return { env, close: () => db.close() }
}
