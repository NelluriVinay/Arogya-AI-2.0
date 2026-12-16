/**
 * useNomineeVault.js
 * Manages Patient Nominee Invitations, Explicit Report Sharing & Permissions,
 * Nominee Shared Report Access, and Audit Trail backed by Supabase RLS + backend JWT verification.
 */

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../services/supabaseClient'
import { useAuth } from './useAuth'
import { isValidSupabaseUuid } from './useChatStore'

function isMissingNomineeSchemaError(err) {
  const code = err?.code || ''
  const msg = (err?.message || '').toLowerCase()
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    (msg.includes('nominee_invitations') && msg.includes('does not exist'))
  )
}

export function buildMailtoInviteLink({ nomineeEmail, nomineeName, patientName, inviteUrl }) {
  const subject = encodeURIComponent(`${patientName} invited you as an Arogya Medical Vault Nominee`)
  const body = encodeURIComponent(
    `Hello ${nomineeName},\n\n` +
      `${patientName} has invited you (${nomineeEmail}) to view medical reports they explicitly share with you in Arogya Health Vault.\n\n` +
      `Open this link and sign in with your own Google account (${nomineeEmail}) to review and accept:\n` +
      `${inviteUrl}\n\n` +
      `For security, only the invited Gmail account can accept this invitation.`
  )
  return `mailto:${encodeURIComponent(nomineeEmail)}?subject=${subject}&body=${body}`
}

export function useNomineeVault() {
  const { user, userProfile, isDemoSession, getAccessToken } = useAuth()
  const [invitations, setInvitations] = useState([])
  const [sentShares, setSentShares] = useState([])
  const [sharedWithMe, setSharedWithMe] = useState([])
  const [nomineeMemberships, setNomineeMemberships] = useState([])
  const [auditLogs, setAuditLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [schemaMissing, setSchemaMissing] = useState(false)

  const canUse = Boolean(user?.id && !isDemoSession && isValidSupabaseUuid(user.id))

  const fetchNomineeData = useCallback(async () => {
    if (!canUse) {
      setInvitations([])
      setSentShares([])
      setSharedWithMe([])
      setNomineeMemberships([])
      setAuditLogs([])
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    try {
      const [invRes, sentSharesRes, incomingSharesRes, membershipsRes, auditRes] = await Promise.all([
        supabase
          .from('nominee_invitations')
          .select('*')
          .eq('patient_user_id', user.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('report_shares')
          .select('*, medical_reports(*)')
          .eq('patient_user_id', user.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('report_shares')
          .select('*, medical_reports(*), nominee_invitations(*)')
          .eq('nominee_user_id', user.id)
          .is('revoked_at', null)
          .eq('can_view', true)
          .order('created_at', { ascending: false }),
        supabase
          .from('nominee_invitations')
          .select('*')
          .neq('patient_user_id', user.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('nominee_audit_logs')
          .select('*')
          .eq('patient_user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(30),
      ])

      if (invRes.error) throw invRes.error
      setSchemaMissing(false)
      setInvitations(invRes.data || [])
      setSentShares(sentSharesRes.data || [])

      const activeIncoming = (incomingSharesRes.data || []).filter(
        (s) =>
          !s.revoked_at &&
          s.can_view &&
          s.nominee_invitations?.status === 'accepted' &&
          !s.nominee_invitations?.revoked_at &&
          s.medical_reports
      )
      setSharedWithMe(activeIncoming)
      setNomineeMemberships(membershipsRes.data || [])
      setAuditLogs(auditRes.data || [])
    } catch (err) {
      if (isMissingNomineeSchemaError(err)) {
        setSchemaMissing(true)
      } else {
        setError(err.message || 'Failed to load nominee data.')
      }
    } finally {
      setLoading(false)
    }
  }, [canUse, user?.id])

  useEffect(() => {
    fetchNomineeData()
  }, [fetchNomineeData])

  const sendInvitation = useCallback(
    async ({ nomineeName, nomineeEmail }) => {
      if (!canUse) throw new Error('Please sign in with Google to invite a nominee.')
      const token = await getAccessToken()
      if (!token) throw new Error('Session expired. Please sign in with Google again.')

      const res = await fetch('/api/nominee/send-invite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          nomineeName,
          nomineeEmail,
          origin: typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173',
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not send nominee invitation.')
      }
      await fetchNomineeData()
      return data
    },
    [canUse, fetchNomineeData, getAccessToken]
  )

  const resendInvitation = useCallback(
    async (invitationId) => {
      if (!canUse) throw new Error('Authentication required.')
      const token = await getAccessToken()
      if (!token) throw new Error('Session expired. Please sign in with Google again.')

      const res = await fetch('/api/nominee/send-invite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          resendInvitationId: invitationId,
          origin: typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173',
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not resend invitation.')
      }
      await fetchNomineeData()
      return data
    },
    [canUse, fetchNomineeData, getAccessToken]
  )

  const revokeNomineeAccess = useCallback(
    async (invitation) => {
      if (!canUse || !invitation?.id) throw new Error('Invalid invitation.')
      const nowIso = new Date().toISOString()

      const { error: invErr } = await supabase
        .from('nominee_invitations')
        .update({
          status: 'revoked',
          revoked_at: nowIso,
        })
        .eq('id', invitation.id)
        .eq('patient_user_id', user.id)

      if (invErr) throw invErr

      // Immediately revoke every report share tied to this invitation
      await supabase
        .from('report_shares')
        .update({
          revoked_at: nowIso,
          can_view: false,
          can_download: false,
        })
        .eq('invitation_id', invitation.id)
        .eq('patient_user_id', user.id)
        .is('revoked_at', null)

      await supabase.from('nominee_audit_logs').insert({
        patient_user_id: user.id,
        nominee_user_id: invitation.nominee_user_id || null,
        invitation_id: invitation.id,
        actor_user_id: user.id,
        action: 'invite_revoked',
        details: { nominee_email: invitation.nominee_email },
      })

      await fetchNomineeData()
      return true
    },
    [canUse, fetchNomineeData, user?.id]
  )

  const shareReportWithNominee = useCallback(
    async ({ invitation, report, canView = true, canDownload = false }) => {
      if (!canUse) throw new Error('Authentication required.')
      if (!invitation || invitation.status !== 'accepted' || !invitation.nominee_user_id) {
        throw new Error('The nominee must accept the invitation with their Google account before reports can be shared.')
      }
      if (!report?.id || report.user_id !== user.id) {
        throw new Error('You can only share medical reports that you own.')
      }

      const { data: shareRow, error: shareErr } = await supabase
        .from('report_shares')
        .upsert(
          {
            patient_user_id: user.id,
            nominee_user_id: invitation.nominee_user_id,
            invitation_id: invitation.id,
            medical_report_id: report.id,
            can_view: Boolean(canView),
            can_download: Boolean(canDownload),
            revoked_at: null,
          },
          { onConflict: 'medical_report_id,nominee_user_id' }
        )
        .select('*, medical_reports(*)')
        .single()

      if (shareErr) throw shareErr

      await supabase.from('nominee_audit_logs').insert({
        patient_user_id: user.id,
        nominee_user_id: invitation.nominee_user_id,
        invitation_id: invitation.id,
        report_share_id: shareRow.id,
        medical_report_id: report.id,
        actor_user_id: user.id,
        action: 'share_granted',
        details: {
          report_name: report.report_name,
          can_view: Boolean(canView),
          can_download: Boolean(canDownload),
        },
      })

      await fetchNomineeData()
      return shareRow
    },
    [canUse, fetchNomineeData, user?.id]
  )

  const updateSharePermissions = useCallback(
    async (share, { canView, canDownload }) => {
      if (!canUse || !share?.id) throw new Error('Invalid share record.')

      const { data, error: upErr } = await supabase
        .from('report_shares')
        .update({
          can_view: canView !== undefined ? Boolean(canView) : share.can_view,
          can_download: canDownload !== undefined ? Boolean(canDownload) : share.can_download,
        })
        .eq('id', share.id)
        .eq('patient_user_id', user.id)
        .select('*')
        .single()

      if (upErr) throw upErr

      await supabase.from('nominee_audit_logs').insert({
        patient_user_id: user.id,
        nominee_user_id: share.nominee_user_id,
        invitation_id: share.invitation_id,
        report_share_id: share.id,
        medical_report_id: share.medical_report_id,
        actor_user_id: user.id,
        action: 'share_updated',
        details: { can_view: data.can_view, can_download: data.can_download },
      })

      await fetchNomineeData()
      return data
    },
    [canUse, fetchNomineeData, user?.id]
  )

  const revokeReportShare = useCallback(
    async (share) => {
      if (!canUse || !share?.id) throw new Error('Invalid share record.')

      const { error: revErr } = await supabase
        .from('report_shares')
        .update({
          revoked_at: new Date().toISOString(),
          can_view: false,
          can_download: false,
        })
        .eq('id', share.id)
        .eq('patient_user_id', user.id)

      if (revErr) throw revErr

      await supabase.from('nominee_audit_logs').insert({
        patient_user_id: user.id,
        nominee_user_id: share.nominee_user_id,
        invitation_id: share.invitation_id,
        report_share_id: share.id,
        medical_report_id: share.medical_report_id,
        actor_user_id: user.id,
        action: 'share_revoked',
        details: { report_name: share.medical_reports?.report_name || null },
      })

      await fetchNomineeData()
      return true
    },
    [canUse, fetchNomineeData, user?.id]
  )

  /**
   * Requests a freshly-verified PDF stream from the backend (`POST /api/nominee/report-access`).
   * Rejects immediately if access or download permission has been revoked.
   */
  const fetchSharedReportBlobUrl = useCallback(
    async ({ share, action = 'view' }) => {
      if (!canUse) throw new Error('Please sign in with Google to access shared reports.')
      const token = await getAccessToken()
      if (!token) throw new Error('Session expired. Please sign in with Google again.')

      const res = await fetch('/api/nominee/report-access', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          shareId: share.id,
          action,
        }),
      })

      if (!res.ok) {
        const errPayload = await res.json().catch(() => ({}))
        throw new Error(errPayload.error || 'Access denied or permission revoked.')
      }

      const blob = await res.blob()
      return URL.createObjectURL(blob)
    },
    [canUse, getAccessToken]
  )

  const patientDisplayName =
    userProfile?.full_name || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Patient'

  return {
    canUse,
    patientDisplayName,
    invitations,
    sentShares,
    sharedWithMe,
    nomineeMemberships,
    auditLogs,
    loading,
    error,
    schemaMissing,
    fetchNomineeData,
    sendInvitation,
    resendInvitation,
    revokeNomineeAccess,
    shareReportWithNominee,
    updateSharePermissions,
    revokeReportShare,
    fetchSharedReportBlobUrl,
  }
}
