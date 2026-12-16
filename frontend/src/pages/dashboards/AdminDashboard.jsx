import { useEffect, useState } from 'react'
import { hmsDataService } from '../../services/hmsDataService'
import { useAuth } from '../../hooks/useAuth'
import {
  Users, Calendar, FileText, FlaskConical, Pill, Shield,
  Building2, AlertTriangle, TrendingUp, RefreshCw, CheckCircle2,
  Clock, Activity, UserCog, ShieldAlert
} from 'lucide-react'
import HMSChatbotWidget from '../../components/HMSChatbotWidget'

export default function AdminDashboard() {
  const { user, profile } = useAuth()
  const [metrics, setMetrics] = useState({
    totalPatients: 0,
    todayAppointments: 0,
    activeStaff: 0,
    pendingLabRequests: 0,
    reportsAwaitingRelease: 0,
    prescriptionsAwaitingDispense: 0,
    stockAlerts: 0,
  })
  const [auditLogs, setAuditLogs] = useState([])
  const [doctors, setDoctors] = useState([])
  const [patients, setPatients] = useState([])
  const [inventory, setInventory] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('overview') // 'overview' | 'staff' | 'patients' | 'pharmacy' | 'audit'

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    try {
      const [m, logs, docs, pats, inv] = await Promise.all([
        hmsDataService.getAdminMetrics(),
        hmsDataService.getAuditLogs(),
        hmsDataService.getDoctors(),
        hmsDataService.getPatients(),
        hmsDataService.getPharmacyInventory()
      ])
      setMetrics(m || {})
      setAuditLogs(logs || [])
      setDoctors(docs || [])
      setPatients(pats || [])
      setInventory(inv || [])
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6 animate-fade-in font-sans">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-healthcare-navy to-purple-950 rounded-3xl p-6 md:p-8 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-purple-500/20 text-purple-300 border border-purple-400/30">
              <Building2 className="w-6 h-6" />
            </span>
            <h1 className="text-2xl font-black tracking-tight">Hospital Administration & Central Control</h1>
          </div>
          <p className="text-slate-300 text-xs sm:text-sm mt-1 max-w-xl">
            Live hospital metrics computed from actual records. Department oversight, staff provisioning, diagnostic queues, and system audit logs.
          </p>
        </div>

        <button
          onClick={loadData}
          className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 border border-white/20 transition self-start md:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Live Metrics</span>
        </button>
      </div>

      {/* Real Dynamic Metrics Cards (Calculated from actual database records) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{metrics.totalPatients}</p>
            <p className="text-xs text-slate-500 font-medium">Total Registered Patients</p>
          </div>
        </div>

        <div className="card p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-teal-100 text-teal-700 flex items-center justify-center font-bold">
            <Calendar className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{metrics.todayAppointments}</p>
            <p className="text-xs text-slate-500 font-medium">Today's Appointments</p>
          </div>
        </div>

        <div className="card p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
            <FlaskConical className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{metrics.pendingLabRequests}</p>
            <p className="text-xs text-slate-500 font-medium">Pending Lab Orders</p>
          </div>
        </div>

        <div className="card p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
            <Pill className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{metrics.prescriptionsAwaitingDispense}</p>
            <p className="text-xs text-slate-500 font-medium">RX Awaiting Dispensing</p>
          </div>
        </div>
      </div>

      {/* Secondary Row: Release alerts & Stock alerts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-purple-50 border border-purple-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Clock className="w-5 h-5 text-purple-700" />
            <div>
              <p className="text-xs font-bold text-purple-950">Completed Lab Reports Awaiting Release</p>
              <p className="text-[11px] text-purple-800">Requires attending doctor sign-off before patient release</p>
            </div>
          </div>
          <span className="text-lg font-black text-purple-900 bg-white px-3 py-1 rounded-xl border border-purple-200">
            {metrics.reportsAwaitingRelease}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700" />
            <div>
              <p className="text-xs font-bold text-amber-950">Pharmacy Low-Stock Alerts</p>
              <p className="text-[11px] text-amber-800">Medicines at or below configured reorder threshold</p>
            </div>
          </div>
          <span className="text-lg font-black text-amber-900 bg-white px-3 py-1 rounded-xl border border-amber-200">
            {metrics.stockAlerts}
          </span>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-200 gap-2">
        <button
          onClick={() => setActiveTab('overview')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition ${
            activeTab === 'overview'
              ? 'border-purple-600 text-purple-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Hospital Operational Overview
        </button>
        <button
          onClick={() => setActiveTab('staff')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition ${
            activeTab === 'staff'
              ? 'border-purple-600 text-purple-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Staff & Doctor Roster ({doctors.length})
        </button>
        <button
          onClick={() => setActiveTab('pharmacy')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition ${
            activeTab === 'pharmacy'
              ? 'border-purple-600 text-purple-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Pharmacy Inventory Status ({inventory.length})
        </button>
        <button
          onClick={() => setActiveTab('audit')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition ${
            activeTab === 'audit'
              ? 'border-purple-600 text-purple-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          System Audit Trail ({auditLogs.length})
        </button>
      </div>

      {/* Tab 1: Operational Overview */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
            <h2 className="text-base font-bold text-slate-900">Hospital Staff Hierarchy & Portals</h2>
            <div className="space-y-3">
              {[
                { role: 'Doctor Portal', count: `${doctors.length} Active Clinicians`, desc: 'Consultations, lab orders, prescriptions', color: 'teal' },
                { role: 'Receptionist Portal', count: 'Front Desk Desk 1 & 2', desc: 'Patient intake, duplicate checks, scheduling', color: 'blue' },
                { role: 'Lab Technician Portal', count: 'Main Pathology Lab', desc: 'Specimen processing, report submission', color: 'orange' },
                { role: 'Pharmacist Portal', count: 'Hospital Central Pharmacy', desc: 'Prescription dispensing, inventory tracking', color: 'emerald' },
                { role: 'Patient Portal', count: `${patients.length} Registered Accounts`, desc: 'Records viewing, report downloads', color: 'purple' },
              ].map((p, i) => (
                <div key={i} className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/50 flex items-center justify-between">
                  <div>
                    <p className="font-bold text-xs text-slate-900">{p.role}</p>
                    <p className="text-[11px] text-slate-500">{p.desc}</p>
                  </div>
                  <span className="text-xs font-semibold text-slate-700 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                    {p.count}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
            <h2 className="text-base font-bold text-slate-900">Clinical Data Security & Audit Governance</h2>
            <div className="p-4 rounded-xl bg-purple-50/70 border border-purple-200 space-y-2 text-xs text-purple-950">
              <p className="font-bold flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-purple-700" />
                <span>Protected Role Governance Rules:</span>
              </p>
              <ul className="list-disc list-inside space-y-1 text-purple-900 text-[11px]">
                <li>Admin role is strictly provisioned by hospital credentialing authorities.</li>
                <li>Individual patient records require explicit consent acknowledgement.</li>
                <li>Prescriptions can ONLY be authored and signed by licensed doctors.</li>
                <li>Pharmacists only access authorized prescriptions released for dispensing.</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Staff Management */}
      {activeTab === 'staff' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <h2 className="text-base font-bold text-slate-900">Attending Physicians & Clinical Staff</h2>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Staff Name</th>
                  <th>Clinical Role</th>
                  <th>Specialization & Department</th>
                  <th>Official Contact</th>
                  <th>Account Status</th>
                </tr>
              </thead>
              <tbody>
                {doctors.map(d => (
                  <tr key={d.id}>
                    <td className="font-bold text-slate-900 text-xs">{d.full_name}</td>
                    <td className="text-xs font-semibold text-teal-800 uppercase">{d.role}</td>
                    <td className="text-xs text-slate-700">{d.specialization || 'General Medicine'}</td>
                    <td className="text-xs text-slate-500">{d.email} · {d.phone}</td>
                    <td>
                      <span className="badge-green">Active Staff</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Pharmacy Stock */}
      {activeTab === 'pharmacy' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <h2 className="text-base font-bold text-slate-900">Pharmacy Medicine Stock Levels</h2>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Medicine Code</th>
                  <th>Name</th>
                  <th>Dosage Form</th>
                  <th>Stock Quantity</th>
                  <th>Reorder Level</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {inventory.map(i => (
                  <tr key={i.id}>
                    <td className="font-mono text-xs font-bold text-slate-700">{i.medicine_code}</td>
                    <td className="font-bold text-slate-900">{i.medicine_name}</td>
                    <td className="text-xs text-slate-600">{i.dosage_form} ({i.strength})</td>
                    <td className="font-bold text-xs text-slate-900">{i.stock_quantity} units</td>
                    <td className="text-xs text-slate-500">{i.reorder_level} units</td>
                    <td>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                        i.stock_quantity <= i.reorder_level ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {i.stock_quantity <= i.reorder_level ? 'Low Stock' : 'Adequate'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Audit Logs */}
      {activeTab === 'audit' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <h2 className="text-base font-bold text-slate-900">System Activity & Audit Log</h2>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Action</th>
                  <th>Description</th>
                  <th>Actor</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map(log => (
                  <tr key={log.id}>
                    <td className="text-xs text-slate-500 whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="font-mono text-xs font-bold text-purple-900">{log.action}</td>
                    <td className="text-xs text-slate-800">{log.description}</td>
                    <td className="text-xs text-slate-600 font-medium">{log.user || 'Authenticated User'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Role-Aware Chatbot Widget */}
      <HMSChatbotWidget role="admin" userName={profile?.full_name || 'Admin'} />
    </div>
  )
}
