'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Check, Info, TriangleAlert, X } from 'lucide-react'
import { useI18n } from '@/components/i18n-provider'

type ToastKind = 'ok' | 'error' | 'info'

interface Toast {
  id: number
  kind: ToastKind
  title: string
  detail?: string
}

const ToastContext = createContext<{
  toast: (kind: ToastKind, title: string, detail?: string) => void
}>({ toast: () => {} })

/** Replaces window.alert: non-blocking, stacked, self-dismissing. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((t) => t.id !== id))
  }, [])

  const toast = useCallback((kind: ToastKind, title: string, detail?: string) => {
    // Date.now collides when two toasts land in the same millisecond.
    const id = Date.now() + Math.random()
    setToasts((current) => [...current, { id, kind, title, detail }])
  }, [])

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[340px] flex-col gap-2"
        role="status"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <ToastRow key={t.id} toast={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

function ToastRow({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const { t } = useI18n()
  useEffect(() => {
    // Errors stay longer — they usually carry something worth reading.
    const timer = setTimeout(onDismiss, toast.kind === 'error' ? 8000 : 4000)
    return () => clearTimeout(timer)
  }, [onDismiss, toast.kind])

  const Icon = toast.kind === 'ok' ? Check : toast.kind === 'error' ? TriangleAlert : Info
  const tone =
    toast.kind === 'ok' ? 'text-ok' : toast.kind === 'error' ? 'text-danger' : 'text-ink-dim'

  return (
    <div className="dialog-in popover-surface pointer-events-auto flex gap-2.5 p-3.5">
      <Icon size={15} strokeWidth={2} className={`mt-0.5 shrink-0 ${tone}`} />
      <div className="flex-1">
        <div className="font-medium text-ink">{toast.title}</div>
        {toast.detail && (
          <div className="mt-0.5 whitespace-pre-wrap break-words text-[12px] text-ink-dim">{toast.detail}</div>
        )}
      </div>
      <button onClick={onDismiss} aria-label={t('Dismiss')} className="h-fit rounded p-0.5 text-ink-faint hover:bg-raised hover:text-ink">
        <X size={14} strokeWidth={2} />
      </button>
    </div>
  )
}

export function useToast() {
  return useContext(ToastContext).toast
}
