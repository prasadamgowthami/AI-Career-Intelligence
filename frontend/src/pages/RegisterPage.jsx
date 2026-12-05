import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import TargetRoleInput from '../components/TargetRoleInput'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import api, { extractErrorMessage } from '../services/api'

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
  const [step, setStep] = useState('details') // 'details' | 'otp'
  const [otpCode, setOtpCode] = useState('')
  const [devOtp, setDevOtp] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }))
  }

  const handleSendOtp = async (e) => {
    if (e) e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await api.post('/auth/send-otp', {
        email: form.email,
        purpose: 'register',
      })
      setDevOtp(res.data?.dev_otp || '')
      setStep('otp')
      showToast(res.data?.message || 'Verification code sent to your email.', 'info')
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to send verification code.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await register({ ...form, otp_code: otpCode.trim() })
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

        {step === 'details' ? (
          <form onSubmit={handleSendOtp}>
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
                Sending Verification Code...
              </>
            ) : (
              'Continue & Verify Email'
            )}
          </button>
        </form>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="alert alert-info py-2 small mb-3">
              We sent a 6-digit verification code to <strong>{form.email}</strong>.
              {devOtp && (
                <div className="mt-1">
                  <strong>Dev OTP:</strong> <code>{devOtp}</code>
                </div>
              )}
            </div>

            <div className="mb-4">
              <label className="form-label fw-semibold small">6-Digit Verification Code</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                minLength={6}
                className="form-control form-control-lg text-center fw-bold"
                placeholder="000000"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-purple btn-lg w-100 mb-2"
              disabled={submitting || otpCode.length !== 6}
            >
              {submitting ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2" />
                  Verifying & Creating Account...
                </>
              ) : (
                'Verify & Create Account'
              )}
            </button>

            <div className="d-flex justify-content-between align-items-center mb-3">
              <button
                type="button"
                className="btn btn-link btn-sm text-decoration-none p-0"
                onClick={() => {
                  setError('')
                  setOtpCode('')
                  setStep('details')
                }}
              >
                Edit Details
              </button>
              <button
                type="button"
                className="btn btn-link btn-sm text-decoration-none p-0"
                disabled={submitting}
                onClick={() => handleSendOtp()}
              >
                Resend Code
              </button>
            </div>
          </form>
        )}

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
