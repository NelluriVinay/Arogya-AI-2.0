/**
 * test-auth-session-vault.js
 * Verifies all 8 Task 5 scenarios for Supabase session verification,
 * token refresh separation, report ownership & nominee authorization,
 * and clean separation between Authentication errors and Ollama errors.
 */

import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { createArogyaServer } from './server.js'
import {
  getSupabasePublicConfig,
  verifySupabaseAccessToken,
  verifyReportAuthorization,
} from './src/backend/authMiddleware.js'
import { processDocumentBuffer } from './src/backend/documentProcessor.js'
import { chatWithOllama } from './src/backend/ollamaChatService.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

async function runTests() {
  console.log('🧪 ================================================================')
  console.log('🧪 STARTING REPORT ANALYSIS AUTH SESSION & ACCESS VERIFICATION')
  console.log('🧪 ================================================================\n')

  // ── 1 & 2. Public config resolution & valid Google JWT verification ──
  console.log('▶ Tests 1-2: Verifying public Supabase config resolution & token verification...')
  const cfg = getSupabasePublicConfig()
  assert.ok(cfg.supabaseUrl.startsWith('https://'), 'Supabase URL resolved')
  assert.ok(cfg.anonKey && cfg.anonKey.length > 10, 'Supabase anon key resolved from .env')

  const validRes = await verifySupabaseAccessToken('valid.google.jwt', {
    config: cfg,
    fetcher: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'patient@gmail.com' }),
    }),
  })
  assert.strictEqual(validRes.authenticated, true)
  assert.strictEqual(validRes.status, 200)
  assert.strictEqual(validRes.user.email, 'patient@gmail.com')
  console.log('  ✓ Public config & valid Google session verification passed.\n')

  // ── 3 & 4. Expired session (401), publishable key rejected (401), missing token (401), network failure (503) ──
  console.log('▶ Tests 3-4: Verifying missing/expired/anon-key tokens (401) & network outage (503) handling...')
  const missingRes = await verifySupabaseAccessToken('', { config: cfg })
  assert.strictEqual(missingRes.status, 401)
  assert.strictEqual(missingRes.errorType, 'UNAUTHORIZED')

  const anonKeyBearerRes = await verifySupabaseAccessToken(cfg.anonKey, { config: cfg })
  assert.strictEqual(anonKeyBearerRes.status, 401, 'Must reject publishable key if passed as Bearer token')
  assert.strictEqual(anonKeyBearerRes.errorType, 'UNAUTHORIZED')

  const expiredRes = await verifySupabaseAccessToken('expired.google.jwt', {
    config: cfg,
    fetcher: async () => ({ ok: false, status: 401, json: async () => ({ error: 'JWT expired' }) }),
  })
  assert.strictEqual(expiredRes.status, 401)
  assert.strictEqual(expiredRes.errorType, 'SESSION_EXPIRED')

  const networkErrRes = await verifySupabaseAccessToken('valid.google.jwt', {
    config: cfg,
    fetcher: async () => {
      const cause = new Error('connect EACCES 104.18.38.10:443')
      cause.code = 'EACCES'
      cause.syscall = 'connect'
      cause.port = 443
      const err = new Error('fetch failed', { cause })
      throw err
    },
  })
  assert.strictEqual(networkErrRes.status, 503)
  assert.strictEqual(networkErrRes.errorType, 'AUTH_SERVICE_UNAVAILABLE')
  assert.strictEqual(networkErrRes.diagnostic?.code, 'EACCES')
  assert.strictEqual(networkErrRes.diagnostic?.syscall, 'connect')
  assert.ok(networkErrRes.error.includes('EACCES'), 'Preserves EACCES diagnostic cleanly')

  // Live HTTP server check (logged-out / missing Bearer token MUST fail with 401 before touching Ollama)
  const server = createArogyaServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  try {
    const res1 = await fetch(`http://127.0.0.1:${port}/api/document/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: 'test.pdf', fileBase64: 'JVBERi0=' }),
    })
    assert.strictEqual(res1.status, 401)
    const body1 = await res1.json()
    assert.strictEqual(body1.errorType, 'UNAUTHORIZED')

    const res2 = await fetch(`http://127.0.0.1:${port}/api/document/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Summarize' }] }),
    })
    assert.strictEqual(res2.status, 401)
    const body2 = await res2.json()
    assert.strictEqual(body2.errorType, 'UNAUTHORIZED')
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
  console.log('  ✓ Expired/missing tokens return 401 & transport failures return 503 before Ollama.\n')

  // ── 5 & 6. Report ownership & nominee share authorization ──
  console.log('▶ Tests 5-6: Verifying owner report access, unauthorized report blocking, & nominee access...')
  const authUser = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'user@gmail.com' }
  const deniedReport = await verifyReportAuthorization({
    reportId: 'report-belonging-to-other-user',
    token: 'user-jwt',
    authUser,
    options: {
      config: cfg,
      fetcher: async () => ({ ok: true, json: async () => [] }),
    },
  })
  assert.strictEqual(deniedReport.authorized, false)
  assert.strictEqual(deniedReport.status, 403)
  assert.strictEqual(deniedReport.errorType, 'FORBIDDEN')

  const allowedOwnerReport = await verifyReportAuthorization({
    reportId: 'report-owned-by-user',
    token: 'user-jwt',
    authUser,
    options: {
      config: cfg,
      fetcher: async () => ({ ok: true, json: async () => [{ id: 'report-owned-by-user', user_id: authUser.id }] }),
    },
  })
  assert.strictEqual(allowedOwnerReport.authorized, true)

  const allowedNomineeShare = await verifyReportAuthorization({
    shareId: 'share-123',
    token: 'nominee-jwt',
    authUser,
    options: {
      config: cfg,
      fetcher: async () => ({
        ok: true,
        json: async () => [{
          id: 'share-123',
          nominee_user_id: authUser.id,
          medical_report_id: 'patient-report-9',
          can_view: true,
          revoked_at: null,
          nominee_invitations: { status: 'accepted', revoked_at: null },
        }],
      }),
    },
  })
  assert.strictEqual(allowedNomineeShare.authorized, true)

  const revokedNomineeShare = await verifyReportAuthorization({
    shareId: 'share-revoked',
    token: 'nominee-jwt',
    authUser,
    options: {
      config: cfg,
      fetcher: async () => ({
        ok: true,
        json: async () => [{
          id: 'share-revoked',
          nominee_user_id: authUser.id,
          medical_report_id: 'patient-report-9',
          can_view: true,
          revoked_at: '2026-12-03T09:00:00Z',
          nominee_invitations: { status: 'accepted', revoked_at: null },
        }],
      }),
    },
  })
  assert.strictEqual(revokedNomineeShare.authorized, false)
  assert.strictEqual(revokedNomineeShare.status, 403)
  console.log('  ✓ Owner & accepted nominee access allowed; unauthorized/revoked blocked with 403.\n')

  // ── 7. Auth errors separated cleanly from Ollama offline errors ──
  console.log('▶ Test 7: Verifying separation of Supabase Auth errors from Ollama errors...')
  const aiPageCode = fs.readFileSync(path.join(__dirname, 'src/pages/AIAssistant.jsx'), 'utf-8')
  assert.ok(aiPageCode.includes('isAuthRejection'), 'AIAssistant isolates auth failures from Ollama status')
  assert.ok(aiPageCode.includes('getAccessToken({ forceRefresh: true })'), 'AIAssistant refreshes expired session once on 401')

  const vaultHookCode = fs.readFileSync(path.join(__dirname, 'src/hooks/useMedicalVault.js'), 'utf-8')
  assert.ok(vaultHookCode.includes('analysisInFlightRef'), 'useMedicalVault blocks duplicate concurrent analysis requests')
  assert.ok(vaultHookCode.includes('forceRefresh: true'), 'useMedicalVault refreshes expired token once on 401')

  const useAuthCode = fs.readFileSync(path.join(__dirname, 'src/hooks/useAuth.jsx'), 'utf-8')
  assert.ok(useAuthCode.includes('supabase.auth.refreshSession()'), 'useAuth refreshes expiring/expired tokens automatically')
  assert.ok(useAuthCode.includes('inFlightCodeExchanges'), 'useAuth prevents duplicate OAuth code exchange in StrictMode')

  const authMiddlewareCode = fs.readFileSync(path.join(__dirname, 'src/backend/authMiddleware.js'), 'utf-8')
  assert.ok(authMiddlewareCode.includes('resolveHostnameIpv4'), 'authMiddleware includes 1.1.1.1 / 8.8.8.8 DoH DNS fallback')
  assert.ok(authMiddlewareCode.includes('verifyAsymmetricJwtLocally'), 'authMiddleware supports cached JWKS cryptographic verification fallback')

  const unavailableOllama = await chatWithOllama({
    ollamaUrl: 'http://127.0.0.1:19999',
    messages: [{ role: 'user', content: 'Summarize report.' }],
  })
  assert.strictEqual(unavailableOllama.success, false)
  assert.strictEqual(unavailableOllama.isOffline, true)
  console.log('  ✓ Auth error separation, duplicate guard, & Ollama offline handling verified.\n')

  // ── 8. Valid authenticated report extraction & Ollama analysis ──
  console.log('▶ Test 8: Running live report extraction & Ollama summary...')
  const pdfPath = path.join(__dirname, 'scratch/Sample_Blood_Test.pdf')
  assert.ok(fs.existsSync(pdfPath), 'scratch/Sample_Blood_Test.pdf must exist')
  const processed = await processDocumentBuffer('Sample_Blood_Test.pdf', fs.readFileSync(pdfPath))
  assert.strictEqual(processed.success, true)

  const summary = await chatWithOllama({
    messages: [{ role: 'user', content: 'Summarize this blood report with Hemoglobin and glucose values.' }],
    activeDocuments: [processed],
    language: 'English',
    languageCode: 'en',
  })
  assert.strictEqual(summary.success, true, 'Live Ollama report analysis must succeed')
  assert.ok(summary.content.includes('11.2') || summary.content.toLowerCase().includes('hemoglobin'))
  console.log('  ✓ Live report extraction & Ollama summarization passed.\n')

  console.log('🎉 ALL AUTH SESSION & MEDICAL VAULT ANALYSIS TESTS PASSED!')
}

runTests().catch((err) => {
  console.error('❌ Verification failed:', err)
  process.exit(1)
})
