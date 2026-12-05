import { useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import LoadingSpinner from '../components/LoadingSpinner'
import { useToast } from '../context/ToastContext'
import api, { extractErrorMessage } from '../services/api'
import ResumeUploadButton from '../components/ResumeUploadButton'

export default function MatcherPage() {
  const { showToast } = useToast()
  const [resumes, setResumes] = useState([])
  const [jobs, setJobs] = useState([])
  const [matches, setMatches] = useState([])
  const [selectedResumeId, setSelectedResumeId] = useState('')
  const [selectedJobId, setSelectedJobId] = useState('')
  const [activeMatch, setActiveMatch] = useState(null)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [showHistory, setShowHistory] = useState(false)

  useEffect(() => {
    async function load() {
      setLoading(true)
      try {
        const [rRes, jRes, mRes] = await Promise.all([
          api.get('/resumes'),
          api.get('/jobs'),
          api.get('/matching'),
        ])
        setResumes(rRes.data)
        setJobs(jRes.data)
        setMatches(mRes.data)
      } catch (err) {
        showToast(extractErrorMessage(err, 'Failed to load matching workspace.'), 'danger')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [showToast])

  const handleCompare = async (e) => {
    e.preventDefault()
    if (!selectedResumeId || !selectedJobId) {
      showToast('Select both a resume and a job description.', 'warning')
      return
    }
    setRunning(true)
    try {
      const res = await api.post('/matching/compare', {
        resume_id: Number(selectedResumeId),
        job_description_id: Number(selectedJobId),
      })
      showToast(`Compatibility calculated: ${res.data.overall_score}%`, 'success')
      setMatches((prev) => [res.data, ...prev])
      setActiveMatch(res.data)
    } catch (err) {
      showToast(extractErrorMessage(err, 'Comparison failed.'), 'danger')
    } finally {
      setRunning(false)
    }
  }

  if (loading) return <LoadingSpinner text="Loading Resume-JD Matcher..." />

  const componentChartData = activeMatch
    ? [
        { name: 'Exact Skills (55%)', score: activeMatch.exact_match_score },
        { name: 'Semantic Fit (25%)', score: activeMatch.semantic_match_score },
        { name: 'Experience (20%)', score: activeMatch.experience_match_score },
      ]
    : []

  const skillPieData = activeMatch
    ? [
        { name: 'Matched', value: activeMatch.matching_skills.length, color: '#198754' },
        { name: 'Partial', value: activeMatch.partial_skills.length, color: '#f59e0b' },
        { name: 'Missing', value: activeMatch.missing_skills.length, color: '#dc3545' },
      ].filter((d) => d.value > 0)
    : []

  return (
    <div className="d-flex flex-column gap-4">
      <div>
        <h3 className="fw-bold mb-1">Resume–Job Description Matcher</h3>
        <p className="text-muted mb-0">
          Transparent deterministic scoring combining exact technical skill match, embedding similarity, and experience alignment.
        </p>
      </div>

      <div className="saas-card p-4">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <h6 className="fw-bold mb-0">Compare Resume &amp; Job Description</h6>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            onClick={() => setShowHistory((v) => !v)}
          >
            <i className="bi bi-clock-history me-1" />
            History ({matches.length})
          </button>
        </div>
        {showHistory && (
          <div className="mb-3 p-3 rounded-3 bg-light border">
            {matches.length === 0 ? (
              <div className="text-muted small">No past matches yet.</div>
            ) : (
              <div className="d-flex flex-wrap gap-2">
                {matches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`btn btn-sm ${
                      activeMatch?.id === m.id ? 'btn-primary' : 'btn-outline-primary'
                    }`}
                    onClick={() => {
                      setActiveMatch(m)
                      setShowHistory(false)
                    }}
                  >
                    Match #{m.id} ({Math.round(m.overall_score || 0)}%)
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <form onSubmit={handleCompare} className="row g-3 align-items-end">
          <div className="col-md-5">
            <div className="d-flex justify-content-between align-items-center mb-1">
              <label className="form-label small fw-semibold mb-0">Select Resume</label>
              <ResumeUploadButton
                onUploaded={(newResume) => {
                  setResumes((prev) => [newResume, ...prev])
                  setSelectedResumeId(String(newResume.id))
                }}
              />
            </div>
            <select
              className="form-select"
              value={selectedResumeId}
              onChange={(e) => setSelectedResumeId(e.target.value)}
              required
            >
              <option value="">-- Choose uploaded resume --</option>
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.filename} ({r.parsed_skills?.length || 0} skills)
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-5">
            <label className="form-label small fw-semibold">Select Job Description</label>
            <select
              className="form-select"
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              required
            >
              <option value="">-- Choose analyzed job --</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} {j.company ? `(${j.company})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-2">
            <button type="submit" className="btn btn-purple w-100" disabled={running}>
              {running ? 'Scoring...' : 'Compare Now'}
            </button>
          </div>
        </form>
      </div>

      {!activeMatch ? (
        <div className="saas-card p-5 text-center text-muted">
          <i className="bi bi-intersect fs-1 d-block mb-2 opacity-50" />
          Select a resume and job description above to generate a transparent compatibility score.
        </div>
      ) : (
        <>
          <div className="row g-4">
            <div className="col-lg-4">
              <div className="saas-card p-4 h-100 d-flex flex-column justify-content-between">
                <div>
                  <div className="text-muted small fw-semibold text-uppercase">
                    Overall Compatibility Score
                  </div>
                  <div className="display-4 fw-bold my-2" style={{ color: '#6c47ff' }}>
                    {activeMatch.overall_score}%
                  </div>
                  <div className="progress mb-3" style={{ height: 10 }}>
                    <div
                      className="progress-bar"
                      style={{
                        width: `${activeMatch.overall_score}%`,
                        background: 'linear-gradient(90deg, #0f2544, #6c47ff)',
                      }}
                    />
                  </div>
                </div>
                <div className="p-3 bg-light rounded-3 small">
                  <div className="fw-semibold mb-1">Transparent Scoring Formula</div>
                  <code className="d-block text-dark" style={{ fontSize: '0.78rem' }}>
                    {activeMatch.score_breakdown?.formula}
                  </code>
                </div>
              </div>
            </div>

            <div className="col-lg-4">
              <div className="saas-card p-4 h-100">
                <h6 className="fw-bold mb-3">Score Breakdown (%)</h6>
                <div style={{ width: '100%', height: 210 }}>
                  <ResponsiveContainer>
                    <BarChart data={componentChartData} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis type="number" domain={[0, 100]} />
                      <YAxis dataKey="name" type="category" width={125} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="score" fill="#0f2544" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="col-lg-4">
              <div className="saas-card p-4 h-100">
                <h6 className="fw-bold mb-3">Skill Coverage Split</h6>
                {skillPieData.length === 0 ? (
                  <p className="text-muted small">No target skills detected in JD.</p>
                ) : (
                  <div style={{ width: '100%', height: 210 }}>
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie
                          data={skillPieData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={45}
                          outerRadius={75}
                          paddingAngle={4}
                        >
                          {skillPieData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="row g-4">
            <div className="col-md-4">
              <div className="saas-card p-4 h-100">
                <h6 className="fw-bold text-success mb-3">
                  <i className="bi bi-check-circle-fill me-2" />
                  Matching Skills ({activeMatch.matching_skills.length})
                </h6>
                {activeMatch.matching_skills.length === 0 ? (
                  <p className="text-muted small mb-0">No exact skill matches found.</p>
                ) : (
                  activeMatch.matching_skills.map((s) => (
                    <span key={s} className="skill-chip skill-chip-match">
                      {s}
                    </span>
                  ))
                )}
              </div>
            </div>

            <div className="col-md-4">
              <div className="saas-card p-4 h-100">
                <h6 className="fw-bold text-warning-emphasis mb-3">
                  <i className="bi bi-arrow-left-right me-2" />
                  Partially Matching ({activeMatch.partial_skills.length})
                </h6>
                {activeMatch.partial_skills.length === 0 ? (
                  <p className="text-muted small mb-0">No partial matches identified.</p>
                ) : (
                  <div className="d-flex flex-column gap-2">
                    {activeMatch.partial_skills.map((p, idx) => (
                      <div key={idx} className="p-2 rounded-3 bg-light small">
                        <div className="fw-semibold">
                          {p.skill} ↔ {p.matched_with} ({p.similarity}%)
                        </div>
                        <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                          {p.reason}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="col-md-4">
              <div className="saas-card p-4 h-100">
                <h6 className="fw-bold text-danger mb-3">
                  <i className="bi bi-x-circle-fill me-2" />
                  Missing Skills ({activeMatch.missing_skills.length})
                </h6>
                {activeMatch.missing_skills.length === 0 ? (
                  <p className="text-success small mb-0">Zero missing target skills!</p>
                ) : (
                  activeMatch.missing_skills.map((s) => (
                    <span key={s} className="skill-chip skill-chip-missing">
                      {s}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="saas-card p-4">
            <h6 className="fw-bold mb-2">Actionable Recommendations</h6>
            <ul className="small mb-0 ps-3">
              {activeMatch.recommendations.map((rec, idx) => (
                <li key={idx} className="mb-1">
                  {rec}
                </li>
              ))}
            </ul>
          </div>

          {matches.length > 1 && (
            <div className="saas-card p-4">
              <h6 className="fw-bold mb-3">Previous Match Comparisons</h6>
              <div className="d-flex flex-wrap gap-2">
                {matches.map((m) => (
                  <button
                    key={m.id}
                    className={`btn btn-sm ${
                      activeMatch.id === m.id ? 'btn-navy' : 'btn-outline-secondary'
                    }`}
                    onClick={() => setActiveMatch(m)}
                  >
                    Match #{m.id} — {m.overall_score}%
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
