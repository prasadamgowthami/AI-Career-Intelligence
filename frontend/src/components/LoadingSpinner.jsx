export default function LoadingSpinner({ text = 'Loading...', size = 'md' }) {
  return (
    <div className="d-flex flex-column align-items-center justify-content-center py-4 gap-2">
      <div
        className={`spinner-border text-primary ${size === 'sm' ? 'spinner-border-sm' : ''}`}
        role="status"
        style={{ color: '#6c47ff' }}
      >
        <span className="visually-hidden">{text}</span>
      </div>
      {text && <span className="text-muted small fw-medium">{text}</span>}
    </div>
  )
}
