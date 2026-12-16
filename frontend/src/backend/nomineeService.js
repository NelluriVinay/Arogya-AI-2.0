/**
 * nomineeService.js
 * Server-side token-verified Nominee Gmail Authentication & Report Sharing backend service.
 *
 * Security model:
 * - Verifies every caller's Supabase JWT via `authMiddleware` before processing.
 * - Executes all Supabase PostgREST / RPC / Storage calls using the caller's own verified JWT
 *   plus the public anon key (NEVER embeds or uses a Supabase service-role key).
 * - Hashes invitation tokens with SHA-256 before storing or querying (`invitation_token_hash`).
 * - Re-checks active invitation + unrevoked share + `can_view` / `can_download` on EVERY access.
 * - Streams PDF bytes with `Cache-Control: no-store` so revoked access is blocked immediately.
 */

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getSupabasePublicConfig, extractBearerToken, verifySupabaseAccessToken, resilientFetch } from './authMiddleware.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const INVITATION_TTL_DAYS = 7
export const NOMINEE_SIGNED_URL_TTL_SECONDS = 30

export function normalizeEmail(email = '') {
  return String(email || '').trim().toLowerCase()
}

export function isValidEmailAddress(email = '') {
  const normalized = normalizeEmail(email)
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)
}

export function hashInvitationToken(rawToken = '') {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex')
}

export function generateInvitationTokenPair() {
  const rawToken = crypto.randomBytes(32).toString('hex')
  const tokenHash = hashInvitationToken(rawToken)
  return { rawToken, tokenHash }
}

/**
 * Pure policy evaluation for invitation preview/acceptance (mirrors SQL SECURITY DEFINER RPCs).
 */
export function evaluateInvitationAccess({ invitation, authenticatedUser, now = Date.now() }) {
  if (!authenticatedUser?.id || !authenticatedUser?.email) {
    return { allowed: false, status: 401, code: 'UNAUTHORIZED', error: 'Authentication required.' }
  }
  if (!invitation) {
    return { allowed: false, status: 404, code: 'NOT_FOUND', error: 'Invitation not found or invalid token.' }
  }
  if (invitation.patient_user_id === authenticatedUser.id) {
    return { allowed: false, status: 403, code: 'SELF_INVITE', error: 'Patients cannot accept their own nominee invitation.' }
  }
  if (normalizeEmail(invitation.nominee_email) !== normalizeEmail(authenticatedUser.email)) {
    return {
      allowed: false,
      status: 403,
      code: 'EMAIL_MISMATCH',
      error: `Signed-in account (${normalizeEmail(authenticatedUser.email)}) does not match the invited email (${normalizeEmail(invitation.nominee_email)}).`,
    }
  }
  if (invitation.status === 'revoked' || invitation.revoked_at) {
    return { allowed: false, status: 403, code: 'REVOKED', error: 'This nominee invitation has been revoked by the patient.' }
  }
  if (invitation.status === 'rejected') {
    return { allowed: false, status: 409, code: 'REJECTED', error: 'This invitation was already rejected.' }
  }
  if (invitation.status !== 'pending') {
    return { allowed: false, status: 409, code: 'ALREADY_ACCEPTED', error: `This invitation has already been ${invitation.status}.` }
  }
  const expiresMs = new Date(invitation.expires_at).getTime()
  if (!Number.isFinite(expiresMs) || expiresMs <= now) {
    return { allowed: false, status: 410, code: 'EXPIRED', error: 'This invitation has expired.' }
  }
  return { allowed: true, status: 200 }
}

/**
 * Pure policy evaluation for nominee viewing or downloading a shared report.
 */
export function evaluateReportShareAccess({ share, invitation, authenticatedUser, action = 'view' }) {
  if (!authenticatedUser?.id) {
    return { allowed: false, status: 401, code: 'UNAUTHORIZED', error: 'Authentication required.' }
  }
  if (!share || !invitation) {
    return { allowed: false, status: 403, code: 'FORBIDDEN', error: 'You do not have permission to access this medical report.' }
  }
  if (share.nominee_user_id !== authenticatedUser.id || invitation.nominee_user_id !== authenticatedUser.id) {
    return { allowed: false, status: 403, code: 'FORBIDDEN', error: 'Access denied: Report share does not belong to your account.' }
  }
  if (invitation.status !== 'accepted' || invitation.revoked_at) {
    return { allowed: false, status: 403, code: 'ACCESS_REVOKED', error: 'Nominee access has been revoked or is no longer active.' }
  }
  if (share.revoked_at) {
    return { allowed: false, status: 403, code: 'SHARE_REVOKED', error: 'Access to this specific medical report was revoked by the patient.' }
  }
  if (!share.can_view) {
    return { allowed: false, status: 403, code: 'VIEW_NOT_PERMITTED', error: 'Patient has not approved viewing permission for this report.' }
  }
  if (action === 'download' && !share.can_download) {
    return { allowed: false, status: 403, code: 'DOWNLOAD_NOT_PERMITTED', error: 'Download permission has not been granted by the patient.' }
  }
  return { allowed: true, status: 200 }
}

function getOptionalServerEmailConfig() {
  const frontendRoot = path.resolve(__dirname, '../..')
  const envLocalPath = path.join(frontendRoot, '.env.local')
  let resendApiKey = process.env.RESEND_API_KEY || ''
  let fromEmail = process.env.NOMINEE_FROM_EMAIL || process.env.RESEND_FROM_EMAIL || ''

  if ((!resendApiKey || !fromEmail) && fs.existsSync(envLocalPath)) {
    try {
      const content = fs.readFileSync(envLocalPath, 'utf-8')
      for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('#')) continue
        const eq = trimmed.indexOf('=')
        if (eq === -1) continue
        const k = trimmed.slice(0, eq).trim()
        const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '')
        if (k === 'RESEND_API_KEY' && !resendApiKey) resendApiKey = v
        if ((k === 'NOMINEE_FROM_EMAIL' || k === 'RESEND_FROM_EMAIL') && !fromEmail) fromEmail = v
      }
    } catch {
      // Ignore unreadable env file
    }
  }

  return {
    resendApiKey,
    fromEmail: fromEmail || 'Arogya Health Vault <onboarding@resend.dev>',
  }
}

async function dispatchInvitationEmail({ toEmail, nomineeName, patientName, inviteUrl, expiresAt }, fetcher = globalThis.fetch) {
  const { resendApiKey, fromEmail } = getOptionalServerEmailConfig()
  if (!resendApiKey) {
    return { emailSent: false, deliveryMode: 'link_fallback' }
  }

  const subject = `${patientName} invited you as a trusted Medical Reports Vault Nominee (Arogya)`
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #0d9488;">Arogya Medical Reports Vault — Nominee Invitation</h2>
      <p>Hello ${nomineeName},</p>
      <p><strong>${patientName}</strong> has nominated you (<strong>${toEmail}</strong>) to receive read-only access to medical reports they explicitly share with you.</p>
      <p style="margin: 24px 0;">
        <a href="${inviteUrl}" style="background: #0d9488; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: bold;">
          Review & Accept Invitation with Google
        </a>
      </p>
      <p style="font-size: 12px; color: #475569;">
        You must sign in using your own Google account (<strong>${toEmail}</strong>). This invitation expires on ${new Date(expiresAt).toLocaleString()}.
      </p>
    </div>
  `

  try {
    const res = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject,
        html,
      }),
    })
    if (!res.ok) {
      return { emailSent: false, deliveryMode: 'link_fallback', emailWarning: 'Configured email provider rejected delivery.' }
    }
    return { emailSent: true, deliveryMode: 'resend' }
  } catch {
    return { emailSent: false, deliveryMode: 'link_fallback' }
  }
}

async function supabaseUserRest(pathname, { method = 'GET', userToken, body, headers = {}, config, fetcher = resilientFetch }) {
  const { supabaseUrl, anonKey } = {
    ...getSupabasePublicConfig(),
    ...(config || {}),
  }

  const res = await fetcher(`${supabaseUrl}${pathname}`, {
    method,
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${userToken}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })

  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  return { ok: res.ok, status: res.status, data }
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(payload))
}

async function authenticateCaller(req, res, options = {}) {
  const token = extractBearerToken(req)
  const verification = await verifySupabaseAccessToken(token, options)
  if (!verification.authenticated) {
    sendJson(res, verification.status || 401, {
      success: false,
      errorType: verification.errorType || 'UNAUTHORIZED',
      error: verification.error,
    })
    return null
  }
  return { user: verification.user, token }
}

export async function handleNomineeSendInvite(req, res, rawBody, options = {}) {
  const auth = await authenticateCaller(req, res, options)
  if (!auth) return

  let body
  try {
    body = JSON.parse(rawBody.toString('utf-8'))
  } catch {
    return sendJson(res, 400, { success: false, errorType: 'INVALID_JSON', error: 'Invalid JSON request body.' })
  }

  const nomineeName = String(body?.nomineeName || '').trim()
  const nomineeEmail = normalizeEmail(body?.nomineeEmail)
  const resendInvitationId = body?.resendInvitationId || null
  const patientEmail = normalizeEmail(auth.user.email)
  const patientName =
    auth.user.user_metadata?.full_name ||
    auth.user.user_metadata?.name ||
    (patientEmail ? patientEmail.split('@')[0] : 'Arogya Patient')

  if (!resendInvitationId && !nomineeName) {
    return sendJson(res, 400, { success: false, errorType: 'INVALID_INPUT', error: 'Nominee full name is required.' })
  }
  if (!resendInvitationId && !isValidEmailAddress(nomineeEmail)) {
    return sendJson(res, 400, { success: false, errorType: 'INVALID_EMAIL', error: 'Please provide a valid nominee Gmail address.' })
  }
  if (!resendInvitationId && nomineeEmail === patientEmail) {
    return sendJson(res, 400, { success: false, errorType: 'SELF_INVITE_FORBIDDEN', error: 'You cannot add your own email address as a nominee.' })
  }

  const origin = String(body?.origin || 'http://localhost:5173').replace(/\/+$/, '')
  const safeOrigin = /^https?:\/\//i.test(origin) ? origin : 'http://localhost:5173'
  const { rawToken, tokenHash } = generateInvitationTokenPair()
  const expiresAt = new Date(Date.now() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString()

  let savedInvitation = null
  let auditAction = 'invite_created'

  if (resendInvitationId) {
    const existingRes = await supabaseUserRest(
      `/rest/v1/nominee_invitations?id=eq.${encodeURIComponent(resendInvitationId)}&patient_user_id=eq.${encodeURIComponent(auth.user.id)}&select=*`,
      { method: 'GET', userToken: auth.token, ...options }
    )
    const existing = Array.isArray(existingRes.data) ? existingRes.data[0] : null
    if (!existing) {
      return sendJson(res, 404, { success: false, errorType: 'NOT_FOUND', error: 'Pending invitation not found.' })
    }
    if (existing.status !== 'pending') {
      return sendJson(res, 409, { success: false, errorType: 'INVALID_STATUS', error: `Only pending invitations can be resent (current status: ${existing.status}).` })
    }

    const patchRes = await supabaseUserRest(
      `/rest/v1/nominee_invitations?id=eq.${encodeURIComponent(existing.id)}&patient_user_id=eq.${encodeURIComponent(auth.user.id)}`,
      {
        method: 'PATCH',
        userToken: auth.token,
        headers: { Prefer: 'return=representation' },
        body: {
          invitation_token_hash: tokenHash,
          expires_at: expiresAt,
        },
        ...options,
      }
    )
    if (!patchRes.ok) {
      return sendJson(res, patchRes.status || 500, {
        success: false,
        error: patchRes.data?.message || 'Failed to resend nominee invitation.',
      })
    }
    savedInvitation = Array.isArray(patchRes.data) ? patchRes.data[0] : patchRes.data
    auditAction = 'invite_resent'
  } else {
    // Check for duplicate active (pending or accepted) invitations for the same email
    const dupRes = await supabaseUserRest(
      `/rest/v1/nominee_invitations?patient_user_id=eq.${encodeURIComponent(auth.user.id)}&nominee_email=eq.${encodeURIComponent(nomineeEmail)}&status=in.(pending,accepted)&select=id,status`,
      { method: 'GET', userToken: auth.token, ...options }
    )
    if (Array.isArray(dupRes.data) && dupRes.data.length > 0) {
      return sendJson(res, 409, {
        success: false,
        errorType: 'DUPLICATE_INVITE',
        error: `An active (${dupRes.data[0].status}) invitation already exists for ${nomineeEmail}.`,
      })
    }

    const insertRes = await supabaseUserRest(
      '/rest/v1/nominee_invitations',
      {
        method: 'POST',
        userToken: auth.token,
        headers: { Prefer: 'return=representation' },
        body: {
          patient_user_id: auth.user.id,
          patient_name: patientName,
          patient_email: patientEmail,
          nominee_name: nomineeName,
          nominee_email: nomineeEmail,
          invitation_token_hash: tokenHash,
          status: 'pending',
          expires_at: expiresAt,
        },
        ...options,
      }
    )

    if (!insertRes.ok) {
      const msg = insertRes.data?.message || 'Could not create nominee invitation.'
      const isDuplicate = insertRes.status === 409 || msg.toLowerCase().includes('unique') || msg.toLowerCase().includes('duplicate')
      return sendJson(res, isDuplicate ? 409 : (insertRes.status || 500), {
        success: false,
        errorType: isDuplicate ? 'DUPLICATE_INVITE' : 'DB_ERROR',
        error: isDuplicate ? `An active invitation already exists for ${nomineeEmail}.` : msg,
      })
    }
    savedInvitation = Array.isArray(insertRes.data) ? insertRes.data[0] : insertRes.data
  }

  // Record audit log cleanly
  await supabaseUserRest('/rest/v1/nominee_audit_logs', {
    method: 'POST',
    userToken: auth.token,
    body: {
      patient_user_id: auth.user.id,
      invitation_id: savedInvitation?.id,
      actor_user_id: auth.user.id,
      action: auditAction,
      details: {
        nominee_email: savedInvitation?.nominee_email || nomineeEmail,
        expires_at: expiresAt,
      },
    },
    ...options,
  }).catch(() => {})

  const inviteUrl = `${safeOrigin}/nominee-invite?token=${encodeURIComponent(rawToken)}`
  const targetEmail = savedInvitation?.nominee_email || nomineeEmail
  const targetName = savedInvitation?.nominee_name || nomineeName

  const emailDispatch = await dispatchInvitationEmail(
    {
      toEmail: targetEmail,
      nomineeName: targetName,
      patientName,
      inviteUrl,
      expiresAt,
    },
    options.fetcher || resilientFetch
  )

  return sendJson(res, 200, {
    success: true,
    invitation: savedInvitation,
    inviteUrl,
    ...emailDispatch,
  })
}

export async function handleNomineeInvitationPreview(req, res, rawBody, options = {}) {
  const auth = await authenticateCaller(req, res, options)
  if (!auth) return

  let body
  try {
    body = JSON.parse(rawBody.toString('utf-8'))
  } catch {
    return sendJson(res, 400, { success: false, errorType: 'INVALID_JSON', error: 'Invalid JSON request body.' })
  }

  const rawToken = String(body?.token || '').trim()
  if (!rawToken) {
    return sendJson(res, 400, { success: false, errorType: 'MISSING_TOKEN', error: 'Invitation token is required.' })
  }

  const tokenHash = hashInvitationToken(rawToken)
  const rpcRes = await supabaseUserRest('/rest/v1/rpc/preview_nominee_invitation', {
    method: 'POST',
    userToken: auth.token,
    body: { p_token_hash: tokenHash },
    ...options,
  })

  if (!rpcRes.ok) {
    return sendJson(res, rpcRes.status || 500, {
      success: false,
      error: rpcRes.data?.message || 'Unable to verify invitation token.',
    })
  }

  const payload = rpcRes.data || {}
  if (!payload.ok) {
    const codeMap = {
      UNAUTHORIZED: 401,
      NOT_FOUND: 404,
      SELF_INVITE: 403,
      EMAIL_MISMATCH: 403,
      REVOKED: 403,
      REJECTED: 409,
      EXPIRED: 410,
    }
    return sendJson(res, codeMap[payload.code] || 400, {
      success: false,
      errorType: payload.code || 'INVITATION_INVALID',
      error: payload.error || 'Invitation cannot be accessed.',
      invitedEmail: payload.invited_email || null,
      signedInEmail: payload.signed_in_email || auth.user.email,
    })
  }

  return sendJson(res, 200, {
    success: true,
    invitation: payload.invitation,
  })
}

export async function handleNomineeInvitationRespond(req, res, rawBody, options = {}) {
  const auth = await authenticateCaller(req, res, options)
  if (!auth) return

  let body
  try {
    body = JSON.parse(rawBody.toString('utf-8'))
  } catch {
    return sendJson(res, 400, { success: false, errorType: 'INVALID_JSON', error: 'Invalid JSON request body.' })
  }

  const rawToken = String(body?.token || '').trim()
  const decision = String(body?.decision || '').trim().toLowerCase()
  if (!rawToken || !['accept', 'reject'].includes(decision)) {
    return sendJson(res, 400, { success: false, errorType: 'INVALID_INPUT', error: 'Valid token and decision (accept or reject) are required.' })
  }

  const tokenHash = hashInvitationToken(rawToken)
  const rpcRes = await supabaseUserRest('/rest/v1/rpc/respond_to_nominee_invitation', {
    method: 'POST',
    userToken: auth.token,
    body: { p_token_hash: tokenHash, p_decision: decision },
    ...options,
  })

  if (!rpcRes.ok) {
    return sendJson(res, rpcRes.status || 500, {
      success: false,
      error: rpcRes.data?.message || 'Unable to process invitation response.',
    })
  }

  const payload = rpcRes.data || {}
  if (!payload.ok) {
    const codeMap = {
      UNAUTHORIZED: 401,
      NOT_FOUND: 404,
      SELF_INVITE: 403,
      EMAIL_MISMATCH: 403,
      REVOKED: 403,
      ALREADY_PROCESSED: 409,
      EXPIRED: 410,
    }
    return sendJson(res, codeMap[payload.code] || 400, {
      success: false,
      errorType: payload.code || 'INVITATION_INVALID',
      error: payload.error || 'Cannot respond to this invitation.',
      invitedEmail: payload.invited_email || null,
      signedInEmail: payload.signed_in_email || auth.user.email,
    })
  }

  return sendJson(res, 200, {
    success: true,
    status: payload.status,
    invitationId: payload.invitation_id,
    patientName: payload.patient_name,
  })
}

/**
 * Re-validates permissions on EVERY view or download request and streams the PDF directly
 * with `Cache-Control: no-store` so revoked shares/invitations are blocked immediately.
 */
export async function handleNomineeReportAccess(req, res, rawBody, options = {}) {
  const auth = await authenticateCaller(req, res, options)
  if (!auth) return

  let body
  try {
    body = JSON.parse(rawBody.toString('utf-8'))
  } catch {
    return sendJson(res, 400, { success: false, errorType: 'INVALID_JSON', error: 'Invalid JSON request body.' })
  }

  const shareId = String(body?.shareId || '').trim()
  const action = String(body?.action || 'view').trim().toLowerCase()
  if (!shareId || !['view', 'download'].includes(action)) {
    return sendJson(res, 400, { success: false, errorType: 'INVALID_INPUT', error: 'shareId and valid action (view or download) are required.' })
  }

  const shareRes = await supabaseUserRest(
    `/rest/v1/report_shares?id=eq.${encodeURIComponent(shareId)}&select=*,nominee_invitations(*),medical_reports(*)`,
    { method: 'GET', userToken: auth.token, ...options }
  )

  const shareRow = Array.isArray(shareRes.data) ? shareRes.data[0] : null
  const invitation = shareRow?.nominee_invitations || null
  const report = shareRow?.medical_reports || null

  const decision = evaluateReportShareAccess({
    share: shareRow,
    invitation,
    authenticatedUser: auth.user,
    action,
  })

  if (!decision.allowed) {
    return sendJson(res, decision.status, {
      success: false,
      errorType: decision.code,
      error: decision.error,
    })
  }

  if (!report?.storage_path) {
    return sendJson(res, 404, { success: false, errorType: 'REPORT_NOT_FOUND', error: 'Shared report file not found.' })
  }

  const { supabaseUrl, anonKey } = {
    ...getSupabasePublicConfig(),
    ...(options.config || {}),
  }
  const fetcher = options.fetcher || resilientFetch
  const encodedPath = report.storage_path.split('/').map(encodeURIComponent).join('/')

  // Fetch file bytes directly as authenticated nominee so Storage RLS enforces ownership/share again
  const fileRes = await fetcher(`${supabaseUrl}/storage/v1/object/authenticated/medical-reports/${encodedPath}`, {
    method: 'GET',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${auth.token}`,
    },
  })

  if (!fileRes.ok) {
    return sendJson(res, fileRes.status === 404 ? 404 : 403, {
      success: false,
      errorType: 'STORAGE_ACCESS_DENIED',
      error: 'Unable to retrieve shared PDF file. Permission may have been revoked.',
    })
  }

  // Write audit log entry for view/download
  await supabaseUserRest('/rest/v1/nominee_audit_logs', {
    method: 'POST',
    userToken: auth.token,
    body: {
      patient_user_id: shareRow.patient_user_id,
      nominee_user_id: auth.user.id,
      invitation_id: invitation.id,
      report_share_id: shareRow.id,
      medical_report_id: report.id,
      actor_user_id: auth.user.id,
      action: action === 'download' ? 'report_downloaded' : 'report_viewed',
      details: { report_name: report.report_name },
    },
    ...options,
  }).catch(() => {})

  const pdfBuffer = Buffer.from(await fileRes.arrayBuffer())
  const safeFileName = (report.report_name || 'medical-report.pdf').replace(/["\r\n]/g, '_')

  res.statusCode = 200
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader(
    'Content-Disposition',
    `${action === 'download' ? 'attachment' : 'inline'}; filename="${safeFileName}"`
  )
  res.end(pdfBuffer)
}
