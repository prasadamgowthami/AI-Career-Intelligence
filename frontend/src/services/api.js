import axios from 'axios'

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api'

const api = axios.create({
  baseURL,
  timeout: 120000,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('acia_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const currentPath = window.location.pathname
      if (currentPath !== '/login' && currentPath !== '/register') {
        localStorage.removeItem('acia_token')
        localStorage.removeItem('acia_user')
        window.location.href = '/login'
      }
    }
    return Promise.reject(error)
  }
)

export function extractErrorMessage(err, fallback = 'An unexpected error occurred.') {
  if (err?.response?.data?.detail) {
    const detail = err.response.data.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) return detail.map((d) => d.msg || JSON.stringify(d)).join(', ')
  }
  if (err?.response?.status === 500 && !err?.response?.data) {
    return 'Backend API is unreachable on port 8000 (or returned an empty 500). Ensure FastAPI (uvicorn) is running.'
  }
  return err?.message || fallback
}

export default api
