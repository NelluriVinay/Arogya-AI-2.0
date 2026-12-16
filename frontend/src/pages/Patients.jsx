import { useEffect, useState } from 'react'
import { supabase } from '../services/supabaseClient'
import { useAuth } from '../hooks/useAuth'
import { Plus, Search, X, User, AlertCircle, ChevronDown, Filter } from 'lucide-react'

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
const GENDERS = ['Male', 'Female', 'Other', 'Prefer not to say']

function generatePatientCode() {
  const prefix = 'PAT'
  const rand = Math.floor(100000 + Math.random() * 900000)
  return `${prefix}-${rand}`
}

export default function Patients() {
  const { profile, isAdmin, isReceptionist, isDoctor } = useAuth()
  const [patients, setPatients] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [form, setForm] = useState({
    full_name: '', date_of_birth: '', gender: '', blood_group: '',
    phone: '', email: '', address: '', emergency_contact: '', allergies: '', medical_history: '',
  })

  const canRegister = isAdmin || isReceptionist

  useEffect(() => { fetchPatients() }, [])

  async function fetchPatients() {
    setLoading(true)
    const { data, error } = await supabase
      .from('patients')
      .select('*')
      .order('created_at', { ascending: false })
    if (!error) setPatients(data ?? [])
    setLoading(false)
  }

  const filtered = patients.filter(p =>
    p.full_name?.toLowerCase().includes(search.toLowerCase()) ||
    p.patient_code?.toLowerCase().includes(search.toLowerCase()) ||
    p.phone?.includes(search)
  )

  function handleChange(e) {
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!form.full_name || !form.date_of_birth || !form.gender || !form.blood_group) {
      setError('Please fill in all required fields.')
      return
    }
    setSaving(true)
    const patient_code = generatePatientCode()
    const { error: err } = await supabase.from('patients').insert([{
      ...form,
      patient_code,
      registered_by: profile?.id,
    }])
    setSaving(false)
    if (err) { setError(err.message); return }
    setSuccess(`Patient registered! Code: ${patient_code}`)
    setShowForm(false)
    setForm({ full_name: '', date_of_birth: '', gender: '', blood_group: '', phone: '', email: '', address: '', emergency_contact: '', allergies: '', medical_history: '' })
    fetchPatients()
    setTimeout(() => setSuccess(''), 5000)
    // Audit log
    await supabase.from('audit_events').insert([{
      user_id: profile?.id,
      action: 'create',
      table_name: 'patients',
      description: `Registered new patient: ${form.full_name} (${patient_code})`,
    }])
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="page-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="page-title">Patients</h1>
          <p className="page-subtitle">{filtered.length} patient{filtered.length !== 1 ? 's' : ''} found</p>
        </div>
        {canRegister && (
          <button onClick={() => setShowForm(true)} className="btn-teal">
            <Plus className="w-4 h-4" /> Register Patient
          </button>
        )}
      </div>

      {success && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 text-sm text-emerald-700 font-medium">
          ✅ {success}
        </div>
      )}

      {/* Search */}
      <div className="card py-3 px-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search by name, patient code, or phone…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="form-input pl-9"
          />
        </div>
      </div>

      {/* Patient table */}
      <div className="card p-0 overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">{[1,2,3,4,5].map(i=><div key={i} className="h-12 bg-slate-100 rounded animate-pulse"/>)}</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16">
            <User className="w-12 h-12 mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500 font-medium">No patients found</p>
            {canRegister && <p className="text-sm text-slate-400 mt-1">Register the first patient to get started</p>}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Code</th>
                  <th>DOB</th>
                  <th>Gender</th>
                  <th>Blood Group</th>
                  <th>Phone</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(p => (
                  <tr key={p.id} className="cursor-pointer">
                    <td>
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-teal-100 flex items-center justify-center text-teal-700 font-semibold text-sm flex-shrink-0">
                          {p.full_name?.[0]?.toUpperCase()}
                        </div>
                        <div>
                          <p className="font-medium text-slate-900">{p.full_name}</p>
                          {p.email && <p className="text-xs text-slate-400">{p.email}</p>}
                        </div>
                      </div>
                    </td>
                    <td><code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs font-mono">{p.patient_code}</code></td>
                    <td className="text-slate-500">{p.date_of_birth ? new Date(p.date_of_birth).toLocaleDateString('en-IN') : '—'}</td>
                    <td>{p.gender ?? '—'}</td>
                    <td>
                      <span className="badge bg-red-50 text-red-700 border border-red-100">{p.blood_group ?? '—'}</span>
                    </td>
                    <td className="text-slate-500">{p.phone ?? '—'}</td>
                    <td><span className="badge-green">Active</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Registration Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl my-4">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="font-bold text-slate-900">Register New Patient</h2>
              <button onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto max-h-[70vh]">
              {error && (
                <div className="flex items-center gap-2 bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="form-group sm:col-span-2">
                  <label className="form-label">Full Name <span className="text-red-500">*</span></label>
                  <input name="full_name" value={form.full_name} onChange={handleChange} className="form-input" placeholder="Patient's full name" required />
                </div>
                <div className="form-group">
                  <label className="form-label">Date of Birth <span className="text-red-500">*</span></label>
                  <input type="date" name="date_of_birth" value={form.date_of_birth} onChange={handleChange} className="form-input" required />
                </div>
                <div className="form-group">
                  <label className="form-label">Gender <span className="text-red-500">*</span></label>
                  <select name="gender" value={form.gender} onChange={handleChange} className="form-select" required>
                    <option value="">Select gender</option>
                    {GENDERS.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Blood Group <span className="text-red-500">*</span></label>
                  <select name="blood_group" value={form.blood_group} onChange={handleChange} className="form-select" required>
                    <option value="">Select blood group</option>
                    {BLOOD_GROUPS.map(bg => <option key={bg} value={bg}>{bg}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Phone Number</label>
                  <input name="phone" value={form.phone} onChange={handleChange} className="form-input" placeholder="+91 XXXXX XXXXX" />
                </div>
                <div className="form-group">
                  <label className="form-label">Email Address</label>
                  <input type="email" name="email" value={form.email} onChange={handleChange} className="form-input" placeholder="patient@email.com" />
                </div>
                <div className="form-group sm:col-span-2">
                  <label className="form-label">Address</label>
                  <textarea name="address" value={form.address} onChange={handleChange} rows={2} className="form-textarea" placeholder="Full address" />
                </div>
                <div className="form-group">
                  <label className="form-label">Emergency Contact</label>
                  <input name="emergency_contact" value={form.emergency_contact} onChange={handleChange} className="form-input" placeholder="Name: +91 XXXXX" />
                </div>
                <div className="form-group">
                  <label className="form-label">Known Allergies</label>
                  <input name="allergies" value={form.allergies} onChange={handleChange} className="form-input" placeholder="Penicillin, Pollen, etc." />
                </div>
                <div className="form-group sm:col-span-2">
                  <label className="form-label">Medical History (brief)</label>
                  <textarea name="medical_history" value={form.medical_history} onChange={handleChange} rows={3} className="form-textarea" placeholder="Hypertension, Diabetes, previous surgeries…" />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowForm(false)} className="btn-outline">Cancel</button>
                <button type="submit" disabled={saving} className="btn-teal">
                  {saving ? 'Saving…' : 'Register Patient'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
