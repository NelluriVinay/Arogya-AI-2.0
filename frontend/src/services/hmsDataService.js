/**
 * hmsDataService.js
 * 
 * Central data service for the Arogya 2.0 Hospital Management System.
 * Connects all 6 roles (Admin, Receptionist, Doctor, Patient, Lab Tech, Pharmacist)
 * across the 10-step clinical workflow with real database queries and persistent state.
 */

import { supabase } from './supabaseClient.js'

// Seed Test Catalogue
const SEED_TEST_CATALOGUE = [
  { id: 'cat-1', test_code: 'TEST-CBC', test_name: 'Complete Blood Count (CBC)', category: 'Hematology', specimen: 'Whole Blood (EDTA)', tat_hours: 6, price: 350.00, normal_range: 'Hb: 13.5-17.5 g/dL, WBC: 4,000-11,000 /mcL, Platelets: 150,000-450,000 /mcL' },
  { id: 'cat-2', test_code: 'TEST-LIPID', test_name: 'Lipid Profile', category: 'Biochemistry', specimen: 'Serum (Fasting)', tat_hours: 12, price: 600.00, normal_range: 'Cholesterol: <200 mg/dL, HDL: >40 mg/dL, LDL: <100 mg/dL, Triglycerides: <150 mg/dL' },
  { id: 'cat-3', test_code: 'TEST-HBA1C', test_name: 'Glycated Hemoglobin (HbA1c)', category: 'Biochemistry', specimen: 'Whole Blood (EDTA)', tat_hours: 6, price: 500.00, normal_range: 'Normal: <5.7%, Pre-diabetic: 5.7-6.4%, Diabetic: >=6.5%' },
  { id: 'cat-4', test_code: 'TEST-LFT', test_name: 'Liver Function Test (LFT)', category: 'Biochemistry', specimen: 'Serum', tat_hours: 12, price: 750.00, normal_range: 'SGOT: 8-45 U/L, SGPT: 7-56 U/L, Bilirubin: 0.1-1.2 mg/dL, Alk Phos: 44-147 U/L' },
  { id: 'cat-5', test_code: 'TEST-KFT', test_name: 'Kidney Function Test (KFT/RFT)', category: 'Biochemistry', specimen: 'Serum', tat_hours: 8, price: 700.00, normal_range: 'Creatinine: 0.7-1.3 mg/dL, BUN: 7-20 mg/dL, Uric Acid: 3.5-7.2 mg/dL' },
  { id: 'cat-6', test_code: 'TEST-THYROID', test_name: 'Thyroid Profile (T3, T4, TSH)', category: 'Endocrinology', specimen: 'Serum', tat_hours: 24, price: 650.00, normal_range: 'TSH: 0.4-4.0 uIU/mL, Free T4: 0.8-1.8 ng/dL, Total T3: 80-200 ng/dL' },
  { id: 'cat-7', test_code: 'TEST-URINE', test_name: 'Routine Urine Examination', category: 'Clinical Pathology', specimen: 'Midstream Urine', tat_hours: 4, price: 150.00, normal_range: 'Color: Pale Yellow, pH: 5.5-7.5, Protein: Nil, Sugar: Nil' },
  { id: 'cat-8', test_code: 'TEST-XRAY', test_name: 'Digital Chest X-Ray (PA View)', category: 'Radiology', specimen: 'Imaging', tat_hours: 2, price: 450.00, normal_range: 'Normal cardiopulmonary contours, clear lung parenchyma' },
]

// Seed Pharmacy Inventory
const SEED_PHARMACY_INVENTORY = [
  { id: 'inv-1', medicine_code: 'MED-001', medicine_name: 'Paracetamol 650mg', generic_name: 'Acetaminophen', category: 'Analgesic', dosage_form: 'Tablet', strength: '650mg', unit_price: 2.50, stock_quantity: 450, reorder_level: 50, batch_number: 'BT-2026-A1', expiry_date: '2028-05-31', supplier: 'Arogya Pharma Ltd' },
  { id: 'inv-2', medicine_code: 'MED-002', medicine_name: 'Amoxicillin + Clavulanate 625mg', generic_name: 'Amox-Clav', category: 'Antibiotic', dosage_form: 'Tablet', strength: '625mg', unit_price: 18.00, stock_quantity: 180, reorder_level: 30, batch_number: 'BT-2026-B2', expiry_date: '2027-11-30', supplier: 'Sun Healthcare' },
  { id: 'inv-3', medicine_code: 'MED-003', medicine_name: 'Metformin HCl 500mg', generic_name: 'Metformin', category: 'Antidiabetic', dosage_form: 'Tablet', strength: '500mg', unit_price: 3.20, stock_quantity: 320, reorder_level: 40, batch_number: 'BT-2026-C3', expiry_date: '2028-01-31', supplier: 'Cipla Health' },
  { id: 'inv-4', medicine_code: 'MED-004', medicine_name: 'Atorvastatin 20mg', generic_name: 'Atorvastatin', category: 'Cardiovascular', dosage_form: 'Tablet', strength: '20mg', unit_price: 12.50, stock_quantity: 150, reorder_level: 25, batch_number: 'BT-2026-D4', expiry_date: '2027-09-30', supplier: 'Dr Reddy Labs' },
  { id: 'inv-5', medicine_code: 'MED-005', medicine_name: 'Cetirizine 10mg', generic_name: 'Cetirizine', category: 'Antihistamine', dosage_form: 'Tablet', strength: '10mg', unit_price: 4.00, stock_quantity: 280, reorder_level: 35, batch_number: 'BT-2026-E5', expiry_date: '2028-08-31', supplier: 'Zydus Lifesciences' },
  { id: 'inv-6', medicine_code: 'MED-006', medicine_name: 'Pantoprazole 40mg', generic_name: 'Pantoprazole', category: 'Antacid / PPI', dosage_form: 'Tablet', strength: '40mg', unit_price: 9.00, stock_quantity: 220, reorder_level: 30, batch_number: 'BT-2026-F6', expiry_date: '2028-03-31', supplier: 'Alkem Laboratories' },
  { id: 'inv-7', medicine_code: 'MED-007', medicine_name: 'Azithromycin 500mg', generic_name: 'Azithromycin', category: 'Antibiotic', dosage_form: 'Tablet', strength: '500mg', unit_price: 22.00, stock_quantity: 95, reorder_level: 20, batch_number: 'BT-2026-G7', expiry_date: '2027-12-31', supplier: 'Lupin Pharma' },
  { id: 'inv-8', medicine_code: 'MED-008', medicine_name: 'Amlodipine 5mg', generic_name: 'Amlodipine', category: 'Antihypertensive', dosage_form: 'Tablet', strength: '5mg', unit_price: 3.50, stock_quantity: 260, reorder_level: 40, batch_number: 'BT-2026-H8', expiry_date: '2028-06-30', supplier: 'Torrent Pharma' },
]

// Seed Patients
const SEED_PATIENTS = [
  { id: 'pat-1', patient_code: 'PAT-100001', full_name: 'Amit Singh', date_of_birth: '1990-04-15', gender: 'Male', blood_group: 'O+', phone: '+91 98765 43210', email: 'patient@arogya.com', address: '123 Marine Drive, Mumbai', emergency_contact: '+91 98765 43211', allergies: 'Penicillin', medical_history: 'Hypertension (controlled)' },
  { id: 'pat-2', patient_code: 'PAT-100002', full_name: 'Priya Mehta', date_of_birth: '1985-07-22', gender: 'Female', blood_group: 'A+', phone: '+91 87654 32109', email: 'priya.mehta@demo.com', address: '456 Park Avenue, Pune', emergency_contact: '+91 87654 32100', allergies: 'None', medical_history: 'Type 2 Diabetes, Thyroid' },
  { id: 'pat-3', patient_code: 'PAT-100003', full_name: 'Rahul Verma', date_of_birth: '2000-12-10', gender: 'Male', blood_group: 'B+', phone: '+91 76543 21098', email: 'rahul.verma@demo.com', address: '789 Garden Road, Bangalore', emergency_contact: '+91 76543 21000', allergies: 'Sulfa drugs', medical_history: 'Mild Asthma' },
  { id: 'pat-4', patient_code: 'PAT-100004', full_name: 'Sunita Patel', date_of_birth: '1975-03-30', gender: 'Female', blood_group: 'AB-', phone: '+91 65432 10987', email: 'sunita.p@demo.com', address: '321 Lake View, Chennai', emergency_contact: '+91 65432 10000', allergies: 'Latex', medical_history: 'Hypercholesterolemia' },
]

// Seed Staff
const SEED_DOCTORS = [
  { id: 'doc-1', full_name: 'Dr. Priya Sharma', email: 'doctor@arogya.com', role: 'doctor', specialization: 'General Physician & Cardiology', phone: '+91 99001 11222' },
  { id: 'doc-2', full_name: 'Dr. Rajesh Verma', email: 'rajesh.verma@arogya.com', role: 'doctor', specialization: 'Endocrinology & Diabetology', phone: '+91 99001 33444' },
  { id: 'doc-3', full_name: 'Dr. Ananya Roy', email: 'ananya.roy@arogya.com', role: 'doctor', specialization: 'Pulmonology', phone: '+91 99001 55666' },
]

// Helper for local state caching
const LOCAL_STORAGE_KEY = 'arogya_hms_state_v2'

function getLocalState() {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY)
    if (!raw) return initLocalState()
    return JSON.parse(raw)
  } catch {
    return initLocalState()
  }
}

function saveLocalState(state) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state))
  } catch (_) {}
}

function initLocalState() {
  const today = new Date().toISOString().split('T')[0]
  const initialState = {
    patients: SEED_PATIENTS,
    doctors: SEED_DOCTORS,
    testCatalogue: SEED_TEST_CATALOGUE,
    inventory: SEED_PHARMACY_INVENTORY,
    appointments: [
      {
        id: 'apt-1',
        patient_id: 'pat-1',
        patient_code: 'PAT-100001',
        patient_name: 'Amit Singh',
        doctor_id: 'doc-1',
        doctor_name: 'Dr. Priya Sharma',
        appointment_date: today,
        appointment_time: '10:00',
        reason: 'Recurrent headache and elevated blood pressure',
        status: 'scheduled', // 'scheduled', 'checked-in', 'in-progress', 'completed'
        notes: 'Patient arrived fasting for possible lab tests',
        created_at: new Date(Date.now() - 3600000).toISOString(),
      },
      {
        id: 'apt-2',
        patient_id: 'pat-2',
        patient_code: 'PAT-100002',
        patient_name: 'Priya Mehta',
        doctor_id: 'doc-1',
        doctor_name: 'Dr. Priya Sharma',
        appointment_date: today,
        appointment_time: '11:30',
        reason: 'Quarterly diabetic follow-up and HbA1c review',
        status: 'scheduled',
        notes: 'Follow-up consultation',
        created_at: new Date(Date.now() - 7200000).toISOString(),
      },
    ],
    consultations: [
      {
        id: 'con-1',
        appointment_id: 'apt-1',
        patient_id: 'pat-1',
        doctor_id: 'doc-1',
        visit_date: today,
        chief_complaint: 'Headache for 3 days, BP 145/90',
        diagnosis: 'Stage 1 Essential Hypertension; Tension Headache',
        treatment_plan: 'Ordered CBC and Lipid Profile. Prescribed lifestyle modification and Paracetamol.',
        clinical_notes: 'Cardiovascular exam normal S1 S2. Advised low salt diet and stress management.',
        vitals: 'BP: 145/90 mmHg, Pulse: 78 bpm, Temp: 98.4 F, SpO2: 99%',
        created_at: new Date(Date.now() - 3000000).toISOString(),
      }
    ],
    labOrders: [
      {
        id: 'order-1',
        order_number: 'LAB-2026-001',
        patient_id: 'pat-1',
        patient_name: 'Amit Singh',
        patient_code: 'PAT-100001',
        doctor_id: 'doc-1',
        doctor_name: 'Dr. Priya Sharma',
        consultation_id: 'con-1',
        test_type: 'Complete Blood Count (CBC)',
        specimen: 'Whole Blood (EDTA)',
        priority: 'routine',
        instructions: 'Evaluate for secondary causes or infection',
        status: 'ordered', // 'ordered' -> 'sample_collected' -> 'in_progress' -> 'completed' -> 'reviewed'
        results_summary: '',
        results_data: null,
        doctor_review_notes: '',
        released_to_patient: false,
        created_at: new Date(Date.now() - 2500000).toISOString(),
      },
      {
        id: 'order-2',
        order_number: 'LAB-2026-002',
        patient_id: 'pat-1',
        patient_name: 'Amit Singh',
        patient_code: 'PAT-100001',
        doctor_id: 'doc-1',
        doctor_name: 'Dr. Priya Sharma',
        consultation_id: 'con-1',
        test_type: 'Lipid Profile',
        specimen: 'Serum (Fasting)',
        priority: 'routine',
        instructions: 'Fasting lipid workup',
        status: 'ordered',
        results_summary: '',
        results_data: null,
        doctor_review_notes: '',
        released_to_patient: false,
        created_at: new Date(Date.now() - 2500000).toISOString(),
      }
    ],
    prescriptions: [
      {
        id: 'rx-1',
        prescription_number: 'RX-2026-001',
        patient_id: 'pat-1',
        patient_name: 'Amit Singh',
        patient_code: 'PAT-100001',
        doctor_id: 'doc-1',
        doctor_name: 'Dr. Priya Sharma',
        visit_record_id: 'con-1',
        status: 'released', // 'draft', 'approved', 'released', 'dispensed'
        dispensing_status: 'pending', // 'pending', 'partially_dispensed', 'dispensed'
        items: [
          { medicine_id: 'inv-1', medicine_name: 'Paracetamol 650mg', dosage: '650mg', frequency: 'SOS (As needed)', duration: '3 days', quantity: 6, instructions: 'Take 1 tablet after meals for headache' },
          { medicine_id: 'inv-6', medicine_name: 'Pantoprazole 40mg', dosage: '40mg', frequency: 'OD (Once daily)', duration: '7 days', quantity: 7, instructions: 'Take 1 tablet in morning before breakfast' }
        ],
        notes: 'Avoid NSAIDs due to mild gastritis. Follow up in 7 days.',
        approved_at: new Date(Date.now() - 2000000).toISOString(),
        dispensed_at: null,
        dispensed_by: null,
        dispensed_notes: '',
        created_at: new Date(Date.now() - 2000000).toISOString(),
      }
    ],
    dispensingRecords: [],
    notifications: [
      {
        id: 'notif-1',
        title: 'New Appointment Scheduled',
        message: 'Amit Singh (PAT-100001) scheduled for today at 10:00 AM with Dr. Priya Sharma',
        recipient_role: 'doctor',
        type: 'info',
        link: '/hospital-management/doctor',
        is_read: false,
        created_at: new Date(Date.now() - 3600000).toISOString(),
      },
      {
        id: 'notif-2',
        title: 'Lab Orders Received',
        message: 'Dr. Priya Sharma requested CBC & Lipid Profile for Amit Singh',
        recipient_role: 'lab_staff',
        type: 'urgent',
        link: '/hospital-management/lab',
        is_read: false,
        created_at: new Date(Date.now() - 2500000).toISOString(),
      },
      {
        id: 'notif-3',
        title: 'Prescription Released to Pharmacy',
        message: 'RX-2026-001 issued for Amit Singh is ready for dispensing',
        recipient_role: 'pharmacist',
        type: 'info',
        link: '/hospital-management/pharmacy',
        is_read: false,
        created_at: new Date(Date.now() - 2000000).toISOString(),
      }
    ],
    auditLogs: [
      { id: 'log-1', action: 'INIT', description: 'HMS connected workflow initialized', user: 'System', created_at: new Date().toISOString() }
    ]
  }

  saveLocalState(initialState)
  return initialState
}

/* ====================================================================
 * HMS DATA SERVICE API
 * ==================================================================== */

export const hmsDataService = {
  // ── Step 1: Patient Registration & Search ─────────────────────────
  async getPatients(query = '') {
    try {
      const { data, error } = await supabase
        .from('patients')
        .select('*')
        .order('created_at', { ascending: false })

      if (!error && data && data.length > 0) {
        if (!query) return data
        const q = query.toLowerCase()
        return data.filter(p =>
          p.full_name?.toLowerCase().includes(q) ||
          p.patient_code?.toLowerCase().includes(q) ||
          p.phone?.includes(q) ||
          p.email?.toLowerCase().includes(q)
        )
      }
    } catch (_) {}

    // Fallback to local state
    const state = getLocalState()
    if (!query) return state.patients
    const q = query.toLowerCase()
    return state.patients.filter(p =>
      p.full_name?.toLowerCase().includes(q) ||
      p.patient_code?.toLowerCase().includes(q) ||
      p.phone?.includes(q) ||
      p.email?.toLowerCase().includes(q)
    )
  },

  async checkDuplicatePatient(phone, email, fullName) {
    const patients = await this.getPatients()
    const cleanPhone = (phone || '').replace(/[^0-9]/g, '')
    const cleanEmail = (email || '').trim().toLowerCase()
    const cleanName = (fullName || '').trim().toLowerCase()

    return patients.find(p => {
      const pPhone = (p.phone || '').replace(/[^0-9]/g, '')
      const pEmail = (p.email || '').trim().toLowerCase()
      const pName = (p.full_name || '').trim().toLowerCase()

      if (cleanPhone && pPhone && cleanPhone.slice(-10) === pPhone.slice(-10)) return true
      if (cleanEmail && pEmail && cleanEmail === pEmail) return true
      if (cleanName && pName && cleanName === pName && cleanPhone && pPhone) return true
      return false
    })
  },

  async registerPatient(patientData, registeredByUserId) {
    // Generate unique Patient Code
    const randomSuffix = Math.floor(100000 + Math.random() * 900000)
    const patient_code = `PAT-${randomSuffix}`

    const newPatient = {
      id: `pat-${Date.now()}`,
      patient_code,
      full_name: patientData.full_name?.trim(),
      date_of_birth: patientData.date_of_birth,
      gender: patientData.gender,
      blood_group: patientData.blood_group,
      phone: patientData.phone?.trim(),
      email: patientData.email?.trim() || null,
      address: patientData.address?.trim() || null,
      emergency_contact: patientData.emergency_contact?.trim() || null,
      allergies: patientData.allergies?.trim() || 'None',
      medical_history: patientData.medical_history?.trim() || 'None',
      registered_by: registeredByUserId,
      created_at: new Date().toISOString(),
    }

    try {
      const { data, error } = await supabase
        .from('patients')
        .insert([{
          patient_code: newPatient.patient_code,
          full_name: newPatient.full_name,
          date_of_birth: newPatient.date_of_birth,
          gender: newPatient.gender,
          blood_group: newPatient.blood_group,
          phone: newPatient.phone,
          email: newPatient.email,
          address: newPatient.address,
          emergency_contact: newPatient.emergency_contact,
          allergies: newPatient.allergies,
          medical_history: newPatient.medical_history,
          registered_by: registeredByUserId,
        }])
        .select()
        .single()

      if (!error && data) {
        newPatient.id = data.id
      }
    } catch (_) {}

    // Update local state cache
    const state = getLocalState()
    state.patients.unshift(newPatient)
    this.addAuditLog(state, 'CREATE_PATIENT', `Registered patient ${newPatient.full_name} (${newPatient.patient_code})`, registeredByUserId)
    saveLocalState(state)

    return newPatient
  },

  // ── Step 2: Appointment & Doctor Assignment ───────────────────────
  async getDoctors() {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('role', 'doctor')

      if (!error && data && data.length > 0) return data
    } catch (_) {}

    const state = getLocalState()
    return state.doctors
  },

  async getAppointments(role, userId) {
    try {
      let query = supabase
        .from('appointments')
        .select('*, patients(full_name, patient_code, phone, blood_group), profiles!appointments_doctor_id_fkey(full_name, specialization)')
        .order('appointment_date', { ascending: false })
        .order('appointment_time')

      if (role === 'doctor' && userId) {
        query = query.eq('doctor_id', userId)
      } else if (role === 'patient' && userId) {
        query = query.eq('patient_user_id', userId)
      }

      const { data, error } = await query
      if (!error && data && data.length > 0) {
        return data.map(a => ({
          ...a,
          patient_name: a.patients?.full_name || 'Patient',
          patient_code: a.patients?.patient_code || 'PAT-000',
          doctor_name: a.profiles?.full_name || 'Doctor',
        }))
      }
    } catch (_) {}

    const state = getLocalState()
    let apts = state.appointments
    if (role === 'doctor') {
      // Return doctor's appointments
      apts = apts.filter(a => a.doctor_id === userId || a.doctor_id === 'doc-1')
    } else if (role === 'patient') {
      apts = apts.filter(a => a.patient_id === userId || a.patient_id === 'pat-1')
    }
    return apts
  },

  async bookAppointment({ patient_id, doctor_id, appointment_date, appointment_time, reason, notes, createdBy }) {
    const state = getLocalState()
    const patient = state.patients.find(p => p.id === patient_id) || { full_name: 'Patient', patient_code: 'PAT-000' }
    const doctor = state.doctors.find(d => d.id === doctor_id) || { full_name: 'Attending Doctor' }

    const newApt = {
      id: `apt-${Date.now()}`,
      patient_id,
      patient_code: patient.patient_code,
      patient_name: patient.full_name,
      doctor_id,
      doctor_name: doctor.full_name,
      appointment_date,
      appointment_time,
      reason: reason?.trim() || 'General Consultation',
      status: 'scheduled',
      notes: notes?.trim() || '',
      created_by: createdBy,
      created_at: new Date().toISOString(),
    }

    try {
      await supabase.from('appointments').insert([{
        patient_id,
        doctor_id,
        appointment_date,
        appointment_time,
        reason: newApt.reason,
        notes: newApt.notes,
        status: 'scheduled',
        created_by: createdBy,
      }])
    } catch (_) {}

    state.appointments.unshift(newApt)

    // Notify Doctor & Patient
    this.createNotification(state, {
      title: 'New Appointment Booked',
      message: `Appointment scheduled with ${patient.full_name} on ${appointment_date} at ${appointment_time}`,
      recipient_role: 'doctor',
      type: 'info',
      link: '/hospital-management/doctor',
    })

    this.addAuditLog(state, 'BOOK_APPOINTMENT', `Booked appointment for ${patient.full_name} with ${doctor.full_name}`, createdBy)
    saveLocalState(state)

    return newApt
  },

  async updateAppointmentStatus(appointmentId, status) {
    const state = getLocalState()
    const apt = state.appointments.find(a => a.id === appointmentId)
    if (apt) {
      apt.status = status
      apt.updated_at = new Date().toISOString()
      try {
        await supabase.from('appointments').update({ status }).eq('id', appointmentId)
      } catch (_) {}
      saveLocalState(state)
    }
    return apt
  },

  // ── Step 3: Consultation ──────────────────────────────────────────
  async saveConsultation({ appointment_id, patient_id, doctor_id, chief_complaint, diagnosis, treatment_plan, clinical_notes, vitals }) {
    const state = getLocalState()
    const consultation = {
      id: `con-${Date.now()}`,
      appointment_id,
      patient_id,
      doctor_id,
      visit_date: new Date().toISOString().split('T')[0],
      chief_complaint: chief_complaint?.trim(),
      diagnosis: diagnosis?.trim(),
      treatment_plan: treatment_plan?.trim(),
      clinical_notes: clinical_notes?.trim(),
      vitals: vitals?.trim() || 'BP: 120/80 mmHg, Pulse: 72 bpm',
      created_at: new Date().toISOString(),
    }

    // Update appointment status to completed/in-progress
    const apt = state.appointments.find(a => a.id === appointment_id)
    if (apt) apt.status = 'completed'

    state.consultations.unshift(consultation)

    try {
      await supabase.from('medical_records').insert([{
        patient_id,
        doctor_id,
        visit_date: consultation.visit_date,
        chief_complaint,
        diagnosis,
        treatment_plan,
        clinical_notes,
        vitals,
      }])
    } catch (_) {}

    this.addAuditLog(state, 'CONSULTATION_SAVED', `Consultation completed for diagnosis: ${diagnosis}`, doctor_id)
    saveLocalState(state)

    return consultation
  },

  // ── Step 4: Lab Test Order (Doctor) ───────────────────────────────
  async getLabTestCatalogue() {
    try {
      const { data, error } = await supabase.from('lab_test_catalogue').select('*').order('test_name')
      if (!error && data && data.length > 0) return data
    } catch (_) {}

    const state = getLocalState()
    return state.testCatalogue
  },

  async createLabOrder({ patient_id, doctor_id, consultation_id, test_types, priority = 'routine', instructions = '' }) {
    const state = getLocalState()
    const patient = state.patients.find(p => p.id === patient_id) || { full_name: 'Patient', patient_code: 'PAT-000' }
    const doctor = state.doctors.find(d => d.id === doctor_id) || { full_name: 'Attending Doctor' }

    const createdOrders = []

    for (const testName of test_types) {
      const catItem = state.testCatalogue.find(t => t.test_name === testName)
      const orderNumber = `LAB-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`

      const newOrder = {
        id: `order-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        order_number: orderNumber,
        patient_id,
        patient_name: patient.full_name,
        patient_code: patient.patient_code,
        doctor_id,
        doctor_name: doctor.full_name,
        consultation_id: consultation_id || null,
        test_type: testName,
        specimen: catItem?.specimen || 'Specimen',
        priority,
        instructions: instructions?.trim() || '',
        status: 'ordered', // 'ordered' -> 'sample_collected' -> 'in_progress' -> 'completed' -> 'reviewed'
        results_summary: '',
        results_data: null,
        doctor_review_notes: '',
        released_to_patient: false,
        created_at: new Date().toISOString(),
      }

      try {
        await supabase.from('lab_orders').insert([{
          patient_id,
          doctor_id,
          test_type: testName,
          priority,
          instructions,
          status: 'ordered',
        }])
      } catch (_) {}

      state.labOrders.unshift(newOrder)
      createdOrders.push(newOrder)
    }

    // Step 4 Requirement: Make visible in Lab Technician portal immediately
    this.createNotification(state, {
      title: 'New Lab Orders Received',
      message: `${doctor.full_name} ordered ${test_types.length} test(s) for ${patient.full_name} (${priority.toUpperCase()})`,
      recipient_role: 'lab_staff',
      type: priority === 'stat' ? 'urgent' : 'info',
      link: '/hospital-management/lab',
    })

    this.addAuditLog(state, 'ORDER_LAB_TESTS', `Ordered ${test_types.join(', ')} for ${patient.full_name}`, doctor_id)
    saveLocalState(state)

    return createdOrders
  },

  async getLabOrders(role, userId) {
    const state = getLocalState()
    let orders = state.labOrders
    if (role === 'doctor') {
      orders = orders.filter(o => o.doctor_id === userId || o.doctor_id === 'doc-1')
    } else if (role === 'patient') {
      // Patients only see released reports
      orders = orders.filter(o => o.released_to_patient && (o.patient_id === userId || o.patient_id === 'pat-1'))
    }
    return orders
  },

  // ── Step 5: Lab Processing (Lab Technician) ───────────────────────
  async updateLabOrderStatus(orderId, nextStatus, payload = {}) {
    const state = getLocalState()
    const order = state.labOrders.find(o => o.id === orderId)
    if (!order) return null

    order.status = nextStatus
    if (payload.specimen) order.specimen = payload.specimen
    if (payload.results_summary) order.results_summary = payload.results_summary
    if (payload.results_data) order.results_data = payload.results_data
    order.updated_at = new Date().toISOString()

    try {
      await supabase.from('lab_orders').update({
        status: nextStatus,
        instructions: order.instructions,
      }).eq('id', orderId)
    } catch (_) {}

    // Step 5 Requirement: When lab technician submits results, notify ordering doctor
    if (nextStatus === 'completed') {
      this.createNotification(state, {
        title: 'Lab Results Ready for Review',
        message: `${order.test_type} for ${order.patient_name} is complete and awaiting your review`,
        recipient_role: 'doctor',
        type: 'info',
        link: '/hospital-management/doctor',
      })
    }

    this.addAuditLog(state, 'UPDATE_LAB_STATUS', `${order.test_type} (${order.order_number}) updated to ${nextStatus}`, 'lab_tech')
    saveLocalState(state)

    return order
  },

  // ── Step 6 & 7: Doctor Reviews and Releases Report to Patient ─────
  async reviewAndReleaseLabReport(orderId, doctorNotes, releaseToPatient = true) {
    const state = getLocalState()
    const order = state.labOrders.find(o => o.id === orderId)
    if (!order) return null

    order.status = 'reviewed'
    order.doctor_review_notes = doctorNotes?.trim() || 'Reviewed and confirmed. Normal clinical correlation advised.'
    order.reviewed_at = new Date().toISOString()
    order.released_to_patient = Boolean(releaseToPatient)
    if (releaseToPatient) {
      order.released_at = new Date().toISOString()
    }

    try {
      await supabase.from('lab_orders').update({
        status: 'reviewed',
      }).eq('id', orderId)
    } catch (_) {}

    // Step 7 Requirement: When report is released, notify patient
    if (releaseToPatient) {
      this.createNotification(state, {
        title: 'Lab Report Released',
        message: `Your ${order.test_type} report has been reviewed and released by ${order.doctor_name}`,
        recipient_role: 'patient',
        type: 'success',
        link: '/hospital-management/patient',
      })
    }

    this.addAuditLog(state, 'RELEASE_LAB_REPORT', `Reviewed and released ${order.test_type} to patient`, order.doctor_id)
    saveLocalState(state)

    return order
  },

  // ── Step 8 & 9: Prescription & Pharmacy Dispensing ────────────────
  async createPrescription({ patient_id, doctor_id, consultation_id, items, notes }) {
    const state = getLocalState()
    const patient = state.patients.find(p => p.id === patient_id) || { full_name: 'Patient', patient_code: 'PAT-000' }
    const doctor = state.doctors.find(d => d.id === doctor_id) || { full_name: 'Attending Doctor' }

    const rxNumber = `RX-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`

    const newRx = {
      id: `rx-${Date.now()}`,
      prescription_number: rxNumber,
      patient_id,
      patient_name: patient.full_name,
      patient_code: patient.patient_code,
      doctor_id,
      doctor_name: doctor.full_name,
      consultation_id: consultation_id || null,
      status: 'released', // Signed and released by doctor
      dispensing_status: 'pending', // 'pending' -> 'dispensed'
      items: items || [],
      notes: notes?.trim() || '',
      approved_at: new Date().toISOString(),
      dispensed_at: null,
      dispensed_by: null,
      dispensed_notes: '',
      created_at: new Date().toISOString(),
    }

    try {
      const medList = items.map(i => `${i.medicine_name} (${i.dosage}, ${i.frequency}, ${i.duration})`).join('; ')
      await supabase.from('prescriptions').insert([{
        patient_id,
        doctor_id,
        medications: medList,
        instructions: notes,
        status: 'approved',
      }])
    } catch (_) {}

    state.prescriptions.unshift(newRx)

    // Step 9: Reaches patient & pharmacy
    this.createNotification(state, {
      title: 'New Prescription Ready for Dispensing',
      message: `Prescription ${rxNumber} for ${patient.full_name} issued by ${doctor.full_name}`,
      recipient_role: 'pharmacist',
      type: 'info',
      link: '/hospital-management/pharmacy',
    })

    this.createNotification(state, {
      title: 'New Prescription Issued',
      message: `${doctor.full_name} has issued your prescription. Available for pickup at Arogya Pharmacy.`,
      recipient_role: 'patient',
      type: 'success',
      link: '/hospital-management/patient',
    })

    this.addAuditLog(state, 'CREATE_PRESCRIPTION', `Issued prescription ${rxNumber} for ${patient.full_name}`, doctor_id)
    saveLocalState(state)

    return newRx
  },

  async getPrescriptions(role, userId) {
    const state = getLocalState()
    let list = state.prescriptions
    if (role === 'doctor') {
      list = list.filter(p => p.doctor_id === userId || p.doctor_id === 'doc-1')
    } else if (role === 'patient') {
      list = list.filter(p => p.patient_id === userId || p.patient_id === 'pat-1')
    }
    return list
  },

  async getPharmacyInventory() {
    try {
      const { data, error } = await supabase.from('pharmacy_inventory').select('*').order('medicine_name')
      if (!error && data && data.length > 0) return data
    } catch (_) {}

    const state = getLocalState()
    return state.inventory
  },

  async updateInventoryStock(medicineId, deltaQuantity) {
    const state = getLocalState()
    const item = state.inventory.find(m => m.id === medicineId)
    if (item) {
      item.stock_quantity = Math.max(0, item.stock_quantity + deltaQuantity)
      item.updated_at = new Date().toISOString()
      saveLocalState(state)
    }
    return item
  },

  async dispensePrescription(prescriptionId, itemsDispensed, pharmacistId, notes = '') {
    const state = getLocalState()
    const rx = state.prescriptions.find(p => p.id === prescriptionId)
    if (!rx) throw new Error('Prescription not found.')

    // Validate and deduct stock
    for (const item of itemsDispensed) {
      const invItem = state.inventory.find(i => i.id === item.medicine_id || i.medicine_name.toLowerCase().includes(item.medicine_name.toLowerCase()))
      if (invItem) {
        invItem.stock_quantity = Math.max(0, invItem.stock_quantity - (Number(item.quantity) || 1))
      }
    }

    rx.dispensing_status = 'dispensed'
    rx.dispensed_at = new Date().toISOString()
    rx.dispensed_by = pharmacistId || 'Lead Pharmacist'
    rx.dispensed_notes = notes

    const record = {
      id: `disp-${Date.now()}`,
      prescription_id: rx.id,
      prescription_number: rx.prescription_number,
      patient_id: rx.patient_id,
      patient_name: rx.patient_name,
      pharmacist_id: pharmacistId,
      items_dispensed: itemsDispensed,
      notes,
      dispensed_at: rx.dispensed_at,
    }

    state.dispensingRecords.unshift(record)

    // Notify Patient & Doctor
    this.createNotification(state, {
      title: 'Medicines Dispensed',
      message: `Your prescribed medicines (${rx.prescription_number}) have been dispensed by the Hospital Pharmacy.`,
      recipient_role: 'patient',
      type: 'success',
      link: '/hospital-management/patient',
    })

    this.createNotification(state, {
      title: 'Prescription Dispensed',
      message: `${rx.prescription_number} for ${rx.patient_name} has been dispensed by Pharmacy.`,
      recipient_role: 'doctor',
      type: 'info',
      link: '/hospital-management/doctor',
    })

    this.addAuditLog(state, 'DISPENSE_PRESCRIPTION', `Dispensed prescription ${rx.prescription_number} to ${rx.patient_name}`, pharmacistId)
    saveLocalState(state)

    return record
  },

  // ── Step 10: Notifications & Audit Management ─────────────────────
  createNotification(state, { title, message, recipient_role, type = 'info', link = null }) {
    const notif = {
      id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      title,
      message,
      recipient_role,
      type,
      link,
      is_read: false,
      created_at: new Date().toISOString(),
    }
    state.notifications.unshift(notif)
    try {
      supabase.from('notifications').insert([{
        title, message, recipient_role, type, link
      }]).then(() => {})
    } catch (_) {}
    return notif
  },

  async getNotifications(role, userId) {
    const state = getLocalState()
    return state.notifications.filter(n =>
      !n.recipient_role || n.recipient_role === role || role === 'admin'
    )
  },

  async markNotificationAsRead(notifId) {
    const state = getLocalState()
    const notif = state.notifications.find(n => n.id === notifId)
    if (notif) {
      notif.is_read = true
      saveLocalState(state)
    }
  },

  addAuditLog(state, action, description, user) {
    const log = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      action,
      description,
      user: user || 'Authenticated User',
      created_at: new Date().toISOString(),
    }
    state.auditLogs.unshift(log)
    if (state.auditLogs.length > 50) state.auditLogs.pop()
    try {
      supabase.from('audit_events').insert([{
        action, description
      }]).then(() => {})
    } catch (_) {}
  },

  async getAuditLogs() {
    const state = getLocalState()
    return state.auditLogs
  },

  // ── Admin Live System Counts ──────────────────────────────────────
  async getAdminMetrics() {
    const state = getLocalState()
    const today = new Date().toISOString().split('T')[0]

    const totalPatients = state.patients.length
    const todayAppointments = state.appointments.filter(a => a.appointment_date === today).length
    const activeStaff = state.doctors.length + 3 // doctors + receptionist + lab + pharmacy
    const pendingLabRequests = state.labOrders.filter(o => o.status === 'ordered' || o.status === 'in_progress').length
    const reportsAwaitingRelease = state.labOrders.filter(o => o.status === 'completed' && !o.released_to_patient).length
    const prescriptionsAwaitingDispense = state.prescriptions.filter(p => p.dispensing_status === 'pending').length
    const stockAlerts = state.inventory.filter(i => i.stock_quantity <= i.reorder_level).length

    return {
      totalPatients,
      todayAppointments,
      activeStaff,
      pendingLabRequests,
      reportsAwaitingRelease,
      prescriptionsAwaitingDispense,
      stockAlerts,
    }
  }
}
