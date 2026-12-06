// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../services/vault/api'
import { LanguageProvider } from '../hooks/useLanguage'

// The page only talks to the public share endpoints, so they are stubbed here.
const inspectPublicShare = vi.fn()

vi.mock('../services/vault/shares', () => ({
  inspectPublicShare: (...args: unknown[]) => inspectPublicShare(...args),
  downloadPublicShare: vi.fn(),
}))

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

import PublicSharePage from './PublicSharePage'

const shareView = {
  token: 'token123',
  fileName: 'quarterly-report.pdf',
  permission: 'download' as const,
  sizeBytes: 2048,
  mimeType: 'application/pdf',
  expiresAt: null,
  remainingDownloads: null,
}

function renderPage() {
  render(
    <LanguageProvider>
      <MemoryRouter initialEntries={['/s/token123']}>
        <Routes>
          <Route path="/s/:token" element={<PublicSharePage />} />
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )
}

describe('public share page', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('myvault-language', 'en')
    window.location.hash = 'share-key'
    inspectPublicShare.mockReset()
  })

  afterEach(() => {
    cleanup()
    window.location.hash = ''
  })

  it('reads the share key from the URL fragment and offers the download', async () => {
    inspectPublicShare.mockResolvedValue(shareView)
    renderPage()

    expect(await screen.findByText('quarterly-report.pdf')).toBeInTheDocument()
    expect(inspectPublicShare).toHaveBeenCalledWith('token123', 'share-key')
    expect(screen.getByRole('button', { name: 'Download file' })).toBeInTheDocument()
  })

  it('explains that download is disabled for view-only links', async () => {
    inspectPublicShare.mockResolvedValue({ ...shareView, permission: 'view' })
    renderPage()

    expect(await screen.findByText('quarterly-report.pdf')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download file' })).not.toBeInTheDocument()
    expect(screen.getByText('This link allows in-browser viewing only; downloads are disabled.')).toBeInTheDocument()
  })

  it('shows the reason a link no longer works', async () => {
    inspectPublicShare.mockRejectedValue(new ApiError('This link has expired', 410, 'SHARE_EXPIRED'))
    renderPage()

    expect(await screen.findByText('This link has expired.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download file' })).not.toBeInTheDocument()
  })
})
