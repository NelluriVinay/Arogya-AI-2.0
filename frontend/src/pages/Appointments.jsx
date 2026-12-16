import { useEffect, useState } from 'react'
import { supabase } from '../services/supabaseClient'
import { useAuth } from '../hooks/useAuth'
import { Plus, Search, X, Calendar, AlertCircle, Clock } from 'lucide-react'

export default function Appointments() {
  const { user, profile, isAdmin, isReceptionist, isDoctor, isPatient } = useAuth()
  const [appointments, setAppointments] = useState([])
  const [patients, setPatients] = useState([])
  const [doctors, setDoctors] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [form, setForm] = useState({
    patient_id: '', doctor_id: '', appointment_date: '',
    appointment_time: '', reason: '', notes: '',
  })

  const canBook = isAdmin || isReceptionist

  useEffect(() => {
    fetchData()
  }, [])

  async function fetchData() {
    setLoading(true)
    const queries = [
      supabase.from('appointments')
        .select('*, patients(full_name, patient_code), profiles!appointments_doctor_id_fkey(full_name, specialization)')
        .order('appointment_date', { ascending: false })
        .order('appointment_time'),
    ]
    if (canBook) {
      queries.push(supabase.from('patients').select('id, full_name, patient_code').order('full_name'))
      queries.push(supabase.from('profiles').select('id, full_name, specialization').eq('role', 'doctor').order('full_name'))
    } else if (isDoctor) {
      queries.push(Promise.resolve({ data: [] }))
      queries.push(Promise.resolve({ data: [] }))
    }
    const [apts, pats, docs] = await Promise.all(queries)
    // Filter based on role
    let data = apts.data ?? []
    if (isDoctor) data = data.filter(a => a.doctor_id === user?.id)
    if (isPatient) data = data.filter(a => a.patient_user_id === user?.id)
    setAppointments(data)
    setPatients(pats?.data ?? [])
    setDoctors(docs?.data ?? [])
    setLoading(false)
  }

  const filtered = appointments.filter(a => {
    const matchSearch = a.patients?.full_name?.toLowerCase().includes(search.toLowerCase()) ||
      a.patients?.patient_code?.includes(search) ||
      a.profiles?.full_name?.toLowerCase().includes(search.toLowerCase())
    const matchFilter = filter === 'all' || a.status === filter
    return matchSearch && matchFilter
  })

  function handleChange(e) {
    setForm(p => ({ ...p, [e.target.name]: e.target.value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!form.patient_id || !form.doctor_id || !form.appointment_date || !form.appointment_time) {
      setError('Please fill all required fields.')
      return
    }
    setSaving(true)
    const { error: err } = await supabase.from('appointments').insert([{
      ...form,
      status: 'scheduled',
      created_by: profile?.id,
    }])
    setSaving(false)
    if (err) { setError(err.message); return }
    setShowForm(false)
    setForm({ patient_id: '', doctor_id: '', appointment_date: '', appointment_time: '', reason: '', notes: '' })
    fetchData()
    await supabase.from('audit_events').insert([{
      user_id: profile?.id, action: 'create', table_name: 'appointments',
      description: `Booked appointment for patient ${form.patient_id}`,
    }])
  }

  async function updateStatus(id, status) {
    await supabase.from('appointments').update({ status }).eq('id', id)
    fetchData()
  }

  const statusBadge = {
    scheduled: 'badge-blue',
    completed: 'badge-green',
    cancelled: 'badge-red',
    pending: 'badge-yellow',
    'no-show': 'badge-gray',
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="page-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="page-title">Appointments</h1>
          <p className="page-subtitle">{filtered.length} appointment{filtered.length !== 1 ? 's' : ''}</p>
        </div>
        {canBook && (
          <button onClick={() => setShowForm(true)} className="btn-teal">
            <Plus className="w-4 h-4" /> Book Appointment
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="card py-3 px-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search patient or doctor…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="form-input pl-9"
          />
        </div>
        <div className="flex gap-2 flex-wrap">
          {['all','scheduled','completed','cancelled'].map(s => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                filter === s ? 'bg-healthcare-navy text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="card p-0 overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">{[1,2,3,4].map(i=><div key={i} className="h-12 bg-slate-100 rounded animate-pulse"/>)}</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16">
            <Calendar className="w-12 h-12 mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500">No appointments found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date & Time</th>
                  <th>Patient</th>
                  <th>Doctor</th>
                  <th>Reason</th>
                  <th>Status</th>
                  {(isAdmin || isDoctor) && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map(apt => (
                  <tr key={apt.id}>
                    <td>
                      <p className="font-medium text-slate-800">{new Date(apt.appointment_date+'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</p>
                      <p className="text-xs text-slate-400 flex items-center gap-1"><Clock className="w-3 h-3" />{apt.appointment_time?.slice(0,5)}</p>
                    </td>
                    <td>
                      <p className="font-medium text-slate-800">{apt.patients?.full_name}</p>
                      <p className="text-xs text-slate-400">{apt.patients?.patient_code}</p>
                    </td>
                    <td>
                      <p className="text-slate-700">Dr. {apt.profiles?.full_name}</p>
                      <p className="text-xs text-slate-400">{apt.profiles?.specialization}</p>
                    </td>
                    <td className="text-slate-500 text-xs max-w-[150px] truncate">{apt.reason ?? '—'}</td>
                    <td><span className={statusBadge[apt.status] ?? 'badge-gray'}>{apt.status}</span></td>
                    {(isAdmin || isDoctor) && (
                      <td>
                        <select
                          value={apt.status}
                          onChange={e => updateStatus(apt.id, e.target.value)}
                          className="text-xs border border-slate-200 rounded-lg px-2 py-1 text-slate-600 focus:outline-none focus:ring-1 focus:ring-teal-500"
                        >
                          {['scheduled','completed','cancelled','no-show'].map(s=><option key={s} value={s}>{s}</option>)}
                        </select>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Book Appointment Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="font-bold text-slate-900">Book Appointment</h2>
              <button onClick={() => setShowForm(false)}><X className="w-5 h-5 text-slate-400 hover:text-slate-600" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {error && (
                <div className="flex items-center gap-2 bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />{error}
                </div>
              )}
              <div className="form-group">
                <label className="form-label">Patient <span className="text-red-500">*</span></label>
                <select name="patient_id" value={form.patient_id} onChange={handleChange} className="form-select" required>
                  <option value="">Select patient</option>
                  {patients.map(p => <option key={p.id} value={p.id}>{p.full_name} ({p.patient_code})</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Doctor <span className="text-red-500">*</span></label>
                <select name="doctor_id" value={form.doctor_id} onChange={handleChange} className="form-select" required>
                  <option value="">Select doctor</option>
                  {doctors.map(d => <option key={d.id} value={d.id}>Dr. {d.full_name} — {d.specialization}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="form-group">
                  <label className="form-label">Date <span className="text-red-500">*</span></label>
                  <input type="date" name="appointment_date" value={form.appointment_date} onChange={handleChange} className="form-input" min={new Date().toISOString().split('T')[0]} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Time <span className="text-red-500">*</span></label>
                  <input type="time" name="appointment_time" value={form.appointment_time} onChange={handleChange} className="form-input" required />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Reason for Visit</label>
                <input name="reason" value={form.reason} onChange={handleChange} className="form-input" placeholder="Chief complaint / reason" />
              </div>
              <div className="form-group">
                <label className="form-label">Additional Notes</label>
                <textarea name="notes" value={form.notes} onChange={handleChange} rows={2} className="form-textarea" placeholder="Any special instructions or notes" />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowForm(false)} className="btn-outline">Cancel</button>
                <button type="submit" disabled={saving} className="btn-teal">{saving ? 'Booking…' : 'Book Appointment'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
