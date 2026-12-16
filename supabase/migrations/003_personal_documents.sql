-- =====================================================
-- AROGYA 2.0 — Migration 003
-- Personal Documents & Consent Acknowledgements
-- Run this in: Supabase Dashboard → SQL Editor → New Query
-- =====================================================

-- =====================================================
-- TABLE: personal_documents
-- Stores metadata for files uploaded by patients themselves
-- to their private Storage folder (medical-documents bucket).
-- The actual file bytes live in Storage; this table only
-- stores metadata so we never need to expose permanent URLs.
-- =====================================================
CREATE TABLE IF NOT EXISTS public.personal_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Always the authenticated uploader — never trusted from frontend body
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

    -- Human-readable display title (set by user or derived from filename)
    title TEXT NOT NULL,

    -- Category for filtering
    category TEXT NOT NULL DEFAULT 'general'
        CHECK (category IN (
            'general', 'lab_report', 'prescription', 'radiology',
            'discharge_summary', 'vaccination', 'insurance', 'other'
        )),

    -- Report date optionally provided by user
    report_date DATE,

    -- Storage details — NEVER a public URL
    bucket_name TEXT NOT NULL DEFAULT 'medical-documents',
    storage_path TEXT NOT NULL,  -- e.g. "{owner_id}/{timestamp}_{safe_name}"

    -- File metadata
    original_filename TEXT NOT NULL,
    file_type TEXT NOT NULL,     -- MIME type
    file_size_bytes BIGINT,

    -- Consent reference: which acknowledgement authorised this upload
    consent_acknowledgement_id UUID,  -- FK added below after consent table

    -- Soft delete
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Prevent two rows pointing to the exact same Storage object
    UNIQUE (storage_path)
);

-- =====================================================
-- TABLE: consent_acknowledgements
-- Records when a user explicitly acknowledged the
-- privacy/consent policy before uploading documents.
-- =====================================================
CREATE TABLE IF NOT EXISTS public.consent_acknowledgements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

    -- Which policy version / page was acknowledged
    policy_version TEXT NOT NULL DEFAULT 'v1',

    -- The page/action that triggered the acknowledgement
    context TEXT NOT NULL DEFAULT 'personal_document_upload'
        CHECK (context IN ('personal_document_upload', 'ai_summarization', 'doctor_share', 'general')),

    -- Free-text record of what the user checked
    sections_acknowledged TEXT[],

    acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Prevent duplicate acknowledgements for same user+context+version
    UNIQUE (user_id, policy_version, context)
);

-- Wire the FK now that both tables exist
ALTER TABLE public.personal_documents
    ADD CONSTRAINT fk_consent_acknowledgement
    FOREIGN KEY (consent_acknowledgement_id)
    REFERENCES public.consent_acknowledgements(id)
    ON DELETE SET NULL;

-- =====================================================
-- INDEXES
-- =====================================================
CREATE INDEX IF NOT EXISTS idx_personal_docs_owner
    ON public.personal_documents(owner_id)
    WHERE is_deleted = FALSE;

CREATE INDEX IF NOT EXISTS idx_personal_docs_category
    ON public.personal_documents(owner_id, category)
    WHERE is_deleted = FALSE;

CREATE INDEX IF NOT EXISTS idx_personal_docs_created
    ON public.personal_documents(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_consent_ack_user
    ON public.consent_acknowledgements(user_id);

-- =====================================================
-- ROW LEVEL SECURITY
-- =====================================================
ALTER TABLE public.personal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_acknowledgements ENABLE ROW LEVEL SECURITY;

-- personal_documents: owners only (no other role may bypass)
CREATE POLICY "Owners can insert own documents"
    ON public.personal_documents
    FOR INSERT
    WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Owners can select own documents"
    ON public.personal_documents
    FOR SELECT
    USING (owner_id = auth.uid());

CREATE POLICY "Owners can soft-delete own documents"
    ON public.personal_documents
    FOR UPDATE
    USING (owner_id = auth.uid());

-- Admins can SELECT for audit purposes but CANNOT mutate
CREATE POLICY "Admins can audit all documents"
    ON public.personal_documents
    FOR SELECT
    USING (get_current_role() = 'admin');

-- Hard delete: owner only
CREATE POLICY "Owners can hard-delete own documents"
    ON public.personal_documents
    FOR DELETE
    USING (owner_id = auth.uid());

-- consent_acknowledgements: user-scoped
CREATE POLICY "Users manage own acknowledgements"
    ON public.consent_acknowledgements
    FOR ALL
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

CREATE POLICY "Admins read all acknowledgements"
    ON public.consent_acknowledgements
    FOR SELECT
    USING (get_current_role() = 'admin');

-- =====================================================
-- STORAGE RLS for the medical-documents bucket
-- Run these in Supabase Dashboard → Storage → Policies
-- OR paste directly into SQL Editor
-- =====================================================

-- SELECT (read / list): authenticated owner only
-- Path MUST start with their auth.uid()
CREATE POLICY "Authenticated owner can list own files"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'medical-documents'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

-- INSERT (upload): authenticated owner, correct folder
CREATE POLICY "Authenticated owner can upload to own folder"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'medical-documents'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

-- UPDATE: not needed — we never overwrite (upsert: false)
-- DELETE: owner only
CREATE POLICY "Authenticated owner can delete own files"
    ON storage.objects FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'medical-documents'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

-- =====================================================
-- TRIGGER: auto-update updated_at
-- =====================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_personal_docs_updated_at
    BEFORE UPDATE ON public.personal_documents
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
