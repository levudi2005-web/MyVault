import { RATE_LIMITS } from '../../shared/constants'
import type { D1Database } from '../env'
import { ApiError } from './errors'
import type { AppContext } from './response'

export type RateLimitGroup = keyof typeof RATE_LIMITS

export interface RateLimitResult {
  allowed: boolean
  limit: number
  remaining: number
  retryAfterSeconds: number
}

export function clientIp(c: AppContext): string {
  const connecting = c.req.header('cf-connecting-ip')
  if (connecting) return connecting
  const forwarded = c.req.header('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0]!.trim()
  return 'unknown'
}

/**
 * Fixed-window counter stored in D1 so limits hold across Worker isolates.
 * A single UPSERT keeps it to one round trip per request.
 */
export async function consumeRateLimit(
  db: D1Database,
  bucket: string,
  group: RateLimitGroup,
): Promise<RateLimitResult> {
  const { limit, windowSeconds } = RATE_LIMITS[group]
  const nowSeconds = Math.floor(Date.now() / 1000)
  const windowStart = Math.floor(nowSeconds / windowSeconds) * windowSeconds
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT (bucket) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start = excluded.window_start
                      THEN rate_limits.count + 1 ELSE 1 END,
         window_start = excluded.window_start
       RETURNING count`,
    )
    .bind(bucket.slice(0, 200), windowStart)
    .first<{ count: number }>()

  const used = Number(row?.count ?? 1)
  return {
    allowed: used <= limit,
    limit,
    remaining: Math.max(0, limit - used),
    retryAfterSeconds: Math.max(1, windowStart + windowSeconds - nowSeconds),
  }
}

export async function enforceRateLimit(
  db: D1Database,
  bucket: string,
  group: RateLimitGroup,
): Promise<void> {
  const result = await consumeRateLimit(db, bucket, group)
  if (!result.allowed) {
    throw ApiError.rateLimited('Too many requests, please try again shortly', result.retryAfterSeconds)
  }
}
