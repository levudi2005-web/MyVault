/**
 * R2-compatible object store backed by the local filesystem.
 *
 * Replaces Cloudflare R2 for self-hosted deployments. Objects are written to
 * disk under a data directory; uploads stream straight to a temp file then
 * rename (atomic), so a 200 MiB ciphertext never sits in memory.
 *
 * Only the R2 surface the Worker uses is implemented: put / get / head / delete.
 */
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, join, normalize, sep } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { R2Bucket, R2ObjectBody, R2ObjectMeta } from '../worker/env'

export class FsR2 implements R2Bucket {
  constructor(private readonly root: string) {}

  /** Resolve an object key to a safe absolute path inside the bucket root. */
  private resolveKey(key: string): string {
    const cleaned = key.replace(/^\/+/, '')
    const resolved = normalize(join(this.root, cleaned))
    if (resolved !== this.root && !resolved.startsWith(this.root + sep)) {
      throw new Error(`Invalid object key: ${key}`)
    }
    return resolved
  }

  async put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream | string,
    options?: { httpMetadata?: { contentType?: string }; customMetadata?: Record<string, string> },
  ): Promise<unknown> {
    const target = this.resolveKey(key)
    await mkdir(dirname(target), { recursive: true })
    const tmp = `${target}.tmp-${process.pid}-${Date.now()}`

    if (typeof value === 'string') {
      await writeFile(tmp, Buffer.from(value, 'utf8'))
    } else if (value instanceof ArrayBuffer) {
      await writeFile(tmp, Buffer.from(value))
    } else if (ArrayBuffer.isView(value)) {
      await writeFile(tmp, Buffer.from(value.buffer, value.byteOffset, value.byteLength))
    } else {
      await pipeline(Readable.fromWeb(value as unknown as globalThis.ReadableStream), createWriteStream(tmp))
    }
    await rename(tmp, target)

    const size = (await stat(target)).size
    return { key, size, contentType: options?.httpMetadata?.contentType }
  }

  async get(key: string, options?: { range?: { offset: number; length?: number } }): Promise<R2ObjectBody | null> {
    const target = this.resolveKey(key)
    let fileSize: number
    try {
      fileSize = (await stat(target)).size
    } catch {
      return null
    }

    const offset = options?.range?.offset ?? 0
    const length = options?.range?.length !== undefined ? options.range.length : fileSize - offset
    const end = offset + length - 1
    const body = Readable.toWeb(
      createReadStream(target, { start: offset, end }),
    ) as unknown as ReadableStream

    return {
      body,
      size: length,
      text: async () => (await readFile(target)).toString('utf8'),
      arrayBuffer: async () => {
        const buffer = await readFile(target)
        return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer
      },
    }
  }

  async head(key: string): Promise<R2ObjectMeta | null> {
    try {
      const fileStat = await stat(this.resolveKey(key))
      return { size: fileStat.size }
    } catch {
      return null
    }
  }

  async delete(key: string | string[]): Promise<void> {
    for (const item of Array.isArray(key) ? key : [key]) {
      try {
        await unlink(this.resolveKey(item))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
  }
}
