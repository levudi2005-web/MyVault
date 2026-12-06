// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { Providers } from './providers'

describe('application routes and language selection', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('myvault-language', 'en')
    window.history.replaceState({}, '', '/app/files')
  })

  it('creates a folder and updates the current feature in the selected language', async () => {
    render(<Providers />)

    expect(await screen.findByText('Welcome guide.pdf')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'New folder' }))
    fireEvent.change(screen.getByLabelText('Folder name'), { target: { value: 'Test folder' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Test folder')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), { target: { value: 'vi' } })
    await waitFor(() => {
      expect(screen.getAllByRole('heading', { name: 'Tệp của tôi' })).toHaveLength(2)
    })
  })
})
