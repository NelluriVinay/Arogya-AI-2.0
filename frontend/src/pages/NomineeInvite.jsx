/**
 * NomineeInvite.jsx
 * Dedicated `/nominee-invite?token=...` landing page for Nominee Gmail Authentication.
 *
 * Security checks:
 * 1. Nominee signs in using their own Google account (never password sharing).
 * 2. Backend verifies Supabase JWT + SHA-256(token) + invited email === authenticated Google email.
 * 3. Rejects mismatched Gmail accounts, expired invitations, or revoked invitations.
 * 4. Requires explicit Accept / Reject confirmation before linking nominee Supabase user ID.
 */

import { useState, useEffect, useCallback } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import GoogleSignInButton from '../components/GoogleSignInButton'
import LoadingScreen from '../components/LoadingScreen'
import { formatAuthError, parseAuthUrlError } from '../utils/authErrors'
import {
  ShieldCheck, UserCheck, AlertTriangle, CheckCircle2, XCircle,
  ArrowLeft, Lock, Loader2, LogOut, FileText
} from 'lucide-react'

export default function NomineeInvite() {
  const [searchParams] = useSearchParams()
  const token = (searchParams.get('token') || '').trim()
  const navigate = useNavigate()
  const { user, userProfile, loading: authLoading, signInWithGoogle, signOut, getAccessToken } = useAuth()

  const [googleLoading, setGoogleLoading] = useState(false)
  const [checkingInvite, setCheckingInvite] = useState(false)
  const [responding, setResponding] = useState(false)
  const [invitation, setInvitation] = useState(null)
  const [inviteError, setInviteError] = useState(null) // { error, errorType, invitedEmail, signedInEmail }
  const [authUiError, setAuthUiError] = useState('')
  const [decisionSuccess, setDecisionSuccess] = useState(null)

  useEffect(() => {
    const parsed = parseAuthUrlError()
    if (parsed) {
      setAuthUiError(typeof parsed === 'string' ? parsed : parsed.message)
    }
  }, [])

  const loadInvitationPreview = useCallback(async () => {
    if (!user || !token) return
    setCheckingInvite(true)
    setInviteError(null)
    try {
      const accessToken = await getAccessToken()
      if (!accessToken) {
        setInviteError({ error: 'Please sign in with your Google account to verify this invitation.' })
        return
      }
      const res = await fetch('/api/nominee/invitation/preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ token }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        setInvitation(null)
        setInviteError({
          error: data.error || 'Invitation could not be verified.',
          errorType: data.errorType,
          invitedEmail: data.invitedEmail,
          signedInEmail: data.signedInEmail || user.email,
        })
        return
      }
      setInvitation(data.invitation)
    } catch (err) {
      setInviteError({ error: err.message || 'Unable to verify invitation right now.' })
    } finally {
      setCheckingInvite(false)
    }
  }, [getAccessToken, token, user])

  useEffect(() => {
    if (!authLoading && user && token) {
      loadInvitationPreview()
    }
  }, [authLoading, user, token, loadInvitationPreview])

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true)
    setAuthUiError('')
    try {
      const redirectTarget = token
        ? `/nominee-invite?token=${encodeURIComponent(token)}`
        : '/nominee-invite'
      await signInWithGoogle(redirectTarget)
    } catch (err) {
      setAuthUiError(formatAuthError(err))
      setGoogleLoading(false)
    }
  }

  const handleSwitchAccount = async () => {
    await signOut()
    setInvitation(null)
    setInviteError(null)
  }

  const handleRespond = async (decision) => {
    setResponding(true)
    setInviteError(null)
    try {
      const accessToken = await getAccessToken()
      if (!accessToken) throw new Error('Authentication session expired. Sign in with Google again.')

      const res = await fetch('/api/nominee/invitation/respond', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ token, decision }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not record your response.')
      }

      setDecisionSuccess(data.status)
      if (data.status === 'accepted') {
        setTimeout(() => {
          navigate('/medical-records?tab=shared')
        }, 1200)
      }
    } catch (err) {
      setInviteError({ error: err.message || 'Could not process decision.' })
    } finally {
      setResponding(false)
    }
  }

  if (authLoading) {
    return <LoadingScreen message="Verifying Google session for nominee invitation..." />
  }

  return (
    <div className="min-h-screen bg-[#F0F7FD] flex flex-col justify-between p-4 sm:p-8 font-sans">
      <header className="max-w-3xl w-full mx-auto flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shadow-md">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="text-slate-900 font-extrabold text-lg leading-none">Arogya</div>
            <div className="text-teal-700 text-[10px] font-bold tracking-widest uppercase">NOMINEE INVITATION</div>
          </div>
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:text-teal-700 transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Home
        </Link>
      </header>

      <main className="max-w-xl w-full mx-auto my-auto bg-white rounded-3xl shadow-xl border border-slate-200 p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center flex-shrink-0">
            <UserCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">Trusted Nominee Access Invitation</h1>
            <p className="text-xs text-slate-500">
              Sign in with your invited Gmail account to review and accept read-only medical report sharing.
            </p>
          </div>
        </div>

        {!token ? (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
            <span>Missing invitation token. Please open the complete invitation link provided by the patient.</span>
          </div>
        ) : !user ? (
          <div className="space-y-4">
            {authUiError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {authUiError}
              </div>
            )}

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
              <p className="font-semibold text-slate-800 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-teal-600" />
                Google Account Verification Required
              </p>
              <p>
                Sign in with the exact Google / Gmail account that received this invitation. Your Google password is never shared with the patient or stored by Arogya.
              </p>
            </div>

            <GoogleSignInButton
              onClick={handleGoogleSignIn}
              loading={googleLoading}
              label="Continue with Google as Nominee"
            />
          </div>
        ) : checkingInvite ? (
          <div className="py-10 flex flex-col items-center gap-3 text-xs text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-teal-600" />
            <span>Validating invitation token and Google email match…</span>
          </div>
        ) : decisionSuccess === 'accepted' ? (
          <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <h2 className="text-base font-bold text-emerald-950">Invitation Accepted</h2>
            <p className="text-xs text-emerald-800">
              Your Google account ({user.email}) is now linked as a trusted nominee. Redirecting to Shared Medical Reports…
            </p>
            <Link
              to="/medical-records?tab=shared"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold mt-2"
            >
              Open Shared Medical Reports
            </Link>
          </div>
        ) : decisionSuccess === 'rejected' ? (
          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-2">
            <XCircle className="w-10 h-10 text-slate-500 mx-auto" />
            <h2 className="text-base font-bold text-slate-800">Invitation Declined</h2>
            <p className="text-xs text-slate-500">No medical reports have been shared with your account.</p>
          </div>
        ) : inviteError ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-2">
              <div className="flex items-start gap-2 font-bold">
                <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                <span>{inviteError.error}</span>
              </div>
              {inviteError.errorType === 'EMAIL_MISMATCH' && (
                <p className="text-[11px] text-red-700">
                  Signed in as <strong>{inviteError.signedInEmail || user.email}</strong>, but this invitation belongs strictly to <strong>{inviteError.invitedEmail}</strong>.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={handleSwitchAccount}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2 transition"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out & Switch Google Account</span>
            </button>
          </div>
        ) : invitation ? (
          <div className="space-y-5">
            <div className="p-4 rounded-2xl bg-teal-50 border border-teal-200 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-teal-800">Invited By Patient</span>
                <span className="font-bold text-teal-950">{invitation.patient_name}</span>
              </div>
              {invitation.patient_email && (
                <div className="flex items-center justify-between text-teal-800">
                  <span>Patient Email</span>
                  <span>{invitation.patient_email}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-teal-800">
                <span>Verified Nominee Gmail</span>
                <strong>{userProfile?.email || user.email}</strong>
              </div>
              <div className="flex items-center justify-between text-teal-800">
                <span>Invitation Expires</span>
                <span>{new Date(invitation.expires_at).toLocaleDateString()}</span>
              </div>
            </div>

            {invitation.status === 'accepted' ? (
              <div className="text-center space-y-3">
                <p className="text-xs font-semibold text-emerald-700">You have already accepted this invitation.</p>
                <Link
                  to="/medical-records?tab=shared"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition"
                >
                  Open Shared Medical Reports
                </Link>
              </div>
            ) : (
              <>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
                  <p className="font-bold text-slate-800 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
                    Explicit Consent & Access Rules
                  </p>
                  <p>
                    Accepting links your Google ID to this invitation. You will only see individual PDF reports explicitly shared and approved by the patient (downloads remain disabled unless approved). The patient can revoke access at any time.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={responding}
                    onClick={() => handleRespond('reject')}
                    className="py-2.5 px-4 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold transition"
                  >
                    Reject Invitation
                  </button>
                  <button
                    id="accept-nominee-invite-btn"
                    type="button"
                    disabled={responding}
                    onClick={() => handleRespond('accept')}
                    className="py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 transition shadow-sm"
                  >
                    {responding ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    <span>Accept Invitation</span>
                  </button>
                </div>
              </>
            )}
          </div>
        ) : null}
      </main>

      <footer className="text-center text-xs text-slate-400">
        Arogya 2.0 • Secure Token-Verified Nominee Access
      </footer>
    </div>
  )
}
