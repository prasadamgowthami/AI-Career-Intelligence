import { createContext, useContext, useEffect, useState } from 'react'
import api from '../services/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('acia_token'))
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem('acia_user')
    try {
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  })
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('acia_token')))

  useEffect(() => {
    let active = true
    async function verifySession() {
      if (!token) {
        setLoading(false)
        return
      }
      try {
        const res = await api.get('/auth/me')
        if (active) {
          setUser(res.data)
          localStorage.setItem('acia_user', JSON.stringify(res.data))
        }
      } catch {
        if (active) {
          localStorage.removeItem('acia_token')
          localStorage.removeItem('acia_user')
          setToken(null)
          setUser(null)
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    verifySession()
    return () => {
      active = false
    }
  }, [token])

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password })
    localStorage.setItem('acia_token', res.data.access_token)
    localStorage.setItem('acia_user', JSON.stringify(res.data.user))
    setToken(res.data.access_token)
    setUser(res.data.user)
    return res.data.user
  }

  const register = async (payload) => {
    const res = await api.post('/auth/register', payload)
    localStorage.setItem('acia_token', res.data.access_token)
    localStorage.setItem('acia_user', JSON.stringify(res.data.user))
    setToken(res.data.access_token)
    setUser(res.data.user)
    return res.data.user
  }

  const updateProfile = async (payload) => {
    const res = await api.patch('/auth/me', payload)
    setUser(res.data)
    localStorage.setItem('acia_user', JSON.stringify(res.data))
    return res.data
  }

  const logout = () => {
    localStorage.removeItem('acia_token')
    localStorage.removeItem('acia_user')
    setToken(null)
    setUser(null)
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: Boolean(token && user),
        login,
        register,
        updateProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
