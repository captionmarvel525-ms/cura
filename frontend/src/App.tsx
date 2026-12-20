import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Activity } from 'lucide-react'
import { useAuth } from './context/AuthContext'
import { AppShell } from './components/layout/AppShell'
import Login from './pages/Login'
import Signup from './pages/Signup'
import Dashboard from './pages/Dashboard'
import Upload from './pages/Upload'
import Documents from './pages/Documents'
import Comparison from './pages/Comparison'
import Review, { ReviewFlag } from './pages/Review'
import Timeline from './pages/Timeline'
import Sharing from './pages/Sharing'
import Quarantine from './pages/Quarantine'
import Audit from './pages/Audit'
import Lab from './pages/Lab'
import OcrLab from './pages/OcrLab'
import FaqPage from './pages/Faq'
import Profile from './pages/Profile'
import NotFound from './pages/NotFound'
import { ParticleHelix } from './components/marketing/ParticleHelix'
import type { Role } from './lib/types'

function LoadingScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-surface text-primary shadow-lift">
        <Activity className="h-7 w-7 animate-pulse" aria-hidden="true" />
      </span>
      <div>
        <p className="text-lg font-extrabold tracking-tight">Cura</p>
        <p className="mt-1 text-xs text-muted" role="status">Checking your session…</p>
      </div>
      <p className="text-[11px] text-muted">Synthetic data. Not medical advice.</p>
    </div>
  )
}

function ProtectedShell() {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <LoadingScreen />
  if (!user) return <Navigate to="/login/patient" replace state={{ from: location.pathname }} />
  return <AppShell />
}

function RequireRole({ role, children }: { role: Role; children: React.ReactNode }) {
  const { user } = useAuth()
  if (!user) return null
  if (user.role !== role) return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <>
      <ParticleHelix />
      <Routes>
        <Route path="/login/patient" element={<Login portal="patient" />} />
        <Route path="/login/professional" element={<Login portal="professional" />} />
        <Route path="/signup/patient" element={<Signup portal="patient" />} />
        <Route path="/signup/professional" element={<Signup portal="professional" />} />

        <Route element={<ProtectedShell />}>
          <Route index element={<Dashboard />} />
          <Route
            path="upload"
            element={
              <RequireRole role="patient">
                <Upload />
              </RequireRole>
            }
          />
          <Route path="documents" element={<Documents />} />
          <Route path="comparison" element={<Comparison />} />
          <Route
            path="review"
            element={
              <RequireRole role="professional">
                <Review />
              </RequireRole>
            }
          />
          <Route
            path="review/:flagId"
            element={
              <RequireRole role="professional">
                <ReviewFlag />
              </RequireRole>
            }
          />
          <Route path="timeline" element={<Timeline />} />
          <Route path="sharing" element={<Sharing />} />
          <Route path="quarantine" element={<Quarantine />} />
          <Route path="audit" element={<Audit />} />
          <Route path="lab" element={<Lab />} />
          <Route path="ocr-lab" element={<OcrLab />} />
          <Route path="faq" element={<FaqPage />} />
          <Route path="profile" element={<Profile />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  )
}
