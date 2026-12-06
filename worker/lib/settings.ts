import type { D1Database } from '../env'
import { all, first } from './db'
import { nowIso } from './ids'

export const SETTING_KEYS = {
  allowRegistration: 'allow_registration',
  turnstileRequired: 'turnstile_required',
  shareLinkBase: 'share_link_base',
  maxLoginAttempts: 'max_login_attempts',
  lockoutMinutes: 'lockout_minutes',
  maintenanceMode: 'maintenance_mode',
} as const

export interface SystemSettings {
  allowRegistration: boolean
  turnstileRequired: boolean
  shareLinkBase: string | null
  maxLoginAttempts: number
  lockoutMinutes: number
  maintenanceMode: boolean
}

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  allowRegistration: true,
  turnstileRequired: false,
  shareLinkBase: null,
  maxLoginAttempts: 5,
  lockoutMinutes: 15,
  maintenanceMode: false,
}

interface CacheEntry {
  expiresAt: number
  value: SystemSettings
}

/** 15s per-isolate cache: settings change rarely but are needed on most auth requests. */
const cache = new WeakMap<D1Database, CacheEntry>()
const CACHE_TTL_MS = 15_000

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback
  return value === 'true' || value === '1'
}

function parseInteger(value: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(value ?? '', 10)
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback
  return parsed
}

export function invalidateSystemSettings(db: D1Database): void {
  cache.delete(db)
}

export async function loadSystemSettings(db: D1Database): Promise<SystemSettings> {
  const cached = cache.get(db)
  if (cached && cached.expiresAt > Date.now()) return cached.value

  const rows = await all<{ key: string; value: string }>(db.prepare('SELECT key, value FROM system_settings'))
  const map = new Map(rows.map((row) => [row.key, row.value]))
  const value: SystemSettings = {
    allowRegistration: parseBoolean(map.get(SETTING_KEYS.allowRegistration), DEFAULT_SYSTEM_SETTINGS.allowRegistration),
    turnstileRequired: parseBoolean(map.get(SETTING_KEYS.turnstileRequired), DEFAULT_SYSTEM_SETTINGS.turnstileRequired),
    shareLinkBase: map.get(SETTING_KEYS.shareLinkBase) ?? null,
    maxLoginAttempts: parseInteger(map.get(SETTING_KEYS.maxLoginAttempts), DEFAULT_SYSTEM_SETTINGS.maxLoginAttempts, 3, 50),
    lockoutMinutes: parseInteger(map.get(SETTING_KEYS.lockoutMinutes), DEFAULT_SYSTEM_SETTINGS.lockoutMinutes, 1, 1440),
    maintenanceMode: parseBoolean(map.get(SETTING_KEYS.maintenanceMode), DEFAULT_SYSTEM_SETTINGS.maintenanceMode),
  }
  cache.set(db, { expiresAt: Date.now() + CACHE_TTL_MS, value })
  return value
}

export async function upsertSystemSetting(
  db: D1Database,
  key: string,
  value: string,
  description: string | null,
  updatedBy: string | null,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO system_settings (key, value, description, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value,
         description = COALESCE(excluded.description, system_settings.description),
         updated_at = excluded.updated_at,
         updated_by = excluded.updated_by`,
    )
    .bind(key, value, description, nowIso(), updatedBy)
    .run()
  invalidateSystemSettings(db)
}

export async function findSystemSetting(db: D1Database, key: string) {
  return first<{ key: string; value: string; description: string | null; updated_at: string }>(
    db.prepare('SELECT key, value, description, updated_at FROM system_settings WHERE key = ?').bind(key),
  )
}
