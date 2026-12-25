import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'

export default function Dialog({ title, onClose, children, busy = false }) {
  const dialogRef = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    const previousFocus = document.activeElement
    dialog.showModal()
    dialog.querySelector('[data-autofocus]')?.focus()
    return () => {
      dialog.close()
      if (previousFocus?.isConnected) {
        previousFocus.focus()
      } else {
        document.getElementById('main-content')?.focus()
      }
    }
  }, [])

  return (
    <dialog
      className="dialog"
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <div className="dialog-heading">
        <h2 id={titleId}>{title}</h2>
        <button className="icon-button" onClick={onClose} aria-label="Close dialog" disabled={busy}>
          <X size={19} aria-hidden="true" />
        </button>
      </div>
      <fieldset className="dialog-content" disabled={busy} aria-busy={busy}>{children}</fieldset>
    </dialog>
  )
}
