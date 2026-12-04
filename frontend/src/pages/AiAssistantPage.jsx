import { useEffect, useRef, useState } from 'react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useToast } from '../context/ToastContext'
import api, { extractErrorMessage } from '../services/api'

const SUGGESTIONS = [
  'How do I prepare for a software engineering interview?',
  'Give me tips to improve my resume summary',
  'Explain REST APIs in simple terms',
  'How should I answer "Tell me about yourself"?',
]

export default function AiAssistantPage() {
  const { showToast } = useToast()
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const endRef = useRef(null)

  useEffect(() => {
    async function loadHistory() {
      setLoading(true)
      try {
        const res = await api.get('/assistant/history')
        setMessages(res.data)
      } catch (err) {
        showToast(extractErrorMessage(err, 'Failed to load chat history.'), 'danger')
      } finally {
        setLoading(false)
      }
    }
    loadHistory()
  }, [showToast])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  const sendMessage = async (text) => {
    const trimmed = text.trim()
    if (!trimmed || sending) return
    setInput('')
    setSending(true)

    const userMsg = {
      id: `tmp-u-${Date.now()}`,
      role: 'user',
      message: trimmed,
      created_at: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, userMsg])

    try {
      const res = await api.post('/assistant/chat', { message: trimmed })
      setMessages((prev) => [
        ...prev,
        {
          id: `tmp-a-${Date.now()}`,
          role: 'assistant',
          message: res.data.reply,
          created_at: new Date().toISOString(),
        },
      ])
    } catch (err) {
      const msg = extractErrorMessage(err, 'Could not get a response.')
      showToast(msg, 'danger')
      setMessages((prev) => [
        ...prev,
        {
          id: `tmp-e-${Date.now()}`,
          role: 'assistant',
          message: `Sorry, I ran into an issue: ${msg}`,
          created_at: new Date().toISOString(),
        },
      ])
    } finally {
      setSending(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    await sendMessage(input)
  }

  const handleClear = async () => {
    try {
      await api.delete('/assistant/history')
      setMessages([])
      showToast('Conversation cleared.', 'success')
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to clear conversation.'), 'danger')
    }
  }

  return (
    <div className="d-flex flex-column gap-4">
      <div>
        <h3 className="fw-bold mb-1">AI Assistant</h3>
        <p className="text-muted mb-0">
          Chat naturally about career advice, coding concepts, interview prep, or general questions.
        </p>
      </div>

      <div className="saas-card d-flex flex-column" style={{ minHeight: 580, maxHeight: '78vh' }}>
        <div className="p-3 border-bottom d-flex justify-content-between align-items-center bg-white rounded-top">
          <div className="d-flex align-items-center gap-3">
            <div
              className="rounded-circle d-flex align-items-center justify-content-center text-white"
              style={{
                width: 40,
                height: 40,
                background: 'linear-gradient(135deg, #0f2544 0%, #6c47ff 100%)',
              }}
            >
              <i className="bi bi-stars fs-5" />
            </div>
            <div>
              <div className="d-flex align-items-center gap-2">
                <h6 className="fw-bold mb-0">CareerIQ AI Assistant</h6>
                <span className="badge bg-success-subtle text-success rounded-pill" style={{ fontSize: '0.7rem' }}>
                  <i className="bi bi-circle-fill me-1" style={{ fontSize: '0.45rem' }} />
                  {sending ? 'Typing...' : 'Online'}
                </span>
              </div>
              <small className="text-muted">General conversation & career guidance</small>
            </div>
          </div>

          {messages.length > 0 && (
            <button className="btn btn-sm btn-outline-secondary" onClick={handleClear}>
              <i className="bi bi-eraser me-1" />
              Clear Chat
            </button>
          )}
        </div>

        <div className="flex-grow-1 p-3 overflow-y-auto d-flex flex-column gap-3 bg-light">
          {loading ? (
            <LoadingSpinner text="Loading conversation..." />
          ) : messages.length === 0 ? (
            <div className="text-center text-muted my-auto p-4">
              <div
                className="rounded-circle d-inline-flex align-items-center justify-content-center mb-3 text-white"
                style={{
                  width: 56,
                  height: 56,
                  background: 'linear-gradient(135deg, #0f2544 0%, #6c47ff 100%)',
                }}
              >
                <i className="bi bi-chat-heart-fill fs-4" />
              </div>
              <h6 className="fw-bold text-dark mb-1">Hi! How can I help you today?</h6>
              <p className="small mb-3">
                Ask me anything — from career planning and interview tips to technical concepts.
              </p>
              <div className="d-flex flex-wrap justify-content-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="btn btn-sm btn-outline-primary rounded-pill bg-white"
                    onClick={() => sendMessage(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`d-flex flex-column ${
                  msg.role === 'user' ? 'align-items-end' : 'align-items-start'
                }`}
              >
                <div
                  className={`d-flex align-items-end gap-2 ${
                    msg.role === 'user' ? 'flex-row-reverse' : ''
                  }`}
                  style={{ maxWidth: '85%' }}
                >
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 text-white"
                    style={{
                      width: 30,
                      height: 30,
                      fontSize: '0.8rem',
                      backgroundColor: msg.role === 'user' ? '#0f2544' : '#6c47ff',
                    }}
                  >
                    <i className={`bi ${msg.role === 'user' ? 'bi-person-fill' : 'bi-stars'}`} />
                  </div>
                  <div
                    className={`p-3 shadow-sm ${
                      msg.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-assistant'
                    }`}
                    style={{ whiteSpace: 'pre-wrap' }}
                  >
                    <div className="small">{msg.message}</div>
                    <div
                      className={`mt-1 ${
                        msg.role === 'user' ? 'text-white-50 text-end' : 'text-muted'
                      }`}
                      style={{ fontSize: '0.68rem' }}
                    >
                      {msg.created_at
                        ? new Date(msg.created_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : ''}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="d-flex align-items-end gap-2">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 text-white"
                style={{ width: 30, height: 30, fontSize: '0.8rem', backgroundColor: '#6c47ff' }}
              >
                <i className="bi bi-stars" />
              </div>
              <div className="p-3 chat-bubble-assistant shadow-sm d-flex align-items-center gap-2">
                <div className="typing-dots">
                  <span />
                  <span />
                  <span />
                </div>
                <span className="small text-muted">Thinking...</span>
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>

        <form onSubmit={handleSubmit} className="p-3 border-top bg-white rounded-bottom d-flex gap-2">
          <input
            type="text"
            className="form-control"
            placeholder="Message CareerIQ AI Assistant..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
            required
          />
          <button type="submit" className="btn btn-purple px-4" disabled={sending}>
            <i className="bi bi-send-fill" />
          </button>
        </form>
      </div>
    </div>
  )
}
