import type { Env } from '../env'

/**
 * Only explicitly named development/test environments relax security defaults.
 * Anything else — production, staging, or an unset `ENVIRONMENT` — is treated as
 * production so a forgotten wrangler var fails closed instead of open.
 */
export function isDevEnvironment(env: Pick<Env, 'ENVIRONMENT'>): boolean {
  const value = (env.ENVIRONMENT ?? '').trim().toLowerCase()
  return value === 'development' || value === 'test'
}
