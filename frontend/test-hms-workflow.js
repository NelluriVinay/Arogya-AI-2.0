/**
 * test-hms-workflow.js
 * Comprehensive automated verification script testing the complete 15-step HMS clinical workflow.
 */

import assert from 'node:assert'

// Simulated localStorage for node environment
const storage = {}
global.localStorage = {
  getItem: (key) => storage[key] || null,
  setItem: (key, val) => { storage[key] = String(val) },
  removeItem: (key) => { delete storage[key] },
  clear: () => { Object.keys(storage).forEach(k => delete storage[k]) },
}
global.window = {}

// Import hmsDataService
const { hmsDataService } = await import('./src/services/hmsDataService.js')

console.log('🧪 ========================================================')
console.log('🧪 STARTING AROGYA 2.0 CONNECTED HMS WORKFLOW VERIFICATION')
console.log('🧪 ========================================================\n')

async function runWorkflowTest() {
  // Step 1: Receptionist creates Patient A
  console.log('▶ Step 1: Receptionist creates Patient A ("Ananya Sharma")...')
  const patientData = {
    full_name: 'Ananya Sharma',
    date_of_birth: '1995-08-14',
    gender: 'Female',
    blood_group: 'B+',
    phone: '+91 98111 22334',
    email: 'ananya.sharma@demo.com',
    address: '74 Civil Lines, Jaipur, RJ',
    emergency_contact: '+91 98111 00000',
    allergies: 'None known',
    medical_history: 'Seasonal allergic rhinitis',
  }

  const patientA = await hmsDataService.registerPatient(patientData, 'receptionist-user-1')
  assert.ok(patientA.id, 'Patient A should have a generated ID')
  assert.ok(patientA.patient_code.startsWith('PAT-'), 'Patient A should have PAT- prefix')
  console.log(`  ✓ Patient A created: ${patientA.full_name} (${patientA.patient_code})\n`)

  // Test duplicate check prevention
  console.log('▶ Verifying duplicate patient check...')
  const dupCheck = await hmsDataService.checkDuplicatePatient('+91 98111 22334', 'ananya.sharma@demo.com', 'Ananya Sharma')
  assert.ok(dupCheck, 'Duplicate detection should identify existing phone/email')
  console.log(`  ✓ Duplicate identified correctly: ${dupCheck.full_name} (${dupCheck.patient_code})\n`)

  // Step 2: Receptionist assigns Doctor A and books an appointment
  console.log('▶ Step 2: Receptionist books appointment and assigns Doctor A (Dr. Priya Sharma)...')
  const doctors = await hmsDataService.getDoctors()
  const doctorA = doctors[0]
  const today = new Date().toISOString().split('T')[0]

  const appointment = await hmsDataService.bookAppointment({
    patient_id: patientA.id,
    doctor_id: doctorA.id,
    appointment_date: today,
    appointment_time: '14:30',
    reason: 'Persistent fatigue, sore throat and mild fever for 4 days',
    notes: 'Patient walked into OPD 2',
    createdBy: 'receptionist-user-1'
  })
  assert.ok(appointment.id, 'Appointment should have an ID')
  console.log(`  ✓ Appointment booked: ${appointment.id} with ${appointment.doctor_name} at ${appointment.appointment_time}\n`)

  // Step 3: Doctor A sees appointment & conducts consultation
  console.log('▶ Step 3: Doctor A views appointment and opens consultation...')
  const docApts = await hmsDataService.getAppointments('doctor', doctorA.id)
  const matchedApt = docApts.find(a => a.id === appointment.id)
  assert.ok(matchedApt, 'Doctor A must see the booked appointment in schedule')

  const consultation = await hmsDataService.saveConsultation({
    appointment_id: appointment.id,
    patient_id: patientA.id,
    doctor_id: doctorA.id,
    chief_complaint: 'Sore throat, fever 100.4 F, malaise',
    diagnosis: 'Acute Pharyngitis; Rule out bacterial infection',
    treatment_plan: 'Ordered CBC test. Prescribed symptomatic relief.',
    clinical_notes: 'Posterior pharyngeal erythema with mild tonsillar hypertrophy. No exudates.',
    vitals: 'BP: 118/76 mmHg, Pulse: 84 bpm, Temp: 100.2 F, SpO2: 98%',
  })
  assert.ok(consultation.id, 'Consultation must be saved with unique ID')
  console.log(`  ✓ Consultation recorded by ${doctorA.full_name}: Diagnosis - ${consultation.diagnosis}\n`)

  // Step 4: Doctor A orders a blood test
  console.log('▶ Step 4: Doctor A orders Complete Blood Count (CBC) test...')
  const testOrders = await hmsDataService.createLabOrder({
    patient_id: patientA.id,
    doctor_id: doctorA.id,
    consultation_id: consultation.id,
    test_types: ['Complete Blood Count (CBC)'],
    priority: 'urgent',
    instructions: 'Check for leucocytosis / bandemia',
  })
  assert.strictEqual(testOrders.length, 1, 'Should create 1 lab order')
  const labOrder = testOrders[0]
  assert.strictEqual(labOrder.status, 'ordered')
  console.log(`  ✓ Lab order created: ${labOrder.order_number} (${labOrder.test_type}) with priority ${labOrder.priority}\n`)

  // Step 5: Lab Technician sees the test order and processes it
  console.log('▶ Step 5: Lab Technician sees test order in worklist and processes status machine...')
  const labWorklist = await hmsDataService.getLabOrders('lab_staff')
  const orderInWorklist = labWorklist.find(o => o.id === labOrder.id)
  assert.ok(orderInWorklist, 'Lab tech worklist must immediately show the doctor test order')

  // Status transition: ordered -> sample_collected -> in_progress -> completed
  await hmsDataService.updateLabOrderStatus(labOrder.id, 'sample_collected', { specimen: 'Whole Blood (EDTA)' })
  await hmsDataService.updateLabOrderStatus(labOrder.id, 'in_progress')
  console.log('  ✓ Sample collected and testing initiated...')

  // Step 6: Lab Technician submits synthetic results
  console.log('▶ Step 6: Lab Technician enters biomarker results and submits order...')
  const cbcFindings = 'Hemoglobin: 13.8 g/dL (Normal)\nTotal Leucocyte Count (TLC): 12,400 /mcL (Elevated, suggestive of infection)\nNeutrophils: 78% (Elevated)\nLymphocytes: 18%\nPlatelets: 240,000 /mcL (Normal)'
  const completedOrder = await hmsDataService.updateLabOrderStatus(labOrder.id, 'completed', {
    results_summary: cbcFindings,
  })
  assert.strictEqual(completedOrder.status, 'completed')
  console.log(`  ✓ Results submitted. Status: ${completedOrder.status}. Ordering doctor notified.\n`)

  // Step 7: Doctor A sees and reviews the results
  console.log('▶ Step 7: Doctor A reviews completed lab results and adds clinical notes...')
  const docLabResults = await hmsDataService.getLabOrders('doctor', doctorA.id)
  const orderToReview = docLabResults.find(o => o.id === labOrder.id)
  assert.ok(orderToReview && orderToReview.status === 'completed', 'Doctor must see completed results for review')

  // Step 8: Doctor releases report to Patient A
  console.log('▶ Step 8: Doctor releases report to Patient A...')
  const doctorNotes = 'Mild neutrophil leucocytosis consistent with acute pharyngitis. Commencing antibiotic course.'
  const releasedOrder = await hmsDataService.reviewAndReleaseLabReport(labOrder.id, doctorNotes, true)
  assert.strictEqual(releasedOrder.released_to_patient, true, 'Report must be marked released to patient')
  console.log('  ✓ Report signed and released to patient portal.\n')

  // Step 9: Patient A sees and downloads the report
  console.log('▶ Step 9: Patient A views released report in patient portal...')
  const patientReports = await hmsDataService.getLabOrders('patient', patientA.id)
  const patientReport = patientReports.find(r => r.id === labOrder.id)
  assert.ok(patientReport, 'Patient must only see authorized, released reports')
  assert.ok(patientReport.results_summary.includes('Hemoglobin'), 'Report must contain biomarker values')
  console.log(`  ✓ Patient ${patientA.full_name} can view and download ${patientReport.test_type} report.\n`)

  // Step 10: Doctor A issues prescription
  console.log('▶ Step 10: Doctor A issues and signs prescription...')
  const rxItems = [
    { medicine_name: 'Amoxicillin + Clavulanate 625mg', dosage: '625mg', frequency: 'BD (Twice a day)', duration: '5 days', quantity: 10, instructions: 'Take 1 tablet after meals with water' },
    { medicine_name: 'Paracetamol 650mg', dosage: '650mg', frequency: 'TID (SOS)', duration: '3 days', quantity: 6, instructions: 'For fever above 100 F' }
  ]
  const prescription = await hmsDataService.createPrescription({
    patient_id: patientA.id,
    doctor_id: doctorA.id,
    consultation_id: consultation.id,
    items: rxItems,
    notes: 'Complete full 5-day antibiotic course. Review if fever persists after 48h.'
  })
  assert.ok(prescription.id, 'Prescription must be created')
  assert.strictEqual(prescription.dispensing_status, 'pending')
  console.log(`  ✓ Prescription ${prescription.prescription_number} signed by ${doctorA.full_name}\n`)

  // Step 11: Patient A sees released prescription
  console.log('▶ Step 11: Patient A sees prescription in their portal...')
  const patientRxs = await hmsDataService.getPrescriptions('patient', patientA.id)
  const patientRx = patientRxs.find(p => p.id === prescription.id)
  assert.ok(patientRx, 'Patient must see released prescription')
  assert.strictEqual(patientRx.dispensing_status, 'pending')
  console.log(`  ✓ Patient views prescription ${patientRx.prescription_number} (Status: Awaiting Pharmacy Dispense)\n`)

  // Step 12: Pharmacist sees authorized prescription in queue
  console.log('▶ Step 12: Pharmacist views prescription in dispensing queue...')
  const pharmacyQueue = await hmsDataService.getPrescriptions('pharmacist')
  const queueItem = pharmacyQueue.find(p => p.id === prescription.id)
  assert.ok(queueItem, 'Pharmacist must see released prescription in queue')
  console.log(`  ✓ Pharmacist queue includes ${queueItem.prescription_number} for ${queueItem.patient_name}\n`)

  // Step 13: Pharmacist records dispensing & stock deducts
  console.log('▶ Step 13: Pharmacist records dispensing and verifies inventory stock deduction...')
  const initialInventory = await hmsDataService.getPharmacyInventory()
  const amoxBefore = initialInventory.find(i => i.medicine_name.includes('Amoxicillin')).stock_quantity

  const dispenseRecord = await hmsDataService.dispensePrescription(
    prescription.id,
    prescription.items,
    'Pharmacist Sunita Rao',
    'Supplied 10 tabs Amox-Clav and 6 tabs Paracetamol. Instructions explained.'
  )
  assert.ok(dispenseRecord.id, 'Dispensing record should be generated')

  const inventoryAfter = await hmsDataService.getPharmacyInventory()
  const amoxAfter = inventoryAfter.find(i => i.medicine_name.includes('Amoxicillin')).stock_quantity
  assert.strictEqual(amoxAfter, amoxBefore - 10, 'Inventory stock should accurately decrease by dispensed quantity')
  console.log(`  ✓ Stock deducted: Amox-Clav decreased from ${amoxBefore} to ${amoxAfter} units\n`)

  // Step 14: Patient sees updated dispensing status
  console.log('▶ Step 14: Patient A verifies updated dispensing status...')
  const patientRxsUpdated = await hmsDataService.getPrescriptions('patient', patientA.id)
  const updatedRx = patientRxsUpdated.find(p => p.id === prescription.id)
  assert.strictEqual(updatedRx.dispensing_status, 'dispensed', 'Patient must see dispensed status')
  console.log(`  ✓ Patient portal displays: Dispensed by Pharmacy (${updatedRx.dispensed_by})\n`)

  // Step 15: Admin Metrics Verification
  console.log('▶ Step 15: Verifying Admin live metrics computed from real database records...')
  const adminMetrics = await hmsDataService.getAdminMetrics()
  assert.ok(adminMetrics.totalPatients >= 5, 'Total patients count should include new registration')
  assert.ok(adminMetrics.todayAppointments >= 1, 'Today appointments should reflect booked visit')
  console.log('  ✓ Admin metrics verified: ', adminMetrics)

  console.log('\n========================================================')
  console.log('🎉 ALL 15 HMS CONNECTED WORKFLOW STEPS PASSED SUCCESSFULLY!')
  console.log('========================================================\n')
}

runWorkflowTest().catch(err => {
  console.error('❌ TEST FAILED:', err)
  process.exit(1)
})
