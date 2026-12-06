/**
 * Client-side zero-knowledge crypto for MyVault.
 *
 * Everything here runs in the browser. The Worker only ever sees opaque
 * base64 ciphertext, wrapped keys and the PBKDF2-derived `authHash` — never the
 * master password, the vault key or any plaintext file bytes.
 */
import { KDF_DEFAULTS } from '../../../shared/constants'
import type { CipherBlob, VaultMaterial, WrappedKey } from '../../../shared/types'

type Bytes = Uint8Array<ArrayBuffer>

/** WebCrypto needs an `ArrayBuffer`-backed view; copy only in the rare shared-buffer case. */
const asBuffer = (bytes: Uint8Array): BufferSource =>
  bytes.buffer instanceof ArrayBuffer ? (bytes as unknown as BufferSource) : new Uint8Array(bytes)

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export const CONTENT_OVERHEAD = 28 // 12-byte IV + 16-byte GCM tag
export const SHARE_KEY_BYTES = 32

/* -------------------------------------------------------------------------- */
/* Encoding helpers                                                           */
/* -------------------------------------------------------------------------- */

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

export function base64ToBytes(value: string): Bytes {
  const normalised = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(normalised)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function randomBytes(length: number): Bytes {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return bytes
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', asBuffer(bytes))
  return bytesToHex(new Uint8Array(digest))
}

/* -------------------------------------------------------------------------- */
/* Password-based key derivation                                             */
/* -------------------------------------------------------------------------- */

async function pbkdf2Bits(password: string, saltB64: string, iterations: number): Promise<ArrayBuffer> {
  const baseKey = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  return crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: base64ToBytes(saltB64), iterations, hash: 'SHA-256' },
    baseKey,
    256,
  )
}

async function importAes(raw: BufferSource): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

export function generateKdfSalts(): { saltAuth: string; saltKek: string } {
  return {
    saltAuth: bytesToBase64(randomBytes(KDF_DEFAULTS.saltBytes)),
    saltKek: bytesToBase64(randomBytes(KDF_DEFAULTS.saltBytes)),
  }
}

export interface DerivedCredentials {
  /** PBKDF2(masterPassword, saltAuth) as hex — what the server stores (hashed again with Argon2id). */
  authHash: string
  /** AES-GCM key used to wrap/unwrap the vault key: PBKDF2(masterPassword, saltKek). */
  kek: CryptoKey
}

export async function deriveCredentials(
  password: string,
  kdf: Pick<VaultMaterial, 'saltAuth' | 'saltKek' | 'iterations'>,
): Promise<DerivedCredentials> {
  const [authBits, kekBits] = await Promise.all([
    pbkdf2Bits(password, kdf.saltAuth, kdf.iterations),
    pbkdf2Bits(password, kdf.saltKek, kdf.iterations),
  ])
  return { authHash: bytesToHex(new Uint8Array(authBits)), kek: await importAes(kekBits) }
}

/* -------------------------------------------------------------------------- */
/* AES-GCM primitives                                                          */
/* -------------------------------------------------------------------------- */

export async function encryptBytes(key: CryptoKey, data: BufferSource): Promise<CipherBlob> {
  const iv = randomBytes(12)
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data)
  return { ciphertext: bytesToBase64(new Uint8Array(ciphertext)), iv: bytesToBase64(iv) }
}

export async function decryptBytes(key: CryptoKey, blob: CipherBlob): Promise<Bytes> {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(blob.iv) },
    key,
    base64ToBytes(blob.ciphertext),
  )
  return new Uint8Array(plaintext)
}

export async function encryptString(key: CryptoKey, value: string): Promise<CipherBlob> {
  return encryptBytes(key, encoder.encode(value))
}

export async function decryptString(key: CryptoKey, blob: CipherBlob): Promise<string> {
  return decoder.decode(await decryptBytes(key, blob))
}

/* -------------------------------------------------------------------------- */
/* Vault key handling                                                          */
/* -------------------------------------------------------------------------- */

export async function generateVaultKey(): Promise<Bytes> {
  return randomBytes(32)
}

export async function importVaultKey(bytes: Uint8Array): Promise<CryptoKey> {
  return importAes(asBuffer(bytes))
}

export async function wrapVaultKey(kek: CryptoKey, vaultKey: Uint8Array): Promise<WrappedKey> {
  return { ...(await encryptBytes(kek, asBuffer(vaultKey))), keyVersion: 1 }
}

export async function unwrapVaultKey(kek: CryptoKey, wrapped: WrappedKey): Promise<Bytes> {
  return decryptBytes(kek, wrapped)
}

/* -------------------------------------------------------------------------- */
/* Per-file key derivation (HKDF from the vault key + file id)                 */
/* -------------------------------------------------------------------------- */

export async function deriveFileKeyBytes(vaultKey: Uint8Array, fileId: string): Promise<Bytes> {
  const hkdfKey = await crypto.subtle.importKey('raw', asBuffer(vaultKey), 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: encoder.encode(fileId), info: encoder.encode('myvault:file:v1') },
    hkdfKey,
    256,
  )
  return new Uint8Array(bits)
}

export async function deriveFileKey(vaultKey: Uint8Array, fileId: string): Promise<CryptoKey> {
  return importVaultKey(await deriveFileKeyBytes(vaultKey, fileId))
}

/* -------------------------------------------------------------------------- */
/* File content encryption (IV prefixed to the ciphertext)                     */
/* -------------------------------------------------------------------------- */

export async function encryptContent(key: CryptoKey, data: ArrayBuffer): Promise<Bytes> {
  const iv = randomBytes(12)
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data))
  const output = new Uint8Array(iv.length + ciphertext.length)
  output.set(iv, 0)
  output.set(ciphertext, iv.length)
  return output
}

export async function decryptContent(key: CryptoKey, data: ArrayBuffer): Promise<Bytes> {
  const all = new Uint8Array(data)
  const iv = all.subarray(0, 12)
  const ciphertext = all.subarray(12)
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext)
  return new Uint8Array(plaintext)
}

/* -------------------------------------------------------------------------- */
/* Recovery code (encodes the vault key directly so recovery can restore it)   */
/* -------------------------------------------------------------------------- */

export function encodeRecoveryCode(vaultKey: Uint8Array): string {
  const hex = bytesToHex(vaultKey)
  return hex.match(/.{1,4}/g)?.join('-') ?? hex
}

export function decodeRecoveryCode(code: string): Bytes {
  const hex = code.replace(/[^0-9a-fA-F]/g, '').toLowerCase()
  if (hex.length !== 64) throw new Error('Recovery code must contain 64 hexadecimal characters')
  const bytes = new Uint8Array(32)
  for (let index = 0; index < 32; index += 1) bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16)
  return bytes
}

/* -------------------------------------------------------------------------- */
/* Share encryption (public links)                                            */
/* -------------------------------------------------------------------------- */

export function generateShareSalt(): string {
  return bytesToBase64(randomBytes(16))
}

export async function deriveShareKey(password: string, saltB64: string, iterations: number): Promise<CryptoKey> {
  return importAes(await pbkdf2Bits(password, saltB64, iterations))
}

export async function generateShareKey(): Promise<{ key: CryptoKey; fragment: string }> {
  const bytes = randomBytes(SHARE_KEY_BYTES)
  return { key: await importVaultKey(bytes), fragment: bytesToBase64Url(bytes) }
}

export async function importShareKeyFromFragment(fragment: string): Promise<CryptoKey> {
  return importVaultKey(base64ToBytes(fragment))
}

/* -------------------------------------------------------------------------- */
/* Base32 + TOTP (RFC 6238) for the authenticator feature                      */
/* -------------------------------------------------------------------------- */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32Decode(input: string): Bytes {
  const clean = input.replace(/=+$/g, '').replace(/\s+/g, '').toUpperCase()
  let bits = 0
  let value = 0
  const output: number[] = []
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char)
    if (index === -1) throw new Error('Invalid base32 secret')
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return new Uint8Array(output)
}

export async function computeTotp(secret: string, periodSeconds = 30, digits = 6): Promise<string> {
  const key = await crypto.subtle.importKey('raw', base32Decode(secret), { name: 'HMAC', hash: 'SHA-1' }, false, [
    'sign',
  ])
  const counter = Math.floor(Date.now() / 1000 / periodSeconds)
  const buffer = new ArrayBuffer(8)
  const view = new DataView(buffer)
  view.setUint32(0, Math.floor(counter / 2 ** 32))
  view.setUint32(4, counter >>> 0)
  const hmac = new Uint8Array(await crypto.subtle.sign('HMAC', key, buffer))
  const offset = hmac[hmac.length - 1] & 0x0f
  const binary =
    ((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3]
  return String(binary % 10 ** digits).padStart(digits, '0')
}
