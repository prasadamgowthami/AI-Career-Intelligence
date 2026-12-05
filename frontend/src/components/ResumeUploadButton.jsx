import { useRef, useState } from 'react'
import { useToast } from '../context/ToastContext'
import api, { extractErrorMessage } from '../services/api'

export default function ResumeUploadButton({ onUploaded, className = '' }) {
  const { showToast } = useToast()
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    const formData = new FormData()
    formData.append('file', file)
    setUploading(true)
    try {
      const res = await api.post('/resumes/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      showToast(`Uploaded ${res.data.filename || file.name}`, 'success')
      onUploaded?.(res.data)
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to upload resume PDF.'), 'danger')
    } finally {
      setUploading(false)
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="d-none"
        onChange={handleFileChange}
      />
      <button
        type="button"
        className={`btn btn-sm btn-outline-primary ${className}`}
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
      >
        {uploading ? (
          <>
            <span className="spinner-border spinner-border-sm me-1" />
            Uploading...
          </>
        ) : (
          <>
            <i className="bi bi-cloud-upload me-1" />
            Upload Resume PDF
          </>
        )}
      </button>
    </>
  )
}
