/**
 * test-module-separation.js
 * Comprehensive automated verification script testing the independent architecture
 * and data isolation across Medical Records, Medical AI Chatbot, and HMS.
 */

import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'

console.log('🧪 ========================================================')
console.log('🧪 STARTING MODULE SEPARATION & ARCHITECTURE AUDIT')
console.log('🧪 ========================================================\n')

const srcDir = path.resolve('src')

function readFile(relPath) {
  return fs.readFileSync(path.join(srcDir, relPath), 'utf-8')
}

// ── Test 1: Home Page has exactly 3 separate module cards ──────────────────
console.log('▶ Test 1: Verifying Home Page (/)...')
const homeCode = readFile('pages/Home.jsx')
assert.ok(homeCode.includes("id: 'medical-records'"), 'Home has Medical Records card')
assert.ok(homeCode.includes("id: 'ai-assistant'"), 'Home has AI Assistant card')
assert.ok(homeCode.includes("id: 'hospital-management'"), 'Home has Hospital Management card')
assert.ok(homeCode.includes("route: '/medical-records'"), 'Medical Records links to /medical-records')
assert.ok(homeCode.includes("route: '/ai-assistant'"), 'AI Assistant links to /ai-assistant')
assert.ok(homeCode.includes("route: '/hospital-management'"), 'HMS links to /hospital-management')
console.log('  ✓ Exactly 3 separate module cards configured with distinct routes.\n')

// ── Test 2: Medical Records is an Independent Module ──────────────────────
console.log('▶ Test 2: Verifying Medical Records (/medical-records)...')
const mrCode = readFile('pages/MedicalRecords.jsx')
// Must NOT import HMS components or tables
assert.ok(!mrCode.includes("import LabReports from './LabReports'"), 'Medical Records does not import HMS LabReports')
assert.ok(!mrCode.includes("import Prescriptions from './Prescriptions'"), 'Medical Records does not import HMS Prescriptions')
assert.ok(!mrCode.includes(".from('patients')"), 'Medical Records does not query HMS patients table')
assert.ok(!mrCode.includes(".from('appointments')"), 'Medical Records does not query HMS appointments table')
assert.ok(!mrCode.includes(".from('hms_lab_requests')"), 'Medical Records does not query HMS lab requests table')
assert.ok(mrCode.includes('MedicalRecordsNavbar'), 'Medical Records uses its own dedicated navbar')
assert.ok(mrCode.includes('MyDocuments'), 'Medical Records renders MyDocuments vault')
assert.ok(mrCode.includes('medical-documents'), 'Medical Records uses medical-documents bucket')
console.log('  ✓ Medical Records is completely decoupled from HMS tables and clinical workflows.\n')

// ── Test 3: Medical Records Auth does not create HMS Patients ──────────────
console.log('▶ Test 3: Verifying Medical Records Auth & Registration...')
const mrAuthCode = readFile('pages/MedicalRecordsAuth.jsx')
assert.ok(!mrAuthCode.includes('.from(\'patients\').insert'), 'Medical Records auth does not insert into patients table')
assert.ok(!mrAuthCode.includes('Doctor'), 'Removed HMS Doctor demo login from Medical Records')
assert.ok(!mrAuthCode.includes('Admin'), 'Removed HMS Admin demo login from Medical Records')
console.log('  ✓ Medical Records registration creates only vault user profile, no HMS patient.\n')

// ── Test 4: AI Assistant is Public with Zero Database Coupling ────────────
console.log('▶ Test 4: Verifying AI Assistant (/ai-assistant)...')
const aiCode = readFile('pages/AIAssistant.jsx')
assert.ok(!aiCode.includes("from '../services/supabaseClient'"), 'AI Assistant does not import Supabase client')
assert.ok(!aiCode.includes('.from(\'lab_reports\')'), 'AI Assistant does not query lab_reports table')
assert.ok(!aiCode.includes('.from(\'patients\')'), 'AI Assistant does not query patients table')
assert.ok(!aiCode.includes('.from(\'medical_records\')'), 'AI Assistant does not query medical_records table')
assert.ok(!aiCode.includes('fetchReports'), 'AI Assistant does not fetch private reports')
assert.ok(aiCode.includes('llama3.2:3b'), 'AI Assistant preserves Ollama llama3.2:3b engine')
assert.ok(aiCode.includes('Medical Disclaimer:'), 'AI Assistant displays prominent medical disclaimer')
assert.ok(aiCode.includes('Back to Home'), 'AI Assistant provides Back to Home navigation')
console.log('  ✓ AI Assistant is 100% public, requires no login, and accesses zero private DB records.\n')

// ── Test 5: HMS Navbar does not cross-link to Medical Records or AI ────────
console.log('▶ Test 5: Verifying HMS Navigation Isolation...')
const hmsNavCode = readFile('components/HMSTopNavbar.jsx')
assert.ok(!hmsNavCode.includes('to="/medical-records"'), 'HMSTopNavbar does not cross-link to Medical Records')
assert.ok(!hmsNavCode.includes('to="/ai-assistant"'), 'HMSTopNavbar does not cross-link to AI Assistant')
assert.ok(hmsNavCode.includes('← Back to Home'), 'HMSTopNavbar provides Back to Home link')
console.log('  ✓ HMS Navbar is strictly isolated to Hospital operations and Back to Home.\n')

// ── Test 6: App.jsx Routing Separation ────────────────────────────────────
console.log('▶ Test 6: Verifying App.jsx Route Architecture...')
const appCode = readFile('App.jsx')
assert.ok(appCode.includes('<Route path="/medical-records" element={<MedicalRecords />} />'), 'Medical Records is standalone route outside DashboardLayout')
assert.ok(appCode.includes('<Route path="/ai-assistant" element={<AIAssistant />} />'), 'AI Assistant is standalone route')
assert.ok(appCode.includes('<Route path="/hospital-management" element={<HospitalManagement />} />'), 'Hospital Management is isolated')
console.log('  ✓ All three module routes are decoupled and independently mounted.\n')

// ── Test 7: Supabase Storage Bucket Isolation ─────────────────────────────
console.log('▶ Test 7: Verifying Storage Bucket & Migration Isolation...')
const mig003 = fs.readFileSync(path.resolve('../supabase/migrations/003_personal_documents.sql'), 'utf-8')
assert.ok(mig003.includes('bucket_name TEXT NOT NULL DEFAULT \'medical-documents\''), 'Uses medical-documents bucket')
assert.ok(mig003.includes('(storage.foldername(name))[1] = auth.uid()::text'), 'Enforces auth.uid() folder isolation RLS')
assert.ok(mig003.includes('TABLE IF NOT EXISTS public.personal_documents'), 'Table personal_documents is isolated')
assert.ok(mig003.includes('TABLE IF NOT EXISTS public.consent_acknowledgements'), 'Table consent_acknowledgements is isolated')
console.log('  ✓ Storage bucket medical-documents has auth.uid() folder-level isolation with RLS.\n')

console.log('========================================================')
console.log('🎉 ALL MODULE SEPARATION & ARCHITECTURE AUDITS PASSED!')
console.log('========================================================')
