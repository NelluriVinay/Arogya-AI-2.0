-- =====================================================
-- AROGYA 2.0 — Migration 005
-- Google (Gmail) Auth, User Profiles, AI Chatbot History,
-- and Private Medical Reports Vault (medical-reports bucket)
-- Run this in: Supabase Dashboard -> SQL Editor -> New Query
-- =====================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =====================================================
-- 1. TABLE: user_profiles (synced with auth.users, no duplicates)
-- =====================================================
CREATE TABLE IF NOT EXISTS public.user_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    full_name TEXT,
    avatar_url TEXT,
    auth_provider TEXT DEFAULT 'email',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_profiles
    ADD COLUMN IF NOT EXISTS auth_provider TEXT DEFAULT 'email';

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own user_profile" ON public.user_profiles;
CREATE POLICY "Users can view own user_profile" ON public.user_profiles
    FOR SELECT TO authenticated
    USING (id = auth.uid());

DROP POLICY IF EXISTS "Users can insert own user_profile" ON public.user_profiles;
CREATE POLICY "Users can insert own user_profile" ON public.user_profiles
    FOR INSERT TO authenticated
    WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "Users can update own user_profile" ON public.user_profiles;
CREATE POLICY "Users can update own user_profile" ON public.user_profiles
    FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "Users can delete own user_profile" ON public.user_profiles;
CREATE POLICY "Users can delete own user_profile" ON public.user_profiles
    FOR DELETE TO authenticated
    USING (id = auth.uid());

-- Sync Google/OAuth metadata cleanly into BOTH user_profiles and profiles (for HMS compatibility)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_full_name TEXT;
    v_avatar_url TEXT;
    v_role TEXT;
    v_provider TEXT;
BEGIN
    v_full_name := COALESCE(
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'name',
        split_part(NEW.email, '@', 1)
    );
    v_avatar_url := COALESCE(
        NEW.raw_user_meta_data->>'avatar_url',
        NEW.raw_user_meta_data->>'picture'
    );
    v_role := COALESCE(NEW.raw_user_meta_data->>'role', 'patient');
    v_provider := COALESCE(NEW.raw_app_meta_data->>'provider', 'email');

    INSERT INTO public.user_profiles (id, email, full_name, avatar_url, auth_provider)
    VALUES (NEW.id, NEW.email, v_full_name, v_avatar_url, v_provider)
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        full_name = COALESCE(EXCLUDED.full_name, public.user_profiles.full_name),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.user_profiles.avatar_url),
        auth_provider = COALESCE(EXCLUDED.auth_provider, public.user_profiles.auth_provider),
        updated_at = NOW();

    INSERT INTO public.profiles (id, email, full_name, role, avatar_url)
    VALUES (NEW.id, NEW.email, v_full_name, v_role, v_avatar_url)
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
        updated_at = NOW();

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT OR UPDATE ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- =====================================================
-- 2. TABLE: chat_conversations
-- =====================================================
CREATE TABLE IF NOT EXISTS public.chat_conversations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'New Conversation',
    language TEXT NOT NULL DEFAULT 'en',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.chat_conversations
    ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'en';

CREATE INDEX IF NOT EXISTS idx_chat_conversations_user_updated
    ON public.chat_conversations(user_id, updated_at DESC);

ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own chat conversations" ON public.chat_conversations;
CREATE POLICY "Users manage own chat conversations" ON public.chat_conversations
    FOR ALL TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

-- =====================================================
-- 3. TABLE: chat_messages (non-destructive upgrade from 001_init)
-- =====================================================
CREATE TABLE IF NOT EXISTS public.chat_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID REFERENCES public.chat_conversations(id) ON DELETE CASCADE,
    session_id UUID REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    sources JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade existing 001_init chat_messages table if already present
ALTER TABLE public.chat_messages
    ALTER COLUMN session_id DROP NOT NULL;

ALTER TABLE public.chat_messages
    ADD COLUMN IF NOT EXISTS conversation_id UUID REFERENCES public.chat_conversations(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'en';

CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation_created
    ON public.chat_messages(conversation_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_chat_messages_user
    ON public.chat_messages(user_id);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own chat messages" ON public.chat_messages;
CREATE POLICY "Users manage own chat messages" ON public.chat_messages
    FOR ALL TO authenticated
    USING (
        (
            user_id = auth.uid()
            AND conversation_id IN (
                SELECT id FROM public.chat_conversations WHERE user_id = auth.uid()
            )
        )
        OR (
            session_id IS NOT NULL
            AND session_id IN (
                SELECT id FROM public.chat_sessions WHERE user_id = auth.uid()
            )
        )
    )
    WITH CHECK (
        (
            user_id = auth.uid()
            AND conversation_id IN (
                SELECT id FROM public.chat_conversations WHERE user_id = auth.uid()
            )
        )
        OR (
            session_id IS NOT NULL
            AND session_id IN (
                SELECT id FROM public.chat_sessions WHERE user_id = auth.uid()
            )
        )
    );

-- =====================================================
-- 4. TABLE: medical_reports
-- =====================================================
CREATE TABLE IF NOT EXISTS public.medical_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    report_name TEXT NOT NULL,
    report_type TEXT NOT NULL DEFAULT 'other'
        CHECK (report_type IN ('blood_test', 'ecg', 'xray', 'mri', 'ct_scan', 'other')),
    storage_path TEXT NOT NULL UNIQUE,
    file_size BIGINT NOT NULL,
    file_type TEXT NOT NULL,
    description TEXT,
    report_date DATE,
    ai_summary TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.medical_reports
    ADD COLUMN IF NOT EXISTS description TEXT;

CREATE INDEX IF NOT EXISTS idx_medical_reports_user_created
    ON public.medical_reports(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_medical_reports_user_type
    ON public.medical_reports(user_id, report_type);

ALTER TABLE public.medical_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own medical reports" ON public.medical_reports;
CREATE POLICY "Users can view own medical reports" ON public.medical_reports
    FOR SELECT TO authenticated
    USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can insert own medical reports" ON public.medical_reports;
CREATE POLICY "Users can insert own medical reports" ON public.medical_reports
    FOR INSERT TO authenticated
    WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update own medical reports" ON public.medical_reports;
CREATE POLICY "Users can update own medical reports" ON public.medical_reports
    FOR UPDATE TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can delete own medical reports" ON public.medical_reports;
CREATE POLICY "Users can delete own medical reports" ON public.medical_reports
    FOR DELETE TO authenticated
    USING (user_id = auth.uid());

-- =====================================================
-- 5. PRIVATE STORAGE BUCKET: medical-reports + RLS
-- =====================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'medical-reports',
    'medical-reports',
    false,
    10485760,
    ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
    public = false,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['application/pdf'];

-- Strictly isolate Storage access to {auth.uid()}/... inside medical-reports
DROP POLICY IF EXISTS "Authenticated user can read own medical reports" ON storage.objects;
CREATE POLICY "Authenticated user can read own medical reports"
    ON storage.objects FOR SELECT TO authenticated
    USING (
        bucket_id = 'medical-reports'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

DROP POLICY IF EXISTS "Authenticated user can upload own medical reports" ON storage.objects;
CREATE POLICY "Authenticated user can upload own medical reports"
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'medical-reports'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

DROP POLICY IF EXISTS "Authenticated user can update own medical reports" ON storage.objects;
CREATE POLICY "Authenticated user can update own medical reports"
    ON storage.objects FOR UPDATE TO authenticated
    USING (
        bucket_id = 'medical-reports'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

DROP POLICY IF EXISTS "Authenticated user can delete own medical reports" ON storage.objects;
CREATE POLICY "Authenticated user can delete own medical reports"
    ON storage.objects FOR DELETE TO authenticated
    USING (
        bucket_id = 'medical-reports'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

-- =====================================================
-- 6. CONSENT ACKNOWLEDGEMENTS (Ensure present for Medical Records flow)
-- =====================================================
CREATE TABLE IF NOT EXISTS public.consent_acknowledgements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    policy_version TEXT NOT NULL DEFAULT 'v1',
    context TEXT NOT NULL DEFAULT 'personal_document_upload'
        CHECK (context IN ('personal_document_upload', 'ai_summarization', 'doctor_share', 'general')),
    sections_acknowledged TEXT[],
    acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, policy_version, context)
);

ALTER TABLE public.consent_acknowledgements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own acknowledgements" ON public.consent_acknowledgements;
CREATE POLICY "Users manage own acknowledgements" ON public.consent_acknowledgements
    FOR ALL TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

-- =====================================================
-- 7. UPDATED_AT TRIGGERS
-- =====================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_user_profiles_updated_at ON public.user_profiles;
CREATE TRIGGER trg_user_profiles_updated_at
    BEFORE UPDATE ON public.user_profiles
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_chat_conversations_updated_at ON public.chat_conversations;
CREATE TRIGGER trg_chat_conversations_updated_at
    BEFORE UPDATE ON public.chat_conversations
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_medical_reports_updated_at ON public.medical_reports;
CREATE TRIGGER trg_medical_reports_updated_at
    BEFORE UPDATE ON public.medical_reports
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
