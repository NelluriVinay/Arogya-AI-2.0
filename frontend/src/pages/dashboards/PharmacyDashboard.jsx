import { useEffect, useState } from 'react'
import { hmsDataService } from '../../services/hmsDataService'
import { useAuth } from '../../hooks/useAuth'
import {
  Pill, CheckCircle2, Clock, AlertTriangle, Search,
  RefreshCw, PackageCheck, ShieldAlert, ArrowRight, User, Stethoscope, Plus
} from 'lucide-react'
import HMSChatbotWidget from '../../components/HMSChatbotWidget'

export default function PharmacyDashboard() {
  const { user, profile } = useAuth()
  const [prescriptions, setPrescriptions] = useState([])
  const [inventory, setInventory] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selectedRx, setSelectedRx] = useState(null)
  const [dispenseNotes, setDispenseNotes] = useState('')
  const [dispensing, setDispensing] = useState(false)
  const [successMsg, setSuccessMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [activeTab, setActiveTab] = useState('queue') // 'queue' | 'inventory' | 'history'

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    try {
      const [rxList, invList] = await Promise.all([
        hmsDataService.getPrescriptions('pharmacist', user?.id),
        hmsDataService.getPharmacyInventory()
      ])
      setPrescriptions(rxList || [])
      setInventory(invList || [])
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const pendingQueue = prescriptions.filter(p => p.dispensing_status === 'pending')
  const dispensedHistory = prescriptions.filter(p => p.dispensing_status === 'dispensed')
  const lowStockItems = inventory.filter(i => i.stock_quantity <= i.reorder_level)

  const filteredQueue = pendingQueue.filter(p =>
    p.patient_name?.toLowerCase().includes(search.toLowerCase()) ||
    p.prescription_number?.toLowerCase().includes(search.toLowerCase()) ||
    p.patient_code?.toLowerCase().includes(search.toLowerCase())
  )

  const handleDispense = async (e) => {
    e.preventDefault()
    if (!selectedRx) return

    setDispensing(true)
    setErrorMsg('')
    setSuccessMsg('')

    try {
      await hmsDataService.dispensePrescription(
        selectedRx.id,
        selectedRx.items,
        profile?.full_name || 'Chief Pharmacist',
        dispenseNotes
      )

      setSuccessMsg(`Prescription ${selectedRx.prescription_number} successfully dispensed! Stock deducted.`)
      setSelectedRx(null)
      setDispenseNotes('')
      await loadData()
      setTimeout(() => setSuccessMsg(''), 5000)
    } catch (err) {
      setErrorMsg(err.message || 'Dispensing failed.')
    } finally {
      setDispensing(false)
    }
  }

  const handleRestock = async (medicineId, qty) => {
    await hmsDataService.updateInventoryStock(medicineId, qty)
    await loadData()
  }

  return (
    <div className="space-y-6 animate-fade-in font-sans">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-emerald-700 via-teal-800 to-slate-900 rounded-3xl p-6 md:p-8 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-white/10 text-emerald-300">
              <Pill className="w-6 h-6" />
            </span>
            <h1 className="text-2xl font-black tracking-tight">Hospital Pharmacy & Medical Shop</h1>
          </div>
          <p className="text-emerald-100 text-xs sm:text-sm mt-1 max-w-xl">
            Verify doctor-authorized prescriptions, dispense medications, maintain hospital inventory, and track stock deductions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadData}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 border border-white/20 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Queue</span>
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
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card p-5 flex items-center gap-4 bg-white border border-slate-200">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{pendingQueue.length}</p>
            <p className="text-xs text-slate-500 font-medium">Prescriptions Awaiting Dispense</p>
          </div>
        </div>

        <div className="card p-5 flex items-center gap-4 bg-white border border-slate-200">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{dispensedHistory.length}</p>
            <p className="text-xs text-slate-500 font-medium">Prescriptions Dispensed Today</p>
          </div>
        </div>

        <div className="card p-5 flex items-center gap-4 bg-white border border-slate-200">
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold ${
            lowStockItems.length > 0 ? 'bg-red-100 text-red-700' : 'bg-teal-100 text-teal-700'
          }`}>
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{lowStockItems.length}</p>
            <p className="text-xs text-slate-500 font-medium">Low Stock Medicine Alerts</p>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-200 gap-2">
        <button
          onClick={() => setActiveTab('queue')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition ${
            activeTab === 'queue'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Active Dispensing Queue ({pendingQueue.length})
        </button>
        <button
          onClick={() => setActiveTab('inventory')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition ${
            activeTab === 'inventory'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Medicine Inventory & Stock ({inventory.length})
        </button>
        <button
          onClick={() => setActiveTab('history')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition ${
            activeTab === 'history'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Dispensed History ({dispensedHistory.length})
        </button>
      </div>

      {/* Tab 1: Dispensing Queue */}
      {activeTab === 'queue' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search patient or RX number..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <span className="text-xs text-slate-400 font-medium">
              Showing {filteredQueue.length} released prescription(s)
            </span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-400">Loading prescription queue...</div>
          ) : filteredQueue.length === 0 ? (
            <div className="card p-12 text-center text-slate-400 space-y-2">
              <PackageCheck className="w-10 h-10 mx-auto text-emerald-500/60" />
              <p className="text-sm font-bold text-slate-700">All Prescriptions Dispensed</p>
              <p className="text-xs">No pending doctor prescriptions in the dispensing queue.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredQueue.map(rx => (
                <div key={rx.id} className="card p-5 bg-white border border-slate-200/90 rounded-2xl space-y-4 shadow-sm hover:shadow-md transition">
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                        {rx.prescription_number}
                      </span>
                      <h3 className="text-base font-bold text-slate-900 mt-1">{rx.patient_name}</h3>
                      <p className="text-xs text-slate-500">Patient ID: <span className="font-mono">{rx.patient_code}</span></p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                      Awaiting Dispense
                    </span>
                  </div>

                  {/* Doctor Info */}
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Stethoscope className="w-4 h-4 text-teal-600" />
                      <span className="font-medium text-slate-700">Prescriber: {rx.doctor_name}</span>
                    </div>
                    <span className="text-[10px] text-slate-400">
                      {new Date(rx.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  {/* Medication Items */}
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Prescribed Medicines:</p>
                    <div className="space-y-1.5">
                      {rx.items?.map((item, idx) => (
                        <div key={idx} className="p-2 rounded-xl bg-teal-50/60 border border-teal-100 text-xs flex items-center justify-between">
                          <div>
                            <p className="font-bold text-teal-950">{item.medicine_name}</p>
                            <p className="text-[10px] text-teal-700">
                              {item.dosage} · {item.frequency} · {item.duration}
                            </p>
                          </div>
                          <span className="text-xs font-mono font-bold text-teal-800 px-2 py-0.5 rounded bg-white">
                            Qty: {item.quantity}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {rx.notes && (
                    <p className="text-xs text-slate-500 italic bg-amber-50/50 p-2 rounded-lg border border-amber-100">
                      <strong>Doctor Notes:</strong> {rx.notes}
                    </p>
                  )}

                  <button
                    onClick={() => setSelectedRx(rx)}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition shadow-sm"
                  >
                    <PackageCheck className="w-4 h-4" />
                    <span>Dispense Medicines & Deduct Stock</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Medicine Inventory */}
      {activeTab === 'inventory' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Hospital Medicine Inventory</h2>
              <p className="text-xs text-slate-500">Live stock quantities, reorder levels, and batch info</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Medicine Name</th>
                  <th>Generic / Form</th>
                  <th>Strength</th>
                  <th>Stock Quantity</th>
                  <th>Unit Price</th>
                  <th>Supplier / Batch</th>
                  <th>Quick Action</th>
                </tr>
              </thead>
              <tbody>
                {inventory.map((item) => (
                  <tr key={item.id}>
                    <td className="font-mono text-xs font-bold text-slate-700">{item.medicine_code}</td>
                    <td className="font-bold text-slate-900">{item.medicine_name}</td>
                    <td className="text-xs text-slate-500">{item.generic_name} ({item.dosage_form})</td>
                    <td className="text-xs text-slate-700">{item.strength}</td>
                    <td>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                        item.stock_quantity <= item.reorder_level
                          ? 'bg-red-100 text-red-800 animate-pulse'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {item.stock_quantity} units
                      </span>
                    </td>
                    <td className="text-xs font-medium text-slate-700">₹{item.unit_price}</td>
                    <td className="text-xs text-slate-500">{item.supplier} · {item.batch_number}</td>
                    <td>
                      <button
                        onClick={() => handleRestock(item.id, 50)}
                        className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 text-[11px] font-semibold border border-teal-200 flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" /> +50 Units
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Dispensed History */}
      {activeTab === 'history' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <h2 className="text-base font-bold text-slate-900">Dispensing Audit Log</h2>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>RX Number</th>
                  <th>Patient</th>
                  <th>Prescribing Doctor</th>
                  <th>Dispensed At</th>
                  <th>Dispensed By</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {dispensedHistory.map((rx) => (
                  <tr key={rx.id}>
                    <td className="font-mono font-bold text-xs text-emerald-800">{rx.prescription_number}</td>
                    <td className="font-bold text-slate-900">{rx.patient_name} ({rx.patient_code})</td>
                    <td className="text-xs text-slate-700">{rx.doctor_name}</td>
                    <td className="text-xs text-slate-500">
                      {rx.dispensed_at ? new Date(rx.dispensed_at).toLocaleString() : 'Today'}
                    </td>
                    <td className="text-xs text-slate-700">{rx.dispensed_by || 'Main Pharmacist'}</td>
                    <td>
                      <span className="badge-green">Dispensed</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Dispense Modal */}
      {selectedRx && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-5 animate-fade-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Verify & Dispense Prescription</h3>
                <p className="text-xs text-slate-500">{selectedRx.prescription_number} · {selectedRx.patient_name}</p>
              </div>
              <button onClick={() => setSelectedRx(null)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-bold text-slate-700">Medicines to be dispensed:</p>
              {selectedRx.items?.map((item, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                  <div>
                    <p className="font-bold text-slate-800">{item.medicine_name}</p>
                    <p className="text-[11px] text-slate-500">{item.dosage} · {item.frequency} · {item.duration}</p>
                  </div>
                  <span className="font-mono font-bold text-xs text-slate-900">
                    Quantity: {item.quantity}
                  </span>
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Pharmacist Dispensing Notes</label>
              <textarea
                rows={2}
                placeholder="e.g. All 2 medications supplied with oral administration instructions given to patient."
                value={dispenseNotes}
                onChange={e => setDispenseNotes(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedRx(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-semibold text-xs hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDispense}
                disabled={dispensing}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition flex items-center justify-center gap-1.5"
              >
                {dispensing ? 'Recording Dispense...' : 'Confirm Dispensing'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Role-Aware Chatbot Widget */}
      <HMSChatbotWidget role="pharmacist" userName={profile?.full_name || 'Pharmacist'} />
    </div>
  )
}
