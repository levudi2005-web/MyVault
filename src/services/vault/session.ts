/**
 * Client-side vault session store.
 *
 * Only the bearer token survives a page reload (see `api.ts`). The vault key
 * lives in memory as raw bytes plus a cached `CryptoKey`; reloading the tab
 * therefore drops the key and leaves the session in the `locked` state until
 * the master password is entered again.
 */
import type { PublicUser, QuotaInfo, UserSettings, VaultMaterial } from '../../../shared/types'
import { setAuthToken } from './api'
import { importVaultKey } from './crypto'

export type SessionStatus = 'anonymous' | 'locked' | 'unlocked'

export interface VaultSession {
  status: SessionStatus
  user: PublicUser | null
  quota: QuotaInfo | null
  settings: UserSettings | null
  vault: VaultMaterial | null
}

const EMPTY_SESSION: VaultSession = {
  status: 'anonymous',
  user: null,
  quota: null,
  settings: null,
  vault: null,
}

let current: VaultSession = EMPTY_SESSION
let vaultKeyBytes: Uint8Array | null = null
let vaultKeyCache: { bytes: Uint8Array; key: CryptoKey } | null = null
const listeners = new Set<(session: VaultSession) => void>()

export function getSession(): VaultSession {
  return current
}

export function subscribeSession(listener: (session: VaultSession) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function update(patch: Partial<VaultSession>) {
  current = { ...current, ...patch }
  for (const listener of listeners) listener(current)
}

export interface StartSessionInput {
  token: string
  user: PublicUser
  quota: QuotaInfo
  settings: UserSettings
  vault: VaultMaterial
  vaultKey: Uint8Array
}

/** Stores credentials and marks the vault as unlocked (login / register / recover). */
export function startSession(input: StartSessionInput) {
  setAuthToken(input.token)
  vaultKeyBytes = input.vaultKey
  vaultKeyCache = null
  update({
    status: 'unlocked',
    user: input.user,
    quota: input.quota,
    settings: input.settings,
    vault: input.vault,
  })
}

/** Re-attaches profile data from a stored token without unlocking the vault. */
export function attachSession(input: {
  user: PublicUser
  quota: QuotaInfo
  settings: UserSettings
  vault: VaultMaterial | null
}) {
  update({
    status: 'locked',
    user: input.user,
    quota: input.quota,
    settings: input.settings,
    vault: input.vault,
  })
}

/** Installs an already-unwrapped vault key (unlock flow). */
export function unlockSession(vaultKey: Uint8Array, vault: VaultMaterial) {
  vaultKeyBytes = vaultKey
  vaultKeyCache = null
  update({ status: 'unlocked', vault })
}

/** Drops the vault key but keeps the bearer token so the user can unlock again. */
export function lockSession() {
  vaultKeyBytes = null
  vaultKeyCache = null
  if (current.status === 'unlocked') update({ status: 'locked' })
}

/** Full sign-out: clears the token, the profile and the vault key. */
export function clearSession() {
  vaultKeyBytes = null
  vaultKeyCache = null
  setAuthToken(null)
  update({ ...EMPTY_SESSION })
}

export function updateQuota(quota: QuotaInfo) {
  update({ quota })
}

export function updateUser(user: PublicUser) {
  update({ user })
}

export function updateSettings(settings: UserSettings) {
  update({ settings })
}

/** Replaces the stored KDF material after a master-password rotation. */
export function updateVaultMaterial(vault: VaultMaterial) {
  update({ vault })
}

export function isUnlocked(): boolean {
  return current.status === 'unlocked' && vaultKeyBytes !== null
}

/** Raw vault key bytes — required for HKDF file-key derivation. */
export function getVaultKeyBytes(): Uint8Array {
  if (!vaultKeyBytes) throw new Error('Vault is locked. Unlock it with your master password to continue.')
  return vaultKeyBytes
}

/** AES-GCM vault key for encrypting names and vault items. */
export async function getVaultKey(): Promise<CryptoKey> {
  const bytes = getVaultKeyBytes()
  if (vaultKeyCache && vaultKeyCache.bytes === bytes) return vaultKeyCache.key
  const key = await importVaultKey(bytes)
  vaultKeyCache = { bytes, key }
  return key
}
