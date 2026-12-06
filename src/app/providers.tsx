import { Toaster } from 'sonner'
import App from './App'
import { LanguageProvider } from '../hooks/useLanguage'
import { AppearanceProvider } from '../hooks/useAppearance'

export function Providers() {
  return (
    <AppearanceProvider>
      <LanguageProvider>
        <App />
        <Toaster position="top-right" richColors />
      </LanguageProvider>
    </AppearanceProvider>
  )
}
