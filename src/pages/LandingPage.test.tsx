// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { LanguageProvider } from '../hooks/useLanguage'
import { AppearanceProvider } from '../hooks/useAppearance'
import LandingPage from './LandingPage'

describe('LandingPage', () => {
  it('shows the primary product message', () => {
    render(
      <AppearanceProvider>
        <LanguageProvider>
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </LanguageProvider>
      </AppearanceProvider>,
    )

    expect(screen.getByRole('heading', { name: 'Your Digital Life. One Secure Vault.' })).toBeInTheDocument()
  })
})
