import { Link } from 'react-router-dom'
import {
  Building2, Stethoscope, User, Calendar, FlaskConical, Pill,
  ArrowLeft, ArrowRight, ShieldCheck, Activity, Shield
} from 'lucide-react'

export default function HospitalRoleSelect() {
  const roles = [
    {
      id: 'admin',
      title: 'Administrator',
      roleCode: 'Admin',
      description: 'Hospital overview, manage staff accounts, inventory oversight, and system audit logs.',
      route: '/hospital-management/admin/login',
      accentColor: 'purple',
      badgeBg: 'bg-purple-500',
      btnBg: 'bg-purple-600 hover:bg-purple-700',
      borderHover: 'hover:border-purple-400',
      shadowHover: 'hover:shadow-purple-100',
      icon: (
        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-purple-100 border-4 border-purple-200/80 flex items-center justify-center text-purple-700 shadow-inner group-hover:scale-105 transition-transform duration-300">
          <Building2 className="w-8 h-8 sm:w-10 sm:h-10" />
        </div>
      ),
    },
    {
      id: 'receptionist',
      title: 'Receptionist',
      roleCode: 'Front Desk',
      description: 'Register patients, prevent duplicate records, schedule appointments, and triage check-in.',
      route: '/hospital-management/receptionist/login',
      accentColor: 'blue',
      badgeBg: 'bg-blue-500',
      btnBg: 'bg-blue-600 hover:bg-blue-700',
      borderHover: 'hover:border-blue-400',
      shadowHover: 'hover:shadow-blue-100',
      icon: (
        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-blue-100 border-4 border-blue-200/80 flex items-center justify-center text-blue-700 shadow-inner group-hover:scale-105 transition-transform duration-300">
          <Calendar className="w-8 h-8 sm:w-10 sm:h-10" />
        </div>
      ),
    },
    {
      id: 'doctor',
      title: 'Doctor',
      roleCode: 'Clinician',
      description: 'Open consultations, evaluate symptoms, order lab tests, and issue signed prescriptions.',
      route: '/hospital-management/doctor/login',
      accentColor: 'teal',
      badgeBg: 'bg-teal-500',
      btnBg: 'bg-teal-600 hover:bg-teal-700',
      borderHover: 'hover:border-teal-400',
      shadowHover: 'hover:shadow-teal-100',
      icon: (
        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-teal-100 border-4 border-teal-200/80 flex items-center justify-center text-teal-700 shadow-inner group-hover:scale-105 transition-transform duration-300">
          <Stethoscope className="w-8 h-8 sm:w-10 sm:h-10" />
        </div>
      ),
    },
    {
      id: 'patient',
      title: 'Patient',
      roleCode: 'Care Recipient',
      description: 'View care history, track scheduled appointments, released lab reports, and active prescriptions.',
      route: '/hospital-management/patient/login',
      accentColor: 'emerald',
      badgeBg: 'bg-emerald-500',
      btnBg: 'bg-emerald-600 hover:bg-emerald-700',
      borderHover: 'hover:border-emerald-400',
      shadowHover: 'hover:shadow-emerald-100',
      icon: (
        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-emerald-100 border-4 border-emerald-200/80 flex items-center justify-center text-emerald-700 shadow-inner group-hover:scale-105 transition-transform duration-300">
          <User className="w-8 h-8 sm:w-10 sm:h-10" />
        </div>
      ),
    },
    {
      id: 'lab',
      title: 'Lab Technician',
      roleCode: 'Diagnostic Lab',
      description: 'Receive doctor test orders, track sample collection, record biomarker findings, and submit reports.',
      route: '/hospital-management/lab/login',
      accentColor: 'orange',
      badgeBg: 'bg-orange-500',
      btnBg: 'bg-orange-500 hover:bg-orange-600',
      borderHover: 'hover:border-orange-400',
      shadowHover: 'hover:shadow-orange-100',
      icon: (
        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-orange-100 border-4 border-orange-200/80 flex items-center justify-center text-orange-600 shadow-inner group-hover:scale-105 transition-transform duration-300">
          <FlaskConical className="w-8 h-8 sm:w-10 sm:h-10" />
        </div>
      ),
    },
    {
      id: 'pharmacy',
      title: 'Medical Shop / Pharmacy',
      roleCode: 'Pharmacist',
      description: 'View released prescriptions, verify authorized prescriber, manage stock, and record dispensing.',
      route: '/hospital-management/pharmacy/login',
      accentColor: 'indigo',
      badgeBg: 'bg-indigo-500',
      btnBg: 'bg-indigo-600 hover:bg-indigo-700',
      borderHover: 'hover:border-indigo-400',
      shadowHover: 'hover:shadow-indigo-100',
      icon: (
        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-indigo-100 border-4 border-indigo-200/80 flex items-center justify-center text-indigo-700 shadow-inner group-hover:scale-105 transition-transform duration-300">
          <Pill className="w-8 h-8 sm:w-10 sm:h-10" />
        </div>
      ),
    },
  ]

  return (
    <div className="min-h-screen bg-[#F0F7FD] flex flex-col justify-between p-4 sm:p-6 md:p-8 font-sans">
      {/* Top Header */}
      <header className="max-w-7xl w-full mx-auto flex items-center justify-between pb-6">
        <Link to="/" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-600/30">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <div className="text-slate-900 font-extrabold text-lg tracking-tight">Arogya</div>
            <div className="text-blue-700 text-[10px] font-bold tracking-widest uppercase">
              HOSPITAL MANAGEMENT
            </div>
          </div>
        </Link>

        <Link
          to="/"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:text-blue-700 bg-white/80 hover:bg-white border border-slate-200 shadow-sm transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </Link>
      </header>

      {/* Main Section: Choose Your Login — 6 Connected Roles */}
      <main className="max-w-7xl w-full mx-auto my-auto py-6">
        <div className="text-center space-y-2 mb-8 sm:mb-10">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-100/80 text-blue-800 text-xs font-semibold mb-2">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Role-Based Access Control</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
            Choose Your Healthcare Portal
          </h1>
          <p className="text-slate-600 text-xs sm:text-sm max-w-lg mx-auto">
            Select your clinical or administrative role to access authorized hospital operations
          </p>
        </div>

        {/* 6 Role Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {roles.map((role) => (
            <div
              key={role.id}
              className={`group bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/90 shadow-md hover:shadow-xl ${role.shadowHover} ${role.borderHover} transition-all duration-300 flex flex-col justify-between items-center text-center transform hover:-translate-y-1`}
            >
              <div className="flex flex-col items-center space-y-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50 px-2.5 py-1 rounded-full border border-slate-100">
                  {role.roleCode}
                </span>
                {role.icon}
                <div>
                  <h3 className="text-xl font-bold text-slate-900 group-hover:text-blue-700 transition">
                    {role.title}
                  </h3>
                  <p className="text-slate-500 text-xs sm:text-sm leading-relaxed mt-2 min-h-[40px]">
                    {role.description}
                  </p>
                </div>
              </div>

              <div className="pt-6 w-full">
                <Link
                  to={role.route}
                  className={`w-full py-3 px-4 rounded-xl text-white font-semibold text-sm transition-all duration-200 flex items-center justify-center gap-2 shadow-sm ${role.btnBg}`}
                >
                  <span>Access {role.title} Portal</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </main>

      {/* Footer */}
      <footer className="max-w-7xl w-full mx-auto pt-8 text-center text-xs text-slate-500">
        Arogya 2.0 • 6-Role Clinical Workflow Architecture & Data Isolation System
      </footer>
    </div>
  )
}
