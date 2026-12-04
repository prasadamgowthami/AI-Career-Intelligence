import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import FloatingAiAssistant from '../components/FloatingAiAssistant'
import { useAuth } from '../context/AuthContext'

const NAV_ITEMS = [
  { to: '/dashboard', icon: 'bi-grid-1x2-fill', label: 'Dashboard' },
  { to: '/resume-analyzer', icon: 'bi-file-earmark-person', label: 'Resume Analyzer' },
  { to: '/job-analyzer', icon: 'bi-briefcase', label: 'JD Analyzer' },
  { to: '/matcher', icon: 'bi-intersect', label: 'Resume-JD Matcher' },
  { to: '/skill-gap', icon: 'bi-bar-chart-steps', label: 'Skill Gap & Roadmap' },
  { to: '/rag-chat', icon: 'bi-chat-square-quote', label: 'PDF Chatbot' },
  { to: '/mock-interview', icon: 'bi-mic', label: 'AI Mock Interview' },
  { to: '/multi-agent', icon: 'bi-diagram-3', label: 'Multi-Agent Report' },
]

export default function DashboardLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div
          className="position-fixed top-0 start-0 w-100 h-100 bg-dark bg-opacity-50 d-lg-none"
          style={{ zIndex: 1035 }}
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand d-flex align-items-center justify-content-between">
          <div className="d-flex align-items-center gap-2">
            <div
              className="rounded-3 d-flex align-items-center justify-content-center"
              style={{
                width: 38,
                height: 38,
                background: 'linear-gradient(135deg, #6c47ff 0%, #8a6eff 100%)',
              }}
            >
              <i className="bi bi-cpu-fill text-white fs-5" />
            </div>
            <div>
              <div className="fw-bold text-white lh-sm" style={{ fontSize: '0.96rem' }}>
                CareerIQ AI
              </div>
              <div className="text-white-50" style={{ fontSize: '0.72rem' }}>
                Intelligence Suite
              </div>
            </div>
          </div>
          <button
            className="btn btn-sm text-white d-lg-none"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <i className="bi bi-x-lg" />
          </button>
        </div>

        <nav className="sidebar-nav">
          <div className="text-uppercase text-white-50 px-3 mb-2" style={{ fontSize: '0.68rem', letterSpacing: '0.08em' }}>
            Career Intelligence
          </div>
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
            >
              <i className={`bi ${item.icon}`} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-top border-white border-opacity-10">
          <div className="d-flex align-items-center gap-2 mb-2 px-1">
            <div
              className="rounded-circle d-flex align-items-center justify-content-center fw-bold text-white"
              style={{ width: 34, height: 34, backgroundColor: 'rgba(108, 71, 255, 0.35)' }}
            >
              {user?.full_name?.[0]?.toUpperCase() || 'U'}
            </div>
            <div className="overflow-hidden">
              <div className="text-white fw-semibold text-truncate" style={{ fontSize: '0.85rem' }}>
                {user?.full_name}
              </div>
              <div className="text-white-50 text-truncate" style={{ fontSize: '0.72rem' }}>
                {user?.target_role || 'Job Seeker'}
              </div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="btn btn-sm btn-outline-light w-100 opacity-75"
          >
            <i className="bi bi-box-arrow-right me-2" />
            Sign Out
          </button>
        </div>
      </aside>

      <div className="main-content-wrapper">
        <header className="topbar d-flex align-items-center justify-content-between">
          <div className="d-flex align-items-center gap-3">
            <button
              className="btn btn-outline-secondary btn-sm d-lg-none"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <i className="bi bi-list fs-5" />
            </button>
            <div>
              <h6 className="mb-0 fw-bold">AI Career Intelligence Assistant</h6>
            </div>
          </div>
          <div className="d-flex align-items-center gap-2">
            <span className="badge badge-purple-soft px-3 py-2 rounded-pill d-none d-sm-inline-block">
              <i className="bi bi-stars me-1" />
              {user?.experience_level || 'Entry Level'}
            </span>
            <span className="badge badge-navy-soft px-3 py-2 rounded-pill d-none md-inline-block d-md-inline-block">
              <i className="bi bi-bullseye me-1" />
              {user?.target_role || 'AI / Software Engineer'}
            </span>
          </div>
        </header>

        <main className="page-container flex-grow-1">
          <Outlet />
        </main>
      </div>

      <FloatingAiAssistant />
    </div>
  )
}
