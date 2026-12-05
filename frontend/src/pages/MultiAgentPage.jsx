import { useEffect, useState } from 'react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useToast } from '../context/ToastContext'
import api, { extractErrorMessage } from '../services/api'
import ResumeUploadButton from '../components/ResumeUploadButton'

export default function MultiAgentPage() {
  const { showToast } = useToast()
  const [resumes, setResumes] = useState([])
  const [jobs, setJobs] = useState([])
  const [reports, setReports] = useState([])
  const [activeReport, setActiveReport] = useState(null)

  const [resumeId, setResumeId] = useState('')
  const [jobId, setJobId] = useState('')
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [showHistory, setShowHistory] = useState(false)

  useEffect(() => {
    async function load() {
      setLoading(true)
      try {
        const [rRes, jRes, repRes] = await Promise.all([
          api.get('/resumes'),
          api.get('/jobs'),
          api.get('/agents/reports'),
        ])
        setResumes(rRes.data)
        setJobs(jRes.data)
        setReports(repRes.data)
      } catch (err) {
        showToast(extractErrorMessage(err, 'Failed to load Multi-Agent workspace.'), 'danger')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [showToast])

  const handleRunWorkflow = async (e) => {
    e.preventDefault()
    if (!resumeId || !jobId) {
      showToast('Select both a resume and a job description.', 'warning')
      return
    }
    setRunning(true)
    try {
      const res = await api.post('/agents/run', {
        resume_id: Number(resumeId),
        job_description_id: Number(jobId),
      })
      showToast('5-Agent Career Workflow completed!', 'success')
      setReports((prev) => [res.data, ...prev])
      setActiveReport(res.data)
    } catch (err) {
      showToast(extractErrorMessage(err, 'Multi-Agent workflow failed.'), 'danger')
    } finally {
      setRunning(false)
    }
  }

  if (loading) return <LoadingSpinner text="Loading Multi-Agent Career Orchestrator..." />

  const rec = activeReport?.career_recommendation_output || {}
  const gap = activeReport?.skill_gap_agent_output || {}
  const iv = activeReport?.interview_agent_output || {}

  return (
    <div className="d-flex flex-column gap-4">
      <div>
        <h3 className="fw-bold mb-1">Multi-Agent Career Intelligence</h3>
        <p className="text-muted mb-0">
          Coordinates 5 specialized AI agents (Resume Analyzer → Job Analyzer → Skill Gap Analyzer →
          Interview Prep → Career Recommendation) into one consolidated strategy report.
        </p>
      </div>

      <div className="saas-card p-4">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <h6 className="fw-bold mb-0">Run 5-Agent Workflow</h6>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            onClick={() => setShowHistory((v) => !v)}
          >
            <i className="bi bi-clock-history me-1" />
            History ({reports.length})
          </button>
        </div>
        {showHistory && (
          <div className="mb-3 p-3 rounded-3 bg-light border">
            {reports.length === 0 ? (
              <div className="text-muted small">No past workflow reports yet.</div>
            ) : (
              <div className="d-flex flex-wrap gap-2">
                {reports.map((rep) => (
                  <button
                    key={rep.id}
                    type="button"
                    className={`btn btn-sm ${
                      activeReport?.id === rep.id ? 'btn-primary' : 'btn-outline-primary'
                    }`}
                    onClick={() => {
                      setActiveReport(rep)
                      setShowHistory(false)
                    }}
                  >
                    Report #{rep.id}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <form onSubmit={handleRunWorkflow} className="row g-3 align-items-end">
          <div className="col-md-5">
            <div className="d-flex justify-content-between align-items-center mb-1">
              <label className="form-label small fw-semibold mb-0">Candidate Resume</label>
              <ResumeUploadButton
                onUploaded={(newResume) => {
                  setResumes((prev) => [newResume, ...prev])
                  setResumeId(String(newResume.id))
                }}
              />
            </div>
            <select
              className="form-select"
              value={resumeId}
              onChange={(e) => setResumeId(e.target.value)}
              required
            >
              <option value="">-- Select Resume --</option>
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.filename}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-5">
            <label className="form-label small fw-semibold">Target Job Description</label>
            <select
              className="form-select"
              value={jobId}
              onChange={(e) => setJobId(e.target.value)}
              required
            >
              <option value="">-- Select Job Description --</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} {j.company ? `(${j.company})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-2">
            <button type="submit" className="btn btn-purple w-100" disabled={running}>
              {running ? (
                <>
                  <span className="spinner-border spinner-border-sm me-1" />
                  Running...
                </>
              ) : (
                'Run 5 Agents'
              )}
            </button>
          </div>
        </form>
      </div>

      {!activeReport ? (
        <div className="saas-card p-5 text-center text-muted">
          <i className="bi bi-diagram-3 fs-1 d-block mb-2 opacity-50" />
          Select a resume and job description to execute the 5-agent career intelligence pipeline.
        </div>
      ) : (
        <>
          {/* Agent Pipeline Execution Trace */}
          <div className="saas-card p-4">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h5 className="fw-bold mb-0">Agent Execution Trace</h5>
              <span className="badge badge-purple-soft px-3 py-2 rounded-pill">
                Verdict: {rec.readiness_verdict || 'Completed'}
              </span>
            </div>
            <div className="row g-2">
              {(activeReport.execution_trace || []).map((step) => (
                <div key={step.step} className="col-md">
                  <div className="p-3 rounded-3 border bg-light h-100">
                    <div className="d-flex align-items-center gap-2 mb-1">
                      <span className="badge badge-navy-soft">Agent {step.step}</span>
                      <i className="bi bi-check-circle-fill text-success small" />
                    </div>
                    <div className="fw-bold small">{step.agent}</div>
                    <div className="text-muted mt-1" style={{ fontSize: '0.76rem' }}>
                      {step.summary}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Executive Recommendation */}
          <div className="saas-card p-4">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <h5 className="fw-bold mb-0">Consolidated Career Strategy Report</h5>
              <span className="badge badge-navy-soft px-3 py-2">
                Transparent Compatibility: {gap.overall_score ?? 'N/A'}%
              </span>
            </div>
            <p className="mb-3">{rec.executive_recommendation}</p>

            <div className="row g-3">
              <div className="col-md-4">
                <div className="p-3 border rounded-3 h-100">
                  <h6 className="fw-bold small text-uppercase text-muted">Days 1–30</h6>
                  <ul className="small ps-3 mb-0">
                    {(rec.action_plan_30_60_90?.days_1_30 || []).map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="col-md-4">
                <div className="p-3 border rounded-3 h-100">
                  <h6 className="fw-bold small text-uppercase text-muted">Days 31–60</h6>
                  <ul className="small ps-3 mb-0">
                    {(rec.action_plan_30_60_90?.days_31_60 || []).map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="col-md-4">
                <div className="p-3 border rounded-3 h-100">
                  <h6 className="fw-bold small text-uppercase text-muted">Days 61–90</h6>
                  <ul className="small ps-3 mb-0">
                    {(rec.action_plan_30_60_90?.days_61_90 || []).map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>

          {/* Interview Prep + Resume Tailoring */}
          <div className="row g-4">
            <div className="col-lg-6">
              <div className="saas-card p-4 h-100">
                <h5 className="fw-bold mb-3">Targeted Technical Interview Questions</h5>
                <div className="d-flex flex-column gap-2">
                  {(iv.likely_technical_questions || []).map((q, idx) => (
                    <div key={idx} className="p-3 bg-light rounded-3">
                      <div className="fw-semibold small">{q.question}</div>
                      <div className="text-muted mt-1" style={{ fontSize: '0.78rem' }}>
                        Why asked: {q.why_asked}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="col-lg-6">
              <div className="saas-card p-4 h-100">
                <h5 className="fw-bold mb-3">Recommended Roles & Tailoring Tips</h5>
                <div className="mb-3">
                  <div className="small fw-semibold text-muted mb-1">Recommended Next Roles</div>
                  {(rec.recommended_next_roles || []).map((r) => (
                    <span key={r} className="skill-chip badge-purple-soft">
                      {r}
                    </span>
                  ))}
                </div>
                <div className="small fw-semibold text-muted mb-1">Resume Tailoring Tips</div>
                <ul className="small ps-3 mb-3">
                  {(rec.resume_tailoring_tips || []).map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
                <div className="small fw-semibold text-muted mb-1">Portfolio Project Ideas</div>
                <ul className="small ps-3 mb-0">
                  {(rec.portfolio_project_ideas || []).map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {reports.length > 1 && (
            <div className="saas-card p-3">
              <div className="d-flex flex-wrap align-items-center gap-2">
                <span className="small fw-semibold text-muted me-2">Past Agent Reports:</span>
                {reports.map((rep) => (
                  <button
                    key={rep.id}
                    className={`btn btn-sm ${
                      activeReport.id === rep.id ? 'btn-navy' : 'btn-outline-secondary'
                    }`}
                    onClick={() => setActiveReport(rep)}
                  >
                    Report #{rep.id} ({new Date(rep.created_at).toLocaleDateString()})
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
