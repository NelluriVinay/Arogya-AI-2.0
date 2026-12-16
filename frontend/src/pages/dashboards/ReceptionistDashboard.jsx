import { useEffect, useState } from 'react'
import { hmsDataService } from '../../services/hmsDataService'
import { useAuth } from '../../hooks/useAuth'
import {
  Calendar, Users, Plus, Search, Clock, AlertCircle,
  CheckCircle2, UserCheck, Stethoscope, RefreshCw, AlertTriangle
} from 'lucide-react'
import HMSChatbotWidget from '../../components/HMSChatbotWidget'

export default function ReceptionistDashboard() {
  const { user, profile } = useAuth()
  const [patients, setPatients] = useState([])
  const [appointments, setAppointments] = useState([])
  const [doctors, setDoctors] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState('desk') // 'desk' | 'patients' | 'appointments'

  // Modals
  const [showRegisterModal, setShowRegisterModal] = useState(false)
  const [showBookModal, setShowBookModal] = useState(false)
  const [duplicateWarning, setDuplicateWarning] = useState(null)

  // Registration Form
  const [regForm, setRegForm] = useState({
    full_name: '',
    date_of_birth: '',
    gender: 'Male',
    blood_group: 'O+',
    phone: '',
    email: '',
    address: '',
    emergency_contact: '',
    allergies: 'None',
    medical_history: 'None',
  })

  // Booking Form
  const [bookForm, setBookForm] = useState({
    patient_id: '',
    doctor_id: '',
    appointment_date: new Date().toISOString().split('T')[0],
    appointment_time: '10:00',
    reason: 'Routine checkup',
    notes: '',
  })

  const [successMsg, setSuccessMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    try {
      const [patList, aptList, docList] = await Promise.all([
        hmsDataService.getPatients(),
        hmsDataService.getAppointments('receptionist'),
        hmsDataService.getDoctors()
      ])
      setPatients(patList || [])
      setAppointments(aptList || [])
      setDoctors(docList || [])
      if (docList && docList.length > 0 && !bookForm.doctor_id) {
        setBookForm(prev => ({ ...prev, doctor_id: docList[0].id }))
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const todayStr = new Date().toISOString().split('T')[0]
  const todayApts = appointments.filter(a => a.appointment_date === todayStr)
  const waitingPatients = todayApts.filter(a => a.status === 'scheduled')
  const checkedInPatients = todayApts.filter(a => a.status === 'checked-in')
  const completedPatients = todayApts.filter(a => a.status === 'completed')

  // Patient Registration with Duplicate Prevention
  const handleRegisterPatient = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    setSuccessMsg('')

    // Duplicate check
    const duplicate = await hmsDataService.checkDuplicatePatient(
      regForm.phone,
      regForm.email,
      regForm.full_name
    )

    if (duplicate && !duplicateWarning) {
      setDuplicateWarning(duplicate)
      return
    }

    try {
      const newPatient = await hmsDataService.registerPatient(regForm, user?.id)
      setSuccessMsg(`Patient registered successfully! Assigned Code: ${newPatient.patient_code}`)
      setShowRegisterModal(false)
      setDuplicateWarning(null)
      setRegForm({
        full_name: '', date_of_birth: '', gender: 'Male', blood_group: 'O+',
        phone: '', email: '', address: '', emergency_contact: '', allergies: 'None', medical_history: 'None'
      })
      await loadData()
      setTimeout(() => setSuccessMsg(''), 5000)
    } catch (err) {
      setErrorMsg(err.message || 'Registration failed.')
    }
  }

  // Book Appointment
  const handleBookAppointment = async (e) => {
    e.preventDefault()
    if (!bookForm.patient_id || !bookForm.doctor_id) {
      setErrorMsg('Please select both a patient and a doctor.')
      return
    }

    try {
      const newApt = await hmsDataService.bookAppointment({
        ...bookForm,
        createdBy: user?.id,
      })
      setSuccessMsg(`Appointment booked for ${newApt.patient_name} on ${newApt.appointment_date} at ${newApt.appointment_time}!`)
      setShowBookModal(false)
      setBookForm({
        patient_id: '',
        doctor_id: doctors[0]?.id || '',
        appointment_date: todayStr,
        appointment_time: '10:00',
        reason: 'Routine checkup',
        notes: '',
      })
      await loadData()
      setTimeout(() => setSuccessMsg(''), 5000)
    } catch (err) {
      setErrorMsg(err.message || 'Appointment booking failed.')
    }
  }

  // Check In Patient
  const handleCheckIn = async (appointmentId) => {
    try {
      await hmsDataService.updateAppointmentStatus(appointmentId, 'checked-in')
      setSuccessMsg('Patient checked in! Attending doctor notified.')
      await loadData()
      setTimeout(() => setSuccessMsg(''), 4000)
    } catch (err) {
      setErrorMsg('Failed to update status.')
    }
  }

  const filteredPatients = patients.filter(p =>
    p.full_name?.toLowerCase().includes(search.toLowerCase()) ||
    p.patient_code?.toLowerCase().includes(search.toLowerCase()) ||
    p.phone?.includes(search)
  )

  return (
    <div className="space-y-6 animate-fade-in font-sans">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-blue-700 via-indigo-800 to-slate-900 rounded-3xl p-6 md:p-8 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-white/10 text-blue-300">
              <Calendar className="w-6 h-6" />
            </span>
            <h1 className="text-2xl font-black tracking-tight">Front Desk & Reception Desk</h1>
          </div>
          <p className="text-blue-100 text-xs sm:text-sm mt-1 max-w-xl">
            Register new patients, book appointments with specialist doctors, check in arriving patients, and manage the front-desk queue.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => setShowRegisterModal(true)}
            className="px-4 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition"
          >
            <Plus className="w-4 h-4" />
            <span>Register New Patient</span>
          </button>
          <button
            onClick={() => setShowBookModal(true)}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 border border-white/20 transition"
          >
            <Calendar className="w-4 h-4" />
            <span>Book Appointment</span>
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
            <p className="text-xs text-slate-500 font-medium">Today's Appointments</p>
          </div>
        </div>

        <div className="card p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{waitingPatients.length}</p>
            <p className="text-xs text-slate-500 font-medium">Waiting for Check-in</p>
          </div>
        </div>

        <div className="card p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
            <UserCheck className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{checkedInPatients.length}</p>
            <p className="text-xs text-slate-500 font-medium">Checked-in / Consulting</p>
          </div>
        </div>

        <div className="card p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-teal-100 text-teal-700 flex items-center justify-center font-bold">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{patients.length}</p>
            <p className="text-xs text-slate-500 font-medium">Registered Patients</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-2">
        <button
          onClick={() => setActiveTab('desk')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition ${
            activeTab === 'desk'
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Today's Patient Queue ({todayApts.length})
        </button>
        <button
          onClick={() => setActiveTab('patients')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition ${
            activeTab === 'patients'
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Patient Directory ({patients.length})
        </button>
        <button
          onClick={() => setActiveTab('appointments')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition ${
            activeTab === 'appointments'
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          All Scheduled Bookings ({appointments.length})
        </button>
      </div>

      {/* Tab 1: Today's Queue */}
      {activeTab === 'desk' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Arriving Patient Roster</h2>
            <span className="text-xs text-slate-500">Date: {todayStr}</span>
          </div>

          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Patient Name</th>
                  <th>Patient ID</th>
                  <th>Assigned Doctor</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>Check-In Action</th>
                </tr>
              </thead>
              <tbody>
                {todayApts.map(apt => (
                  <tr key={apt.id}>
                    <td className="font-bold text-xs text-slate-900">{apt.appointment_time?.slice(0,5)}</td>
                    <td className="font-bold text-slate-900">{apt.patient_name}</td>
                    <td className="font-mono text-xs text-slate-500">{apt.patient_code}</td>
                    <td className="text-xs text-slate-800 font-medium">{apt.doctor_name}</td>
                    <td className="text-xs text-slate-600">{apt.reason}</td>
                    <td>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                        apt.status === 'completed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : apt.status === 'checked-in'
                          ? 'bg-purple-100 text-purple-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}>
                        {apt.status === 'scheduled' ? 'Waiting' : apt.status}
                      </span>
                    </td>
                    <td>
                      {apt.status === 'scheduled' ? (
                        <button
                          onClick={() => handleCheckIn(apt.id)}
                          className="px-3 py-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition"
                        >
                          Check In Arrived
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400 font-medium">Checked In ✓</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Patient Directory */}
      {activeTab === 'patients' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by name, ID, or phone..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <button
              onClick={() => setShowRegisterModal(true)}
              className="px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
            >
              <Plus className="w-4 h-4" /> Register Patient
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Patient ID</th>
                  <th>Full Name</th>
                  <th>Gender / Age</th>
                  <th>Blood Group</th>
                  <th>Contact Phone</th>
                  <th>Allergies</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredPatients.map(p => (
                  <tr key={p.id}>
                    <td className="font-mono text-xs font-bold text-teal-800">{p.patient_code}</td>
                    <td className="font-bold text-slate-900">{p.full_name}</td>
                    <td className="text-xs text-slate-600">{p.gender}</td>
                    <td className="text-xs font-bold text-slate-800">{p.blood_group}</td>
                    <td className="text-xs text-slate-600">{p.phone}</td>
                    <td className="text-xs text-slate-500">{p.allergies || 'None'}</td>
                    <td>
                      <button
                        onClick={() => {
                          setBookForm(prev => ({ ...prev, patient_id: p.id }))
                          setShowBookModal(true)
                        }}
                        className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold border border-blue-200"
                      >
                        Book Visit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: All Scheduled Bookings */}
      {activeTab === 'appointments' && (
        <div className="card p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
          <h2 className="text-base font-bold text-slate-900">Hospital Appointment Master List</h2>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date & Time</th>
                  <th>Patient</th>
                  <th>Assigned Doctor</th>
                  <th>Reason</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {appointments.map(a => (
                  <tr key={a.id}>
                    <td className="font-bold text-xs text-slate-900">
                      {a.appointment_date} · {a.appointment_time?.slice(0,5)}
                    </td>
                    <td className="font-bold text-slate-800">{a.patient_name} ({a.patient_code})</td>
                    <td className="text-xs text-slate-700">{a.doctor_name}</td>
                    <td className="text-xs text-slate-600">{a.reason}</td>
                    <td>
                      <span className="badge-blue capitalize">{a.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─── MODAL 1: Register Patient (with Duplicate Prevention) ──────── */}
      {showRegisterModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4 animate-fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Register New Patient</h3>
                <p className="text-xs text-slate-500">Step 1: Patient journey registration with duplicate prevention</p>
              </div>
              <button onClick={() => { setShowRegisterModal(false); setDuplicateWarning(null) }} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            {duplicateWarning && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs space-y-2">
                <div className="flex items-center gap-2 font-bold">
                  <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  <span>Possible Duplicate Patient Detected!</span>
                </div>
                <p>
                  A record already exists for <strong>{duplicateWarning.full_name}</strong> (Code: <code>{duplicateWarning.patient_code}</code>, Phone: {duplicateWarning.phone}).
                </p>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowRegisterModal(false)
                      setDuplicateWarning(null)
                      setBookForm(prev => ({ ...prev, patient_id: duplicateWarning.id }))
                      setShowBookModal(true)
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold text-xs"
                  >
                    Use Existing Patient Record
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuplicateWarning(null)}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 text-amber-800 font-semibold text-xs"
                  >
                    Continue with New Registration
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleRegisterPatient} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="font-semibold text-slate-700 block mb-1">Full Legal Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ramesh Chandra"
                    value={regForm.full_name}
                    onChange={e => setRegForm({ ...regForm, full_name: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Date of Birth *</label>
                  <input
                    type="date"
                    required
                    value={regForm.date_of_birth}
                    onChange={e => setRegForm({ ...regForm, date_of_birth: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Gender *</label>
                  <select
                    value={regForm.gender}
                    onChange={e => setRegForm({ ...regForm, gender: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Blood Group *</label>
                  <select
                    value={regForm.blood_group}
                    onChange={e => setRegForm({ ...regForm, blood_group: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-white"
                  >
                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(bg => (
                      <option key={bg} value={bg}>{bg}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Contact Phone *</label>
                  <input
                    type="tel"
                    required
                    placeholder="+91 98765 43210"
                    value={regForm.phone}
                    onChange={e => setRegForm({ ...regForm, phone: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Email Address</label>
                  <input
                    type="email"
                    placeholder="patient@email.com"
                    value={regForm.email}
                    onChange={e => setRegForm({ ...regForm, email: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Emergency Contact</label>
                  <input
                    type="tel"
                    placeholder="+91 98765 00000"
                    value={regForm.emergency_contact}
                    onChange={e => setRegForm({ ...regForm, emergency_contact: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200"
                  />
                </div>

                <div className="col-span-2">
                  <label className="font-semibold text-slate-700 block mb-1">Residential Address</label>
                  <input
                    type="text"
                    placeholder="Street, City, Postal Code"
                    value={regForm.address}
                    onChange={e => setRegForm({ ...regForm, address: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Known Allergies</label>
                  <input
                    type="text"
                    placeholder="e.g. Penicillin, Sulfa"
                    value={regForm.allergies}
                    onChange={e => setRegForm({ ...regForm, allergies: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Past Medical History</label>
                  <input
                    type="text"
                    placeholder="e.g. Diabetes, Hypertension"
                    value={regForm.medical_history}
                    onChange={e => setRegForm({ ...regForm, medical_history: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => { setShowRegisterModal(false); setDuplicateWarning(null) }}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold shadow-md transition"
                >
                  Generate ID & Register
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL 2: Book Appointment & Assign Doctor ──────────────────── */}
      {showBookModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4 animate-fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Book Appointment & Assign Doctor</h3>
                <p className="text-xs text-slate-500">Step 2: Connect patient with attending clinical doctor</p>
              </div>
              <button onClick={() => setShowBookModal(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            <form onSubmit={handleBookAppointment} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Select Patient *</label>
                <select
                  required
                  value={bookForm.patient_id}
                  onChange={e => setBookForm({ ...bookForm, patient_id: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="">-- Choose Registered Patient --</option>
                  {patients.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.patient_code}) - {p.phone}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Assign Doctor (Specialty & Department) *</label>
                <select
                  required
                  value={bookForm.doctor_id}
                  onChange={e => setBookForm({ ...bookForm, doctor_id: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-white"
                >
                  {doctors.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.full_name} · {d.specialization || 'General Physician'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Appointment Date *</label>
                  <input
                    type="date"
                    required
                    value={bookForm.appointment_date}
                    onChange={e => setBookForm({ ...bookForm, appointment_date: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Time Slot *</label>
                  <select
                    value={bookForm.appointment_time}
                    onChange={e => setBookForm({ ...bookForm, appointment_time: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-white"
                  >
                    {['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '14:00', '14:30', '15:00', '15:30', '16:00'].map(t => (
                      <option key={t} value={t}>{t} AM/PM</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Primary Reason for Visit *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Fever, chest pain, routine checkup, diabetes review"
                  value={bookForm.reason}
                  onChange={e => setBookForm({ ...bookForm, reason: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Front Desk Notes</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Patient arriving by ambulance / requires wheelchair assistance"
                  value={bookForm.notes}
                  onChange={e => setBookForm({ ...bookForm, notes: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBookModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-md transition"
                >
                  Confirm Appointment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Role-Aware Chatbot Widget */}
      <HMSChatbotWidget role="receptionist" userName={profile?.full_name || 'Front Desk'} />
    </div>
  )
}
