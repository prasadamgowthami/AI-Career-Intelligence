import { useEffect, useState } from 'react'
import LoadingSpinner from '../components/LoadingSpinner'
import TargetRoleInput from '../components/TargetRoleInput'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import api, { extractErrorMessage } from '../services/api'
import ResumeUploadButton from '../components/ResumeUploadButton'

export default function SkillGapRoadmapPage() {
  const { user } = useAuth()
  const { showToast } = useToast()

  const [resumes, setResumes] = useState([])
  const [matches, setMatches] = useState([])
  const [roadmaps, setRoadmaps] = useState([])
  const [activeRoadmap, setActiveRoadmap] = useState(null)

  const [targetRole, setTargetRole] = useState('')
  const [experienceLevel, setExperienceLevel] = useState('')
  const [resumeId, setResumeId] = useState('')
  const [skillGapId, setSkillGapId] = useState('')
  const [weeks, setWeeks] = useState(6)

  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [expandedWeek, setExpandedWeek] = useState(null)

  useEffect(() => {
    async function load() {
      setLoading(true)
      try {
        const [rRes, mRes, rmRes] = await Promise.all([
          api.get('/resumes'),
          api.get('/matching'),
          api.get('/roadmap'),
        ])
        setResumes(rRes.data)
        setMatches(mRes.data)
        setRoadmaps(rmRes.data)
      } catch (err) {
        showToast(extractErrorMessage(err, 'Failed to load roadmap data.'), 'danger')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [showToast])

  const handleGenerate = async (e) => {
    e.preventDefault()
    setGenerating(true)
    try {
      const res = await api.post('/roadmap/generate', {
        target_role: targetRole,
        experience_level: experienceLevel,
        resume_id: resumeId ? Number(resumeId) : null,
        skill_gap_id: skillGapId ? Number(skillGapId) : null,
        weeks: Number(weeks),
      })
      showToast('Personalized Learning Roadmap generated!', 'success')
      setRoadmaps((prev) => [res.data, ...prev])
      setActiveRoadmap(res.data)
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to generate roadmap.'), 'danger')
    } finally {
      setGenerating(false)
    }
  }

  const toggleTask = async (taskId) => {
    if (!activeRoadmap) return
    const current = new Set(activeRoadmap.completed_items || [])
    if (current.has(taskId)) {
      current.delete(taskId)
    } else {
      current.add(taskId)
    }
    const updatedList = Array.from(current)
    try {
      const res = await api.patch(`/roadmap/${activeRoadmap.id}/progress`, {
        completed_items: updatedList,
      })
      setActiveRoadmap(res.data)
      setRoadmaps((prev) => prev.map((r) => (r.id === res.data.id ? res.data : r)))
    } catch (err) {
      showToast(extractErrorMessage(err, 'Could not update progress.'), 'danger')
    }
  }

  if (loading) return <LoadingSpinner text="Loading Skill Gap & Career Roadmap..." />

  return (
    <div className="d-flex flex-column gap-4">
      <div>
        <h3 className="fw-bold mb-1">AI Skill Gap & Personalized Career Roadmap</h3>
        <p className="text-muted mb-0">
          Turn missing technical skills and mock interview performance into weekly learning goals and portfolio projects.
        </p>
      </div>

      <div className="saas-card p-4">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <h5 className="fw-bold mb-0">Generate Personalized Roadmap</h5>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            onClick={() => setShowHistory((v) => !v)}
          >
            <i className="bi bi-clock-history me-1" />
            History ({roadmaps.length})
          </button>
        </div>
        {showHistory && (
          <div className="mb-3 p-3 rounded-3 bg-light border">
            {roadmaps.length === 0 ? (
              <div className="text-muted small">No saved roadmaps yet.</div>
            ) : (
              <div className="d-flex flex-wrap gap-2">
                {roadmaps.map((rm) => (
                  <button
                    key={rm.id}
                    type="button"
                    className={`btn btn-sm ${
                      activeRoadmap?.id === rm.id ? 'btn-primary' : 'btn-outline-primary'
                    }`}
                    onClick={() => {
                      setActiveRoadmap(rm)
                      setExpandedWeek(null)
                      setShowHistory(false)
                    }}
                  >
                    {rm.target_role} ({rm.progress_percentage}%)
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <form onSubmit={handleGenerate} className="row g-3">
          <div className="col-md-4">
            <label className="form-label small fw-semibold">Target Role</label>
            <TargetRoleInput
              value={targetRole}
              onChange={(val) => setTargetRole(val)}
              required
            />
          </div>
          <div className="col-md-2">
            <label className="form-label small fw-semibold">Experience Level</label>
            <select
              className="form-select"
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value)}
              required
            >
              <option value="">-- Select Level --</option>
              <option value="Entry Level">Entry Level</option>
              <option value="Junior (1-2 yrs)">Junior (1-2 yrs)</option>
              <option value="Mid-Level (3-5 yrs)">Mid-Level (3-5 yrs)</option>
              <option value="Senior (5+ yrs)">Senior (5+ yrs)</option>
            </select>
          </div>
          <div className="col-md-2">
            <div className="d-flex justify-content-between align-items-center mb-1">
              <label className="form-label small fw-semibold mb-0">Resume Context</label>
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
            >
              <option value="">Latest Resume</option>
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.filename}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-2">
            <label className="form-label small fw-semibold">Skill Gap Report</label>
            <select
              className="form-select"
              value={skillGapId}
              onChange={(e) => setSkillGapId(e.target.value)}
            >
              <option value="">Latest Match</option>
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  Match #{m.id} ({m.overall_score}%)
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-1">
            <label className="form-label small fw-semibold">Weeks</label>
            <input
              type="number"
              className="form-control"
              min={2}
              max={16}
              value={weeks}
              onChange={(e) => setWeeks(e.target.value)}
            />
          </div>
          <div className="col-md-1 d-flex align-items-end">
            <button type="submit" className="btn btn-purple w-100" disabled={generating}>
              {generating ? '...' : 'Build'}
            </button>
          </div>
        </form>
      </div>

      {!activeRoadmap ? (
        <div className="saas-card p-5 text-center text-muted">
          <i className="bi bi-signpost-split fs-1 d-block mb-2 opacity-50" />
          Generate your first AI learning roadmap above to get weekly milestones and hands-on projects.
        </div>
      ) : (
        <>
          <div className="saas-card p-4">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
              <div>
                <h4 className="fw-bold mb-0">{activeRoadmap.target_role} Roadmap</h4>
                <small className="text-muted">
                  Level: {activeRoadmap.experience_level}
                </small>
              </div>
              <div className="text-end" style={{ minWidth: 220 }}>
                <div className="d-flex justify-content-between small fw-semibold mb-1">
                  <span>Roadmap Progress</span>
                  <span style={{ color: '#6c47ff' }}>{activeRoadmap.progress_percentage}%</span>
                </div>
                <div className="progress" style={{ height: 10 }}>
                  <div
                    className="progress-bar"
                    style={{
                      width: `${activeRoadmap.progress_percentage}%`,
                      background: 'linear-gradient(90deg, #0f2544, #6c47ff)',
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="row g-3">
              <div className="col-md-6">
                <div className="small fw-semibold text-muted mb-1">Current Skills</div>
                {(activeRoadmap.current_skills || []).length ? (
                  activeRoadmap.current_skills.map((s) => (
                    <span key={s} className="skill-chip skill-chip-match">
                      {s}
                    </span>
                  ))
                ) : (
                  <span className="text-muted small">None listed</span>
                )}
              </div>
              <div className="col-md-6">
                <div className="small fw-semibold text-muted mb-1">Target Gap Skills</div>
                {(activeRoadmap.missing_skills || []).length ? (
                  activeRoadmap.missing_skills.map((s) => (
                    <span key={s} className="skill-chip skill-chip-missing">
                      {s}
                    </span>
                  ))
                ) : (
                  <span className="text-muted small">General role mastery</span>
                )}
              </div>
            </div>
          </div>

          <div className="row g-4">
            <div className="col-lg-8">
              <div className="d-flex flex-column gap-2">
                {(activeRoadmap.weekly_goals || []).map((week) => {
                  const isOpen = expandedWeek === week.week
                  return (
                  <div key={week.week} className="saas-card p-3">
                    <button
                      type="button"
                      className="btn btn-link text-decoration-none text-dark w-100 p-0 d-flex flex-wrap justify-content-between align-items-center gap-2 text-start"
                      onClick={() => setExpandedWeek(isOpen ? null : week.week)}
                    >
                      <h6 className="fw-bold mb-0">
                        <span className="badge badge-navy-soft me-2">Week {week.week}</span>
                        {week.title}
                      </h6>
                      <div className="d-flex align-items-center gap-2">
                        <span className="badge badge-purple-soft">~{week.estimated_hours} hrs</span>
                        <i className={`bi ${isOpen ? 'bi-chevron-up' : 'bi-chevron-down'} text-muted`} />
                      </div>
                    </button>

                    {isOpen && (
                      <div className="mt-3 pt-3 border-top">
                        {week.focus_skills?.length > 0 && (
                          <div className="mb-3">
                            {week.focus_skills.map((sk) => (
                              <span key={sk} className="badge bg-light text-dark border me-1">
                                {sk}
                              </span>
                            ))}
                          </div>
                        )}

                    <div className="d-flex flex-column gap-2">
                      {(week.tasks || []).map((task) => {
                        const checked = (activeRoadmap.completed_items || []).includes(task.id)
                        return (
                          <label
                            key={task.id}
                            className={`d-flex align-items-start gap-2 p-2 rounded-3 border ${
                              checked ? 'bg-success-subtle border-success-subtle' : 'bg-light'
                            }`}
                            style={{ cursor: 'pointer' }}
                          >
                            <input
                              type="checkbox"
                              className="form-check-input mt-1"
                              checked={checked}
                              onChange={() => toggleTask(task.id)}
                            />
                            <div>
                              <div className={`small fw-semibold ${checked ? 'text-decoration-line-through text-muted' : ''}`}>
                                {task.label}
                              </div>
                              {task.resource_hint && (
                                <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                                  Resource: {task.resource_hint}
                                </div>
                              )}
                            </div>
                          </label>
                        )
                      })}
                    </div>
                      </div>
                    )}
                  </div>
                  )
                })}
              </div>
            </div>

            <div className="col-lg-4">
              <div className="saas-card p-4">
                <h5 className="fw-bold mb-3">
                  <i className="bi bi-kanban me-2" style={{ color: '#6c47ff' }} />
                  Recommended Projects
                </h5>
                <div className="d-flex flex-column gap-3">
                  {(activeRoadmap.project_suggestions || []).map((proj, idx) => (
                    <div key={idx} className="p-3 border rounded-3">
                      <div className="d-flex justify-content-between align-items-start gap-2 mb-1">
                        <h6 className="fw-bold mb-0">{proj.title}</h6>
                        <span className="badge badge-purple-soft">{proj.difficulty}</span>
                      </div>
                      <p className="small text-muted mb-2">{proj.description}</p>
                      <div className="mb-2">
                        {(proj.skills_covered || []).map((s) => (
                          <span key={s} className="badge bg-light text-dark border me-1 mb-1">
                            {s}
                          </span>
                        ))}
                      </div>
                      {proj.deliverable && (
                        <div className="small fw-semibold text-primary">
                          Deliverable: {proj.deliverable}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {roadmaps.length > 1 && (
                <div className="saas-card p-4 mt-4">
                  <h6 className="fw-bold mb-2">Saved Roadmaps</h6>
                  <div className="d-flex flex-column gap-2">
                    {roadmaps.map((rm) => (
                      <button
                        key={rm.id}
                        className={`btn btn-sm text-start ${
                          activeRoadmap.id === rm.id ? 'btn-navy' : 'btn-outline-secondary'
                        }`}
                        onClick={() => setActiveRoadmap(rm)}
                      >
                        {rm.target_role} ({rm.progress_percentage}%)
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
