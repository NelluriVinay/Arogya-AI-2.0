import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { OLLAMA_TEXT_MODEL } from '../config/ollamaConfig.js'
import GoogleSignInButton from '../components/GoogleSignInButton.jsx'
import { formatAuthError, parseAuthUrlError } from '../utils/authErrors.js'
import {
  Bot, Activity, Lock, Eye, EyeOff, ArrowLeft,
  Sparkles, AlertCircle, CheckCircle2, Cpu
} from 'lucide-react'

export default function AIAssistantAuth({ onAuthenticated }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState('')
  const { signIn, signInWithGoogle, error: authError } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    const urlErr = parseAuthUrlError()
    if (urlErr) {
      setError(typeof urlErr === 'string' ? urlErr : (urlErr.message || 'Google sign-in could not be completed.'))
    }
  }, [])

  useEffect(() => {
    if (authError && !error) {
      setError(typeof authError === 'string' ? authError : String(authError))
    }
  }, [authError])

  const handleGoogleLogin = async () => {
    setGoogleLoading(true)
    setError('')
    try {
      await signInWithGoogle('/ai-assistant')
    } catch (err) {
      setError(formatAuthError(err))
      setGoogleLoading(false)
    }
  }

  const handleLogin = async (e) => {
    e?.preventDefault()
    if (!email || !password) {
      setError('Please provide your Email and Password.')
      return
    }

    setLoading(true)
    setError('')
    try {
      let loginEmail = email.trim()
      if (!loginEmail.includes('@')) {
        loginEmail = `${loginEmail.toLowerCase()}@arogya.com`
      }

      await signIn(loginEmail, password)
      if (onAuthenticated) {
        onAuthenticated()
      } else {
        navigate('/ai-assistant')
      }
    } catch (err) {
      setError(formatAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  const fillDemo = (demoEmail, demoPass) => {
    setEmail(demoEmail)
    setPassword(demoPass)
    setError('')
  }

  return (
    <div className="min-h-screen bg-[#F3F4FD] flex flex-col justify-between p-4 sm:p-6 md:p-8 font-sans">
      {/* Top Header */}
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between pb-6">
        <Link to="/" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-600/30">
            <Bot className="w-6 h-6" />
          </div>
          <div>
            <div className="text-slate-900 font-extrabold text-lg tracking-tight">Arogya</div>
            <div className="text-indigo-600 text-[10px] font-bold tracking-widest uppercase">
              AI ASSISTANT
            </div>
          </div>
        </Link>

        <Link
          to="/"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:text-indigo-700 bg-white/80 hover:bg-white border border-slate-200 shadow-sm transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </Link>
      </header>

      {/* Main Login Card (Matching Reference Image) */}
      <main className="max-w-4xl w-full mx-auto my-auto bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden grid grid-cols-1 md:grid-cols-2">
        {/* Left Side: 3D Robot Illustration */}
        <div className="bg-gradient-to-br from-indigo-50 via-purple-50 to-purple-100/40 p-8 flex flex-col items-center justify-center text-center relative border-b md:border-b-0 md:border-r border-purple-100">
          <img
            src="/ai_assistant_art.jpg"
            alt="AI Assistant 3D Illustration"
            className="w-56 h-56 sm:w-64 sm:h-64 object-contain rounded-2xl shadow-lg border-2 border-white/80"
          />
          <div className="mt-6 space-y-1">
            <h2 className="font-bold text-slate-800 text-base">Local Intelligence Engine</h2>
            <p className="text-xs text-slate-500 max-w-xs">
              Powered by Ollama (<code className="font-mono text-purple-700 font-semibold">{OLLAMA_TEXT_MODEL}</code>). Local clinical information support.
            </p>
          </div>
        </div>

        {/* Right Side: Login Form */}
        <div className="p-8 sm:p-10 flex flex-col justify-between">
          <div>
            <div className="space-y-1">
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Sign in to AI Assistant
              </h1>
              <p className="text-xs text-slate-500">
                Sign in with your Google account to save chat history and access your personal Medical Reports Vault.
              </p>
            </div>

            {error && (
              <div className="mt-4 p-3 bg-red-50 text-red-700 rounded-xl text-xs flex items-center gap-2 border border-red-200">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="mt-5">
              <GoogleSignInButton
                onClick={handleGoogleLogin}
                loading={googleLoading}
                disabled={loading}
              />
            </div>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                or sign in with email
              </span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email
                </label>
                <input
                  id="ai-email-input"
                  type="email"
                  placeholder="name@healthcare.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="ai-password-input"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-slate-600">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Remember me</span>
                </label>
                <button
                  type="button"
                  onClick={() => alert('Password reset verification link dispatched.')}
                  className="text-indigo-600 hover:underline font-medium"
                >
                  Forgot password?
                </button>
              </div>

              <button
                id="ai-submit-btn"
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl transition shadow-md shadow-indigo-600/20 flex items-center justify-center gap-2 mt-2"
              >
                {loading ? 'Authenticating...' : 'Login'}
              </button>
            </form>

            {/* Quick Demo Logins */}
            <div className="mt-5 pt-4 border-t border-slate-100">
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                One-Click Demo Credentials:
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => fillDemo('doctor@arogya.com', 'Demo@1234')}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 transition"
                >
                  Doctor
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('patient@arogya.com', 'Demo@1234')}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 transition"
                >
                  Patient
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('admin@arogya.com', 'Demo@1234')}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 transition"
                >
                  Admin
                </button>
              </div>
            </div>
          </div>

          <div className="pt-6 text-center text-[11px] text-slate-400">
            For patients and authorized healthcare professionals only.
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="max-w-6xl w-full mx-auto pt-6 text-center text-xs text-slate-500">
        Arogya 2.0 • Local AI Inference powered by Ollama ({OLLAMA_TEXT_MODEL})
      </footer>
    </div>
  )
}
