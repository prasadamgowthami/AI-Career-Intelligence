import { useEffect, useRef, useState } from 'react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useToast } from '../context/ToastContext'
import api, { extractErrorMessage } from '../services/api'

const QUICK_PROMPTS = [
  'Summarize the key points in this document',
  'List the main technical skills or requirements mentioned',
  'What are the most important takeaways?',
]

export default function RagChatPage() {
  const { showToast } = useToast()
  const [documents, setDocuments] = useState([])
  const [selectedDocId, setSelectedDocId] = useState('')
  const [messages, setMessages] = useState([])
  const [question, setQuestion] = useState('')
  const [file, setFile] = useState(null)

  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [asking, setAsking] = useState(false)
  const messagesEndRef = useRef(null)

  const loadData = async () => {
    setLoading(true)
    try {
      const [docsRes, histRes] = await Promise.all([
        api.get('/rag/documents'),
        api.get('/rag/history'),
      ])
      setDocuments(docsRes.data)
      setMessages(histRes.data)
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to load document chat workspace.'), 'danger')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, asking])

  const handleUpload = async (e) => {
    e.preventDefault()
    if (!file) {
      showToast('Select a PDF file to upload.', 'warning')
      return
    }
    setUploading(true)
    const formData = new FormData()
    formData.append('file', file)
    try {
      const res = await api.post('/rag/documents/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      showToast(`Indexed "${res.data.filename}" (${res.data.page_count} pages) for chat!`, 'success')
      setDocuments((prev) => [res.data, ...prev])
      setSelectedDocId(res.data.document_id)
      setFile(null)
      e.target.reset()
    } catch (err) {
      showToast(extractErrorMessage(err, 'PDF upload failed.'), 'danger')
    } finally {
      setUploading(false)
    }
  }

  const handleDeleteDoc = async (documentId) => {
    try {
      await api.delete(`/rag/documents/${documentId}`)
      showToast('Document removed.', 'success')
      setDocuments((prev) => prev.filter((d) => d.document_id !== documentId))
      if (selectedDocId === documentId) setSelectedDocId('')
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to remove document.'), 'danger')
    }
  }

  const sendQuestion = async (rawQuestion) => {
    const q = rawQuestion.trim()
    if (!q || asking) return
    setQuestion('')
    setAsking(true)

    const optimisticUserMsg = {
      id: `tmp-u-${Date.now()}`,
      role: 'user',
      message: q,
      sources: [],
      created_at: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, optimisticUserMsg])

    try {
      const res = await api.post('/rag/chat', {
        question: q,
        document_id: selectedDocId || null,
        top_k: 4,
      })
      const assistantMsg = {
        id: `tmp-a-${Date.now()}`,
        role: 'assistant',
        message: res.data.answer,
        sources: res.data.sources || [],
        found_in_documents: res.data.found_in_documents,
        created_at: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, assistantMsg])
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to get a response.')
      showToast(msg, 'danger')
      setMessages((prev) => [
        ...prev,
        {
          id: `tmp-e-${Date.now()}`,
          role: 'assistant',
          message: `Sorry, I ran into an issue: ${msg}`,
          sources: [],
          created_at: new Date().toISOString(),
        },
      ])
    } finally {
      setAsking(false)
    }
  }

  const handleAsk = async (e) => {
    e.preventDefault()
    await sendQuestion(question)
  }

  const handleClearHistory = async () => {
    try {
      await api.delete('/rag/history')
      setMessages([])
      showToast('Chat history cleared.', 'success')
    } catch (err) {
      showToast(extractErrorMessage(err, 'Could not clear history.'), 'danger')
    }
  }

  return (
    <div className="d-flex flex-column gap-4">
      <div>
        <h3 className="fw-bold mb-1">PDF AI Chatbot</h3>
        <p className="text-muted mb-0">
          Upload career guides, resumes, or study PDFs and chat in real time with source-cited answers.
        </p>
      </div>

      <div className="row g-4">
        <div className="col-lg-4">
          <div className="saas-card p-4 mb-4">
            <h5 className="fw-bold mb-3">Upload PDF Document</h5>
            <form onSubmit={handleUpload}>
              <div className="mb-3">
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="form-control"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  required
                />
                <div className="form-text">Supports PDFs up to 15 MB.</div>
              </div>
              <button type="submit" className="btn btn-navy w-100" disabled={uploading}>
                {uploading ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-2" />
                    Processing PDF...
                  </>
                ) : (
                  <>
                    <i className="bi bi-cloud-arrow-up me-2" />
                    Upload & Prepare PDF
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="saas-card p-4">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h6 className="fw-bold mb-0">Uploaded Documents ({documents.length})</h6>
              {selectedDocId && (
                <button
                  className="btn btn-link btn-sm p-0 text-decoration-none"
                  onClick={() => setSelectedDocId('')}
                >
                  Search All
                </button>
              )}
            </div>

            {loading ? (
              <LoadingSpinner size="sm" text="Loading documents..." />
            ) : documents.length === 0 ? (
              <p className="text-muted small mb-0">No PDFs uploaded yet.</p>
            ) : (
              <div className="list-group list-group-flush">
                {documents.map((doc) => (
                  <div
                    key={doc.document_id}
                    className={`list-group-item list-group-item-action rounded-3 mb-2 border ${
                      selectedDocId === doc.document_id ? 'border-primary bg-light' : ''
                    }`}
                    style={{ cursor: 'pointer' }}
                    onClick={() =>
                      setSelectedDocId(selectedDocId === doc.document_id ? '' : doc.document_id)
                    }
                  >
                    <div className="d-flex justify-content-between align-items-start gap-2">
                      <div className="overflow-hidden">
                        <div className="fw-semibold small text-truncate">{doc.filename}</div>
                        <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                          {doc.page_count} pages • Ready for chat
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger border-0"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDeleteDoc(doc.document_id)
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

        <div className="col-lg-8">
          <div className="saas-card d-flex flex-column" style={{ minHeight: 580, maxHeight: '78vh' }}>
            {/* Real-time Bot Header */}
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
                  <i className="bi bi-robot fs-5" />
                </div>
                <div>
                  <div className="d-flex align-items-center gap-2">
                    <h6 className="fw-bold mb-0">CareerIQ Document Assistant</h6>
                    <span className="badge bg-success-subtle text-success rounded-pill" style={{ fontSize: '0.7rem' }}>
                      <i className="bi bi-circle-fill me-1" style={{ fontSize: '0.45rem' }} />
                      {asking ? 'Typing...' : 'Online'}
                    </span>
                  </div>
                  <small className="text-muted">
                    Scope:{' '}
                    {selectedDocId
                      ? documents.find((d) => d.document_id === selectedDocId)?.filename || 'Selected PDF'
                      : 'All Uploaded PDFs'}
                  </small>
                </div>
              </div>
              {messages.length > 0 && (
                <button className="btn btn-sm btn-outline-secondary" onClick={handleClearHistory}>
                  <i className="bi bi-eraser me-1" />
                  Clear Chat
                </button>
              )}
            </div>

            {/* Message Feed */}
            <div className="flex-grow-1 p-3 overflow-y-auto d-flex flex-column gap-3 bg-light">
              {messages.length === 0 ? (
                <div className="text-center text-muted my-auto p-4">
                  <div
                    className="rounded-circle d-inline-flex align-items-center justify-content-center mb-3 text-white"
                    style={{
                      width: 56,
                      height: 56,
                      background: 'linear-gradient(135deg, #0f2544 0%, #6c47ff 100%)',
                    }}
                  >
                    <i className="bi bi-chat-dots-fill fs-4" />
                  </div>
                  <h6 className="fw-bold text-dark mb-1">Ask anything about your uploaded PDFs</h6>
                  <p className="small mb-3">
                    Answers are grounded directly in your documents with exact page citations.
                  </p>
                  <div className="d-flex flex-wrap justify-content-center gap-2">
                    {QUICK_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        className="btn btn-sm btn-outline-primary rounded-pill bg-white"
                        onClick={() => sendQuestion(prompt)}
                      >
                        {prompt}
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
                      style={{ maxWidth: '88%' }}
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
                        <i className={`bi ${msg.role === 'user' ? 'bi-person-fill' : 'bi-robot'}`} />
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

                    {msg.role === 'assistant' && msg.sources?.length > 0 && (
                      <div className="mt-2 ms-5" style={{ maxWidth: '82%' }}>
                        <details className="bg-white border rounded-3 p-2">
                          <summary className="small fw-semibold text-primary" style={{ cursor: 'pointer' }}>
                            View {msg.sources.length} Source Reference(s)
                          </summary>
                          <div className="d-flex flex-column gap-2 mt-2">
                            {msg.sources.map((src, sIdx) => (
                              <div key={sIdx} className="p-2 bg-light rounded small">
                                <div className="fw-semibold">
                                  {src.filename} — Page {src.page} (Match:{' '}
                                  {Math.round((src.relevance_score || 0) * 100)}%)
                                </div>
                                <div className="text-muted mt-1" style={{ fontSize: '0.78rem' }}>
                                  {src.excerpt}
                                </div>
                              </div>
                            ))}
                          </div>
                        </details>
                      </div>
                    )}
                  </div>
                ))
              )}

              {asking && (
                <div className="d-flex align-items-end gap-2">
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 text-white"
                    style={{ width: 30, height: 30, fontSize: '0.8rem', backgroundColor: '#6c47ff' }}
                  >
                    <i className="bi bi-robot" />
                  </div>
                  <div className="p-3 chat-bubble-assistant shadow-sm d-flex align-items-center gap-2">
                    <div className="typing-dots">
                      <span />
                      <span />
                      <span />
                    </div>
                    <span className="small text-muted">Reading your documents...</span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleAsk} className="p-3 border-top bg-white rounded-bottom d-flex gap-2">
              <input
                type="text"
                className="form-control"
                placeholder="Type your question and press Enter..."
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                disabled={asking}
                required
              />
              <button type="submit" className="btn btn-purple px-4" disabled={asking}>
                <i className="bi bi-send-fill" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}
