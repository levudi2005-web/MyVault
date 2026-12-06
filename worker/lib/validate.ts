import type { Context } from 'hono'
import type { ZodType } from 'zod'
import { ApiError } from './errors'

const ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/

function formatIssues(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  return error.issues.slice(0, 20).map((issue) => ({
    path: issue.path.map((part) => String(part)).join('.'),
    message: issue.message,
  }))
}

export async function parseBody<T>(c: Context, schema: ZodType<T>): Promise<T> {
  let raw: unknown
  try {
    raw = await c.req.json()
  } catch {
    throw new ApiError('BAD_REQUEST', 'Request body must be valid JSON', 400)
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) throw ApiError.validation('Invalid request body', formatIssues(parsed.error))
  return parsed.data
}

/** Query strings are normalised so `?starred=false` does not become truthy. */
export function parseQuery<T>(c: Context, schema: ZodType<T>): T {
  const normalised: Record<string, unknown> = {}
  for (const [key, value] of new URL(c.req.url).searchParams.entries()) {
    if (value === '') continue
    if (value === 'true') normalised[key] = true
    else if (value === 'false') normalised[key] = false
    else normalised[key] = value
  }
  const parsed = schema.safeParse(normalised)
  if (!parsed.success) throw ApiError.validation('Invalid query parameters', formatIssues(parsed.error))
  return parsed.data
}

export function requireId(value: string | undefined, label = 'id'): string {
  if (!value || !ID_PATTERN.test(value)) throw ApiError.validation(`Invalid ${label}`)
  return value
}

export function requireParam(c: Context, name: string): string {
  return requireId(c.req.param(name), name)
}

const SLUG_PATTERN = /^[a-z0-9_-]{2,64}$/

/** Role/plan slugs are shorter than identifiers (`user`, `admin`), so they need their own check. */
export function requireSlug(value: string | undefined, label = 'slug'): string {
  if (!value || !SLUG_PATTERN.test(value)) throw ApiError.validation(`Invalid ${label}`)
  return value
}
