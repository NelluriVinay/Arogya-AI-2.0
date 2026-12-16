-- =====================================================
-- AROGYA 2.0 — Migration 004: Complete HMS Workflow & Pharmacy
-- Run in Supabase SQL Editor to support the 6-role hospital workflow
-- =====================================================

-- 1. Extend profiles role check to support 'pharmacist'
DO $$
BEGIN
    ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check 
        CHECK (role IN ('admin', 'receptionist', 'doctor', 'lab_staff', 'patient', 'pharmacist'));
EXCEPTION
    WHEN OTHERS THEN NULL;
END $$;

-- 2. Extend appointments status to include in-progress, checked-in
DO $$
BEGIN
    ALTER TABLE public.appointments DROP CONSTRAINT IF EXISTS appointments_status_check;
    ALTER TABLE public.appointments ADD CONSTRAINT appointments_status_check
        CHECK (status IN ('scheduled', 'checked-in', 'in-progress', 'completed', 'cancelled', 'pending', 'no-show'));
EXCEPTION
    WHEN OTHERS THEN NULL;
END $$;

-- 3. Extend lab_orders status to support the complete workflow state machine
DO $$
BEGIN
    ALTER TABLE public.lab_orders DROP CONSTRAINT IF EXISTS lab_orders_status_check;
    ALTER TABLE public.lab_orders ADD CONSTRAINT lab_orders_status_check
        CHECK (status IN ('ordered', 'sample_collected', 'in_progress', 'completed', 'reviewed', 'released', 'cancelled', 'pending'));
EXCEPTION
    WHEN OTHERS THEN NULL;
END $$;

-- Add specimen, order_number, and results_summary to lab_orders if not present
ALTER TABLE public.lab_orders ADD COLUMN IF NOT EXISTS order_number TEXT;
ALTER TABLE public.lab_orders ADD COLUMN IF NOT EXISTS specimen TEXT DEFAULT 'Blood';
ALTER TABLE public.lab_orders ADD COLUMN IF NOT EXISTS results_summary TEXT;
ALTER TABLE public.lab_orders ADD COLUMN IF NOT EXISTS doctor_review_notes TEXT;
ALTER TABLE public.lab_orders ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE public.lab_orders ADD COLUMN IF NOT EXISTS released_to_patient BOOLEAN DEFAULT FALSE;
ALTER TABLE public.lab_orders ADD COLUMN IF NOT EXISTS released_at TIMESTAMPTZ;

-- 4. Extend lab_reports with release flag and doctor review
ALTER TABLE public.lab_reports ADD COLUMN IF NOT EXISTS released_to_patient BOOLEAN DEFAULT FALSE;
ALTER TABLE public.lab_reports ADD COLUMN IF NOT EXISTS released_at TIMESTAMPTZ;
ALTER TABLE public.lab_reports ADD COLUMN IF NOT EXISTS results_data JSONB;

-- 5. Extend prescriptions to support pharmacy dispensing and itemization
DO $$
BEGIN
    ALTER TABLE public.prescriptions DROP CONSTRAINT IF EXISTS prescriptions_status_check;
    ALTER TABLE public.prescriptions ADD CONSTRAINT prescriptions_status_check
        CHECK (status IN ('draft', 'approved', 'released', 'dispensed', 'partially_dispensed', 'cancelled'));
EXCEPTION
    WHEN OTHERS THEN NULL;
END $$;

ALTER TABLE public.prescriptions ADD COLUMN IF NOT EXISTS prescription_number TEXT;
ALTER TABLE public.prescriptions ADD COLUMN IF NOT EXISTS dispensing_status TEXT DEFAULT 'pending' 
    CHECK (dispensing_status IN ('pending', 'partially_dispensed', 'dispensed'));
ALTER TABLE public.prescriptions ADD COLUMN IF NOT EXISTS dispensed_at TIMESTAMPTZ;
ALTER TABLE public.prescriptions ADD COLUMN IF NOT EXISTS dispensed_by UUID REFERENCES public.profiles(id);
ALTER TABLE public.prescriptions ADD COLUMN IF NOT EXISTS dispensed_notes TEXT;
ALTER TABLE public.prescriptions ADD COLUMN IF NOT EXISTS items JSONB;

-- 6. TABLE: lab_test_catalogue
CREATE TABLE IF NOT EXISTS public.lab_test_catalogue (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    test_code TEXT UNIQUE NOT NULL,
    test_name TEXT NOT NULL,
    category TEXT NOT NULL,
    specimen TEXT NOT NULL,
    tat_hours INTEGER DEFAULT 24,
    price NUMERIC(10,2) DEFAULT 0.00,
    normal_range TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. TABLE: pharmacy_inventory
CREATE TABLE IF NOT EXISTS public.pharmacy_inventory (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    medicine_code TEXT UNIQUE NOT NULL,
    medicine_name TEXT NOT NULL,
    generic_name TEXT,
    category TEXT NOT NULL,
    dosage_form TEXT NOT NULL, -- Tablet, Capsule, Syrup, Injection, Ointment
    strength TEXT NOT NULL,     -- 500mg, 20mg, 10ml
    unit_price NUMERIC(10,2) DEFAULT 0.00,
    stock_quantity INTEGER NOT NULL DEFAULT 100,
    reorder_level INTEGER NOT NULL DEFAULT 20,
    batch_number TEXT,
    expiry_date DATE,
    supplier TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. TABLE: dispensing_records
CREATE TABLE IF NOT EXISTS public.dispensing_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    prescription_id UUID NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    pharmacist_id UUID REFERENCES public.profiles(id),
    status TEXT NOT NULL DEFAULT 'dispensed' CHECK (status IN ('dispensed', 'partially_dispensed')),
    items_dispensed JSONB NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. TABLE: notifications
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    recipient_role TEXT, -- 'admin', 'doctor', 'receptionist', 'lab_staff', 'pharmacist', 'patient'
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT DEFAULT 'info', -- 'info', 'success', 'warning', 'urgent'
    link TEXT,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. INDEXES
CREATE INDEX IF NOT EXISTS idx_lab_orders_patient ON public.lab_orders(patient_id);
CREATE INDEX IF NOT EXISTS idx_lab_orders_status ON public.lab_orders(status);
CREATE INDEX IF NOT EXISTS idx_prescriptions_dispensing ON public.prescriptions(dispensing_status);
CREATE INDEX IF NOT EXISTS idx_pharmacy_inventory_stock ON public.pharmacy_inventory(stock_quantity);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_role ON public.notifications(recipient_role);

-- 11. ROW LEVEL SECURITY (RLS)
ALTER TABLE public.lab_test_catalogue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pharmacy_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispensing_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Catalogue: viewable by all authenticated users; managed by admin and lab_staff
CREATE POLICY "Anyone authenticated can view test catalogue" ON public.lab_test_catalogue
    FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Admin and lab manage test catalogue" ON public.lab_test_catalogue
    FOR ALL USING (get_current_role() IN ('admin', 'lab_staff'));

-- Pharmacy Inventory: viewable by doctors, pharmacists, admin
CREATE POLICY "View pharmacy inventory" ON public.pharmacy_inventory
    FOR SELECT USING (get_current_role() IN ('admin', 'doctor', 'pharmacist'));

CREATE POLICY "Pharmacists and admin manage inventory" ON public.pharmacy_inventory
    FOR ALL USING (get_current_role() IN ('admin', 'pharmacist'));

-- Dispensing Records: viewable by admin, pharmacist, doctor, patient
CREATE POLICY "View dispensing records" ON public.dispensing_records
    FOR SELECT USING (
        get_current_role() IN ('admin', 'pharmacist', 'doctor') OR
        patient_id IN (SELECT id FROM public.patients WHERE user_id = auth.uid())
    );

CREATE POLICY "Pharmacists can insert dispensing records" ON public.dispensing_records
    FOR INSERT WITH CHECK (get_current_role() IN ('admin', 'pharmacist'));

-- Notifications: user can view own or role notifications
CREATE POLICY "Users can view relevant notifications" ON public.notifications
    FOR SELECT USING (
        user_id = auth.uid() OR 
        recipient_role = get_current_role() OR
        get_current_role() = 'admin'
    );

CREATE POLICY "Insert notifications" ON public.notifications
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Update own notifications read status" ON public.notifications
    FOR UPDATE USING (user_id = auth.uid() OR recipient_role = get_current_role());

-- 12. SEED DEFAULT LAB TEST CATALOGUE
INSERT INTO public.lab_test_catalogue (test_code, test_name, category, specimen, tat_hours, price, normal_range)
VALUES
  ('TEST-CBC', 'Complete Blood Count (CBC)', 'Hematology', 'Whole Blood (EDTA)', 6, 350.00, 'Hemoglobin: 13.8-17.2 g/dL (M), WBC: 4,500-11,000 /mcL, Platelets: 150,000-450,000 /mcL'),
  ('TEST-LIPID', 'Lipid Profile', 'Biochemistry', 'Serum (Fasting)', 12, 600.00, 'Cholesterol: <200 mg/dL, HDL: >40 mg/dL, LDL: <100 mg/dL, Triglycerides: <150 mg/dL'),
  ('TEST-HBA1C', 'Glycated Hemoglobin (HbA1c)', 'Biochemistry', 'Whole Blood (EDTA)', 6, 500.00, 'Normal: <5.7%, Pre-diabetic: 5.7-6.4%, Diabetic: >=6.5%'),
  ('TEST-LFT', 'Liver Function Test (LFT)', 'Biochemistry', 'Serum', 12, 750.00, 'SGOT: 8-45 U/L, SGPT: 7-56 U/L, Bilirubin: 0.1-1.2 mg/dL, Alk Phos: 44-147 U/L'),
  ('TEST-KFT', 'Kidney Function Test (KFT/RFT)', 'Biochemistry', 'Serum', 8, 700.00, 'Creatinine: 0.7-1.3 mg/dL, Blood Urea Nitrogen (BUN): 7-20 mg/dL, Uric Acid: 3.5-7.2 mg/dL'),
  ('TEST-THYROID', 'Thyroid Profile (T3, T4, TSH)', 'Endocrinology', 'Serum', 24, 650.00, 'TSH: 0.4-4.0 uIU/mL, Free T4: 0.8-1.8 ng/dL, Total T3: 80-200 ng/dL'),
  ('TEST-URINE', 'Routine Urine Examination', 'Clinical Pathology', 'Midstream Urine', 4, 150.00, 'Color: Pale yellow, Specific Gravity: 1.005-1.030, pH: 5.0-8.0, Protein: Negative, Sugar: Nil'),
  ('TEST-XRAY', 'Digital Chest X-Ray (PA View)', 'Radiology', 'Radiological Imaging', 2, 450.00, 'Lung fields clear, cardiothoracic ratio normal, costophrenic angles sharp')
ON CONFLICT (test_code) DO NOTHING;

-- 13. SEED DEFAULT PHARMACY INVENTORY
INSERT INTO public.pharmacy_inventory (medicine_code, medicine_name, generic_name, category, dosage_form, strength, unit_price, stock_quantity, reorder_level, batch_number, expiry_date, supplier)
VALUES
  ('MED-001', 'Paracetamol 650mg', 'Acetaminophen', 'Analgesic / Antipyretic', 'Tablet', '650mg', 2.50, 450, 50, 'BT-2026-A1', '2028-05-31', 'Arogya Pharma Ltd'),
  ('MED-002', 'Amoxicillin + Clavulanate', 'Amoxicillin 500mg + Clavulanate 125mg', 'Antibiotic', 'Tablet', '625mg', 18.00, 180, 30, 'BT-2026-B2', '2027-11-30', 'Sun Healthcare'),
  ('MED-003', 'Metformin HCl 500mg', 'Metformin Hydrochloride', 'Antidiabetic', 'Tablet', '500mg', 3.20, 320, 40, 'BT-2026-C3', '2028-01-31', 'Cipla Health'),
  ('MED-004', 'Atorvastatin 20mg', 'Atorvastatin Calcium', 'Cardiovascular / Statin', 'Tablet', '20mg', 12.50, 150, 25, 'BT-2026-D4', '2027-09-30', 'Dr Reddy Labs'),
  ('MED-005', 'Cetirizine 10mg', 'Cetirizine Dihydrochloride', 'Antihistamine', 'Tablet', '10mg', 4.00, 280, 35, 'BT-2026-E5', '2028-08-31', 'Zydus Lifesciences'),
  ('MED-006', 'Pantoprazole 40mg', 'Pantoprazole Sodium', 'Gastrointestinal / PPI', 'Tablet', '40mg', 9.00, 220, 30, 'BT-2026-F6', '2028-03-31', 'Alkem Laboratories'),
  ('MED-007', 'Azithromycin 500mg', 'Azithromycin Dihydrate', 'Macrolide Antibiotic', 'Tablet', '500mg', 22.00, 95, 20, 'BT-2026-G7', '2027-12-31', 'Lupin Pharma'),
  ('MED-008', 'Amlodipine 5mg', 'Amlodipine Besylate', 'Antihypertensive', 'Tablet', '5mg', 3.50, 260, 40, 'BT-2026-H8', '2028-06-30', 'Torrent Pharma')
ON CONFLICT (medicine_code) DO NOTHING;
