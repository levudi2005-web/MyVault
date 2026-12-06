import { Toaster } from 'sonner'
import App from './App'
import { LanguageProvider } from '../hooks/useLanguage'

export function Providers() {
  return (
    <LanguageProvider>
      <App />
      <Toaster position="top-right" richColors />
    </LanguageProvider>
  )
}
