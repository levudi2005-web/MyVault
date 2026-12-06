/**
 * Thin fetch wrapper around the MyVault HTTP API.
 *
 * The API answers every success either as `{ data }` (single resource) or
 * `{ items, meta }` (paginated collection) and every failure as
 * `{ error: { code, message, details? }, requestId }`.
 *
 * The bearer token is kept in `sessionStorage` so a page reload can re-attach
 * it, but the vault key itself never leaves memory — a reload leaves the
 * session locked until the master password is entered again.
 */
import { API_PREFIX } from '../../../shared/constants'
import type { ApiErrorBody, PageMeta } from '../../../shared/types'

const TOKEN_KEY = 'myvault:token'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: unknown

  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

let authToken: string | null = readStoredToken()
let unauthorizedHandler: (() => void) | null = null

function readStoredToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY)
  } catch {
    // Private browsing modes can block storage; the in-memory token still works.
    return null
  }
}

export function getAuthToken(): string | null {
  return authToken
}

export function setAuthToken(token: string | null) {
  authToken = token
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token)
    else sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // Ignore storage failures — the session simply will not survive a reload.
  }
}

/** Registers the callback used when the API rejects a stored token (401). */
export function onUnauthorized(handler: (() => void) | null) {
  unauthorizedHandler = handler
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
  headers?: Record<string, string>
}

async function send(path: string, options: RequestOptions = {}): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers }
  if (authToken) headers.Authorization = `Bearer ${authToken}`

  let body: BodyInit | undefined
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(options.body)
  }

  const response = await fetch(`${API_PREFIX}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body,
    signal: options.signal,
    credentials: 'omit',
    cache: 'no-store',
  })

  if (response.status === 401 && authToken) {
    setAuthToken(null)
    unauthorizedHandler?.()
  }
  return response
}

async function toApiError(response: Response): Promise<ApiError> {
  let code = `HTTP_${response.status}`
  let message = response.statusText || 'The request could not be completed'
  let details: unknown

  try {
    const payload = (await response.json()) as ApiErrorBody
    if (payload?.error) {
      code = payload.error.code
      message = payload.error.message
      details = payload.error.details
    }
  } catch {
    // Binary or empty error bodies fall back to the HTTP status text.
  }

  return new ApiError(message, response.status, code, details)
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await send(path, options)
  if (!response.ok) throw await toApiError(response)
  if (response.status === 204) return undefined as T

  const payload = (await response.json()) as { data: T }
  return payload.data
}

export async function apiList<T>(
  path: string,
  options: RequestOptions = {},
): Promise<{ items: T[]; meta: PageMeta }> {
  const response = await send(path, options)
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as { items: T[]; meta: PageMeta }
}

/** Uploads a raw ciphertext body to a `uploadUrl` returned by `/files/init`. */
export async function apiUpload(path: string, body: Blob): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/octet-stream' }
  if (authToken) headers.Authorization = `Bearer ${authToken}`

  const response = await fetch(`${API_PREFIX}${path}`, {
    method: 'PUT',
    headers,
    body,
    credentials: 'omit',
    cache: 'no-store',
  })
  if (!response.ok) throw await toApiError(response)
}

/** Fetches binary ciphertext (file contents) as an ArrayBuffer. */
export async function apiDownload(path: string): Promise<ArrayBuffer> {
  const response = await send(path, { headers: { Accept: 'application/octet-stream' } })
  if (!response.ok) throw await toApiError(response)
  return response.arrayBuffer()
}

/** Pages through a collection endpoint until every item has been collected. */
export async function apiCollect<T>(path: string, pageSize = 100): Promise<T[]> {
  const items: T[] = []
  let page = 1
  for (;;) {
    const separator = path.includes('?') ? '&' : '?'
    const result = await apiList<T>(`${path}${separator}page=${page}&pageSize=${pageSize}`)
    items.push(...result.items)
    if (page >= result.meta.totalPages || result.items.length === 0) break
    page += 1
  }
  return items
}
