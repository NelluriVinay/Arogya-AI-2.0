import { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import {
  useMedicalVault,
  getReportTypeLabel,
  assertReportOwnership,
} from '../hooks/useMedicalVault'
import { useNomineeVault } from '../hooks/useNomineeVault'
import { OLLAMA_TEXT_MODEL } from '../config/ollamaConfig.js'
import {
  ShieldCheck, Lock, Sparkles, Bot,
  FolderOpen, AlertTriangle, CheckCircle2,
  RefreshCw, X, ShieldAlert, Users, UserCheck
} from 'lucide-react'

import MedicalRecordsNavbar from '../components/MedicalRecordsNavbar'
import MedicalRecordsAuth from './MedicalRecordsAuth'
import MyDocuments from './MyDocuments'
import ManageNominees from '../components/ManageNominees'
import SharedMedicalReports from '../components/SharedMedicalReports'
import LoadingScreen from '../components/LoadingScreen'

const LANGUAGE_MAP = {
  English: 'en',
  Telugu: 'te',
  Tamil: 'ta',
}

export default function MedicalRecords() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { user, profile, userProfile, loading: authLoading, signOut } = useAuth()
  const {
    reports,
    loading: vaultLoading,
    uploading,
    error: vaultError,
    schemaMissing,
    fetchVaultData,
    hasAcceptedConsent,
    recordConsent,
    uploadReport,
    getReportSignedUrl,
    deleteReport,
    analyzeSingleReportWithAi,
  } = useMedicalVault()

  const {
    patientDisplayName,
    invitations,
    sentShares,
    sharedWithMe,
    nomineeMemberships,
    auditLogs,
    loading: nomineeLoading,
    schemaMissing: nomineeSchemaMissing,
    fetchNomineeData,
    sendInvitation,
    resendInvitation,
    revokeNomineeAccess,
    shareReportWithNominee,
    updateSharePermissions,
    revokeReportShare,
    fetchSharedReportBlobUrl,
  } = useNomineeVault()

  const initialTabParam = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState(
    initialTabParam === 'shared' ? 'shared' : initialTabParam === 'nominees' ? 'nominees' : 'my-reports'
  )

  useEffect(() => {
    const param = searchParams.get('tab')
    if (param === 'shared' || param === 'nominees' || param === 'my-reports') {
      setActiveTab(param)
    }
  }, [searchParams])

  const switchVaultTab = (tabId) => {
    setActiveTab(tabId)
    setSearchParams(tabId === 'my-reports' ? {} : { tab: tabId })
  }

  // Local AI Single-Report Summarizer / Q&A Modal State
  const [showAiModal, setShowAiModal] = useState(false)
  const [selectedDoc, setSelectedDoc] = useState(null)
  const [customAiQuery, setCustomAiQuery] = useState('')
  const [aiLanguage, setAiLanguage] = useState('English')
  const [aiConsentChecked, setAiConsentChecked] = useState(false)
  const [savingAiConsent, setSavingAiConsent] = useState(false)
  const [aiResult, setAiResult] = useState(null)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState('')
  const [aiErrorIsAuth, setAiErrorIsAuth] = useState(false)

  const hasUploadConsent = hasAcceptedConsent('personal_document_upload')
  const hasAiConsent = hasAcceptedConsent('ai_summarization')

  const handleExplainSpecificDoc = (report) => {
    setSelectedDoc(report)
    setAiResult(null)
    setAiError('')
    setAiErrorIsAuth(false)
    setShowAiModal(true)
  }

  const handleGrantAiConsent = async () => {
    setSavingAiConsent(true)
    setAiError('')
    try {
      await recordConsent('ai_summarization', [
        'local_ollama_processing',
        'zero_cloud_transfer',
        'educational_use_only',
      ])
      setAiConsentChecked(true)
    } catch (err) {
      setAiError(`Failed to record AI consent in database: ${err.message}`)
    } finally {
      setSavingAiConsent(false)
    }
  }

  const handleRunAiSummary = async (e) => {
    e.preventDefault()
    if (aiLoading) return
    setAiError('')
    setAiErrorIsAuth(false)
    setAiResult(null)

    if (!selectedDoc) {
      setAiError('Please select a single report from your vault.')
      return
    }

    if (!assertReportOwnership(selectedDoc, user?.id)) {
      setAiError('Unauthorized: You can only analyze reports belonging to your own authenticated account.')
      setAiErrorIsAuth(true)
      return
    }

    if (!hasAiConsent) {
      setAiError('Explicit AI summarization consent is required before analyzing a report.')
      return
    }

    setAiLoading(true)
    try {
      const { explanation } = await analyzeSingleReportWithAi({
        report: selectedDoc,
        question: customAiQuery.trim(),
        language: aiLanguage,
        languageCode: LANGUAGE_MAP[aiLanguage] || 'en',
      })
      setAiResult(explanation)
    } catch (err) {
      setAiErrorIsAuth(Boolean(err?.isAuthError))
      setAiError(err.message || 'Local AI analysis failed.')
    } finally {
      setAiLoading(false)
    }
  }

  if (authLoading) return <LoadingScreen />

  if (!user) {
    return <MedicalRecordsAuth />
  }

  const isDocUnauthorized = Boolean(
    selectedDoc && !assertReportOwnership(selectedDoc, user?.id)
  )

  const canRunAi = Boolean(
    selectedDoc && !isDocUnauthorized && hasAiConsent && !aiLoading
  )

  return (
    <div className="min-h-screen bg-[#F0F7FD] flex flex-col font-sans">
      <MedicalRecordsNavbar hasConsent={hasUploadConsent} />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 animate-fade-in">
        {/* Module Header & Vault Overview */}
        <div className="bg-gradient-to-r from-teal-900 via-teal-800 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
          <div className="absolute right-0 top-0 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/20 text-teal-300 text-xs font-semibold border border-teal-400/30">
                <Lock className="w-3.5 h-3.5" />
                <span>Personal Medical Reports Vault · Supabase Private Storage</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                Welcome, {userProfile?.full_name || profile?.full_name || user?.email?.split('@')[0] || 'Vault Owner'}
              </h1>
              <p className="text-teal-100 text-xs sm:text-sm max-w-2xl leading-relaxed">
                Securely store, preview, download, and delete your PDF medical reports. Files use AES-256 encryption at rest and TLS encryption in transit inside private bucket <code className="bg-white/10 px-1.5 py-0.5 rounded text-teal-200">medical-reports</code> protected by user-scoped Row-Level Security.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                id="open-ai-explain-btn"
                type="button"
                onClick={() => {
                  setSelectedDoc(reports[0] || null)
                  setAiResult(null)
                  setAiError('')
                  setShowAiModal(true)
                }}
                disabled={reports.length === 0}
                className="px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-xs border border-white/20 flex items-center gap-2 transition shadow-sm"
                title={reports.length === 0 ? 'Upload a PDF report first to enable AI analysis' : 'Analyze Single Report with Local AI'}
              >
                <Sparkles className="w-4 h-4 text-teal-300" />
                <span>Analyze Single Report</span>
              </button>

              <Link
                to="/ai-assistant"
                className="px-4 py-2.5 rounded-2xl bg-indigo-500 hover:bg-indigo-600 text-white font-semibold text-xs flex items-center gap-2 transition shadow-md"
              >
                <Bot className="w-4 h-4" />
                <span>AI Assistant</span>
              </Link>

              <Link
                to="/medical-records/acknowledgement"
                className="px-4 py-2.5 rounded-2xl bg-teal-500 hover:bg-teal-600 text-white font-semibold text-xs flex items-center gap-2 transition shadow-md shadow-teal-950/20"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Consent & Privacy</span>
              </Link>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="mt-6 pt-6 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="flex items-center gap-3 bg-white/5 p-3 rounded-2xl border border-white/5">
              <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-300 flex items-center justify-center flex-shrink-0">
                <FolderOpen className="w-4 h-4" />
              </div>
              <div>
                <p className="text-slate-400 font-medium">Vault Contents</p>
                <p className="text-white font-bold">{reports.length} PDF Report{reports.length !== 1 ? 's' : ''}</p>
              </div>
            </div>

            <div className="flex items-center gap-3 bg-white/5 p-3 rounded-2xl border border-white/5">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center flex-shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <p className="text-slate-400 font-medium">Storage Security</p>
                <p className="text-white font-bold">medical-reports (AES-256 + RLS)</p>
              </div>
            </div>

            <div className="flex items-center gap-3 bg-white/5 p-3 rounded-2xl border border-white/5">
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${
                hasUploadConsent ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
              }`}>
                {hasUploadConsent ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
              </div>
              <div>
                <p className="text-slate-400 font-medium">Upload Consent</p>
                <p className="text-white font-bold">{hasUploadConsent ? 'Database Verified' : 'Acknowledgement Pending'}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Vault Navigation Tabs (My Reports | Manage Nominee | Shared Medical Reports) */}
        <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200/90 shadow-xs">
          <button
            type="button"
            id="tab-my-reports"
            onClick={() => switchVaultTab('my-reports')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'my-reports'
                ? 'bg-teal-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FolderOpen className="w-4 h-4" />
            <span>My PDF Reports ({reports.length})</span>
          </button>

          <button
            type="button"
            id="tab-manage-nominee"
            onClick={() => switchVaultTab('nominees')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'nominees'
                ? 'bg-teal-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Manage Nominee ({invitations.length})</span>
          </button>

          <button
            type="button"
            id="tab-shared-reports"
            onClick={() => switchVaultTab('shared')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'shared'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>Shared Medical Reports ({sharedWithMe.length})</span>
          </button>
        </div>

        {/* Active Tab Workspace */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm">
          {activeTab === 'my-reports' && (
            <MyDocuments
              hasConsent={hasUploadConsent}
              reports={reports}
              loading={vaultLoading}
              uploading={uploading}
              error={vaultError}
              schemaMissing={schemaMissing}
              fetchVaultData={fetchVaultData}
              uploadReport={uploadReport}
              getReportSignedUrl={getReportSignedUrl}
              deleteReport={deleteReport}
              onExplainWithAi={handleExplainSpecificDoc}
            />
          )}

          {activeTab === 'nominees' && (
            <ManageNominees
              reports={reports}
              userEmail={user?.email || ''}
              patientDisplayName={patientDisplayName}
              invitations={invitations}
              sentShares={sentShares}
              auditLogs={auditLogs}
              loading={nomineeLoading}
              schemaMissing={nomineeSchemaMissing}
              sendInvitation={sendInvitation}
              resendInvitation={resendInvitation}
              revokeNomineeAccess={revokeNomineeAccess}
              shareReportWithNominee={shareReportWithNominee}
              updateSharePermissions={updateSharePermissions}
              revokeReportShare={revokeReportShare}
            />
          )}

          {activeTab === 'shared' && (
            <SharedMedicalReports
              userEmail={user?.email || ''}
              sharedWithMe={sharedWithMe}
              nomineeMemberships={nomineeMemberships}
              loading={nomineeLoading}
              schemaMissing={nomineeSchemaMissing}
              fetchNomineeData={fetchNomineeData}
              fetchSharedReportBlobUrl={fetchSharedReportBlobUrl}
            />
          )}
        </div>
      </main>

      {/* Local AI Single-Report Summarizer Modal */}
      {showAiModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl animate-fade-in relative border border-slate-100 max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => {
                setShowAiModal(false)
                setAiResult(null)
                setAiError('')
              }}
              className="absolute top-5 right-5 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 transition"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
              <div className="w-10 h-10 rounded-2xl bg-teal-100 text-teal-700 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-base">Analyze Single Medical Report</h3>
                <p className="text-xs text-slate-500">
                  Local AI inference via Ollama {OLLAMA_TEXT_MODEL} · Only the selected PDF is processed
                </p>
              </div>
            </div>

            <form onSubmit={handleRunAiSummary} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select Single Report to Analyze <span className="text-red-500">*</span>
                </label>
                {reports.length === 0 ? (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0 text-amber-600" />
                    <span>Your vault is empty. Upload a PDF medical report first.</span>
                  </div>
                ) : (
                  <select
                    id="ai-document-selector"
                    value={selectedDoc?.id || ''}
                    onChange={(e) => {
                      const doc = reports.find((d) => d.id === e.target.value) || null
                      setSelectedDoc(doc)
                      setAiError('')
                      setAiResult(null)
                    }}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    required
                  >
                    <option value="">-- Choose one PDF report from your vault --</option>
                    {reports.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.report_name} ({getReportTypeLabel(r.report_type)})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {isDocUnauthorized && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 flex-shrink-0" />
                  <span>Unauthorized: This report does not belong to your authenticated Google account.</span>
                </div>
              )}

              {selectedDoc && !isDocUnauthorized && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 truncate">{selectedDoc.report_name}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] bg-teal-100 text-teal-800 font-semibold uppercase flex-shrink-0">
                      {getReportTypeLabel(selectedDoc.report_type)}
                    </span>
                  </div>
                  <p className="text-slate-500 text-[11px]">
                    Uploaded: {new Date(selectedDoc.created_at).toLocaleDateString()}
                  </p>
                </div>
              )}

              {!hasAiConsent ? (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl space-y-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-amber-900 text-xs">Explicit AI Consent Required</p>
                      <p className="text-[11px] text-amber-700 leading-relaxed mt-0.5">
                        Before local Ollama ({OLLAMA_TEXT_MODEL}) reads your selected PDF report, please acknowledge local processing consent.
                      </p>
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                    <input
                      id="ai-consent-checkbox"
                      type="checkbox"
                      checked={aiConsentChecked}
                      onChange={(e) => setAiConsentChecked(e.target.checked)}
                      className="mt-0.5 rounded text-teal-600 focus:ring-teal-500"
                    />
                    <span className="text-[11px] text-slate-700 font-medium">
                      I authorize local AI analysis of the single report I explicitly select.
                    </span>
                  </label>

                  <button
                    type="button"
                    id="grant-ai-consent-btn"
                    disabled={!aiConsentChecked || savingAiConsent}
                    onClick={handleGrantAiConsent}
                    className="w-full py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition shadow-sm"
                  >
                    {savingAiConsent ? 'Recording consent in database...' : 'Acknowledge & Enable AI Analysis'}
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  <span>AI Summarization Consent Verified</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Specific Question (optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Summarize key lab findings and abnormal markers"
                    value={customAiQuery}
                    onChange={(e) => setCustomAiQuery(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Language
                  </label>
                  <select
                    value={aiLanguage}
                    onChange={(e) => setAiLanguage(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    <option value="English">English</option>
                    <option value="Telugu">Telugu (తెలుగు)</option>
                    <option value="Tamil">Tamil (தமிழ்)</option>
                  </select>
                </div>
              </div>

              {aiError && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-red-900">
                        {aiErrorIsAuth ? 'Authentication Session Issue' : 'AI Report Analysis Error'}
                      </p>
                      <p className="mt-0.5">{aiError}</p>
                    </div>
                  </div>
                  {aiErrorIsAuth && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAiModal(false)
                        signOut()
                      }}
                      className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white font-semibold transition"
                    >
                      Sign Out & Sign In with Google Again
                    </button>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAiModal(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  id="submit-ai-explain-btn"
                  type="submit"
                  disabled={!canRunAi}
                  className="px-5 py-2 bg-teal-600 hover:bg-teal-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-2"
                >
                  {aiLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
                  <span>
                    {aiLoading
                      ? 'Analyzing PDF...'
                      : !selectedDoc
                      ? 'Select Report'
                      : isDocUnauthorized
                      ? 'Unauthorized Report'
                      : !hasAiConsent
                      ? 'AI Consent Required'
                      : 'Analyze Selected Report'}
                  </span>
                </button>
              </div>
            </form>

            {aiResult && (
              <div className="mt-6 p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 animate-fade-in">
                <div className="flex items-center gap-2 text-xs font-bold text-teal-900 border-b border-slate-200 pb-2">
                  <Sparkles className="w-4 h-4 text-teal-600" />
                  <span>AI Summary ({selectedDoc?.report_name} · Ollama {OLLAMA_TEXT_MODEL})</span>
                </div>
                <div className="text-xs text-slate-800 leading-relaxed whitespace-pre-line">
                  {aiResult}
                </div>
                <p className="text-[10px] text-slate-500 border-t border-slate-200 pt-2">
                  Medical Disclaimer: Informational AI summary only — not a medical diagnosis. Please consult a qualified clinician.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
