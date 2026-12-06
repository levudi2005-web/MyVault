/**
 * Zero-knowledge authentication.
 *
 * The master password never leaves the browser:
 *  - `authHash = PBKDF2(masterPassword, saltAuth)` is what the server hashes again with Argon2id.
 *  - `kek       = PBKDF2(masterPassword, saltKek)` unwraps the random 256-bit vault key.
 *  - The recovery code is the vault key in hex, so it can restore the key without the password.
 */
import { KDF_DEFAULTS, MIN_MASTER_PASSWORD_LENGTH } from '../../../shared/constants'
import type {
  AuthResult,
  PreloginResult,
  PublicUser,
  QuotaInfo,
  RecoveryMaterial,
  UserSettings,
  VaultMaterial,
} from '../../../shared/types'
import { apiRequest, getAuthToken } from './api'
import {
  bytesToBase64,
  decodeRecoveryCode,
  deriveCredentials,
  deriveShareKey,
  encodeRecoveryCode,
  generateKdfSalts,
  generateVaultKey,
  randomBytes,
  sha256Hex,
  unwrapVaultKey,
  wrapVaultKey,
} from './crypto'
import {
  attachSession,
  clearSession,
  getSession,
  getVaultKeyBytes,
  startSession,
  unlockSession,
  updateVaultMaterial,
} from './session'

const RECOVERY_ITERATIONS = KDF_DEFAULTS.iterations
const RECOVERY_SALT_BYTES = 16

const WRONG_PASSWORD = 'Incorrect master password. Please try again.'

function describeBrowser(userAgent: string): string {
  if (/edg\//i.test(userAgent)) return 'Edge'
  if (/opr\//i.test(userAgent)) return 'Opera'
  if (/chrome|crios/i.test(userAgent)) return 'Chrome'
  if (/firefox|fxios/i.test(userAgent)) return 'Firefox'
  if (/safari/i.test(userAgent)) return 'Safari'
  return 'Browser'
}

function deviceInfo(): { name: string; platform: string } {
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const platform = typeof navigator === 'undefined' ? 'unknown' : navigator.platform || 'unknown'
  return { name: `${describeBrowser(userAgent)} on ${platform}`, platform }
}

function assertPassword(password: string) {
  if (password.length < MIN_MASTER_PASSWORD_LENGTH) {
    throw new Error(`Master password must be at least ${MIN_MASTER_PASSWORD_LENGTH} characters long.`)
  }
}

/** Builds the recovery record: the vault key sealed with a key derived from the recovery code. */
async function buildRecoveryMaterial(
  vaultKey: Uint8Array,
): Promise<RecoveryMaterial & { verifier: string }> {
  const kdfSalt = bytesToBase64(randomBytes(RECOVERY_SALT_BYTES))
  const recoveryKey = await deriveShareKey(encodeRecoveryCode(vaultKey), kdfSalt, RECOVERY_ITERATIONS)
  const wrappedKey = await wrapVaultKey(recoveryKey, vaultKey)
  return { kdfSalt, kdfIterations: RECOVERY_ITERATIONS, wrappedKey, verifier: await sha256Hex(vaultKey) }
}

function newVaultMaterial(
  salts: { saltAuth: string; saltKek: string },
  wrappedKey: VaultMaterial['wrappedKey'],
): VaultMaterial {
  return {
    algorithm: KDF_DEFAULTS.algorithm,
    iterations: KDF_DEFAULTS.iterations,
    saltAuth: salts.saltAuth,
    saltKek: salts.saltKek,
    wrappedKey,
  }
}

function adoptAuthResult(result: AuthResult, vaultKey: Uint8Array) {
  startSession({
    token: result.session.token,
    user: result.user,
    quota: result.quota,
    settings: result.settings,
    vault: result.vault,
    vaultKey,
  })
}

export interface RegisterInput {
  email: string
  displayName: string
  password: string
}

/** Creates the account and returns the one-time recovery code to show the user. */
export async function register({ email, displayName, password }: RegisterInput): Promise<string> {
  assertPassword(password)

  const salts = generateKdfSalts()
  const { authHash, kek } = await deriveCredentials(password, {
    ...salts,
    iterations: KDF_DEFAULTS.iterations,
  })
  const vaultKey = await generateVaultKey()
  const wrappedKey = await wrapVaultKey(kek, vaultKey)

  const result = await apiRequest<AuthResult>('/auth/register', {
    method: 'POST',
    body: {
      email,
      displayName,
      authHash,
      vault: newVaultMaterial(salts, wrappedKey),
      recovery: await buildRecoveryMaterial(vaultKey),
      device: deviceInfo(),
    },
  })

  adoptAuthResult(result, vaultKey)
  return encodeRecoveryCode(vaultKey)
}

export async function login(email: string, password: string): Promise<void> {
  const prelogin = await apiRequest<PreloginResult>('/auth/prelogin', { method: 'POST', body: { email } })
  if (!prelogin.vault) throw new Error('No vault is registered for this email address.')

  const { authHash, kek } = await deriveCredentials(password, prelogin.vault)
  const vaultKey = await unwrapVaultKey(kek, prelogin.vault.wrappedKey).catch(() => {
    throw new Error(WRONG_PASSWORD)
  })

  const result = await apiRequest<AuthResult>('/auth/login', {
    method: 'POST',
    body: { email, authHash, device: deviceInfo() },
  })
  adoptAuthResult(result, vaultKey)
}

/** Re-derives the vault key for an already authenticated (but locked) session. */
export async function unlock(password: string): Promise<void> {
  const session = getSession()
  if (!session.user) throw new Error('No account is signed in on this device.')

  let vault = session.vault
  if (!vault) {
    const prelogin = await apiRequest<PreloginResult>('/auth/prelogin', {
      method: 'POST',
      body: { email: session.user.email },
    })
    if (!prelogin.vault) throw new Error('No vault is registered for this account.')
    vault = prelogin.vault
  }

  const { kek } = await deriveCredentials(password, vault)
  const vaultKey = await unwrapVaultKey(kek, vault.wrappedKey).catch(() => {
    throw new Error(WRONG_PASSWORD)
  })
  unlockSession(vaultKey, vault)
}

/** Restores the vault from the recovery code and sets a new master password. */
export async function recover(email: string, recoveryCode: string, password: string): Promise<void> {
  assertPassword(password)

  const vaultKey = decodeRecoveryCode(recoveryCode)
  const recoveryVerifier = await sha256Hex(vaultKey)
  const salts = generateKdfSalts()
  const { authHash, kek } = await deriveCredentials(password, {
    ...salts,
    iterations: KDF_DEFAULTS.iterations,
  })
  const wrappedKey = await wrapVaultKey(kek, vaultKey)

  const result = await apiRequest<AuthResult>('/auth/recover', {
    method: 'POST',
    body: {
      email,
      recoveryVerifier,
      authHash,
      vault: newVaultMaterial(salts, wrappedKey),
      recovery: await buildRecoveryMaterial(vaultKey),
    },
  })
  adoptAuthResult(result, vaultKey)
}

/**
 * Rotates the master password of an unlocked vault.
 *
 * The vault key itself never changes: it is re-wrapped with a key derived from
 * the new password and a fresh recovery record is published, so previously
 * saved recovery codes keep working. The server signs out every other device.
 */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  assertPassword(newPassword)

  const session = getSession()
  if (!session.user) throw new Error('No account is signed in on this device.')

  let vault = session.vault
  if (!vault) {
    const prelogin = await apiRequest<PreloginResult>('/auth/prelogin', {
      method: 'POST',
      body: { email: session.user.email },
    })
    if (!prelogin.vault) throw new Error('No vault is registered for this account.')
    vault = prelogin.vault
  }

  const vaultKey = getVaultKeyBytes()
  const current = await deriveCredentials(currentPassword, vault)
  await unwrapVaultKey(current.kek, vault.wrappedKey).catch(() => {
    throw new Error(WRONG_PASSWORD)
  })

  const salts = generateKdfSalts()
  const next = await deriveCredentials(newPassword, { ...salts, iterations: KDF_DEFAULTS.iterations })
  const material = newVaultMaterial(salts, await wrapVaultKey(next.kek, vaultKey))

  await apiRequest<{ updated: boolean }>('/auth/change-password', {
    method: 'POST',
    body: {
      currentAuthHash: current.authHash,
      authHash: next.authHash,
      vault: material,
      recovery: await buildRecoveryMaterial(vaultKey),
    },
  })

  updateVaultMaterial(material)
}

interface MeResult {
  user: PublicUser
  vault: VaultMaterial
  quota: QuotaInfo
  settings: UserSettings
}

/** Re-attaches a stored bearer token on page load. Returns false when it is not usable. */
export async function restoreSession(): Promise<boolean> {
  if (!getAuthToken()) return false
  try {
    const me = await apiRequest<MeResult>('/auth/me')
    attachSession({ user: me.user, quota: me.quota, settings: me.settings, vault: me.vault })
    return true
  } catch {
    clearSession()
    return false
  }
}

export async function logout(): Promise<void> {
  try {
    await apiRequest<{ revoked: boolean }>('/auth/logout', { method: 'POST' })
  } catch {
    // The token may already be expired or revoked — signing out locally is enough.
  }
  clearSession()
}
