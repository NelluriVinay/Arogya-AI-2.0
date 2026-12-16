import { useEffect, useState } from 'react'
import { supabase } from '../services/supabaseClient'
import { useAuth } from '../hooks/useAuth'
import { Pill, Plus, X, AlertCircle, CheckCircle, Clock, Search } from 'lucide-react'

export default function Prescriptions() {
  const { user, profile, isDoctor, isAdmin, isPatient } = useAuth()
  const [prescriptions, setPrescriptions] = useState([])
  const [patients, setPatients] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [search, setSearch] = useState('')
  const [form, setForm] = useState({
    patient_id: '', medications: '', dosage: '', frequency: '',
    duration: '', instructions: '', notes: '',
  })

  const canCreate = isDoctor || isAdmin

  useEffect(() => { fetchData() }, [user])

  async function fetchData() {
    setLoading(true)
    let query = supabase.from('prescriptions')
      .select('*, patients(full_name, patient_code), profiles!prescriptions_doctor_id_fkey(full_name)')
      .order('created_at', { ascending: false })
    if (isDoctor) query = query.eq('doctor_id', user?.id)
    if (isPatient) query = query.eq('patient_user_id', user?.id).eq('status', 'approved')

    const { data } = await query
    setPrescriptions(data ?? [])
    if (!isPatient) {
      const { data: pats } = await supabase.from('patients').select('id, full_name, patient_code').order('full_name')
      setPatients(pats ?? [])
    }
    setLoading(false)
  }

  const filtered = prescriptions.filter(p =>
    p.patients?.full_name?.toLowerCase().includes(search.toLowerCase()) ||
    p.medications?.toLowerCase().includes(search.toLowerCase())
  )

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!form.patient_id || !form.medications) {
      setError('Patient and medications are required.')
      return
    }
    setSaving(true)
    const { error: err } = await supabase.from('prescriptions').insert([{
      ...form,
      doctor_id: user?.id,
      status: 'draft',
    }])
    setSaving(false)
    if (err) { setError(err.message); return }
    setSuccess('Prescription saved as draft.')
    setShowForm(false)
    setForm({ patient_id: '', medications: '', dosage: '', frequency: '', duration: '', instructions: '', notes: '' })
    fetchData()
    setTimeout(() => setSuccess(''), 4000)
  }

  async function approvePrescription(id) {
    if (!isDoctor && !isAdmin) return
    await supabase.from('prescriptions').update({ status: 'approved', approved_at: new Date().toISOString() }).eq('id', id)
    fetchData()
  }

  const statusIcon = { draft: <Clock className="w-4 h-4 text-amber-500" />, approved: <CheckCircle className="w-4 h-4 text-emerald-500" />, cancelled: <X className="w-4 h-4 text-red-500" /> }
  const statusBadge = { draft: 'badge-yellow', approved: 'badge-green', cancelled: 'badge-red' }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="page-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="page-title">Prescriptions</h1>
          <p className="page-subtitle">{filtered.length} prescription{filtered.length !== 1 ? 's' : ''}</p>
        </div>
        {canCreate && (
          <button onClick={() => setShowForm(true)} className="btn-teal">
            <Plus className="w-4 h-4" /> New Prescription
          </button>
        )}
      </div>

      {success && <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 text-sm text-emerald-700 font-medium">✅ {success}</div>}

      {/* Search */}
      <div className="card py-3 px-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input type="text" placeholder="Search by patient or medication…" value={search} onChange={e => setSearch(e.target.value)} className="form-input pl-9" />
        </div>
      </div>

      {/* Prescriptions table */}
      <div className="card p-0 overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">{[1,2,3].map(i=><div key={i} className="h-12 bg-slate-100 rounded animate-pulse"/>)}</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16">
            <Pill className="w-12 h-12 mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500">No prescriptions found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Medications</th>
                  <th>Dosage / Frequency</th>
                  <th>Duration</th>
                  <th>Doctor</th>
                  <th>Status</th>
                  {(isDoctor || isAdmin) && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map(px => (
                  <tr key={px.id}>
                    <td>
                      <p className="font-medium text-slate-800">{px.patients?.full_name}</p>
                      <p className="text-xs text-slate-400">{px.patients?.patient_code}</p>
                    </td>
                    <td className="max-w-[180px]">
                      <p className="text-sm font-medium text-slate-800 truncate">{px.medications}</p>
                      {px.instructions && <p className="text-xs text-slate-400 truncate">{px.instructions}</p>}
                    </td>
                    <td className="text-sm text-slate-600">
                      {px.dosage && <p>{px.dosage}</p>}
                      {px.frequency && <p className="text-xs text-slate-400">{px.frequency}</p>}
                    </td>
                    <td className="text-slate-500 text-sm">{px.duration ?? '—'}</td>
                    <td className="text-slate-500 text-sm">Dr. {px.profiles?.full_name}</td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        {statusIcon[px.status]}
                        <span className={statusBadge[px.status] ?? 'badge-gray'}>{px.status}</span>
                      </div>
                    </td>
                    {(isDoctor || isAdmin) && (
                      <td>
                        {px.status === 'draft' && (
                          <button
                            onClick={() => approvePrescription(px.id)}
                            className="btn-teal btn-sm"
                          >
                            <CheckCircle className="w-3 h-3" /> Approve
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* New Prescription Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg my-4">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="font-bold text-slate-900">New Prescription</h2>
              <button onClick={() => setShowForm(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto max-h-[70vh]">
              {error && (
                <div className="flex items-center gap-2 bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm">
                  <AlertCircle className="w-4 h-4" />{error}
                </div>
              )}
              <div className="form-group">
                <label className="form-label">Patient <span className="text-red-500">*</span></label>
                <select value={form.patient_id} onChange={e => setForm(p=>({...p, patient_id:e.target.value}))} className="form-select" required>
                  <option value="">Select patient</option>
                  {patients.map(p => <option key={p.id} value={p.id}>{p.full_name} ({p.patient_code})</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Medications <span className="text-red-500">*</span></label>
                <textarea value={form.medications} onChange={e => setForm(p=>({...p, medications:e.target.value}))} rows={3} className="form-textarea" placeholder="List medications, one per line&#10;e.g. Metformin 500mg&#10;Atorvastatin 10mg" required />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="form-group">
                  <label className="form-label">Dosage</label>
                  <input value={form.dosage} onChange={e => setForm(p=>({...p, dosage:e.target.value}))} className="form-input" placeholder="500mg, 1 tablet" />
                </div>
                <div className="form-group">
                  <label className="form-label">Frequency</label>
                  <input value={form.frequency} onChange={e => setForm(p=>({...p, frequency:e.target.value}))} className="form-input" placeholder="Twice daily with meals" />
                </div>
                <div className="form-group">
                  <label className="form-label">Duration</label>
                  <input value={form.duration} onChange={e => setForm(p=>({...p, duration:e.target.value}))} className="form-input" placeholder="7 days, 1 month" />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Special Instructions</label>
                <textarea value={form.instructions} onChange={e => setForm(p=>({...p, instructions:e.target.value}))} rows={2} className="form-textarea" placeholder="Take after food, avoid alcohol…" />
              </div>
              <div className="form-group">
                <label className="form-label">Doctor's Notes</label>
                <textarea value={form.notes} onChange={e => setForm(p=>({...p, notes:e.target.value}))} rows={2} className="form-textarea" placeholder="Clinical rationale, follow-up instructions…" />
              </div>
              <p className="text-xs text-amber-600 bg-amber-50 rounded-lg px-3 py-2">
                ⚠️ Prescription will be saved as <strong>draft</strong> until you review and approve it.
              </p>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowForm(false)} className="btn-outline">Cancel</button>
                <button type="submit" disabled={saving} className="btn-teal">{saving ? 'Saving…' : 'Save as Draft'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
