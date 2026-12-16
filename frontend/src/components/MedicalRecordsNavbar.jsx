import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import {
  FileText, ArrowLeft, ShieldCheck, Lock, LogOut,
  User, CheckCircle2, AlertTriangle, ExternalLink
} from 'lucide-react'

export default function MedicalRecordsNavbar({ hasConsent }) {
  const { user, profile, userProfile, signOut } = useAuth()
  const navigate = useNavigate()

  const handleSignOut = async () => {
    await signOut()
    navigate('/medical-records')
  }

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-teal-100 shadow-sm font-sans">
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand & Module Title */}
        <div className="flex items-center gap-3">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center text-white shadow-md shadow-teal-500/20 group-hover:scale-105 transition">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="text-slate-900 font-extrabold text-lg leading-tight tracking-tight flex items-center gap-1.5">
                <span>Arogya</span>
                <span className="text-teal-600 font-bold text-xs uppercase px-2 py-0.5 rounded-md bg-teal-50 border border-teal-200">
                  Health Vault
                </span>
              </div>
              <p className="text-[10px] text-teal-700 font-semibold tracking-wider uppercase">
                Standalone Medical Records
              </p>
            </div>
          </Link>
        </div>

        {/* Center: Security & Consent Indicators */}
        <div className="hidden md:flex items-center gap-3">
          {/* Storage Bucket Badge */}
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-50 border border-slate-200 text-[11px] font-medium text-slate-600">
            <Lock className="w-3.5 h-3.5 text-teal-600" />
            <span>Private Bucket: <strong className="font-mono text-slate-800">medical-reports</strong></span>
          </div>

          {/* Consent Status Badge */}
          {hasConsent ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Consent Verified</span>
            </div>
          ) : (
            <Link
              to="/medical-records/acknowledgement"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[11px] font-medium text-amber-800 transition"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              <span>Consent Required</span>
              <ExternalLink className="w-3 h-3 ml-0.5" />
            </Link>
          )}
        </div>

        {/* Right Section: Back to Home + User Profile & Sign Out */}
        <div className="flex items-center gap-3">
          {/* Back to Home Link */}
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-700 hover:text-teal-700 bg-slate-100 hover:bg-teal-50 border border-slate-200 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Back to Home</span>
          </Link>

          {/* User Profile Pill */}
          {user && (
            <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
              {userProfile?.avatar_url ? (
                <img
                  src={userProfile.avatar_url}
                  alt={userProfile.full_name || 'Vault Owner'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-xl object-cover border border-teal-200 shadow-sm"
                />
              ) : (
                <div className="w-8 h-8 rounded-xl bg-teal-600 text-white flex items-center justify-center font-bold text-xs shadow-sm">
                  {userProfile?.full_name?.[0]?.toUpperCase() || profile?.full_name?.[0]?.toUpperCase() || user?.email?.[0]?.toUpperCase() || 'U'}
                </div>
              )}
              <div className="hidden lg:block text-left">
                <p className="text-xs font-bold text-slate-900 leading-none truncate max-w-[150px]">
                  {userProfile?.full_name || profile?.full_name || user?.email}
                </p>
                <span className="text-[10px] text-teal-600 font-medium truncate block max-w-[150px]">
                  {userProfile?.email || user?.email}
                </span>
              </div>
              <button
                onClick={handleSignOut}
                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition ml-1"
                title="Sign Out of Medical Reports Vault"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
