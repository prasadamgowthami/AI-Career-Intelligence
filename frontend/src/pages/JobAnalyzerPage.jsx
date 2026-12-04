import { useEffect, useState } from 'react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useToast } from '../context/ToastContext'
import api, { extractErrorMessage } from '../services/api'

export default function JobAnalyzerPage() {
  const { showToast } = useToast()
  const [jobs, setJobs] = useState([])
  const [selectedJob, setSelectedJob] = useState(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const [form, setForm] = useState({
    title: '',
    company: '',
    raw_text: '',
  })

  const fetchJobs = async () => {
    setLoading(true)
    try {
      const res = await api.get('/jobs')
      setJobs(res.data)
      if (res.data.length > 0 && !selectedJob) {
        setSelectedJob(res.data[0])
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load job descriptions.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchJobs()
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const res = await api.post('/jobs/analyze', form)
      showToast('Job description parsed and saved!', 'success')
      setJobs((prev) => [res.data, ...prev])
      setSelectedJob(res.data)
      setForm({ title: '', company: '', raw_text: '' })
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to analyze job description.')
      setError(msg)
      showToast(msg, 'danger')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id) => {
    try {
      await api.delete(`/jobs/${id}`)
      showToast('Job description deleted.', 'success')
      const remaining = jobs.filter((j) => j.id !== id)
      setJobs(remaining)
      if (selectedJob?.id === id) {
        setSelectedJob(remaining[0] || null)
      }
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to delete job.'), 'danger')
    }
  }

  return (
    <div className="d-flex flex-column gap-4">
      <div>
        <h3 className="fw-bold mb-1">Job Description Analyzer</h3>
        <p className="text-muted mb-0">
          Paste any target job description to extract required skills, responsibilities, qualifications, and a concise summary.
        </p>
      </div>

      {error && (
        <div className="alert alert-danger py-2 small mb-0">
          <i className="bi bi-exclamation-triangle me-2" />
          {error}
        </div>
      )}

      <div className="row g-4">
        <div className="col-lg-5">
          <div className="saas-card p-4 mb-4">
            <h5 className="fw-bold mb-3">Analyze New Job Description</h5>
            <form onSubmit={handleSubmit}>
              <div className="mb-3">
                <label className="form-label small fw-semibold">Job Title</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g., Junior Generative AI Engineer"
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  required
                />
              </div>
              <div className="mb-3">
                <label className="form-label small fw-semibold">Company (Optional)</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g., Acme AI Labs"
                  value={form.company}
                  onChange={(e) => setForm((p) => ({ ...p, company: e.target.value }))}
                />
              </div>
              <div className="mb-3">
                <label className="form-label small fw-semibold">Full Job Description</label>
                <textarea
                  className="form-control"
                  rows={7}
                  placeholder="Paste responsibilities, required skills, and qualifications..."
                  value={form.raw_text}
                  onChange={(e) => setForm((p) => ({ ...p, raw_text: e.target.value }))}
                  minLength={30}
                  required
                />
              </div>
              <button type="submit" className="btn btn-purple w-100" disabled={submitting}>
                {submitting ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-2" />
                    Parsing with AI...
                  </>
                ) : (
                  <>
                    <i className="bi bi-magic me-2" />
                    Analyze Job Description
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="saas-card p-4">
            <h6 className="fw-bold mb-3">Saved Job Descriptions ({jobs.length})</h6>
            {loading ? (
              <LoadingSpinner size="sm" text="Loading jobs..." />
            ) : jobs.length === 0 ? (
              <p className="text-muted small mb-0">No job descriptions saved yet.</p>
            ) : (
              <div className="list-group list-group-flush">
                {jobs.map((job) => (
                  <div
                    key={job.id}
                    className={`list-group-item list-group-item-action rounded-3 mb-2 border ${
                      selectedJob?.id === job.id ? 'border-primary bg-light' : ''
                    }`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedJob(job)}
                  >
                    <div className="d-flex justify-content-between align-items-start gap-2">
                      <div>
                        <div className="fw-semibold small">{job.title}</div>
                        <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                          {job.company || 'Company N/A'} • {job.required_skills?.length || 0} required skills
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger border-0"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDelete(job.id)
                        }}
                      >
                        <i className="bi bi-trash" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="col-lg-7">
          {!selectedJob ? (
            <div className="saas-card p-5 text-center text-muted">
              <i className="bi bi-briefcase fs-1 d-block mb-2 opacity-50" />
              Paste a job description on the left to inspect structured insights.
            </div>
          ) : (
            <div className="saas-card p-4 d-flex flex-column gap-4">
              <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 border-bottom pb-3">
                <div>
                  <h4 className="fw-bold mb-1">{selectedJob.title}</h4>
                  <div className="text-muted small">
                    {selectedJob.company || 'Company Not Specified'} • Experience:{' '}
                    <strong>{selectedJob.experience_required || 'Not Specified'}</strong>
                  </div>
                </div>
                {selectedJob.model_used && (
                  <span className="badge badge-purple-soft rounded-pill px-3 py-2">
                    {selectedJob.model_used}
                  </span>
                )}
              </div>

              <div className="p-3 bg-light rounded-3">
                <div className="fw-semibold small mb-1">Role Summary</div>
                <p className="small mb-0">{selectedJob.summary}</p>
              </div>

              <div>
                <h6 className="fw-bold small text-uppercase text-muted mb-2">Required Skills</h6>
                <div>
                  {(selectedJob.required_skills || []).map((s) => (
                    <span key={s} className="skill-chip badge-navy-soft">
                      {s}
                    </span>
                  ))}
                </div>
              </div>

              {selectedJob.preferred_skills?.length > 0 && (
                <div>
                  <h6 className="fw-bold small text-uppercase text-muted mb-2">Preferred Skills</h6>
                  <div>
                    {selectedJob.preferred_skills.map((s) => (
                      <span key={s} className="skill-chip badge-purple-soft">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="row g-3">
                <div className="col-md-6">
                  <div className="p-3 border rounded-3 h-100">
                    <h6 className="fw-bold mb-2">Key Responsibilities</h6>
                    <ul className="small ps-3 mb-0">
                      {(selectedJob.responsibilities || []).map((r, i) => (
                        <li key={i} className="mb-1">
                          {r}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="col-md-6">
                  <div className="p-3 border rounded-3 h-100">
                    <h6 className="fw-bold mb-2">Qualifications</h6>
                    <ul className="small ps-3 mb-0">
                      {(selectedJob.qualifications || []).map((q, i) => (
                        <li key={i} className="mb-1">
                          {q}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
