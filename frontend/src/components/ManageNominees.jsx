/**
 * ManageNominees.jsx
 * Patient-side Nominee Management & Per-Report Permission Controls inside Medical Reports Vault.
 */

import { useState } from 'react'
import {
  UserPlus, Mail, ShieldCheck, RefreshCw, Ban, CheckCircle2,
  Clock, XCircle, Share2, Eye, Download, Copy, ExternalLink,
  AlertTriangle, Loader2, History, FileText, Trash2
} from 'lucide-react'
import { getReportTypeLabel } from '../hooks/useMedicalVault'
import { buildMailtoInviteLink } from '../hooks/useNomineeVault'

const STATUS_STYLES = {
  pending: { label: 'Pending', badge: 'bg-amber-100 text-amber-800 border-amber-200', icon: Clock },
  accepted: { label: 'Accepted', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200', icon: CheckCircle2 },
  rejected: { label: 'Rejected', badge: 'bg-rose-100 text-rose-800 border-rose-200', icon: XCircle },
  revoked: { label: 'Revoked', badge: 'bg-slate-200 text-slate-700 border-slate-300', icon: Ban },
}

export default function ManageNominees({
  reports = [],
  userEmail = '',
  patientDisplayName = 'Patient',
  invitations = [],
  sentShares = [],
  auditLogs = [],
  loading = false,
  schemaMissing = false,
  sendInvitation,
  resendInvitation,
  revokeNomineeAccess,
  shareReportWithNominee,
  updateSharePermissions,
  revokeReportShare,
}) {
  const [nomineeName, setNomineeName] = useState('')
  const [nomineeEmail, setNomineeEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [inviteNotice, setInviteNotice] = useState(null)
  const [copiedUrl, setCopiedUrl] = useState(false)

  // Explicit individual report sharing form
  const [selectedNomineeInvId, setSelectedNomineeInvId] = useState('')
  const [selectedReportId, setSelectedReportId] = useState('')
  const [approveView, setApproveView] = useState(true)
  const [approveDownload, setApproveDownload] = useState(false) // Download disabled by default
  const [sharing, setSharing] = useState(false)

  const acceptedInvitations = invitations.filter((inv) => inv.status === 'accepted' && !inv.revoked_at)

  const handleAddNominee = async (e) => {
    e.preventDefault()
    setError('')
    setInviteNotice(null)

    const trimmedName = nomineeName.trim()
    const normalizedEmail = nomineeEmail.trim().toLowerCase()

    if (!trimmedName) {
      setError('Please enter the nominee full name.')
      return
    }
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizedEmail)) {
      setError('Please enter a valid nominee Gmail address.')
      return
    }
    if (userEmail && normalizedEmail === userEmail.trim().toLowerCase()) {
      setError('You cannot add your own email address as a nominee.')
      return
    }

    setSubmitting(true)
    try {
      const res = await sendInvitation({
        nomineeName: trimmedName,
        nomineeEmail: normalizedEmail,
      })
      setNomineeName('')
      setNomineeEmail('')
      setInviteNotice({
        nomineeName: trimmedName,
        nomineeEmail: normalizedEmail,
        inviteUrl: res.inviteUrl,
        emailSent: Boolean(res.emailSent),
      })
    } catch (err) {
      setError(err.message || 'Could not send invitation.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleResend = async (inv) => {
    setError('')
    setInviteNotice(null)
    setBusyId(inv.id)
    try {
      const res = await resendInvitation(inv.id)
      setInviteNotice({
        nomineeName: inv.nominee_name,
        nomineeEmail: inv.nominee_email,
        inviteUrl: res.inviteUrl,
        emailSent: Boolean(res.emailSent),
        resent: true,
      })
    } catch (err) {
      setError(err.message || 'Failed to resend pending invitation.')
    } finally {
      setBusyId(null)
    }
  }

  const handleRevokeNominee = async (inv) => {
    if (!window.confirm(`Revoke nominee access for ${inv.nominee_name} (${inv.nominee_email})?\n\nThey will immediately lose access to all shared medical reports.`)) {
      return
    }
    setError('')
    setBusyId(inv.id)
    try {
      await revokeNomineeAccess(inv)
    } catch (err) {
      setError(err.message || 'Failed to revoke nominee access.')
    } finally {
      setBusyId(null)
    }
  }

  const handleShareReport = async (e) => {
    e.preventDefault()
    setError('')
    const invitation = acceptedInvitations.find((inv) => inv.id === selectedNomineeInvId) || acceptedInvitations[0]
    const report = reports.find((r) => r.id === selectedReportId)

    if (!invitation) {
      setError('Select an accepted nominee first.')
      return
    }
    if (!report) {
      setError('Select one medical report to share.')
      return
    }

    setSharing(true)
    try {
      await shareReportWithNominee({
        invitation,
        report,
        canView: approveView,
        canDownload: approveDownload,
      })
      setSelectedReportId('')
      setApproveView(true)
      setApproveDownload(false)
    } catch (err) {
      setError(err.message || 'Failed to share report.')
    } finally {
      setSharing(false)
    }
  }

  const copyLink = async (url) => {
    try {
      await navigator.clipboard.writeText(url)
      setCopiedUrl(true)
      setTimeout(() => setCopiedUrl(false), 2000)
    } catch {}
  }

  const activeShares = sentShares.filter((s) => !s.revoked_at)

  return (
    <div className="space-y-6 animate-fade-in">
      {schemaMissing && (
        <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <span>
            Nominee database setup pending: execute <code className="font-mono font-semibold">supabase/migrations/006_nominee_access.sql</code> in Supabase SQL Editor.
          </span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-3 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
          <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
          <span className="flex-1">{error}</span>
        </div>
      )}

      {inviteNotice && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-2.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>
              {inviteNotice.resent ? 'Invitation Refreshed' : 'Invitation Created'} for {inviteNotice.nomineeName} ({inviteNotice.nomineeEmail})
            </span>
          </div>
          <p className="text-emerald-800">
            {inviteNotice.emailSent
              ? 'An invitation email was dispatched. You can also copy the secure token link below.'
              : 'No automated email server is configured locally; share the secure invitation link below directly or click "Open Email Draft".'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-white border border-emerald-200 text-[11px] text-slate-700 truncate">
              {inviteNotice.inviteUrl}
            </code>
            <button
              type="button"
              onClick={() => copyLink(inviteNotice.inviteUrl)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold transition"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedUrl ? 'Copied!' : 'Copy Link'}</span>
            </button>
            <a
              href={buildMailtoInviteLink({
                nomineeEmail: inviteNotice.nomineeEmail,
                nomineeName: inviteNotice.nomineeName,
                patientName: patientDisplayName,
                inviteUrl: inviteNotice.inviteUrl,
              })}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold transition"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Open Email Draft</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      )}

      {/* 1. Add Nominee Card */}
      <div className="bg-slate-50/80 border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center">
            <UserPlus className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Add Trusted Nominee (Gmail Authentication)</h3>
            <p className="text-xs text-slate-500">
              Your nominee signs in using their own Google account. Never share your password; future reports are not shared automatically.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddNominee} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nominee Full Name</label>
            <input
              id="nominee-name-input"
              type="text"
              placeholder="e.g. Priya Sharma"
              value={nomineeName}
              onChange={(e) => setNomineeName(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nominee Gmail Address</label>
            <input
              id="nominee-email-input"
              type="email"
              placeholder="nominee@gmail.com"
              value={nomineeEmail}
              onChange={(e) => setNomineeEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
              required
            />
          </div>
          <button
            id="send-nominee-invite-btn"
            type="submit"
            disabled={submitting || schemaMissing}
            className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition shadow-sm"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
            <span>{submitting ? 'Sending...' : 'Send Invitation'}</span>
          </button>
        </form>
      </div>

      {/* 2. Invitations & Status List */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-600" />
            Nominee Invitations & Access Status ({invitations.length})
          </h3>
        </div>

        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
            <span>Loading nominee records...</span>
          </div>
        ) : invitations.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No nominee invitations sent yet. Add a trusted family member or caregiver above.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {invitations.map((inv) => {
              const st = STATUS_STYLES[inv.status] || STATUS_STYLES.pending
              const StatusIcon = st.icon
              const isExpired = inv.status === 'pending' && new Date(inv.expires_at).getTime() <= Date.now()
              return (
                <div key={inv.id} className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900">{inv.nominee_name}</span>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${st.badge}`}>
                        <StatusIcon className="w-3 h-3" />
                        {isExpired ? 'Expired (Pending)' : st.label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                      <span>{inv.nominee_email}</span>
                      <span>• Sent {new Date(inv.created_at).toLocaleDateString()}</span>
                      {inv.accepted_at && <span>• Accepted {new Date(inv.accepted_at).toLocaleDateString()}</span>}
                      {inv.status === 'pending' && <span>• Expires {new Date(inv.expires_at).toLocaleDateString()}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    {inv.status === 'pending' && (
                      <button
                        type="button"
                        disabled={busyId === inv.id}
                        onClick={() => handleResend(inv)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold transition"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${busyId === inv.id ? 'animate-spin' : ''}`} />
                        <span>Resend</span>
                      </button>
                    )}
                    {(inv.status === 'pending' || inv.status === 'accepted') && (
                      <button
                        type="button"
                        disabled={busyId === inv.id}
                        onClick={() => handleRevokeNominee(inv)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-semibold transition"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Revoke Access</span>
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 3. Share Individual Reports & Patient-Approved Permissions */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <Share2 className="w-4 h-4 text-teal-600" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">Share Reports & Approve Permissions</h3>
            <p className="text-xs text-slate-500">
              Only accepted nominees can receive reports. Viewing requires your approval; Download stays disabled unless you enable it.
            </p>
          </div>
        </div>

        {acceptedInvitations.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
            Waiting for a nominee to accept their invitation using Google Sign-In before individual reports can be shared.
          </div>
        ) : reports.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
            Upload a PDF report in the <strong>My PDF Reports</strong> tab first to share it with your accepted nominee.
          </div>
        ) : (
          <form onSubmit={handleShareReport} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Accepted Nominee</label>
              <select
                value={selectedNomineeInvId || acceptedInvitations[0]?.id || ''}
                onChange={(e) => setSelectedNomineeInvId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                {acceptedInvitations.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.nominee_name} ({inv.nominee_email})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Select Single Report</label>
              <select
                value={selectedReportId}
                onChange={(e) => setSelectedReportId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
                required
              >
                <option value="">-- Choose a PDF report --</option>
                {reports.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.report_name} ({getReportTypeLabel(r.report_type)})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={approveView}
                  onChange={(e) => setApproveView(e.target.checked)}
                  className="rounded text-teal-600 focus:ring-teal-500"
                />
                <span>Approve View</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={approveDownload}
                  onChange={(e) => setApproveDownload(e.target.checked)}
                  className="rounded text-teal-600 focus:ring-teal-500"
                />
                <span>Approve Download</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={sharing || !selectedReportId}
              className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
            >
              {sharing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>Share Report</span>
            </button>
          </form>
        )}

        {/* Active Shared Reports Table */}
        {activeShares.length > 0 && (
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
            {activeShares.map((share) => {
              const nomineeInv = invitations.find((i) => i.id === share.invitation_id)
              return (
                <div key={share.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <FileText className="w-4 h-4 text-teal-600 flex-shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-800 truncate">
                        {share.medical_reports?.report_name || 'Shared PDF Report'}
                      </p>
                      <p className="text-slate-500">
                        Shared with <strong>{nomineeInv?.nominee_name || 'Nominee'}</strong> ({nomineeInv?.nominee_email})
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => updateSharePermissions(share, { canView: !share.can_view, canDownload: share.can_download })}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold transition ${
                        share.can_view
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View: {share.can_view ? 'On' : 'Off'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => updateSharePermissions(share, { canView: share.can_view, canDownload: !share.can_download })}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold transition ${
                        share.can_download
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download: {share.can_download ? 'Allowed' : 'Disabled'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => revokeReportShare(share)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-semibold transition"
                      title="Revoke report share immediately"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Revoke</span>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 4. Audit Trail */}
      {auditLogs.length > 0 && (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <History className="w-4 h-4 text-teal-600" />
            <span>Recent Nominee Access & Permission Audit Log</span>
          </div>
          <div className="max-h-44 overflow-y-auto space-y-1.5 text-[11px] text-slate-600">
            {auditLogs.slice(0, 12).map((log) => (
              <div key={log.id} className="flex items-center justify-between gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200">
                <span className="font-mono font-semibold text-teal-800">{log.action}</span>
                <span className="truncate flex-1 text-slate-500">
                  {log.details?.report_name || log.details?.nominee_email || ''}
                </span>
                <span className="text-slate-400 flex-shrink-0">{new Date(log.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
