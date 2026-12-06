import type {
  ErrorCode,
  FileStatus,
  RoleSlug,
  SharePermission,
  UserStatus,
  VaultItemType,
} from './constants'

export interface ApiErrorBody {
  error: {
    code: ErrorCode | string
    message: string
    details?: unknown
  }
  requestId?: string
}

export interface ApiResponse<T> {
  data: T
  meta?: PageMeta & Record<string, unknown>
}

export interface PageMeta {
  page: number
  pageSize: number
  total: number
  totalPages: number
}

export interface Paginated<T> {
  items: T[]
  meta: PageMeta
}

/** An AES-256-GCM ciphertext + nonce, both base64 encoded. The server never sees the key. */
export interface CipherBlob {
  ciphertext: string
  iv: string
}

export interface WrappedKey extends CipherBlob {
  keyVersion: number
}

export interface KdfParams {
  algorithm: 'PBKDF2-SHA256'
  iterations: number
  saltAuth: string
  saltKek: string
}

export interface VaultMaterial extends KdfParams {
  wrappedKey: WrappedKey
}

export interface RecoveryMaterial {
  kdfSalt: string
  kdfIterations: number
  wrappedKey: WrappedKey
}

export interface PublicUser {
  id: string
  email: string
  displayName: string
  role: RoleSlug
  status: UserStatus
  emailVerified: boolean
  permissions: string[]
  createdAt: string
  lastLoginAt: string | null
}

export interface QuotaInfo {
  planSlug: string
  planName: string
  storageUsedBytes: number
  storageLimitBytes: number
  maxFileSizeBytes: number
  fileCount: number
  shareCount: number
  maxShares: number
}

export interface UserSettings {
  language: 'en' | 'vi' | 'zh'
  theme: 'light'
  sessionTimeoutMinutes: number
  autoLockSeconds: number
  notificationsEnabled: boolean
}

export interface SessionInfo {
  id: string
  token: string
  expiresAt: string
}

export interface AuthResult {
  user: PublicUser
  session: SessionInfo
  vault: VaultMaterial
  quota: QuotaInfo
  settings: UserSettings
}

export interface PreloginResult {
  email: string
  vault: VaultMaterial | null
  turnstileRequired: boolean
}

export interface RegistrationConfig {
  turnstileSiteKey: string | null
  turnstileRequired: boolean
  kdf: { algorithm: 'PBKDF2-SHA256'; iterations: number; saltBytes: number; keyLength: number }
  plan: { slug: string; name: string; storageLimitBytes: number; maxFileSizeBytes: number }
}

export interface EncryptedName extends CipherBlob {}

export interface FolderDto {
  id: string
  parentId: string | null
  name: EncryptedName
  isStarred: boolean
  createdAt: string
  updatedAt: string
}

export interface FileDto {
  id: string
  folderId: string | null
  name: EncryptedName
  mimeType: string
  sizeBytes: number
  originalSizeBytes: number
  isStarred: boolean
  status: FileStatus
  keyVersion: number
  createdAt: string
  updatedAt: string
}

export interface FileInitResult {
  file: FileDto
  uploadUrl: string
}

export interface VaultItemDto {
  id: string
  type: VaultItemType
  category: string
  ciphertext: string
  iv: string
  keyVersion: number
  createdAt: string
  updatedAt: string
}

export interface ShareKdf {
  salt: string
  iterations: number
}

export interface ShareDto {
  id: string
  fileId: string
  token: string
  permission: SharePermission
  isPasswordProtected: boolean
  name: EncryptedName
  wrappedFileKey: WrappedKey
  kdf: ShareKdf | null
  expiresAt: string | null
  maxDownloads: number | null
  downloadCount: number
  revokedAt: string | null
  createdAt: string
}

export interface PublicShareDto {
  token: string
  permission: SharePermission
  isPasswordProtected: boolean
  name: EncryptedName
  wrappedFileKey: WrappedKey
  kdf: ShareKdf | null
  sizeBytes: number
  mimeType: string
  expiresAt: string | null
  remainingDownloads: number | null
}

export interface DeviceDto {
  id: string
  name: string
  platform: string
  trustLevel: 'trusted' | 'untrusted'
  lastSeenAt: string
  createdAt: string
  revokedAt: string | null
  isCurrent: boolean
}

export interface SessionDto {
  id: string
  ip: string
  userAgent: string
  deviceId: string | null
  createdAt: string
  lastUsedAt: string
  expiresAt: string
  revokedAt: string | null
  isCurrent: boolean
}

export interface AdminStats {
  users: number
  activeUsers: number
  suspendedUsers: number
  files: number
  shares: number
  storageUsedBytes: number
  sessions: number
  auditEvents24h: number
  signups7d: number
  planBreakdown: { plan: string; users: number }[]
}

export interface AdminUserRow {
  id: string
  email: string
  displayName: string
  role: RoleSlug
  status: UserStatus
  planSlug: string
  storageUsedBytes: number
  storageLimitBytes: number
  fileCount: number
  shareCount: number
  sessionCount: number
  createdAt: string
  lastLoginAt: string | null
}

export interface PlanDto {
  id: string
  slug: string
  name: string
  storageLimitBytes: number
  maxFileSizeBytes: number
  maxShares: number
  priceCents: number
  currency: string
  isActive: boolean
}

export interface AuditLogDto {
  id: string
  actorId: string | null
  actorEmail: string | null
  actorRole: string | null
  action: string
  targetType: string | null
  targetId: string | null
  ipHash: string | null
  userAgent: string | null
  metadata: Record<string, unknown> | null
  createdAt: string
}

export interface RoleDto {
  id: string
  slug: RoleSlug
  name: string
  description: string | null
  permissions: string[]
}

export interface SystemSettingDto {
  key: string
  value: string
  description: string | null
  updatedAt: string
}

export interface QrHistoryItemDto {
  id: string
  kind: 'generated' | 'scanned'
  ciphertext: string
  iv: string
  createdAt: string
}
