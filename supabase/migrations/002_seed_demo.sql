-- =====================================================
-- AROGYA 2.0 — Seed Demo Data
-- STEP 1: Run 001_init.sql first
-- STEP 2: Create auth accounts in Supabase Dashboard:
--   admin@arogya.demo / Demo@1234
--   doctor@arogya.demo / Demo@1234
--   reception@arogya.demo / Demo@1234
--   lab@arogya.demo / Demo@1234
--   patient@arogya.demo / Demo@1234
--
-- STEP 3: Run this file AFTER creating the accounts.
-- The profiles will auto-create via trigger with role='patient'.
-- This script updates them to correct roles.
-- =====================================================

-- Update roles for demo accounts (replace UUIDs with actual auth user IDs)
-- You can find IDs in: Supabase Dashboard → Authentication → Users

-- Example: UPDATE public.profiles SET role='admin', full_name='Admin User' WHERE email='admin@arogya.demo';
-- Example: UPDATE public.profiles SET role='doctor', full_name='Dr. Priya Sharma', specialization='General Medicine' WHERE email='doctor@arogya.demo';
-- Example: UPDATE public.profiles SET role='receptionist', full_name='Ravi Kumar' WHERE email='reception@arogya.demo';
-- Example: UPDATE public.profiles SET role='lab_staff', full_name='Sunita Patel' WHERE email='lab@arogya.demo';
-- Example: UPDATE public.profiles SET role='patient', full_name='Amit Singh' WHERE email='patient@arogya.demo';

-- *** COPY AND UNCOMMENT THE LINES ABOVE AFTER CREATING THE AUTH ACCOUNTS ***

-- =====================================================
-- Demo Patients (synthetic data only)
-- =====================================================
INSERT INTO public.patients (patient_code, full_name, date_of_birth, gender, blood_group, phone, email, address, allergies, medical_history)
VALUES
  ('PAT-100001', 'Amit Singh', '1990-04-15', 'Male', 'O+', '+91 98765 43210', 'amit.singh@demo.com', '123 Main Street, Mumbai, MH 400001', 'Penicillin', 'Hypertension (controlled), No major surgeries'),
  ('PAT-100002', 'Priya Mehta', '1985-07-22', 'Female', 'A+', '+91 87654 32109', 'priya.mehta@demo.com', '456 Park Avenue, Pune, MH 411001', 'None', 'Type 2 Diabetes diagnosed 2018, Thyroid disorder'),
  ('PAT-100003', 'Rahul Verma', '2000-12-10', 'Male', 'B+', '+91 76543 21098', 'rahul.verma@demo.com', '789 Garden Road, Bangalore, KA 560001', 'Sulfa drugs, Aspirin', 'Asthma (mild), No hospitalizations'),
  ('PAT-100004', 'Sunita Patel', '1975-03-30', 'Female', 'AB-', '+91 65432 10987', 'sunita.p@demo.com', '321 Lake View, Chennai, TN 600001', 'Latex', 'Hypertension, Hypercholesterolemia'),
  ('PAT-100005', 'Ravi Kumar', '1968-09-05', 'Male', 'O-', '+91 54321 09876', 'ravi.kumar@demo.com', '654 Hill Colony, Hyderabad, TS 500001', 'None', 'Coronary artery disease, CABG surgery 2015')
ON CONFLICT (patient_code) DO NOTHING;

-- =====================================================
-- Demo Appointments (will need real doctor UUIDs)
-- =====================================================
-- INSERT INTO public.appointments (patient_id, doctor_id, appointment_date, appointment_time, reason, status)
-- SELECT p.id, d.id, CURRENT_DATE, '10:00', 'Routine checkup', 'scheduled'
-- FROM public.patients p, public.profiles d
-- WHERE p.patient_code = 'PAT-100001' AND d.email = 'doctor@arogya.demo'
-- LIMIT 1;

-- =====================================================
-- Demo Lab Orders
-- =====================================================
-- INSERT INTO public.lab_orders (patient_id, doctor_id, test_type, priority, status)
-- SELECT p.id, d.id, 'Complete Blood Count (CBC)', 'routine', 'pending'
-- FROM public.patients p, public.profiles d
-- WHERE p.patient_code = 'PAT-100001' AND d.email = 'doctor@arogya.demo';
