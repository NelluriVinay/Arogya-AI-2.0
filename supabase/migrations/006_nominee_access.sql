-- =====================================================
-- AROGYA 2.0 — Migration 006
-- Nominee Gmail Authentication & Secure Nominee Access
-- for Medical Reports Vault (medical_reports + medical-reports bucket)
-- Run this in: Supabase Dashboard -> SQL Editor -> New Query
-- =====================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =====================================================
-- 1. TABLE: nominee_invitations
-- =====================================================
CREATE TABLE IF NOT EXISTS public.nominee_invitations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    patient_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    patient_name TEXT,
    patient_email TEXT,
    nominee_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    nominee_email TEXT NOT NULL
        CHECK (nominee_email = lower(trim(nominee_email))),
    nominee_name TEXT NOT NULL,
    invitation_token_hash TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'rejected', 'revoked')),
    expires_at TIMESTAMPTZ NOT NULL,
    accepted_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_nominee_not_self_email CHECK (
        patient_email IS NULL OR lower(trim(nominee_email)) <> lower(trim(patient_email))
    )
);

-- Prevent duplicate active (pending or accepted) invitations for the same patient + nominee email
CREATE UNIQUE INDEX IF NOT EXISTS idx_nominee_invitations_active_unique
    ON public.nominee_invitations(patient_user_id, nominee_email)
    WHERE status IN ('pending', 'accepted');

CREATE INDEX IF NOT EXISTS idx_nominee_invitations_patient
    ON public.nominee_invitations(patient_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_nominee_invitations_nominee_user
    ON public.nominee_invitations(nominee_user_id, status);

CREATE INDEX IF NOT EXISTS idx_nominee_invitations_nominee_email
    ON public.nominee_invitations(nominee_email, status);

ALTER TABLE public.nominee_invitations ENABLE ROW LEVEL SECURITY;

-- Patients can view their own sent invitations
DROP POLICY IF EXISTS "Patients view own nominee invitations" ON public.nominee_invitations;
CREATE POLICY "Patients view own nominee invitations" ON public.nominee_invitations
    FOR SELECT TO authenticated
    USING (patient_user_id = auth.uid());

-- Patients can create invitations only for themselves and never with their own JWT email
DROP POLICY IF EXISTS "Patients create own nominee invitations" ON public.nominee_invitations;
CREATE POLICY "Patients create own nominee invitations" ON public.nominee_invitations
    FOR INSERT TO authenticated
    WITH CHECK (
        patient_user_id = auth.uid()
        AND lower(trim(nominee_email)) <> lower(trim(COALESCE(auth.jwt()->>'email', '')))
    );

-- Patients can update (revoke / resend) only their own invitations
DROP POLICY IF EXISTS "Patients update own nominee invitations" ON public.nominee_invitations;
CREATE POLICY "Patients update own nominee invitations" ON public.nominee_invitations
    FOR UPDATE TO authenticated
    USING (patient_user_id = auth.uid())
    WITH CHECK (patient_user_id = auth.uid());

-- Nominees can view only invitations addressed to their verified Gmail or linked Supabase user ID
-- Acceptance/Rejection itself MUST happen via SECURITY DEFINER RPC below so nominees cannot forge status/email
DROP POLICY IF EXISTS "Nominees view matching invitations" ON public.nominee_invitations;
CREATE POLICY "Nominees view matching invitations" ON public.nominee_invitations
    FOR SELECT TO authenticated
    USING (
        nominee_user_id = auth.uid()
        OR lower(trim(nominee_email)) = lower(trim(COALESCE(auth.jwt()->>'email', '')))
    );

-- =====================================================
-- 2. TABLE: report_shares
-- =====================================================
CREATE TABLE IF NOT EXISTS public.report_shares (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    patient_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nominee_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    invitation_id UUID NOT NULL REFERENCES public.nominee_invitations(id) ON DELETE CASCADE,
    medical_report_id UUID NOT NULL REFERENCES public.medical_reports(id) ON DELETE CASCADE,
    can_view BOOLEAN NOT NULL DEFAULT TRUE,
    can_download BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ,
    CONSTRAINT chk_share_distinct_users CHECK (patient_user_id <> nominee_user_id),
    UNIQUE (medical_report_id, nominee_user_id)
);

CREATE INDEX IF NOT EXISTS idx_report_shares_patient
    ON public.report_shares(patient_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_report_shares_nominee
    ON public.report_shares(nominee_user_id, revoked_at);

CREATE INDEX IF NOT EXISTS idx_report_shares_report
    ON public.report_shares(medical_report_id);

ALTER TABLE public.report_shares ENABLE ROW LEVEL SECURITY;

-- Patients can view their own report shares
DROP POLICY IF EXISTS "Patients view own report shares" ON public.report_shares;
CREATE POLICY "Patients view own report shares" ON public.report_shares
    FOR SELECT TO authenticated
    USING (patient_user_id = auth.uid());

-- Patients can create shares ONLY for their own reports and accepted nominees
DROP POLICY IF EXISTS "Patients create own report shares" ON public.report_shares;
CREATE POLICY "Patients create own report shares" ON public.report_shares
    FOR INSERT TO authenticated
    WITH CHECK (
        patient_user_id = auth.uid()
        AND EXISTS (
            SELECT 1 FROM public.medical_reports mr
            WHERE mr.id = medical_report_id
              AND mr.user_id = auth.uid()
        )
        AND EXISTS (
            SELECT 1 FROM public.nominee_invitations ni
            WHERE ni.id = invitation_id
              AND ni.patient_user_id = auth.uid()
              AND ni.nominee_user_id = report_shares.nominee_user_id
              AND ni.status = 'accepted'
              AND ni.revoked_at IS NULL
        )
    );

-- Patients can update permissions or revoke their own report shares
DROP POLICY IF EXISTS "Patients update own report shares" ON public.report_shares;
CREATE POLICY "Patients update own report shares" ON public.report_shares
    FOR UPDATE TO authenticated
    USING (patient_user_id = auth.uid())
    WITH CHECK (patient_user_id = auth.uid());

-- Patients can delete their own report shares
DROP POLICY IF EXISTS "Patients delete own report shares" ON public.report_shares;
CREATE POLICY "Patients delete own report shares" ON public.report_shares
    FOR DELETE TO authenticated
    USING (patient_user_id = auth.uid());

-- Nominees can view ONLY active, unrevoked report shares linked to an accepted invitation
-- Nominees have ZERO INSERT/UPDATE/DELETE policies, preventing permission escalation
DROP POLICY IF EXISTS "Nominees view active report shares" ON public.report_shares;
CREATE POLICY "Nominees view active report shares" ON public.report_shares
    FOR SELECT TO authenticated
    USING (
        nominee_user_id = auth.uid()
        AND revoked_at IS NULL
        AND can_view = TRUE
        AND EXISTS (
            SELECT 1 FROM public.nominee_invitations ni
            WHERE ni.id = report_shares.invitation_id
              AND ni.status = 'accepted'
              AND ni.revoked_at IS NULL
              AND ni.nominee_user_id = auth.uid()
        )
    );

-- =====================================================
-- 3. TABLE: nominee_audit_logs
-- =====================================================
CREATE TABLE IF NOT EXISTS public.nominee_audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    patient_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nominee_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    invitation_id UUID REFERENCES public.nominee_invitations(id) ON DELETE SET NULL,
    report_share_id UUID REFERENCES public.report_shares(id) ON DELETE SET NULL,
    medical_report_id UUID REFERENCES public.medical_reports(id) ON DELETE SET NULL,
    actor_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    action TEXT NOT NULL CHECK (
        action IN (
            'invite_created',
            'invite_resent',
            'invite_accepted',
            'invite_rejected',
            'invite_revoked',
            'share_granted',
            'share_updated',
            'share_revoked',
            'report_viewed',
            'report_downloaded'
        )
    ),
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_nominee_audit_patient_created
    ON public.nominee_audit_logs(patient_user_id, created_at DESC);

ALTER TABLE public.nominee_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Patients and involved nominees view audit logs" ON public.nominee_audit_logs;
CREATE POLICY "Patients and involved nominees view audit logs" ON public.nominee_audit_logs
    FOR SELECT TO authenticated
    USING (
        patient_user_id = auth.uid()
        OR nominee_user_id = auth.uid()
        OR actor_user_id = auth.uid()
    );

DROP POLICY IF EXISTS "Authenticated users insert own audit actions" ON public.nominee_audit_logs;
CREATE POLICY "Authenticated users insert own audit actions" ON public.nominee_audit_logs
    FOR INSERT TO authenticated
    WITH CHECK (actor_user_id = auth.uid());

-- =====================================================
-- 4. EXTEND medical_reports & storage.objects RLS FOR ACCEPTED NOMINEES
-- (Read-only SELECT for explicitly shared reports; zero write/delete access)
-- =====================================================
DROP POLICY IF EXISTS "Accepted nominees can view explicitly shared reports" ON public.medical_reports;
CREATE POLICY "Accepted nominees can view explicitly shared reports" ON public.medical_reports
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.report_shares rs
            JOIN public.nominee_invitations ni ON ni.id = rs.invitation_id
            WHERE rs.medical_report_id = public.medical_reports.id
              AND rs.nominee_user_id = auth.uid()
              AND rs.can_view = TRUE
              AND rs.revoked_at IS NULL
              AND ni.status = 'accepted'
              AND ni.revoked_at IS NULL
              AND ni.nominee_user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Accepted nominees can read explicitly shared storage files" ON storage.objects;
CREATE POLICY "Accepted nominees can read explicitly shared storage files" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'medical-reports'
        AND EXISTS (
            SELECT 1
            FROM public.medical_reports mr
            JOIN public.report_shares rs ON rs.medical_report_id = mr.id
            JOIN public.nominee_invitations ni ON ni.id = rs.invitation_id
            WHERE mr.storage_path = storage.objects.name
              AND rs.nominee_user_id = auth.uid()
              AND rs.can_view = TRUE
              AND rs.revoked_at IS NULL
              AND ni.status = 'accepted'
              AND ni.revoked_at IS NULL
              AND ni.nominee_user_id = auth.uid()
        )
    );

-- =====================================================
-- 5. SECURITY DEFINER RPCs FOR TOKEN VALIDATION & ACCEPTANCE
-- (Prevents email spoofing, expired/revoked bypass, and privilege escalation)
-- =====================================================
CREATE OR REPLACE FUNCTION public.preview_nominee_invitation(p_token_hash TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_email TEXT := lower(trim(COALESCE(auth.jwt()->>'email', '')));
    v_inv public.nominee_invitations%ROWTYPE;
BEGIN
    IF v_uid IS NULL OR v_email = '' THEN
        RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Authentication required.');
    END IF;

    SELECT * INTO v_inv
    FROM public.nominee_invitations
    WHERE invitation_token_hash = p_token_hash
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Invitation link is invalid or not found.');
    END IF;

    IF v_inv.patient_user_id = v_uid THEN
        RETURN jsonb_build_object('ok', false, 'code', 'SELF_INVITE', 'error', 'You cannot accept your own patient invitation as a nominee.');
    END IF;

    IF lower(trim(v_inv.nominee_email)) <> v_email THEN
        RETURN jsonb_build_object(
            'ok', false,
            'code', 'EMAIL_MISMATCH',
            'error', 'Signed-in Google email does not match the invited nominee email.',
            'invited_email', v_inv.nominee_email,
            'signed_in_email', v_email
        );
    END IF;

    IF v_inv.status = 'revoked' OR v_inv.revoked_at IS NOT NULL THEN
        RETURN jsonb_build_object('ok', false, 'code', 'REVOKED', 'error', 'This invitation has been revoked by the patient.');
    END IF;

    IF v_inv.status = 'rejected' THEN
        RETURN jsonb_build_object('ok', false, 'code', 'REJECTED', 'error', 'This invitation was already rejected.');
    END IF;

    IF v_inv.status = 'pending' AND v_inv.expires_at <= NOW() THEN
        RETURN jsonb_build_object('ok', false, 'code', 'EXPIRED', 'error', 'This invitation has expired. Ask the patient to resend a fresh invitation.');
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'invitation', jsonb_build_object(
            'id', v_inv.id,
            'patient_user_id', v_inv.patient_user_id,
            'patient_name', COALESCE(v_inv.patient_name, v_inv.patient_email, 'Arogya Patient'),
            'patient_email', v_inv.patient_email,
            'nominee_name', v_inv.nominee_name,
            'nominee_email', v_inv.nominee_email,
            'status', v_inv.status,
            'expires_at', v_inv.expires_at,
            'accepted_at', v_inv.accepted_at,
            'created_at', v_inv.created_at
        )
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_to_nominee_invitation(p_token_hash TEXT, p_decision TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_email TEXT := lower(trim(COALESCE(auth.jwt()->>'email', '')));
    v_inv public.nominee_invitations%ROWTYPE;
    v_action TEXT;
BEGIN
    IF v_uid IS NULL OR v_email = '' THEN
        RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Please sign in with Google before responding.');
    END IF;

    IF p_decision NOT IN ('accept', 'reject') THEN
        RETURN jsonb_build_object('ok', false, 'code', 'INVALID_DECISION', 'error', 'Decision must be accept or reject.');
    END IF;

    SELECT * INTO v_inv
    FROM public.nominee_invitations
    WHERE invitation_token_hash = p_token_hash
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Invitation link is invalid or not found.');
    END IF;

    IF v_inv.patient_user_id = v_uid THEN
        RETURN jsonb_build_object('ok', false, 'code', 'SELF_INVITE', 'error', 'Patient cannot act as their own nominee.');
    END IF;

    IF lower(trim(v_inv.nominee_email)) <> v_email THEN
        RETURN jsonb_build_object(
            'ok', false,
            'code', 'EMAIL_MISMATCH',
            'error', 'Authenticated Google account email does not match the invited email.',
            'invited_email', v_inv.nominee_email,
            'signed_in_email', v_email
        );
    END IF;

    IF v_inv.status = 'revoked' OR v_inv.revoked_at IS NOT NULL THEN
        RETURN jsonb_build_object('ok', false, 'code', 'REVOKED', 'error', 'This invitation was revoked by the patient.');
    END IF;

    IF v_inv.status <> 'pending' THEN
        RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_PROCESSED', 'error', format('Invitation has already been %s.', v_inv.status));
    END IF;

    IF v_inv.expires_at <= NOW() THEN
        RETURN jsonb_build_object('ok', false, 'code', 'EXPIRED', 'error', 'This invitation has expired.');
    END IF;

    IF p_decision = 'accept' THEN
        UPDATE public.nominee_invitations
        SET status = 'accepted',
            nominee_user_id = v_uid,
            accepted_at = NOW(),
            updated_at = NOW()
        WHERE id = v_inv.id;
        v_action := 'invite_accepted';
    ELSE
        UPDATE public.nominee_invitations
        SET status = 'rejected',
            nominee_user_id = v_uid,
            updated_at = NOW()
        WHERE id = v_inv.id;
        v_action := 'invite_rejected';
    END IF;

    INSERT INTO public.nominee_audit_logs (
        patient_user_id,
        nominee_user_id,
        invitation_id,
        actor_user_id,
        action,
        details
    ) VALUES (
        v_inv.patient_user_id,
        v_uid,
        v_inv.id,
        v_uid,
        v_action,
        jsonb_build_object('nominee_email', v_email)
    );

    RETURN jsonb_build_object(
        'ok', true,
        'status', CASE WHEN p_decision = 'accept' THEN 'accepted' ELSE 'rejected' END,
        'invitation_id', v_inv.id,
        'patient_name', COALESCE(v_inv.patient_name, v_inv.patient_email, 'Arogya Patient')
    );
END;
$$;

-- =====================================================
-- 6. UPDATED_AT TRIGGERS
-- =====================================================
DROP TRIGGER IF EXISTS trg_nominee_invitations_updated_at ON public.nominee_invitations;
CREATE TRIGGER trg_nominee_invitations_updated_at
    BEFORE UPDATE ON public.nominee_invitations
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_report_shares_updated_at ON public.report_shares;
CREATE TRIGGER trg_report_shares_updated_at
    BEFORE UPDATE ON public.report_shares
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
