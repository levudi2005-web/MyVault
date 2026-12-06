/**
 * View models returned by the vault services.
 *
 * The API stores every name, entry and note as opaque ciphertext, so the
 * services decrypt DTOs into these shapes before they reach React components.
 */
import type { SharePermission } from '../../../shared/constants'

export interface VaultFile {
  id: string
  name: string
  mimeType: string
  /** Encrypted size on the server (plaintext size + 28 bytes of AES-GCM overhead). */
  size: number
  folderId: string | null
  createdAt: string
  updatedAt: string
  starred: boolean
  isFolder: boolean
}

export type PasswordCategory = 'Personal' | 'Work' | 'Finance' | 'Other'

export interface PasswordEntry {
  id: string
  website: string
  username: string
  password: string
  category: PasswordCategory
}

export interface PasswordDraft {
  id?: string
  website: string
  username: string
  password: string
  category: PasswordCategory
}

export interface AuthenticatorEntry {
  id: string
  service: string
  account: string
  /** Base32 TOTP secret — kept in memory only, never rendered. */
  secret: string
  code: string
}

export type QrKind = 'generated' | 'scanned'

export interface QrHistoryItem {
  id: string
  value: string
  kind: QrKind
  createdAt: string
}

export interface ShareEntry {
  id: string
  fileId: string
  fileName: string
  /** Full public link, or an empty string when this browser never saw the token. */
  link: string
  permission: SharePermission
  expiresAt: string | null
  revoked: boolean
  downloadCount: number
}

export interface VaultSettings {
  displayName: string
  language: 'en' | 'vi' | 'zh'
  theme: 'light'
  sessionTimeoutMinutes: number
  autoLockSeconds: number
  notificationsEnabled: boolean
}

export interface VaultDevice {
  id: string
  name: string
  platform: string
  trustLevel: 'trusted' | 'untrusted'
  lastSeenAt: string
  createdAt: string
  isCurrent: boolean
}

export interface PublicShareView {
  token: string
  fileName: string
  permission: SharePermission
  sizeBytes: number
  mimeType: string
  expiresAt: string | null
  remainingDownloads: number | null
}
