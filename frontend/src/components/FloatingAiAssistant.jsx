import { useEffect, useRef, useState } from 'react'
import { useToast } from '../context/ToastContext'
import api, { extractErrorMessage } from '../services/api'

const QUICK_CHIPS = [
  'Resume summary tips',
  'Interview prep advice',
  'Explain REST APIs',
]

function renderInlineMarkdown(text) {
  const parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={idx} className="px-1 rounded bg-light text-dark">
          {part.slice(1, -1)}
        </code>
      )
    }
    return part
  })
}

function FormattedMessage({ text }) {
  const lines = String(text || '').split('\n')
  return (
    <div className="d-flex flex-column gap-1">
      {lines.map((line, i) => {
        const trimmed = line.trim()
        if (!trimmed) {
          return <div key={i} style={{ height: 4 }} />
        }
        const headingMatch = trimmed.match(/^#{1,6}\s+(.*)$/)
        if (headingMatch) {
          return (
            <div key={i} className="fw-bold mt-1">
              {renderInlineMarkdown(headingMatch[1])}
            </div>
          )
        }
        const bulletMatch = trimmed.match(/^[*-]\s+(.*)$/)
        if (bulletMatch) {
          return (
            <div key={i} className="d-flex gap-2 ps-1">
              <span>•</span>
              <span>{renderInlineMarkdown(bulletMatch[1])}</span>
            </div>
          )
        }
        return <div key={i}>{renderInlineMarkdown(trimmed)}</div>
      })}
    </div>
  )
}

export default function FloatingAiAssistant() {
  const { showToast } = useToast()
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const endRef = useRef(null)

  useEffect(() => {
    if (!open || loaded) return
    async function load() {
      try {
        const res = await api.get('/assistant/history')
        setMessages(res.data)
        setLoaded(true)
      } catch {
        setLoaded(true)
      }
    }
    load()
  }, [open, loaded])

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, sending, open])

  const sendMessage = async (text) => {
    const trimmed = text.trim()
    if (!trimmed || sending) return
    setInput('')
    setSending(true)

    setMessages((prev) => [
      ...prev,
      {
        id: `tmp-u-${Date.now()}`,
        role: 'user',
        message: trimmed,
        created_at: new Date().toISOString(),
      },
    ])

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

  const handleClear = async () => {
    try {
      await api.delete('/assistant/history')
      setMessages([])
    } catch (err) {
      showToast(extractErrorMessage(err, 'Could not clear chat.'), 'danger')
    }
  }

  return (
    <>
      {open && (
        <div
          className="saas-card shadow-lg d-flex flex-column position-fixed"
          style={{
            bottom: 88,
            right: 24,
            width: expanded ? 560 : 370,
            maxWidth: 'calc(100vw - 32px)',
            height: expanded ? 660 : 490,
            maxHeight: 'calc(100vh - 110px)',
            zIndex: 1060,
            transition: 'width 0.2s ease, height 0.2s ease',
          }}
        >
          <div
            className="p-3 text-white d-flex justify-content-between align-items-center"
            style={{
              background: 'linear-gradient(135deg, #4f46e5 0%, #9333ea 55%, #ec4899 100%)',
              borderTopLeftRadius: 14,
              borderTopRightRadius: 14,
            }}
          >
            <div className="d-flex align-items-center gap-2">
              <i className="bi bi-stars fs-5" />
              <div>
                <div className="fw-bold small lh-sm">AI Assistant</div>
                <div className="text-white-50" style={{ fontSize: '0.7rem' }}>
                  {sending ? 'Typing...' : 'Online'}
                </div>
              </div>
            </div>
            <div className="d-flex align-items-center gap-1">
              <button
                type="button"
                className="btn btn-sm text-white-50 p-1"
                onClick={() => setExpanded((v) => !v)}
                title={expanded ? 'Shrink chat' : 'Enlarge chat'}
                aria-label={expanded ? 'Shrink chat' : 'Enlarge chat'}
              >
                <i className={`bi ${expanded ? 'bi-arrows-angle-contract' : 'bi-arrows-angle-expand'}`} />
              </button>
              {messages.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm text-white-50 p-1"
                  onClick={handleClear}
                  title="Clear chat"
                >
                  <i className="bi bi-eraser" />
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm text-white p-1"
                onClick={() => setOpen(false)}
                aria-label="Close AI Assistant"
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>
          </div>

          <div
            className="flex-grow-1 p-3 overflow-y-auto d-flex flex-column gap-2"
            style={{ background: 'linear-gradient(180deg, #f5f3ff 0%, #fdf2f8 100%)' }}
          >
            {messages.length === 0 ? (
              <div className="text-center text-muted my-auto p-2">
                <i className="bi bi-chat-heart fs-2 d-block mb-2" style={{ color: '#6c47ff' }} />
                <div className="fw-semibold small text-dark mb-1">Ask me anything!</div>
                <p className="mb-3" style={{ fontSize: '0.78rem' }}>
                  Career advice, interview tips, or general questions.
                </p>
                <div className="d-flex flex-wrap justify-content-center gap-1">
                  {QUICK_CHIPS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="btn btn-sm btn-outline-primary rounded-pill bg-white"
                      style={{ fontSize: '0.74rem' }}
                      onClick={() => sendMessage(c)}
                    >
                      {c}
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
                    className={`p-2 px-3 shadow-sm ${
                      msg.role === 'user' ? 'text-white' : 'bg-white text-dark border'
                    }`}
                    style={{
                      maxWidth: '86%',
                      fontSize: '0.84rem',
                      borderRadius: 14,
                      ...(msg.role === 'user'
                        ? { background: 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)' }
                        : { borderColor: '#e9d5ff' }),
                    }}
                  >
                    {msg.role === 'user' ? msg.message : <FormattedMessage text={msg.message} />}
                  </div>
                </div>
              ))
            )}

            {sending && (
              <div className="align-self-start p-2 px-3 chat-bubble-assistant shadow-sm d-flex align-items-center gap-2">
                <div className="typing-dots">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendMessage(input)
            }}
            className="p-2 border-top bg-white d-flex gap-2"
            style={{ borderBottomLeftRadius: 14, borderBottomRightRadius: 14 }}
          >
            <input
              type="text"
              className="form-control form-control-sm"
              placeholder="Ask AI Assistant..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              required
            />
            <button type="submit" className="btn btn-purple btn-sm px-3" disabled={sending}>
              <i className="bi bi-send-fill" />
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="btn btn-purple rounded-circle shadow-lg position-fixed d-flex align-items-center justify-content-center"
        style={{
          bottom: 24,
          right: 24,
          width: 56,
          height: 56,
          zIndex: 1060,
        }}
        title="Open AI Assistant"
        aria-label="Open AI Assistant"
      >
        <i className={`bi ${open ? 'bi-x-lg' : 'bi-stars'} fs-4 text-white`} />
      </button>
    </>
  )
}
