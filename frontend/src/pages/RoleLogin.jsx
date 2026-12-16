import { useState, useEffect } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import {
  Stethoscope, User, Calendar, FlaskConical, ArrowLeft,
  Building2, Lock, Eye, EyeOff, AlertCircle, CheckCircle2, ShieldCheck, Pill
} from 'lucide-react'
import EmailConfirmationNotice from '../components/EmailConfirmationNotice'
import { formatAuthError } from '../utils/authErrors'

const roleConfigs = {
  admin: {
    title: 'Hospital Administrator Login',
    roleLabel: 'Administrator',
    roleKey: 'admin',
    subtitle: 'Manage hospital operations, staff roster, and system oversight',
    demoEmail: 'admin@arogya.com',
    demoPass: 'Demo@1234',
    icon: Building2,
    themeColor: 'purple',
    iconBg: 'bg-purple-100 text-purple-700 border-purple-200',
    btnBg: 'bg-purple-600 hover:bg-purple-700',
    ringColor: 'focus:ring-purple-500',
    targetRoute: '/hospital-management/admin',
  },
  doctor: {
    title: 'Doctor Portal Login',
    roleLabel: 'Doctor',
    roleKey: 'doctor',
    subtitle: 'Access patient records, consultations, and treatment plans',
    demoEmail: 'doctor@arogya.com',
    demoPass: 'Demo@1234',
    icon: Stethoscope,
    themeColor: 'blue',
    iconBg: 'bg-blue-100 text-blue-700 border-blue-200',
    btnBg: 'bg-blue-600 hover:bg-blue-700',
    ringColor: 'focus:ring-blue-500',
    targetRoute: '/hospital-management/doctor',
  },
  patient: {
    title: 'Patient Portal Login',
    roleLabel: 'Patient',
    roleKey: 'patient',
    subtitle: 'View prescriptions, medical records, and book appointments',
    demoEmail: 'patient@arogya.com',
    demoPass: 'Demo@1234',
    icon: User,
    themeColor: 'teal',
    iconBg: 'bg-teal-100 text-teal-700 border-teal-200',
    btnBg: 'bg-teal-600 hover:bg-teal-700',
    ringColor: 'focus:ring-teal-500',
    targetRoute: '/hospital-management/patient',
  },
  receptionist: {
    title: 'Receptionist Portal Login',
    roleLabel: 'Receptionist',
    roleKey: 'receptionist',
    subtitle: 'Manage admissions, schedule appointments, and front-desk queue',
    demoEmail: 'reception@arogya.com',
    demoPass: 'Demo@1234',
    icon: Calendar,
    themeColor: 'purple',
    iconBg: 'bg-blue-100 text-blue-700 border-blue-200',
    btnBg: 'bg-blue-600 hover:bg-blue-700',
    ringColor: 'focus:ring-blue-500',
    targetRoute: '/hospital-management/receptionist',
  },
  lab: {
    title: 'Lab Technician Portal Login',
    roleLabel: 'Lab Technician',
    roleKey: 'lab_staff',
    subtitle: 'Process test orders, collect samples, and publish diagnostics',
    demoEmail: 'lab@arogya.com',
    demoPass: 'Demo@1234',
    icon: FlaskConical,
    themeColor: 'orange',
    iconBg: 'bg-orange-100 text-orange-600 border-orange-200',
    btnBg: 'bg-orange-500 hover:bg-orange-600',
    ringColor: 'focus:ring-orange-500',
    targetRoute: '/hospital-management/lab',
  },
  pharmacy: {
    title: 'Pharmacy & Medical Shop Login',
    roleLabel: 'Pharmacist',
    roleKey: 'pharmacist',
    subtitle: 'Dispense doctor prescriptions and manage medicine stock',
    demoEmail: 'pharmacy@arogya.com',
    demoPass: 'Demo@1234',
    icon: Pill,
    themeColor: 'emerald',
    iconBg: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    btnBg: 'bg-emerald-600 hover:bg-emerald-700',
    ringColor: 'focus:ring-emerald-500',
    targetRoute: '/hospital-management/pharmacy',
  },
  pharmacist: {
    title: 'Pharmacy & Medical Shop Login',
    roleLabel: 'Pharmacist',
    roleKey: 'pharmacist',
    subtitle: 'Dispense doctor prescriptions and manage medicine stock',
    demoEmail: 'pharmacy@arogya.com',
    demoPass: 'Demo@1234',
    icon: Pill,
    themeColor: 'emerald',
    iconBg: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    btnBg: 'bg-emerald-600 hover:bg-emerald-700',
    ringColor: 'focus:ring-emerald-500',
    targetRoute: '/hospital-management/pharmacy',
  },
}

export default function RoleLogin() {
  const { role = 'doctor' } = useParams()
  const config = roleConfigs[role] || roleConfigs.doctor
  const Icon = config.icon

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [emailNotConfirmed, setEmailNotConfirmed] = useState(false)
  const { signIn, resendConfirmation } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    // Autofill demo for convenient review
    setEmail(config.demoEmail)
    setPassword(config.demoPass)
    setError('')
    setEmailNotConfirmed(false)
  }, [role])

  const handleLogin = async (e) => {
    e?.preventDefault()
    if (!email || !password) {
      setError('Please provide your email and password.')
      return
    }

    setLoading(true)
    setError('')
    setEmailNotConfirmed(false)
    try {
      await signIn(email.trim(), password)
      navigate(config.targetRoute || '/hospital-management')
    } catch (err) {
      if (err.message && err.message.toLowerCase().includes('not confirmed')) {
        setEmailNotConfirmed(true)
        setError('')
      } else {
        setError(formatAuthError(err))
      }
    } finally {
      setLoading(false)
    }
  }

  const handleQuickDemo = () => {
    setEmail(config.demoEmail)
    setPassword(config.demoPass)
    setError('')
  }

  return (
    <div className="min-h-screen bg-[#F0F7FD] flex flex-col justify-between p-4 sm:p-6 md:p-8 font-sans">
      {/* Top Header */}
      <header className="max-w-4xl w-full mx-auto flex items-center justify-between pb-6">
        <Link to="/" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-600/30">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <div className="text-slate-900 font-extrabold text-lg tracking-tight">Arogya</div>
            <div className="text-blue-700 text-[10px] font-bold tracking-widest uppercase">
              HOSPITAL MANAGEMENT
            </div>
          </div>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            to="/hospital-management"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 hover:text-blue-700 bg-white/80 hover:bg-white border border-slate-200 shadow-sm transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Change Role</span>
          </Link>
          <Link
            to="/"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 hover:text-blue-700 bg-white/80 hover:bg-white border border-slate-200 shadow-sm transition"
          >
            <span>Home</span>
          </Link>
        </div>
      </header>

      {/* Main Login Card */}
      <main className="max-w-md w-full mx-auto my-auto bg-white rounded-3xl shadow-xl border border-slate-200/90 p-8 sm:p-10 animate-fade-in">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className={`w-16 h-16 rounded-2xl border-2 flex items-center justify-center shadow-sm ${config.iconBg}`}>
            <Icon className="w-8 h-8" />
          </div>
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Role-Specific Access
            </span>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
              {config.title}
            </h1>
            <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
              {config.subtitle}
            </p>
          </div>
        </div>

        {emailNotConfirmed && (
          <div className="mt-5">
            <EmailConfirmationNotice
              email={email}
              onResend={resendConfirmation}
              redirectPath={`/hospital-management/${role}/login`}
              mode="banner"
            />
          </div>
        )}

        {error && (
          <div className="mt-5 p-3 bg-red-50 text-red-700 rounded-xl text-xs flex items-center gap-2 border border-red-200">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Work Email / Username
            </label>
            <input
              id="role-email-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={`w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 ${config.ringColor} focus:bg-white transition`}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                id="role-password-input"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 ${config.ringColor} focus:bg-white transition pr-10`}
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
            id="role-submit-btn"
            type="submit"
            disabled={loading}
            className={`w-full py-3 ${config.btnBg} text-white font-semibold text-sm rounded-xl transition shadow-md flex items-center justify-center gap-2 mt-2`}
          >
            {loading ? 'Verifying Credentials...' : `Sign in as ${config.roleLabel}`}
          </button>
        </form>

        {/* Quick Demo Credentials Button */}
        <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
          <span className="text-[11px] text-slate-400">Pre-filled with demo account:</span>
          <button
            type="button"
            onClick={handleQuickDemo}
            className="text-xs font-semibold text-blue-600 hover:underline"
          >
            Use {config.demoEmail.split('@')[0]}
          </button>
        </div>
      </main>

      {/* Footer */}
      <footer className="max-w-4xl w-full mx-auto pt-6 text-center text-xs text-slate-500">
        Arogya 2.0 • Role Guarded Authentication System
      </footer>
    </div>
  )
}
