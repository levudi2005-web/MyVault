// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The guard re-attaches a stored bearer token on mount; without one it must
// fall back to the sign-in screen, so the API layer is stubbed out here.
vi.mock('../services/vault/auth', () => ({
  restoreSession: vi.fn().mockResolvedValue(false),
  login: vi.fn(),
  register: vi.fn(),
  recover: vi.fn(),
  unlock: vi.fn(),
  logout: vi.fn(),
}))

import { Providers } from './providers'

describe('application routes and language selection', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    localStorage.setItem('myvault-language', 'en')
    window.history.replaceState({}, '', '/app/files')
  })

  it('sends visitors without a session to the sign-in form and follows the language switch', async () => {
    render(<Providers />)

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByLabelText('Master password')).toHaveAttribute('minlength', '12')
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute('href', '/forgot-password')

    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), { target: { value: 'vi' } })

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument()
    })
    expect(screen.getByLabelText('Mật khẩu chính')).toBeInTheDocument()
  })
})
