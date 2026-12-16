/**
 * test-google-vault-chat.js
 * Comprehensive verification suite for Google OAuth, AI Chatbot Persistence & Protection,
 * Backend Auth Middleware, Private Medical Reports Vault (medical-reports), Cross-User RLS/Isolation,
 * Single-Report Ollama Analysis, Multilingual Preservation (en/te/ta), and Secret-Leakage Audits.
 */

import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import http from 'node:http'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

import { createArogyaServer } from './server.js'
import {
  extractBearerToken,
  verifySupabaseAccessToken,
  requireAuthenticatedUser,
  getSupabasePublicConfig,
} from './src/backend/authMiddleware.js'
import { formatAuthError, parseAuthUrlError } from './src/utils/authErrors.js'
import {
  isValidSupabaseUuid,
  buildConversationTitle,
  formatChatMessageInsert,
} from './src/hooks/useChatStore.js'
import {
  MEDICAL_REPORTS_BUCKET,
  MAX_REPORT_SIZE_BYTES,
  VAULT_REPORT_TYPES,
  sanitizeVaultFileName,
  buildVaultStoragePath,
  validatePdfReportFile,
  assertReportOwnership,
  filterVaultReports,
} from './src/hooks/useMedicalVault.js'
import { processDocumentBuffer } from './src/backend/documentProcessor.js'
import { chatWithOllama, validateLanguageOutput } from './src/backend/ollamaChatService.js'

console.log('🧪 ================================================================')
console.log('🧪 STARTING GOOGLE AUTH + AI CHATBOT + MEDICAL VAULT VERIFICATION')
console.log('🧪 ================================================================\n')

async function runTests() {
  // ── 1. Security Audit: Zero Secrets in Frontend / Backend Source ────────
  console.log('▶ Test 1: Auditing codebase for secret leakage (no service-role keys or Google Client Secrets)...')
  const walkDir = (dir) => {
    let files = []
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        files = files.concat(walkDir(full))
      } else if (/\.(js|jsx)$/.test(entry.name)) {
        files.push(full)
      }
    }
    return files
  }

  const srcFiles = walkDir(path.join(__dirname, 'src'))
  for (const file of srcFiles) {
    const code = fs.readFileSync(file, 'utf-8')
    assert.ok(!code.includes('SUPABASE_SERVICE_ROLE_KEY'), `${file} must NOT reference SUPABASE_SERVICE_ROLE_KEY`)
    assert.ok(!code.includes('service_role'), `${file} must NOT contain service_role key`)
    assert.ok(!code.includes('GOCSPX-'), `${file} must NOT expose Google Client Secret`)
  }
  const { supabaseUrl, anonKey } = getSupabasePublicConfig()
  assert.ok(supabaseUrl.startsWith('https://'), 'Supabase URL configured cleanly')
  assert.ok(anonKey && !anonKey.includes('service_role'), 'Only public anon/publishable key is configured')

  const sbClientCode = fs.readFileSync(path.join(__dirname, 'src/services/supabaseClient.js'), 'utf-8')
  assert.ok(sbClientCode.includes("flowType: 'pkce'"), 'Supabase client configured for OAuth PKCE flow')
  assert.ok(sbClientCode.includes('detectSessionInUrl: true'), 'Supabase client detects OAuth callback params in URL')
  const appCode = fs.readFileSync(path.join(__dirname, 'src/App.jsx'), 'utf-8')
  assert.ok(appCode.includes('/auth/callback'), 'App handles /auth/callback route cleanly')
  assert.ok(appCode.includes('RouteErrorBoundary'), 'App wraps routes in RouteErrorBoundary to prevent blank crashes')

  // Verify auth login pages never pass raw parseAuthUrlError() object to setError/toLowerCase
  for (const authPage of ['pages/AIAssistantAuth.jsx', 'pages/MedicalRecordsAuth.jsx', 'pages/Login.jsx']) {
    const code = fs.readFileSync(path.join(__dirname, 'src', authPage), 'utf-8')
    assert.ok(!code.includes('parsedErr.toLowerCase'), `${authPage} must NOT call .toLowerCase() on parseAuthUrlError() object`)
    assert.ok(!code.includes('setError(urlErr)'), `${authPage} must pass urlErr.message string to setError(), not raw object`)
  }
  console.log(`  ✓ Audited ${srcFiles.length} source files: zero secret leakage, OAuth PKCE & ErrorBoundary configured.\n`)

  // ── 2. Google OAuth Cancellation & Error Formatting ─────────────────────
  console.log('▶ Test 2: Verifying Google OAuth cancellation & error handling...')
  const cancelMsg = formatAuthError(new Error('access_denied: The user denied access'))
  assert.ok(cancelMsg.toLowerCase().includes('cancelled'), 'Must give clean message when Google sign-in is cancelled')

  const disabledMsg = formatAuthError(new Error('Unsupported provider: provider is not enabled'))
  assert.ok(disabledMsg.includes('Google sign-in is not yet enabled'), 'Must clearly diagnose disabled Google provider')

  const fakeWin = {
    location: {
      search: '?error=access_denied&error_description=User%20cancelled%20Google%20login',
      hash: '',
      pathname: '/ai-assistant',
    },
    history: {
      replaceState: () => {},
    },
  }
  const origWin = globalThis.window
  globalThis.window = fakeWin
  try {
    const parsedUrlErr = parseAuthUrlError()
    assert.ok(parsedUrlErr && typeof parsedUrlErr === 'object', 'parseAuthUrlError returns structured error object')
    assert.strictEqual(parsedUrlErr.isCancelled, true, 'parseAuthUrlError detects Google OAuth cancellation redirect')
    assert.ok(parsedUrlErr.message.toLowerCase().includes('cancelled'), 'parseAuthUrlError message explains cancellation')
  } finally {
    if (origWin === undefined) delete globalThis.window
    else globalThis.window = origWin
  }
  console.log('  ✓ Google OAuth cancellation & provider error formatting passed.\n')

  // ── 3. Backend Auth Middleware (401/200 Verification + Live HTTP Server) ──
  console.log('▶ Test 3: Verifying backend token verification & HTTP route protection...')
  assert.strictEqual(extractBearerToken({ headers: { authorization: 'Bearer abc.123.xyz' } }), 'abc.123.xyz')
  assert.strictEqual(extractBearerToken({ headers: {} }), '')

  const missingTokenRes = await verifySupabaseAccessToken('')
  assert.strictEqual(missingTokenRes.authenticated, false)
  assert.strictEqual(missingTokenRes.status, 401)

  const invalidTokenRes = await verifySupabaseAccessToken('invalid.jwt.token', {
    fetcher: async () => ({ ok: false, status: 401, json: async () => ({ error: 'invalid JWT' }) }),
  })
  assert.strictEqual(invalidTokenRes.authenticated, false)
  assert.strictEqual(invalidTokenRes.status, 401)

  const validTokenRes = await verifySupabaseAccessToken('valid.google.jwt', {
    fetcher: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ id: '11111111-1111-4111-8111-111111111111', email: 'patient@gmail.com' }),
    }),
  })
  assert.strictEqual(validTokenRes.authenticated, true)
  assert.strictEqual(validTokenRes.status, 200)
  assert.strictEqual(validTokenRes.user.email, 'patient@gmail.com')

  // Live HTTP server check (unauthenticated requests MUST fail with 401)
  const server = createArogyaServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  try {
    const unauthChatRes = await fetch(`http://127.0.0.1:${port}/api/document/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
    })
    assert.strictEqual(unauthChatRes.status, 401, '/api/document/chat without Bearer token must return 401')
    const unauthProcessRes = await fetch(`http://127.0.0.1:${port}/api/document/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: 'test.pdf', fileBase64: 'JVBERi0xLjQ=' }),
    })
    assert.strictEqual(unauthProcessRes.status, 401, '/api/document/process without Bearer token must return 401')

    const bogusJwtRes = await fetch(`http://127.0.0.1:${port}/api/document/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid-token-should-fail-supabase',
      },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
    })
    assert.strictEqual(bogusJwtRes.status, 401, '/api/document/chat with invalid Bearer token must return 401')
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
  console.log('  ✓ Backend auth middleware & HTTP 401 rejection verified.\n')

  // ── 4. Chat Conversation Persistence & User Isolation Helpers ───────────
  console.log('▶ Test 4: Verifying Supabase chat store helpers & conversation formatting...')
  const userA = '11111111-1111-4111-8111-111111111111'
  const userB = '22222222-2222-4222-8222-222222222222'
  assert.strictEqual(isValidSupabaseUuid(userA), true)
  assert.strictEqual(isValidSupabaseUuid('demo-doctor-001'), false)
  assert.strictEqual(
    buildConversationTitle('  Explain my   hemoglobin blood test results from yesterday please  ').length <= 56,
    true
  )
  const msgInsert = formatChatMessageInsert({
    conversationId: '33333333-3333-4333-8333-333333333333',
    userId: userA,
    role: 'user',
    content: 'What is HbA1c?',
    language: 'te',
  })
  assert.strictEqual(msgInsert.user_id, userA)
  assert.strictEqual(msgInsert.language, 'te')
  console.log('  ✓ Chat store payload & UUID checks passed.\n')

  // ── 5. Medical Reports Vault Validation, Path Scoping, Search & Filter ──
  console.log('▶ Test 5: Verifying Medical Reports Vault validation, scoping, and cross-user isolation...')
  assert.strictEqual(MEDICAL_REPORTS_BUCKET, 'medical-reports')
  assert.strictEqual(VAULT_REPORT_TYPES.length, 6)
  for (const requiredType of ['blood_test', 'ecg', 'xray', 'mri', 'ct_scan', 'other']) {
    assert.ok(VAULT_REPORT_TYPES.some((t) => t.id === requiredType), `Supports report type ${requiredType}`)
  }

  // Reject non-PDF
  const jpgCheck = validatePdfReportFile({ name: 'scan.jpg', type: 'image/jpeg', size: 1024 })
  assert.strictEqual(jpgCheck.valid, false, 'Must reject non-PDF file uploads in vault')

  // Reject oversized PDF
  const oversizedCheck = validatePdfReportFile({
    name: 'huge.pdf',
    type: 'application/pdf',
    size: MAX_REPORT_SIZE_BYTES + 1,
  })
  assert.strictEqual(oversizedCheck.valid, false, 'Must reject PDF larger than 10 MB')

  // Accept valid PDF
  const validPdfCheck = validatePdfReportFile({ name: 'CBC Report.pdf', type: 'application/pdf', size: 512000 })
  assert.strictEqual(validPdfCheck.valid, true)

  // Storage path scoped strictly under user ID
  const pathA = buildVaultStoragePath(userA, '../Blood Test (Oct).pdf', 1700000000000)
  assert.ok(pathA.startsWith(`${userA}/1700000000000_`), 'Storage path must start with {auth.uid()}/')
  assert.ok(!pathA.includes('..'), 'Storage path must sanitize traversal characters')

  // Cross-user isolation check (User B cannot access User A's report)
  const reportOwnedByA = {
    id: '44444444-4444-4444-8444-444444444444',
    user_id: userA,
    report_name: 'Blood_Test.pdf',
    report_type: 'blood_test',
    storage_path: pathA,
  }
  assert.strictEqual(assertReportOwnership(reportOwnedByA, userA), true, 'User A owns User A report')
  assert.strictEqual(assertReportOwnership(reportOwnedByA, userB), false, 'User B MUST NOT access User A report')
  assert.strictEqual(
    assertReportOwnership({ ...reportOwnedByA, storage_path: `${userB}/tampered.pdf` }, userA),
    false,
    'Mismatched folder ownership must fail'
  )

  // Search & filter
  const sampleReports = [
    { id: '1', report_name: 'CBC_Oct2026.pdf', report_type: 'blood_test', description: 'Hemoglobin check' },
    { id: '2', report_name: '12_Lead_ECG.pdf', report_type: 'ecg', description: 'Cardiology clinic' },
    { id: '3', report_name: 'Chest_Scan.pdf', report_type: 'xray', description: 'Routine screening' },
  ]
  assert.strictEqual(filterVaultReports(sampleReports, { reportType: 'ecg' }).length, 1)
  assert.strictEqual(filterVaultReports(sampleReports, { query: 'hemoglobin' }).length, 1)
  assert.strictEqual(filterVaultReports(sampleReports, { query: 'cardiology', reportType: 'blood_test' }).length, 0)

  // Ensure vault hook uses signed URLs only and never getPublicUrl
  const vaultHookCode = fs.readFileSync(path.join(__dirname, 'src/hooks/useMedicalVault.js'), 'utf-8')
  assert.ok(vaultHookCode.includes('createSignedUrl('), 'Vault hook must use signed URLs')
  assert.ok(!vaultHookCode.includes('getPublicUrl('), 'Vault hook must NEVER use public URLs')
  console.log('  ✓ Medical Reports Vault validation, isolation & signed URL checks passed.\n')

  // ── 6. SQL Migration 005 RLS & Storage Policy Audit ─────────────────────
  console.log('▶ Test 6: Auditing 005_google_auth_chatbot_vault.sql RLS & bucket config...')
  const sqlPath = path.resolve(__dirname, '../supabase/migrations/005_google_auth_chatbot_vault.sql')
  const sql = fs.readFileSync(sqlPath, 'utf-8')
  for (const table of ['user_profiles', 'chat_conversations', 'chat_messages', 'medical_reports']) {
    assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS public.${table}`), `SQL creates ${table}`)
    assert.ok(sql.includes(`ENABLE ROW LEVEL SECURITY`), `SQL enables RLS`)
  }
  assert.ok(/INSERT INTO storage\.buckets[\s\S]*'medical-reports'[\s\S]*false,\s*10485760,\s*ARRAY\['application\/pdf'\]/i.test(sql), 'Private PDF-only medical-reports bucket configured')
  assert.ok(sql.includes("storage.foldername(name))[1] = auth.uid()::text"), 'Storage RLS scopes files to user folder')
  console.log('  ✓ SQL schema & private Storage RLS verified.\n')

  // ── 7. Live Single-Report Analysis & Multilingual (en/te/ta) Check ──────
  console.log('▶ Test 7: Running live Ollama single-report & multilingual verification...')
  const pdfPath = path.join(__dirname, 'scratch/Sample_Blood_Test.pdf')
  assert.ok(fs.existsSync(pdfPath), 'scratch/Sample_Blood_Test.pdf must exist')
  const pdfBuf = fs.readFileSync(pdfPath)
  const processed = await processDocumentBuffer('Sample_Blood_Test.pdf', pdfBuf)
  assert.strictEqual(processed.success, true)

  const singleReportRes = await chatWithOllama({
    messages: [{ role: 'user', content: 'Summarize this single blood report clearly with Hemoglobin and glucose values.' }],
    activeDocuments: [processed],
    language: 'English',
    languageCode: 'en',
  })
  assert.strictEqual(singleReportRes.success, true, 'Single report Ollama summary must succeed')
  assert.ok(
    singleReportRes.content.includes('11.2') || singleReportRes.content.toLowerCase().includes('hemoglobin'),
    'Summary must reflect actual PDF values'
  )

  const teluguRes = await chatWithOllama({
    messages: [{ role: 'user', content: 'రక్తపోటు అంటే ఏమిటి? సరళంగా చెప్పండి.' }],
    language: 'Telugu',
    languageCode: 'te',
  })
  assert.strictEqual(teluguRes.success, true, 'Telugu chat must succeed')
  assert.strictEqual(validateLanguageOutput(teluguRes.content, 'te').valid, true, 'Telugu output must pass script validation')

  const tamilRes = await chatWithOllama({
    messages: [{ role: 'user', content: 'இரத்த அழுத்தம் என்றால் என்ன? எளிமையாக விளக்கவும்.' }],
    language: 'Tamil',
    languageCode: 'ta',
  })
  assert.strictEqual(tamilRes.success, true, 'Tamil chat must succeed')
  assert.strictEqual(validateLanguageOutput(tamilRes.content, 'ta').valid, true, 'Tamil output must pass script validation')
  console.log('  ✓ Live Ollama single-PDF + English/Telugu/Tamil tests passed.\n')

  console.log('🎉 ALL GOOGLE AUTH, CHATBOT & MEDICAL REPORTS VAULT TESTS PASSED!')
}

runTests().catch((err) => {
  console.error('❌ Verification failed:', err)
  process.exit(1)
})
