import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import EmailConfirmationNotice from '../components/EmailConfirmationNotice'
import GoogleSignInButton from '../components/GoogleSignInButton'
import {
  isEmailNotConfirmedError,
  parseAuthUrlError,
  isEmailConfirmedRedirect,
  formatAuthError
} from '../utils/authErrors'
import {
  FileText, Eye, EyeOff, ArrowLeft,
  ShieldCheck, AlertCircle, UserPlus, LogIn, BookOpen,
  CheckCircle2, Lock, Globe, Heart
} from 'lucide-react'

export default function MedicalRecordsAuth({ onAuthenticated }) {
  const [mode, setMode] = useState('signin') // 'signin' | 'register' | 'privacy'
  const { signIn, signInWithGoogle, signUp, resendConfirmation, error: authError } = useAuth()
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-teal-50/30 to-emerald-50/20 flex flex-col font-sans">
      {/* Header */}
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-600 flex items-center justify-center text-white shadow-md shadow-teal-600/30">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="text-slate-900 font-extrabold text-lg tracking-tight leading-none">Arogya</div>
            <div className="text-teal-700 text-[10px] font-bold tracking-widest uppercase">MEDICAL RECORDS</div>
          </div>
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-teal-700 bg-white hover:bg-teal-50 border border-slate-200 shadow-sm transition"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Link>
      </header>

      {/* Main Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200/80 overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-5">
            {/* Left Panel */}
            <div className="md:col-span-2 bg-gradient-to-br from-teal-600 via-teal-700 to-emerald-800 p-8 flex flex-col justify-between text-white">
              <div>
                <div className="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center mb-6">
                  <Heart className="w-8 h-8 text-white" />
                </div>
                <h2 className="text-2xl font-black tracking-tight leading-tight mb-3">
                  Your Personal Health Vault
                </h2>
                <p className="text-teal-100 text-sm leading-relaxed">
                  Open-access medical records platform. Anyone can register and manage their own health records securely.
                </p>
              </div>

              <div className="mt-8 space-y-3">
                {[
                  { icon: Globe, text: 'Open public access — no referral needed' },
                  { icon: Lock, text: 'TLS in transit & AES-256 storage at rest' },
                  { icon: ShieldCheck, text: 'Consent-first: you control who sees your data' },
                  { icon: CheckCircle2, text: 'Locally processed AI summaries (Ollama)' },
                ].map(({ icon: Icon, text }, i) => (
                  <div key={i} className="flex items-start gap-3">
                    <div className="w-6 h-6 rounded-lg bg-white/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <Icon className="w-3.5 h-3.5 text-white" />
                    </div>
                    <p className="text-xs text-teal-100 leading-snug">{text}</p>
                  </div>
                ))}
              </div>

              <div className="mt-8 pt-6 border-t border-white/20">
                <p className="text-[11px] text-teal-200">
                  Arogya 2.0 • Identity & Consent Protected
                </p>
              </div>
            </div>

            {/* Right Panel */}
            <div className="md:col-span-3 p-8 flex flex-col">
              {/* Mode Tabs */}
              <div className="flex rounded-2xl bg-slate-100 p-1 gap-1 mb-8">
                {[
                  { id: 'signin', label: 'Sign In', icon: LogIn },
                  { id: 'register', label: 'Create Account', icon: UserPlus },
                  { id: 'privacy', label: 'Privacy', icon: BookOpen },
                ].map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => setMode(id)}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                      mode === id
                        ? 'bg-white text-teal-700 shadow-sm border border-teal-100'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                ))}
              </div>

              {/* Sign In Form */}
              {mode === 'signin' && (
                <SignInForm signIn={signIn} signInWithGoogle={signInWithGoogle} authError={authError} resendConfirmation={resendConfirmation} onAuthenticated={onAuthenticated} navigate={navigate} />
              )}

              {/* Register Form */}
              {mode === 'register' && (
                <RegisterForm signUp={signUp} signIn={signIn} signInWithGoogle={signInWithGoogle} resendConfirmation={resendConfirmation} onAuthenticated={onAuthenticated} navigate={navigate} onSwitchToSignIn={() => setMode('signin')} />
              )}

              {/* Privacy Info */}
              {mode === 'privacy' && <PrivacyInfo />}
            </div>
          </div>
        </div>
      </main>

      <footer className="text-center text-xs text-slate-400 py-4">
        Arogya 2.0 Medical Records • Open Access, Consent-First Platform
      </footer>
    </div>
  )
}

/* ─── Sign In ──────────────────────────────────────────────────── */
function SignInForm({ signIn, signInWithGoogle, authError, resendConfirmation, onAuthenticated, navigate }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState('')
  const [emailNotConfirmed, setEmailNotConfirmed] = useState(false)
  const [urlAuthError, setUrlAuthError] = useState(null)
  const [confirmedSuccess, setConfirmedSuccess] = useState(false)

  useEffect(() => {
    if (isEmailConfirmedRedirect()) {
      setConfirmedSuccess(true)
    }
    const parsedErr = parseAuthUrlError()
    if (parsedErr) {
      const msg = typeof parsedErr === 'string' ? parsedErr : (parsedErr.message || '')
      if (parsedErr.isExpired) {
        setUrlAuthError(parsedErr)
      } else if (msg) {
        setError(msg)
      }
    }
  }, [])

  useEffect(() => {
    if (authError && !error) {
      setError(typeof authError === 'string' ? authError : String(authError))
    }
  }, [authError])

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true)
    setError('')
    try {
      await signInWithGoogle('/medical-records')
    } catch (err) {
      setError(formatAuthError(err))
      setGoogleLoading(false)
    }
  }

  const handleLogin = async (e) => {
    e?.preventDefault()
    if (!email || !password) { setError('Please enter your email and password.'); return }
    setLoading(true); setError(''); setEmailNotConfirmed(false)
    try {
      let loginEmail = email.trim()
      if (!loginEmail.includes('@')) loginEmail = `${loginEmail.toLowerCase()}@arogya.com`
      await signIn(loginEmail, password)
      if (onAuthenticated) onAuthenticated()
      else navigate('/medical-records')
    } catch (err) {
      if (isEmailNotConfirmedError(err)) {
        setEmailNotConfirmed(true)
        setError('')
      } else {
        setError(formatAuthError(err))
      }
    } finally {
      setLoading(false)
    }
  }

  const fillDemo = (e, p) => { setEmail(e); setPassword(p); setError(''); setEmailNotConfirmed(false) }

  return (
    <div className="flex-1">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Welcome back</h1>
        <p className="text-xs text-slate-500 mt-1">Sign in to access your personal health records</p>
      </div>

      {confirmedSuccess && (
        <div className="mb-4 p-3 bg-emerald-50 text-emerald-800 rounded-xl text-xs flex items-center gap-2 border border-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>Email confirmed successfully! You can now sign in with your credentials.</span>
        </div>
      )}

      {urlAuthError && (
        <div className="mb-4">
          <EmailConfirmationNotice
            email={email}
            onResend={resendConfirmation}
            onBackToSignIn={() => setUrlAuthError(null)}
            redirectPath="/medical-records"
            mode="expired_link"
          />
        </div>
      )}

      {emailNotConfirmed && (
        <div className="mb-4">
          <EmailConfirmationNotice
            email={email}
            onResend={resendConfirmation}
            redirectPath="/medical-records"
            mode="banner"
          />
        </div>
      )}

      {error && (
        <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-xs flex items-center gap-2 border border-red-200">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /><span>{error}</span>
        </div>
      )}

      <div className="mb-5">
        <GoogleSignInButton
          onClick={handleGoogleSignIn}
          loading={googleLoading}
          disabled={loading}
        />
      </div>

      <div className="mb-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-slate-200" />
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          or continue with email
        </span>
        <div className="h-px flex-1 bg-slate-200" />
      </div>

      <form onSubmit={handleLogin} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email or Patient ID</label>
          <input
            id="mr-email-input"
            type="text"
            placeholder="name@email.com or PAT-001"
            value={email}
            onChange={e => setEmail(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white transition"
            required
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
          <div className="relative">
            <input
              id="mr-password-input"
              type={showPw ? 'text' : 'password'}
              placeholder="••••••••"
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm pr-10 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white transition"
              required
            />
            <button type="button" onClick={() => setShowPw(!showPw)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          id="mr-submit-btn"
          type="submit"
          disabled={loading}
          className="w-full py-3 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm rounded-xl transition shadow-md shadow-teal-600/20 flex items-center justify-center gap-2 mt-2"
        >
          <LogIn className="w-4 h-4" />
          {loading ? 'Signing in...' : 'Sign In'}
        </button>
      </form>

      <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
        <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Demo Account:</p>
        <button
          type="button"
          onClick={() => fillDemo('patient@arogya.com', 'Demo@1234')}
          className="px-3 py-1 rounded-lg text-xs font-medium bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 transition"
        >
          Fill Demo User (patient@arogya.com)
        </button>
      </div>
    </div>
  )
}

/* ─── Register ─────────────────────────────────────────────────── */
function RegisterForm({ signUp, signIn, signInWithGoogle, resendConfirmation, onAuthenticated, navigate, onSwitchToSignIn }) {
  const [form, setForm] = useState({ fullName: '', email: '', password: '', confirmPassword: '', phone: '' })
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [showConfirmationNotice, setShowConfirmationNotice] = useState(false)
  const [registeredEmail, setRegisteredEmail] = useState('')
  const [consentChecked, setConsentChecked] = useState(false)

  const f = (k) => (e) => setForm(prev => ({ ...prev, [k]: e.target.value }))

  const handleRegister = async (e) => {
    e.preventDefault()
    setError('')
    if (!consentChecked) { setError('Please acknowledge the privacy and consent statement.'); return }
    if (form.password !== form.confirmPassword) { setError('Passwords do not match.'); return }
    if (form.password.length < 8) { setError('Password must be at least 8 characters.'); return }
    setLoading(true)
    try {
      const data = await signUp(form.email, form.password, {
        full_name: form.fullName,
        phone: form.phone,
        role: 'patient',
      }, '/medical-records')

      if (data?.session) {
        setSuccess(true)
        setTimeout(() => {
          if (onAuthenticated) onAuthenticated()
          else navigate('/medical-records/acknowledgement')
        }, 1200)
      } else {
        // Email confirmation is required by Supabase!
        if (data?.user?.identities && data.user.identities.length === 0) {
          setError('An account with this email already exists. If your email is unconfirmed, you can request a new confirmation email below.')
          setRegisteredEmail(form.email)
          setShowConfirmationNotice(true)
        } else {
          setRegisteredEmail(form.email)
          setShowConfirmationNotice(true)
        }
      }
    } catch (err) {
      if (isEmailNotConfirmedError(err)) {
        setRegisteredEmail(form.email)
        setShowConfirmationNotice(true)
      } else if (err.message?.toLowerCase().includes('already registered') || err.message?.toLowerCase().includes('already exists')) {
        setError('An account with this email already exists. If your email is unconfirmed, you can request a verification email below instead of registering again.')
        setRegisteredEmail(form.email)
        setShowConfirmationNotice(true)
      } else {
        setError(formatAuthError(err))
      }
    } finally {
      setLoading(false)
    }
  }

  if (showConfirmationNotice) {
    return (
      <EmailConfirmationNotice
        email={registeredEmail}
        onResend={resendConfirmation}
        onBackToSignIn={onSwitchToSignIn}
        redirectPath="/medical-records"
        mode="post_register"
      />
    )
  }

  if (success) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
        <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mb-4">
          <CheckCircle2 className="w-8 h-8 text-emerald-600" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 mb-2">Account Created!</h2>
        <p className="text-sm text-slate-500">Redirecting to consent acknowledgement...</p>
      </div>
    )
  }

  const handleGoogleSignUp = async () => {
    setGoogleLoading(true)
    setError('')
    try {
      await signInWithGoogle('/medical-records')
    } catch (err) {
      setError(formatAuthError(err))
      setGoogleLoading(false)
    }
  }

  return (
    <div className="flex-1">
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-slate-900">Create Your Account</h1>
        <p className="text-xs text-slate-500 mt-1">Open registration — no hospital referral required</p>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-xs flex items-center gap-2 border border-red-200">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /><span>{error}</span>
        </div>
      )}

      <div className="mb-4">
        <GoogleSignInButton
          onClick={handleGoogleSignUp}
          loading={googleLoading}
          disabled={loading}
        />
      </div>

      <div className="mb-4 flex items-center gap-3">
        <div className="h-px flex-1 bg-slate-200" />
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          or register with email
        </span>
        <div className="h-px flex-1 bg-slate-200" />
      </div>

      <form onSubmit={handleRegister} className="space-y-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
          <input
            id="reg-fullname"
            type="text"
            placeholder="Your full legal name"
            value={form.fullName}
            onChange={f('fullName')}
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 transition"
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address *</label>
            <input
              id="reg-email"
              type="email"
              placeholder="your@email.com"
              value={form.email}
              onChange={f('email')}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 transition"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Phone (optional)</label>
            <input
              id="reg-phone"
              type="tel"
              placeholder="+91 98765 43210"
              value={form.phone}
              onChange={f('phone')}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 transition"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Password *</label>
            <div className="relative">
              <input
                id="reg-password"
                type={showPw ? 'text' : 'password'}
                placeholder="Min. 8 characters"
                value={form.password}
                onChange={f('password')}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm pr-9 focus:outline-none focus:ring-2 focus:ring-teal-500 transition"
                required
              />
              <button type="button" onClick={() => setShowPw(!showPw)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                {showPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm Password *</label>
            <input
              id="reg-confirm-password"
              type="password"
              placeholder="Repeat password"
              value={form.confirmPassword}
              onChange={f('confirmPassword')}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 transition"
              required
            />
          </div>
        </div>

        {/* Consent Checkbox */}
        <label className="flex items-start gap-3 p-3 rounded-xl border border-teal-200 bg-teal-50/50 cursor-pointer hover:bg-teal-50 transition mt-1">
          <input
            id="reg-consent"
            type="checkbox"
            checked={consentChecked}
            onChange={e => setConsentChecked(e.target.checked)}
            className="mt-0.5 rounded text-teal-600 focus:ring-teal-500"
          />
          <span className="text-xs text-slate-700 leading-snug">
            <strong>I acknowledge and consent</strong> that my personal health records will be stored securely in this platform. I understand I control access and can delete my data at any time. I have read the{' '}
            <button type="button" className="text-teal-700 underline font-medium"
              onClick={() => window.open('/medical-records/acknowledgement', '_blank')}>
              Privacy & Consent Policy
            </button>.
          </span>
        </label>

        <button
          id="reg-submit-btn"
          type="submit"
          disabled={loading || !consentChecked}
          className="w-full py-3 bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold text-sm rounded-xl transition shadow-md shadow-teal-600/20 flex items-center justify-center gap-2"
        >
          <UserPlus className="w-4 h-4" />
          {loading ? 'Creating Account...' : 'Create My Health Account'}
        </button>
      </form>
    </div>
  )
}

/* ─── Privacy Info ─────────────────────────────────────────────── */
function PrivacyInfo() {
  return (
    <div className="flex-1 overflow-y-auto space-y-5 pr-1">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Privacy & Data Policy</h1>
        <p className="text-xs text-slate-500 mt-1">How we protect your health information</p>
      </div>

      {[
        {
          icon: Globe,
          title: 'Open-Access Registration',
          color: 'teal',
          text: 'Anyone can create an account to securely manage their own medical records. No hospital referral, staff invitation, or Aadhaar number alone is required to register or access your personal records.',
        },
        {
          icon: Lock,
          title: 'Encrypted Storage',
          color: 'blue',
          text: 'All records, documents, and uploads are stored with Supabase private storage with row-level security. Only you and explicitly authorized doctors can access your files.',
        },
        {
          icon: ShieldCheck,
          title: 'Explicit Consent Required',
          color: 'emerald',
          text: 'Before any healthcare professional views your records, explicit written consent acknowledgement is required. You may revoke access at any time from your settings.',
        },
        {
          icon: CheckCircle2,
          title: 'Local AI Processing',
          color: 'purple',
          text: `AI-powered record summarization is performed by Ollama ${OLLAMA_TEXT_MODEL} running locally on-device. Your medical data is NEVER sent to external AI providers (Google, OpenAI, etc.).`,
        },
        {
          icon: FileText,
          title: 'Your Data Rights',
          color: 'amber',
          text: 'You may download, update, or delete your records at any time. For formal data deletion requests, contact the platform administrator. Aadhaar numbers alone are never used as sole access credentials.',
        },
      ].map(({ icon: Icon, title, color, text }) => (
        <div key={title} className={`p-4 rounded-2xl bg-${color}-50/60 border border-${color}-100 flex gap-4`}>
          <div className={`w-10 h-10 rounded-xl bg-${color}-100 flex items-center justify-center flex-shrink-0 mt-0.5`}>
            <Icon className={`w-5 h-5 text-${color}-600`} />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 mb-1">{title}</p>
            <p className="text-xs text-slate-600 leading-relaxed">{text}</p>
          </div>
        </div>
      ))}

      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500 text-center">
        For a college demonstration: simulated verification uses synthetic test data only. No real patient data is processed.
      </div>
    </div>
  )
}
import { OLLAMA_TEXT_MODEL } from '../config/ollamaConfig.js'
