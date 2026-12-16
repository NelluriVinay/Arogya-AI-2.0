import { useState, useEffect } from 'react'
import { Mail, CheckCircle2, AlertTriangle, RefreshCw, ArrowLeft, Send, Sparkles, FolderSearch } from 'lucide-react'
import { isRateLimitError, extractRateLimitSeconds } from '../utils/authErrors'

/**
 * EmailConfirmationNotice
 * 
 * Reusable clinical-grade notice and resend panel for:
 * 1. Post-registration email verification instructions
 * 2. Unconfirmed email banner during sign-in attempts
 * 3. Expired/invalid confirmation link recovery
 * 
 * Guarantees:
 * - Persistent 60-second cooldown across reloads via sessionStorage
 * - Dynamic extraction of Supabase rate-limit countdown seconds
 * - Disables resend button during cooldown with visible live countdown
 * - Explicit prominent guidance on checking Spam and Junk folders
 */
export default function EmailConfirmationNotice({
  email,
  onResend,
  onBackToSignIn,
  onEditEmail,
  redirectPath = '/login',
  mode = 'post_register', // 'post_register' | 'banner' | 'expired_link'
}) {
  const [resending, setResending] = useState(false)
  const [resendStatus, setResendStatus] = useState(null) // { success: boolean, message: string }
  const [currentEmail, setCurrentEmail] = useState(email || '')
  const [isEditingEmail, setIsEditingEmail] = useState(false)

  const getStoredCooldown = (em) => {
    if (!em || typeof window === 'undefined') return 0
    try {
      const stored = sessionStorage.getItem(`arogya_cooldown_${em.toLowerCase().trim()}`)
      if (!stored) return 0
      const remaining = Math.ceil((Number(stored) - Date.now()) / 1000)
      return remaining > 0 ? remaining : 0
    } catch {
      return 0
    }
  }

  const setStoredCooldown = (em, seconds) => {
    if (!em || typeof window === 'undefined') return
    try {
      sessionStorage.setItem(`arogya_cooldown_${em.toLowerCase().trim()}`, String(Date.now() + seconds * 1000))
    } catch {}
  }

  const [cooldown, setCooldown] = useState(() => {
    const existing = getStoredCooldown(email)
    if (existing > 0) return existing
    if (mode === 'post_register' && email) {
      setStoredCooldown(email, 60)
      return 60
    }
    return 0
  })

  // Synchronize when email or mode changes
  useEffect(() => {
    if (email) {
      setCurrentEmail(email)
      const existing = getStoredCooldown(email)
      if (existing > 0) {
        setCooldown(existing)
      } else if (mode === 'post_register') {
        setStoredCooldown(email, 60)
        setCooldown(60)
      }
    }
  }, [email, mode])

  // Countdown timer for resend rate limit cooldown
  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setInterval(() => {
      setCooldown(c => Math.max(0, c - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [cooldown])

  const handleResend = async () => {
    if (cooldown > 0 || resending || !currentEmail) return
    setResending(true)
    setResendStatus(null)

    try {
      await onResend(currentEmail.trim(), redirectPath)
      setStoredCooldown(currentEmail, 60)
      setCooldown(60)
      setResendStatus({
        success: true,
        message: `Fresh verification link dispatched to ${currentEmail.trim()}! Please check your Primary inbox and Spam folder.`
      })
    } catch (err) {
      const isRate = isRateLimitError(err)
      const seconds = extractRateLimitSeconds(err)
      if (isRate) {
        setStoredCooldown(currentEmail, seconds)
        setCooldown(seconds)
      }
      const msg = isRate
        ? `For security purposes, you can only request a confirmation email once every ${seconds} seconds. Please check your spam folder or wait for the countdown.`
        : (err.message || 'Unable to send confirmation email. Please check your network and try again.')
      setResendStatus({
        success: false,
        message: msg
      })
    } finally {
      setResending(false)
    }
  }

  // ── Mode 1: Compact Banner (Used inside Login / RoleLogin forms) ─────────────
  if (mode === 'banner') {
    return (
      <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 space-y-3 animate-fade-in text-xs">
        <div className="flex items-start gap-2.5">
          <Mail className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-bold text-amber-950">Email Confirmation Required</p>
            <p className="text-amber-800 mt-0.5 leading-relaxed">
              Your account has been created, but your email address (<strong>{currentEmail}</strong>) is not yet confirmed.
            </p>
            <p className="text-amber-700 text-[11px] mt-1 font-medium">
              💡 Please check your <strong>Primary inbox</strong> and your <strong>Spam / Junk folder</strong> for the confirmation link.
            </p>
          </div>
        </div>

        {resendStatus && (
          <div className={`p-2.5 rounded-xl text-[11px] flex items-center gap-2 ${
            resendStatus.success
              ? 'bg-emerald-100/70 text-emerald-900 border border-emerald-300'
              : 'bg-red-100/70 text-red-900 border border-red-300'
          }`}>
            {resendStatus.success ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 flex-shrink-0" /> : <AlertTriangle className="w-3.5 h-3.5 text-red-700 flex-shrink-0" />}
            <span>{resendStatus.message}</span>
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            id="banner-resend-btn"
            type="button"
            onClick={handleResend}
            disabled={resending || cooldown > 0}
            className={`px-3.5 py-2 rounded-xl font-semibold text-[11px] transition flex items-center gap-1.5 shadow-sm ${
              cooldown > 0 || resending
                ? 'bg-amber-100 text-amber-500 cursor-not-allowed border border-amber-200'
                : 'bg-amber-600 hover:bg-amber-700 text-white'
            }`}
          >
            {resending ? (
              <RefreshCw className="w-3 h-3 animate-spin" />
            ) : (
              <Send className="w-3 h-3" />
            )}
            {cooldown > 0 ? `Resend available in ${cooldown}s` : 'Resend Confirmation Email'}
          </button>
        </div>
      </div>
    )
  }

  // ── Mode 2 & 3: Full Card (Post-Registration or Expired Link) ────────────────
  return (
    <div className="p-6 md:p-8 rounded-3xl bg-white border border-slate-200/90 shadow-xl space-y-6 text-center animate-fade-in max-w-lg mx-auto">
      {/* Icon */}
      <div className="relative mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center text-white shadow-lg shadow-teal-500/25">
        <Mail className="w-8 h-8" />
        <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-white text-teal-600 border border-teal-200 flex items-center justify-center shadow-sm">
          <Sparkles className="w-3.5 h-3.5" />
        </div>
      </div>

      {/* Headings */}
      <div className="space-y-1.5">
        <h2 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
          {mode === 'expired_link' ? 'Verification Link Expired' : 'Verify Your Email Address'}
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 max-w-sm mx-auto leading-relaxed">
          {mode === 'expired_link'
            ? 'Your verification token has expired or was already used. Please request a new confirmation link.'
            : 'We sent a secure confirmation link to your email address to activate your account.'}
        </p>
      </div>

      {/* Recipient Email Chip */}
      <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-700 space-y-2">
        <div className="flex items-center justify-center gap-2">
          <span className="text-slate-400 font-medium">Recipient:</span>
          {isEditingEmail ? (
            <input
              type="email"
              value={currentEmail}
              onChange={e => setCurrentEmail(e.target.value)}
              className="px-2.5 py-1 bg-white border border-teal-400 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-teal-500"
              placeholder="name@email.com"
            />
          ) : (
            <span className="font-bold text-teal-800 break-all">{currentEmail || 'Your email'}</span>
          )}
          <button
            type="button"
            onClick={() => setIsEditingEmail(!isEditingEmail)}
            className="text-[11px] text-teal-600 hover:text-teal-800 underline font-medium ml-1"
          >
            {isEditingEmail ? 'Done' : 'Change'}
          </button>
        </div>
      </div>

      {/* Prominent Inbox & Spam Guidance Box */}
      <div className="p-4 bg-teal-50/70 border border-teal-200 rounded-2xl text-left space-y-2">
        <p className="font-bold text-xs text-teal-950 flex items-center gap-1.5">
          <FolderSearch className="w-4 h-4 text-teal-700 flex-shrink-0" />
          Instructions to complete verification:
        </p>
        <ul className="text-xs text-teal-900 space-y-1.5 list-disc list-inside">
          <li>Check your <strong>Primary inbox</strong> for the confirmation message.</li>
          <li>
            <strong className="text-amber-900 bg-amber-100/90 px-1.5 py-0.5 rounded">Important: Check your Spam or Junk folder</strong> if you do not see it within 1-2 minutes.
          </li>
          <li>Click the secure confirmation link to activate your account.</li>
          <li>Once activated, return to Arogya 2.0 to sign in.</li>
        </ul>
      </div>

      {/* Feedback banner */}
      {resendStatus && (
        <div className={`p-3 rounded-xl text-xs flex items-center gap-2 text-left ${
          resendStatus.success
            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
            : 'bg-red-50 text-red-700 border border-red-200'
        }`}>
          {resendStatus.success ? <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" /> : <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />}
          <span className="leading-snug">{resendStatus.message}</span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="space-y-3 pt-1">
        <button
          id="resend-confirmation-btn"
          type="button"
          onClick={handleResend}
          disabled={resending || cooldown > 0 || !currentEmail}
          className={`w-full py-3 font-bold text-xs sm:text-sm rounded-xl transition flex items-center justify-center gap-2 ${
            cooldown > 0 || resending
              ? 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200 shadow-none'
              : 'bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white shadow-md shadow-teal-600/20'
          }`}
        >
          {resending ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Sending verification link…</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              <span>{cooldown > 0 ? `Resend available in ${cooldown}s` : 'Resend Confirmation Email'}</span>
            </>
          )}
        </button>

        {onBackToSignIn && (
          <button
            type="button"
            onClick={onBackToSignIn}
            className="w-full py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold text-xs transition flex items-center justify-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
          </button>
        )}
      </div>

      {/* Footnote */}
      <div className="pt-2 text-[11px] text-slate-400">
        Verification links are cryptographically signed and expire in 24 hours.
      </div>
    </div>
  )
}
