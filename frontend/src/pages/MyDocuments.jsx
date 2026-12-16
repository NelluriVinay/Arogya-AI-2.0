/**
 * MyDocuments.jsx
 *
 * Personal Medical Reports Vault UI.
 * Stores PDF reports in private Supabase Storage bucket `medical-reports`
 * and metadata in `medical_reports`, using short-lived signed URLs for preview & download.
 */

import { useState, useRef, useCallback } from 'react'
import { Link } from 'react-router-dom'
import {
  Upload, FolderOpen, FileText, Trash2, ExternalLink,
  RefreshCw, ShieldCheck, AlertTriangle, CheckCircle2,
  Search, Filter, X, Plus, Eye, Download, Info, Loader2, Sparkles
} from 'lucide-react'
import {
  VAULT_REPORT_TYPES,
  validatePdfReportFile,
  filterVaultReports,
  getReportTypeLabel,
  formatBytes,
} from '../hooks/useMedicalVault'

// ── Upload Form Modal ─────────────────────────────────────────────────────────

function UploadModal({ uploading, uploadReport, onClose }) {
  const [file, setFile] = useState(null)
  const [reportType, setReportType] = useState('blood_test')
  const [description, setDescription] = useState('')
  const [localError, setLocalError] = useState('')
  const [uploadSuccess, setUploadSuccess] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef(null)

  const handleFileSelect = (f) => {
    setLocalError('')
    setUploadSuccess('')
    const validation = validatePdfReportFile(f)
    if (!validation.valid) {
      setLocalError(validation.error)
      return
    }
    setFile(f)
  }

  const onDrop = useCallback((e) => {
    e.preventDefault()
    setDragOver(false)
    const f = e.dataTransfer.files[0]
    if (f) handleFileSelect(f)
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLocalError('')
    setUploadSuccess('')
    const validation = validatePdfReportFile(file)
    if (!validation.valid) {
      setLocalError(validation.error)
      return
    }

    try {
      await uploadReport({
        file,
        reportType,
        description,
      })
      setUploadSuccess(`"${file.name}" saved securely to your private Medical Reports Vault.`)
      setTimeout(() => {
        onClose()
      }, 900)
    } catch (err) {
      setLocalError(err.message || 'Upload failed. Please verify your connection and try again.')
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl animate-fade-in overflow-hidden">
        <div className="bg-gradient-to-r from-teal-600 to-emerald-600 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3 text-white">
            <Upload className="w-5 h-5" />
            <h2 className="font-bold text-base">Upload PDF Medical Report</h2>
          </div>
          <button type="button" onClick={onClose} className="text-white/70 hover:text-white transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {uploadSuccess && (
            <div className="flex items-center gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              <p className="text-sm font-semibold text-emerald-800">{uploadSuccess}</p>
            </div>
          )}

          {localError && (
            <div className="flex items-start gap-3 p-3 bg-red-50 border border-red-200 rounded-xl">
              <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
              <p className="text-xs text-red-700">{localError}</p>
            </div>
          )}

          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            onClick={() => !file && fileInputRef.current?.click()}
            className={`rounded-2xl border-2 border-dashed p-6 text-center transition-all cursor-pointer ${
              file
                ? 'border-teal-400 bg-teal-50'
                : dragOver
                ? 'border-teal-400 bg-teal-50 scale-[1.01]'
                : 'border-slate-300 hover:border-teal-300 hover:bg-teal-50/30'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              accept=".pdf,application/pdf"
              onChange={(e) => e.target.files[0] && handleFileSelect(e.target.files[0])}
            />
            {file ? (
              <div className="flex items-center justify-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-100 flex items-center justify-center">
                  <FileText className="w-5 h-5 text-teal-600" />
                </div>
                <div className="text-left min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-800 truncate">{file.name}</p>
                  <p className="text-xs text-slate-500">{formatBytes(file.size)} · PDF Document</p>
                </div>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setFile(null); setLocalError('') }}
                  className="ml-auto text-slate-400 hover:text-red-500 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <>
                <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center mx-auto mb-3">
                  <Upload className="w-6 h-6 text-slate-400" />
                </div>
                <p className="text-sm font-semibold text-slate-700">Drop PDF report here or click to browse</p>
                <p className="text-xs text-slate-400 mt-1">PDF files only (.pdf) — max 10 MB</p>
              </>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Report Type <span className="text-red-500">*</span>
              </label>
              <select
                id="doc-category-select"
                value={reportType}
                onChange={(e) => setReportType(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 transition"
              >
                {VAULT_REPORT_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Notes / Lab Name (optional)
              </label>
              <input
                id="doc-description-input"
                type="text"
                placeholder="e.g. Annual fasting blood panel, Cardiology ECG"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={240}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white transition"
              />
            </div>

            <div className="flex items-start gap-2 p-3 rounded-xl bg-teal-50/70 border border-teal-100">
              <ShieldCheck className="w-4 h-4 text-teal-600 flex-shrink-0 mt-0.5" />
              <p className="text-[11px] text-teal-800 leading-relaxed">
                Stored in private Supabase bucket <code className="font-mono font-semibold">medical-reports</code> under your authenticated user folder with AES-256 encryption at rest and TLS encryption in transit. Row-level security restricts access strictly to you.
              </p>
            </div>

            <button
              id="doc-upload-btn"
              type="submit"
              disabled={uploading || !file}
              className="w-full py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed bg-teal-600 hover:bg-teal-700 text-white shadow-teal-600/20"
            >
              {uploading ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Uploading PDF…</>
              ) : (
                <><Upload className="w-4 h-4" /> Save to Medical Vault</>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

// ── PDF Preview Modal (Short-Lived Signed URL) ────────────────────────────────

function PdfPreviewModal({ report, signedUrl, onClose }) {
  if (!report || !signedUrl) return null
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-4xl h-[85vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200">
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold truncate">{report.report_name}</h3>
            <p className="text-[11px] text-slate-300">
              {getReportTypeLabel(report.report_type)} · Temporary 15-minute private signed preview
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <a
              href={signedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open Tab
            </a>
            <a
              href={signedUrl}
              download={report.report_name}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition"
            >
              <Download className="w-3.5 h-3.5" /> Download
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
              title="Close Preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 bg-slate-100">
          <iframe
            src={signedUrl}
            title={`PDF Preview - ${report.report_name}`}
            className="w-full h-full border-0"
          />
        </div>
      </div>
    </div>
  )
}

// ── Report Type Badge ─────────────────────────────────────────────────────────

const REPORT_TYPE_COLORS = {
  blood_test: 'bg-rose-100 text-rose-700',
  ecg: 'bg-purple-100 text-purple-700',
  xray: 'bg-sky-100 text-sky-700',
  mri: 'bg-indigo-100 text-indigo-700',
  ct_scan: 'bg-amber-100 text-amber-800',
  other: 'bg-slate-100 text-slate-700',
}

function ReportTypeBadge({ reportType }) {
  const color = REPORT_TYPE_COLORS[reportType] || 'bg-slate-100 text-slate-700'
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold ${color}`}>
      {getReportTypeLabel(reportType)}
    </span>
  )
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function MyDocuments({
  hasConsent,
  reports = [],
  loading = false,
  uploading = false,
  error = null,
  schemaMissing = false,
  fetchVaultData,
  uploadReport,
  getReportSignedUrl,
  deleteReport,
  onExplainWithAi,
}) {
  const [showUpload, setShowUpload] = useState(false)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [deletingId, setDeletingId] = useState(null)
  const [loadingUrlId, setLoadingUrlId] = useState(null)
  const [previewState, setPreviewState] = useState(null)
  const [actionError, setActionError] = useState('')

  const filteredReports = filterVaultReports(reports, {
    query: search,
    reportType: typeFilter,
  })

  const handleDelete = async (report) => {
    if (!window.confirm(`Permanently delete "${report.report_name}"?\n\nThis removes the PDF from private storage and cannot be undone.`)) {
      return
    }
    setDeletingId(report.id)
    setActionError('')
    try {
      await deleteReport(report)
    } catch (err) {
      setActionError(err.message || 'Could not delete report.')
    } finally {
      setDeletingId(null)
    }
  }

  const handlePreview = async (report) => {
    setActionError('')
    setLoadingUrlId(report.id)
    try {
      const signedUrl = await getReportSignedUrl(report)
      setPreviewState({ report, signedUrl })
    } catch (err) {
      setActionError(err.message || 'Could not generate preview link.')
    } finally {
      setLoadingUrlId(null)
    }
  }

  const handleDownload = async (report) => {
    setActionError('')
    setLoadingUrlId(report.id)
    try {
      const signedUrl = await getReportSignedUrl(report)
      const anchor = document.createElement('a')
      anchor.href = signedUrl
      anchor.download = report.report_name || 'medical-report.pdf'
      anchor.target = '_blank'
      anchor.rel = 'noopener noreferrer'
      document.body.appendChild(anchor)
      anchor.click()
      document.body.removeChild(anchor)
    } catch (err) {
      setActionError(err.message || 'Could not generate download link.')
    } finally {
      setLoadingUrlId(null)
    }
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {!hasConsent && (
        <div className="rounded-2xl border-2 border-amber-200 bg-amber-50 p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center flex-shrink-0">
              <ShieldCheck className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <p className="font-bold text-amber-900 text-sm">Acknowledgement Required</p>
              <p className="text-xs text-amber-700 mt-0.5">
                Complete the privacy consent acknowledgement before uploading PDF reports to your vault.
              </p>
            </div>
          </div>
          <Link
            to="/medical-records/acknowledgement"
            className="sm:ml-auto flex-shrink-0 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition shadow-sm"
          >
            Review & Acknowledge →
          </Link>
        </div>
      )}

      {schemaMissing && (
        <div className="flex items-start gap-3 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <span>
            Vault database setup pending: execute <code className="font-mono font-semibold">supabase/migrations/005_google_auth_chatbot_vault.sql</code> in Supabase SQL Editor.
          </span>
        </div>
      )}

      {actionError && (
        <div className="flex items-start gap-3 p-3 bg-red-50 border border-red-200 rounded-xl">
          <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-red-700">{actionError}</p>
          <button onClick={() => setActionError('')} className="ml-auto text-red-400 hover:text-red-600">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            id="docs-search-input"
            type="text"
            placeholder="Search PDF reports by file name, type, or notes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 transition"
          />
        </div>

        <div className="relative">
          <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <select
            id="docs-category-filter"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="pl-9 pr-8 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 transition"
          >
            <option value="all">All Report Types</option>
            {VAULT_REPORT_TYPES.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => fetchVaultData && fetchVaultData()}
          className="p-2.5 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-teal-600 hover:border-teal-200 transition"
          title="Refresh Reports"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>

        <button
          id="upload-doc-btn"
          type="button"
          onClick={() => (hasConsent ? setShowUpload(true) : (window.location.href = '/medical-records/acknowledgement'))}
          className="flex items-center gap-2 px-4 py-2.5 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm rounded-xl transition shadow-sm shadow-teal-600/20 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Upload PDF Report
        </button>
      </div>

      {/* Privacy Reminder */}
      <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
        <Info className="w-4 h-4 text-slate-400 flex-shrink-0 mt-0.5" />
        <p className="text-[11px] text-slate-500 leading-relaxed">
          Reports are stored in private bucket <code className="font-mono font-semibold text-slate-700">medical-reports</code> with AES-256 encryption at rest and TLS in transit. Previews and downloads use short-lived signed URLs (15 minutes). No permanent public URLs are generated.
        </p>
      </div>

      {/* Reports List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-teal-600" />
            My Medical Reports
            {!loading && (
              <span className="text-xs text-slate-400 font-normal">
                ({filteredReports.length} of {reports.length} PDF{reports.length !== 1 ? 's' : ''})
              </span>
            )}
          </h3>
        </div>

        {loading ? (
          <div className="py-16 flex flex-col items-center gap-3 text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin text-teal-500" />
            <p className="text-sm">Loading your private medical vault…</p>
          </div>
        ) : error && !schemaMissing ? (
          <div className="py-12 flex flex-col items-center gap-3 text-center px-6">
            <AlertTriangle className="w-10 h-10 text-red-400" />
            <p className="text-sm font-semibold text-slate-700">Failed to load reports</p>
            <p className="text-xs text-red-600">{error}</p>
            <button
              type="button"
              onClick={() => fetchVaultData && fetchVaultData()}
              className="mt-2 text-xs text-teal-600 underline"
            >
              Try again
            </button>
          </div>
        ) : filteredReports.length === 0 ? (
          <div className="py-16 flex flex-col items-center gap-3 text-center px-6">
            <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center">
              <FolderOpen className="w-8 h-8 text-slate-300" />
            </div>
            <p className="text-slate-600 font-semibold text-sm">
              {search || typeFilter !== 'all' ? 'No reports match your search or filter' : 'No medical reports uploaded yet'}
            </p>
            <p className="text-xs text-slate-400 max-w-sm">
              {search || typeFilter !== 'all'
                ? 'Try clearing your search box or selecting All Report Types.'
                : 'Upload PDF blood tests, ECG reports, X-rays, MRI, CT scans, or other clinical documents to your private vault.'}
            </p>
            {!search && typeFilter === 'all' && hasConsent && (
              <button
                type="button"
                onClick={() => setShowUpload(true)}
                className="mt-2 flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold rounded-xl transition shadow-sm"
              >
                <Upload className="w-3.5 h-3.5" /> Upload First PDF Report
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredReports.map((report) => (
              <div
                key={report.id}
                className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 px-5 py-4 hover:bg-slate-50/70 transition"
              >
                <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center flex-shrink-0">
                  <FileText className="w-5 h-5 text-teal-600" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-slate-800 truncate max-w-[300px]">
                      {report.report_name}
                    </p>
                    <ReportTypeBadge reportType={report.report_type} />
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                      {report.file_type === 'application/pdf' || !report.file_type ? 'PDF' : report.file_type}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 mt-1 text-[11px] text-slate-500 flex-wrap">
                    <span>{formatBytes(report.file_size)}</span>
                    <span>• Uploaded {new Date(report.created_at).toLocaleDateString()}</span>
                    {report.description && <span className="text-slate-600 truncate max-w-[260px]">• {report.description}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    id={`ai-explain-doc-${report.id}`}
                    type="button"
                    onClick={() => onExplainWithAi && onExplainWithAi(report)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 transition"
                    title="Summarize or ask questions about this report with Local AI"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Analyze</span>
                  </button>
                  <button
                    id={`view-doc-${report.id}`}
                    type="button"
                    disabled={loadingUrlId === report.id}
                    onClick={() => handlePreview(report)}
                    className="p-2 rounded-lg text-slate-500 hover:text-teal-700 hover:bg-teal-50 border border-transparent hover:border-teal-200 transition"
                    title="Preview PDF (15-min signed URL)"
                  >
                    {loadingUrlId === report.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
                  </button>
                  <button
                    id={`download-doc-${report.id}`}
                    type="button"
                    disabled={loadingUrlId === report.id}
                    onClick={() => handleDownload(report)}
                    className="p-2 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 border border-transparent hover:border-indigo-200 transition"
                    title="Download PDF"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    id={`delete-doc-${report.id}`}
                    type="button"
                    onClick={() => handleDelete(report)}
                    disabled={deletingId === report.id}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition disabled:opacity-50"
                    title="Delete report permanently"
                  >
                    {deletingId === report.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showUpload && (
        <UploadModal
          uploading={uploading}
          uploadReport={uploadReport}
          onClose={() => setShowUpload(false)}
        />
      )}

      {previewState && (
        <PdfPreviewModal
          report={previewState.report}
          signedUrl={previewState.signedUrl}
          onClose={() => setPreviewState(null)}
        />
      )}
    </div>
  )
}
