/**
 * authMiddleware.js
 * Server-side Supabase JWT verification and report-ownership checks for local Arogya 2.0 endpoints
 * (/api/document/process, /api/document/chat, and /api/nominee/*).
 *
 * Resilience & Security model:
 * - Uses ONLY the public Supabase URL + anon/publishable key (never embeds service-role keys).
 * - Primary token check uses official `supabase.auth.getUser(token)`.
 * - Automatic transport fallbacks for Windows/ISP environments where Chrome works via DoH
 *   while Node.js `fetch`/system DNS fails (`ENOTFOUND`, `ETIMEDOUT`, IPv6 issues):
 *     1) Direct `node:https` IPv4 request
 *     2) Public DNS / DNS-over-HTTPS (`1.1.1.1` / `8.8.8.8`) hostname resolution with strict TLS `servername`
 *     3) Cached Supabase JWKS (`ES256` / `RS256`) cryptographic verification via Node `crypto`
 * - Strictly separates HTTP 401/403 Auth errors from HTTP 503 network reachability errors
 *   and never mislabels them as Ollama errors.
 */

import crypto from 'node:crypto'
import dns from 'node:dns'
import fs from 'node:fs'
import https from 'node:https'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_SUPABASE_URL = 'https://jntxkclbeqthqfarnjjj.supabase.co'

let cachedServerSupabaseClient = null
let cachedClientKey = ''
let cachedJwks = { keys: [], fetchedAt: 0, url: '' }
const JWKS_CACHE_TTL_MS = 60 * 60 * 1000

function parseEnvFile(filePath) {
  const vars = {}
  try {
    if (!fs.existsSync(filePath)) return vars
    const content = fs.readFileSync(filePath, 'utf-8')
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const eqIdx = line.indexOf('=')
      if (eqIdx === -1) continue
      const key = line.slice(0, eqIdx).trim()
      let val = line.slice(eqIdx + 1).trim()
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1)
      }
      vars[key] = val
    }
  } catch {
    // Ignore unreadable env files
  }
  return vars
}

export function getSupabasePublicConfig() {
  const candidateRoots = [
    path.resolve(__dirname, '../..'),
    process.cwd(),
    path.resolve(process.cwd(), 'frontend'),
  ]

  const mergedEnv = {}
  for (const root of candidateRoots) {
    Object.assign(mergedEnv, parseEnvFile(path.join(root, '.env')))
    Object.assign(mergedEnv, parseEnvFile(path.join(root, '.env.local')))
  }

  const supabaseUrl =
    process.env.VITE_SUPABASE_URL ||
    mergedEnv.VITE_SUPABASE_URL ||
    DEFAULT_SUPABASE_URL

  const anonKey =
    process.env.VITE_SUPABASE_ANON_KEY ||
    mergedEnv.VITE_SUPABASE_ANON_KEY ||
    ''

  return {
    supabaseUrl: supabaseUrl.replace(/\/+$/, ''),
    anonKey,
  }
}

function getStatelessSupabaseClient(supabaseUrl, anonKey) {
  const cacheKey = `${supabaseUrl}::${anonKey}`
  if (!cachedServerSupabaseClient || cachedClientKey !== cacheKey) {
    cachedServerSupabaseClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    cachedClientKey = cacheKey
  }
  return cachedServerSupabaseClient
}

/**
 * Resolves a hostname to IPv4 addresses using Cloudflare/Google DNS or DNS-over-HTTPS
 * when OS/ISP DNS fails in Node.js while browser DoH succeeds.
 */
async function resolveHostnameIpv4(hostname) {
  // 1. Try direct UDP DNS against 1.1.1.1 / 8.8.8.8
  try {
    const resolver = new dns.promises.Resolver()
    resolver.setServers(['1.1.1.1', '8.8.8.8'])
    const ips = await resolver.resolve4(hostname)
    if (Array.isArray(ips) && ips.length > 0) return ips[0]
  } catch {
    // Fall through to DoH over HTTPS
  }

  // 2. Try DNS-over-HTTPS directly against 1.1.1.1 / 8.8.8.8
  const dohEndpoints = [
    `https://1.1.1.1/dns-query?name=${encodeURIComponent(hostname)}&type=A`,
    `https://8.8.8.8/resolve?name=${encodeURIComponent(hostname)}&type=A`,
  ]
  for (const endpoint of dohEndpoints) {
    try {
      const data = await new Promise((resolve, reject) => {
        const req = https.request(
          endpoint,
          {
            method: 'GET',
            headers: { Accept: 'application/dns-json' },
            timeout: 5000,
          },
          (res) => {
            const chunks = []
            res.on('data', (c) => chunks.push(c))
            res.on('end', () => {
              try {
                resolve(JSON.parse(Buffer.concat(chunks).toString('utf-8')))
              } catch (e) {
                reject(e)
              }
            })
          }
        )
        req.on('error', reject)
        req.on('timeout', () => req.destroy(new Error('DoH timeout')))
        req.end()
      })
      const aRecord = (data?.Answer || []).find((a) => a.type === 1 && a.data)
      if (aRecord?.data) return aRecord.data
    } catch {
      // Try next DoH resolver
    }
  }

  return null
}

/**
 * Low-level HTTPS JSON helper with optional explicit IPv4 override + strict TLS SNI `servername`.
 */
export function httpsJsonRequest(urlString, { method = 'GET', headers = {}, body = null, connectIp = null, timeoutMs = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    const targetUrl = new URL(urlString)
    const reqOptions = {
      hostname: connectIp || targetUrl.hostname,
      port: targetUrl.port || 443,
      path: `${targetUrl.pathname}${targetUrl.search}`,
      method,
      family: 4,
      servername: targetUrl.hostname, // Keep strict TLS certificate & SNI check on Supabase domain
      headers: {
        Host: targetUrl.hostname,
        Accept: 'application/json',
        Connection: 'close',
        ...headers,
      },
    }

    const req = https.request(reqOptions, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => {
        const buffer = Buffer.concat(chunks)
        const raw = buffer.toString('utf-8')
        let parsed = null
        try {
          parsed = raw ? JSON.parse(raw) : null
        } catch {
          parsed = null
        }
        resolve({ status: res.statusCode || 500, data: parsed, raw, buffer })
      })
    })

    req.setTimeout(timeoutMs, () => {
      const err = new Error('Supabase Auth HTTPS request timed out')
      err.name = 'AbortError'
      err.code = 'ETIMEDOUT'
      req.destroy(err)
    })
    req.on('error', reject)
    if (body !== null && body !== undefined) {
      req.write(typeof body === 'string' ? body : JSON.stringify(body))
    }
    req.end()
  })
}

/**
 * Fetch-compatible HTTPS client with automatic IPv4 + 1.1.1.1 / 8.8.8.8 DoH fallback
 * for Node.js environments where OS/ISP DNS fails while browser HTTPS succeeds.
 */
export async function resilientFetch(urlString, init = {}) {
  const opts = {
    method: init.method || 'GET',
    headers: init.headers || {},
    body: init.body !== undefined ? init.body : null,
    timeoutMs: init.timeoutMs || 10000,
  }

  let res
  try {
    res = await httpsJsonRequest(urlString, opts)
  } catch (err1) {
    const hostname = new URL(urlString).hostname
    const resolvedIp = await resolveHostnameIpv4(hostname)
    if (!resolvedIp) throw err1
    res = await httpsJsonRequest(urlString, { ...opts, connectIp: resolvedIp })
  }

  return {
    ok: res.status >= 200 && res.status < 300,
    status: res.status,
    async text() {
      return res.raw || ''
    },
    async json() {
      return res.data
    },
    async arrayBuffer() {
      return res.buffer.buffer.slice(res.buffer.byteOffset, res.buffer.byteOffset + res.buffer.byteLength)
    },
  }
}

function scrubSensitiveText(text = '') {
  return String(text || '')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/sb_(?:publishable|secret)_[A-Za-z0-9_-]+/gi, '[REDACTED_KEY]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED_JWT]')
}

function serializeSafeError(err, fallbackHostname = '') {
  if (!err) return null
  const root = err.cause && typeof err.cause === 'object' ? err.cause : null
  return {
    name: err.name || 'Error',
    message: scrubSensitiveText(err.message || ''),
    code: err.code || root?.code || null,
    errno: err.errno ?? root?.errno ?? null,
    syscall: err.syscall || root?.syscall || null,
    hostname: err.hostname || root?.hostname || fallbackHostname || null,
    address: err.address || root?.address || null,
    port: err.port ?? root?.port ?? null,
    status: err.status ?? null,
    cause: root
      ? {
          name: root.name || 'Error',
          message: scrubSensitiveText(root.message || ''),
          code: root.code || null,
          errno: root.errno ?? null,
          syscall: root.syscall || null,
          hostname: root.hostname || fallbackHostname || null,
          address: root.address || null,
          port: root.port ?? null,
          stack: scrubSensitiveText(root.stack || ''),
        }
      : null,
    stack: scrubSensitiveText(err.stack || ''),
  }
}

function getSafeEnvironmentSnapshot(supabaseUrl) {
  const safeProxyVal = (val) => {
    if (!val) return null
    try {
      const u = new URL(val)
      return `${u.protocol}//${u.hostname}${u.port ? `:${u.port}` : ''}`
    } catch {
      return '[configured]'
    }
  }
  return {
    pid: process.pid,
    ppid: process.ppid,
    nodeVersion: process.version,
    platform: process.platform,
    execPath: process.execPath,
    cwd: process.cwd(),
    supabaseUrl,
    httpProxy: safeProxyVal(process.env.HTTP_PROXY || process.env.http_proxy),
    httpsProxy: safeProxyVal(process.env.HTTPS_PROXY || process.env.https_proxy),
    allProxy: safeProxyVal(process.env.ALL_PROXY || process.env.all_proxy),
    noProxy: process.env.NO_PROXY || process.env.no_proxy || null,
    nodeExtraCaCerts: Boolean(process.env.NODE_EXTRA_CA_CERTS),
  }
}

function logServerAuthDiagnostic(stage, supabaseUrl, err, extra = {}) {
  let host = ''
  try {
    host = new URL(supabaseUrl).hostname
  } catch {}
  console.error(
    `[authMiddleware] Stage "${stage}" failed:`,
    JSON.stringify(
      {
        stage,
        environment: getSafeEnvironmentSnapshot(supabaseUrl),
        error: serializeSafeError(err, host),
        ...extra,
      },
      null,
      2
    )
  )
}

async function fetchAuthUserResilient(supabaseUrl, anonKey, token, timeoutMs = 8000) {
  const userUrl = `${supabaseUrl}/auth/v1/user`
  const reqHeaders = {
    apikey: anonKey,
    Authorization: `Bearer ${token}`,
  }

  // Attempt 1: standard Node fetch (matches default Node HTTPS/DNS/proxy behavior)
  let err1 = null
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const fetchRes = await globalThis.fetch(userUrl, {
        method: 'GET',
        headers: reqHeaders,
        signal: controller.signal,
      })
      const raw = await fetchRes.text()
      let data = null
      try {
        data = raw ? JSON.parse(raw) : null
      } catch {
        data = null
      }
      return { status: fetchRes.status, data, raw }
    } finally {
      clearTimeout(timer)
    }
  } catch (e) {
    err1 = e
    logServerAuthDiagnostic('direct_fetch_/auth/v1/user', supabaseUrl, e)
  }

  // Attempt 2: direct IPv4 HTTPS using system DNS
  try {
    return await httpsJsonRequest(userUrl, { headers: reqHeaders, timeoutMs })
  } catch (err2) {
    logServerAuthDiagnostic('https_request_/auth/v1/user', supabaseUrl, err2)
    // Attempt 3: resolve Supabase hostname via 1.1.1.1 / 8.8.8.8 / DoH (fixes ISP DNS blocks)
    const targetHost = new URL(supabaseUrl).hostname
    const resolvedIp = await resolveHostnameIpv4(targetHost)
    if (resolvedIp) {
      try {
        return await httpsJsonRequest(userUrl, { headers: reqHeaders, connectIp: resolvedIp, timeoutMs })
      } catch (err3) {
        logServerAuthDiagnostic('doh_https_request_/auth/v1/user', supabaseUrl, err3, { resolvedIp })
        throw err3
      }
    }
    throw err2 || err1
  }
}

function decodeJwtParts(token) {
  const parts = String(token || '').split('.')
  if (parts.length !== 3) return null
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf-8'))
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8'))
    return {
      header,
      payload,
      signingInput: `${parts[0]}.${parts[1]}`,
      signature: Buffer.from(parts[2], 'base64url'),
    }
  } catch {
    return null
  }
}

async function getSupabaseJwks(supabaseUrl) {
  const jwksUrl = `${supabaseUrl}/auth/v1/.well-known/jwks.json`
  const now = Date.now()
  if (cachedJwks.url === jwksUrl && cachedJwks.keys.length > 0 && now - cachedJwks.fetchedAt < JWKS_CACHE_TTL_MS) {
    return cachedJwks.keys
  }
  try {
    let res
    try {
      res = await httpsJsonRequest(jwksUrl, { timeoutMs: 5000 })
    } catch {
      const resolvedIp = await resolveHostnameIpv4(new URL(supabaseUrl).hostname)
      if (!resolvedIp) return cachedJwks.keys
      res = await httpsJsonRequest(jwksUrl, { connectIp: resolvedIp, timeoutMs: 5000 })
    }
    if (res.status === 200 && Array.isArray(res.data?.keys)) {
      cachedJwks = { keys: res.data.keys, fetchedAt: now, url: jwksUrl }
    }
  } catch {
    // Return previously cached keys if available
  }
  return cachedJwks.keys
}

/**
 * Cryptographically verifies asymmetric Supabase JWT (`ES256` / `RS256`) against project JWKS,
 * checking expiration (`exp`) and issuer (`iss`). Never accepts `alg: none` or unsigned tokens.
 */
async function verifyAsymmetricJwtLocally(token, supabaseUrl) {
  const decoded = decodeJwtParts(token)
  if (!decoded) return null

  const { header, payload, signingInput, signature } = decoded
  if (!['ES256', 'RS256'].includes(header?.alg)) return null

  const expectedIssuer = `${supabaseUrl}/auth/v1`
  if (payload?.iss !== expectedIssuer) return null

  const nowSec = Math.floor(Date.now() / 1000)
  if (!payload?.exp || payload.exp <= nowSec) {
    return { expired: true }
  }

  const keys = await getSupabaseJwks(supabaseUrl)
  if (!keys.length) return null

  const jwk = keys.find((k) => !header.kid || k.kid === header.kid)
  if (!jwk) return null

  try {
    const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' })
    const verified =
      header.alg === 'ES256'
        ? crypto.verify('sha256', Buffer.from(signingInput), { key: publicKey, dsaEncoding: 'ieee-p1363' }, signature)
        : crypto.verify('sha256', Buffer.from(signingInput), publicKey, signature)

    if (!verified || !payload.sub) return null

    return {
      expired: false,
      user: {
        id: payload.sub,
        email: payload.email || '',
        role: payload.role || 'authenticated',
        user_metadata: payload.user_metadata || {},
        app_metadata: payload.app_metadata || {},
      },
    }
  } catch {
    return null
  }
}

export function extractBearerToken(req) {
  const authHeader = req?.headers?.authorization || req?.headers?.Authorization || ''
  if (typeof authHeader !== 'string') return ''
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : ''
}

function isNetworkErrorStatus(err) {
  if (!err) return false
  // Any HTTP 4xx/5xx error from Supabase Auth API is NOT a transport failure
  if (typeof err.status === 'number' && err.status >= 400) return false
  const msg = String(err.message || '').toLowerCase()
  const name = String(err.name || '').toLowerCase()
  const code = String(err.code || err.cause?.code || '').toUpperCase()
  return (
    name === 'aborterror' ||
    name === 'authretryablefetcherror' ||
    ['EACCES', 'EPERM', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT'].includes(code) ||
    msg.includes('fetch failed') ||
    msg.includes('eacces') ||
    msg.includes('network') ||
    msg.includes('timed out') ||
    msg.includes('econn') ||
    msg.includes('enotfound') ||
    msg.includes('socket')
  )
}

function formatTransportDiagnostic(err, supabaseUrl = '') {
  const root = err?.cause && typeof err.cause === 'object' ? err.cause : null
  const code = err?.code || root?.code || ''
  const syscall = err?.syscall || root?.syscall || ''
  const port = err?.port ?? root?.port ?? ''
  let hostname = err?.hostname || root?.hostname || ''
  if (!hostname && supabaseUrl) {
    try {
      hostname = new URL(supabaseUrl).hostname
    } catch {}
  }
  const detail = scrubSensitiveText(root?.message || err?.message || '')

  if (code === 'EACCES') {
    return `Backend Node.js outbound socket permission denied (EACCES${syscall ? ` on ${syscall}` : ''}${hostname ? ` to ${hostname}` : ''}${port ? `:${port}` : ''}). This usually means the Vite/Node server was launched inside a sandboxed/restricted IDE shell or blocked by firewall policy. Restart "npm run dev" from an external PowerShell window.`
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return `DNS lookup for ${hostname || 'Supabase'} failed in Node.js (${code}).`
  }
  if (code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' || code === 'SELF_SIGNED_CERT_IN_CHAIN' || String(code).startsWith('CERT_')) {
    return `TLS certificate verification failed (${code}) when connecting to ${hostname || 'Supabase'}.`
  }
  if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT') {
    return `Outbound HTTPS connection to ${hostname || 'Supabase'}${port ? `:${port}` : ''} failed (${code}${syscall ? `/${syscall}` : ''}).`
  }
  if (code || detail) {
    return `Could not reach Supabase Authentication (${code || detail}${syscall ? ` via ${syscall}` : ''}).`
  }
  return 'Could not reach Supabase Authentication to verify your session.'
}

export async function verifySupabaseAccessToken(token, options = {}) {
  const trimmedToken = typeof token === 'string' ? token.trim() : ''
  if (!trimmedToken || /[\r\n]/.test(trimmedToken)) {
    return {
      authenticated: false,
      status: 401,
      errorType: 'UNAUTHORIZED',
      error: 'Authentication required. Please sign in with Google to continue.',
    }
  }

  const { supabaseUrl, anonKey } = {
    ...getSupabasePublicConfig(),
    ...(options.config || {}),
  }

  if (!anonKey) {
    return {
      authenticated: false,
      status: 500,
      errorType: 'SERVER_CONFIG_ERROR',
      error: 'Supabase public configuration (VITE_SUPABASE_ANON_KEY) is missing on the backend.',
    }
  }

  if (trimmedToken === anonKey) {
    return {
      authenticated: false,
      status: 401,
      errorType: 'UNAUTHORIZED',
      error: 'Publishable API key cannot be used as a user session token. Please sign in with Google.',
    }
  }

  // Fast-reject structurally malformed or expired JWTs locally before hitting network (unless mocked fetcher uses opaque tokens)
  const decoded = decodeJwtParts(trimmedToken)
  if (!options.fetcher && !decoded) {
    return {
      authenticated: false,
      status: 401,
      errorType: 'UNAUTHORIZED',
      error: 'Malformed authentication token. Please sign in with Google again.',
    }
  }
  if (decoded?.payload?.exp && decoded.payload.exp <= Math.floor(Date.now() / 1000)) {
    return {
      authenticated: false,
      status: 401,
      errorType: 'SESSION_EXPIRED',
      error: 'Your Google login session has expired. Please sign in again.',
    }
  }

  // Custom mock fetcher path (used by automated test suites)
  if (options.fetcher) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), options.timeoutMs || 8000)
    try {
      const response = await options.fetcher(`${supabaseUrl}/auth/v1/user`, {
        method: 'GET',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${trimmedToken}`,
        },
        signal: controller.signal,
      })

      if (!response.ok) {
        return {
          authenticated: false,
          status: 401,
          errorType: 'SESSION_EXPIRED',
          error: 'Your Google login session has expired or is invalid. Please sign in again.',
        }
      }

      const user = await response.json()
      if (!user?.id) {
        return {
          authenticated: false,
          status: 401,
          errorType: 'UNAUTHORIZED',
          error: 'Unable to verify authenticated user identity.',
        }
      }
      return { authenticated: true, status: 200, user }
    } catch (err) {
      if (isNetworkErrorStatus(err)) {
        const root = err?.cause && typeof err.cause === 'object' ? err.cause : err
        return {
          authenticated: false,
          status: 503,
          errorType: 'AUTH_SERVICE_UNAVAILABLE',
          error: formatTransportDiagnostic(err, supabaseUrl),
          diagnostic: {
            code: root?.code || err?.code || null,
            syscall: root?.syscall || err?.syscall || null,
            hostname: root?.hostname || err?.hostname || null,
            port: root?.port ?? err?.port ?? 443,
          },
        }
      }
      return {
        authenticated: false,
        status: 401,
        errorType: 'UNAUTHORIZED',
        error: 'Could not verify authentication session. Please sign in again.',
      }
    } finally {
      clearTimeout(timer)
    }
  }

  // Warm JWKS cache asynchronously when possible (non-blocking)
  getSupabaseJwks(supabaseUrl).catch(() => {})

  // Primary verification: official Supabase Auth SDK `getUser(token)`
  let lastNetworkErr = null
  try {
    const sb = getStatelessSupabaseClient(supabaseUrl, anonKey)
    const { data, error } = await sb.auth.getUser(trimmedToken)

    if (!error && data?.user?.id) {
      return { authenticated: true, status: 200, user: data.user }
    }

    if (error && !isNetworkErrorStatus(error)) {
      return {
        authenticated: false,
        status: 401,
        errorType: 'SESSION_EXPIRED',
        error: 'Your Google login session has expired or is invalid. Please sign in again.',
      }
    }
    if (error) {
      lastNetworkErr = error
      logServerAuthDiagnostic('supabase.auth.getUser', supabaseUrl, error)
    }
  } catch (sdkErr) {
    if (!isNetworkErrorStatus(sdkErr)) {
      return {
        authenticated: false,
        status: 401,
        errorType: 'SESSION_EXPIRED',
        error: 'Your authentication session could not be verified. Please sign in again.',
      }
    }
    lastNetworkErr = sdkErr
    logServerAuthDiagnostic('supabase.auth.getUser_catch', supabaseUrl, sdkErr)
  }

  // Fallback 1: Direct fetch / IPv4 / DoH (`1.1.1.1` / `8.8.8.8`) HTTPS request to `/auth/v1/user`
  let lastHttpFailure = null
  try {
    const fallbackRes = await fetchAuthUserResilient(supabaseUrl, anonKey, trimmedToken, options.timeoutMs || 8000)
    if (fallbackRes.status === 200 && fallbackRes.data?.id) {
      return { authenticated: true, status: 200, user: fallbackRes.data }
    }
    if (fallbackRes.status >= 400 && fallbackRes.status < 500 && fallbackRes.status !== 429) {
      const apiErrMsg =
        fallbackRes.data?.msg ||
        fallbackRes.data?.error_description ||
        fallbackRes.data?.message ||
        'Your Google login session has expired or is invalid. Please sign in again.'
      return {
        authenticated: false,
        status: 401,
        errorType: 'SESSION_EXPIRED',
        error: apiErrMsg,
      }
    }
    lastHttpFailure = `HTTP ${fallbackRes.status}`
  } catch (fallbackErr) {
    lastNetworkErr = fallbackErr
  }

  // Fallback 2: Cryptographic asymmetric JWKS signature verification (ES256/RS256)
  const jwksCheck = await verifyAsymmetricJwtLocally(trimmedToken, supabaseUrl)
  if (jwksCheck?.expired) {
    return {
      authenticated: false,
      status: 401,
      errorType: 'SESSION_EXPIRED',
      error: 'Your Google login session has expired. Please sign in again.',
    }
  }
  if (jwksCheck?.user?.id) {
    return { authenticated: true, status: 200, user: jwksCheck.user }
  }

  const rootErr = lastNetworkErr?.cause && typeof lastNetworkErr.cause === 'object' ? lastNetworkErr.cause : lastNetworkErr
  return {
    authenticated: false,
    status: 503,
    errorType: 'AUTH_SERVICE_UNAVAILABLE',
    error: lastHttpFailure
      ? `Supabase Auth returned ${lastHttpFailure} while verifying your session.`
      : formatTransportDiagnostic(lastNetworkErr, supabaseUrl),
    diagnostic: lastHttpFailure
      ? { httpFailure: lastHttpFailure }
      : {
          code: rootErr?.code || lastNetworkErr?.code || null,
          syscall: rootErr?.syscall || lastNetworkErr?.syscall || null,
          hostname: rootErr?.hostname || lastNetworkErr?.hostname || new URL(supabaseUrl).hostname,
          port: rootErr?.port ?? lastNetworkErr?.port ?? 443,
        },
  }
}

async function resilientSupabaseGet(url, headers, fetcher) {
  if (fetcher) {
    const res = await fetcher(url, { method: 'GET', headers })
    return { status: res.status, ok: res.ok, data: res.ok ? await res.json() : null }
  }
  try {
    const res = await globalThis.fetch(url, { method: 'GET', headers })
    return { status: res.status, ok: res.ok, data: res.ok ? await res.json() : null }
  } catch {
    try {
      const res = await httpsJsonRequest(url, { headers, timeoutMs: 8000 })
      return { status: res.status, ok: res.status >= 200 && res.status < 300, data: res.data }
    } catch (err1) {
      const hostname = new URL(url).hostname
      const ip = await resolveHostnameIpv4(hostname)
      if (!ip) throw err1
      const res = await httpsJsonRequest(url, { headers, connectIp: ip, timeoutMs: 8000 })
      return { status: res.status, ok: res.status >= 200 && res.status < 300, data: res.data }
    }
  }
}

/**
 * Verifies that the authenticated user owns `reportId` or holds an active accepted nominee share (`shareId` / `report_shares`).
 * Queries Supabase PostgREST using ONLY the caller's verified JWT (RLS-enforced).
 */
export async function verifyReportAuthorization({ reportId, shareId, token, authUser, options = {} }) {
  if (!reportId && !shareId) {
    return { authorized: true }
  }
  if (!authUser?.id || !token) {
    return {
      authorized: false,
      status: 401,
      errorType: 'UNAUTHORIZED',
      error: 'Authentication required to access this report.',
    }
  }

  const { supabaseUrl, anonKey } = {
    ...getSupabasePublicConfig(),
    ...(options.config || {}),
  }

  try {
    if (shareId) {
      const shareRes = await resilientSupabaseGet(
        `${supabaseUrl}/rest/v1/report_shares?id=eq.${encodeURIComponent(shareId)}&select=id,patient_user_id,nominee_user_id,medical_report_id,can_view,revoked_at,nominee_invitations(status,revoked_at)`,
        { apikey: anonKey, Authorization: `Bearer ${token}` },
        options.fetcher
      )
      const rows = shareRes.ok ? shareRes.data : []
      const share = Array.isArray(rows) ? rows[0] : null
      if (
        !share ||
        share.revoked_at ||
        !share.can_view ||
        share.nominee_user_id !== authUser.id ||
        share.nominee_invitations?.status !== 'accepted' ||
        share.nominee_invitations?.revoked_at
      ) {
        return {
          authorized: false,
          status: 403,
          errorType: 'FORBIDDEN',
          error: 'Access denied: You are not authorized to access this shared medical report.',
        }
      }
      return { authorized: true, reportId: share.medical_report_id }
    }

    const reportRes = await resilientSupabaseGet(
      `${supabaseUrl}/rest/v1/medical_reports?id=eq.${encodeURIComponent(reportId)}&select=id,user_id`,
      { apikey: anonKey, Authorization: `Bearer ${token}` },
      options.fetcher
    )
    if (!reportRes.ok) {
      return {
        authorized: false,
        status: 403,
        errorType: 'FORBIDDEN',
        error: 'Unable to verify report ownership permissions.',
      }
    }
    const rows = reportRes.data
    if (!Array.isArray(rows) || rows.length === 0) {
      return {
        authorized: false,
        status: 403,
        errorType: 'FORBIDDEN',
        error: 'Access denied: Report not found or not shared with your account.',
      }
    }
    return { authorized: true, reportId: rows[0].id }
  } catch (authzErr) {
    logServerAuthDiagnostic('verifyReportAuthorization', supabaseUrl, authzErr)
    return {
      authorized: false,
      status: 503,
      errorType: 'AUTH_SERVICE_UNAVAILABLE',
      error: formatTransportDiagnostic(authzErr, supabaseUrl),
    }
  }
}

export async function requireAuthenticatedUser(req, res, options = {}) {
  const token = extractBearerToken(req)
  const verification = await verifySupabaseAccessToken(token, options)

  if (!verification.authenticated) {
    res.statusCode = verification.status || 401
    res.setHeader('Content-Type', 'application/json')
    res.end(
      JSON.stringify({
        success: false,
        errorType: verification.errorType || 'UNAUTHORIZED',
        error: verification.error,
        ...(verification.diagnostic ? { diagnostic: verification.diagnostic } : {}),
      })
    )
    return null
  }

  return verification.user
}
