import { readLocal, writeLocal } from './localStore'

export interface VaultSettings {
  displayName: string
  theme: 'light'
  sessionTimeout: number
}

const defaults: VaultSettings = { displayName: 'Alex Morgan', theme: 'light', sessionTimeout: 15 }

export function getSettings() {
  return readLocal('settings', defaults)
}

export function saveSettings(settings: VaultSettings) {
  writeLocal('settings', settings)
  return settings
}
