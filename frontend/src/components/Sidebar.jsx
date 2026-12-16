import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import {
  Building2, FileText, Bot, X, Activity, ShieldCheck, Sparkles, Home, LayoutDashboard
} from 'lucide-react'

// Primary navigation: Home Dashboard + 3 Core Modules
const mainNavigationModules = [
  {
    to: '/',
    icon: Home,
    label: 'Home Dashboard',
    badge: 'Main',
    description: 'AI Healthcare Management Hub',
    exact: true,
  },
  {
    to: '/medical-records',
    icon: FileText,
    label: 'Medical Records',
    badge: 'Module 1',
    description: 'EHR, Lab Reports & Consent',
    exact: false,
  },
  {
    to: '/ai-assistant',
    icon: Bot,
    label: 'Medical AI Assistant',
    badge: 'Module 2',
    description: `Ollama ${OLLAMA_TEXT_MODEL} Local Engine`,
    exact: false,
  },
  {
    to: '/hospital-management',
    icon: Building2,
    label: 'Hospital Management',
    badge: 'Module 3',
    description: 'Admissions, Staff & Appointments',
    exact: false,
  },
]

const roleLabels = {
  admin: 'Administrator',
  receptionist: 'Receptionist',
  doctor: 'Doctor',
  lab_staff: 'Lab Staff',
  patient: 'Patient',
}

const roleColors = {
  admin: 'bg-purple-500',
  receptionist: 'bg-blue-500',
  doctor: 'bg-teal-500',
  lab_staff: 'bg-orange-500',
  patient: 'bg-green-500',
}

export default function Sidebar({ isOpen, onClose }) {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const role = profile?.role ?? 'patient'

  const handleSignOut = async () => {
    await signOut()
    navigate('/login')
  }

  return (
    <aside className={`sidebar ${isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
      {/* Brand Logo */}
      <div className="flex items-center justify-between px-4 py-5 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 bg-healthcare-teal rounded-lg flex items-center justify-center shadow">
            <Activity className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="text-white font-bold text-lg leading-none">Arogya</div>
            <div className="text-blue-300 text-[10px] font-medium tracking-widest">HEALTHCARE 2.0</div>
          </div>
        </div>
        <button onClick={onClose} className="md:hidden text-blue-300 hover:text-white">
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Role Badge */}
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium text-white ${roleColors[role] || 'bg-teal-500'}`}>
          <ShieldCheck className="w-3.5 h-3.5" />
          {roleLabels[role] || 'User'}
        </div>
        <span className="text-[10px] font-mono text-blue-300/80">SECURE PORTAL</span>
      </div>

      {/* Primary Navigation: Exactly 3 Modules */}
      <div className="px-4 pt-4 pb-2">
        <p className="text-[10px] font-bold uppercase tracking-wider text-blue-300/60">
          Core Modules
        </p>
      </div>

      <nav className="flex-1 px-2.5 py-1 overflow-y-auto space-y-1.5">
        {mainNavigationModules.map(({ to, icon: Icon, label, badge, description, exact }) => (
          <NavLink
            key={to}
            to={to}
            end={exact}
            onClick={onClose}
            className={({ isActive }) =>
              `flex flex-col p-3 rounded-xl transition-all ${
                isActive
                  ? 'bg-healthcare-teal text-white shadow-lg shadow-teal-900/40 font-semibold'
                  : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`
            }
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Icon className="w-4 h-4 flex-shrink-0" />
                <span className="text-sm">{label}</span>
              </div>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/20 text-white">
                {badge}
              </span>
            </div>
            <p className="text-[11px] text-white/70 mt-1 pl-6.5">
              {description}
            </p>
          </NavLink>
        ))}
      </nav>

      {/* Ollama Local Engine Status Indicator */}
      <div className="px-4 py-3 mx-3 mb-2 rounded-xl bg-white/5 border border-white/10">
        <div className="flex items-center gap-2 text-xs text-slate-300 font-medium">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>Local Engine Active</span>
        </div>
        <p className="text-[10px] text-slate-400 mt-0.5">Ollama ({OLLAMA_TEXT_MODEL})</p>
      </div>

      {/* Profile & Logout */}
      <div className="border-t border-white/10 p-4">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-8 h-8 rounded-full bg-teal-500 flex items-center justify-center text-white text-sm font-semibold flex-shrink-0">
            {profile?.full_name?.[0]?.toUpperCase() ?? 'U'}
          </div>
          <div className="min-w-0">
            <div className="text-white text-sm font-medium truncate">{profile?.full_name ?? 'User'}</div>
            <div className="text-blue-300 text-xs truncate">{profile?.email ?? ''}</div>
          </div>
        </div>
        <button
          onClick={handleSignOut}
          className="w-full text-left text-xs text-red-300 hover:text-red-200 px-2 py-1.5 rounded hover:bg-white/5 transition-colors"
        >
          Sign out
        </button>
      </div>
    </aside>
  )
}
import { OLLAMA_TEXT_MODEL } from '../config/ollamaConfig.js'
