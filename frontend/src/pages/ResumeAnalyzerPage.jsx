import { useEffect, useState } from 'react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useToast } from '../context/ToastContext'
import api, { extractErrorMessage } from '../services/api'

export default function ResumeAnalyzerPage() {
  const { showToast } = useToast()
  const [resumes, setResumes] = useState([])
  const [selectedResume, setSelectedResume] = useState(null)
  const [analyses, setAnalyses] = useState([])
  const [file, setFile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState('')
  const [showHistory, setShowHistory] = useState(false)

  const fetchResumes = async () => {
    setLoading(true)
    try {
      const res = await api.get('/resumes')
      setResumes(res.data)
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to fetch resumes.'))
    } finally {
      setLoading(false)
    }
  }

  const selectResume = async (resume) => {
    setSelectedResume(resume)
    try {
      const res = await api.get(`/resumes/${resume.id}/analyses`)
      setAnalyses(res.data)
    } catch {
      setAnalyses([])
    }
  }

  useEffect(() => {
    fetchResumes()
  }, [])

  const handleUpload = async (e) => {
    e.preventDefault()
    if (!file) {
      showToast('Please choose a PDF file first.', 'warning')
      return
    }
    setUploading(true)
    setError('')
    const formData = new FormData()
    formData.append('file', file)
    try {
      const res = await api.post('/resumes/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      showToast('Resume PDF uploaded and parsed!', 'success')
      setFile(null)
      e.target.reset()
      setResumes((prev) => [res.data, ...prev])
      selectResume(res.data)
    } catch (err) {
      const msg = extractErrorMessage(err, 'Resume upload failed.')
      setError(msg)
      showToast(msg, 'danger')
    } finally {
      setUploading(false)
    }
  }

  const handleAnalyze = async (resumeId) => {
    setAnalyzing(true)
    setError('')
    try {
      const res = await api.post(`/resumes/${resumeId}/analyze`)
      showToast('AI Resume Report generated!', 'success')
      setAnalyses((prev) => [res.data, ...prev])
      // Refresh resume record to reflect updated skills/education/projects
      const updated = await api.get(`/resumes/${resumeId}`)
      setSelectedResume(updated.data)
      setResumes((prev) => prev.map((r) => (r.id === resumeId ? updated.data : r)))
    } catch (err) {
      const msg = extractErrorMessage(err, 'AI Resume Analysis failed.')
      setError(msg)
      showToast(msg, 'danger')
    } finally {
      setAnalyzing(false)
    }
  }

  const handleDelete = async (resumeId) => {
    try {
      await api.delete(`/resumes/${resumeId}`)
      showToast('Resume deleted.', 'success')
      const remaining = resumes.filter((r) => r.id !== resumeId)
      setResumes(remaining)
      if (selectedResume?.id === resumeId) {
        setSelectedResume(remaining[0] || null)
        if (remaining[0]) {
          selectResume(remaining[0])
        } else {
          setAnalyses([])
        }
      }
    } catch (err) {
      showToast(extractErrorMessage(err, 'Could not delete resume.'), 'danger')
    }
  }

  const latestReport = analyses[0]

  return (
    <div className="d-flex flex-column gap-4">
      <div>
        <h3 className="fw-bold mb-1">AI Resume Analyzer</h3>
        <p className="text-muted mb-0">
          Upload your PDF resume to extract technical skills, education, projects, and generate an AI report.
        </p>
      </div>

      {error && (
        <div className="alert alert-danger py-2 small mb-0">
          <i className="bi bi-exclamation-triangle me-2" />
          {error}
        </div>
      )}

      <div className="row g-4">
        <div className="col-lg-4">
          <div className="saas-card p-4 mb-4">
            <h5 className="fw-bold mb-3">Upload Resume (PDF)</h5>
            <form onSubmit={handleUpload}>
              <div className="mb-3">
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="form-control"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  required
                />
                <div className="form-text">Text-based PDF up to 10 MB.</div>
              </div>
              <button type="submit" className="btn btn-navy w-100" disabled={uploading}>
                {uploading ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-2" />
                    Extracting Text...
                  </>
                ) : (
                  <>
                    <i className="bi bi-cloud-arrow-up me-2" />
                    Upload & Parse PDF
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="saas-card p-4">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h6 className="fw-bold mb-0">Past Resumes</h6>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setShowHistory((v) => !v)}
              >
                <i className="bi bi-clock-history me-1" />
                History ({resumes.length})
              </button>
            </div>
            {showHistory && (
              loading ? (
              <LoadingSpinner size="sm" text="Loading resumes..." />
            ) : resumes.length === 0 ? (
              <p className="text-muted small mb-0">No resumes uploaded yet.</p>
            ) : (
              <div className="list-group list-group-flush">
                {resumes.map((r) => (
                  <div
                    key={r.id}
                    className={`list-group-item list-group-item-action rounded-3 mb-2 border ${
                      selectedResume?.id === r.id ? 'border-primary bg-light' : ''
                    }`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => selectResume(r)}
                  >
                    <div className="d-flex justify-content-between align-items-start gap-2">
                      <div className="overflow-hidden">
                        <div className="fw-semibold small text-truncate">{r.filename}</div>
                        <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                          {r.parsed_skills?.length || 0} skills • {r.experience_years || 0} yrs detected
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger border-0"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDelete(r.id)
                        }}
                        title="Delete resume"
                      >
                        <i className="bi bi-trash" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
            )}
          </div>
        </div>

        <div className="col-lg-8">
          {!selectedResume ? (
            <div className="saas-card p-5 text-center text-muted">
              <i className="bi bi-file-earmark-text fs-1 d-block mb-2 opacity-50" />
              Upload or select a resume to view extracted data and run AI analysis.
            </div>
          ) : (
            <div className="d-flex flex-column gap-4">
              <div className="saas-card p-4">
                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                  <div>
                    <h5 className="fw-bold mb-0">{selectedResume.filename}</h5>
                    <small className="text-muted">
                      Uploaded {new Date(selectedResume.created_at).toLocaleString()}
                    </small>
                  </div>
                  <button
                    className="btn btn-purple"
                    onClick={() => handleAnalyze(selectedResume.id)}
                    disabled={analyzing}
                  >
                    {analyzing ? (
                      <>
                        <span className="spinner-border spinner-border-sm me-2" />
                        Generating AI Report...
                      </>
                    ) : (
                      <>
                        <i className="bi bi-stars me-2" />
                        Run AI Resume Analysis
                      </>
                    )}
                  </button>
                </div>

                <div className="mb-3">
                  <div className="fw-semibold small text-muted mb-2">Detected Technical Skills</div>
                  {selectedResume.parsed_skills?.length ? (
                    selectedResume.parsed_skills.map((s) => (
                      <span key={s} className="skill-chip badge-navy-soft">
                        {s}
                      </span>
                    ))
                  ) : (
                    <span className="text-muted small">No standard technical keywords detected yet.</span>
                  )}
                </div>

                <details className="mt-2">
                  <summary className="small fw-semibold text-primary" style={{ cursor: 'pointer' }}>
                    View Extracted Raw Resume Text
                  </summary>
                  <pre
                    className="mt-2 p-3 bg-light rounded-3 small text-wrap"
                    style={{ maxHeight: 220, overflowY: 'auto' }}
                  >
                    {selectedResume.raw_text}
                  </pre>
                </details>
              </div>

              {latestReport && (
                <div className="saas-card p-4">
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                    <div>
                      <h5 className="fw-bold mb-0">AI Resume Intelligence Report</h5>
                      <small className="text-muted">Generated {new Date(latestReport.created_at).toLocaleDateString()}</small>
                    </div>
                    <div className="text-end">
                      <span className="badge badge-purple-soft fs-6 px-3 py-2 rounded-pill">
                        Quality Score: {latestReport.overall_quality_score}/100
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-3 bg-light mb-4">
                    <div className="fw-semibold small mb-1">Executive Summary</div>
                    <p className="mb-0 small">{latestReport.summary}</p>
                  </div>

                  <div className="row g-3 mb-4">
                    <div className="col-md-6">
                      <div className="p-3 border rounded-3 h-100">
                        <h6 className="fw-bold text-success mb-2">
                          <i className="bi bi-check-circle me-2" />
                          Strengths
                        </h6>
                        <ul className="small mb-0 ps-3">
                          {latestReport.strengths.map((item, idx) => (
                            <li key={idx} className="mb-1">
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <div className="col-md-6">
                      <div className="p-3 border rounded-3 h-100">
                        <h6 className="fw-bold text-danger mb-2">
                          <i className="bi bi-exclamation-circle me-2" />
                          Weaknesses & Gaps
                        </h6>
                        <ul className="small mb-0 ps-3">
                          {latestReport.weaknesses.map((item, idx) => (
                            <li key={idx} className="mb-1">
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>

                  <div className="row g-3 mb-4">
                    <div className="col-md-6">
                      <h6 className="fw-bold small text-uppercase text-muted">Education</h6>
                      <ul className="small ps-3 mb-0">
                        {(latestReport.education || []).length ? (
                          latestReport.education.map((edu, idx) => <li key={idx}>{edu}</li>)
                        ) : (
                          <li className="text-muted">None extracted</li>
                        )}
                      </ul>
                    </div>
                    <div className="col-md-6">
                      <h6 className="fw-bold small text-uppercase text-muted">Projects</h6>
                      <ul className="small ps-3 mb-0">
                        {(latestReport.projects || []).length ? (
                          latestReport.projects.map((proj, idx) => <li key={idx}>{proj}</li>)
                        ) : (
                          <li className="text-muted">None extracted</li>
                        )}
                      </ul>
                    </div>
                  </div>

                  <div className="p-3 rounded-3" style={{ backgroundColor: '#f5f2ff' }}>
                    <h6 className="fw-bold mb-2" style={{ color: '#5835e8' }}>
                      <i className="bi bi-lightbulb me-2" />
                      Actionable Improvements & Learning Resources
                    </h6>
                    <ul className="small mb-0 ps-3">
                      {latestReport.improvements.map((imp, idx) => {
                        if (typeof imp === 'string') {
                          return (
                            <li key={idx} className="mb-1">
                              {imp}
                            </li>
                          )
                        }
                        return (
                          <li key={idx} className="mb-2">
                            <span>{imp.tip}</span>
                            {imp.url && (
                              <>
                                {' '}
                                <a
                                  href={imp.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="fw-semibold text-decoration-none"
                                  style={{ color: '#6c47ff' }}
                                >
                                  [{imp.resource_title || 'Learn More'} ↗]
                                </a>
                              </>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
