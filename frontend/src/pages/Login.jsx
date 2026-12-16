import { useState, useEffect } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth, consumeOAuthRedirect } from '../hooks/useAuth'
import { Activity, Eye, EyeOff, Lock, Mail, AlertCircle, CheckCircle, Heart, Shield, Brain, User, UserCheck } from 'lucide-react'
import EmailConfirmationNotice from '../components/EmailConfirmationNotice'
import GoogleSignInButton from '../components/GoogleSignInButton'
import { isEmailNotConfirmedError, parseAuthUrlError, isEmailConfirmedRedirect, formatAuthError } from '../utils/authErrors'

export default function Login() {
  const [isSignUp, setIsSignUp] = useState(false)
  const [fullName, setFullName] = useState('')
  const [selectedRole, setSelectedRole] = useState('patient')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  
  // Email confirmation states
  const [emailNotConfirmed, setEmailNotConfirmed] = useState(false)
  const [showPostRegisterNotice, setShowPostRegisterNotice] = useState(false)
  const [registeredEmail, setRegisteredEmail] = useState('')
  const [urlAuthError, setUrlAuthError] = useState(null)
  const [googleLoading, setGoogleLoading] = useState(false)

  const { user, userProfile, loading: authLoading, error: authError, signIn, signInWithGoogle, signUp, resendConfirmation } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    // 1. Check if user arrived via successful confirmation link (?confirmed=true)
    if (isEmailConfirmedRedirect()) {
      setSuccessMsg('Email verified successfully! You can now sign in to your healthcare portal.')
      setIsSignUp(false)
    }

    // 2. Check if user arrived via expired/invalid confirmation link or Google OAuth error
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

  // If user opens /login while already authenticated, redirect to their dashboard/module
  if (!authLoading && user) {
    const target = consumeOAuthRedirect() || (userProfile?.auth_provider === 'google' ? '/ai-assistant' : '/')
    return <Navigate to={target} replace />
  }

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

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!email || !password) { setError('Please fill in email and password.'); return }
    if (isSignUp && !fullName) { setError('Please enter your full name.'); return }
    
    setLoading(true)
    setError('')
    setSuccessMsg('')
    setEmailNotConfirmed(false)
    try {
      if (isSignUp) {
        const data = await signUp(email, password, { full_name: fullName, role: selectedRole }, '/login')
        if (data?.session) {
          navigate('/')
        } else {
          // If identities is empty array, email is already registered in Supabase
          if (data?.user?.identities && data.user.identities.length === 0) {
            setError('An account with this email already exists. If your email is unconfirmed, you can request a fresh verification link below.')
            setEmailNotConfirmed(true)
          } else {
            // Confirmation email dispatched!
            setRegisteredEmail(email)
            setShowPostRegisterNotice(true)
          }
        }
      } else {
        await signIn(email, password)
        navigate('/')
      }
    } catch (err) {
      if (err.message?.includes('public.profiles')) {
        setError('Database tables not found. Please run the SQL migration (001_init.sql) in your Supabase SQL Editor.')
      } else if (isEmailNotConfirmedError(err)) {
        setEmailNotConfirmed(true)
        setError('')
      } else if (err.message?.toLowerCase().includes('already registered') || err.message?.toLowerCase().includes('already exists')) {
        setError('An account with this email already exists. If your email is unconfirmed, you can request a verification email below instead of registering again.')
        setEmailNotConfirmed(true)
      } else {
        setError(formatAuthError(err))
      }
    } finally {
      setLoading(false)
    }
  }

  const demoAccounts = [
    { role: 'Admin', email: 'admin@arogya.com', color: 'bg-purple-100 text-purple-700 border-purple-200' },
    { role: 'Doctor', email: 'doctor@arogya.com', color: 'bg-teal-100 text-teal-700 border-teal-200' },
    { role: 'Receptionist', email: 'reception@arogya.com', color: 'bg-blue-100 text-blue-700 border-blue-200' },
    { role: 'Lab Staff', email: 'lab@arogya.com', color: 'bg-orange-100 text-orange-700 border-orange-200' },
    { role: 'Patient', email: 'patient@arogya.com', color: 'bg-green-100 text-green-700 border-green-200' },
    { role: 'Pharmacist', email: 'pharmacy@arogya.com', color: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  ]

  const fillDemo = (demoEmail) => {
    setIsSignUp(false)
    setEmail(demoEmail)
    setPassword('Demo@1234')
    setError('')
    setSuccessMsg('')
  }

  return (
    <div className="min-h-screen flex">
      {/* Left Panel — Illustration */}
      <div className="hidden lg:flex lg:w-1/2 gradient-navy flex-col justify-between p-12 relative overflow-hidden">
        {/* Background decoration */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-teal-500/10 rounded-full -translate-y-1/2 translate-x-1/2" />
        <div className="absolute bottom-0 left-0 w-64 h-64 bg-blue-500/10 rounded-full translate-y-1/2 -translate-x-1/2" />

        {/* Logo */}
        <div className="flex items-center gap-3 relative z-10">
          <div className="w-10 h-10 bg-healthcare-teal rounded-xl flex items-center justify-center">
            <Activity className="w-6 h-6 text-white" />
          </div>
          <div>
            <span className="text-2xl font-bold text-white">Arogya</span>
            <span className="text-teal-400 font-light"> 2.0</span>
          </div>
        </div>

        {/* Illustration content */}
        <div className="relative z-10 space-y-8">
          <div>
            <h1 className="text-4xl font-bold text-white leading-tight mb-4">
              Integrated AI<br />
              <span className="text-healthcare-teal">Healthcare</span> Platform
            </h1>
            <p className="text-blue-200 text-lg leading-relaxed">
              Hospital management, medical records, and AI-powered clinical assistance — all in one secure platform.
            </p>
          </div>

          {/* Feature cards */}
          <div className="space-y-4">
            {[
              { icon: Heart, title: 'Hospital Management', desc: 'Patients, appointments, staff in one place' },
              { icon: Shield, title: 'Secure Medical Records', desc: 'HIPAA-compliant document storage with RLS' },
              { icon: Brain, title: 'AI Medical Assistant', desc: 'Report summarization and clinical guidance' },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="flex items-center gap-4 bg-white/8 backdrop-blur rounded-xl p-4">
                <div className="w-10 h-10 bg-healthcare-teal/20 rounded-lg flex items-center justify-center flex-shrink-0">
                  <Icon className="w-5 h-5 text-healthcare-teal" />
                </div>
                <div>
                  <p className="text-white text-sm font-semibold">{title}</p>
                  <p className="text-blue-300 text-xs mt-0.5">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="text-blue-400 text-xs relative z-10">
          © 2026 Arogya Healthcare Platform · BTech Academic Project
        </p>
      </div>

      {/* Right Panel — Login/Register Form */}
      <div className="flex-1 flex flex-col justify-center items-center p-8 bg-white overflow-y-auto">
        {/* Mobile logo */}
        <div className="lg:hidden flex items-center gap-2 mb-8">
          <div className="w-9 h-9 bg-healthcare-navy rounded-xl flex items-center justify-center">
            <Activity className="w-5 h-5 text-healthcare-teal" />
          </div>
          <span className="text-2xl font-bold text-healthcare-navy">Arogya <span className="text-healthcare-teal">2.0</span></span>
        </div>

        <div className="w-full max-w-md">
          {showPostRegisterNotice ? (
            <EmailConfirmationNotice
              email={registeredEmail}
              onResend={resendConfirmation}
              onBackToSignIn={() => {
                setShowPostRegisterNotice(false)
                setIsSignUp(false)
                setSuccessMsg('Once confirmed, enter your password below to sign in.')
              }}
              redirectPath="/login"
              mode="post_register"
            />
          ) : (
            <>
              {/* Header */}
              <div className="mb-6">
                <h2 className="text-2xl font-bold text-slate-900">
                  {isSignUp ? 'Create an account' : 'Welcome back'}
                </h2>
                <p className="text-slate-500 mt-1">
                  {isSignUp ? 'Join the healthcare workspace' : 'Sign in to your healthcare workspace'}
                </p>
              </div>

              {/* Expired / Invalid confirmation link notice */}
              {urlAuthError && (
                <div className="mb-6">
                  <EmailConfirmationNotice
                    email={email}
                    onResend={resendConfirmation}
                    onBackToSignIn={() => setUrlAuthError(null)}
                    redirectPath="/login"
                    mode="expired_link"
                  />
                </div>
              )}

              <div className="mb-5">
                <GoogleSignInButton
                  onClick={handleGoogleLogin}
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

              {/* Tabs */}
              <div className="flex border-b border-slate-200 mb-6">
                <button
                  type="button"
                  onClick={() => { setIsSignUp(false); setError(''); setSuccessMsg(''); setEmailNotConfirmed(false) }}
                  className={`pb-3 px-4 text-sm font-semibold border-b-2 transition-colors ${
                    !isSignUp
                      ? 'border-healthcare-navy text-healthcare-navy'
                      : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => { setIsSignUp(true); setError(''); setSuccessMsg(''); setEmailNotConfirmed(false) }}
                  className={`pb-3 px-4 text-sm font-semibold border-b-2 transition-colors ${
                    isSignUp
                      ? 'border-healthcare-navy text-healthcare-navy'
                      : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  Register New Account
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {emailNotConfirmed && (
                  <EmailConfirmationNotice
                    email={email}
                    onResend={resendConfirmation}
                    redirectPath="/login"
                    mode="banner"
                  />
                )}

                {error && (
                  <div className="flex items-start gap-2.5 bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

            {successMsg && (
              <div className="flex items-center gap-2.5 bg-green-50 text-green-700 border border-green-200 rounded-lg px-4 py-3 text-sm">
                <CheckCircle className="w-4 h-4 flex-shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            {isSignUp && (
              <>
                <div className="form-group">
                  <label className="form-label">Full Name</label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                      placeholder="Dr. Rajesh Sharma"
                      className="form-input pl-10"
                      required
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Role</label>
                  <div className="relative">
                    <UserCheck className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <select
                      value={selectedRole}
                      onChange={e => setSelectedRole(e.target.value)}
                      className="form-input pl-10"
                    >
                      <option value="patient">Patient</option>
                      <option value="doctor">Doctor</option>
                      <option value="receptionist">Receptionist</option>
                      <option value="lab_staff">Lab Staff</option>
                      <option value="admin">Administrator</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            <div className="form-group">
              <label className="form-label">Email address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@hospital.com"
                  className="form-input pl-10"
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="form-input pl-10 pr-10"
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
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

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full justify-center py-2.5 text-sm font-semibold"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  {isSignUp ? 'Creating account…' : 'Signing in…'}
                </span>
              ) : isSignUp ? 'Create Account' : 'Sign In'}
            </button>
          </form>

          {/* Demo accounts (only on Sign In) */}
          {!isSignUp && (
            <div className="mt-8">
              <div className="flex items-center gap-3 mb-3">
                <div className="flex-1 border-t border-slate-200" />
                <span className="text-xs text-slate-400 font-medium">DEMO ACCOUNTS</span>
                <div className="flex-1 border-t border-slate-200" />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {demoAccounts.map(({ role, email: dEmail, color }) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => fillDemo(dEmail)}
                    className={`border rounded-lg px-3 py-2 text-xs font-medium transition-all hover:scale-105 ${color}`}
                  >
                    {role}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-400 text-center mt-2">Password: <code className="bg-slate-100 px-1 rounded">Demo@1234</code></p>
            </div>
          )}

          {/* Connected badge */}
          <div className="mt-6 bg-teal-50 border border-teal-200 rounded-lg p-3 flex items-center justify-between">
            <div>
              <p className="text-xs text-teal-800 font-semibold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-teal-500 animate-pulse" />
                Supabase Connected
              </p>
              <p className="text-xs text-teal-600 truncate max-w-[260px]">
                jntxkclbeqthqfarnjjj.supabase.co
              </p>
            </div>
            <span className="text-xs bg-teal-100 text-teal-800 px-2 py-0.5 rounded font-medium">Active</span>
          </div>
        </>
      )}
    </div>
      </div>
    </div>
  )
}
