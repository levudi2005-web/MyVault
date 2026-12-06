// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '../../hooks/useLanguage'
import { AppearanceProvider } from '../../hooks/useAppearance'

// The recovery code is encoded straight from the in-memory vault key, so the
// session store and the profile endpoints are stubbed with an unlocked vault.
const vaultKey = new Uint8Array(32).fill(0xab)

const sessionState: { status: 'unlocked' | 'locked' } = { status: 'unlocked' }

vi.mock('../../hooks/useSession', () => ({
  useVaultSession: () => ({
    status: sessionState.status,
    user: {
      id: 'usr_test',
      email: 'owner@example.test',
      displayName: 'Owner',
      role: 'user',
      status: 'active',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    quota: null,
    settings: null,
    vault: null,
  }),
}))

vi.mock('../../services/vault/session', () => ({
  getVaultKeyBytes: () => vaultKey,
}))

vi.mock('../../services/vault/settings', () => ({
  getVaultSettings: vi.fn().mockResolvedValue({
    displayName: 'Owner',
    language: 'en',
    theme: 'light',
    sessionTimeoutMinutes: 15,
    autoLockSeconds: 300,
    notificationsEnabled: true,
  }),
  getQuota: vi.fn().mockResolvedValue({ planName: 'Free', storageUsedBytes: 0, storageLimitBytes: 104857600, fileCount: 0 }),
  getDevices: vi.fn().mockResolvedValue([]),
  saveVaultSettings: vi.fn(),
  removeDevice: vi.fn(),
}))

vi.mock('../../services/vault/auth', () => ({
  changePassword: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

import SettingsPage from './SettingsPage'
import { changePassword } from '../../services/vault/auth'

function renderSettings() {
  render(
    <AppearanceProvider>
      <LanguageProvider>
        <SettingsPage />
      </LanguageProvider>
    </AppearanceProvider>,
  )
}

afterEach(() => {
  cleanup()
})

describe('settings security tab', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('myvault-language', 'en')
    sessionState.status = 'unlocked'
    vi.clearAllMocks()
  })

  it('reveals the recovery code derived from the unlocked vault key', async () => {
    renderSettings()

    fireEvent.click(await screen.findByRole('button', { name: 'Security' }))

    const reveal = await screen.findByRole('button', { name: 'Show recovery code' })
    expect(reveal).toBeEnabled()
    fireEvent.click(reveal)

    const expected = Array.from({ length: 16 }, () => 'abab').join('-')
    expect(await screen.findByText(expected)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument()
  })

  it('disables the reveal button and explains why while the vault is locked', async () => {
    sessionState.status = 'locked'
    renderSettings()

    fireEvent.click(await screen.findByRole('button', { name: 'Security' }))

    expect(await screen.findByRole('button', { name: 'Show recovery code' })).toBeDisabled()
    expect(screen.getByText('Unlock the vault with your master password to display the recovery code.')).toBeInTheDocument()
  })

  it('refuses to change the master password when the confirmation does not match', async () => {
    renderSettings()

    fireEvent.click(await screen.findByRole('button', { name: 'Security' }))

    fireEvent.change(await screen.findByLabelText('Current master password'), { target: { value: 'old-master-password' } })
    fireEvent.change(screen.getByLabelText('New master password'), { target: { value: 'new-master-password' } })
    fireEvent.change(screen.getByLabelText('Confirm new master password'), { target: { value: 'other-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Change master password' }))

    expect(toast.error).toHaveBeenCalledWith('Passwords do not match.')
    expect(changePassword).not.toHaveBeenCalled()
  })

  it('re-wraps the vault key when the current and new passwords are valid', async () => {
    renderSettings()

    fireEvent.click(await screen.findByRole('button', { name: 'Security' }))

    fireEvent.change(await screen.findByLabelText('Current master password'), { target: { value: 'old-master-password' } })
    fireEvent.change(screen.getByLabelText('New master password'), { target: { value: 'new-master-password' } })
    fireEvent.change(screen.getByLabelText('Confirm new master password'), { target: { value: 'new-master-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Change master password' }))

    expect(changePassword).toHaveBeenCalledWith('old-master-password', 'new-master-password')
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('Master password updated. Other devices were signed out.')
    })
  })
})

describe('settings appearance tab', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('myvault-language', 'en')
    vi.clearAllMocks()
  })

  afterEach(() => {
    document.documentElement.removeAttribute('data-mode')
    document.documentElement.removeAttribute('data-accent')
  })

  it('applies the chosen mode and accent to the document and remembers them', async () => {
    renderSettings()

    fireEvent.click(await screen.findByRole('button', { name: 'Appearance' }))

    fireEvent.click(screen.getByRole('button', { name: 'Dark' }))
    expect(document.documentElement.dataset.mode).toBe('dark')

    fireEvent.click(screen.getByRole('button', { name: 'Teal' }))
    expect(document.documentElement.dataset.accent).toBe('teal')
    expect(JSON.parse(localStorage.getItem('myvault-appearance') ?? '{}')).toEqual({ mode: 'dark', accent: 'teal' })

    fireEvent.click(screen.getByRole('button', { name: 'Light' }))
    expect(document.documentElement.dataset.mode).toBe('light')
  })
})
