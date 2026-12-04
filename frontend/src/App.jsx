import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import ProtectedRoute from './components/ProtectedRoute'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import DashboardLayout from './layouts/DashboardLayout'
import AiAssistantPage from './pages/AiAssistantPage'
import DashboardPage from './pages/DashboardPage'
import JobAnalyzerPage from './pages/JobAnalyzerPage'
import LoginPage from './pages/LoginPage'
import MatcherPage from './pages/MatcherPage'
import MockInterviewPage from './pages/MockInterviewPage'
import MultiAgentPage from './pages/MultiAgentPage'
import RagChatPage from './pages/RagChatPage'
import RegisterPage from './pages/RegisterPage'
import ResumeAnalyzerPage from './pages/ResumeAnalyzerPage'
import SkillGapRoadmapPage from './pages/SkillGapRoadmapPage'

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

            <Route element={<ProtectedRoute />}>
              <Route element={<DashboardLayout />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/resume-analyzer" element={<ResumeAnalyzerPage />} />
                <Route path="/job-analyzer" element={<JobAnalyzerPage />} />
                <Route path="/matcher" element={<MatcherPage />} />
                <Route path="/skill-gap" element={<SkillGapRoadmapPage />} />
                <Route path="/rag-chat" element={<RagChatPage />} />
                <Route path="/ai-assistant" element={<AiAssistantPage />} />
                <Route path="/mock-interview" element={<MockInterviewPage />} />
                <Route path="/multi-agent" element={<MultiAgentPage />} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  )
}
