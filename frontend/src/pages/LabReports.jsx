import { useEffect, useState, useRef } from 'react'
import { supabase } from '../services/supabaseClient'
import { useAuth } from '../hooks/useAuth'
import { Upload, FlaskConical, FileText, ExternalLink, AlertCircle, Plus, X, Eye } from 'lucide-react'

const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
const MAX_SIZE_MB = 10

export default function LabReports() {
  const { user, profile, isLabStaff, isDoctor, isAdmin, isPatient } = useAuth()
  const [reports, setReports] = useState([])
  const [patients, setPatients] = useState([])
  const [loading, setLoading] = useState(true)
  const [showUpload, setShowUpload] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [viewUrl, setViewUrl] = useState(null)
  const [search, setSearch] = useState('')
  const [form, setForm] = useState({
    patient_id: '', report_name: '', test_type: '', notes: '',
  })
  const fileRef = useRef()
  const [file, setFile] = useState(null)

  const canUpload = isLabStaff || isAdmin || isDoctor

  useEffect(() => { fetchData() }, [user])

  async function fetchData() {
    setLoading(true)
    let query = supabase.from('lab_reports')
      .select('*, patients(full_name, patient_code)')
      .order('created_at', { ascending: false })
    if (isPatient) query = query.eq('patient_user_id', user?.id)

    const { data } = await query
    setReports(data ?? [])
    if (!isPatient) {
      const { data: pats } = await supabase.from('patients').select('id, full_name, patient_code').order('full_name')
      setPatients(pats ?? [])
    }
    setLoading(false)
  }

  function handleFileChange(e) {
    const f = e.target.files[0]
    if (!f) return
    if (!ALLOWED_TYPES.includes(f.type)) {
      setError('Only PDF, JPEG, PNG and WebP files are allowed.')
      return
    }
    if (f.size > MAX_SIZE_MB * 1024 * 1024) {
      setError(`File must be under ${MAX_SIZE_MB} MB.`)
      return
    }
    setFile(f)
    setError('')
  }

  async function handleUpload(e) {
    e.preventDefault()
    setError('')
    if (!form.patient_id || !form.report_name || !file) {
      setError('Patient, report name and file are required.')
      return
    }
    setUploading(true)
    // Upload to private storage
    const ext = file.name.split('.').pop()
    const path = `reports/${form.patient_id}/${Date.now()}_${form.report_name.replace(/\s+/g, '_')}.${ext}`
    const { error: storageErr } = await supabase.storage
      .from('medical-reports')
      .upload(path, file, { upsert: false, contentType: file.type })

    if (storageErr) { setError(storageErr.message); setUploading(false); return }

    // Save metadata to DB
    const { error: dbErr } = await supabase.from('lab_reports').insert([{
      patient_id: form.patient_id,
      report_name: form.report_name,
      test_type: form.test_type,
      notes: form.notes,
      file_path: path,
      file_type: file.type,
      file_size: file.size,
      uploaded_by: user?.id,
      status: 'uploaded',
    }])

    setUploading(false)
    if (dbErr) { setError(dbErr.message); return }
    setSuccess('Report uploaded successfully!')
    setShowUpload(false)
    setForm({ patient_id: '', report_name: '', test_type: '', notes: '' })
    setFile(null)
    fetchData()
    setTimeout(() => setSuccess(''), 4000)
    await supabase.from('audit_events').insert([{
      user_id: user?.id, action: 'create', table_name: 'lab_reports',
      description: `Uploaded lab report: ${form.report_name} for patient ${form.patient_id}`,
    }])
  }

  async function getSignedUrl(filePath) {
    const { data, error } = await supabase.storage
      .from('medical-reports')
      .createSignedUrl(filePath, 60 * 10) // 10 minute expiry
    if (error) { alert('Failed to generate view URL: ' + error.message); return }
    setViewUrl(data.signedUrl)
  }

  const filtered = reports.filter(r =>
    r.report_name?.toLowerCase().includes(search.toLowerCase()) ||
    r.patients?.full_name?.toLowerCase().includes(search.toLowerCase()) ||
    r.test_type?.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="page-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="page-title">Lab Reports</h1>
          <p className="page-subtitle">{filtered.length} report{filtered.length !== 1 ? 's' : ''}</p>
        </div>
        {canUpload && (
          <button onClick={() => setShowUpload(true)} className="btn-teal">
            <Upload className="w-4 h-4" /> Upload Report
          </button>
        )}
      </div>

      {success && <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 text-sm text-emerald-700 font-medium">✅ {success}</div>}

      {/* Search */}
      <div className="card py-3 px-4">
        <input type="text" placeholder="Search by report name, patient, or test type…" value={search} onChange={e => setSearch(e.target.value)} className="form-input" />
      </div>

      {/* Reports grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {loading ? (
          [1,2,3].map(i => <div key={i} className="card h-36 animate-pulse bg-slate-100 border-0" />)
        ) : filtered.length === 0 ? (
          <div className="md:col-span-2 xl:col-span-3 card text-center py-16">
            <FlaskConical className="w-12 h-12 mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500">No lab reports found</p>
          </div>
        ) : filtered.map(r => (
          <div key={r.id} className="card hover:shadow-cardHover transition-shadow">
            <div className="flex items-start justify-between mb-3">
              <div className="w-10 h-10 rounded-xl bg-orange-50 flex items-center justify-center flex-shrink-0">
                <FileText className="w-5 h-5 text-orange-500" />
              </div>
              <span className={r.status === 'uploaded' ? 'badge-green' : r.status === 'pending' ? 'badge-yellow' : 'badge-blue'}>
                {r.status}
              </span>
            </div>
            <p className="font-semibold text-slate-900 mb-1 truncate">{r.report_name}</p>
            <p className="text-sm text-slate-500 mb-1">{r.patients?.full_name}</p>
            <p className="text-xs text-slate-400 mb-3">
              {r.test_type && <span className="badge-gray mr-2">{r.test_type}</span>}
              {new Date(r.created_at).toLocaleDateString('en-IN')}
            </p>
            {r.file_path && (
              <button
                onClick={() => getSignedUrl(r.file_path)}
                className="btn-outline btn-sm w-full justify-center"
              >
                <Eye className="w-3 h-3" /> View Report
              </button>
            )}
          </div>
        ))}
      </div>

      {/* PDF Viewer */}
      {viewUrl && (
        <div className="fixed inset-0 bg-black/80 z-50 flex flex-col">
          <div className="flex items-center justify-between bg-healthcare-navy px-4 py-3">
            <p className="text-white font-medium text-sm">Lab Report Viewer</p>
            <div className="flex gap-2">
              <a href={viewUrl} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm text-white border-white/20 hover:bg-white/10">
                <ExternalLink className="w-3 h-3" /> Open in tab
              </a>
              <button onClick={() => setViewUrl(null)} className="text-white/60 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <iframe src={viewUrl} className="flex-1 bg-white" title="Lab Report" />
        </div>
      )}

      {/* Upload Modal */}
      {showUpload && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="font-bold text-slate-900">Upload Lab Report</h2>
              <button onClick={() => setShowUpload(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleUpload} className="p-6 space-y-4">
              {error && (
                <div className="flex items-center gap-2 bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm">
                  <AlertCircle className="w-4 h-4" />{error}
                </div>
              )}
              <div className="form-group">
                <label className="form-label">Patient <span className="text-red-500">*</span></label>
                <select name="patient_id" value={form.patient_id} onChange={e => setForm(p=>({...p, patient_id: e.target.value}))} className="form-select" required>
                  <option value="">Select patient</option>
                  {patients.map(p => <option key={p.id} value={p.id}>{p.full_name} ({p.patient_code})</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Report Name <span className="text-red-500">*</span></label>
                <input value={form.report_name} onChange={e => setForm(p=>({...p, report_name: e.target.value}))} className="form-input" placeholder="e.g. CBC, Lipid Panel, HbA1c" required />
              </div>
              <div className="form-group">
                <label className="form-label">Test Type</label>
                <input value={form.test_type} onChange={e => setForm(p=>({...p, test_type: e.target.value}))} className="form-input" placeholder="Blood test, Urine analysis, X-ray…" />
              </div>
              <div className="form-group">
                <label className="form-label">Notes</label>
                <textarea value={form.notes} onChange={e => setForm(p=>({...p, notes: e.target.value}))} rows={2} className="form-textarea" placeholder="Lab notes or observations" />
              </div>
              <div className="form-group">
                <label className="form-label">Report File <span className="text-red-500">*</span></label>
                <div
                  className="border-2 border-dashed border-slate-200 rounded-xl p-6 text-center cursor-pointer hover:border-teal-400 hover:bg-teal-50 transition-colors"
                  onClick={() => fileRef.current?.click()}
                >
                  {file ? (
                    <div className="flex items-center justify-center gap-2 text-teal-600">
                      <FileText className="w-5 h-5" />
                      <span className="text-sm font-medium">{file.name}</span>
                      <span className="text-xs text-slate-400">({(file.size/1024/1024).toFixed(2)} MB)</span>
                    </div>
                  ) : (
                    <>
                      <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                      <p className="text-sm text-slate-500">Click to upload PDF, JPEG or PNG</p>
                      <p className="text-xs text-slate-400 mt-1">Max {MAX_SIZE_MB} MB</p>
                    </>
                  )}
                </div>
                <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={handleFileChange} className="hidden" />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowUpload(false)} className="btn-outline">Cancel</button>
                <button type="submit" disabled={uploading} className="btn-teal">
                  {uploading ? (
                    <span className="flex items-center gap-2"><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/>Uploading…</span>
                  ) : 'Upload Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
