/**
 * test-nominee-access.js
 * Comprehensive automated test suite for Nominee Gmail Authentication & Secure Nominee Access:
 * Covers all 11 scenarios in Module 8 + HTTP route auth + SQL RLS/RPC audit + zero-secret check.
 */

import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { createArogyaServer } from './server.js'
import {
  generateInvitationTokenPair,
  hashInvitationToken,
  evaluateInvitationAccess,
  evaluateReportShareAccess,
  handleNomineeSendInvite,
  handleNomineeInvitationPreview,
  handleNomineeInvitationRespond,
  handleNomineeReportAccess,
} from './src/backend/nomineeService.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function createMockRes() {
  const headers = {}
  return {
    statusCode: 200,
    headers,
    body: null,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v
    },
    end(chunk) {
      this.body = chunk
    },
  }
}

function createInMemorySupabaseBackend() {
  const patientA = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'patient.a@gmail.com', user_metadata: { full_name: 'Patient Alpha' } }
  const patientB = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'patient.b@gmail.com', user_metadata: { full_name: 'Patient Beta' } }
  const nomineeCorrect = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', email: 'nominee.trusted@gmail.com', user_metadata: { full_name: 'Trusted Nominee' } }
  const nomineeWrong = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', email: 'attacker.other@gmail.com', user_metadata: { full_name: 'Wrong Account' } }

  const usersByToken = {
    'jwt-patient-a': patientA,
    'jwt-patient-b': patientB,
    'jwt-nominee-ok': nomineeCorrect,
    'jwt-nominee-wrong': nomineeWrong,
  }

  const state = {
    invitations: [],
    reports: [
      {
        id: '10101010-1010-4010-8010-101010101010',
        user_id: patientA.id,
        report_name: 'PatientA_Blood_Report.pdf',
        report_type: 'blood_test',
        storage_path: `${patientA.id}/1700000001_PatientA_Blood_Report.pdf`,
        file_size: 4096,
      },
      {
        id: '20202020-2020-4020-8020-202020202020',
        user_id: patientA.id,
        report_name: 'PatientA_Unshared_ECG.pdf',
        report_type: 'ecg',
        storage_path: `${patientA.id}/1700000002_PatientA_Unshared_ECG.pdf`,
        file_size: 4096,
      },
      {
        id: '30303030-3030-4030-8030-303030303030',
        user_id: patientB.id,
        report_name: 'PatientB_MRI_Secret.pdf',
        report_type: 'mri',
        storage_path: `${patientB.id}/1700000003_PatientB_MRI_Secret.pdf`,
        file_size: 4096,
      },
    ],
    shares: [],
    auditLogs: [],
  }

  const fetcher = async (url, opts = {}) => {
    const headers = opts.headers || {}
    const authHeader = headers.Authorization || headers.authorization || ''
    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    const caller = usersByToken[token] || null

    if (url.endsWith('/auth/v1/user')) {
      if (!caller) return { ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) }
      return { ok: true, status: 200, json: async () => caller }
    }

    if (url.includes('/rest/v1/nominee_invitations')) {
      if (opts.method === 'GET') {
        const emailMatch = url.match(/nominee_email=eq\.([^&]+)/)
        const patientMatch = url.match(/patient_user_id=eq\.([^&]+)/)
        const idMatch = url.match(/id=eq\.([^&]+)/)
        const filtered = state.invitations.filter((inv) => {
          if (patientMatch && inv.patient_user_id !== decodeURIComponent(patientMatch[1])) return false
          if (emailMatch && inv.nominee_email !== decodeURIComponent(emailMatch[1])) return false
          if (idMatch && inv.id !== decodeURIComponent(idMatch[1])) return false
          if (url.includes('status=in.(pending,accepted)') && !['pending', 'accepted'].includes(inv.status)) return false
          return true
        })
        return { ok: true, status: 200, text: async () => JSON.stringify(filtered) }
      }

      if (opts.method === 'POST') {
        const body = JSON.parse(opts.body)
        const created = {
          id: `inv-${state.invitations.length + 1}`,
          ...body,
          nominee_user_id: null,
          accepted_at: null,
          revoked_at: null,
          created_at: new Date().toISOString(),
        }
        state.invitations.push(created)
        return { ok: true, status: 201, text: async () => JSON.stringify([created]) }
      }
    }

    if (url.includes('/rest/v1/nominee_audit_logs')) {
      const body = JSON.parse(opts.body)
      state.auditLogs.push(body)
      return { ok: true, status: 201, text: async () => JSON.stringify([body]) }
    }

    if (url.endsWith('/rest/v1/rpc/preview_nominee_invitation')) {
      const { p_token_hash } = JSON.parse(opts.body)
      const inv = state.invitations.find((i) => i.invitation_token_hash === p_token_hash)
      const evalRes = evaluateInvitationAccess({ invitation: inv, authenticatedUser: caller })
      if (!evalRes.allowed) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            ok: false,
            code: evalRes.code,
            error: evalRes.error,
            invited_email: inv?.nominee_email,
            signed_in_email: caller?.email,
          }),
        }
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, invitation: inv }) }
    }

    if (url.endsWith('/rest/v1/rpc/respond_to_nominee_invitation')) {
      const { p_token_hash, p_decision } = JSON.parse(opts.body)
      const inv = state.invitations.find((i) => i.invitation_token_hash === p_token_hash)
      const evalRes = evaluateInvitationAccess({ invitation: inv, authenticatedUser: caller })
      if (!evalRes.allowed) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            ok: false,
            code: evalRes.code,
            error: evalRes.error,
            invited_email: inv?.nominee_email,
            signed_in_email: caller?.email,
          }),
        }
      }
      inv.status = p_decision === 'accept' ? 'accepted' : 'rejected'
      inv.nominee_user_id = caller.id
      if (p_decision === 'accept') inv.accepted_at = new Date().toISOString()
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ ok: true, status: inv.status, invitation_id: inv.id, patient_name: inv.patient_name }),
      }
    }

    if (url.includes('/rest/v1/report_shares')) {
      const idMatch = url.match(/id=eq\.([^&]+)/)
      const shareId = idMatch ? decodeURIComponent(idMatch[1]) : null
      const share = state.shares.find((s) => s.id === shareId)
      // Simulate Supabase RLS for nominee
      if (!share || !caller || (share.patient_user_id !== caller.id && share.nominee_user_id !== caller.id)) {
        return { ok: true, status: 200, text: async () => JSON.stringify([]) }
      }
      const inv = state.invitations.find((i) => i.id === share.invitation_id)
      const rep = state.reports.find((r) => r.id === share.medical_report_id)
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify([{ ...share, nominee_invitations: inv, medical_reports: rep }]),
      }
    }

    if (url.includes('/storage/v1/object/authenticated/medical-reports/')) {
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF'),
      }
    }

    return { ok: false, status: 404, text: async () => 'Not mocked' }
  }

  return { state, patientA, patientB, nomineeCorrect, nomineeWrong, fetcher }
}

async function runTests() {
  console.log('🧪 ================================================================')
  console.log('🧪 STARTING NOMINEE GMAIL AUTH & SECURE ACCESS VERIFICATION SUITE')
  console.log('🧪 ================================================================\n')

  const mock = createInMemorySupabaseBackend()
  const cfg = { supabaseUrl: 'https://example.supabase.co', anonKey: 'public-anon-key' }

  // ── 1 & 2. Patient adds nominee Gmail & Invitation is sent (blocks self/dup) ──
  console.log('▶ Tests 1-2: Patient adds nominee Gmail, blocks self-invite & duplicate active invites...')
  const selfRes = createMockRes()
  await handleNomineeSendInvite(
    { headers: { authorization: 'Bearer jwt-patient-a' } },
    selfRes,
    Buffer.from(JSON.stringify({ nomineeName: 'Myself', nomineeEmail: 'patient.a@gmail.com' })),
    { fetcher: mock.fetcher, config: cfg }
  )
  assert.strictEqual(selfRes.statusCode, 400, 'Self-invite must be rejected')

  const inviteRes = createMockRes()
  await handleNomineeSendInvite(
    { headers: { authorization: 'Bearer jwt-patient-a' } },
    inviteRes,
    Buffer.from(JSON.stringify({ nomineeName: 'Trusted Nominee', nomineeEmail: 'nominee.trusted@gmail.com', origin: 'http://localhost:5173' })),
    { fetcher: mock.fetcher, config: cfg }
  )
  assert.strictEqual(inviteRes.statusCode, 200, 'Patient A should create pending invitation')
  const invitePayload = JSON.parse(inviteRes.body)
  assert.ok(invitePayload.inviteUrl.includes('/nominee-invite?token='), 'Invitation URL contains secure raw token')
  const rawToken = new URL(invitePayload.inviteUrl).searchParams.get('token')
  assert.strictEqual(mock.state.invitations[0].invitation_token_hash, hashInvitationToken(rawToken), 'Only SHA-256 hash stored in DB')
  assert.strictEqual(mock.state.invitations[0].status, 'pending')

  const dupRes = createMockRes()
  await handleNomineeSendInvite(
    { headers: { authorization: 'Bearer jwt-patient-a' } },
    dupRes,
    Buffer.from(JSON.stringify({ nomineeName: 'Trusted Nominee', nomineeEmail: 'nominee.trusted@gmail.com' })),
    { fetcher: mock.fetcher, config: cfg }
  )
  assert.strictEqual(dupRes.statusCode, 409, 'Duplicate active invitation must be rejected')
  console.log('  ✓ Self-invite rejection, SHA-256 token hashing, & duplicate check passed.\n')

  // ── 4. Different Gmail account is rejected ──
  console.log('▶ Test 4: Wrong Gmail account rejected from previewing/accepting invitation...')
  const wrongPreviewRes = createMockRes()
  await handleNomineeInvitationPreview(
    { headers: { authorization: 'Bearer jwt-nominee-wrong' } },
    wrongPreviewRes,
    Buffer.from(JSON.stringify({ token: rawToken })),
    { fetcher: mock.fetcher, config: cfg }
  )
  assert.strictEqual(wrongPreviewRes.statusCode, 403, 'Different Gmail must be rejected on preview')
  assert.strictEqual(JSON.parse(wrongPreviewRes.body).errorType, 'EMAIL_MISMATCH')

  const wrongAcceptRes = createMockRes()
  await handleNomineeInvitationRespond(
    { headers: { authorization: 'Bearer jwt-nominee-wrong' } },
    wrongAcceptRes,
    Buffer.from(JSON.stringify({ token: rawToken, decision: 'accept' })),
    { fetcher: mock.fetcher, config: cfg }
  )
  assert.strictEqual(wrongAcceptRes.statusCode, 403, 'Different Gmail must be rejected on accept')
  console.log('  ✓ Wrong Gmail rejected with 403 EMAIL_MISMATCH.\n')

  // ── 3. Correct Gmail accepts invitation ──
  console.log('▶ Test 3: Correct Gmail accepts invitation and links nominee Supabase UID...')
  const okPreviewRes = createMockRes()
  await handleNomineeInvitationPreview(
    { headers: { authorization: 'Bearer jwt-nominee-ok' } },
    okPreviewRes,
    Buffer.from(JSON.stringify({ token: rawToken })),
    { fetcher: mock.fetcher, config: cfg }
  )
  assert.strictEqual(okPreviewRes.statusCode, 200)

  const okAcceptRes = createMockRes()
  await handleNomineeInvitationRespond(
    { headers: { authorization: 'Bearer jwt-nominee-ok' } },
    okAcceptRes,
    Buffer.from(JSON.stringify({ token: rawToken, decision: 'accept' })),
    { fetcher: mock.fetcher, config: cfg }
  )
  assert.strictEqual(okAcceptRes.statusCode, 200)
  assert.strictEqual(mock.state.invitations[0].status, 'accepted')
  assert.strictEqual(mock.state.invitations[0].nominee_user_id, mock.nomineeCorrect.id)
  console.log('  ✓ Correct Gmail accepted invitation and linked nominee UID.\n')

  // ── 5, 6, 7. View authorized, block unshared, block download without permission ──
  console.log('▶ Tests 5-7: Explicit report share, unshared report blocking, & download permission enforcement...')
  const share1 = {
    id: 'share-authorized-1',
    patient_user_id: mock.patientA.id,
    nominee_user_id: mock.nomineeCorrect.id,
    invitation_id: mock.state.invitations[0].id,
    medical_report_id: mock.state.reports[0].id,
    can_view: true,
    can_download: false, // Default disabled
    revoked_at: null,
  }
  mock.state.shares.push(share1)

  const viewOkRes = createMockRes()
  await handleNomineeReportAccess(
    { headers: { authorization: 'Bearer jwt-nominee-ok' } },
    viewOkRes,
    Buffer.from(JSON.stringify({ shareId: share1.id, action: 'view' })),
    { fetcher: mock.fetcher, config: cfg }
  )
  assert.strictEqual(viewOkRes.statusCode, 200, 'Nominee should view explicitly shared report')
  assert.strictEqual(viewOkRes.headers['content-type'], 'application/pdf')
  assert.ok(viewOkRes.headers['cache-control'].includes('no-store'), 'Responses must disable caching')

  const dlDeniedRes = createMockRes()
  await handleNomineeReportAccess(
    { headers: { authorization: 'Bearer jwt-nominee-ok' } },
    dlDeniedRes,
    Buffer.from(JSON.stringify({ shareId: share1.id, action: 'download' })),
    { fetcher: mock.fetcher, config: cfg }
  )
  assert.strictEqual(dlDeniedRes.statusCode, 403, 'Nominee cannot download when can_download=false')
  assert.strictEqual(JSON.parse(dlDeniedRes.body).errorType, 'DOWNLOAD_NOT_PERMITTED')

  // Enable download -> succeeds
  share1.can_download = true
  const dlOkRes = createMockRes()
  await handleNomineeReportAccess(
    { headers: { authorization: 'Bearer jwt-nominee-ok' } },
    dlOkRes,
    Buffer.from(JSON.stringify({ shareId: share1.id, action: 'download' })),
    { fetcher: mock.fetcher, config: cfg }
  )
  assert.strictEqual(dlOkRes.statusCode, 200, 'Nominee can download after patient enables can_download')

  // Unshared report (non-existent share or different user) is rejected
  const unsharedRes = createMockRes()
  await handleNomineeReportAccess(
    { headers: { authorization: 'Bearer jwt-nominee-ok' } },
    unsharedRes,
    Buffer.from(JSON.stringify({ shareId: 'unshared-report-id', action: 'view' })),
    { fetcher: mock.fetcher, config: cfg }
  )
  assert.strictEqual(unsharedRes.statusCode, 403, 'Nominee cannot access unshared report')
  console.log('  ✓ View allowed, download blocked until approved, unshared report blocked.\n')

  // ── 8 & 9. Patient revokes access -> Nominee immediately loses access ──
  console.log('▶ Tests 8-9: Patient revokes share/nominee & nominee loses access immediately...')
  share1.revoked_at = new Date().toISOString()
  const revokedViewRes = createMockRes()
  await handleNomineeReportAccess(
    { headers: { authorization: 'Bearer jwt-nominee-ok' } },
    revokedViewRes,
    Buffer.from(JSON.stringify({ shareId: share1.id, action: 'view' })),
    { fetcher: mock.fetcher, config: cfg }
  )
  assert.strictEqual(revokedViewRes.statusCode, 403, 'Revoked share must immediately block access')
  console.log('  ✓ Immediate revocation enforced (403).\n')

  // ── 10. Expired invitation cannot be accepted ──
  console.log('▶ Test 10: Expired invitation cannot be accepted...')
  const { rawToken: expRaw, tokenHash: expHash } = generateInvitationTokenPair()
  const expiredInv = {
    id: 'inv-expired',
    patient_user_id: mock.patientA.id,
    nominee_email: 'nominee.trusted@gmail.com',
    nominee_name: 'Trusted Nominee',
    invitation_token_hash: expHash,
    status: 'pending',
    expires_at: new Date(Date.now() - 60000).toISOString(),
  }
  mock.state.invitations.push(expiredInv)
  const expAcceptRes = createMockRes()
  await handleNomineeInvitationRespond(
    { headers: { authorization: 'Bearer jwt-nominee-ok' } },
    expAcceptRes,
    Buffer.from(JSON.stringify({ token: expRaw, decision: 'accept' })),
    { fetcher: mock.fetcher, config: cfg }
  )
  assert.strictEqual(expAcceptRes.statusCode, 410, 'Expired invitation must return 410 EXPIRED')
  assert.strictEqual(JSON.parse(expAcceptRes.body).errorType, 'EXPIRED')
  console.log('  ✓ Expired invitation rejected cleanly.\n')

  // ── 11. Two different patients cannot access each other's reports ──
  console.log('▶ Test 11: Two different patients strictly isolated...')
  const crossPatientRes = evaluateReportShareAccess({
    share: share1,
    invitation: mock.state.invitations[0],
    authenticatedUser: mock.patientB,
    action: 'view',
  })
  assert.strictEqual(crossPatientRes.allowed, false)
  assert.strictEqual(crossPatientRes.status, 403)

  // Live HTTP 401 checks for unauthenticated calls to /api/nominee/*
  const server = createArogyaServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  try {
    for (const endpoint of [
      '/api/nominee/send-invite',
      '/api/nominee/invitation/preview',
      '/api/nominee/invitation/respond',
      '/api/nominee/report-access',
    ]) {
      const r = await fetch(`http://127.0.0.1:${port}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      assert.strictEqual(r.status, 401, `${endpoint} must return 401 when unauthenticated`)
    }
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }

  // SQL RLS & RPC verification for 006_nominee_access.sql
  const sql006 = fs.readFileSync(path.resolve(__dirname, '../supabase/migrations/006_nominee_access.sql'), 'utf-8')
  for (const tbl of ['nominee_invitations', 'report_shares', 'nominee_audit_logs']) {
    assert.ok(sql006.includes(`CREATE TABLE IF NOT EXISTS public.${tbl}`), `Migration 006 creates ${tbl}`)
  }
  assert.ok(sql006.includes('CREATE OR REPLACE FUNCTION public.preview_nominee_invitation'), 'Migration 006 creates preview RPC')
  assert.ok(sql006.includes('CREATE OR REPLACE FUNCTION public.respond_to_nominee_invitation'), 'Migration 006 creates respond RPC')
  assert.ok(sql006.includes('Accepted nominees can read explicitly shared storage files'), 'Migration 006 scopes Storage SELECT RLS')
  assert.ok(!sql006.includes('service_role'), 'No service_role exposure')

  console.log('  ✓ Cross-patient isolation, live HTTP 401 guards, & SQL RLS checks passed.\n')
  console.log('🎉 ALL NOMINEE ACCESS & SECURITY VERIFICATION TESTS PASSED!')
}

runTests().catch((err) => {
  console.error('❌ Nominee test suite failed:', err)
  process.exit(1)
})
