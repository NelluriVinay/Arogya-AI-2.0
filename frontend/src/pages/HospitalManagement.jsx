import { useState, useEffect } from 'react'
import { useParams, Link, useNavigate, Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import {
  Building2, ShieldAlert, ArrowLeft, RefreshCw, LogOut,
  Stethoscope, User, Calendar, FlaskConical, Pill, Shield
} from 'lucide-react'

// Sub-dashboards
import AdminDashboard from './dashboards/AdminDashboard'
import ReceptionistDashboard from './dashboards/ReceptionistDashboard'
import DoctorDashboard from './dashboards/DoctorDashboard'
import LabDashboard from './dashboards/LabDashboard'
import PatientDashboard from './dashboards/PatientDashboard'
import PharmacyDashboard from './dashboards/PharmacyDashboard'
import HospitalRoleSelect from './HospitalRoleSelect'
import LoadingScreen from '../components/LoadingScreen'

export default function HospitalManagement({ targetRole }) {
  const { role: urlRole } = useParams()
  const activePortalRole = targetRole || urlRole

  const {
    user, profile, loading,
    isAdmin, isDoctor, isReceptionist, isLabStaff, isPatient, isPharmacist,
    signOut
  } = useAuth()
  const navigate = useNavigate()

  // 1. If auth is loading, render loading screen
  if (loading) return <LoadingScreen />

  // 2. If unauthenticated:
  if (!user) {
    if (activePortalRole) {
      // If user typed /hospital-management/:role directly while logged out, redirect to role login
      return <Navigate to={`/hospital-management/${activePortalRole}/login`} replace />
    }
    // Show role selection hub
    return <HospitalRoleSelect />
  }

  // 3. Authenticated: normalize user's assigned role
  const rawUserRole = profile?.role || 'patient'
  const userRole = rawUserRole === 'lab' ? 'lab_staff' : rawUserRole === 'pharmacy' ? 'pharmacist' : rawUserRole

  // If user opened /hospital-management without a specific portal subpath, redirect to their role's portal
  if (!activePortalRole) {
    const routeRole = userRole === 'lab_staff' ? 'lab' : userRole === 'pharmacist' ? 'pharmacy' : userRole
    return <Navigate to={`/hospital-management/${routeRole}`} replace />
  }

  // Normalize requested portal role
  const requestedPortal = activePortalRole === 'lab' ? 'lab_staff' : activePortalRole === 'pharmacy' ? 'pharmacist' : activePortalRole

  // 4. Role-Based Access Control & URL Tampering Prevention
  // Admin can supervise all portals. Other roles can only access their authorized portal.
  const isAuthorized = isAdmin || userRole === requestedPortal

  if (!isAuthorized) {
    const userPortalRoute = userRole === 'lab_staff' ? 'lab' : userRole === 'pharmacist' ? 'pharmacy' : userRole

    return (
      <div className="max-w-2xl mx-auto my-12 p-8 bg-white rounded-3xl shadow-xl border border-red-200 text-center space-y-5 animate-fade-in font-sans">
        <div className="w-16 h-16 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto shadow-inner">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-red-600 bg-red-50 px-3 py-1 rounded-full border border-red-200">
            Access Restricted · Role Guard
          </span>
          <h2 className="text-2xl font-black text-slate-900 mt-3">
            Unauthorized Portal Access
          </h2>
          <p className="text-slate-600 text-xs sm:text-sm mt-2 leading-relaxed">
            Your authenticated account is registered with the role: <strong className="text-slate-900 uppercase">{userRole.replace('_', ' ')}</strong>.
            You do not have administrative or clinical permissions to access the <strong className="text-slate-900 uppercase">{requestedPortal.replace('_', ' ')}</strong> portal.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-left space-y-1.5">
          <p className="font-semibold text-slate-700">Security Governance Policy:</p>
          <ul className="list-disc list-inside space-y-1 text-[11px]">
            <li>Clinical data and operations are isolated by verified role attributes.</li>
            <li>Role spoofing via URL modification or state editing is blocked by Row-Level Security.</li>
            <li>Switch to your authorized portal below or sign in with administrative credentials.</li>
          </ul>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2 justify-center">
          <button
            onClick={() => navigate(`/hospital-management/${userPortalRoute}`)}
            className="px-6 py-2.5 rounded-xl bg-healthcare-navy hover:bg-healthcare-navydark text-white font-bold text-xs shadow-md transition"
          >
            Go to My Authorized Portal ({userRole.replace('_', ' ')})
          </button>
          <button
            onClick={async () => {
              await signOut()
              navigate(`/hospital-management/${activePortalRole}/login`)
            }}
            className="px-6 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-semibold text-xs hover:bg-slate-50 transition"
          >
            Sign in as Different User
          </button>
        </div>
      </div>
    )
  }

  // 5. Render Authorized Portal
  switch (requestedPortal) {
    case 'admin':
      return <AdminDashboard />
    case 'doctor':
      return <DoctorDashboard />
    case 'receptionist':
      return <ReceptionistDashboard />
    case 'lab_staff':
      return <LabDashboard />
    case 'pharmacist':
      return <PharmacyDashboard />
    case 'patient':
      return <PatientDashboard />
    default:
      return <AdminDashboard />
  }
}
