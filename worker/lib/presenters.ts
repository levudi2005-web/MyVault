import type { AuthUser } from '../env'
import type { PublicUser, QuotaInfo, UserSettings, VaultMaterial } from '../../shared/types'
import type { QuotaSnapshot } from './quotas'
import { mapSettings, type SettingsRow, type UserRow, type VaultRow } from './mappers'

export function publicUserFromAuth(user: AuthUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
    emailVerified: user.emailVerified,
    permissions: user.permissions,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  }
}

export function publicUserFromRow(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    status: row.status,
    emailVerified: row.email_verified === 1,
    permissions: row.permissions ? row.permissions.split(',') : [],
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  }
}

/** Only opaque key material crosses the wire — the Worker cannot unwrap it. */
export function vaultMaterial(row: VaultRow): VaultMaterial {
  return {
    algorithm: row.kdf_algorithm,
    iterations: Number(row.kdf_iterations),
    saltAuth: row.kdf_salt_auth,
    saltKek: row.kdf_salt_kek,
    wrappedKey: {
      ciphertext: row.wrapped_key,
      iv: row.wrapped_key_iv,
      keyVersion: Number(row.key_version),
    },
  }
}

export function quotaInfo(quota: QuotaSnapshot): QuotaInfo {
  return {
    planSlug: quota.planSlug,
    planName: quota.planName,
    storageUsedBytes: quota.storageUsedBytes,
    storageLimitBytes: quota.storageLimitBytes,
    maxFileSizeBytes: quota.maxFileSizeBytes,
    fileCount: quota.fileCount,
    shareCount: quota.shareCount,
    maxShares: quota.maxShares,
  }
}

export function settingsFromRow(row: SettingsRow): UserSettings {
  return mapSettings(row)
}
