/** Account settings, quota and device sessions (`/users/me/*`). */
import type { DeviceDto, QuotaInfo, UserSettings } from '../../../shared/types'
import { apiRequest } from './api'
import { getSession, updateQuota, updateSettings, updateUser } from './session'
import type { VaultDevice, VaultSettings } from './types'

function toVaultSettings(settings: UserSettings, displayName: string): VaultSettings {
  return {
    displayName,
    language: settings.language,
    theme: settings.theme,
    sessionTimeoutMinutes: settings.sessionTimeoutMinutes,
    autoLockSeconds: settings.autoLockSeconds,
    notificationsEnabled: settings.notificationsEnabled,
  }
}

export async function getVaultSettings(): Promise<VaultSettings> {
  const settings = await apiRequest<UserSettings>('/users/me/settings')
  updateSettings(settings)
  return toVaultSettings(settings, getSession().user?.displayName ?? '')
}

export async function saveVaultSettings(input: VaultSettings): Promise<VaultSettings> {
  const settings = await apiRequest<UserSettings>('/users/me/settings', {
    method: 'PUT',
    body: {
      language: input.language,
      theme: 'light',
      sessionTimeoutMinutes: input.sessionTimeoutMinutes,
      autoLockSeconds: input.autoLockSeconds,
      notificationsEnabled: input.notificationsEnabled,
    },
  })
  updateSettings(settings)

  const session = getSession()
  const displayName = input.displayName.trim()
  if (session.user && displayName && displayName !== session.user.displayName) {
    await apiRequest<{ updated: boolean }>('/users/me', { method: 'PATCH', body: { displayName } })
    updateUser({ ...session.user, displayName })
  }

  return toVaultSettings(settings, displayName || session.user?.displayName || '')
}

export async function getQuota(): Promise<QuotaInfo> {
  const quota = await apiRequest<QuotaInfo>('/users/me/quota')
  updateQuota(quota)
  return quota
}

/**
 * Re-reads the storage usage after an upload or delete. Failures are ignored on
 * purpose: the UI falls back to the last known quota instead of showing an error.
 */
export async function refreshQuota(): Promise<QuotaInfo | null> {
  try {
    const quota = await apiRequest<QuotaInfo>('/users/me/quota')
    updateQuota(quota)
    return quota
  } catch {
    return null
  }
}

export async function getDevices(): Promise<VaultDevice[]> {
  const devices = await apiRequest<DeviceDto[]>('/users/me/devices')
  return devices
    .filter((device) => device.revokedAt === null)
    .map((device) => ({
      id: device.id,
      name: device.name,
      platform: device.platform,
      trustLevel: device.trustLevel,
      lastSeenAt: device.lastSeenAt,
      createdAt: device.createdAt,
      isCurrent: device.isCurrent,
    }))
}

export async function removeDevice(id: string): Promise<VaultDevice[]> {
  await apiRequest<{ revoked: boolean }>(`/users/me/devices/${id}`, { method: 'DELETE' })
  return getDevices()
}
