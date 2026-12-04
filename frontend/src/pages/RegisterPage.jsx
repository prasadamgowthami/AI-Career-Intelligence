import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import TargetRoleInput from '../components/TargetRoleInput'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { extractErrorMessage } from '../services/api'

export default function RegisterPage() {
  const { register } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [form, setForm] = useState({
    full_name: '',
    email: '',
    password: '',
    target_role: '',
    experience_level: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await register(form)
      showToast('Account created! Welcome to CareerIQ AI.', 'success')
      navigate('/dashboard')
    } catch (err) {
      setError(extractErrorMessage(err, 'Registration failed.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-bg d-flex align-items-center justify-content-center p-3">
      <div className="saas-card p-4 p-md-5 w-100" style={{ maxWidth: 500 }}>
        <div className="text-center mb-4">
          <div
            className="rounded-3 d-inline-flex align-items-center justify-content-center mb-3"
            style={{
              width: 52,
              height: 52,
              background: 'linear-gradient(135deg, #0f2544 0%, #6c47ff 100%)',
            }}
          >
            <i className="bi bi-rocket-takeoff-fill text-white fs-4" />
          </div>
          <h3 className="fw-bold mb-1">Create Your Account</h3>
          <p className="text-muted small mb-0">
            Start analyzing resumes, matching job roles, and practicing AI interviews
          </p>
        </div>

        {error && (
          <div className="alert alert-danger py-2 small" role="alert">
            <i className="bi bi-exclamation-triangle me-2" />
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="mb-3">
            <label className="form-label fw-semibold small">Full Name</label>
            <input
              type="text"
              name="full_name"
              className="form-control"
              placeholder="e.g., Alex Morgan"
              value={form.full_name}
              onChange={handleChange}
              minLength={2}
              required
            />
          </div>

          <div className="mb-3">
            <label className="form-label fw-semibold small">Email Address</label>
            <input
              type="email"
              name="email"
              className="form-control"
              placeholder="alex@example.com"
              value={form.email}
              onChange={handleChange}
              required
            />
          </div>

          <div className="row g-3 mb-3">
            <div className="col-md-7">
              <label className="form-label fw-semibold small">Target Job Role</label>
              <TargetRoleInput
                value={form.target_role}
                onChange={(val) => setForm((prev) => ({ ...prev, target_role: val }))}
                placeholder="Select or type target role"
                required
              />
            </div>
            <div className="col-md-5">
              <label className="form-label fw-semibold small">Experience Level</label>
              <select
                name="experience_level"
                className="form-select"
                value={form.experience_level}
                onChange={handleChange}
                required
              >
                <option value="">-- Select Experience Level --</option>
                <option value="Entry Level">Entry Level</option>
                <option value="Junior (1-2 yrs)">Junior (1-2 yrs)</option>
                <option value="Mid-Level (3-5 yrs)">Mid-Level (3-5 yrs)</option>
                <option value="Senior (5+ yrs)">Senior (5+ yrs)</option>
              </select>
            </div>
          </div>

          <div className="mb-4">
            <label className="form-label fw-semibold small">Password (min 6 chars)</label>
            <input
              type="password"
              name="password"
              className="form-control"
              placeholder="Create a strong password"
              value={form.password}
              onChange={handleChange}
              minLength={6}
              required
            />
          </div>

          <button
            type="submit"
            className="btn btn-purple btn-lg w-100 mb-3"
            disabled={submitting}
          >
            {submitting ? (
              <>
                <span className="spinner-border spinner-border-sm me-2" />
                Creating Account...
              </>
            ) : (
              'Create Account & Launch Dashboard'
            )}
          </button>
        </form>

        <div className="text-center small text-muted">
          Already have an account?{' '}
          <Link to="/login" className="fw-semibold text-decoration-none" style={{ color: '#0f2544' }}>
            Sign in here
          </Link>
        </div>
      </div>
    </div>
  )
}
