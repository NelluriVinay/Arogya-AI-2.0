import { Component, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation, useNavigate } from 'react-router-dom'
import { AuthProvider, useAuth, consumeOAuthRedirect, peekOAuthRedirect } from './hooks/useAuth'
import Login from './pages/Login'
import DashboardLayout from './layouts/DashboardLayout'
import Home from './pages/Home'
import HospitalManagement from './pages/HospitalManagement'
import MedicalRecords from './pages/MedicalRecords'
import MedicalRecordsAcknowledgement from './pages/MedicalRecordsAcknowledgement'
import AIAssistant from './pages/AIAssistant'
import NomineeInvite from './pages/NomineeInvite'
import RoleLogin from './pages/RoleLogin'
import NotFound from './pages/NotFound'
import LoadingScreen from './components/LoadingScreen'

class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, errorMessage: '' }
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    }
  }

  componentDidCatch(error, info) {
    console.error('[Arogya] Route render error:', error, info?.componentStack)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F0F7FD] flex items-center justify-center p-6 font-sans">
          <div className="max-w-md w-full bg-white rounded-3xl border border-red-200 shadow-xl p-8 text-center space-y-4">
            <h1 className="text-xl font-bold text-slate-900">Unable to Display Page</h1>
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3 break-words">
              {this.state.errorMessage}
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.assign('/')}
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition"
              >
                Back to Home
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function AuthCallbackPage() {
  const { user, loading, error } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (loading) return
    const hasAuthError = location.search.includes('error=') || location.hash.includes('error=')
    const target = consumeOAuthRedirect() || '/ai-assistant'
    if (hasAuthError) {
      navigate(`${target}${location.search}${location.hash}`, { replace: true })
      return
    }
    if (user) {
      navigate(target, { replace: true })
      return
    }
    if (!error) {
      navigate(target, { replace: true })
    }
  }, [loading, user, error, location.search, location.hash, navigate])

  if (loading) {
    return <LoadingScreen message="Completing Google sign-in..." />
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#F0F7FD] flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-white rounded-3xl border border-red-200 shadow-xl p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Google Sign-In Could Not Complete</h1>
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
            {error}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Link
              to="/ai-assistant"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition"
            >
              AI Assistant Login
            </Link>
            <Link
              to="/medical-records"
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition"
            >
              Medical Vault Login
            </Link>
            <Link
              to="/"
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
            >
              Home
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return <LoadingScreen message="Redirecting to your dashboard..." />
}

function AppRoutes() {
  const { user, loading } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (loading) return
    if (location.pathname !== '/') return

    const pendingTarget = peekOAuthRedirect()
    const hasAuthError = location.search.includes('error=') || location.hash.includes('error=')

    if (hasAuthError) {
      const target = consumeOAuthRedirect() || '/ai-assistant'
      navigate(`${target}${location.search}${location.hash}`, { replace: true })
      return
    }

    if (user && pendingTarget) {
      const target = consumeOAuthRedirect()
      if (target && target !== '/') {
        navigate(target, { replace: true })
      }
    }
  }, [loading, user, location.pathname, location.search, location.hash, navigate])

  if (loading) return <LoadingScreen message="Restoring your session..." />

  return (
    <Routes>
      {/* 1. Public Home Page */}
      <Route path="/" element={<Home />} />

      {/* Google OAuth callback route (if Supabase redirects to /auth/callback) */}
      <Route path="/auth/callback" element={<AuthCallbackPage />} />

      {/* 2. Authenticated Medical AI Assistant (Google OAuth + Saved History) */}
      <Route path="/ai-assistant" element={<AIAssistant />} />

      {/* 3. Medical Records Acknowledgement / Consent Page */}
      <Route path="/medical-records/acknowledgement" element={<MedicalRecordsAcknowledgement />} />

      {/* 4. Personal Medical Reports Vault & Nominee Access */}
      <Route path="/medical-records" element={<MedicalRecords />} />
      <Route path="/medical-reports" element={<MedicalRecords />} />
      <Route path="/nominee-invite" element={<NomineeInvite />} />

      {/* 5. Role-specific Logins for Hospital Management */}
      <Route path="/hospital-management/:role/login" element={<RoleLogin />} />

      {/* 6. General Login (Fallback & Supabase direct auth) */}
      <Route path="/login" element={<Login />} />

      {/* 7. Hospital Management Platform inside DashboardLayout */}
      <Route element={<DashboardLayout />}>
        <Route path="/hospital-management" element={<HospitalManagement />} />
        <Route path="/hospital-management/:role" element={<HospitalManagement />} />

        {/* Backward Compatibility Redirects */}
        <Route path="/dashboard" element={<Navigate to="/" replace />} />
        <Route path="/patients" element={<Navigate to="/hospital-management?tab=patients" replace />} />
        <Route path="/appointments" element={<Navigate to="/hospital-management?tab=appointments" replace />} />
        <Route path="/staff" element={<Navigate to="/hospital-management?tab=staff" replace />} />
        <Route path="/records" element={<Navigate to="/medical-records" replace />} />
        <Route path="/lab-reports" element={<Navigate to="/hospital-management?tab=lab" replace />} />
        <Route path="/prescriptions" element={<Navigate to="/hospital-management?tab=pharmacy" replace />} />
      </Route>

      {/* Catch-all 404 */}
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <RouteErrorBoundary>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </RouteErrorBoundary>
    </BrowserRouter>
  )
}
