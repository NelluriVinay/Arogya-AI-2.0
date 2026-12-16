import { useEffect, useState } from 'react'
import { supabase } from '../services/supabaseClient'
import { useAuth } from '../hooks/useAuth'
import { UserCog, Plus, X, AlertCircle, Shield, Search, Edit2, Trash2 } from 'lucide-react'

const ROLES = ['admin', 'doctor', 'receptionist', 'lab_staff', 'patient']
const ROLE_LABELS = { admin: 'Administrator', doctor: 'Doctor', receptionist: 'Receptionist', lab_staff: 'Lab Staff', patient: 'Patient' }
const ROLE_COLORS = { admin: 'badge-red', doctor: 'badge-teal', receptionist: 'badge-blue', lab_staff: 'badge-yellow', patient: 'badge-green' }

export default function StaffManagement() {
  const { user, isAdmin } = useAuth()
  const [staff, setStaff] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showInvite, setShowInvite] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [editRole, setEditRole] = useState(null)
  const [form, setForm] = useState({ full_name: '', email: '', role: 'doctor', specialization: '' })

  useEffect(() => { fetchStaff() }, [])

  async function fetchStaff() {
    setLoading(true)
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false })
    setStaff(data ?? [])
    setLoading(false)
  }

  const filtered = staff.filter(s =>
    s.full_name?.toLowerCase().includes(search.toLowerCase()) ||
    s.email?.toLowerCase().includes(search.toLowerCase()) ||
    s.role?.includes(search.toLowerCase())
  )

  async function handleInvite(e) {
    e.preventDefault()
    setError('')
    if (!form.full_name || !form.email || !form.role) {
      setError('All required fields must be filled.')
      return
    }
    // Role escalation protection: only admin can assign admin role
    if (form.role === 'admin' && !isAdmin) {
      setError('You are not authorized to assign the admin role.')
      return
    }
    setSaving(true)
    // In a real system, this would send an invitation email via Supabase Auth admin API (Edge Function)
    // For demo, we just show a message
    setSaving(false)
    setSuccess(`Invitation would be sent to ${form.email}. In production, implement this via a Supabase Edge Function that uses the service-role key server-side.`)
    setShowInvite(false)
    setForm({ full_name: '', email: '', role: 'doctor', specialization: '' })
    setTimeout(() => setSuccess(''), 6000)
  }

  async function updateRole(profileId, newRole) {
    if (newRole === 'admin' && !isAdmin) {
      alert('You cannot assign admin role.')
      return
    }
    await supabase.from('profiles').update({ role: newRole }).eq('id', profileId)
    await supabase.from('audit_events').insert([{
      user_id: user?.id, action: 'update', table_name: 'profiles',
      description: `Changed role of profile ${profileId} to ${newRole}`,
    }])
    setEditRole(null)
    fetchStaff()
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="page-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="page-title flex items-center gap-2"><UserCog className="w-6 h-6 text-purple-500" /> Staff Management</h1>
          <p className="page-subtitle">Manage staff accounts and role assignments</p>
        </div>
        <button onClick={() => setShowInvite(true)} className="btn-primary">
          <Plus className="w-4 h-4" /> Invite Staff
        </button>
      </div>

      {success && <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 text-sm text-emerald-700">{success}</div>}

      {/* Security notice */}
      <div className="flex items-start gap-3 bg-blue-50 border border-blue-200 rounded-xl px-4 py-3">
        <Shield className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
        <p className="text-xs text-blue-700">
          <strong>Security:</strong> Role changes are logged. Only admins can assign admin roles. New staff accounts are created via secure email invitations — never through direct database access.
        </p>
      </div>

      {/* Search */}
      <div className="card py-3 px-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input type="text" placeholder="Search by name, email or role…" value={search} onChange={e => setSearch(e.target.value)} className="form-input pl-9" />
        </div>
      </div>

      {/* Staff table */}
      <div className="card p-0 overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">{[1,2,3,4].map(i=><div key={i} className="h-12 bg-slate-100 rounded animate-pulse"/>)}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>User</th><th>Email</th><th>Role</th><th>Specialization</th><th>Joined</th><th>Actions</th></tr></thead>
              <tbody>
                {filtered.map(s => (
                  <tr key={s.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-healthcare-navy flex items-center justify-center text-white text-sm font-semibold">
                          {s.full_name?.[0]?.toUpperCase() ?? '?'}
                        </div>
                        <p className="font-medium text-slate-800">{s.full_name ?? 'Unknown'}</p>
                      </div>
                    </td>
                    <td className="text-slate-500 text-sm">{s.email}</td>
                    <td>
                      {editRole === s.id ? (
                        <select
                          defaultValue={s.role}
                          onChange={e => updateRole(s.id, e.target.value)}
                          className="text-xs border border-slate-300 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-teal-500"
                        >
                          {ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                        </select>
                      ) : (
                        <span className={ROLE_COLORS[s.role] ?? 'badge-gray'}>{ROLE_LABELS[s.role] ?? s.role}</span>
                      )}
                    </td>
                    <td className="text-slate-500 text-sm">{s.specialization ?? '—'}</td>
                    <td className="text-slate-400 text-xs">{new Date(s.created_at).toLocaleDateString('en-IN')}</td>
                    <td>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setEditRole(editRole === s.id ? null : s.id)}
                          className="btn-outline btn-sm"
                          disabled={s.id === user?.id}
                        >
                          <Edit2 className="w-3 h-3" /> {editRole === s.id ? 'Done' : 'Edit Role'}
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

      {/* Invite Modal */}
      {showInvite && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="font-bold text-slate-900">Invite Staff Member</h2>
              <button onClick={() => setShowInvite(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleInvite} className="p-6 space-y-4">
              {error && (
                <div className="flex items-center gap-2 bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm">
                  <AlertCircle className="w-4 h-4" />{error}
                </div>
              )}
              <div className="form-group">
                <label className="form-label">Full Name <span className="text-red-500">*</span></label>
                <input value={form.full_name} onChange={e => setForm(p=>({...p, full_name:e.target.value}))} className="form-input" placeholder="Dr. Full Name" required />
              </div>
              <div className="form-group">
                <label className="form-label">Email Address <span className="text-red-500">*</span></label>
                <input type="email" value={form.email} onChange={e => setForm(p=>({...p, email:e.target.value}))} className="form-input" placeholder="staff@hospital.com" required />
              </div>
              <div className="form-group">
                <label className="form-label">Role <span className="text-red-500">*</span></label>
                <select value={form.role} onChange={e => setForm(p=>({...p, role:e.target.value}))} className="form-select">
                  {ROLES.filter(r => r !== 'admin' || isAdmin).map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                </select>
              </div>
              {form.role === 'doctor' && (
                <div className="form-group">
                  <label className="form-label">Specialization</label>
                  <input value={form.specialization} onChange={e => setForm(p=>({...p, specialization:e.target.value}))} className="form-input" placeholder="Cardiology, Neurology, General…" />
                </div>
              )}
              <p className="text-xs text-amber-600 bg-amber-50 rounded px-3 py-2">
                ⚙️ In production, this sends an email via Supabase Auth. Implement via Edge Function with service-role key (never in frontend).
              </p>
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => setShowInvite(false)} className="btn-outline">Cancel</button>
                <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Sending…' : 'Send Invitation'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
