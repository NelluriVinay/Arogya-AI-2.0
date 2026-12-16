-- =====================================================
-- AROGYA 2.0 — Database Migration 001
-- Run this in: Supabase Dashboard → SQL Editor → New Query
-- =====================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =====================================================
-- TABLE: profiles (linked to auth.users)
-- =====================================================
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'receptionist', 'doctor', 'lab_staff', 'patient'))
        DEFAULT 'patient',
    specialization TEXT,        -- For doctors
    phone TEXT,
    avatar_url TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- TABLE: patients
-- =====================================================
CREATE TABLE IF NOT EXISTS public.patients (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,  -- Optional: if patient has an account
    patient_code TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    date_of_birth DATE,
    gender TEXT CHECK (gender IN ('Male', 'Female', 'Other', 'Prefer not to say')),
    blood_group TEXT CHECK (blood_group IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
    phone TEXT,
    email TEXT,
    address TEXT,
    emergency_contact TEXT,
    allergies TEXT,
    medical_history TEXT,
    registered_by UUID REFERENCES public.profiles(id),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- TABLE: appointments
-- =====================================================
CREATE TABLE IF NOT EXISTS public.appointments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    patient_user_id UUID REFERENCES auth.users(id),  -- For RLS patient access
    doctor_id UUID NOT NULL REFERENCES public.profiles(id),
    appointment_date DATE NOT NULL,
    appointment_time TIME NOT NULL,
    reason TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'scheduled'
        CHECK (status IN ('scheduled', 'completed', 'cancelled', 'pending', 'no-show')),
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- TABLE: medical_records
-- =====================================================
CREATE TABLE IF NOT EXISTS public.medical_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    patient_user_id UUID REFERENCES auth.users(id),
    doctor_id UUID NOT NULL REFERENCES public.profiles(id),
    visit_date DATE NOT NULL,
    chief_complaint TEXT,
    diagnosis TEXT NOT NULL,
    treatment_plan TEXT,
    clinical_notes TEXT,
    vitals TEXT,
    follow_up_date DATE,
    is_confidential BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- TABLE: lab_orders
-- =====================================================
CREATE TABLE IF NOT EXISTS public.lab_orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    doctor_id UUID NOT NULL REFERENCES public.profiles(id),
    test_type TEXT NOT NULL,
    priority TEXT DEFAULT 'routine' CHECK (priority IN ('routine', 'urgent', 'stat')),
    instructions TEXT,
    status TEXT DEFAULT 'pending'
        CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
    assigned_to UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- TABLE: lab_reports
-- =====================================================
CREATE TABLE IF NOT EXISTS public.lab_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    lab_order_id UUID REFERENCES public.lab_orders(id),
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    patient_user_id UUID REFERENCES auth.users(id),
    report_name TEXT NOT NULL,
    test_type TEXT,
    notes TEXT,
    file_path TEXT,             -- Path in private Supabase Storage bucket
    file_type TEXT,
    file_size BIGINT,
    status TEXT DEFAULT 'pending'
        CHECK (status IN ('pending', 'in_progress', 'uploaded', 'reviewed')),
    uploaded_by UUID REFERENCES public.profiles(id),
    reviewed_by UUID REFERENCES public.profiles(id),
    reviewed_at TIMESTAMPTZ,
    ai_summary TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- TABLE: prescriptions
-- =====================================================
CREATE TABLE IF NOT EXISTS public.prescriptions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    patient_user_id UUID REFERENCES auth.users(id),
    doctor_id UUID NOT NULL REFERENCES public.profiles(id),
    visit_record_id UUID REFERENCES public.medical_records(id),
    medications TEXT NOT NULL,
    dosage TEXT,
    frequency TEXT,
    duration TEXT,
    instructions TEXT,
    notes TEXT,
    status TEXT DEFAULT 'draft'
        CHECK (status IN ('draft', 'approved', 'cancelled', 'dispensed')),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- TABLE: chat_sessions
-- =====================================================
CREATE TABLE IF NOT EXISTS public.chat_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT DEFAULT 'New Chat',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- TABLE: chat_messages
-- =====================================================
CREATE TABLE IF NOT EXISTS public.chat_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL,
    sources JSONB,              -- Array of {title, section, url}
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- TABLE: audit_events
-- =====================================================
CREATE TABLE IF NOT EXISTS public.audit_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES auth.users(id),
    action TEXT NOT NULL,       -- create, update, delete, view, login, logout
    table_name TEXT,
    record_id UUID,
    description TEXT,
    ip_address TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- INDEXES
-- =====================================================
CREATE INDEX IF NOT EXISTS idx_patients_patient_code ON public.patients(patient_code);
CREATE INDEX IF NOT EXISTS idx_patients_user_id ON public.patients(user_id);
CREATE INDEX IF NOT EXISTS idx_appointments_date ON public.appointments(appointment_date);
CREATE INDEX IF NOT EXISTS idx_appointments_doctor ON public.appointments(doctor_id);
CREATE INDEX IF NOT EXISTS idx_appointments_patient ON public.appointments(patient_id);
CREATE INDEX IF NOT EXISTS idx_lab_reports_patient ON public.lab_reports(patient_id);
CREATE INDEX IF NOT EXISTS idx_lab_reports_status ON public.lab_reports(status);
CREATE INDEX IF NOT EXISTS idx_medical_records_patient ON public.medical_records(patient_id);
CREATE INDEX IF NOT EXISTS idx_medical_records_doctor ON public.medical_records(doctor_id);
CREATE INDEX IF NOT EXISTS idx_prescriptions_patient ON public.prescriptions(patient_id);
CREATE INDEX IF NOT EXISTS idx_prescriptions_doctor ON public.prescriptions(doctor_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON public.chat_messages(session_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_user ON public.audit_events(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_created ON public.audit_events(created_at);

-- =====================================================
-- ROW LEVEL SECURITY (RLS)
-- =====================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medical_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

-- Helper function: get current user role
CREATE OR REPLACE FUNCTION public.get_current_role()
RETURNS TEXT AS $$
    SELECT role FROM public.profiles WHERE id = auth.uid()
$$ LANGUAGE SQL SECURITY DEFINER STABLE;

-- =====================================================
-- RLS POLICIES: profiles
-- =====================================================
CREATE POLICY "Users can view own profile" ON public.profiles
    FOR SELECT USING (id = auth.uid());

CREATE POLICY "Admins can view all profiles" ON public.profiles
    FOR SELECT USING (get_current_role() = 'admin');

CREATE POLICY "Admins can update profiles" ON public.profiles
    FOR UPDATE USING (get_current_role() = 'admin');

CREATE POLICY "Authenticated users can insert own profile" ON public.profiles
    FOR INSERT WITH CHECK (id = auth.uid());

-- =====================================================
-- RLS POLICIES: patients
-- =====================================================
CREATE POLICY "Admins and receptionists can manage patients" ON public.patients
    FOR ALL USING (get_current_role() IN ('admin', 'receptionist'));

CREATE POLICY "Doctors can view patients" ON public.patients
    FOR SELECT USING (get_current_role() IN ('doctor', 'lab_staff'));

CREATE POLICY "Patients can view own record" ON public.patients
    FOR SELECT USING (user_id = auth.uid());

-- =====================================================
-- RLS POLICIES: appointments
-- =====================================================
CREATE POLICY "Admin and receptionist manage appointments" ON public.appointments
    FOR ALL USING (get_current_role() IN ('admin', 'receptionist'));

CREATE POLICY "Doctors view own appointments" ON public.appointments
    FOR SELECT USING (doctor_id = auth.uid() AND get_current_role() = 'doctor');

CREATE POLICY "Doctors update own appointments" ON public.appointments
    FOR UPDATE USING (doctor_id = auth.uid() AND get_current_role() = 'doctor');

CREATE POLICY "Patients view own appointments" ON public.appointments
    FOR SELECT USING (patient_user_id = auth.uid() AND get_current_role() = 'patient');

-- =====================================================
-- RLS POLICIES: medical_records
-- =====================================================
CREATE POLICY "Admins can manage medical records" ON public.medical_records
    FOR ALL USING (get_current_role() = 'admin');

CREATE POLICY "Doctors manage own records" ON public.medical_records
    FOR ALL USING (doctor_id = auth.uid() AND get_current_role() = 'doctor');

CREATE POLICY "Patients view own non-confidential records" ON public.medical_records
    FOR SELECT USING (
        patient_user_id = auth.uid()
        AND get_current_role() = 'patient'
        AND is_confidential = FALSE
    );

-- =====================================================
-- RLS POLICIES: lab_orders
-- =====================================================
CREATE POLICY "Doctors manage lab orders" ON public.lab_orders
    FOR ALL USING (get_current_role() IN ('admin', 'doctor'));

CREATE POLICY "Lab staff view and update orders" ON public.lab_orders
    FOR SELECT USING (get_current_role() = 'lab_staff');

CREATE POLICY "Lab staff update order status" ON public.lab_orders
    FOR UPDATE USING (get_current_role() = 'lab_staff');

-- =====================================================
-- RLS POLICIES: lab_reports
-- =====================================================
CREATE POLICY "Lab staff can upload reports" ON public.lab_reports
    FOR INSERT WITH CHECK (get_current_role() IN ('lab_staff', 'doctor', 'admin'));

CREATE POLICY "Lab staff can update reports" ON public.lab_reports
    FOR UPDATE USING (get_current_role() IN ('lab_staff', 'admin'));

CREATE POLICY "Doctors and admins view all reports" ON public.lab_reports
    FOR SELECT USING (get_current_role() IN ('admin', 'doctor', 'lab_staff'));

CREATE POLICY "Patients view own reports" ON public.lab_reports
    FOR SELECT USING (patient_user_id = auth.uid() AND get_current_role() = 'patient');

-- =====================================================
-- RLS POLICIES: prescriptions
-- =====================================================
CREATE POLICY "Doctors manage own prescriptions" ON public.prescriptions
    FOR ALL USING (doctor_id = auth.uid() AND get_current_role() = 'doctor');

CREATE POLICY "Admins manage all prescriptions" ON public.prescriptions
    FOR ALL USING (get_current_role() = 'admin');

-- Only approved prescriptions visible to patients
CREATE POLICY "Patients view approved prescriptions" ON public.prescriptions
    FOR SELECT USING (
        patient_user_id = auth.uid()
        AND get_current_role() = 'patient'
        AND status = 'approved'
    );

-- =====================================================
-- RLS POLICIES: chat_sessions + chat_messages
-- =====================================================
CREATE POLICY "Users manage own chat sessions" ON public.chat_sessions
    FOR ALL USING (user_id = auth.uid());

CREATE POLICY "Users manage own chat messages" ON public.chat_messages
    FOR ALL USING (
        session_id IN (SELECT id FROM public.chat_sessions WHERE user_id = auth.uid())
    );

-- =====================================================
-- RLS POLICIES: audit_events
-- =====================================================
CREATE POLICY "Admins view all audit events" ON public.audit_events
    FOR SELECT USING (get_current_role() = 'admin');

CREATE POLICY "Any authenticated user can insert audit events" ON public.audit_events
    FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- =====================================================
-- TRIGGER: auto-create profile on signup
-- =====================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name, role)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
        COALESCE(NEW.raw_user_meta_data->>'role', 'patient')
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- =====================================================
-- DEMO DATA: Seed accounts
-- (Run separately after creating auth accounts in Supabase Dashboard)
-- =====================================================
-- After creating the following auth accounts manually, update their profiles:

-- INSERT INTO public.profiles (id, email, full_name, role, specialization)
-- VALUES
--   ('<admin-auth-uid>', 'admin@arogya.demo', 'Admin User', 'admin', NULL),
--   ('<doctor-auth-uid>', 'doctor@arogya.demo', 'Dr. Priya Sharma', 'doctor', 'General Medicine'),
--   ('<reception-auth-uid>', 'reception@arogya.demo', 'Ravi Kumar', 'receptionist', NULL),
--   ('<lab-auth-uid>', 'lab@arogya.demo', 'Sunita Patel', 'lab_staff', NULL),
--   ('<patient-auth-uid>', 'patient@arogya.demo', 'Amit Singh', 'patient', NULL)
-- ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;
