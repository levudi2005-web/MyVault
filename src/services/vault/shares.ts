/**
 * Public share links (`/shares` + `/s/:token`).
 *
 * The link fragment carries a random share key. It is stored in `localStorage`
 * per share id so the owner can re-copy a working link, but the server never
 * receives it — only the share-key-wrapped file key does.
 */
import type { SharePermission } from '../../../shared/constants'
import type { PublicShareDto, ShareDto } from '../../../shared/types'
import { apiCollect, apiDownload, apiRequest } from './api'
import {
  decryptBytes,
  decryptContent,
  decryptString,
  deriveFileKeyBytes,
  encryptBytes,
  encryptString,
  generateShareKey,
  importShareKeyFromFragment,
  importVaultKey,
} from './crypto'
import { listFiles } from './files'
import { getVaultKeyBytes } from './session'
import type { PublicShareView, ShareEntry } from './types'

const LINKS_KEY = 'myvault:share-links'

interface StoredLink {
  token: string
  fragment: string
}

type LinkMap = Record<string, StoredLink>

function readLinks(): LinkMap {
  try {
    const raw = localStorage.getItem(LINKS_KEY)
    return raw ? (JSON.parse(raw) as LinkMap) : {}
  } catch {
    return {}
  }
}

function writeLinks(links: LinkMap) {
  try {
    localStorage.setItem(LINKS_KEY, JSON.stringify(links))
  } catch {
    // Storage can be unavailable (private mode); the share still works server-side.
  }
}

export function buildShareLink(token: string, fragment: string): string {
  return `${window.location.origin}/s/${token}#${fragment}`
}

export async function listShares(): Promise<ShareEntry[]> {
  const [shares, files] = await Promise.all([apiCollect<ShareDto>('/shares?state=all'), listFiles()])
  const names = new Map(files.map((file) => [file.id, file.name]))
  const links = readLinks()

  return shares.map((share) => {
    const stored = links[share.id]
    return {
      id: share.id,
      fileId: share.fileId,
      fileName: names.get(share.fileId) ?? 'Shared file',
      link: stored ? buildShareLink(stored.token, stored.fragment) : '',
      permission: share.permission,
      expiresAt: share.expiresAt,
      revoked: share.revokedAt !== null,
      downloadCount: share.downloadCount,
    }
  })
}

export async function createShare(
  fileId: string,
  fileName: string,
  permission: SharePermission,
  expiresAt: string | null,
): Promise<ShareEntry[]> {
  const { key: shareKey, fragment } = await generateShareKey()
  const fileKeyBytes = await deriveFileKeyBytes(getVaultKeyBytes(), fileId)
  const wrappedFileKey = await encryptBytes(shareKey, fileKeyBytes)
  const name = await encryptString(shareKey, fileName)

  const share = await apiRequest<ShareDto>('/shares', {
    method: 'POST',
    body: {
      fileId,
      permission,
      name,
      wrappedFileKey: { ciphertext: wrappedFileKey.ciphertext, iv: wrappedFileKey.iv },
      kdf: null,
      expiresAt,
    },
  })

  const links = readLinks()
  links[share.id] = { token: share.token, fragment }
  writeLinks(links)
  return listShares()
}

export async function updateShare(
  id: string,
  permission: SharePermission,
  expiresAt: string | null,
): Promise<ShareEntry[]> {
  await apiRequest<ShareDto>(`/shares/${id}`, { method: 'PATCH', body: { permission, expiresAt } })
  return listShares()
}

export async function revokeShare(id: string): Promise<ShareEntry[]> {
  await apiRequest<ShareDto>(`/shares/${id}`, { method: 'PATCH', body: { revoked: true } })
  return listShares()
}

/** Reads public share metadata and decrypts the file name with the link fragment. */
export async function inspectPublicShare(token: string, fragment: string): Promise<PublicShareView> {
  const share = await apiRequest<PublicShareDto>(`/s/${token}`)
  let fileName = 'Encrypted file'
  if (fragment) {
    try {
      fileName = await decryptString(await importShareKeyFromFragment(fragment), share.name)
    } catch {
      fileName = 'Encrypted file'
    }
  }
  return {
    token: share.token,
    fileName,
    permission: share.permission,
    sizeBytes: share.sizeBytes,
    mimeType: share.mimeType,
    expiresAt: share.expiresAt,
    remainingDownloads: share.remainingDownloads,
  }
}

/** Downloads and decrypts a shared file. Requires the `download` permission. */
export async function downloadPublicShare(
  token: string,
  fragment: string,
): Promise<{ blob: Blob; name: string }> {
  if (!fragment) throw new Error('This link is missing its decryption key.')

  const share = await apiRequest<PublicShareDto>(`/s/${token}`)
  const shareKey = await importShareKeyFromFragment(fragment)
  const fileKey = await importVaultKey(await decryptBytes(shareKey, share.wrappedFileKey))
  const name = await decryptString(shareKey, share.name)
  const ciphertext = await apiDownload(`/s/${token}/download`)
  const plaintext = await decryptContent(fileKey, ciphertext)
  const body = plaintext.buffer.slice(
    plaintext.byteOffset,
    plaintext.byteOffset + plaintext.byteLength,
  ) as ArrayBuffer

  return { blob: new Blob([body], { type: share.mimeType || 'application/octet-stream' }), name }
}
