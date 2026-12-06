import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useLanguage } from '../../hooks/useLanguage'

interface ModalProps {
  title: string
  onClose: () => void
  children: ReactNode
}

export function Modal({ title, onClose, children }: ModalProps) {
  const { t } = useLanguage()
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-vault-text/40 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section role="dialog" aria-modal="true" aria-label={title} className="surface-card my-auto w-full max-w-lg p-5" style={{ boxShadow: 'var(--mv-shadow-lg)' }}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-tight text-vault-text">{title}</h2>
          <button type="button" aria-label={t('close')} onClick={onClose} className="rounded-lg p-1.5 text-vault-secondary transition-colors hover:bg-vault-surface-2 hover:text-vault-text"><X className="size-4" /></button>
        </div>
        {children}
      </section>
    </div>
  )
}
