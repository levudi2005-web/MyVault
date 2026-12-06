import { ERRORS } from '../../shared/constants'
import { ApiError } from './errors'
import type { AppContext } from './response'
import { loadSystemSettings } from './settings'

interface TurnstileResponse {
  success: boolean
  'error-codes'?: string[]
}

/**
 * Verifies a Cloudflare Turnstile token when the deployment enables it.
 * When no secret is configured (local dev) verification is skipped so the API stays usable.
 */
export async function verifyTurnstile(c: AppContext, token: string | undefined): Promise<void> {
  const settings = await loadSystemSettings(c.env.DB)
  const secret = c.env.TURNSTILE_SECRET
  const required = settings.turnstileRequired || Boolean(secret)

  if (!required) return
  if (!secret) {
    console.warn('turnstile_required_without_secret')
    return
  }
  if (!token) throw new ApiError(ERRORS.turnstileFailed, 'Bot verification token is missing', 400)

  const body = new FormData()
  body.set('secret', secret)
  body.set('response', token)
  const ip = c.req.header('cf-connecting-ip')
  if (ip) body.set('remoteip', ip)

  let result: TurnstileResponse
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
    })
    result = (await response.json()) as TurnstileResponse
  } catch (error) {
    console.error('turnstile_verify_error', { error: String(error) })
    throw new ApiError(ERRORS.turnstileFailed, 'Bot verification is temporarily unavailable', 502)
  }

  if (!result.success) {
    throw new ApiError(ERRORS.turnstileFailed, 'Bot verification failed', 400, result['error-codes'] ?? null)
  }
}
