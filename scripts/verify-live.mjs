#!/usr/bin/env node
/**
 * End-to-end smoke test against a running MyVault deployment.
 *
 * Usage: node scripts/verify-live.mjs [base-url]
 *   defaults to https://usad.duckdns.org
 *
 * The script re-implements the browser crypto (PBKDF2, AES-GCM, HKDF) with the
 * WebCrypto API available in Node, then walks the whole product flow against the
 * real API: register → folders → encrypted upload/download → passwords → TOTP →
 * QR history → public share → quota → password rotation → recovery → revoke.
 *
 * Every step prints PASS/FAIL and the script exits non-zero on a failure.
 * It creates a throw-away account per run; nothing else in the database is touched.
 */
const BASE = (process.argv[2] ?? 'https://usad.duckdns.org').replace(/\/+$/, '')
const API = `${BASE}/api/v1`
const ITERATIONS = 310_000

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const toB64 = (bytes) => Buffer.from(bytes).toString('base64')
const fromB64 = (value) => new Uint8Array(Buffer.from(value, 'base64'))
const toHex = (bytes) => Buffer.from(bytes).toString('hex')
const random = (length) => crypto.getRandomValues(new Uint8Array(length))
const randomId = () => crypto.randomUUID()

async function pbkdf2(password, saltB64) {
  const baseKey = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromB64(saltB64), iterations: ITERATIONS, hash: 'SHA-256' },
    baseKey,
    256,
  )
  return new Uint8Array(bits)
}

async function importAes(raw) {
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

async function encryptBytes(key, data) {
  const iv = random(12)
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data))
  return { ciphertext: toB64(ciphertext), iv: toB64(iv) }
}

async function decryptBytes(key, blob) {
  return new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(blob.iv) }, key, fromB64(blob.ciphertext)),
  )
}

const encryptText = (key, text) => encryptBytes(key, encoder.encode(text))
const decryptText = async (key, blob) => decoder.decode(await decryptBytes(key, blob))

async function sha256Hex(bytes) {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
}

async function fileKeyBytes(vaultKeyBytes, fileId) {
  const hkdfKey = await crypto.subtle.importKey('raw', vaultKeyBytes, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: encoder.encode(fileId), info: encoder.encode('myvault:file:v1') },
    hkdfKey,
    256,
  )
  return new Uint8Array(bits)
}

/** IV is prefixed to the ciphertext for file payloads. */
async function encryptContent(key, data) {
  const iv = random(12)
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data))
  const output = new Uint8Array(iv.length + ciphertext.length)
  output.set(iv, 0)
  output.set(ciphertext, iv.length)
  return output
}

async function decryptContent(key, data) {
  const all = new Uint8Array(data)
  return new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, key, all.subarray(12)),
  )
}

let token = null

async function api(path, { method = 'GET', body, raw = false } = {}) {
  const headers = { Accept: 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`

  let payload
  if (body instanceof Uint8Array) {
    headers['Content-Type'] = 'application/octet-stream'
    payload = body
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }

  const response = await fetch(`${BASE}${path}`, { method, headers, body: payload })
  if (!response.ok) {
    const text = await response.text()
    throw new Error(`${method} ${path} -> ${response.status} ${text.slice(0, 200)}`)
  }
  if (raw) return new Uint8Array(await response.arrayBuffer())
  if (response.status === 204) return null
  return response.json()
}

async function apiData(path, options) {
  const result = await api(path, options)
  return result && typeof result === 'object' && 'data' in result ? result.data : result
}

const steps = []
async function step(name, run) {
  process.stdout.write(`• ${name} ... `)
  const started = Date.now()
  await run()
  steps.push(name)
  console.log(`PASS (${Date.now() - started} ms)`)
}

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

async function main() {
  console.log(`MyVault live verification against ${BASE}\n`)

  const email = `verify-${randomId().slice(0, 8)}@example.com`
  const password = 'verify-master-password-1'
  const salts = { saltAuth: toB64(random(16)), saltKek: toB64(random(16)) }
  const vaultKeyBytes = random(32)
  const vaultKey = await importAes(vaultKeyBytes)
  // The recovery code is the vault key in hex (dashes are part of the PBKDF2 input).
  const recoveryCode = toHex(vaultKeyBytes).replace(/(.{4})(?!$)/g, '$1-')

  async function buildMaterial(masterPassword, kdfSalts = { saltAuth: toB64(random(16)), saltKek: toB64(random(16)) }) {
    const authHash = toHex(await pbkdf2(masterPassword, kdfSalts.saltAuth))
    const kek = await importAes(await pbkdf2(masterPassword, kdfSalts.saltKek))
    const wrappedKey = { ...(await encryptBytes(kek, vaultKeyBytes)), keyVersion: 1 }
    return {
      authHash,
      vault: { algorithm: 'PBKDF2-SHA256', iterations: ITERATIONS, ...kdfSalts, wrappedKey },
    }
  }

  async function buildRecovery() {
    const kdfSalt = toB64(random(16))
    const recoveryKey = await importAes(await pbkdf2(recoveryCode, kdfSalt))
    return {
      kdfSalt,
      kdfIterations: ITERATIONS,
      wrappedKey: { ...(await encryptBytes(recoveryKey, vaultKeyBytes)), keyVersion: 1 },
      verifier: await sha256Hex(vaultKeyBytes),
    }
  }

  const device = { name: 'Node verifier', platform: 'node' }

  await step('register a throw-away account with a wrapped vault key', async () => {
    const initial = await buildMaterial(password, salts)
    const result = await apiData('/api/v1/auth/register', {
      method: 'POST',
      body: {
        email,
        displayName: 'Live Verifier',
        authHash: initial.authHash,
        vault: initial.vault,
        recovery: await buildRecovery(),
        device,
      },
    })
    token = result.session.token
    assert(result.user.email === email, 'registration returned a different account')
  })

  await step('read the authenticated profile and quota', async () => {
    const me = await apiData('/api/v1/auth/me')
    assert(me.user.email === email, 'profile email mismatch')
    assert(me.quota.storageLimitBytes > 0, 'missing plan quota')
  })

  let folderId = null
  await step('create an encrypted folder', async () => {
    const folder = await apiData('/api/v1/folders', {
      method: 'POST',
      body: { parentId: null, name: await encryptText(vaultKey, 'Verifier folder') },
    })
    folderId = folder.id
    const listed = await apiData('/api/v1/folders')
    const stored = listed.find((row) => row.id === folderId)
    assert(stored, 'folder missing from the list')
    assert((await decryptText(vaultKey, stored.name)) === 'Verifier folder', 'folder name did not decrypt')
  })

  const plaintext = encoder.encode(`verifier payload ${randomId()}`)
  let fileId = null
  await step('upload an end-to-end encrypted file', async () => {
    const init = await apiData('/api/v1/files/init', {
      method: 'POST',
      body: {
        folderId,
        name: await encryptText(vaultKey, 'verifier.txt'),
        mimeType: 'text/plain',
        sizeBytes: plaintext.byteLength + 28,
        originalSizeBytes: plaintext.byteLength,
      },
    })
    fileId = init.file.id
    const key = await importAes(await fileKeyBytes(vaultKeyBytes, fileId))
    await apiData(init.uploadUrl, { method: 'PUT', body: await encryptContent(key, plaintext) })
  })

  await step('download and decrypt the uploaded file', async () => {
    const listed = await apiData('/api/v1/files?status=active&page=1&pageSize=100')
    const row = listed.items.find((item) => item.id === fileId)
    assert(row, 'uploaded file missing from the list')
    assert(row.status === 'active', 'file is still pending')

    const ciphertext = await api(`/api/v1/files/${fileId}/download`, { raw: true })
    const key = await importAes(await fileKeyBytes(vaultKeyBytes, fileId))
    const decrypted = await decryptContent(key, ciphertext)
    assert(decoder.decode(decrypted) === decoder.decode(plaintext), 'file content did not round-trip')
  })

  await step('store, list and decrypt a password entry', async () => {
    const payload = { website: 'example.com', username: 'alice', password: 's3cret-value', category: 'Personal' }
    const blob = await encryptText(vaultKey, JSON.stringify(payload))
    await apiData('/api/v1/vault/items', {
      method: 'POST',
      body: { type: 'password', category: 'Personal', ciphertext: blob.ciphertext, iv: blob.iv },
    })
    const items = await apiData('/api/v1/vault/items?type=password&page=1&pageSize=100')
    const stored = JSON.parse(await decryptText(vaultKey, items.items[0]))
    assert(stored.password === payload.password, 'password entry did not decrypt')
  })

  await step('store and read an authenticator secret', async () => {
    const payload = { service: 'GitHub', account: 'alice', secret: 'JBSWY3DPEHPK3PXP' }
    const blob = await encryptText(vaultKey, JSON.stringify(payload))
    await apiData('/api/v1/vault/items', {
      method: 'POST',
      body: { type: 'totp', category: 'authenticator', ciphertext: blob.ciphertext, iv: blob.iv },
    })
    const items = await apiData('/api/v1/vault/items?type=totp&page=1&pageSize=100')
    const stored = JSON.parse(await decryptText(vaultKey, items.items[0]))
    assert(stored.secret === payload.secret, 'TOTP secret did not decrypt')
  })

  await step('keep an encrypted QR history entry', async () => {
    const blob = await encryptText(vaultKey, 'https://example.com/qr')
    await apiData('/api/v1/vault/qr-history', {
      method: 'POST',
      body: { kind: 'generated', ciphertext: blob.ciphertext, iv: blob.iv },
    })
    const rows = await apiData('/api/v1/vault/qr-history')
    assert((await decryptText(vaultKey, rows[0])) === 'https://example.com/qr', 'QR history did not decrypt')
  })

  let shareId = null
  let shareToken = null
  const shareKeyBytes = random(32)
  const shareKey = await importAes(shareKeyBytes)
  await step('publish a share link and read it back anonymously', async () => {
    const keyBytes = await fileKeyBytes(vaultKeyBytes, fileId)
    const share = await apiData('/api/v1/shares', {
      method: 'POST',
      body: {
        fileId,
        permission: 'download',
        name: await encryptText(shareKey, 'verifier.txt'),
        wrappedFileKey: await encryptBytes(shareKey, keyBytes),
        kdf: null,
        expiresAt: null,
      },
    })
    shareId = share.id
    shareToken = share.token

    const publicView = await apiData(`/api/v1/s/${shareToken}`)
    assert(publicView.permission === 'download', 'share permission mismatch')
    assert((await decryptText(shareKey, publicView.name)) === 'verifier.txt', 'shared name did not decrypt')

    const ciphertext = await api(`/api/v1/s/${shareToken}/download`, { raw: true })
    const sharedFileKey = await importAes(await decryptBytes(shareKey, publicView.wrappedFileKey))
    const decrypted = await decryptContent(sharedFileKey, ciphertext)
    assert(decoder.decode(decrypted) === decoder.decode(plaintext), 'shared download did not round-trip')
  })

  await step('report storage usage after the upload', async () => {
    const quota = await apiData('/api/v1/users/me/quota')
    assert(quota.storageUsedBytes >= plaintext.byteLength, 'quota did not account for the upload')
    assert(quota.fileCount >= 1, 'file count did not increase')
  })

  const newPassword = 'verify-rotated-password-2'
  await step('rotate the master password and keep the data readable', async () => {
    const rotated = await buildMaterial(newPassword)
    const currentAuthHash = toHex(await pbkdf2(password, salts.saltAuth))
    await apiData('/api/v1/auth/change-password', {
      method: 'POST',
      body: {
        currentAuthHash,
        authHash: rotated.authHash,
        vault: rotated.vault,
        recovery: await buildRecovery(),
      },
    })

    const preloginOld = await apiData('/api/v1/auth/prelogin', { method: 'POST', body: { email } })
    const oldHash = toHex(await pbkdf2(password, preloginOld.vault.saltAuth))
    const rejected = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, authHash: oldHash, device }),
    })
    assert(rejected.status === 401, 'the old password still signs in')

    const preloginNew = await apiData('/api/v1/auth/prelogin', { method: 'POST', body: { email } })
    const newHash = toHex(await pbkdf2(newPassword, preloginNew.vault.saltAuth))
    const newKek = await importAes(await pbkdf2(newPassword, preloginNew.vault.saltKek))
    const unwrapped = await decryptBytes(newKek, preloginNew.vault.wrappedKey)
    assert(toHex(unwrapped) === toHex(vaultKeyBytes), 'the rotated vault key does not match')

    const login = await apiData('/api/v1/auth/login', {
      method: 'POST',
      body: { email, authHash: newHash, device },
    })
    token = login.session.token
    const items = await apiData('/api/v1/vault/items?type=password&page=1&pageSize=100')
    assert(items.items.length === 1, 'data disappeared after the password rotation')
  })

  await step('recover the vault with the recovery code', async () => {
    const recovered = await buildMaterial('verify-recovered-password-3')
    const recoveredResult = await apiData('/api/v1/auth/recover', {
      method: 'POST',
      body: {
        email,
        recoveryVerifier: await sha256Hex(vaultKeyBytes),
        authHash: recovered.authHash,
        vault: recovered.vault,
        recovery: await buildRecovery(),
      },
    })
    token = recoveredResult.session.token
    const listed = await apiData('/api/v1/files?status=active&page=1&pageSize=100')
    assert(listed.items.length === 1, 'files are missing after recovery')
  })

  await step('revoke the share link and confirm public access stops', async () => {
    await apiData(`/api/v1/shares/${shareId}`, { method: 'PATCH', body: { revoked: true } })
    const response = await fetch(`${API}/s/${shareToken}`)
    assert(response.status === 410, `revoked link still answers ${response.status}`)
  })

  await step('delete the file and release the quota', async () => {
    await apiData(`/api/v1/files/${fileId}`, { method: 'DELETE' })
    const quota = await apiData('/api/v1/users/me/quota')
    assert(quota.fileCount === 0, 'file count did not drop after delete')
  })

  console.log(`\nAll ${steps.length} steps passed for ${email}`)
}

main().catch((error) => {
  console.error(`\nFAIL: ${error.message}`)
  process.exit(1)
})

