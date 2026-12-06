/**
 * Shared constants used by both the React client and the Cloudflare Worker.
 * Keep this file free of runtime dependencies so it can run in any environment.
 */

export const API_VERSION = 'v1'
export const API_PREFIX = `/api/${API_VERSION}`

/** Storage limits are always enforced by the backend. The frontend only displays values returned by the API. */
export const DEFAULT_FREE_PLAN = {
  slug: 'free',
  name: 'Free',
  storageLimitBytes: 100 * 1024 * 1024,
  maxFileSizeBytes: 25 * 1024 * 1024,
  maxShares: 20,
} as const

export const KDF_DEFAULTS = {
  algorithm: 'PBKDF2-SHA256',
  iterations: 310_000,
  keyLength: 32,
  saltBytes: 16,
} as const

/**
 * Server-side password hashing (Argon2id). The value hashed is the client-derived
 * authHash (256-bit), never the raw master password.
 * These parameters need a Workers Paid plan (30s CPU); free tier can lower them via env vars.
 */
export const ARGON2_DEFAULTS = {
  memorySizeKiB: 19_456,
  iterations: 3,
  parallelism: 1,
  hashLength: 32,
} as const


export const CRYPTO_VERSION = 1

/** Session lifetime for issued bearer tokens (server-side). */
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60
/** Device sessions are rotated / expired by the client when locked for longer than this. */
export const MAX_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60

export const SESSION_COOKIE = '__Host-myvault_session'

export const ROLE_SLUGS = ['super_admin', 'admin', 'user'] as const
export type RoleSlug = (typeof ROLE_SLUGS)[number]

export const USER_STATUSES = ['active', 'suspended', 'deleted'] as const
export type UserStatus = (typeof USER_STATUSES)[number]

export const FILE_STATUSES = ['pending', 'active'] as const
export type FileStatus = (typeof FILE_STATUSES)[number]

export const VAULT_ITEM_TYPES = ['password', 'totp', 'note', 'generic'] as const
export type VaultItemType = (typeof VAULT_ITEM_TYPES)[number]

export const SHARE_PERMISSIONS = ['view', 'download'] as const
export type SharePermission = (typeof SHARE_PERMISSIONS)[number]

export const AUDIT_ACTIONS = {
  authRegister: 'auth.register',
  authLogin: 'auth.login',
  authLoginFailed: 'auth.login_failed',
  authLogout: 'auth.logout',
  authRecover: 'auth.recover',
  authPasswordChange: 'auth.password_change',
  userUpdate: 'user.update',
  userDelete: 'user.delete',
  quotaUpdate: 'quota.update',
  fileUpload: 'file.upload',
  fileDownload: 'file.download',
  fileDelete: 'file.delete',
  fileUpdate: 'file.update',
  shareCreate: 'share.create',
  shareRevoke: 'share.revoke',
  shareAccess: 'share.access',
  deviceRevoke: 'device.revoke',
  sessionRevoke: 'session.revoke',
  adminUserStatus: 'admin.user_status',
  adminUserRole: 'admin.user_role',
  adminPlanWrite: 'admin.plan_write',
  adminSettingsWrite: 'admin.system_setting_write',
  adminRolePermissions: 'admin.role_permissions',
} as const

/** Permission slugs used by role_permissions (N-N) and checked by the Worker. */
export const PERMISSIONS = {
  usersRead: 'users.read',
  usersWrite: 'users.write',
  usersDelete: 'users.delete',
  rolesRead: 'roles.read',
  rolesWrite: 'roles.write',
  plansRead: 'plans.read',
  plansWrite: 'plans.write',
  quotasRead: 'quotas.read',
  quotasWrite: 'quotas.write',
  sessionsRead: 'sessions.read',
  sessionsRevoke: 'sessions.revoke',
  auditRead: 'audit.read',
  systemRead: 'system_settings.read',
  systemWrite: 'system_settings.write',
  metadataRead: 'files.metadata.read',
} as const

export type PermissionSlug = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

export const ROLE_PERMISSIONS: Record<RoleSlug, readonly PermissionSlug[]> = {
  super_admin: Object.values(PERMISSIONS),
  admin: [
    PERMISSIONS.usersRead,
    PERMISSIONS.usersWrite,
    PERMISSIONS.plansRead,
    PERMISSIONS.quotasRead,
    PERMISSIONS.quotasWrite,
    PERMISSIONS.sessionsRead,
    PERMISSIONS.sessionsRevoke,
    PERMISSIONS.auditRead,
    PERMISSIONS.systemRead,
    PERMISSIONS.metadataRead,
  ],
  user: [],
}

export const ERRORS = {
  badRequest: 'BAD_REQUEST',
  validation: 'VALIDATION_ERROR',
  unauthorized: 'UNAUTHORIZED',
  forbidden: 'FORBIDDEN',
  notFound: 'NOT_FOUND',
  conflict: 'CONFLICT',
  quotaExceeded: 'QUOTA_EXCEEDED',
  rateLimited: 'RATE_LIMITED',
  turnstileFailed: 'TURNSTILE_FAILED',
  shareExpired: 'SHARE_EXPIRED',
  shareRevoked: 'SHARE_REVOKED',
  shareExhausted: 'SHARE_EXHAUSTED',
  internal: 'INTERNAL_ERROR',
  notImplemented: 'NOT_IMPLEMENTED',
} as const

export type ErrorCode = (typeof ERRORS)[keyof typeof ERRORS]

/** Route-level rate limit windows (requests per window per IP + route group). */
export const RATE_LIMITS = {
  auth: { limit: 10, windowSeconds: 60 },
  sensitive: { limit: 30, windowSeconds: 60 },
  sharePublic: { limit: 60, windowSeconds: 60 },
  default: { limit: 240, windowSeconds: 60 },
} as const

export const MAX_JSON_BODY_BYTES = 512 * 1024
export const MAX_ENCRYPTED_FILE_BYTES = 200 * 1024 * 1024
export const MIN_MASTER_PASSWORD_LENGTH = 10
