import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import api, { extractErrorMessage } from '../services/api'

export default function LoginPage() {
  const { login } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [mode, setMode] = useState('login') // 'login' | 'forgot'
  const [forgotStep, setForgotStep] = useState('email') // 'email' | 'otp'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [devOtp, setDevOtp] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await login(email, password)
      showToast('Welcome back to CareerIQ AI!', 'success')
      navigate('/dashboard')
    } catch (err) {
      const msg = extractErrorMessage(err, 'Invalid login credentials.')
      setError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  const handleSendResetOtp = async (e) => {
    if (e) e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await api.post('/auth/send-otp', {
        email,
        purpose: 'forgot_password',
      })
      setDevOtp(res.data?.dev_otp || '')
      setForgotStep('otp')
      showToast(res.data?.message || 'Reset code sent to your email.', 'info')
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not send reset code.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleResetPassword = async (e) => {
    e.preventDefault()
    setError('')
    if (newPassword !== confirmPassword) {
      setError('New password and confirm password do not match.')
      return
    }
    setSubmitting(true)
    try {
      const res = await api.post('/auth/forgot-password', {
        email,
        otp_code: otpCode.trim(),
        new_password: newPassword,
        confirm_password: confirmPassword,
      })
      showToast(res.data?.message || 'Password reset successfully!', 'success')
      setPassword('')
      setOtpCode('')
      setDevOtp('')
      setNewPassword('')
      setConfirmPassword('')
      setForgotStep('email')
      setMode('login')
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not reset password.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-bg d-flex align-items-center justify-content-center p-3">
      <div className="saas-card p-4 p-md-5 w-100" style={{ maxWidth: 450 }}>
        <div className="text-center mb-4">
          <div
            className="rounded-3 d-inline-flex align-items-center justify-content-center mb-3"
            style={{
              width: 52,
              height: 52,
              background: 'linear-gradient(135deg, #0f2544 0%, #6c47ff 100%)',
            }}
          >
            <i
              className={`bi ${
                mode === 'login' ? 'bi-cpu-fill' : 'bi-shield-lock-fill'
              } text-white fs-4`}
            />
          </div>
          <h3 className="fw-bold mb-1">
            {mode === 'login' ? 'Sign In to CareerIQ' : 'Reset Your Password'}
          </h3>
          <p className="text-muted small mb-0">
            {mode === 'login'
              ? 'Access your AI resume reports, document chat, and mock interviews'
              : 'Enter your registered email and choose a new password'}
          </p>
        </div>

        {error && (
          <div className="alert alert-danger py-2 small" role="alert">
            <i className="bi bi-exclamation-triangle me-2" />
            {error}
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleSubmit}>
            <div className="mb-3">
              <label className="form-label fw-semibold small">Email Address</label>
              <input
                type="email"
                className="form-control form-control-lg"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="mb-4">
              <div className="d-flex justify-content-between align-items-center mb-1">
                <label className="form-label fw-semibold small mb-0">Password</label>
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                  style={{ color: '#6c47ff' }}
                  onClick={() => {
                    setError('')
                    setMode('forgot')
                  }}
                >
                  Forgot password?
                </button>
              </div>
              <input
                type="password"
                className="form-control form-control-lg"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-navy btn-lg w-100 mb-3"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2" />
                  Signing In...
                </>
              ) : (
                'Sign In'
              )}
            </button>
          </form>
        ) : forgotStep === 'email' ? (
          <form onSubmit={handleSendResetOtp}>
            <div className="mb-4">
              <label className="form-label fw-semibold small">Registered Email</label>
              <input
                type="email"
                className="form-control"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-purple btn-lg w-100 mb-2"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2" />
                  Sending Reset Code...
                </>
              ) : (
                'Send Reset Code'
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleResetPassword}>
            <div className="alert alert-info py-2 small mb-3">
              We sent a 6-digit reset code to <strong>{email}</strong>.
              {devOtp && (
                <div className="mt-1">
                  <strong>Dev OTP:</strong> <code>{devOtp}</code>
                </div>
              )}
            </div>

            <div className="mb-3">
              <label className="form-label fw-semibold small">6-Digit Reset Code</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                minLength={6}
                className="form-control text-center fw-bold"
                placeholder="000000"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
            </div>

            <div className="mb-3">
              <label className="form-label fw-semibold small">New Password (min 6 chars)</label>
              <input
                type="password"
                className="form-control"
                placeholder="Enter new password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={6}
                required
              />
            </div>

            <div className="mb-3">
              <label className="form-label fw-semibold small">Confirm New Password</label>
              <input
                type="password"
                className="form-control"
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={6}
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
                  Resetting Password...
                </>
              ) : (
                'Verify & Update Password'
              )}
            </button>

            <div className="d-flex justify-content-between align-items-center mb-2">
              <button
                type="button"
                className="btn btn-link btn-sm text-decoration-none p-0"
                onClick={() => {
                  setError('')
                  setOtpCode('')
                  setForgotStep('email')
                }}
              >
                Change Email
              </button>
              <button
                type="button"
                className="btn btn-link btn-sm text-decoration-none p-0"
                disabled={submitting}
                onClick={() => handleSendResetOtp()}
              >
                Resend Code
              </button>
            </div>

            <button
              type="button"
              className="btn btn-outline-secondary w-100 mb-3"
              onClick={() => {
                setError('')
                setMode('login')
              }}
            >
              Back to Sign In
            </button>
          </form>
        )}

        <div className="text-center small text-muted">
          New to AI Career Intelligence?{' '}
          <Link to="/register" className="fw-semibold text-decoration-none" style={{ color: '#6c47ff' }}>
            Create an account
          </Link>
        </div>
      </div>
    </div>
  )
}
