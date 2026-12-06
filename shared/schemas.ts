import { z } from 'zod'
import {
  FILE_STATUSES,
  MAX_ENCRYPTED_FILE_BYTES,
  ROLE_SLUGS,
  SHARE_PERMISSIONS,
  USER_STATUSES,
  VAULT_ITEM_TYPES,
} from './constants'

/** IDs are UUIDs (or seed slugs) — keep a permissive but bounded pattern. */
export const idSchema = z.string().regex(/^[A-Za-z0-9_-]{6,64}$/, 'Invalid identifier')
export const uuidSchema = z.string().uuid()

export const emailSchema = z
  .string()
  .trim()
  .min(3)
  .max(320)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email address')
  .transform((value) => value.toLowerCase())

/** base64 or base64url */
export const base64Schema = z
  .string()
  .min(1)
  .max(400_000)
  .regex(/^[A-Za-z0-9+/_-]+={0,2}$/, 'Expected base64 data')

export const ivSchema = z.string().min(8).max(64).regex(/^[A-Za-z0-9+/_-]+={0,2}$/, 'Expected base64 nonce')

export const cipherBlobSchema = z.object({
  ciphertext: base64Schema,
  iv: ivSchema,
})

export const wrappedKeySchema = cipherBlobSchema.extend({
  keyVersion: z.number().int().min(1).max(1000).default(1),
})

export const kdfSchema = z.object({
  algorithm: z.literal('PBKDF2-SHA256'),
  iterations: z.number().int().min(100_000).max(2_000_000),
  saltAuth: base64Schema,
  saltKek: base64Schema,
})

export const recoveryMaterialSchema = z.object({
  kdfSalt: base64Schema,
  kdfIterations: z.number().int().min(100_000).max(2_000_000),
  wrappedKey: wrappedKeySchema,
})

export const deviceSchema = z.object({
  name: z.string().trim().min(1).max(80).default('Unknown device'),
  platform: z.string().trim().min(1).max(80).default('unknown'),
  fingerprint: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/).optional(),
})

export const registerSchema = z.object({
  email: emailSchema,
  displayName: z.string().trim().min(1).max(80),
  /** PBKDF2(masterPassword, saltAuth) — the master password itself never leaves the browser. */
  authHash: z.string().min(40).max(200).regex(/^[A-Za-z0-9+/_-]+={0,2}$/),
  vault: kdfSchema.extend({ wrappedKey: wrappedKeySchema }),
  recovery: recoveryMaterialSchema.extend({
    /** SHA-256 of the recovery key, used only to verify possession. */
    verifier: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  turnstileToken: z.string().max(4096).optional(),
  device: deviceSchema.optional(),
})

export const preloginSchema = z.object({ email: emailSchema })

export const loginSchema = z.object({
  email: emailSchema,
  authHash: z.string().min(40).max(200).regex(/^[A-Za-z0-9+/_-]+={0,2}$/),
  turnstileToken: z.string().max(4096).optional(),
  device: deviceSchema.optional(),
})

export const recoverSchema = z.object({
  email: emailSchema,
  recoveryVerifier: z.string().regex(/^[a-f0-9]{64}$/),
  authHash: z.string().min(40).max(200).regex(/^[A-Za-z0-9+/_-]+={0,2}$/),
  vault: kdfSchema.extend({ wrappedKey: wrappedKeySchema }),
  recovery: recoveryMaterialSchema.extend({
    verifier: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  turnstileToken: z.string().max(4096).optional(),
})

export const changePasswordSchema = z.object({
  currentAuthHash: z.string().min(40).max(200),
  authHash: z.string().min(40).max(200),
  vault: kdfSchema.extend({ wrappedKey: wrappedKeySchema }),
  recovery: recoveryMaterialSchema.extend({
    verifier: z.string().regex(/^[a-f0-9]{64}$/),
  }),
})

export const updateProfileSchema = z
  .object({
    displayName: z.string().trim().min(1).max(80).optional(),
    email: emailSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'No changes supplied' })

export const settingsSchema = z.object({
  language: z.enum(['en', 'vi', 'zh']).default('en'),
  theme: z.literal('light').default('light'),
  sessionTimeoutMinutes: z.number().int().min(0).max(720).default(15),
  autoLockSeconds: z.number().int().min(30).max(3600).default(300),
  notificationsEnabled: z.boolean().default(true),
})

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.string().max(40).optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
  search: z.string().trim().max(200).optional(),
})

export const folderCreateSchema = z.object({
  parentId: idSchema.nullable().optional(),
  name: cipherBlobSchema,
  isStarred: z.boolean().optional(),
})

export const folderUpdateSchema = z
  .object({
    name: cipherBlobSchema.optional(),
    parentId: idSchema.nullable().optional(),
    isStarred: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'No changes supplied' })

export const fileInitSchema = z.object({
  folderId: idSchema.nullable().optional(),
  name: cipherBlobSchema,
  mimeType: z.string().trim().min(1).max(160).default('application/octet-stream'),
  sizeBytes: z.number().int().positive().max(MAX_ENCRYPTED_FILE_BYTES),
  originalSizeBytes: z.number().int().min(0).max(MAX_ENCRYPTED_FILE_BYTES),
  checksum: z.string().max(128).optional(),
})

export const fileUpdateSchema = z
  .object({
    name: cipherBlobSchema.optional(),
    folderId: idSchema.nullable().optional(),
    isStarred: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'No changes supplied' })

export const vaultItemCreateSchema = z.object({
  type: z.enum(VAULT_ITEM_TYPES),
  category: z.string().trim().min(1).max(40).default('general'),
  ciphertext: base64Schema,
  iv: ivSchema,
  keyVersion: z.number().int().min(1).max(1000).default(1),
})

export const vaultItemUpdateSchema = z
  .object({
    category: z.string().trim().min(1).max(40).optional(),
    ciphertext: base64Schema.optional(),
    iv: ivSchema.optional(),
    keyVersion: z.number().int().min(1).max(1000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'No changes supplied' })

export const shareCreateSchema = z.object({
  fileId: idSchema,
  permission: z.enum(SHARE_PERMISSIONS).default('view'),
  name: cipherBlobSchema,
  /** AES-GCM encrypted file key. Wrapped either by a password-derived key or by the random share key. */
  wrappedFileKey: cipherBlobSchema,
  kdf: z
    .object({
      salt: base64Schema,
      iterations: z.number().int().min(100_000).max(2_000_000),
    })
    .nullable()
    .optional(),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
  maxDownloads: z.number().int().min(1).max(10_000).nullable().optional(),
})

export const shareUpdateSchema = z
  .object({
    permission: z.enum(SHARE_PERMISSIONS).optional(),
    expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
    maxDownloads: z.number().int().min(1).max(10_000).nullable().optional(),
    revoked: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'No changes supplied' })

export const qrHistoryCreateSchema = z.object({
  kind: z.enum(['generated', 'scanned']),
  ciphertext: base64Schema,
  iv: ivSchema,
})

export const adminUserUpdateSchema = z
  .object({
    displayName: z.string().trim().min(1).max(80).optional(),
    role: z.enum(ROLE_SLUGS).optional(),
    status: z.enum(USER_STATUSES).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'No changes supplied' })

export const adminQuotaUpdateSchema = z
  .object({
    planSlug: z.string().trim().min(1).max(40).optional(),
    storageLimitBytes: z.number().int().min(0).max(10 ** 13).optional(),
  })
  .refine((value) => value.planSlug !== undefined || value.storageLimitBytes !== undefined, {
    message: 'No changes supplied',
  })

export const planUpsertSchema = z.object({
  slug: z.string().trim().min(2).max(40).regex(/^[a-z0-9_-]+$/),
  name: z.string().trim().min(1).max(60),
  storageLimitBytes: z.number().int().min(0).max(10 ** 13),
  maxFileSizeBytes: z.number().int().min(0).max(MAX_ENCRYPTED_FILE_BYTES),
  maxShares: z.number().int().min(0).max(100_000),
  priceCents: z.number().int().min(0).max(10 ** 9).default(0),
  currency: z.string().length(3).default('USD'),
  isActive: z.boolean().default(true),
})

export const systemSettingUpsertSchema = z.object({
  value: z.string().max(4000),
  description: z.string().max(400).nullable().optional(),
})

export const rolePermissionsSchema = z.object({
  permissions: z.array(z.string().trim().min(2).max(64)).max(200),
})

export const listQuerySchema = pageQuerySchema.extend({
  status: z.enum(USER_STATUSES).optional(),
  role: z.enum(ROLE_SLUGS).optional(),
  type: z.enum(VAULT_ITEM_TYPES).optional(),
  starred: z.coerce.boolean().optional(),
  folderId: idSchema.optional(),
  actor: z.string().max(80).optional(),
  action: z.string().max(80).optional(),
  from: z.string().max(40).optional(),
  to: z.string().max(40).optional(),
  userId: idSchema.optional(),
})

export const fileListQuerySchema = pageQuerySchema.extend({
  folderId: idSchema.optional(),
  starred: z.coerce.boolean().optional(),
  status: z.enum(FILE_STATUSES).optional(),
})

export type RegisterInput = z.infer<typeof registerSchema>
export type LoginInput = z.infer<typeof loginSchema>
export type RecoverInput = z.infer<typeof recoverSchema>
export type PageQuery = z.infer<typeof pageQuerySchema>
