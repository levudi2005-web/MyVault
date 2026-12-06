import { argon2id, argon2Verify } from 'hash-wasm'
import { ARGON2_DEFAULTS } from '../../shared/constants'
import type { Env } from '../env'
import { isDevEnvironment } from './environment'
import { ApiError } from './errors'

const encoder = new TextEncoder()

export async function sha256Hex(value: string | Uint8Array): Promise<string> {
  const data = typeof value === 'string' ? encoder.encode(value) : value
  const digest = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Constant-time-ish comparison for hex digests of equal length. */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export interface Argon2Options {
  memorySizeKiB: number
  iterations: number
  parallelism?: number
}

export function argon2Options(env: Env): Argon2Options {
  const memory = Number.parseInt(env.ARGON2_MEMORY_KIB ?? '', 10)
  const iterations = Number.parseInt(env.ARGON2_ITERATIONS ?? '', 10)
  return {
    memorySizeKiB: Number.isFinite(memory) && memory >= 8 ? memory : ARGON2_DEFAULTS.memorySizeKiB,
    iterations: Number.isFinite(iterations) && iterations >= 1 ? iterations : ARGON2_DEFAULTS.iterations,
    parallelism: ARGON2_DEFAULTS.parallelism,
  }
}

/**
 * Hashes the client-derived authHash with Argon2id.
 * The master password itself never reaches the Worker.
 */
export async function hashAuthHash(authHash: string, options: Argon2Options): Promise<string> {
  return argon2id({
    password: authHash,
    salt: crypto.getRandomValues(new Uint8Array(16)),
    parallelism: options.parallelism ?? 1,
    iterations: options.iterations,
    memorySize: options.memorySizeKiB,
    hashLength: ARGON2_DEFAULTS.hashLength,
    outputType: 'encoded',
  })
}

export async function verifyAuthHash(authHash: string, storedHash: string): Promise<boolean> {
  try {
    return await argon2Verify({ password: authHash, hash: storedHash })
  } catch {
    return false
  }
}

/** Tokens are stored as SHA-256(pepper + token) so a DB leak cannot be replayed. */
export async function hashToken(token: string, pepper: string): Promise<string> {
  return sha256Hex(`${pepper}:token:${token}`)
}

export async function hashIp(ip: string, pepper: string): Promise<string> {
  return sha256Hex(`${pepper}:ip:${ip}`)
}

const DEV_TOKEN_PEPPER = 'dev-only-pepper-change-me'
const MIN_PEPPER_LENGTH = 16

/**
 * Session/share token pepper. Hashing with a publicly known pepper is equivalent to
 * storing tokens in clear text, so outside development/test the Worker refuses to run
 * unless a real secret was provisioned (`wrangler secret put TOKEN_PEPPER`).
 */
export function tokenPepper(env: Env): string {
  const pepper = (env.TOKEN_PEPPER ?? '').trim()
  const strong = pepper.length >= MIN_PEPPER_LENGTH && pepper !== DEV_TOKEN_PEPPER
  if (strong) return pepper
  if (isDevEnvironment(env)) return pepper.length >= MIN_PEPPER_LENGTH ? pepper : DEV_TOKEN_PEPPER
  console.error('token_pepper_not_configured', { environment: env.ENVIRONMENT ?? 'unset' })
  throw ApiError.internal('Server configuration error')
}
