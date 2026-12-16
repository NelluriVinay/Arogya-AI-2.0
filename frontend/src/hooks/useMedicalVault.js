/**
 * useMedicalVault.js
 * Secure personal Medical Reports Vault backed by Supabase PostgreSQL (`medical_reports`),
 * Supabase Auth (`auth.uid()`), and a private Supabase Storage bucket (`medical-reports`).
 *
 * Security guarantees:
 * - Strictly validates PDF uploads (MIME type / .pdf extension / <= 10 MB).
 * - Stores every PDF under `{user_id}/{timestamp}_{safeName}` in the private `medical-reports` bucket.
 * - Never generates or exposes public URLs; uses short-lived signed URLs (`createSignedUrl`) for preview & download.
 * - Verifies `report.user_id === user.id` on reads, previews, downloads, deletions, and AI analysis.
 * - Sends ONLY the single explicitly selected report to `/api/document/process` and `/api/document/chat`
 *   with `Authorization: Bearer <access_token>`. Never auto-sends all stored reports.
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../services/supabaseClient'
import { useAuth } from './useAuth'
import { OLLAMA_TEXT_MODEL } from '../config/ollamaConfig.js'
import { isValidSupabaseUuid } from './useChatStore.js'

export const MEDICAL_REPORTS_BUCKET = 'medical-reports'
export const MAX_REPORT_SIZE_BYTES = 10 * 1024 * 1024 // 10 MB
export const SIGNED_URL_TTL_SECONDS = 900 // 15 minutes

export const VAULT_REPORT_TYPES = [
  { id: 'blood_test', label: 'Blood Test Report' },
  { id: 'ecg', label: 'ECG Report' },
  { id: 'xray', label: 'X-Ray Report' },
  { id: 'mri', label: 'MRI Report' },
  { id: 'ct_scan', label: 'CT Scan Report' },
  { id: 'other', label: 'Other Medical Document' },
]

export function getReportTypeLabel(typeId) {
  return VAULT_REPORT_TYPES.find((t) => t.id === typeId)?.label || 'Medical Report'
}

export function sanitizeVaultFileName(fileName = 'report.pdf') {
  const base = String(fileName || 'report.pdf')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`
}

export function buildVaultStoragePath(userId, fileName, timestamp = Date.now()) {
  if (!userId) throw new Error('User ID is required for storage path.')
  const safeName = sanitizeVaultFileName(fileName)
  return `${userId}/${timestamp}_${safeName}`
}

export function validatePdfReportFile(file) {
  if (!file) {
    return { valid: false, error: 'Please select a PDF report file to upload.' }
  }
  const name = String(file.name || '').toLowerCase()
  const mime = String(file.type || '').toLowerCase()
  const isPdfExtension = name.endsWith('.pdf')
  const isPdfMime = !mime || mime === 'application/pdf' || mime === 'application/x-pdf'

  if (!isPdfExtension || !isPdfMime) {
    return {
      valid: false,
      error: 'Only PDF medical reports (.pdf) are allowed in the Medical Reports Vault.',
    }
  }

  if (typeof file.size === 'number' && file.size > MAX_REPORT_SIZE_BYTES) {
    return {
      valid: false,
      error: 'PDF file exceeds the 10 MB vault size limit. Please upload a file under 10 MB.',
    }
  }

  return { valid: true }
}

export function assertReportOwnership(report, userId) {
  if (!report || !userId) return false
  if (report.user_id !== userId) return false
  if (typeof report.storage_path !== 'string' || !report.storage_path.startsWith(`${userId}/`)) {
    return false
  }
  return true
}

export function filterVaultReports(reports = [], { query = '', reportType = 'all' } = {}) {
  const q = String(query || '').trim().toLowerCase()
  return (reports || []).filter((report) => {
    const matchesType = reportType === 'all' || report.report_type === reportType
    if (!matchesType) return false
    if (!q) return true
    const searchable = [
      report.report_name,
      report.description,
      report.report_type,
      getReportTypeLabel(report.report_type),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return searchable.includes(q)
  })
}

export function formatBytes(bytes) {
  const num = Number(bytes || 0)
  if (!num || Number.isNaN(num)) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.min(Math.floor(Math.log(num) / Math.log(k)), sizes.length - 1)
  return `${parseFloat((num / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

function isMissingVaultSchemaError(err) {
  const code = err?.code || ''
  const msg = (err?.message || '').toLowerCase()
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    (msg.includes('medical_reports') && msg.includes('does not exist'))
  )
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

const AUTH_ERROR_TYPES = new Set([
  'UNAUTHORIZED',
  'SESSION_EXPIRED',
  'FORBIDDEN',
  'AUTH_SERVICE_UNAVAILABLE',
  'AUTH_TIMEOUT',
  'SERVER_CONFIG_ERROR',
])

function createTypedError(message, { errorType = 'UNKNOWN', status = 500 } = {}) {
  const err = new Error(message)
  err.errorType = errorType
  err.status = status
  err.isAuthError = status === 401 || status === 403 || AUTH_ERROR_TYPES.has(errorType)
  err.isOllamaError = !err.isAuthError && (status === 503 || status === 504 || String(errorType).startsWith('OLLAMA') || errorType === 'TIMEOUT')
  return err
}

async function authenticatedPostJson({ url, body, getAccessToken }) {
  let token = await getAccessToken()
  if (!token) {
    throw createTypedError('Your login session has expired. Please sign in with Google again.', {
      errorType: 'SESSION_EXPIRED',
      status: 401,
    })
  }

  const sendRequest = async (bearerToken) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => ({}))
    return { res, data }
  }

  let { res, data } = await sendRequest(token)

  // If backend rejected token with 401, attempt a single session refresh and retry once
  if (res.status === 401) {
    const refreshed = await getAccessToken({ forceRefresh: true })
    if (!refreshed) {
      throw createTypedError('Your Google login session has expired. Please sign in again.', {
        errorType: 'SESSION_EXPIRED',
        status: 401,
      })
    }
    ;({ res, data } = await sendRequest(refreshed))
  }

  if (!res.ok || !data?.success) {
    const errorType = data?.errorType || (res.status === 401 ? 'SESSION_EXPIRED' : res.status === 403 ? 'FORBIDDEN' : 'SERVER_ERROR')
    const defaultMsg =
      res.status === 401
        ? 'Your Google login session has expired. Please sign in again.'
        : res.status === 403
        ? 'Access denied: You are not authorized to access this report.'
        : 'Request failed.'
    throw createTypedError(data?.error || defaultMsg, { errorType, status: res.status })
  }

  return data
}

export function useMedicalVault() {
  const { user, isDemoSession, getAccessToken } = useAuth()
  const [reports, setReports] = useState([])
  const [consents, setConsents] = useState([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState(null)
  const [schemaMissing, setSchemaMissing] = useState(false)
  const analysisInFlightRef = useRef(false)

  const canUseVault = Boolean(user?.id && !isDemoSession && isValidSupabaseUuid(user.id))

  const fetchVaultData = useCallback(async () => {
    if (!user?.id) {
      setReports([])
      setConsents([])
      setLoading(false)
      return
    }

    if (!canUseVault) {
      setReports([])
      setConsents([])
      setError('Please sign in with Google or an authenticated account to use the Medical Reports Vault.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    try {
      const [reportsRes, consentsRes] = await Promise.all([
        supabase
          .from('medical_reports')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('consent_acknowledgements')
          .select('*')
          .eq('user_id', user.id)
          .order('acknowledged_at', { ascending: false }),
      ])

      if (reportsRes.error) throw reportsRes.error
      setSchemaMissing(false)
      setReports(reportsRes.data || [])

      if (!consentsRes.error) {
        setConsents(consentsRes.data || [])
      }
    } catch (err) {
      if (isMissingVaultSchemaError(err)) {
        setSchemaMissing(true)
        setError('Medical Reports Vault database schema is not initialized yet. Please run migration 005 in Supabase SQL Editor.')
      } else {
        setError(err.message || 'Failed to load your Medical Reports Vault.')
      }
    } finally {
      setLoading(false)
    }
  }, [canUseVault, user?.id])

  useEffect(() => {
    fetchVaultData()
  }, [fetchVaultData])

  const hasAcceptedConsent = useCallback(
    (contextType = 'personal_document_upload') => {
      if (!user) return false
      return consents.some((c) => c.context === contextType)
    },
    [consents, user]
  )

  const recordConsent = useCallback(
    async (contextType = 'personal_document_upload', sections = []) => {
      if (!canUseVault) throw new Error('Authenticated account required to record consent.')
      const { data, error: cErr } = await supabase
        .from('consent_acknowledgements')
        .upsert(
          {
            user_id: user.id,
            context: contextType,
            policy_version: 'v1',
            sections_acknowledged: Array.isArray(sections) ? sections : [String(sections || 'v1')],
            acknowledged_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,policy_version,context' }
        )
        .select('*')
        .single()

      if (cErr) throw cErr
      setConsents((prev) => [data, ...prev.filter((c) => c.context !== contextType)])
      return data
    },
    [canUseVault, user?.id]
  )

  const uploadReport = useCallback(
    async ({ file, reportType = 'blood_test', description = '' }) => {
      if (!canUseVault) {
        throw new Error('Please sign in with Google to upload reports to your personal vault.')
      }

      const validation = validatePdfReportFile(file)
      if (!validation.valid) {
        throw new Error(validation.error)
      }

      // Check PDF magic header (%PDF-) to block disguised non-PDF files
      const headBytes = new Uint8Array(await file.slice(0, 5).arrayBuffer())
      const header = String.fromCharCode(...headBytes)
      if (header !== '%PDF-') {
        throw new Error('Invalid PDF file content. Please upload a genuine PDF report.')
      }

      setUploading(true)
      setError(null)
      const storagePath = buildVaultStoragePath(user.id, file.name)

      try {
        const { error: uploadErr } = await supabase.storage
          .from(MEDICAL_REPORTS_BUCKET)
          .upload(storagePath, file, {
            cacheControl: '3600',
            contentType: 'application/pdf',
            upsert: false,
          })

        if (uploadErr) throw uploadErr

        const { data: insertedRow, error: dbErr } = await supabase
          .from('medical_reports')
          .insert({
            user_id: user.id,
            report_name: file.name.trim(),
            report_type: reportType || 'other',
            storage_path: storagePath,
            file_size: file.size || 0,
            file_type: file.type || 'application/pdf',
            description: description?.trim() || null,
          })
          .select('*')
          .single()

        if (dbErr) {
          // Clean up uploaded storage file so no orphan object remains
          await supabase.storage.from(MEDICAL_REPORTS_BUCKET).remove([storagePath]).catch(() => {})
          throw dbErr
        }

        setReports((prev) => [insertedRow, ...prev])
        return insertedRow
      } finally {
        setUploading(false)
      }
    },
    [canUseVault, user?.id]
  )

  const getReportSignedUrl = useCallback(
    async (report, expiresInSeconds = SIGNED_URL_TTL_SECONDS) => {
      if (!canUseVault) {
        throw new Error('Authentication required to access private medical reports.')
      }
      if (!assertReportOwnership(report, user.id)) {
        throw new Error('Access denied: You can only open your own medical reports.')
      }

      const { data, error: urlErr } = await supabase.storage
        .from(MEDICAL_REPORTS_BUCKET)
        .createSignedUrl(report.storage_path, expiresInSeconds)

      if (urlErr) throw urlErr
      if (!data?.signedUrl) {
        throw new Error('Unable to generate a temporary signed URL for this PDF.')
      }
      return data.signedUrl
    },
    [canUseVault, user?.id]
  )

  const deleteReport = useCallback(
    async (report) => {
      if (!canUseVault) {
        throw new Error('Authentication required to delete reports.')
      }
      if (!assertReportOwnership(report, user.id)) {
        throw new Error('Access denied: Cannot delete a report that does not belong to you.')
      }

      const { error: storageErr } = await supabase.storage
        .from(MEDICAL_REPORTS_BUCKET)
        .remove([report.storage_path])

      if (storageErr) {
        console.warn('[MedicalVault] Storage removal warning:', storageErr.message)
      }

      const { error: dbErr } = await supabase
        .from('medical_reports')
        .delete()
        .eq('id', report.id)
        .eq('user_id', user.id)

      if (dbErr) throw dbErr
      setReports((prev) => prev.filter((r) => r.id !== report.id))
      return true
    },
    [canUseVault, user?.id]
  )

  /**
   * Extract text/vision data for a SINGLE explicitly chosen vault report (owner OR accepted nominee share)
   * via authenticated `/api/document/process`.
   */
  const extractSingleReportForAi = useCallback(
    async (report) => {
      if (!canUseVault) {
        throw createTypedError('Please sign in with Google before analyzing reports.', {
          errorType: 'UNAUTHORIZED',
          status: 401,
        })
      }

      const isOwner = assertReportOwnership(report, user.id)
      const isNomineeShare = Boolean(report?.share_id && report?.can_view)
      if (!isOwner && !isNomineeShare) {
        throw createTypedError('Access denied: You can only analyze your own reports or reports shared with you.', {
          errorType: 'FORBIDDEN',
          status: 403,
        })
      }

      const token = await getAccessToken()
      if (!token) {
        throw createTypedError('Your Google login session has expired. Please sign in again.', {
          errorType: 'SESSION_EXPIRED',
          status: 401,
        })
      }

      let fileBlob = null
      if (isOwner) {
        const { data, error: downloadErr } = await supabase.storage
          .from(MEDICAL_REPORTS_BUCKET)
          .download(report.storage_path)
        if (downloadErr || !data) {
          throw new Error(downloadErr?.message || 'Could not download private PDF report from vault.')
        }
        fileBlob = data
      } else {
        const accessRes = await fetch('/api/nominee/report-access', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ shareId: report.share_id, action: 'view' }),
        })
        if (!accessRes.ok) {
          const errJson = await accessRes.json().catch(() => ({}))
          throw createTypedError(errJson.error || 'Nominee permission denied or revoked.', {
            errorType: errJson.errorType || 'FORBIDDEN',
            status: accessRes.status,
          })
        }
        fileBlob = await accessRes.blob()
      }

      const arrayBuffer = await fileBlob.arrayBuffer()
      const fileBase64 = arrayBufferToBase64(arrayBuffer)

      return authenticatedPostJson({
        url: '/api/document/process',
        getAccessToken,
        body: {
          filename: report.report_name,
          fileBase64,
          fileSize: report.file_size || fileBlob.size,
          reportId: report.id,
          ...(report.share_id ? { shareId: report.share_id } : {}),
        },
      })
    },
    [canUseVault, getAccessToken, user?.id]
  )

  /**
   * Summarize or answer a question about ONE explicitly selected report using Ollama `/api/document/chat`.
   * Prevents duplicate concurrent analysis requests and cleanly separates Auth vs Ollama errors.
   */
  const analyzeSingleReportWithAi = useCallback(
    async ({ report, question, language = 'English', languageCode = 'en', preparedDocument = null }) => {
      if (analysisInFlightRef.current) {
        throw createTypedError('A report analysis is already in progress. Please wait for it to finish.', {
          errorType: 'DUPLICATE_REQUEST',
          status: 409,
        })
      }

      analysisInFlightRef.current = true
      try {
        const processedDoc = preparedDocument || (await extractSingleReportForAi(report))
        const userQuestion = (question || '').trim() ||
          'Please summarize this single medical report in plain, patient-friendly language. Highlight visible values with their units, dates, and reference ranges, note any flagged values clearly, do not invent missing values, and include a clinical consultation reminder.'

        const chatData = await authenticatedPostJson({
          url: '/api/document/chat',
          getAccessToken,
          body: {
            messages: [{ role: 'user', content: userQuestion }],
            activeDocuments: [
              {
                filename: processedDoc.filename || report.report_name,
                fileType: processedDoc.fileType || 'pdf',
                fileSize: processedDoc.fileSize || report.file_size,
                pageCount: processedDoc.pageCount || 1,
                text: processedDoc.text || '',
                truncated: Boolean(processedDoc.truncated),
                charCount: processedDoc.charCount || (processedDoc.text || '').length,
                hasImage: Boolean(processedDoc.hasImage),
                isScanned: Boolean(processedDoc.isScanned),
                ocrAvailable: Boolean(processedDoc.ocrAvailable),
                images: processedDoc.images || [],
              },
            ],
            reportId: report.id,
            ...(report.share_id ? { shareId: report.share_id } : {}),
            model: OLLAMA_TEXT_MODEL,
            language,
            languageCode,
            stream: false,
          },
        })

        return {
          explanation: chatData.content,
          model: chatData.model,
          processedDocument: processedDoc,
        }
      } finally {
        analysisInFlightRef.current = false
      }
    },
    [extractSingleReportForAi, getAccessToken]
  )

  return {
    canUseVault,
    reports,
    consents,
    loading,
    uploading,
    error,
    schemaMissing,
    fetchVaultData,
    hasAcceptedConsent,
    recordConsent,
    uploadReport,
    getReportSignedUrl,
    deleteReport,
    extractSingleReportForAi,
    analyzeSingleReportWithAi,
  }
}
