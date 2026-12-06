/**
 * Production D1 shim backed by a persistent SQLite file via `node:sqlite`.
 *
 * Mirrors the proven adapter used by the Worker test-suite
 * (`worker/__tests__/d1-sqlite.ts`) but opens a real on-disk database so the
 * Hono app can run on plain Node (Docker) without Cloudflare D1.
 *
 * Only the D1 surface the Worker actually uses is implemented:
 * prepare / bind / first / all / run / batch / exec.
 */
import { DatabaseSync } from 'node:sqlite'
import type { D1Database, D1PreparedStatement, D1Result } from '../worker/env'

type SqlValue = string | number | bigint | null | Uint8Array

/** node:sqlite does not accept JS booleans/undefined, so normalise them like D1 does. */
function toSqlValue(value: unknown): SqlValue {
  if (value === undefined || value === null) return null
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') return value
  if (value instanceof Uint8Array) return value
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  return String(value)
}

export class SqliteStatement implements D1PreparedStatement {
  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
    private readonly params: SqlValue[] = [],
  ) {}

  bind(...values: unknown[]): D1PreparedStatement {
    return new SqliteStatement(this.db, this.sql, values.map(toSqlValue))
  }

  async first<T = Record<string, unknown>>(columnName?: string): Promise<T | null> {
    const row = this.db.prepare(this.sql).get(...this.params) as Record<string, unknown> | undefined
    if (!row) return null
    if (columnName) return (row[columnName] as T | undefined) ?? null
    return row as T
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const rows = this.db.prepare(this.sql).all(...this.params) as T[]
    return { results: rows, success: true, meta: { changes: 0 } }
  }

  async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const info = this.db.prepare(this.sql).run(...this.params)
    return {
      success: true,
      meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
    }
  }
}

export class SqliteD1 implements D1Database {
  constructor(private readonly db: DatabaseSync) {}

  prepare(query: string): D1PreparedStatement {
    return new SqliteStatement(this.db, query)
  }

  async batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
    this.db.exec('BEGIN')
    try {
      const results: D1Result<T>[] = []
      for (const statement of statements) results.push((await statement.run()) as D1Result<T>)
      this.db.exec('COMMIT')
      return results
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  async exec(query: string): Promise<{ count: number; duration: number }> {
    this.db.exec(query)
    return { count: 0, duration: 0 }
  }
}
