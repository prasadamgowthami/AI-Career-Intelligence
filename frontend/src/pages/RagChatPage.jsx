import { useEffect, useState } from 'react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useToast } from '../context/ToastContext'
import api, { extractErrorMessage } from '../services/api'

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
      showToast(extractErrorMessage(err, 'Failed to load RAG workspace.'), 'danger')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleUpload = async (e) => {
    e.preventDefault()
    if (!file) {
      showToast('Select a PDF file to index.', 'warning')
      return
    }
    setUploading(true)
    const formData = new FormData()
    formData.append('file', file)
    try {
      const res = await api.post('/rag/documents/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      showToast(`Indexed ${res.data.chunk_count} chunks into ChromaDB!`, 'success')
      setDocuments((prev) => [res.data, ...prev])
      setSelectedDocId(res.data.document_id)
      setFile(null)
      e.target.reset()
    } catch (err) {
      showToast(extractErrorMessage(err, 'PDF ingestion failed.'), 'danger')
    } finally {
      setUploading(false)
    }
  }

  const handleDeleteDoc = async (documentId) => {
    try {
      await api.delete(`/rag/documents/${documentId}`)
      showToast('Document removed from ChromaDB.', 'success')
      setDocuments((prev) => prev.filter((d) => d.document_id !== documentId))
      if (selectedDocId === documentId) setSelectedDocId('')
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to remove document.'), 'danger')
    }
  }

  const handleAsk = async (e) => {
    e.preventDefault()
    if (!question.trim()) return
    const q = question.trim()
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
        model_used: res.data.model_used,
        created_at: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, assistantMsg])
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to query RAG pipeline.')
      showToast(msg, 'danger')
      setMessages((prev) => [
        ...prev,
        {
          id: `tmp-e-${Date.now()}`,
          role: 'assistant',
          message: `Error: ${msg}`,
          sources: [],
          created_at: new Date().toISOString(),
        },
      ])
    } finally {
      setAsking(false)
    }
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
        <h3 className="fw-bold mb-1">RAG-Based PDF Chatbot</h3>
        <p className="text-muted mb-0">
          Upload career guides, resumes, or technical PDFs. Questions are embedded via Sentence Transformers,
          retrieved from ChromaDB, and answered strictly from source chunks with citations.
        </p>
      </div>

      <div className="row g-4">
        <div className="col-lg-4">
          <div className="saas-card p-4 mb-4">
            <h5 className="fw-bold mb-3">Index PDF into ChromaDB</h5>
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
                    Chunking & Embedding...
                  </>
                ) : (
                  <>
                    <i className="bi bi-database-add me-2" />
                    Upload & Embed PDF
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="saas-card p-4">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h6 className="fw-bold mb-0">Indexed Documents ({documents.length})</h6>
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
              <p className="text-muted small mb-0">No PDFs indexed yet.</p>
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
                          {doc.page_count} pages • {doc.chunk_count} chunks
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
          <div className="saas-card d-flex flex-column" style={{ minHeight: 560, maxHeight: '76vh' }}>
            <div className="p-3 border-bottom d-flex justify-content-between align-items-center">
              <div>
                <h6 className="fw-bold mb-0">Document Q&A Assistant</h6>
                <small className="text-muted">
                  Scope:{' '}
                  {selectedDocId
                    ? documents.find((d) => d.document_id === selectedDocId)?.filename || 'Selected PDF'
                    : 'All Uploaded PDFs'}
                </small>
              </div>
              {messages.length > 0 && (
                <button className="btn btn-sm btn-outline-secondary" onClick={handleClearHistory}>
                  <i className="bi bi-eraser me-1" />
                  Clear Chat
                </button>
              )}
            </div>

            <div className="flex-grow-1 p-3 overflow-y-auto d-flex flex-column gap-3 bg-light">
              {messages.length === 0 ? (
                <div className="text-center text-muted my-auto p-4">
                  <i className="bi bi-chat-dots fs-1 d-block mb-2 opacity-50" />
                  Ask a question about your uploaded PDFs. Answers include exact page & excerpt citations.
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
                      className={`p-3 shadow-sm ${
                        msg.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-assistant'
                      }`}
                      style={{ maxWidth: '85%', whiteSpace: 'pre-wrap' }}
                    >
                      <div className="small">{msg.message}</div>
                    </div>

                    {msg.role === 'assistant' && msg.sources?.length > 0 && (
                      <div className="mt-2 w-100" style={{ maxWidth: '85%' }}>
                        <details className="bg-white border rounded-3 p-2">
                          <summary className="small fw-semibold text-primary" style={{ cursor: 'pointer' }}>
                            View {msg.sources.length} Source Reference(s)
                          </summary>
                          <div className="d-flex flex-column gap-2 mt-2">
                            {msg.sources.map((src, sIdx) => (
                              <div key={sIdx} className="p-2 bg-light rounded small">
                                <div className="fw-semibold">
                                  {src.filename} — Page {src.page} (Similarity:{' '}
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
                <div className="align-self-start p-3 chat-bubble-assistant">
                  <span className="spinner-border spinner-border-sm me-2 text-primary" />
                  <span className="small text-muted">Searching ChromaDB & generating grounded answer...</span>
                </div>
              )}
            </div>

            <form onSubmit={handleAsk} className="p-3 border-top bg-white rounded-bottom d-flex gap-2">
              <input
                type="text"
                className="form-control"
                placeholder="Ask a question grounded in your uploaded PDFs..."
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
