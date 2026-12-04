import { createContext, useCallback, useContext, useState } from 'react'

const ToastContext = createContext(null)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const showToast = useCallback(
    (message, variant = 'success', title = null) => {
      const id = Date.now() + Math.random()
      const resolvedTitle =
        title ||
        (variant === 'danger'
          ? 'Error'
          : variant === 'warning'
            ? 'Attention'
            : 'Success')
      setToasts((prev) => [...prev, { id, message, variant, title: resolvedTitle }])
      setTimeout(() => removeToast(id), 4500)
    },
    [removeToast]
  )

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        className="toast-container position-fixed bottom-0 end-0 p-3"
        style={{ zIndex: 1090, maxWidth: '380px' }}
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="toast show border-0 shadow-lg mb-2"
            role="alert"
            aria-live="assertive"
            aria-atomic="true"
          >
            <div
              className={`toast-header text-white ${
                toast.variant === 'danger'
                  ? 'bg-danger'
                  : toast.variant === 'warning'
                    ? 'bg-warning text-dark'
                    : 'bg-success'
              }`}
            >
              <strong className="me-auto">{toast.title}</strong>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => removeToast(toast.id)}
                aria-label="Close"
              />
            </div>
            <div className="toast-body bg-white text-dark rounded-bottom">{toast.message}</div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
