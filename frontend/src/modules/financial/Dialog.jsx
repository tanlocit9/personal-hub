import { useRef, useId } from 'react'
export function Dialog({
  title,
  trigger = title,
  buttonClass = 'button secondary',
  children,
}) {
  const ref = useRef(null)
  const id = useId()
  return (
    <>
      <button
        type="button"
        className={buttonClass}
        aria-haspopup="dialog"
        onClick={() => ref.current.showModal()}
      >
        {trigger}
      </button>
      <dialog
        className="finance-dialog"
        aria-labelledby={id}
        ref={ref}
        onClick={(e) => {
          if (e.target.closest('a[href^="/financial"]')) ref.current.close()
        }}
      >
        <header>
          <h2 id={id}>{title}</h2>
          <button
            className="button secondary"
            type="button"
            onClick={() => ref.current.close()}
          >
            Đóng
          </button>
        </header>
        {children}
      </dialog>
    </>
  )
}
