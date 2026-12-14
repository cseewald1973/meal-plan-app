import { useEffect, useRef, type ReactNode } from 'react'

/** A panel over the screen. It closes with its button, the Escape key or the phone's back button. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose}>
      <h2>{title}</h2>
      {children}
      <button className="wide" onClick={() => ref.current?.close()}>Close</button>
    </dialog>
  )
}

export const Disclaimer = () => (
  <p className="small">This supports, and does not replace, the advice of your dietitian and doctor.</p>
)
