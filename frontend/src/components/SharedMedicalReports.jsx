/**
 * SharedMedicalReports.jsx
 * Read-only Nominee View inside Medical Reports Vault.
 * Displays patient information, access status, explicitly shared reports,
 * permission-enforced PDF preview modal, and download (only if approved).
 */

import { useState, useEffect } from 'react'
import {
  FileText, Eye, Download, ShieldCheck, UserCheck,
  AlertTriangle, Loader2, X, Lock, RefreshCw, Ban
} from 'lucide-react'
import { getReportTypeLabel, formatBytes } from '../hooks/useMedicalVault'

export default function SharedMedicalReports({
  userEmail = '',
  sharedWithMe = [],
  nomineeMemberships = [],
  loading = false,
  schemaMissing = false,
  fetchNomineeData,
  fetchSharedReportBlobUrl,
}) {
  const [busyId, setBusyId] = useState(null)
  const [actionError, setActionError] = useState('')
  const [previewModal, setPreviewModal] = useState(null) // { report, share, blobUrl }

  useEffect(() => {
    return () => {
      if (previewModal?.blobUrl) {
        URL.revokeObjectURL(previewModal.blobUrl)
      }
    }
  }, [previewModal])

  const closePreview = () => {
    if (previewModal?.blobUrl) {
      URL.revokeObjectURL(previewModal.blobUrl)
    }
    setPreviewModal(null)
  }

  const handleViewReport = async (share) => {
    setActionError('')
    setBusyId(share.id)
    try {
      const blobUrl = await fetchSharedReportBlobUrl({ share, action: 'view' })
      setPreviewModal({
        share,
        report: share.medical_reports,
        blobUrl,
      })
    } catch (err) {
      setActionError(err.message || 'Unable to view shared report.')
      fetchNomineeData?.()
    } finally {
      setBusyId(null)
    }
  }

  const handleDownloadReport = async (share) => {
    if (!share.can_download) {
      setActionError('Download permission has not been granted by the patient.')
      return
    }
    setActionError('')
    setBusyId(share.id)
    try {
      const blobUrl = await fetchSharedReportBlobUrl({ share, action: 'download' })
      const a = document.createElement('a')
      a.href = blobUrl
      a.download = share.medical_reports?.report_name || 'shared-medical-report.pdf'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000)
    } catch (err) {
      setActionError(err.message || 'Download denied or access revoked.')
      fetchNomineeData?.()
    } finally {
      setBusyId(null)
    }
  }

  const pendingInvites = nomineeMemberships.filter((m) => m.status === 'pending')
  const acceptedPatients = nomineeMemberships.filter((m) => m.status === 'accepted' && !m.revoked_at)

  return (
    <div className="space-y-6 animate-fade-in">
      {schemaMissing && (
        <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <span>
            Nominee sharing requires running <code className="font-mono font-semibold">supabase/migrations/006_nominee_access.sql</code> in Supabase SQL Editor.
          </span>
        </div>
      )}

      {actionError && (
        <div className="flex items-start gap-3 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
          <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
          <span className="flex-1">{actionError}</span>
          <button type="button" onClick={() => setActionError('')} className="text-red-400 hover:text-red-700">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Pending invitation reminder (token verification required) */}
      {pendingInvites.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
          <p className="font-bold">
            You have {pendingInvites.length} pending nominee invitation{pendingInvites.length !== 1 ? 's' : ''} for {userEmail}
          </p>
          <p className="text-amber-800">
            For token security, open the invitation link sent by the patient to explicitly review and accept nominee access.
          </p>
        </div>
      )}

      {/* Patient Access Summary */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center flex-shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">My Shared Medical Reports (Nominee View)</h3>
            <p className="text-xs text-slate-500">
              Signed in as <strong>{userEmail}</strong> · Read-only access (uploading, editing, or deleting patient originals is disabled).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => fetchNomineeData && fetchNomineeData()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 transition self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Access</span>
        </button>
      </div>

      {/* Patient Information & Access Status */}
      {acceptedPatients.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {acceptedPatients.map((inv) => (
            <div key={inv.id} className="p-4 rounded-2xl bg-white border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Patient</p>
                <p className="text-sm font-bold text-slate-900">{inv.patient_name || inv.patient_email || 'Arogya Patient'}</p>
                {inv.patient_email && <p className="text-xs text-slate-500">{inv.patient_email}</p>}
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                Active Access
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Available Shared Reports */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h4 className="text-sm font-bold text-slate-900">
            Available Reports ({sharedWithMe.length})
          </h4>
          <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
            <Lock className="w-3 h-3" /> Permission verified on every request
          </span>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            <span>Loading shared medical reports...</span>
          </div>
        ) : sharedWithMe.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2">
            <Ban className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-600">No active shared reports available</p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Only reports explicitly approved and shared by a patient after you accept their invitation appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {sharedWithMe.map((share) => {
              const report = share.medical_reports
              const inv = share.nominee_invitations
              return (
                <div key={share.id} className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center flex-shrink-0">
                      <FileText className="w-5 h-5 text-indigo-600" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-900 truncate max-w-[280px]">
                          {report?.report_name || 'Shared PDF Report'}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-semibold">
                          {getReportTypeLabel(report?.report_type)}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                          Active
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                        <span>Patient: <strong>{inv?.patient_name || inv?.patient_email}</strong></span>
                        <span>• {formatBytes(report?.file_size)}</span>
                        <span>• Shared {new Date(share.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      type="button"
                      disabled={busyId === share.id}
                      onClick={() => handleViewReport(share)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition shadow-xs"
                    >
                      {busyId === share.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>View Report</span>
                    </button>

                    {share.can_download ? (
                      <button
                        type="button"
                        disabled={busyId === share.id}
                        onClick={() => handleDownloadReport(share)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-semibold transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-500 border border-slate-200 text-[11px] font-medium"
                        title="Patient has not enabled download permission for this report"
                      >
                        <Lock className="w-3 h-3" /> View Only
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Permission-checked PDF Preview Modal */}
      {previewModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-4xl h-[85vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate">{previewModal.report?.report_name}</h3>
                <p className="text-[11px] text-slate-300">
                  Read-Only Nominee Preview · {previewModal.share?.can_download ? 'Download Permitted' : 'Download Disabled by Patient'}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                {previewModal.share?.can_download && (
                  <button
                    type="button"
                    onClick={() => handleDownloadReport(previewModal.share)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition"
                  >
                    <Download className="w-3.5 h-3.5" /> Download PDF
                  </button>
                )}
                <button
                  type="button"
                  onClick={closePreview}
                  className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100">
              <iframe
                src={previewModal.blobUrl}
                title={`Shared Report Preview - ${previewModal.report?.report_name}`}
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
