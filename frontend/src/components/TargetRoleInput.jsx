import { useEffect, useRef, useState } from 'react'

export const TARGET_ROLE_OPTIONS = [
  'Generative AI Engineer',
  'AI / ML Engineer',
  'Software Engineer',
  'Full-Stack Developer',
  'Python Backend Engineer',
  'Frontend Developer (React)',
  'Data Scientist',
  'Data Analyst',
  'DevOps / Cloud Engineer',
  'MLOps Engineer',
  'Prompt Engineer',
  'QA / Test Automation Engineer',
]

export default function TargetRoleInput({
  value,
  onChange,
  placeholder = 'Select or type target job role',
  required = false,
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const trimmed = (value || '').trim().toLowerCase()
  const filtered = trimmed
    ? TARGET_ROLE_OPTIONS.filter((opt) => opt.toLowerCase().includes(trimmed))
    : TARGET_ROLE_OPTIONS
  const displayOptions = filtered.length > 0 ? filtered : TARGET_ROLE_OPTIONS

  return (
    <div className="position-relative" ref={containerRef}>
      <div className="input-group">
        <input
          type="text"
          className="form-control"
          placeholder={placeholder}
          value={value}
          onChange={(e) => {
            onChange(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          required={required}
        />
        {value && (
          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={() => {
              onChange('')
              setOpen(true)
            }}
            title="Clear role"
            aria-label="Clear target role"
          >
            <i className="bi bi-x-lg" />
          </button>
        )}
        <button
          type="button"
          className="btn btn-outline-secondary"
          onClick={() => setOpen((prev) => !prev)}
          title="Toggle role options"
          aria-label="Toggle target role dropdown"
        >
          <i className={`bi ${open ? 'bi-chevron-up' : 'bi-chevron-down'}`} />
        </button>
      </div>

      {open && (
        <div
          className="dropdown-menu show w-100 shadow-sm mt-1 overflow-y-auto"
          style={{ maxHeight: 220, zIndex: 1050 }}
        >
          {displayOptions.map((role) => (
            <button
              key={role}
              type="button"
              className={`dropdown-item small ${
                value === role ? 'active fw-semibold' : ''
              }`}
              onClick={() => {
                onChange(role)
                setOpen(false)
              }}
            >
              {role}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
