import type {
  AuditLogDto,
  DeviceDto,
  FileDto,
  FolderDto,
  PlanDto,
  PublicShareDto,
  SessionDto,
  ShareDto,
  SystemSettingDto,
  UserSettings,
  VaultItemDto,
} from '../../shared/types'
import type { FileStatus, RoleSlug, SharePermission, UserStatus, VaultItemType } from '../../shared/constants'
import { toBool } from './db'

export interface UserRow {
  id: string
  email: string
  display_name: string
  role: RoleSlug
  role_id: string
  status: UserStatus
  email_verified: number
  created_at: string
  last_login_at: string | null
  permissions: string | null
}

export interface VaultRow {
  id: string
  user_id: string
  kdf_algorithm: 'PBKDF2-SHA256'
  kdf_iterations: number
  kdf_salt_auth: string
  kdf_salt_kek: string
  wrapped_key: string
  wrapped_key_iv: string
  key_version: number
}

export interface FileRow {
  id: string
  user_id: string
  folder_id: string | null
  name_cipher: string
  name_iv: string
  mime_type: string
  size_bytes: number
  original_size_bytes: number
  r2_key: string
  key_version: number
  is_starred: number
  status: FileStatus
  created_at: string
  updated_at: string
}

export interface FolderRow {
  id: string
  user_id: string
  parent_id: string | null
  name_cipher: string
  name_iv: string
  is_starred: number
  created_at: string
  updated_at: string
}

export interface VaultItemRow {
  id: string
  user_id: string
  item_type: VaultItemType
  category: string
  ciphertext: string
  iv: string
  key_version: number
  created_at: string
  updated_at: string
}

export interface ShareRow {
  id: string
  owner_id: string
  file_id: string
  token_hash: string
  permission: SharePermission
  name_cipher: string
  name_iv: string
  wrapped_file_key: string
  wrapped_file_key_iv: string
  kdf_salt: string | null
  kdf_iterations: number | null
  is_password_protected: number
  expires_at: string | null
  max_downloads: number | null
  download_count: number
  revoked_at: string | null
  created_at: string
}

export interface DeviceRow {
  id: string
  user_id: string
  name: string
  platform: string
  trust_level: 'trusted' | 'untrusted'
  last_seen_at: string
  created_at: string
  revoked_at: string | null
}

export interface SessionRow {
  id: string
  user_id: string
  device_id: string | null
  ip: string
  user_agent: string
  created_at: string
  last_used_at: string
  expires_at: string
  revoked_at: string | null
}

export interface PlanRow {
  id: string
  slug: string
  name: string
  storage_limit_bytes: number
  max_file_size_bytes: number
  max_shares: number
  price_cents: number
  currency: string
  is_active: number
}

export function mapFile(row: FileRow): FileDto {
  return {
    id: row.id,
    folderId: row.folder_id,
    name: { ciphertext: row.name_cipher, iv: row.name_iv },
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    originalSizeBytes: row.original_size_bytes,
    isStarred: toBool(row.is_starred),
    status: row.status,
    keyVersion: row.key_version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function mapFolder(row: FolderRow): FolderDto {
  return {
    id: row.id,
    parentId: row.parent_id,
    name: { ciphertext: row.name_cipher, iv: row.name_iv },
    isStarred: toBool(row.is_starred),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function mapVaultItem(row: VaultItemRow): VaultItemDto {
  return {
    id: row.id,
    type: row.item_type,
    category: row.category,
    ciphertext: row.ciphertext,
    iv: row.iv,
    keyVersion: row.key_version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function mapShare(row: ShareRow): ShareDto {
  return {
    id: row.id,
    fileId: row.file_id,
    token: '',
    permission: row.permission,
    isPasswordProtected: toBool(row.is_password_protected),
    name: { ciphertext: row.name_cipher, iv: row.name_iv },
    wrappedFileKey: {
      ciphertext: row.wrapped_file_key,
      iv: row.wrapped_file_key_iv,
      keyVersion: 1,
    },
    kdf: row.kdf_salt && row.kdf_iterations ? { salt: row.kdf_salt, iterations: row.kdf_iterations } : null,
    expiresAt: row.expires_at,
    maxDownloads: row.max_downloads,
    downloadCount: row.download_count,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  }
}

export function mapPublicShare(
  row: ShareRow,
  sizeBytes: number,
  mimeType: string,
  token: string,
): PublicShareDto {
  const remaining = row.max_downloads === null ? null : Math.max(0, row.max_downloads - row.download_count)
  return {
    token,
    permission: row.permission,
    isPasswordProtected: toBool(row.is_password_protected),
    name: { ciphertext: row.name_cipher, iv: row.name_iv },
    wrappedFileKey: {
      ciphertext: row.wrapped_file_key,
      iv: row.wrapped_file_key_iv,
      keyVersion: 1,
    },
    kdf: row.kdf_salt && row.kdf_iterations ? { salt: row.kdf_salt, iterations: row.kdf_iterations } : null,
    sizeBytes,
    mimeType,
    expiresAt: row.expires_at,
    remainingDownloads: remaining,
  }
}

export function mapDevice(row: DeviceRow, currentDeviceId: string | null): DeviceDto {
  return {
    id: row.id,
    name: row.name,
    platform: row.platform,
    trustLevel: row.trust_level,
    lastSeenAt: row.last_seen_at,
    createdAt: row.created_at,
    revokedAt: row.revoked_at,
    isCurrent: row.id === currentDeviceId,
  }
}

export function mapSession(row: SessionRow, currentSessionId: string | null): SessionDto {
  return {
    id: row.id,
    ip: row.ip,
    userAgent: row.user_agent,
    deviceId: row.device_id,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    isCurrent: row.id === currentSessionId,
  }
}

export function mapPlan(row: PlanRow): PlanDto {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    storageLimitBytes: row.storage_limit_bytes,
    maxFileSizeBytes: row.max_file_size_bytes,
    maxShares: row.max_shares,
    priceCents: row.price_cents,
    currency: row.currency,
    isActive: toBool(row.is_active),
  }
}

export function mapSettings(row: SettingsRow): UserSettings {
  return {
    language: row.language,
    theme: row.theme,
    sessionTimeoutMinutes: row.session_timeout_minutes,
    autoLockSeconds: row.auto_lock_seconds,
    notificationsEnabled: toBool(row.notifications_enabled),
  }
}

export function mapAuditLog(row: AuditRow): AuditLogDto {
  let metadata: Record<string, unknown> | null = null
  if (row.metadata) {
    try {
      metadata = JSON.parse(row.metadata) as Record<string, unknown>
    } catch {
      metadata = { raw: row.metadata }
    }
  }
  return {
    id: row.id,
    actorId: row.actor_id,
    actorEmail: row.actor_email,
    actorRole: row.actor_role,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    ipHash: row.ip_hash,
    userAgent: row.user_agent,
    metadata,
    createdAt: row.created_at,
  }
}

export function mapSystemSetting(row: {
  key: string
  value: string
  description: string | null
  updated_at: string
}): SystemSettingDto {
  return { key: row.key, value: row.value, description: row.description, updatedAt: row.updated_at }
}

export interface SettingsRow {
  language: 'en' | 'vi' | 'zh'
  theme: 'light'
  session_timeout_minutes: number
  auto_lock_seconds: number
  notifications_enabled: number
}

export interface AuditRow {
  id: string
  actor_id: string | null
  actor_email: string | null
  actor_role: string | null
  action: string
  target_type: string | null
  target_id: string | null
  ip_hash: string | null
  user_agent: string | null
  metadata: string | null
  created_at: string
}
