/**
 * authErrors.js
 * Helpers for diagnosing and handling Supabase Auth email confirmation errors,
 * expired links, rate limits, and confirmation redirects.
 */

/**
 * Checks if an error is due to an unconfirmed email address.
 */
export function isEmailNotConfirmedError(err) {
  if (!err) return false
  const msg = (err.message || '').toLowerCase()
  return (
    msg.includes('email not confirmed') ||
    msg.includes('email_not_confirmed') ||
    (msg.includes('not confirmed') && msg.includes('email'))
  )
}

/**
 * Checks if an error is due to email sending rate limits.
 */
export function isRateLimitError(err) {
  if (!err) return false
  const msg = (err.message || '').toLowerCase()
  return (
    msg.includes('rate limit') ||
    msg.includes('security purposes') ||
    msg.includes('too many requests') ||
    err.status === 429
  )
}

/**
 * Extracts the number of cooldown seconds from a Supabase rate-limit error message,
 * or defaults to 60 seconds.
 */
export function extractRateLimitSeconds(err) {
  if (!err) return 60
  const msg = (err.message || '').toLowerCase()
  const match = msg.match(/(\d+)\s*seconds?/i)
  if (match && match[1]) {
    const parsed = parseInt(match[1], 10)
    if (!isNaN(parsed) && parsed > 0 && parsed <= 300) {
      return parsed
    }
  }
  return 60
}

/**
 * Formats auth errors into user-friendly clinical platform messages without exposing sensitive internals.
 */
export function formatAuthError(err) {
  if (!err) return ''
  const msg = err.message || String(err)
  const lowerMsg = msg.toLowerCase()

  if (isEmailNotConfirmedError(err)) {
    return 'Your email address has not been confirmed yet. Please check your inbox and spam folder for the confirmation link.'
  }
  if (isRateLimitError(err)) {
    const seconds = extractRateLimitSeconds(err)
    return `For security purposes, you can only request a confirmation email once every ${seconds} seconds. Please check your spam folder or wait for the countdown.`
  }
  if (
    lowerMsg.includes('failed to fetch') ||
    lowerMsg.includes('fetch failed') ||
    lowerMsg.includes('networkerror') ||
    lowerMsg.includes('network request failed') ||
    (err.name === 'AuthRetryableFetchError' && err.status === 0)
  ) {
    return 'Unable to connect to the authentication server. Please check your network connection, disable conflicting extensions, or use one of the pre-filled demo accounts.'
  }
  if (msg.includes('User already registered') || msg.includes('already exists') || msg.includes('identity')) {
    return 'An account with this email already exists. If your email is not confirmed, request a verification email below instead of registering again.'
  }
  if (msg.includes('Invalid login credentials') || lowerMsg.includes('invalid_credentials')) {
    return 'Incorrect email or password. Please verify your credentials.'
  }
  if (
    lowerMsg.includes('provider is not enabled') ||
    lowerMsg.includes('unsupported provider')
  ) {
    return 'Google sign-in is not yet enabled in Supabase Authentication Providers. Please enable Google in Supabase Dashboard -> Authentication -> Providers.'
  }
  if (
    lowerMsg.includes('access_denied') ||
    lowerMsg.includes('cancel') ||
    lowerMsg.includes('popup_closed')
  ) {
    return 'Google sign-in was cancelled. You can click "Continue with Google" to try again.'
  }
  // Sanitize any internal URLs, database traces, or tokens
  const sanitized = msg
    .replace(/https?:\/\/[^\s]+/g, '')
    .replace(/[a-zA-Z0-9_-]{30,}/g, '')
    .trim()
  return sanitized || 'An authentication error occurred. Please try again.'
}

/**
 * Parses authentication errors from the URL hash or query params
 * (e.g. when an email confirmation link has expired or Google OAuth was cancelled).
 * Automatically cleans the hash/query from the address bar so it does not persist on reload.
 */
export function parseAuthUrlError() {
  if (typeof window === 'undefined') return null

  const cleanUrl = () => {
    try {
      window.history.replaceState(null, '', window.location.pathname)
    } catch (_) {}
  }

  // 1. Check URL hash (Supabase default)
  const hash = window.location.hash
  if (hash && (hash.includes('error=') || hash.includes('error_code='))) {
    const params = new URLSearchParams(hash.replace(/^#/, ''))
    const error = params.get('error')
    const errorCode = params.get('error_code')
    const errorDescription = params.get('error_description')

    if (error || errorDescription) {
      cleanUrl()

      let friendlyMsg = (errorDescription || error).replace(/\+/g, ' ')
      if (errorCode === 'otp_expired' || friendlyMsg.toLowerCase().includes('expired')) {
        friendlyMsg = 'Your email confirmation link has expired or has already been used. Please request a fresh confirmation email below.'
      } else if (error === 'access_denied' || errorCode === 'access_denied' || friendlyMsg.toLowerCase().includes('denied') || friendlyMsg.toLowerCase().includes('cancel')) {
        friendlyMsg = 'Google sign-in was cancelled or access was denied. Please try again.'
      }

      return {
        error,
        errorCode,
        message: friendlyMsg,
        isExpired: errorCode === 'otp_expired' || friendlyMsg.toLowerCase().includes('expired'),
        isCancelled: error === 'access_denied' || errorCode === 'access_denied',
      }
    }
  }

  // 2. Check query params (OAuth PKCE / callback errors)
  const searchParams = new URLSearchParams(window.location.search)
  const queryErr = searchParams.get('error') || searchParams.get('error_description')
  if (queryErr) {
    const errorDescription = searchParams.get('error_description') || queryErr
    const errorCode = searchParams.get('error_code') || searchParams.get('error')
    cleanUrl()
    let friendlyMsg = errorDescription.replace(/\+/g, ' ')
    if (errorCode === 'otp_expired' || friendlyMsg.toLowerCase().includes('expired')) {
      friendlyMsg = 'Your email confirmation link has expired or has already been used. Please request a fresh confirmation email below.'
    } else if (errorCode === 'access_denied' || queryErr === 'access_denied' || friendlyMsg.toLowerCase().includes('cancel') || friendlyMsg.toLowerCase().includes('denied')) {
      friendlyMsg = 'Google sign-in was cancelled or access was denied. Please try again.'
    }
    return {
      error: queryErr,
      errorCode,
      message: friendlyMsg,
      isExpired: errorCode === 'otp_expired' || friendlyMsg.toLowerCase().includes('expired'),
      isCancelled: errorCode === 'access_denied' || queryErr === 'access_denied',
    }
  }

  return null
}

/**
 * Checks whether the current URL indicates a successful confirmation redirect (?confirmed=true).
 */
export function isEmailConfirmedRedirect() {
  if (typeof window === 'undefined') return false
  const searchParams = new URLSearchParams(window.location.search)
  return searchParams.get('confirmed') === 'true'
}
