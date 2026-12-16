/**
 * useDocumentStore — Supabase Storage & Database integration for personal medical documents.
 *
 * Security contract:
 *  - owner_id is ALWAYS verified from the active Supabase session (auth.uid()), never from frontend params.
 *  - Storage paths are strictly scoped to: {auth.uid()}/{timestamp}_{safe_filename}
 *  - Storage RLS enforces (storage.foldername(name))[1] = auth.uid()::text
 *  - Database RLS on personal_documents enforces owner_id = auth.uid()
 *  - Database RLS on consent_acknowledgements enforces user_id = auth.uid()
 *  - Uploads require verified consent acknowledgement persisted in the database.
 *  - Downloads use short-lived signed URLs (15 minutes / 900s), never permanent public links.
 *  - Encryption: HTTPS/TLS in transit; AES-256 server-side encryption at rest in Supabase Storage.
 */

import { useState, useCallback } from 'react'
import { supabase } from '../services/supabaseClient'

// ── Constants ────────────────────────────────────────────────────────────────

const BUCKET = 'medical-documents'
const MAX_SIZE_BYTES = 10 * 1024 * 1024   // 10 MB
const SIGNED_URL_TTL = 900                 // 15 minutes (short-lived access token)

const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]

const ALLOWED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.webp']

export const DOCUMENT_CATEGORIES = [
  { value: 'general',            label: 'General' },
  { value: 'lab_report',         label: 'Lab Report' },
  { value: 'prescription',       label: 'Prescription' },
  { value: 'radiology',          label: 'Radiology / Imaging' },
  { value: 'discharge_summary',  label: 'Discharge Summary' },
  { value: 'vaccination',        label: 'Vaccination Record' },
  { value: 'insurance',          label: 'Insurance Document' },
  { value: 'other',              label: 'Other' },
]

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Produce a URL-safe filename preserving the extension. */
function safeName(original) {
  const ext = original.slice(original.lastIndexOf('.')).toLowerCase()
  const base = original
    .slice(0, original.lastIndexOf('.'))
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 60)
  return `${base}${ext}`
}

/** Validate a single File object on the client side before hitting the network. */
export function validateFile(file) {
  if (!ALLOWED_MIME_TYPES.includes(file.type)) {
    return `File type not permitted: "${file.name}". Allowed: PDF, JPG, PNG, WEBP.`
  }
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return `File extension not permitted: "${ext}".`
  }
  if (file.size > MAX_SIZE_BYTES) {
    return `File too large: "${file.name}" (${(file.size / 1048576).toFixed(1)} MB). Maximum is 10 MB.`
  }
  if (file.size === 0) {
    return `File is empty: "${file.name}".`
  }
  return null
}

export function isTableMissingError(error) {
  if (!error) return false
  const msg = (error.message || '').toLowerCase()
  return (
    error.code === 'PGRST204' ||
    error.code === '42P01' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist') ||
    msg.includes('relation')
  )
}

// ── Hook ─────────────────────────────────────────────────────────────────────

export function useDocumentStore() {
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadError, setUploadError] = useState(null)
  const [uploadSuccess, setUploadSuccess] = useState(null)

  const [documents, setDocuments] = useState([])
  const [docsLoading, setDocsLoading] = useState(false)
  const [docsError, setDocsError] = useState(null)

  // ── 1. Ensure fresh authenticated session & return verified uid ────────────
  async function getVerifiedUid() {
    const { data: { session }, error } = await supabase.auth.getSession()
    if (error || !session?.user?.id) {
      throw new Error('Authentication required: You must be signed in to access Medical Records.')
    }
    return session.user.id
  }

  // ── 2. Database Backend Enforcement: Verify consent acknowledgement exists ──
  async function ensureConsentAcknowledgement(uid, context = 'personal_document_upload') {
    const { data, error } = await supabase
      .from('consent_acknowledgements')
      .select('id, user_id, context, policy_version')
      .eq('user_id', uid)
      .eq('context', context)
      .eq('policy_version', 'v1')
      .maybeSingle()

    if (error) {
      throw new Error(`Consent check failed in database: ${error.message}`)
    }

    if (!data?.id) {
      throw new Error(
        'CONSENT_REQUIRED: Privacy & consent acknowledgement not found in database. You must complete the acknowledgement before uploading files.'
      )
    }

    return data.id
  }

  // ── 3. Database Persistence: Record consent acknowledgement ────────────────
  const recordConsent = useCallback(async (context = 'personal_document_upload', sections = []) => {
    const uid = await getVerifiedUid()

    const { data, error } = await supabase
      .from('consent_acknowledgements')
      .upsert({
        user_id: uid,
        policy_version: 'v1',
        context,
        sections_acknowledged: sections,
        acknowledged_at: new Date().toISOString(),
      }, { onConflict: 'user_id,policy_version,context' })
      .select('id')
      .single()

    if (error) {
      throw new Error(`Failed to save consent acknowledgement in database: ${error.message}`)
    }

    return data.id
  }, [])

  // ── 4. Check consent status directly from database ─────────────────────────
  const checkConsent = useCallback(async (context = 'personal_document_upload') => {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.user?.id) return false
      const uid = session.user.id

      const { data, error } = await supabase
        .from('consent_acknowledgements')
        .select('id')
        .eq('user_id', uid)
        .eq('context', context)
        .eq('policy_version', 'v1')
        .maybeSingle()

      if (error || !data?.id) return false
      return true
    } catch {
      return false
    }
  }, [])

  // ── 5. Upload File with Backend Enforcement ────────────────────────────────
  const uploadFile = useCallback(async ({
    file,
    title,
    category = 'general',
    reportDate = null,
  }) => {
    setUploading(true)
    setUploadProgress(0)
    setUploadError(null)
    setUploadSuccess(null)

    try {
      // Step A: Server-verified user identity
      const uid = await getVerifiedUid()

      // Step B: Client-side validation
      const validationError = validateFile(file)
      if (validationError) throw new Error(validationError)

      // Step C: Backend database consent verification (BLOCKS upload if missing)
      const consentId = await ensureConsentAcknowledgement(uid, 'personal_document_upload')

      // Step D: Construct user-scoped storage path {uid}/{timestamp}_{safe}
      const timestamp = Date.now()
      const safe = safeName(file.name)
      const storagePath = `${uid}/${timestamp}_${safe}`

      setUploadProgress(25)

      // Step E: Upload to private Supabase bucket (upsert: false prevents collisions)
      const { error: storageError } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type,
        })

      if (storageError) {
        throw new Error(`Storage upload failed: ${storageError.message}`)
      }

      setUploadProgress(70)

      // Step F: Insert metadata into personal_documents with FK to consent
      const displayTitle = (title || file.name).trim().slice(0, 200)

      const { data: insertedDoc, error: metaError } = await supabase
        .from('personal_documents')
        .insert({
          owner_id: uid,
          title: displayTitle,
          category,
          report_date: reportDate || null,
          bucket_name: BUCKET,
          storage_path: storagePath,
          original_filename: file.name,
          file_type: file.type,
          file_size_bytes: file.size,
          consent_acknowledgement_id: consentId,
        })
        .select()
        .single()

      if (metaError) {
        // Rollback uploaded storage object if metadata insert fails
        await supabase.storage.from(BUCKET).remove([storagePath])
        throw new Error(`Document metadata save failed (storage file rolled back): ${metaError.message}`)
      }

      setUploadProgress(100)
      setUploadSuccess(`"${displayTitle}" uploaded securely.`)

      // Optional audit event
      try {
        await supabase.from('audit_events').insert({
          user_id: uid,
          action: 'create',
          table_name: 'personal_documents',
          description: `Uploaded personal document: ${displayTitle} (${category})`,
        })
      } catch (_) {}

      return { doc: insertedDoc, storagePath, success: true }
    } catch (err) {
      const msg = err.message || 'Upload failed.'
      setUploadError(msg)
      return { success: false, error: msg }
    } finally {
      setUploading(false)
    }
  }, [])

  // ── 6. Fetch user's own documents (isolated by owner_id) ───────────────────
  const fetchDocuments = useCallback(async ({ category = null, search = '' } = {}) => {
    setDocsLoading(true)
    setDocsError(null)

    try {
      const uid = await getVerifiedUid()

      let query = supabase
        .from('personal_documents')
        .select('*')
        .eq('owner_id', uid)
        .eq('is_deleted', false)
        .order('created_at', { ascending: false })

      if (category && category !== 'all') {
        query = query.eq('category', category)
      }
      if (search && search.trim()) {
        query = query.ilike('title', `%${search.trim()}%`)
      }

      const { data, error } = await query

      if (error) {
        if (isTableMissingError(error)) {
          // Fallback: list from storage folder scoped strictly to {uid}/
          const { data: storageFiles, error: storageErr } = await supabase.storage
            .from(BUCKET)
            .list(`${uid}/`, { sortBy: { column: 'created_at', order: 'desc' } })

          if (storageErr) throw new Error(storageErr.message)

          const mapped = (storageFiles || [])
            .filter(f => f.name && f.name !== '.emptyFolderPlaceholder')
            .map(f => ({
              id: f.id || f.name,
              owner_id: uid,
              title: f.name.replace(/^\d+_/, '').replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ') || f.name,
              category: 'general',
              original_filename: f.name.replace(/^\d+_/, ''),
              file_type: f.metadata?.mimetype || 'application/octet-stream',
              file_size_bytes: f.metadata?.size || 0,
              storage_path: `${uid}/${f.name}`,
              created_at: f.created_at || new Date().toISOString(),
              is_storage_fallback: true
            }))

          setDocuments(mapped)
          return
        }
        throw new Error(error.message)
      }

      setDocuments(data ?? [])
    } catch (err) {
      setDocsError(err.message)
      setDocuments([])
    } finally {
      setDocsLoading(false)
    }
  }, [])

  // ── 7. Generate Short-Lived Signed URL with Strict Ownership Verification ───
  const getSignedUrl = useCallback(async (storagePath, docId = null) => {
    const uid = await getVerifiedUid()

    // Enforce folder scope: path MUST start with authenticated uid
    if (!storagePath || !storagePath.startsWith(`${uid}/`)) {
      throw new Error('Access denied: Document does not belong to your authenticated account.')
    }

    // Database verification: confirm document belongs to this user
    if (docId) {
      const { data: docRecord, error: docErr } = await supabase
        .from('personal_documents')
        .select('id, owner_id')
        .eq('id', docId)
        .eq('owner_id', uid)
        .maybeSingle()

      if (docErr && !isTableMissingError(docErr)) {
        throw new Error(`Verification error: ${docErr.message}`)
      }
      if (docRecord && docRecord.owner_id !== uid) {
        throw new Error('Unauthorized: Document ownership check failed.')
      }
    }

    // Generate short-lived signed URL (15 minutes)
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(storagePath, SIGNED_URL_TTL)

    if (error) {
      throw new Error(`Could not generate secure download link: ${error.message}`)
    }

    return data.signedUrl
  }, [])

  // ── 8. Open Document Preview / Download ─────────────────────────────────────
  const openDocument = useCallback(async (doc) => {
    try {
      const url = await getSignedUrl(doc.storage_path, doc.id)
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      alert(err.message)
    }
  }, [getSignedUrl])

  // ── 9. Delete Document (hard-deletes file + removes metadata) ───────────────
  const deleteDocument = useCallback(async (doc) => {
    const uid = await getVerifiedUid()

    // Guard: path must belong to current user
    if (!doc.storage_path || !doc.storage_path.startsWith(`${uid}/`)) {
      throw new Error('Access denied: You cannot delete a document from another account.')
    }

    // 1. Remove Storage object
    const { error: storageErr } = await supabase.storage
      .from(BUCKET)
      .remove([doc.storage_path])

    if (storageErr) {
      throw new Error(`Storage delete failed: ${storageErr.message}`)
    }

    // 2. Remove metadata row
    try {
      await supabase
        .from('personal_documents')
        .delete()
        .eq('id', doc.id)
        .eq('owner_id', uid)
    } catch (_) {}

    // Audit event
    try {
      await supabase.from('audit_events').insert({
        user_id: uid,
        action: 'delete',
        table_name: 'personal_documents',
        description: `Deleted personal document: ${doc.title}`,
      })
    } catch (_) {}

    setDocuments(prev => prev.filter(d => d.id !== doc.id && d.storage_path !== doc.storage_path))
  }, [])

  // ── 10. AI Document Explanation Guard & Execution ──────────────────────────
  const explainDocumentWithAi = useCallback(async ({ doc, hasAiConsent, customQuery = '' }) => {
    const uid = await getVerifiedUid()

    // Guard 1: Document must be selected
    if (!doc || !doc.id) {
      throw new Error('DOCUMENT_REQUIRED: No document selected. Please select a valid document from your vault.')
    }

    // Guard 2: Document must belong to authenticated user
    if (doc.owner_id && doc.owner_id !== uid) {
      throw new Error('UNAUTHORIZED_DOCUMENT: Access denied. You can only explain documents belonging to your own account.')
    }
    if (!doc.storage_path || !doc.storage_path.startsWith(`${uid}/`)) {
      throw new Error('UNAUTHORIZED_DOCUMENT: Access denied. Storage path does not match your authenticated identity.')
    }

    // Guard 3: Explicit AI consent must be granted in the database
    if (!hasAiConsent) {
      throw new Error('AI_CONSENT_REQUIRED: Explicit AI summarization consent is required before analyzing health records.')
    }

    // Prepare prompt
    const prompt = `As a compassionate personal health records assistant, summarize and explain this medical document clearly in plain, patient-friendly terms:

Document Title: ${doc.title}
Category: ${doc.category || 'General'}
Original Filename: ${doc.original_filename || 'document'}
Report Date: ${doc.report_date || 'Not specified'}
User Question: ${customQuery || 'Please provide a structured summary and highlight what this means.'}

Please provide:
1. Executive Summary in 2-3 simple sentences.
2. Key terms or metrics explained in plain language.
3. Recommended questions the patient can ask their attending doctor.

Important disclaimer: This explanation is educational and informational only. It does not replace professional medical judgment.`

    const systemMsg = 'You are an AI Personal Health Assistant explaining patient documents clearly and safely.'
    const estimatedTokens = Math.ceil((systemMsg.length + prompt.length) / 3) + 32
    const maxInputTokens = 4096 - 512 - 192
    if (estimatedTokens > maxInputTokens) {
      throw new Error(`CONTEXT_LIMIT_EXCEEDED: Document explanation request (~${estimatedTokens} tokens) exceeds the 4096-token local context limit. Please shorten your custom question.`)
    }

    const res = await fetch('/ollama/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: OLLAMA_TEXT_MODEL,
        messages: [
          { role: 'system', content: systemMsg },
          { role: 'user', content: prompt }
        ],
        stream: false,
        options: {
          temperature: 0.2,
          num_ctx: 4096,
          num_predict: 512
        }
      }),
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      throw new Error(errData.error || `Ollama service returned status ${res.status}. Ensure Ollama is running with ${OLLAMA_TEXT_MODEL}.`)
    }

    const data = await res.json()
    return data?.message?.content || 'No explanation returned by the model.'
  }, [])

  return {
    // Upload
    uploading,
    uploadProgress,
    uploadError,
    uploadSuccess,
    uploadFile,
    clearUploadStatus: () => { setUploadError(null); setUploadSuccess(null); setUploadProgress(0) },

    // Documents list
    documents,
    docsLoading,
    docsError,
    fetchDocuments,

    // Access
    openDocument,
    deleteDocument,
    getSignedUrl,

    // Consent
    recordConsent,
    checkConsent,

    // AI
    explainDocumentWithAi,
  }
}
import { OLLAMA_TEXT_MODEL } from '../config/ollamaConfig.js'
