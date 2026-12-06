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
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-vault-text/30 p-4" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section role="dialog" aria-modal="true" aria-label={title} className="my-auto w-full max-w-lg rounded-lg border border-vault-border bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-vault-text">{title}</h2>
          <button type="button" aria-label={t('close')} onClick={onClose} className="rounded-md p-1.5 text-vault-secondary hover:bg-vault-bg"><X className="size-4" /></button>
        </div>
        {children}
      </section>
    </div>
  )
}
