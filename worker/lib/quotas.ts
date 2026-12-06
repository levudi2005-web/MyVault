import type { QuotaInfo } from '../../shared/types'
import type { D1Database } from '../env'
import { first } from './db'
import { ApiError } from './errors'
import { mapPlan, type PlanRow } from './mappers'

interface QuotaRow {
  plan_id: string
  plan_slug: string
  plan_name: string
  max_file_size_bytes: number
  max_shares: number
  storage_used_bytes: number
  storage_limit_bytes: number
  file_count: number
  share_count: number
}

export interface QuotaSnapshot extends QuotaInfo {
  planId: string
}

export async function loadQuota(db: D1Database, userId: string): Promise<QuotaSnapshot> {
  const row = await first<QuotaRow>(
    db
      .prepare(
        `SELECT p.id AS plan_id, p.slug AS plan_slug, p.name AS plan_name,
                p.max_file_size_bytes, p.max_shares,
                q.storage_used_bytes, q.storage_limit_bytes, q.file_count, q.share_count
           FROM user_quotas q
           JOIN plans p ON p.id = q.plan_id
          WHERE q.user_id = ?`,
      )
      .bind(userId),
  )
  if (!row) throw ApiError.internal('Quota record missing for user')
  return {
    planId: row.plan_id,
    planSlug: row.plan_slug,
    planName: row.plan_name,
    storageUsedBytes: Number(row.storage_used_bytes),
    storageLimitBytes: Number(row.storage_limit_bytes),
    maxFileSizeBytes: Number(row.max_file_size_bytes),
    fileCount: Number(row.file_count),
    shareCount: Number(row.share_count),
    maxShares: Number(row.max_shares),
  }
}

export function assertCanUpload(quota: QuotaSnapshot, sizeBytes: number): void {
  if (sizeBytes > quota.maxFileSizeBytes) {
    throw ApiError.quota(`File exceeds the ${formatBytes(quota.maxFileSizeBytes)} limit of the ${quota.planName} plan`, {
      maxFileSizeBytes: quota.maxFileSizeBytes,
    })
  }
  if (quota.storageUsedBytes + sizeBytes > quota.storageLimitBytes) {
    throw ApiError.quota('Not enough storage left in your plan', {
      storageUsedBytes: quota.storageUsedBytes,
      storageLimitBytes: quota.storageLimitBytes,
      requestedBytes: sizeBytes,
    })
  }
}

export function assertCanShare(quota: QuotaSnapshot, activeShares: number): void {
  if (activeShares >= quota.maxShares) {
    throw new ApiError('QUOTA_EXCEEDED', `The ${quota.planName} plan allows ${quota.maxShares} active shares`, 413, {
      maxShares: quota.maxShares,
    })
  }
}

export async function loadPlanBySlug(db: D1Database, slug: string): Promise<PlanRow | null> {
  return first<PlanRow>(db.prepare('SELECT * FROM plans WHERE slug = ? AND is_active = 1 LIMIT 1').bind(slug))
}

export async function loadDefaultPlan(db: D1Database): Promise<PlanRow> {
  const plan = await first<PlanRow>(
    db.prepare("SELECT * FROM plans WHERE slug = 'free' AND is_active = 1 LIMIT 1"),
  )
  if (!plan) throw ApiError.internal('Default free plan is not provisioned; run the seed or admin setup')
  return plan
}

export function planToDto(row: PlanRow) {
  return mapPlan(row)
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unitIndex]}`
}
