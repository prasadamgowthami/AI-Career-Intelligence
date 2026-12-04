import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import LoadingSpinner from '../components/LoadingSpinner'
import api, { extractErrorMessage } from '../services/api'

export default function DashboardPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadDashboard = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.get('/dashboard/overview')
      setData(res.data)
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load dashboard overview.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDashboard()
  }, [])

  if (loading) return <LoadingSpinner text="Loading Career Intelligence Dashboard..." />

  if (error) {
    return (
      <div className="alert alert-danger d-flex align-items-center justify-content-between">
        <span>{error}</span>
        <button className="btn btn-sm btn-outline-danger" onClick={loadDashboard}>
          Retry
        </button>
      </div>
    )
  }

  const m = data.metrics
  const llm = data.llm_status

  const kpis = [
    {
      label: 'Resumes Analyzed',
      value: m.total_resumes_analyzed,
      sub: `${m.total_resumes_uploaded} uploaded total`,
      icon: 'bi-file-earmark-check',
      bg: '#e8eef7',
      color: '#0f2544',
    },
    {
      label: 'Avg. Job Match Score',
      value: `${m.average_match_score}%`,
      sub: 'Transparent skill + semantic score',
      icon: 'bi-bullseye',
      bg: '#efeaff',
      color: '#6c47ff',
    },
    {
      label: 'Skills Identified',
      value: m.skills_identified_count,
      sub: 'Across uploaded resumes',
      icon: 'bi-code-square',
      bg: '#e7f8ef',
      color: '#137333',
    },
    {
      label: 'Interviews Completed',
      value: m.interviews_completed,
      sub: m.average_interview_score > 0 ? `Avg score ${m.average_interview_score}/10` : 'Start practicing',
      icon: 'bi-mic-fill',
      bg: '#fff6e5',
      color: '#b26a00',
    },
  ]

  return (
    <div className="d-flex flex-column gap-4">
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
        <div>
          <h3 className="fw-bold mb-1">Career Intelligence Overview</h3>
          <p className="text-muted mb-0">
            Track resume readiness, skill compatibility, mock interviews, and learning progress.
          </p>
        </div>
        <div className="d-flex align-items-center gap-2">
          <span
            className={`badge px-3 py-2 rounded-pill ${
              llm?.configured ? 'bg-success-subtle text-success' : 'bg-warning-subtle text-warning-emphasis'
            }`}
          >
            <i className={`bi ${llm?.configured ? 'bi-check-circle-fill' : 'bi-exclamation-circle-fill'} me-1`} />
            {llm?.configured ? 'Online' : 'Offline'}
          </span>
          <button className="btn btn-outline-secondary btn-sm" onClick={loadDashboard}>
            <i className="bi bi-arrow-clockwise me-1" />
            Refresh
          </button>
        </div>
      </div>

      {!llm?.configured && (
        <div className="alert alert-warning border-0 shadow-sm mb-0">
          <div className="fw-semibold mb-1">
            <i className="bi bi-key me-2" />
            LLM API Credentials Required for Live AI Generation
          </div>
          <div className="small">
            Configure <code>HF_API_TOKEN</code> (Hugging Face) or <code>OPENAI_API_KEY</code> in{' '}
            <code>backend/.env</code> to enable live AI Resume Analysis, JD Parsing, RAG Chat answers,
            Mock Interviews, and LangGraph Multi-Agent Reports. Deterministic Resume-JD matching works immediately.
          </div>
        </div>
      )}

      {/* KPI Row */}
      <div className="row g-3">
        {kpis.map((kpi) => (
          <div className="col-sm-6 col-xl-3" key={kpi.label}>
            <div className="saas-card saas-card-hover p-3 h-100">
              <div className="d-flex align-items-start justify-content-between">
                <div>
                  <div className="text-muted small fw-medium mb-1">{kpi.label}</div>
                  <div className="fs-2 fw-bold lh-1 mb-2" style={{ color: '#0f2544' }}>
                    {kpi.value}
                  </div>
                  <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                    {kpi.sub}
                  </div>
                </div>
                <div className="kpi-icon-box" style={{ backgroundColor: kpi.bg, color: kpi.color }}>
                  <i className={`bi ${kpi.icon}`} />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Charts + Career Progress */}
      <div className="row g-4">
        <div className="col-lg-7">
          <div className="saas-card p-4 h-100">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <div>
                <h5 className="fw-bold mb-0">Compatibility Score Trend</h5>
                <small className="text-muted">Recent Resume-to-JD match evaluations</small>
              </div>
              <Link to="/matcher" className="btn btn-sm btn-outline-primary">
                Run New Match
              </Link>
            </div>
            {data.match_trend.length === 0 ? (
              <div className="text-center py-5 text-muted">
                <i className="bi bi-graph-up fs-1 d-block mb-2 opacity-50" />
                No Resume-JD matches recorded yet. Upload a resume and compare it with a job description!
              </div>
            ) : (
              <div style={{ width: '100%', height: 260 }}>
                <ResponsiveContainer>
                  <AreaChart data={data.match_trend}>
                    <defs>
                      <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#6c47ff" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#6c47ff" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f2" />
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Area
                      type="monotone"
                      dataKey="score"
                      name="Overall Match %"
                      stroke="#6c47ff"
                      strokeWidth={3}
                      fillOpacity={1}
                      fill="url(#scoreGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        <div className="col-lg-5">
          <div className="saas-card p-4 h-100">
            <div className="d-flex align-items-center justify-content-between mb-2">
              <h5 className="fw-bold mb-0">Career Preparation Progress</h5>
              <span className="badge badge-purple-soft rounded-pill px-3 py-1">
                {m.career_prep_progress}% Ready
              </span>
            </div>
            <div className="progress mb-3" style={{ height: 10 }}>
              <div
                className="progress-bar"
                role="progressbar"
                style={{
                  width: `${m.career_prep_progress}%`,
                  background: 'linear-gradient(90deg, #0f2544, #6c47ff)',
                }}
              />
            </div>

            <div className="d-flex flex-column gap-2 mb-3">
              {data.milestones.map((ms) => (
                <div
                  key={ms.key}
                  className="d-flex align-items-center justify-content-between p-2 rounded-3 bg-light"
                >
                  <div className="d-flex align-items-center gap-2">
                    <i
                      className={`bi ${
                        ms.done ? 'bi-check-circle-fill text-success' : 'bi-circle text-muted'
                      }`}
                    />
                    <span className={`small ${ms.done ? 'fw-semibold' : 'text-muted'}`}>
                      {ms.label}
                    </span>
                  </div>
                  <span className="badge bg-white text-dark border small">+{ms.weight}%</span>
                </div>
              ))}
            </div>

            <div className="d-flex align-items-center justify-content-between pt-2 border-top">
              <span className="small text-muted">Active Roadmap Completion</span>
              <span className="fw-bold small" style={{ color: '#6c47ff' }}>
                {m.roadmap_progress}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Skills + Recent Activity */}
      <div className="row g-4">
        <div className="col-lg-6">
          <div className="saas-card p-4 h-100">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold mb-0">Identified Technical Skills</h5>
              <Link to="/resume-analyzer" className="small fw-semibold text-decoration-none">
                Upload Resume →
              </Link>
            </div>
            {data.skills_identified.length === 0 ? (
              <p className="text-muted small mb-0">
                Upload a PDF resume to automatically extract your technical skills inventory.
              </p>
            ) : (
              <div>
                {data.skills_identified.map((skill) => (
                  <span key={skill} className="skill-chip badge-navy-soft">
                    {skill}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="col-lg-6">
          <div className="saas-card p-4 h-100">
            <h5 className="fw-bold mb-3">Recent Activity</h5>
            {data.recent_activities.length === 0 ? (
              <div className="text-muted small">
                No activities yet. Start with{' '}
                <Link to="/resume-analyzer">Resume Analyzer</Link> or{' '}
                <Link to="/rag-chat">RAG PDF Chatbot</Link>.
              </div>
            ) : (
              <div className="list-group list-group-flush">
                {data.recent_activities.map((act, idx) => (
                  <div key={idx} className="list-group-item px-0 py-2 border-bottom">
                    <div className="d-flex justify-content-between align-items-start">
                      <div>
                        <div className="fw-semibold small">{act.title}</div>
                        <div className="text-muted" style={{ fontSize: '0.8rem' }}>
                          {act.detail}
                        </div>
                      </div>
                      <small className="text-muted" style={{ fontSize: '0.72rem' }}>
                        {new Date(act.timestamp).toLocaleDateString()}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
