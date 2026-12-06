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
      <Languages className="hidden size-4 text-vault-secondary sm:block" strokeWidth={1.8} />
      <span className="sr-only">{t('language')}</span>
      <select
        value={language}
        onChange={handleChange}
        aria-label={t('language')}
        className="h-9 rounded-[8px] border border-vault-border bg-vault-surface px-2.5 text-[13px] text-vault-text outline-none transition-colors hover:bg-vault-surface-2 focus:border-vault-line"
      >
        <option value="en">English</option>
        <option value="zh">中文</option>
        <option value="vi">Tiếng Việt</option>
      </select>
    </label>
  )
}
