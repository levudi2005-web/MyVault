import { Languages } from 'lucide-react'
import type { ChangeEvent } from 'react'
import { useLanguage, type Language } from '../../hooks/useLanguage'

export function LanguageSwitcher() {
  const { language, setLanguage, t } = useLanguage()

  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    setLanguage(event.target.value as Language)
  }

  return (
    <label className="inline-flex items-center gap-2">
      <Languages className="size-4 text-vault-secondary" strokeWidth={1.8} />
      <span className="sr-only">{t('language')}</span>
      <select
        value={language}
        onChange={handleChange}
        aria-label={t('language')}
        className="h-9 rounded-md border border-vault-border bg-white px-2 text-sm text-vault-text outline-none focus:border-vault-primary"
      >
        <option value="en">English</option>
        <option value="zh">中文</option>
        <option value="vi">Tiếng Việt</option>
      </select>
    </label>
  )
}
