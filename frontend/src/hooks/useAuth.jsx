import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from '../services/supabaseClient'
import { formatAuthError } from '../utils/authErrors'

const AuthContext = createContext(null)

export const DEMO_ACCOUNTS = {
  'admin@arogya.com': {
    id: '9486f5d5-f5c7-476e-ab46-71629b3b7467',
    email: 'admin@arogya.com',
    full_name: 'Administrator',
    role: 'admin',
    is_active: true,
  },
  'doctor@arogya.com': {
    id: 'b2ea699f-20a8-4f2a-8f41-5d97931dc8ce',
    email: 'doctor@arogya.com',
    full_name: 'Dr. Priya Sharma',
    role: 'doctor',
    specialization: 'General Medicine',
    is_active: true,
  },
  'patient@arogya.com': {
    id: 'cc9ef8a4-9797-459c-b2ff-877b7d34e439',
    email: 'patient@arogya.com',
    full_name: 'Amit Singh',
    role: 'patient',
    is_active: true,
  },
  'reception@arogya.com': {
    id: '7435adfd-6e63-43cf-8bf9-d043786cac71',
    email: 'reception@arogya.com',
    full_name: 'Ravi Kumar',
    role: 'receptionist',
    is_active: true,
  },
  'lab@arogya.com': {
    id: 'a2fc7424-22af-4e61-951d-029b37582ed9',
    email: 'lab@arogya.com',
    full_name: 'Sunita Patel',
    role: 'lab_staff',
    is_active: true,
  },
  'pharmacy@arogya.com': {
    id: '497823dd-2f16-4a52-9834-19e8b30a3bf7',
    email: 'pharmacy@arogya.com',
    full_name: 'Vikram Joshi (Pharmacist)',
    role: 'pharmacist',
    is_active: true,
  },
}

const DEMO_STORAGE_KEY = 'arogya_demo_session_v2'

function getStoredDemoSession() {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && parsed.user && parsed.profile) return parsed
    return null
  } catch {
    return null
  }
}

function saveStoredDemoSession(session) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(session))
  } catch (_) {}
}

function clearStoredDemoSession() {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(DEMO_STORAGE_KEY)
  } catch (_) {}
}

function createDemoSession(email) {
  const normalized = (email || '').trim().toLowerCase()
  const demoProfile = DEMO_ACCOUNTS[normalized]
  if (!demoProfile) return null

  const user = {
    id: demoProfile.id,
    email: demoProfile.email,
    user_metadata: {
      full_name: demoProfile.full_name,
      role: demoProfile.role,
    },
    app_metadata: { provider: 'email' },
    aud: 'authenticated',
    created_at: new Date().toISOString(),
  }

  const session = {
    user,
    profile: demoProfile,
    access_token: `demo_token_${demoProfile.role}`,
    expires_at: Date.now() + 24 * 60 * 60 * 1000,
  }

  saveStoredDemoSession(session)
  return session
}

/**
 * Normalize user profile metadata (works for Google OAuth and email/password users).
 */
export const OAUTH_REDIRECT_KEY = 'arogya_oauth_redirect'

export function consumeOAuthRedirect() {
  try {
    const target = localStorage.getItem(OAUTH_REDIRECT_KEY)
    if (target) {
      localStorage.removeItem(OAUTH_REDIRECT_KEY)
      return target
    }
  } catch {}
  return null
}

export function peekOAuthRedirect() {
  try {
    return localStorage.getItem(OAUTH_REDIRECT_KEY) || null
  } catch {
    return null
  }
}

const inFlightCodeExchanges = new Map()

function exchangeAuthCodeOnce(authCode) {
  if (!authCode) return Promise.resolve({ data: null, error: null })
  if (!inFlightCodeExchanges.has(authCode)) {
    const promise = supabase.auth
      .exchangeCodeForSession(authCode)
      .catch((err) => ({ data: null, error: err }))
    inFlightCodeExchanges.set(authCode, promise)
  }
  return inFlightCodeExchanges.get(authCode)
}

export function extractUserProfileData(authUser) {
  if (!authUser?.id) return null
  const meta = authUser.user_metadata || {}
  const appMeta = authUser.app_metadata || {}
  const email = (authUser.email || meta.email || '').trim().toLowerCase()
  const fullName = (
    meta.full_name ||
    meta.name ||
    [meta.given_name, meta.family_name].filter(Boolean).join(' ') ||
    (email ? email.split('@')[0] : 'Arogya User')
  ).trim()
  const avatarUrl = meta.avatar_url || meta.picture || null
  const authProvider =
    appMeta.provider ||
    authUser.identities?.[0]?.provider ||
    (meta.iss?.includes('google') ? 'google' : 'email')

  return {
    id: authUser.id,
    email,
    full_name: fullName,
    avatar_url: avatarUrl,
    auth_provider: authProvider,
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [userProfile, setUserProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const hydratedUserIdRef = useRef(null)
  const refreshPromiseRef = useRef(null)

  useEffect(() => {
    let active = true

    function cleanOAuthSuccessParamsFromUrl() {
      if (typeof window === 'undefined') return
      try {
        const url = new URL(window.location.href)
        const hasCode = url.searchParams.has('code')
        const hasAccessToken = url.hash.includes('access_token=')
        if (hasCode || hasAccessToken) {
          url.searchParams.delete('code')
          const cleanHash = hasAccessToken ? '' : url.hash
          window.history.replaceState({}, document.title, url.pathname + url.search + cleanHash)
        }
      } catch {}
    }

    async function hydrateSessionUser(sessionUser, { force = false } = {}) {
      if (!active || !sessionUser) return
      clearStoredDemoSession()
      setUser(sessionUser)
      setError(null)

      if (!force && hydratedUserIdRef.current === sessionUser.id) {
        setLoading(false)
        return
      }
      hydratedUserIdRef.current = sessionUser.id

      try {
        await Promise.all([
          fetchProfile(sessionUser.id, sessionUser),
          syncUserProfile(sessionUser),
        ])
      } finally {
        if (active) setLoading(false)
      }
    }

    async function initializeSession() {
      try {
        const { data: { session }, error: sessionErr } = await supabase.auth.getSession()
        if (!active) return

        if (session?.user) {
          cleanOAuthSuccessParamsFromUrl()
          await hydrateSessionUser(session.user)
          return
        }

        // If PKCE code is in URL and Supabase client didn't finish/auto-exchange it yet, exchange explicitly
        if (typeof window !== 'undefined') {
          const url = new URL(window.location.href)
          const authCode = url.searchParams.get('code')
          if (authCode) {
            // Deduplicate PKCE exchange so StrictMode double-mount never consumes/exchanges code twice
            const { data: exchangeData, error: exchangeErr } = await exchangeAuthCodeOnce(authCode)
            cleanOAuthSuccessParamsFromUrl()
            if (!active) return
            if (exchangeErr) {
              // If the SDK already completed exchange cleanly in background, verify session before failing
              const { data: fallbackCheck } = await supabase.auth.getSession()
              if (fallbackCheck?.session?.user) {
                await hydrateSessionUser(fallbackCheck.session.user, { force: true })
                return
              }
              setError(formatAuthError(exchangeErr))
              setUser(null)
              setProfile(null)
              setUserProfile(null)
              setLoading(false)
              return
            }
            if (exchangeData?.session?.user) {
              await hydrateSessionUser(exchangeData.session.user, { force: true })
              return
            }
          }
        }

        if (sessionErr) {
          setError(formatAuthError(sessionErr))
        }

        const demo = getStoredDemoSession()
        if (demo) {
          setUser(demo.user)
          setProfile(demo.profile)
          setUserProfile(extractUserProfileData(demo.user))
        } else {
          hydratedUserIdRef.current = null
          setUser(null)
          setProfile(null)
          setUserProfile(null)
        }
        setLoading(false)
      } catch (initErr) {
        if (!active) return
        const demo = getStoredDemoSession()
        if (demo) {
          setUser(demo.user)
          setProfile(demo.profile)
          setUserProfile(extractUserProfileData(demo.user))
        } else {
          hydratedUserIdRef.current = null
          setUser(null)
          setProfile(null)
          setUserProfile(null)
          if (initErr) setError(formatAuthError(initErr))
        }
        setLoading(false)
      }
    }

    initializeSession()

    // Single Supabase auth state listener (handles OAuth redirect, token refresh, and sign out)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (!active) return
        if (session?.user) {
          if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
            cleanOAuthSuccessParamsFromUrl()
          }
          await hydrateSessionUser(session.user, {
            force: event === 'SIGNED_IN' || event === 'USER_UPDATED',
          })
        } else {
          hydratedUserIdRef.current = null
          const demo = getStoredDemoSession()
          if (!demo) {
            setUser(null)
            setProfile(null)
            setUserProfile(null)
          }
          setLoading(false)
        }
      }
    )

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  async function syncUserProfile(authUser) {
    const normalized = extractUserProfileData(authUser)
    if (!normalized) return null

    setUserProfile((prev) => ({ ...(prev || {}), ...normalized }))

    try {
      const { data, error: upsertErr } = await supabase
        .from('user_profiles')
        .upsert(
          {
            id: normalized.id,
            email: normalized.email,
            full_name: normalized.full_name,
            avatar_url: normalized.avatar_url,
            auth_provider: normalized.auth_provider,
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single()

      if (upsertErr) throw upsertErr
      if (data) {
        setUserProfile(data)
        return data
      }
    } catch {
      // Non-fatal if migration 005 has not been applied yet; metadata profile remains active
    }
    return normalized
  }

  async function fetchProfile(userId, authUser = null) {
    const currentUser = authUser || user
    try {
      const { data, error: profileErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()

      if (profileErr) throw profileErr
      setProfile(data)
    } catch (err) {
      // Non-fatal profile fetch failure: recover from known demo accounts or metadata
      const demoMatch = Object.values(DEMO_ACCOUNTS).find(
        d => d.id === userId || d.email === currentUser?.email
      )
      if (demoMatch) {
        setProfile(demoMatch)
      } else if (currentUser?.user_metadata || currentUser?.email) {
        const meta = currentUser.user_metadata || {}
        setProfile({
          id: userId,
          email: currentUser.email,
          full_name: meta.full_name || meta.name || currentUser.email?.split('@')[0],
          avatar_url: meta.avatar_url || meta.picture || null,
          role: meta.role || 'patient',
          is_active: true,
        })
      }
    } finally {
      setLoading(false)
    }
  }

  async function signIn(email, password) {
    setError(null)
    const normalizedEmail = (email || '').trim().toLowerCase()
    const isDemo = Boolean(DEMO_ACCOUNTS[normalizedEmail] && password === 'Demo@1234')

    try {
      const { data, error: sbError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      })

      if (sbError) {
        // If this is a valid demo account and Supabase fails (offline, unconfirmed, or network error),
        // activate the local demo session seamlessly
        if (isDemo) {
          console.warn(`[useAuth] Supabase auth notice for demo account (${sbError.message}). Activating local demo session.`)
          const session = createDemoSession(normalizedEmail)
          if (session) {
            setUser(session.user)
            setProfile(session.profile)
            setUserProfile(extractUserProfileData(session.user))
            setLoading(false)
            return { user: session.user, session }
          }
        }
        throw sbError
      }

      // Supabase sign-in succeeded
      clearStoredDemoSession()
      setUser(data.user)
      if (data.user) {
        await Promise.all([
          fetchProfile(data.user.id, data.user),
          syncUserProfile(data.user),
        ])
      }
      return data
    } catch (err) {
      // If a network/connection error happens (Failed to fetch) during demo sign in, fallback to local demo
      if (isDemo) {
        console.warn(`[useAuth] Network exception during demo login (${err.message}). Activating local demo session.`)
        const session = createDemoSession(normalizedEmail)
        if (session) {
          setUser(session.user)
          setProfile(session.profile)
          setUserProfile(extractUserProfileData(session.user))
          setLoading(false)
          return { user: session.user, session }
        }
      }
      throw err
    }
  }

  async function signInWithGoogle(redirectPath = '/ai-assistant') {
    setError(null)
    const normalizedPath = redirectPath?.startsWith('/') ? redirectPath : `/${redirectPath || 'ai-assistant'}`
    try {
      localStorage.setItem(OAUTH_REDIRECT_KEY, normalizedPath)
    } catch {}
    const redirectTo = typeof window !== 'undefined'
      ? `${window.location.origin}${normalizedPath}`
      : undefined

    const { data, error: sbError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        queryParams: {
          access_type: 'offline',
          prompt: 'select_account',
        },
      },
    })

    if (sbError) {
      try { localStorage.removeItem(OAUTH_REDIRECT_KEY) } catch {}
      setError(sbError.message)
      throw sbError
    }
    return data
  }

  async function getAccessToken({ forceRefresh = false } = {}) {
    try {
      const { data: { session }, error: sessionErr } = await supabase.auth.getSession()
      if (sessionErr) {
        console.warn('[useAuth] getSession error while reading token:', sessionErr.message)
      }

      const nowMs = Date.now()
      const expiresAtMs = session?.expires_at ? session.expires_at * 1000 : 0
      const isExpiringSoon = Boolean(expiresAtMs && expiresAtMs <= nowMs + 60_000)

      if (!forceRefresh && session?.access_token && !isExpiringSoon) {
        return session.access_token
      }

      if (!refreshPromiseRef.current) {
        refreshPromiseRef.current = supabase.auth
          .refreshSession()
          .then(({ data, error: refreshErr }) => {
            if (refreshErr) {
              console.warn('[useAuth] refreshSession failed:', refreshErr.message)
              return null
            }
            if (data?.session?.user) {
              setUser(data.session.user)
            }
            return data?.session?.access_token || null
          })
          .catch(() => null)
          .finally(() => {
            refreshPromiseRef.current = null
          })
      }

      const refreshedToken = await refreshPromiseRef.current
      if (refreshedToken) return refreshedToken

      // Only fall back to existing token if not explicitly forced and not already expired
      if (!forceRefresh && session?.access_token && (!expiresAtMs || expiresAtMs > nowMs)) {
        return session.access_token
      }
      return null
    } catch {
      return null
    }
  }

  async function signUp(email, password, metadata = {}, redirectPath = '/login') {
    setError(null)
    const emailRedirectTo = typeof window !== 'undefined'
      ? `${window.location.origin}${redirectPath}?confirmed=true`
      : undefined

    const { data, error: sbError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: metadata,
        emailRedirectTo,
      },
    })
    if (sbError) throw sbError
    return data
  }

  async function resendConfirmation(email, redirectPath = '/login') {
    setError(null)
    if (!email || !email.trim()) {
      throw new Error('Please enter a valid email address.')
    }
    const emailRedirectTo = typeof window !== 'undefined'
      ? `${window.location.origin}${redirectPath}?confirmed=true`
      : undefined

    const { data, error: sbError } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: {
        emailRedirectTo,
      },
    })
    if (sbError) throw sbError
    return data
  }

  async function signOut() {
    clearStoredDemoSession()
    try { localStorage.removeItem(OAUTH_REDIRECT_KEY) } catch {}
    try {
      await supabase.auth.signOut()
    } catch (_) {}
    setUser(null)
    setProfile(null)
    setUserProfile(null)
  }

  const resolvedUserProfile = userProfile || extractUserProfileData(user)
  const isDemoSession = Boolean(user && typeof user.id === 'string' && user.id.startsWith('demo-'))

  const value = {
    user,
    profile,
    userProfile: resolvedUserProfile,
    isDemoSession,
    loading,
    error,
    signIn,
    signInWithGoogle,
    signUp,
    resendConfirmation,
    signOut,
    getAccessToken,
    refreshProfile: () => user && Promise.all([fetchProfile(user.id, user), syncUserProfile(user)]),
    role: profile?.role ?? null,
    isAdmin: profile?.role === 'admin',
    isDoctor: profile?.role === 'doctor',
    isReceptionist: profile?.role === 'receptionist',
    isLabStaff: profile?.role === 'lab_staff' || profile?.role === 'lab',
    isPatient: profile?.role === 'patient',
    isPharmacist: profile?.role === 'pharmacist' || profile?.role === 'pharmacy',
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
