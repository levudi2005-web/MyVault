import type { RoleSlug, UserStatus } from '../shared/constants'

/** Minimal structural D1 types so the Worker compiles without pulling in DOM/Worker globals. */
export interface D1Result<T = Record<string, unknown>> {
  results?: T[]
  success: boolean
  meta: { changes?: number; last_row_id?: number; duration?: number }
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  first<T = Record<string, unknown>>(columnName?: string): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>
  exec(query: string): Promise<{ count: number; duration: number }>
}

export interface R2ObjectBody {
  body: ReadableStream
  size: number
  httpEtag?: string
  text(): Promise<string>
  arrayBuffer(): Promise<ArrayBuffer>
}

export interface R2ObjectMeta {
  size: number
  httpEtag?: string
}

export interface R2Bucket {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream | string,
    options?: { httpMetadata?: { contentType?: string }; customMetadata?: Record<string, string> },
  ): Promise<unknown>
  get(key: string, options?: { range?: { offset: number; length?: number } }): Promise<R2ObjectBody | null>
  head(key: string): Promise<R2ObjectMeta | null>
  delete(key: string | string[]): Promise<void>
}

export interface Env {
  DB: D1Database
  BUCKET: R2Bucket
  ENVIRONMENT?: string
  APP_ORIGIN?: string
  SHARE_LINK_BASE?: string
  TURNSTILE_SITE_KEY?: string
  TURNSTILE_SECRET?: string
  /** Server pepper mixed into every stored hash (tokens, IP hashes). Rotate with care. */
  TOKEN_PEPPER?: string
  ARGON2_MEMORY_KIB?: string
  ARGON2_ITERATIONS?: string
}

export interface AuthUser {
  id: string
  email: string
  displayName: string
  role: RoleSlug
  roleId: string
  status: UserStatus
  emailVerified: boolean
  permissions: string[]
  createdAt: string
  lastLoginAt: string | null
}

export interface AppBindings {
  Bindings: Env
  Variables: {
    user: AuthUser | null
    sessionId: string | null
    requestId: string
  }
}
