import { useEffect, useState } from 'react'
import { hmsDataService } from '../../services/hmsDataService'
import { useAuth } from '../../hooks/useAuth'
import {
  FlaskConical, Upload, CheckCircle2, Clock, AlertTriangle,
  Search, RefreshCw, FileText, ArrowRight, ShieldAlert, Check
} from 'lucide-react'
import HMSChatbotWidget from '../../components/HMSChatbotWidget'

export default function LabDashboard() {
  const { user, profile } = useAuth()
  const [labOrders, setLabOrders] = useState([])
  const [testCatalogue, setTestCatalogue] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('worklist') // 'worklist' | 'completed' | 'catalogue'
  const [search, setSearch] = useState('')

  // Modal for entering results
  const [selectedOrderForResults, setSelectedOrderForResults] = useState(null)
  const [resultSummary, setResultSummary] = useState('')
  const [specimenDetail, setSpecimenDetail] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [successMsg, setSuccessMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    try {
      const [orders, cat] = await Promise.all([
        hmsDataService.getLabOrders('lab_staff'),
        hmsDataService.getLabTestCatalogue()
      ])
      setLabOrders(orders || [])
      setTestCatalogue(cat || [])
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const incomingOrders = labOrders.filter(o => o.status === 'ordered')
  const inProgressOrders = labOrders.filter(o => o.status === 'sample_collected' || o.status === 'in_progress')
  const completedOrders = labOrders.filter(o => o.status === 'completed' || o.status === 'reviewed')

  const handleUpdateStatus = async (orderId, newStatus) => {
    try {
      await hmsDataService.updateLabOrderStatus(orderId, newStatus)
      setSuccessMsg(`Order updated to ${newStatus.replace('_', ' ')}`)
      await loadData()
      setTimeout(() => setSuccessMsg(''), 4000)
    } catch (err) {
      setErrorMsg('Failed to update status.')
    }
  }

  const handleSubmitResults = async (e) => {
    e.preventDefault()
    if (!selectedOrderForResults || !resultSummary.trim()) {
      setErrorMsg('Please enter the laboratory findings and summary.')
      return
    }

    setSubmitting(true)
    try {
      await hmsDataService.updateLabOrderStatus(selectedOrderForResults.id, 'completed', {
        results_summary: resultSummary,
        specimen: specimenDetail || selectedOrderForResults.specimen,
      })

      setSuccessMsg(`Results submitted for ${selectedOrderForResults.order_number}! Ordering doctor has been notified for clinical review.`)
      setSelectedOrderForResults(null)
      setResultSummary('')
      setSpecimenDetail('')
      await loadData()
      setTimeout(() => setSuccessMsg(''), 5000)
    } catch (err) {
      setErrorMsg(err.message || 'Failed to submit results.')
    } finally {
      setSubmitting(false)
    }
  }

  const filteredOrders = labOrders.filter(o =>
    o.patient_name?.toLowerCase().includes(search.toLowerCase()) ||
    o.order_number?.toLowerCase().includes(search.toLowerCase()) ||
    o.test_type?.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="space-y-6 animate-fade-in font-sans">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-orange-600 via-amber-700 to-slate-900 rounded-3xl p-6 md:p-8 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-white/10 text-orange-300">
              <FlaskConical className="w-6 h-6" />
            </span>
            <h1 className="text-2xl font-black tracking-tight">Clinical Pathology & Diagnostic Lab</h1>
          </div>
          <p className="text-orange-100 text-xs sm:text-sm mt-1 max-w-xl">
            Process doctor-ordered laboratory tests, track specimen collection, record diagnostic findings, and submit verified reports.
          </p>
        </div>

        <button
          onClick={loadData}
          className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 border border-white/20 transition self-start md:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Worklist</span>
        </button>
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
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{incomingOrders.length}</p>
            <p className="text-xs text-slate-500 font-medium">New Test Requests</p>
          </div>
        </div>

        <div className="card p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
            <FlaskConical className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{inProgressOrders.length}</p>
            <p className="text-xs text-slate-500 font-medium">Samples in Processing</p>
          </div>
        </div>

        <div className="card p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{completedOrders.length}</p>
            <p className="text-xs text-slate-500 font-medium">Completed & Reviewed</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-2">
        <button
          onClick={() => setActiveTab('worklist')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition ${
            activeTab === 'worklist'
              ? 'border-orange-600 text-orange-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Active Worklist ({incomingOrders.length + inProgressOrders.length})
        </button>
        <button
          onClick={() => setActiveTab('completed')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition ${
            activeTab === 'completed'
              ? 'border-orange-600 text-orange-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Completed Results ({completedOrders.length})
        </button>
        <button
          onClick={() => setActiveTab('catalogue')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition ${
            activeTab === 'catalogue'
              ? 'border-orange-600 text-orange-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Diagnostic Test Catalogue ({testCatalogue.length})
        </button>
      </div>

      {/* Tab 1: Active Worklist */}
      {activeTab === 'worklist' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search patient, order number, or test..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <span className="text-xs text-slate-500">
              Step 5: Laboratory Processing State Machine
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order No.</th>
                  <th>Patient Name</th>
                  <th>Test Requested</th>
                  <th>Specimen</th>
                  <th>Priority</th>
                  <th>Ordering Doctor</th>
                  <th>Current State</th>
                  <th>Workflow Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.filter(o => o.status !== 'completed' && o.status !== 'reviewed').map(order => (
                  <tr key={order.id}>
                    <td className="font-mono text-xs font-bold text-orange-800">{order.order_number}</td>
                    <td className="font-bold text-slate-900">{order.patient_name} ({order.patient_code})</td>
                    <td className="font-semibold text-slate-800">{order.test_type}</td>
                    <td className="text-xs text-slate-600">{order.specimen}</td>
                    <td>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        order.priority === 'stat'
                          ? 'bg-red-100 text-red-800 animate-pulse'
                          : order.priority === 'urgent'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}>
                        {order.priority}
                      </span>
                    </td>
                    <td className="text-xs text-slate-700">{order.doctor_name}</td>
                    <td>
                      <span className="badge-blue capitalize">{order.status.replace('_', ' ')}</span>
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        {order.status === 'ordered' && (
                          <button
                            onClick={() => handleUpdateStatus(order.id, 'sample_collected')}
                            className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-xs border border-amber-200 transition"
                          >
                            Collect Sample
                          </button>
                        )}
                        {order.status === 'sample_collected' && (
                          <button
                            onClick={() => handleUpdateStatus(order.id, 'in_progress')}
                            className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold text-xs border border-blue-200 transition"
                          >
                            Start Testing
                          </button>
                        )}
                        {order.status === 'in_progress' && (
                          <button
                            onClick={() => {
                              setSelectedOrderForResults(order)
                              setSpecimenDetail(order.specimen)
                              setResultSummary(
                                order.test_type.includes('CBC')
                                  ? 'Hemoglobin: 14.1 g/dL (Normal: 13.5-17.5)\nTotal Leucocyte Count (TLC): 7,400 /mcL (Normal: 4000-11000)\nPlatelet Count: 280,000 /mcL (Normal: 150000-450000)\nRBC: 4.8 million/mcL (Normal: 4.5-5.9)'
                                  : order.test_type.includes('Lipid')
                                  ? 'Total Cholesterol: 185 mg/dL (Desirable: <200)\nTriglycerides: 140 mg/dL (Normal: <150)\nHDL Cholesterol: 48 mg/dL (Optimal: >40)\nLDL Cholesterol: 95 mg/dL (Optimal: <100)'
                                  : 'Observation normal. Clinical correlation recommended.'
                              )
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition"
                          >
                            Enter Results
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Completed Results */}
      {activeTab === 'completed' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <h2 className="text-base font-bold text-slate-900">Completed Laboratory Diagnostic Orders</h2>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order No.</th>
                  <th>Patient</th>
                  <th>Test</th>
                  <th>Findings Summary</th>
                  <th>Doctor Review Status</th>
                  <th>Completed Date</th>
                </tr>
              </thead>
              <tbody>
                {completedOrders.map(order => (
                  <tr key={order.id}>
                    <td className="font-mono text-xs font-bold text-orange-800">{order.order_number}</td>
                    <td className="font-bold text-slate-900">{order.patient_name}</td>
                    <td className="font-semibold text-slate-800">{order.test_type}</td>
                    <td className="text-xs text-slate-700 max-w-sm whitespace-pre-wrap">{order.results_summary}</td>
                    <td>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                        order.released_to_patient ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'
                      }`}>
                        {order.released_to_patient ? 'Released to Patient' : 'Awaiting Doctor Review'}
                      </span>
                    </td>
                    <td className="text-xs text-slate-500">{new Date(order.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Catalogue */}
      {activeTab === 'catalogue' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <h2 className="text-base font-bold text-slate-900">Configurable Diagnostic Test Catalogue</h2>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Test Name</th>
                  <th>Department</th>
                  <th>Required Specimen</th>
                  <th>TAT (Hours)</th>
                  <th>Standard Reference Interval</th>
                </tr>
              </thead>
              <tbody>
                {testCatalogue.map(t => (
                  <tr key={t.id}>
                    <td className="font-mono text-xs font-bold text-slate-700">{t.test_code}</td>
                    <td className="font-bold text-slate-900">{t.test_name}</td>
                    <td className="text-xs text-slate-600">{t.category}</td>
                    <td className="text-xs text-slate-700">{t.specimen}</td>
                    <td className="text-xs font-bold text-slate-800">{t.tat_hours} hrs</td>
                    <td className="text-xs text-slate-500">{t.normal_range}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─── MODAL: Enter Biomarker Results & Complete ────────────────────── */}
      {selectedOrderForResults && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4 animate-fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Record Test Observations & Results</h3>
                <p className="text-xs text-slate-500">{selectedOrderForResults.order_number} · {selectedOrderForResults.test_type}</p>
              </div>
              <button onClick={() => setSelectedOrderForResults(null)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            <form onSubmit={handleSubmitResults} className="space-y-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <p className="font-bold text-slate-800">Patient: {selectedOrderForResults.patient_name} ({selectedOrderForResults.patient_code})</p>
                <p className="text-slate-500 mt-0.5">Ordering Doctor: {selectedOrderForResults.doctor_name}</p>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Confirmed Specimen Received</label>
                <input
                  type="text"
                  value={specimenDetail}
                  onChange={e => setSpecimenDetail(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Biomarker Findings & Numerical Observations *</label>
                <textarea
                  rows={5}
                  required
                  value={resultSummary}
                  onChange={e => setResultSummary(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 text-orange-950 text-[11px] leading-snug">
                ℹ️ <strong>Workflow Notice:</strong> Once submitted, the results will be saved securely and a notification will be dispatched to <strong>{selectedOrderForResults.doctor_name}</strong> for clinical sign-off.
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedOrderForResults(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold shadow-md transition"
                >
                  {submitting ? 'Submitting...' : 'Submit Results to Doctor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Role-Aware Chatbot Widget */}
      <HMSChatbotWidget role="lab_staff" userName={profile?.full_name || 'Lab Technician'} />
    </div>
  )
}
