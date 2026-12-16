import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useMedicalVault } from '../hooks/useMedicalVault'
import { OLLAMA_TEXT_MODEL } from '../config/ollamaConfig.js'
import {
  ShieldCheck, FileText, Lock, Globe, CheckCircle2, AlertTriangle,
  ArrowLeft, ArrowRight, BookOpen, Heart, UserCheck, Eye, Loader2
} from 'lucide-react'

const CONSENT_SECTIONS = [
  {
    id: 'data_ownership',
    icon: Globe,
    color: 'teal',
    title: 'Data Ownership & Control',
    body: `You are the sole owner of your health records stored in this platform. You decide who can access, view, or download your records. You can revoke access or delete your data at any time without justification.`,
  },
  {
    id: 'storage_security',
    icon: Lock,
    color: 'blue',
    title: 'Secure Encrypted Storage',
    body: `All documents and records you upload are stored in Supabase private storage with AES-256 encryption at rest and TLS encryption in transit. Row-level security restricts access exclusively to your authenticated user folder.`,
  },
  {
    id: 'ai_processing',
    icon: Eye,
    color: 'purple',
    title: 'Local AI Summarization',
    body: `Whenever you request an AI-powered summary of your records, the processing is performed exclusively by Ollama ${OLLAMA_TEXT_MODEL} running locally on this device. Your medical data is NEVER transmitted to Google, OpenAI, OpenRouter, or any external AI service.`,
  },
  {
    id: 'doctor_sharing',
    icon: UserCheck,
    color: 'emerald',
    title: 'Doctor Access & Sharing',
    body: `If you choose to share records with a healthcare professional, you must explicitly confirm a consent token. Doctors can only view the records you specifically authorize. Sharing can be revoked at any time from your records dashboard.`,
  },
  {
    id: 'identity_verification',
    icon: ShieldCheck,
    color: 'amber',
    title: 'Identity & Access Policy',
    body: `An Aadhaar number alone is never sufficient to access, view, or modify your records. Date of birth alone is never used as a password. Multi-factor verification is required for sensitive clinical notes. For college demonstrations, simulated verification using clearly-labelled synthetic data is used.`,
  },
  {
    id: 'your_rights',
    icon: BookOpen,
    color: 'rose',
    title: 'Your Rights',
    body: `You have the right to: view all data stored about you, download a complete copy of your records, correct inaccurate information, delete your account and all associated data, and withdraw consent at any time. Contact the platform administrator for formal deletion requests.`,
  },
]

export default function MedicalRecordsAcknowledgement() {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const { recordConsent } = useMedicalVault()
  const [checkedIds, setCheckedIds] = useState(new Set())
  const [finalAcknowledged, setFinalAcknowledged] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [persisting, setPersisting] = useState(false)
  const [persistError, setPersistError] = useState('')

  const allChecked = CONSENT_SECTIONS.every(s => checkedIds.has(s.id)) && finalAcknowledged

  const toggle = (id) => {
    setCheckedIds(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const handleProceed = async () => {
    if (!allChecked || !user) return
    setPersisting(true)
    setPersistError('')
    try {
      // Write consent_acknowledgements row — context: personal_document_upload
      await recordConsent(
        'personal_document_upload',
        Array.from(checkedIds)
      )
      setSubmitted(true)
      setTimeout(() => navigate('/medical-records'), 1500)
    } catch (err) {
      setPersistError(`Could not save acknowledgement: ${err.message}`)
    } finally {
      setPersisting(false)
    }
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-teal-50 to-emerald-50 flex items-center justify-center font-sans">
        <div className="text-center space-y-4 p-8">
          <div className="w-20 h-20 rounded-full bg-emerald-100 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-10 h-10 text-emerald-600" />
          </div>
          <h2 className="text-2xl font-black text-slate-900">Consent Acknowledged</h2>
          <p className="text-slate-500 text-sm">Opening your personal health records dashboard...</p>
          <div className="w-8 h-1 bg-teal-400 rounded-full mx-auto animate-pulse" />
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-teal-50/20 to-emerald-50/10 font-sans">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-600 flex items-center justify-center text-white shadow-md shadow-teal-600/30">
              <Heart className="w-4 h-4" />
            </div>
            <div>
              <div className="text-slate-900 font-extrabold text-sm tracking-tight leading-none">Arogya</div>
              <div className="text-teal-700 text-[9px] font-bold tracking-widest uppercase">MEDICAL RECORDS</div>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            {user && (
              <span className="text-xs text-slate-500 hidden sm:block">
                Signed in as <strong>{profile?.full_name ?? user.email}</strong>
              </span>
            )}
            <Link
              to="/medical-records"
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-teal-700 bg-slate-100 hover:bg-teal-50 border border-slate-200 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Records
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
        {/* Title Section */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-teal-100 text-teal-800 text-xs font-semibold mb-4 border border-teal-200">
            <ShieldCheck className="w-4 h-4" />
            Privacy & Consent Acknowledgement
          </div>
          <h1 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight leading-tight">
            Your Health, Your Control
          </h1>
          <p className="text-slate-500 text-sm mt-3 max-w-xl mx-auto leading-relaxed">
            Before accessing your personal health records dashboard, please read and individually acknowledge each section of our privacy and consent policy.
          </p>
        </div>

        {/* Progress Bar */}
        <div className="mb-8 bg-slate-100 rounded-full h-2 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-teal-500 to-emerald-500 rounded-full transition-all duration-500"
            style={{ width: `${(checkedIds.size / CONSENT_SECTIONS.length) * 100}%` }}
          />
        </div>
        <p className="text-xs text-slate-400 text-right -mt-6 mb-8">
          {checkedIds.size}/{CONSENT_SECTIONS.length} sections acknowledged
        </p>

        {/* Consent Sections */}
        <div className="space-y-4 mb-8">
          {CONSENT_SECTIONS.map(({ id, icon: Icon, color, title, body }) => {
            const checked = checkedIds.has(id)
            return (
              <div
                key={id}
                className={`rounded-2xl border p-5 transition-all cursor-pointer ${
                  checked
                    ? 'bg-emerald-50/70 border-emerald-200 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-teal-200 hover:shadow-sm'
                }`}
                onClick={() => toggle(id)}
              >
                <div className="flex items-start gap-4">
                  <div className={`w-10 h-10 rounded-xl bg-${color}-100 flex items-center justify-center flex-shrink-0 mt-0.5`}>
                    <Icon className={`w-5 h-5 text-${color}-600`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-bold text-slate-900 text-sm">{title}</h3>
                      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-all ${
                        checked ? 'bg-emerald-500 border-emerald-500' : 'border-slate-300'
                      }`}>
                        {checked && <CheckCircle2 className="w-3.5 h-3.5 text-white" />}
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 mt-2 leading-relaxed">{body}</p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Final Acknowledgement */}
        <div className={`rounded-2xl border-2 p-6 transition-all mb-8 ${
          finalAcknowledged
            ? 'bg-teal-50 border-teal-300'
            : 'bg-white border-slate-200'
        }`}>
          <label className="flex items-start gap-4 cursor-pointer">
            <input
              id="final-consent-checkbox"
              type="checkbox"
              checked={finalAcknowledged}
              onChange={e => setFinalAcknowledged(e.target.checked)}
              className="mt-1 w-5 h-5 rounded text-teal-600 focus:ring-teal-500 border-slate-300"
            />
            <div>
              <p className="font-bold text-slate-900 text-sm mb-1">Final Consent Acknowledgement</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                I, <strong>{profile?.full_name ?? 'the account holder'}</strong>, have read and understood all sections of this privacy policy. I explicitly acknowledge that I grant this platform the right to store my health records solely for my personal use, and I understand my rights to access, correct, and delete my data at any time. I confirm that no Aadhaar number alone will be used to grant access to my records.
              </p>
            </div>
          </label>
        </div>

        {/* Disclaimer */}
        {!user && (
          <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 border border-amber-200 mb-6">
            <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-amber-900 mb-1">Sign in required to proceed</p>
              <p className="text-xs text-amber-700">
                You need to <Link to="/medical-records" className="underline font-semibold">sign in or create an account</Link> before acknowledging consent.
              </p>
            </div>
          </div>
        )}

        {/* CTA */}
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <Link
            to="/medical-records"
            className="sm:w-auto w-full text-center px-5 py-3 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition"
          >
            Skip for Now
          </Link>
          <button
            id="proceed-btn"
            onClick={handleProceed}
            disabled={!allChecked || !user || persisting}
            className={`sm:flex-1 w-full py-3 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-lg ${
              allChecked && user
                ? 'bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white shadow-teal-500/30 hover:shadow-teal-500/40'
                : 'bg-slate-100 text-slate-400 cursor-not-allowed shadow-none'
            }`}
          >
            {persisting ? (
              <><Loader2 className="w-5 h-5 animate-spin" /> Saving acknowledgement…</>
            ) : (
              <>
                <ShieldCheck className="w-5 h-5" />
                {allChecked && user
                  ? 'I Acknowledge — Open My Health Dashboard'
                  : `${CONSENT_SECTIONS.length - checkedIds.size} section(s) remaining`}
                {allChecked && user && <ArrowRight className="w-4 h-4" />}
              </>
            )}
          </button>
        </div>

        {persistError && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 mt-3">
            <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
            <p className="text-xs text-red-700">{persistError}</p>
          </div>
        )}

        <p className="text-center text-[11px] text-slate-400 mt-6">
          Arogya 2.0 • Consent acknowledgement is logged securely for your protection
        </p>
      </main>
    </div>
  )
}
