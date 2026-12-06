/**
 * Minimal D1 / R2 emulation on top of node:sqlite so the Worker can be exercised
 * end-to-end in Vitest without wrangler or a Cloudflare account.
 *
 * Only the surface the Worker actually uses is implemented: prepare/bind/first/
 * all/run/batch/exec plus an in-memory object store for R2.
 */
/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite'
import type { D1Database, D1PreparedStatement, D1Result, R2Bucket, R2ObjectBody, R2ObjectMeta } from '../env'

type SqlValue = string | number | bigint | null | Uint8Array

/** D1 accepts JS booleans and undefined; SQLite does not, so normalise them. */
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
    const row = this.statement().get(...this.params) as Record<string, unknown> | undefined
    if (!row) return null
    if (columnName) return (row[columnName] as T | undefined) ?? null
    return row as T
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const rows = this.statement().all(...this.params) as T[]
    return { results: rows, success: true, meta: { changes: 0 } }
  }

  async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const info = this.statement().run(...this.params)
    return {
      success: true,
      meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
    }
  }

  runSyncCount(): number {
    return Number(this.statement().run(...this.params).changes)
  }

  private statement() {
    return this.db.prepare(this.sql)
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

interface StoredObject {
  bytes: Uint8Array
  contentType: string
}

export class MemoryR2 implements R2Bucket {
  private readonly objects = new Map<string, StoredObject>()

  async put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream | string,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown> {
    const bytes = await toBytes(value)
    this.objects.set(key, { bytes, contentType: options?.httpMetadata?.contentType ?? 'application/octet-stream' })
    return { key, size: bytes.byteLength }
  }

  async get(key: string): Promise<R2ObjectBody | null> {
    const object = this.objects.get(key)
    if (!object) return null
    const bytes = object.bytes
    return {
      body: new Response(bytes).body as ReadableStream,
      size: bytes.byteLength,
      text: async () => new TextDecoder().decode(bytes),
      arrayBuffer: async () => bytes.slice().buffer as ArrayBuffer,
    }
  }

  async head(key: string): Promise<R2ObjectMeta | null> {
    const object = this.objects.get(key)
    return object ? { size: object.bytes.byteLength } : null
  }

  async delete(key: string | string[]): Promise<void> {
    for (const item of Array.isArray(key) ? key : [key]) this.objects.delete(item)
  }

  keys(): string[] {
    return [...this.objects.keys()]
  }
}

async function toBytes(value: ArrayBuffer | ArrayBufferView | ReadableStream | string): Promise<Uint8Array> {
  if (typeof value === 'string') return new TextEncoder().encode(value)
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  return new Uint8Array(await new Response(value).arrayBuffer())
}
