import { useEffect, useRef, useState } from 'react'
import LoadingSpinner from '../components/LoadingSpinner'
import TargetRoleInput from '../components/TargetRoleInput'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import api, { extractErrorMessage } from '../services/api'
import ResumeUploadButton from '../components/ResumeUploadButton'

export default function MockInterviewPage() {
  const { user } = useAuth()
  const { showToast } = useToast()

  const [resumes, setResumes] = useState([])
  const [jobs, setJobs] = useState([])
  const [interviews, setInterviews] = useState([])
  const [activeInterview, setActiveInterview] = useState(null)

  const [form, setForm] = useState({
    target_role: '',
    interview_type: '',
    difficulty: '',
    total_questions: 5,
    resume_id: '',
    job_description_id: '',
  })

  const [answerText, setAnswerText] = useState('')
  const [lastFeedback, setLastFeedback] = useState(null)
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [listening, setListening] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const recognitionRef = useRef(null)

  const speakQuestion = (text) => {
    if (!window.speechSynthesis || !text) {
      showToast('Voice output is not supported in this browser.', 'warning')
      return
    }
    window.speechSynthesis.cancel()
    if (speaking) {
      setSpeaking(false)
      return
    }
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = () => setSpeaking(false)
    setSpeaking(true)
    window.speechSynthesis.speak(utterance)
  }

  const toggleListening = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      showToast('Voice input is not supported in this browser. Try Chrome or Edge.', 'warning')
      return
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop()
      setListening(false)
      return
    }
    const recognition = new SpeechRecognition()
    recognition.lang = 'en-US'
    recognition.interimResults = false
    recognition.continuous = true
    recognition.onresult = (event) => {
      let transcript = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          transcript += event.results[i][0].transcript + ' '
        }
      }
      if (transcript.trim()) {
        setAnswerText((prev) => (prev ? `${prev.trim()} ${transcript.trim()}` : transcript.trim()))
      }
    }
    recognition.onerror = () => setListening(false)
    recognition.onend = () => setListening(false)
    recognitionRef.current = recognition
    recognition.start()
    setListening(true)
  }

  const loadWorkspace = async () => {
    setLoading(true)
    try {
      const [rRes, jRes, iRes] = await Promise.all([
        api.get('/resumes'),
        api.get('/jobs'),
        api.get('/interviews'),
      ])
      setResumes(rRes.data)
      setJobs(jRes.data)
      setInterviews(iRes.data)
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to load interview workspace.'), 'danger')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadWorkspace()
  }, [])

  const handleStart = async (e) => {
    e.preventDefault()
    setStarting(true)
    setLastFeedback(null)
    try {
      const res = await api.post('/interviews/start', {
        target_role: form.target_role,
        interview_type: form.interview_type,
        difficulty: form.difficulty,
        total_questions: Number(form.total_questions),
        resume_id: form.resume_id ? Number(form.resume_id) : null,
        job_description_id: form.job_description_id ? Number(form.job_description_id) : null,
      })
      showToast('Mock interview started! Answer Question 1 below.', 'success')
      setInterviews((prev) => [res.data, ...prev])
      setActiveInterview(res.data)
      setAnswerText('')
    } catch (err) {
      showToast(extractErrorMessage(err, 'Could not start mock interview.'), 'danger')
    } finally {
      setStarting(false)
    }
  }

  const handleSubmitAnswer = async (e) => {
    e.preventDefault()
    if (!activeInterview || !answerText.trim()) return
    setSubmitting(true)
    try {
      const res = await api.post(`/interviews/${activeInterview.id}/answer`, {
        answer: answerText.trim(),
      })
      setLastFeedback(res.data)
      setAnswerText('')
      const updated = await api.get(`/interviews/${activeInterview.id}`)
      setActiveInterview(updated.data)
      setInterviews((prev) => prev.map((iv) => (iv.id === updated.data.id ? updated.data : iv)))
      showToast(`Answer evaluated: ${res.data.score}/10`, 'success')
    } catch (err) {
      showToast(extractErrorMessage(err, 'Answer evaluation failed.'), 'danger')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <LoadingSpinner text="Loading AI Mock Interview Coach..." />

  const currentQuestion =
    activeInterview && activeInterview.status !== 'completed'
      ? activeInterview.questions_plan?.[activeInterview.current_question_index]
      : null

  return (
    <div className="d-flex flex-column gap-4">
      <div>
        <h3 className="fw-bold mb-1">AI Mock Interview Simulator</h3>
        <p className="text-muted mb-0">
          Practice technical, HR, and behavioral interviews tailored to your resume and target job—one question at a time with instant scoring and model answers.
        </p>
      </div>

      <div className="row g-4">
        <div className="col-lg-4">
          <div className="saas-card p-4 mb-4">
            <h5 className="fw-bold mb-3">Start New Interview</h5>
            <form onSubmit={handleStart}>
              <div className="mb-3">
                <label className="form-label small fw-semibold">Target Role</label>
                <TargetRoleInput
                  value={form.target_role}
                  onChange={(val) => setForm((p) => ({ ...p, target_role: val }))}
                  required
                />
              </div>
              <div className="row g-2 mb-3">
                <div className="col-6">
                  <label className="form-label small fw-semibold">Type</label>
                  <select
                    className="form-select"
                    value={form.interview_type}
                    onChange={(e) => setForm((p) => ({ ...p, interview_type: e.target.value }))}
                    required
                  >
                    <option value="">-- Select Type --</option>
                    <option value="technical">Technical</option>
                    <option value="hr">HR</option>
                    <option value="behavioral">Behavioral</option>
                    <option value="mixed">Mixed</option>
                  </select>
                </div>
                <div className="col-6">
                  <label className="form-label small fw-semibold">Difficulty</label>
                  <select
                    className="form-select"
                    value={form.difficulty}
                    onChange={(e) => setForm((p) => ({ ...p, difficulty: e.target.value }))}
                    required
                  >
                    <option value="">-- Select Difficulty --</option>
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </div>
              </div>
              <div className="mb-3">
                <label className="form-label small fw-semibold">Questions (3–10)</label>
                <input
                  type="number"
                  min={3}
                  max={10}
                  className="form-control"
                  value={form.total_questions}
                  onChange={(e) => setForm((p) => ({ ...p, total_questions: e.target.value }))}
                />
              </div>
              <div className="mb-3">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <label className="form-label small fw-semibold mb-0">Resume (Optional)</label>
                  <ResumeUploadButton
                    onUploaded={(newResume) => {
                      setResumes((prev) => [newResume, ...prev])
                      setForm((p) => ({ ...p, resume_id: String(newResume.id) }))
                    }}
                  />
                </div>
                <select
                  className="form-select"
                  value={form.resume_id}
                  onChange={(e) => setForm((p) => ({ ...p, resume_id: e.target.value }))}
                >
                  <option value="">General Role Context</option>
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.filename}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mb-3">
                <label className="form-label small fw-semibold">Job Description (Optional)</label>
                <select
                  className="form-select"
                  value={form.job_description_id}
                  onChange={(e) => setForm((p) => ({ ...p, job_description_id: e.target.value }))}
                >
                  <option value="">General Role Context</option>
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className="btn btn-purple w-100" disabled={starting}>
                {starting ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-2" />
                    Generating Questions...
                  </>
                ) : (
                  <>
                    <i className="bi bi-play-circle me-2" />
                    Start Mock Interview
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="saas-card p-4">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h6 className="fw-bold mb-0">Past Sessions</h6>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setShowHistory((v) => !v)}
              >
                <i className="bi bi-clock-history me-1" />
                History ({interviews.length})
              </button>
            </div>
            {showHistory && (
              interviews.length === 0 ? (
                <p className="text-muted small mb-0 mt-2">No interviews started yet.</p>
              ) : (
                <div className="list-group list-group-flush mt-2">
                {interviews.map((iv) => (
                  <button
                    key={iv.id}
                    type="button"
                    className={`list-group-item list-group-item-action rounded-3 mb-2 border text-start ${
                      activeInterview?.id === iv.id ? 'border-primary bg-light' : ''
                    }`}
                    onClick={() => {
                      setActiveInterview(iv)
                      setLastFeedback(null)
                    }}
                  >
                    <div className="d-flex justify-content-between align-items-center">
                      <span className="fw-semibold small">{iv.target_role}</span>
                      <span
                        className={`badge ${
                          iv.status === 'completed' ? 'bg-success-subtle text-success' : 'badge-purple-soft'
                        }`}
                      >
                        {iv.status}
                      </span>
                    </div>
                    <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                      {iv.interview_type.toUpperCase()} • Q{Math.min(iv.current_question_index, iv.total_questions)}/
                      {iv.total_questions}
                      {iv.average_score !== null ? ` • Avg ${iv.average_score}/10` : ''}
                    </div>
                  </button>
                ))}
                </div>
              )
            )}
          </div>
        </div>

        <div className="col-lg-8">
          {!activeInterview ? (
            <div className="saas-card p-5 text-center text-muted">
              <i className="bi bi-mic fs-1 d-block mb-2 opacity-50" />
              Configure and start a mock interview session on the left.
            </div>
          ) : (
            <div className="d-flex flex-column gap-4">
              <div className="saas-card p-4">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                  <div>
                    <h5 className="fw-bold mb-0">
                      {activeInterview.target_role} ({activeInterview.interview_type.toUpperCase()})
                    </h5>
                    <small className="text-muted">
                      Difficulty: {activeInterview.difficulty} • Question{' '}
                      {Math.min(activeInterview.current_question_index + 1, activeInterview.total_questions)} of{' '}
                      {activeInterview.total_questions}
                    </small>
                  </div>
                  {activeInterview.average_score !== null && (
                    <span className="badge badge-navy-soft fs-6 px-3 py-2 rounded-pill">
                      Running Avg: {activeInterview.average_score}/10
                    </span>
                  )}
                </div>

                {activeInterview.status === 'completed' ? (
                  <div className="alert alert-success mb-0">
                    <h6 className="fw-bold mb-1">
                      <i className="bi bi-trophy-fill me-2" />
                      Interview Session Completed!
                    </h6>
                    <p className="small mb-0">
                      Final Average Score: <strong>{activeInterview.average_score}/10</strong>. Review all
                      question evaluations and improved model answers below.
                    </p>
                  </div>
                ) : (
                  currentQuestion && (
                    <div>
                      <div className="p-3 rounded-3 mb-3" style={{ backgroundColor: '#f5f2ff' }}>
                        <div className="d-flex justify-content-between align-items-center mb-1">
                          <span className="badge badge-purple-soft">{currentQuestion.topic}</span>
                          <div className="d-flex align-items-center gap-2">
                            <button
                              type="button"
                              className={`btn btn-sm ${speaking ? 'btn-primary' : 'btn-outline-primary'} py-0 px-2`}
                              onClick={() => speakQuestion(currentQuestion.question)}
                              title="Read question aloud"
                            >
                              <i className={`bi ${speaking ? 'bi-volume-mute-fill' : 'bi-volume-up-fill'} me-1`} />
                              {speaking ? 'Stop' : 'Listen'}
                            </button>
                            <span className="small text-muted text-uppercase">{currentQuestion.type}</span>
                          </div>
                        </div>
                        <h5 className="fw-bold mt-2 mb-0">{currentQuestion.question}</h5>
                      </div>

                      <form onSubmit={handleSubmitAnswer}>
                        <div className="d-flex justify-content-between align-items-center mb-1">
                          <label className="form-label small fw-semibold mb-0">Your Answer</label>
                          <button
                            type="button"
                            className={`btn btn-sm ${listening ? 'btn-danger' : 'btn-outline-secondary'}`}
                            onClick={toggleListening}
                            title="Dictate answer with microphone"
                          >
                            <i className={`bi ${listening ? 'bi-mic-mute-fill' : 'bi-mic-fill'} me-1`} />
                            {listening ? 'Stop Recording' : 'Voice Answer'}
                          </button>
                        </div>
                        <textarea
                          className="form-control mb-3"
                          rows={5}
                          placeholder="Structure your answer clearly (use STAR for behavioral questions, concrete architecture/tradeoffs for technical)..."
                          value={answerText}
                          onChange={(e) => setAnswerText(e.target.value)}
                          minLength={5}
                          required
                        />
                        <button type="submit" className="btn btn-navy" disabled={submitting}>
                          {submitting ? (
                            <>
                              <span className="spinner-border spinner-border-sm me-2" />
                              Evaluating Answer...
                            </>
                          ) : (
                            <>
                              <i className="bi bi-check2-circle me-2" />
                              Submit Answer for AI Evaluation
                            </>
                          )}
                        </button>
                      </form>
                    </div>
                  )
                )}
              </div>

              {lastFeedback && (
                <div className="saas-card p-4 border-primary">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <h6 className="fw-bold mb-0">Latest Answer Evaluation</h6>
                    <span className="badge badge-purple-soft fs-6 px-3 py-1">
                      Score: {lastFeedback.score}/10
                    </span>
                  </div>
                  <p className="small mb-3">{lastFeedback.feedback}</p>
                  <div className="p-3 bg-light rounded-3">
                    <div className="fw-semibold small text-primary mb-1">Suggested Improved Answer</div>
                    <p className="small mb-0">{lastFeedback.improved_answer}</p>
                  </div>
                </div>
              )}

              {activeInterview.answers?.length > 0 && (
                <div className="saas-card p-4">
                  <h5 className="fw-bold mb-3">Evaluated Responses ({activeInterview.answers.length})</h5>
                  <div className="d-flex flex-column gap-3">
                    {activeInterview.answers.map((ans) => (
                      <div key={ans.id} className="p-3 border rounded-3">
                        <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                          <div className="fw-bold small">
                            Q{ans.question_index + 1}: {ans.question_text}
                          </div>
                          <span className="badge badge-navy-soft">{ans.score}/10</span>
                        </div>
                        <div className="small text-muted mb-2">
                          <strong>Your Answer:</strong> {ans.user_answer}
                        </div>
                        <div className="small mb-2">
                          <strong>AI Feedback:</strong> {ans.feedback}
                        </div>
                        <div className="p-2 bg-light rounded small">
                          <strong className="text-primary">Model Answer:</strong> {ans.improved_answer}
                        </div>
                      </div>
                    ))}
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
