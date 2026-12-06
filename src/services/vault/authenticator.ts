/** Authenticator entries are stored as `totp` vault items with an encrypted JSON payload. */
import type { VaultItemDto } from '../../../shared/types'
import { apiList, apiRequest } from './api'
import { computeTotp, decryptString, encryptString } from './crypto'
import { getVaultKey } from './session'
import type { AuthenticatorEntry } from './types'

const ITEM_TYPE = 'totp'
const PAGE_SIZE = 100

interface TotpPayload {
  service: string
  account: string
  secret: string
}

const formatCode = (code: string) => (code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code)

export interface OtpAuthDetails {
  service: string
  account: string
  secret: string
}

/**
 * Parses the `otpauth://totp/...` URI encoded in a service's enrolment QR code.
 *
 * Only the standard 6-digit / 30-second profile is accepted because the vault
 * stores nothing else; anything else would show codes the service rejects.
 */
export function parseOtpAuthUri(value: string): OtpAuthDetails | null {
  const input = value.trim()
  if (!/^otpauth:\/\//i.test(input)) return null

  let url: URL
  try {
    url = new URL(input)
  } catch {
    return null
  }
  if (url.host.toLowerCase() !== 'totp') return null
  if (url.searchParams.get('digits') && url.searchParams.get('digits') !== '6') return null
  if (url.searchParams.get('period') && url.searchParams.get('period') !== '30') return null

  const secret = (url.searchParams.get('secret') ?? '').replace(/[\s-]/g, '').toUpperCase()
  if (!/^[A-Z2-7]+=*$/.test(secret)) return null

  const label = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
  const colon = label.indexOf(':')
  const labelIssuer = colon >= 0 ? label.slice(0, colon) : ''
  const labelAccount = (colon >= 0 ? label.slice(colon + 1) : label).trim()
  const issuer = (url.searchParams.get('issuer') ?? labelIssuer).trim()

  return {
    service: issuer || labelAccount || 'Authenticator',
    account: labelAccount,
    secret,
  }
}

async function collectItems(): Promise<VaultItemDto[]> {
  const items: VaultItemDto[] = []
  let page = 1
  for (;;) {
    const result = await apiList<VaultItemDto>(
      `/vault/items?type=${ITEM_TYPE}&page=${page}&pageSize=${PAGE_SIZE}`,
    )
    items.push(...result.items)
    if (page >= result.meta.totalPages || result.items.length === 0) break
    page += 1
  }
  return items
}

async function toEntry(key: CryptoKey, item: VaultItemDto): Promise<AuthenticatorEntry> {
  try {
    const payload = JSON.parse(
      await decryptString(key, { ciphertext: item.ciphertext, iv: item.iv }),
    ) as TotpPayload
    return {
      id: item.id,
      service: payload.service || 'Unnamed service',
      account: payload.account,
      secret: payload.secret,
      code: formatCode(await computeTotp(payload.secret)),
    }
  } catch {
    return { id: item.id, service: 'Unreadable entry', account: '', secret: '', code: '------' }
  }
}

export async function listAuthenticatorEntries(): Promise<AuthenticatorEntry[]> {
  const key = await getVaultKey()
  const items = await collectItems()
  return Promise.all(items.map((item) => toEntry(key, item)))
}

/** Recomputes the 6-digit codes for the current 30-second window. */
export async function refreshAuthenticatorCodes(entries: AuthenticatorEntry[]): Promise<AuthenticatorEntry[]> {
  return Promise.all(
    entries.map(async (entry) => {
      if (!entry.secret) return entry
      try {
        return { ...entry, code: formatCode(await computeTotp(entry.secret)) }
      } catch {
        return { ...entry, code: '------' }
      }
    }),
  )
}

export async function addAuthenticatorEntry(
  service: string,
  account: string,
  secret: string,
): Promise<AuthenticatorEntry[]> {
  const key = await getVaultKey()
  // The dialog accepts either a raw base32 secret or the full otpauth:// URI.
  const parsed = parseOtpAuthUri(secret)
  const normalisedSecret = (parsed?.secret ?? secret.replace(/[\s-]+/g, '')).toUpperCase()
  // Throws before touching the network when the secret is not valid base32.
  await computeTotp(normalisedSecret)

  const payload: TotpPayload = {
    service: service.trim() || parsed?.service || 'Authenticator',
    account: account.trim() || parsed?.account || '',
    secret: normalisedSecret,
  }
  const blob = await encryptString(key, JSON.stringify(payload))
  await apiRequest<VaultItemDto>('/vault/items', {
    method: 'POST',
    body: { type: ITEM_TYPE, category: 'authenticator', ciphertext: blob.ciphertext, iv: blob.iv },
  })
  return listAuthenticatorEntries()
}

export async function removeAuthenticatorEntry(id: string): Promise<AuthenticatorEntry[]> {
  await apiRequest<{ deleted: boolean }>(`/vault/items/${id}`, { method: 'DELETE' })
  return listAuthenticatorEntries()
}
