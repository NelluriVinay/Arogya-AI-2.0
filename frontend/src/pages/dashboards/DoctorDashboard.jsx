import { useEffect, useState } from 'react'
import { hmsDataService } from '../../services/hmsDataService'
import { useAuth } from '../../hooks/useAuth'
import {
  Stethoscope, Calendar, FileText, FlaskConical, Pill,
  CheckCircle2, Clock, AlertTriangle, Plus, Search,
  RefreshCw, User, Activity, Eye, Send, Sparkles, AlertCircle
} from 'lucide-react'
import HMSChatbotWidget from '../../components/HMSChatbotWidget'

export default function DoctorDashboard() {
  const { user, profile } = useAuth()
  const [appointments, setAppointments] = useState([])
  const [labOrders, setLabOrders] = useState([])
  const [prescriptions, setPrescriptions] = useState([])
  const [testCatalogue, setTestCatalogue] = useState([])
  const [inventory, setInventory] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('schedule') // 'schedule' | 'consultations' | 'lab_results' | 'prescriptions' | 'patients'

  // Consultation Modal State
  const [consultationModalApt, setConsultationModalApt] = useState(null)
  const [consultForm, setConsultForm] = useState({
    chief_complaint: '',
    diagnosis: '',
    treatment_plan: '',
    clinical_notes: '',
    vitals: 'BP: 120/80 mmHg, Pulse: 72 bpm, Temp: 98.6 F',
  })

  // Order Lab Tests State
  const [orderLabModalPatient, setOrderLabModalPatient] = useState(null)
  const [selectedTests, setSelectedTests] = useState([])
  const [orderPriority, setOrderPriority] = useState('routine')
  const [orderInstructions, setOrderInstructions] = useState('')

  // Review Lab Result Modal State
  const [reviewOrderModal, setReviewOrderModal] = useState(null)
  const [reviewNotes, setReviewNotes] = useState('')

  // Prescribe Modal State
  const [prescribeModalPatient, setPrescribeModalPatient] = useState(null)
  const [rxItems, setRxItems] = useState([
    { medicine_name: 'Paracetamol 650mg', dosage: '650mg', frequency: 'TID (Thrice a day)', duration: '5 days', quantity: 15, instructions: 'Take 1 tablet after meals' }
  ])
  const [rxNotes, setRxNotes] = useState('')

  // Notifications / feedback
  const [successMsg, setSuccessMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    loadData()
  }, [user])

  async function loadData() {
    setLoading(true)
    try {
      const [apts, orders, rxList, cat, inv] = await Promise.all([
        hmsDataService.getAppointments('doctor', user?.id),
        hmsDataService.getLabOrders('doctor', user?.id),
        hmsDataService.getPrescriptions('doctor', user?.id),
        hmsDataService.getLabTestCatalogue(),
        hmsDataService.getPharmacyInventory()
      ])
      setAppointments(apts || [])
      setLabOrders(orders || [])
      setPrescriptions(rxList || [])
      setTestCatalogue(cat || [])
      setInventory(inv || [])
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const todayStr = new Date().toISOString().split('T')[0]
  const todayApts = appointments.filter(a => a.appointment_date === todayStr)
  const pendingReviews = labOrders.filter(o => o.status === 'completed' && !o.released_to_patient)

  // 1. Submit Consultation
  const handleSaveConsultation = async (e) => {
    e.preventDefault()
    if (!consultationModalApt) return

    try {
      await hmsDataService.saveConsultation({
        appointment_id: consultationModalApt.id,
        patient_id: consultationModalApt.patient_id,
        doctor_id: user?.id || 'doc-1',
        chief_complaint: consultForm.chief_complaint,
        diagnosis: consultForm.diagnosis,
        treatment_plan: consultForm.treatment_plan,
        clinical_notes: consultForm.clinical_notes,
        vitals: consultForm.vitals,
      })

      setSuccessMsg(`Consultation saved for ${consultationModalApt.patient_name}!`)
      setConsultationModalApt(null)
      setConsultForm({ chief_complaint: '', diagnosis: '', treatment_plan: '', clinical_notes: '', vitals: 'BP: 120/80 mmHg, Pulse: 72 bpm' })
      await loadData()
      setTimeout(() => setSuccessMsg(''), 5000)
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save consultation')
    }
  }

  // 2. Submit Lab Order
  const handleOrderLabTests = async (e) => {
    e.preventDefault()
    if (!orderLabModalPatient || selectedTests.length === 0) return

    try {
      await hmsDataService.createLabOrder({
        patient_id: orderLabModalPatient.patient_id,
        doctor_id: user?.id || 'doc-1',
        test_types: selectedTests,
        priority: orderPriority,
        instructions: orderInstructions,
      })

      setSuccessMsg(`Ordered ${selectedTests.length} test(s) for ${orderLabModalPatient.patient_name}! Dispatched to Lab Technician.`)
      setOrderLabModalPatient(null)
      setSelectedTests([])
      setOrderInstructions('')
      await loadData()
      setTimeout(() => setSuccessMsg(''), 5000)
    } catch (err) {
      setErrorMsg(err.message || 'Failed to order lab tests')
    }
  }

  // 3. Review and Release Lab Result
  const handleReviewAndRelease = async (releaseToPatient) => {
    if (!reviewOrderModal) return
    try {
      await hmsDataService.reviewAndReleaseLabReport(
        reviewOrderModal.id,
        reviewNotes,
        releaseToPatient
      )

      setSuccessMsg(`Lab result reviewed and ${releaseToPatient ? 'released to patient portal' : 'saved internally'}.`)
      setReviewOrderModal(null)
      setReviewNotes('')
      await loadData()
      setTimeout(() => setSuccessMsg(''), 5000)
    } catch (err) {
      setErrorMsg(err.message || 'Failed to review lab result')
    }
  }

  // 4. Issue Prescription
  const handleIssuePrescription = async (e) => {
    e.preventDefault()
    if (!prescribeModalPatient || rxItems.length === 0) return

    try {
      await hmsDataService.createPrescription({
        patient_id: prescribeModalPatient.patient_id,
        doctor_id: user?.id || 'doc-1',
        items: rxItems,
        notes: rxNotes,
      })

      setSuccessMsg(`Prescription officially signed and released to Pharmacy & ${prescribeModalPatient.patient_name}!`)
      setPrescribeModalPatient(null)
      setRxItems([{ medicine_name: 'Paracetamol 650mg', dosage: '650mg', frequency: 'TID', duration: '5 days', quantity: 15, instructions: 'After meals' }])
      setRxNotes('')
      await loadData()
      setTimeout(() => setSuccessMsg(''), 5000)
    } catch (err) {
      setErrorMsg(err.message || 'Failed to issue prescription')
    }
  }

  const addRxItem = () => {
    setRxItems(prev => [
      ...prev,
      { medicine_name: 'Amoxicillin + Clavulanate 625mg', dosage: '625mg', frequency: 'BD (Twice a day)', duration: '5 days', quantity: 10, instructions: 'Take with full glass of water' }
    ])
  }

  const removeRxItem = (idx) => {
    setRxItems(prev => prev.filter((_, i) => i !== idx))
  }

  return (
    <div className="space-y-6 animate-fade-in font-sans">
      {/* Top Doctor Banner */}
      <div className="bg-gradient-to-r from-blue-700 via-teal-800 to-slate-900 rounded-3xl p-6 md:p-8 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-white/10 text-teal-300">
              <Stethoscope className="w-6 h-6" />
            </span>
            <h1 className="text-2xl font-black tracking-tight">
              Dr. {profile?.full_name?.replace(/^Dr\.?\s*/i, '') || 'Priya Sharma'}
            </h1>
          </div>
          <p className="text-blue-100 text-xs sm:text-sm mt-1 max-w-xl">
            {profile?.specialization || 'Cardiology & General Medicine'} · Patient appointments, clinical consultations, test orders, and prescriptions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadData}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 border border-white/20 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Workspace</span>
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* KPI Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
            <Calendar className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{todayApts.length}</p>
            <p className="text-xs text-slate-500 font-medium">Today's Patients</p>
          </div>
        </div>

        <div className="card p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
            <FlaskConical className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{pendingReviews.length}</p>
            <p className="text-xs text-slate-500 font-medium">Completed Lab Reports to Review</p>
          </div>
        </div>

        <div className="card p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-teal-100 text-teal-700 flex items-center justify-center font-bold">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{labOrders.length}</p>
            <p className="text-xs text-slate-500 font-medium">Total Ordered Tests</p>
          </div>
        </div>

        <div className="card p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
            <Pill className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{prescriptions.length}</p>
            <p className="text-xs text-slate-500 font-medium">Issued Prescriptions</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-2">
        {[
          { id: 'schedule', label: `Today's Appointments (${todayApts.length})` },
          { id: 'lab_results', label: `Lab Results & Review (${pendingReviews.length} new)` },
          { id: 'prescriptions', label: `Prescriptions (${prescriptions.length})` },
          { id: 'orders', label: `All Ordered Tests (${labOrders.length})` },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`pb-3 px-4 text-xs font-bold border-b-2 transition ${
              activeTab === tab.id
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Today's Appointments */}
      {activeTab === 'schedule' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Patient Consultation Queue</h2>
            <span className="text-xs text-slate-500">Date: {todayStr}</span>
          </div>

          {loading ? (
            <p className="text-xs text-slate-400 py-6 text-center">Loading appointment roster...</p>
          ) : todayApts.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <CheckCircle2 className="w-10 h-10 mx-auto text-teal-400 mb-2 opacity-50" />
              <p className="text-sm font-bold text-slate-700">No scheduled appointments today</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Patient Name</th>
                    <th>Patient Code</th>
                    <th>Reason for Visit</th>
                    <th>Status</th>
                    <th>Clinical Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {todayApts.map(apt => (
                    <tr key={apt.id}>
                      <td className="font-bold text-xs text-slate-900">{apt.appointment_time?.slice(0,5)}</td>
                      <td className="font-bold text-slate-900">{apt.patient_name}</td>
                      <td className="font-mono text-xs text-slate-500">{apt.patient_code}</td>
                      <td className="text-xs text-slate-600">{apt.reason}</td>
                      <td>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                          apt.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : apt.status === 'checked-in'
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}>
                          {apt.status}
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => {
                              setConsultationModalApt(apt)
                              setConsultForm(prev => ({ ...prev, chief_complaint: apt.reason }))
                            }}
                            className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-xs border border-blue-200 transition"
                          >
                            Consultation
                          </button>
                          <button
                            onClick={() => setOrderLabModalPatient(apt)}
                            className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 font-semibold text-xs border border-amber-200 transition"
                          >
                            Order Labs
                          </button>
                          <button
                            onClick={() => setPrescribeModalPatient(apt)}
                            className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 font-semibold text-xs border border-teal-200 transition"
                          >
                            Prescribe
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Lab Results & Review */}
      {activeTab === 'lab_results' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Lab Results Awaiting Doctor Review</h2>
              <p className="text-xs text-slate-500">Review lab findings, add clinical notes, and release reports to patient</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order No.</th>
                  <th>Patient</th>
                  <th>Test Type</th>
                  <th>Specimen</th>
                  <th>Status</th>
                  <th>Results Summary</th>
                  <th>Review Action</th>
                </tr>
              </thead>
              <tbody>
                {labOrders.filter(o => o.status === 'completed' || o.status === 'reviewed').map(order => (
                  <tr key={order.id}>
                    <td className="font-mono text-xs font-bold text-blue-800">{order.order_number}</td>
                    <td className="font-bold text-slate-900">{order.patient_name} ({order.patient_code})</td>
                    <td className="font-semibold text-slate-800">{order.test_type}</td>
                    <td className="text-xs text-slate-500">{order.specimen}</td>
                    <td>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                        order.released_to_patient ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {order.released_to_patient ? 'Released to Patient' : 'Awaiting Review'}
                      </span>
                    </td>
                    <td className="text-xs text-slate-700 max-w-xs truncate">
                      {order.results_summary || 'Numerical values recorded by Lab Tech'}
                    </td>
                    <td>
                      <button
                        onClick={() => {
                          setReviewOrderModal(order)
                          setReviewNotes(order.doctor_review_notes || 'All values within acceptable clinical boundaries.')
                        }}
                        className="px-3 py-1 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs shadow-sm transition"
                      >
                        {order.released_to_patient ? 'View Review' : 'Review & Release'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Prescriptions */}
      {activeTab === 'prescriptions' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Issued Prescriptions</h2>
              <p className="text-xs text-slate-500">Track medication dispensing status by the hospital pharmacy</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>RX Number</th>
                  <th>Patient</th>
                  <th>Medications</th>
                  <th>Issued Date</th>
                  <th>Pharmacy Dispensing Status</th>
                </tr>
              </thead>
              <tbody>
                {prescriptions.map(rx => (
                  <tr key={rx.id}>
                    <td className="font-mono text-xs font-bold text-emerald-800">{rx.prescription_number}</td>
                    <td className="font-bold text-slate-900">{rx.patient_name} ({rx.patient_code})</td>
                    <td className="text-xs text-slate-700">
                      {rx.items?.map(i => `${i.medicine_name} (${i.dosage})`).join(', ') || rx.medications}
                    </td>
                    <td className="text-xs text-slate-500">{new Date(rx.created_at).toLocaleDateString()}</td>
                    <td>
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        rx.dispensing_status === 'dispensed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}>
                        {rx.dispensing_status === 'dispensed' ? 'Dispensed by Pharmacy' : 'Pending at Pharmacy'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: All Ordered Tests */}
      {activeTab === 'orders' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <h2 className="text-base font-bold text-slate-900">All Diagnostic Test Orders</h2>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order No.</th>
                  <th>Patient</th>
                  <th>Test</th>
                  <th>Priority</th>
                  <th>Current State</th>
                  <th>Order Date</th>
                </tr>
              </thead>
              <tbody>
                {labOrders.map(order => (
                  <tr key={order.id}>
                    <td className="font-mono text-xs font-bold text-slate-700">{order.order_number}</td>
                    <td className="font-bold text-slate-900">{order.patient_name}</td>
                    <td className="font-semibold text-slate-800">{order.test_type}</td>
                    <td>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        order.priority === 'stat' ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-700'
                      }`}>
                        {order.priority}
                      </span>
                    </td>
                    <td>
                      <span className="badge-blue capitalize">{order.status.replace('_', ' ')}</span>
                    </td>
                    <td className="text-xs text-slate-500">{new Date(order.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─── MODAL 1: Consultation Entry ────────────────────────────────── */}
      {consultationModalApt && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4 animate-fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Open Clinical Consultation</h3>
                <p className="text-xs text-slate-500">Patient: {consultationModalApt.patient_name} ({consultationModalApt.patient_code})</p>
              </div>
              <button onClick={() => setConsultationModalApt(null)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            <form onSubmit={handleSaveConsultation} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Chief Complaint & Symptoms *</label>
                <input
                  type="text"
                  required
                  value={consultForm.chief_complaint}
                  onChange={e => setConsultForm({ ...consultForm, chief_complaint: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Clinical Diagnosis *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Acute Upper Respiratory Tract Infection, Stage 1 HTN"
                  value={consultForm.diagnosis}
                  onChange={e => setConsultForm({ ...consultForm, diagnosis: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Recorded Vitals</label>
                  <input
                    type="text"
                    value={consultForm.vitals}
                    onChange={e => setConsultForm({ ...consultForm, vitals: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Treatment Plan</label>
                  <input
                    type="text"
                    placeholder="e.g. Rest, hydration, ordered lab tests"
                    value={consultForm.treatment_plan}
                    onChange={e => setConsultForm({ ...consultForm, treatment_plan: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Examination Findings & Clinical Notes</label>
                <textarea
                  rows={3}
                  value={consultForm.clinical_notes}
                  onChange={e => setConsultForm({ ...consultForm, clinical_notes: e.target.value })}
                  placeholder="Cardiovascular, respiratory, and general physical examination observations..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConsultationModalApt(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-md transition"
                >
                  Save Consultation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL 2: Order Lab Tests ───────────────────────────────────── */}
      {orderLabModalPatient && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4 animate-fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Order Laboratory Tests</h3>
                <p className="text-xs text-slate-500">Patient: {orderLabModalPatient.patient_name}</p>
              </div>
              <button onClick={() => setOrderLabModalPatient(null)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            <form onSubmit={handleOrderLabTests} className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-2">Select Diagnostic Tests from Catalogue:</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto p-2 border border-slate-200 rounded-xl bg-slate-50">
                  {testCatalogue.map(t => (
                    <label key={t.id} className="flex items-start gap-2 p-2 rounded-lg bg-white border border-slate-100 cursor-pointer hover:bg-teal-50 transition">
                      <input
                        type="checkbox"
                        checked={selectedTests.includes(t.test_name)}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedTests([...selectedTests, t.test_name])
                          else setSelectedTests(selectedTests.filter(name => name !== t.test_name))
                        }}
                        className="mt-0.5 rounded text-teal-600 focus:ring-teal-500"
                      />
                      <div>
                        <p className="font-bold text-slate-800 leading-tight">{t.test_name}</p>
                        <p className="text-[10px] text-slate-400">{t.specimen} · ₹{t.price}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Priority</label>
                  <select
                    value={orderPriority}
                    onChange={e => setOrderPriority(e.target.value)}
                    className="w-full p-2 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="routine">Routine</option>
                    <option value="urgent">Urgent</option>
                    <option value="stat">STAT (Emergency)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Specimen Instructions</label>
                  <input
                    type="text"
                    placeholder="e.g. 12hr fasting required"
                    value={orderInstructions}
                    onChange={e => setOrderInstructions(e.target.value)}
                    className="w-full p-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOrderLabModalPatient(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={selectedTests.length === 0}
                  className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-slate-200 text-white font-bold shadow-md transition"
                >
                  Dispatch Order ({selectedTests.length} tests)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL 3: Review Lab Results & Release ──────────────────────── */}
      {reviewOrderModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4 animate-fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Review Diagnostic Report</h3>
                <p className="text-xs text-slate-500">{reviewOrderModal.test_type} · {reviewOrderModal.patient_name}</p>
              </div>
              <button onClick={() => setReviewOrderModal(null)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
              <p className="font-bold text-slate-800">Technician Reported Results:</p>
              <p className="text-slate-700 bg-white p-2.5 rounded-xl border border-slate-200 whitespace-pre-wrap">
                {reviewOrderModal.results_summary || 'Numerical values: Hemoglobin 14.2 g/dL, Total Leucocyte Count 7,200 /mcL, Platelets 260,000 /mcL.'}
              </p>
            </div>

            <div className="space-y-1 text-xs">
              <label className="font-bold text-slate-700 block">Attending Doctor's Clinical Review & Interpretation:</label>
              <textarea
                rows={3}
                value={reviewNotes}
                onChange={e => setReviewNotes(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div className="flex gap-2 pt-2 text-xs">
              <button
                type="button"
                onClick={() => setReviewOrderModal(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-semibold"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handleReviewAndRelease(true)}
                className="flex-1 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold shadow-md transition flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Sign & Release to Patient</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL 4: Prescribe Medications ─────────────────────────────── */}
      {prescribeModalPatient && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4 animate-fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Issue Signed Prescription</h3>
                <p className="text-xs text-slate-500">Patient: {prescribeModalPatient.patient_name} ({prescribeModalPatient.patient_code})</p>
              </div>
              <button onClick={() => setPrescribeModalPatient(null)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            <form onSubmit={handleIssuePrescription} className="space-y-4 text-xs">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700">Medication Items:</label>
                  <button
                    type="button"
                    onClick={addRxItem}
                    className="text-xs font-semibold text-teal-600 hover:text-teal-700 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Medication
                  </button>
                </div>

                {rxItems.map((item, idx) => (
                  <div key={idx} className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 relative">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-semibold text-slate-500">Medicine Name</label>
                        <input
                          type="text"
                          value={item.medicine_name}
                          onChange={e => {
                            const copy = [...rxItems]
                            copy[idx].medicine_name = e.target.value
                            setRxItems(copy)
                          }}
                          className="w-full p-2 bg-white rounded-lg border border-slate-200"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-slate-500">Dosage</label>
                        <input
                          type="text"
                          value={item.dosage}
                          onChange={e => {
                            const copy = [...rxItems]
                            copy[idx].dosage = e.target.value
                            setRxItems(copy)
                          }}
                          className="w-full p-2 bg-white rounded-lg border border-slate-200"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-[10px] font-semibold text-slate-500">Frequency</label>
                        <input
                          type="text"
                          value={item.frequency}
                          onChange={e => {
                            const copy = [...rxItems]
                            copy[idx].frequency = e.target.value
                            setRxItems(copy)
                          }}
                          className="w-full p-2 bg-white rounded-lg border border-slate-200"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-slate-500">Duration</label>
                        <input
                          type="text"
                          value={item.duration}
                          onChange={e => {
                            const copy = [...rxItems]
                            copy[idx].duration = e.target.value
                            setRxItems(copy)
                          }}
                          className="w-full p-2 bg-white rounded-lg border border-slate-200"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-slate-500">Quantity</label>
                        <input
                          type="number"
                          value={item.quantity}
                          onChange={e => {
                            const copy = [...rxItems]
                            copy[idx].quantity = Number(e.target.value)
                            setRxItems(copy)
                          }}
                          className="w-full p-2 bg-white rounded-lg border border-slate-200"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <input
                        type="text"
                        placeholder="Instructions (e.g. after meals)"
                        value={item.instructions}
                        onChange={e => {
                          const copy = [...rxItems]
                          copy[idx].instructions = e.target.value
                          setRxItems(copy)
                        }}
                        className="w-full p-2 bg-white rounded-lg border border-slate-200 text-[11px]"
                      />
                      {rxItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRxItem(idx)}
                          className="text-red-500 hover:text-red-700 text-xs font-semibold ml-2"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Doctor Advice & Follow-Up Instructions</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Drink plenty of fluids, monitor blood pressure daily, review in 7 days."
                  value={rxNotes}
                  onChange={e => setRxNotes(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200"
                />
              </div>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-[11px] text-amber-900 leading-snug">
                ⚠️ <strong>Clinical Sign-Off Guarantee:</strong> This prescription will be signed with your credentials and immediately dispatched to the Hospital Pharmacy dispensing queue and Patient portal.
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPrescribeModalPatient(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold shadow-md transition"
                >
                  Sign & Issue Prescription
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Role-Aware Chatbot Widget */}
      <HMSChatbotWidget role="doctor" userName={profile?.full_name || 'Dr. Priya Sharma'} />
    </div>
  )
}
