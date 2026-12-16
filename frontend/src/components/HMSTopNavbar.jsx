import { useState, useEffect } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { hmsDataService } from '../services/hmsDataService'
import {
  Activity, Bell, User, LogOut, RefreshCw, ChevronDown,
  Building2, FileText, Bot, Shield, CheckCircle2,
  Calendar, Users, FlaskConical, Pill, Settings, LayoutDashboard,
  Menu, X
} from 'lucide-react'

const ROLE_NAV_ITEMS = {
  admin: [
    { label: 'Overview', route: '/hospital-management/admin?tab=overview', icon: LayoutDashboard },
    { label: 'Staff Management', route: '/hospital-management/admin?tab=staff', icon: Users },
    { label: 'Patients', route: '/hospital-management/admin?tab=patients', icon: Users },
    { label: 'Appointments', route: '/hospital-management/admin?tab=appointments', icon: Calendar },
    { label: 'Lab Oversight', route: '/hospital-management/admin?tab=lab', icon: FlaskConical },
    { label: 'Pharmacy & Stock', route: '/hospital-management/admin?tab=pharmacy', icon: Pill },
    { label: 'Audit Logs', route: '/hospital-management/admin?tab=audit', icon: Shield },
  ],
  doctor: [
    { label: 'My Schedule', route: '/hospital-management/doctor?tab=schedule', icon: Calendar },
    { label: 'Consultations', route: '/hospital-management/doctor?tab=consultations', icon: FileText },
    { label: 'Lab Results', route: '/hospital-management/doctor?tab=lab_results', icon: FlaskConical },
    { label: 'Prescriptions', route: '/hospital-management/doctor?tab=prescriptions', icon: Pill },
    { label: 'Patients', route: '/hospital-management/doctor?tab=patients', icon: Users },
  ],
  receptionist: [
    { label: 'Reception Desk', route: '/hospital-management/receptionist?tab=desk', icon: LayoutDashboard },
    { label: 'Register Patient', route: '/hospital-management/receptionist?tab=register', icon: Users },
    { label: 'Appointments', route: '/hospital-management/receptionist?tab=appointments', icon: Calendar },
    { label: 'Patient Directory', route: '/hospital-management/receptionist?tab=directory', icon: Users },
  ],
  lab_staff: [
    { label: 'Lab Worklist', route: '/hospital-management/lab?tab=worklist', icon: FlaskConical },
    { label: 'Test Results', route: '/hospital-management/lab?tab=results', icon: CheckCircle2 },
    { label: 'Test Catalogue', route: '/hospital-management/lab?tab=catalogue', icon: FileText },
  ],
  pharmacist: [
    { label: 'Dispensing Queue', route: '/hospital-management/pharmacy?tab=queue', icon: Pill },
    { label: 'Medicine Stock', route: '/hospital-management/pharmacy?tab=inventory', icon: LayoutDashboard },
    { label: 'Dispense History', route: '/hospital-management/pharmacy?tab=history', icon: FileText },
  ],
  patient: [
    { label: 'My Care', route: '/hospital-management/patient?tab=overview', icon: LayoutDashboard },
    { label: 'Appointments', route: '/hospital-management/patient?tab=appointments', icon: Calendar },
    { label: 'Lab Reports', route: '/hospital-management/patient?tab=reports', icon: FlaskConical },
    { label: 'Prescriptions', route: '/hospital-management/patient?tab=prescriptions', icon: Pill },
  ],
}

const ROLE_COLORS = {
  admin: 'bg-purple-100 text-purple-800 border-purple-200',
  doctor: 'bg-teal-100 text-teal-800 border-teal-200',
  receptionist: 'bg-blue-100 text-blue-800 border-blue-200',
  lab_staff: 'bg-orange-100 text-orange-800 border-orange-200',
  pharmacist: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  patient: 'bg-slate-100 text-slate-800 border-slate-200',
}

export default function HMSTopNavbar() {
  const { user, profile, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [notifications, setNotifications] = useState([])
  const [showNotifications, setShowNotifications] = useState(false)
  const [showProfileMenu, setShowProfileMenu] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const rawRole = profile?.role ?? 'patient'
  const role = rawRole === 'lab' ? 'lab_staff' : rawRole === 'pharmacy' ? 'pharmacist' : rawRole

  useEffect(() => {
    fetchNotifications()
    const interval = setInterval(fetchNotifications, 10000)
    return () => clearInterval(interval)
  }, [role, user])

  async function fetchNotifications() {
    try {
      const data = await hmsDataService.getNotifications(role, user?.id)
      setNotifications(data || [])
    } catch (_) {}
  }

  const unreadCount = notifications.filter(n => !n.is_read).length

  const handleMarkAsRead = async (id) => {
    await hmsDataService.markNotificationAsRead(id)
    fetchNotifications()
  }

  const handleSignOut = async () => {
    await signOut()
    navigate('/login')
  }

  const navItems = ROLE_NAV_ITEMS[role] || ROLE_NAV_ITEMS.patient

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-sm font-sans">
      {/* Top Tier: Brand, Core Modules, Notifications, User */}
      <div className="w-full px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand Logo */}
        <div className="flex items-center gap-3">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-10 h-10 rounded-xl bg-healthcare-navy group-hover:bg-healthcare-navydark flex items-center justify-center text-white shadow-md transition">
              <Activity className="w-5 h-5 text-teal-400" />
            </div>
            <div>
              <div className="text-slate-900 font-extrabold text-lg leading-tight tracking-tight flex items-center gap-1">
                <span>Arogya</span>
                <span className="text-teal-600 font-bold">2.0</span>
              </div>
              <p className="text-[10px] text-slate-400 font-semibold tracking-wider uppercase">
                Hospital System
              </p>
            </div>
          </Link>
        </div>

        {/* Back to Home Button */}
        <div className="hidden lg:flex items-center gap-2 ml-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 border border-slate-200 transition"
          >
            <span>← Back to Home</span>
          </Link>
          <span className="text-[11px] font-semibold text-slate-400 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200/60">
            Hospital Operations Platform
          </span>
        </div>

        {/* Right Section: Notification, Role Badge, User Profile */}
        <div className="flex items-center gap-3 ml-auto">
          {/* Notifications Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                setShowNotifications(!showNotifications)
                setShowProfileMenu(false)
              }}
              className="relative p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition"
              title="Hospital Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-teal-600 text-white text-[10px] font-bold flex items-center justify-center animate-pulse">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Notifications Menu */}
            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 p-4 z-50 animate-fade-in">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-teal-600" />
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Live Hospital Updates
                    </h4>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {notifications.length} alerts
                  </span>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 mt-2">
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">
                      No notifications at this time
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => handleMarkAsRead(n.id)}
                        className={`p-2.5 rounded-xl cursor-pointer transition ${
                          n.is_read ? 'opacity-60 hover:bg-slate-50' : 'bg-teal-50/50 hover:bg-teal-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-bold text-slate-900">{n.title}</p>
                          <span className="text-[10px] text-slate-400 whitespace-nowrap">
                            {new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                          {n.message}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User Profile Pill & Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                setShowProfileMenu(!showProfileMenu)
                setShowNotifications(false)
              }}
              className="flex items-center gap-2.5 p-1.5 sm:px-3 sm:py-1.5 rounded-2xl hover:bg-slate-100 transition border border-transparent hover:border-slate-200"
            >
              <div className="w-8 h-8 rounded-xl bg-healthcare-navy text-white flex items-center justify-center font-bold text-xs shadow-sm">
                {profile?.full_name?.[0]?.toUpperCase() || 'U'}
              </div>
              <div className="hidden sm:block text-left">
                <p className="text-xs font-bold text-slate-900 leading-none truncate max-w-[120px]">
                  {profile?.full_name || 'Staff User'}
                </p>
                <span className={`inline-block text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.2 mt-0.5 rounded-md border ${ROLE_COLORS[role] || 'bg-slate-100'}`}>
                  {role.replace('_', ' ')}
                </span>
              </div>
              <ChevronDown className="hidden sm:block w-3.5 h-3.5 text-slate-400" />
            </button>

            {/* Profile Dropdown */}
            {showProfileMenu && (
              <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-2xl border border-slate-200 p-3 z-50 animate-fade-in text-xs">
                <div className="p-2 border-b border-slate-100">
                  <p className="font-bold text-slate-900">{profile?.full_name || 'User'}</p>
                  <p className="text-[11px] text-slate-500 truncate">{profile?.email}</p>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    <span className="text-[10px] font-semibold text-emerald-700 capitalize">
                      Active: {role.replace('_', ' ')}
                    </span>
                  </div>
                </div>

                <div className="pt-2 space-y-1">
                  <button
                    onClick={() => {
                      setShowProfileMenu(false)
                      navigate('/hospital-management')
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-blue-600" />
                    <span>Switch Portal / Role</span>
                  </button>
                  <button
                    onClick={handleSignOut}
                    className="w-full text-left px-3 py-2 rounded-xl text-red-600 hover:bg-red-50 flex items-center gap-2 font-medium"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mobile Menu Toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Lower Tier: Clean Role-Specific Navigation Menu (Replaces Left Sidebar) */}
      <div className="w-full bg-slate-50 border-t border-slate-200/80 px-4 sm:px-6 lg:px-8 py-2">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-2 flex items-center gap-1 flex-shrink-0">
            <Shield className="w-3.5 h-3.5 text-teal-600" />
            {role.replace('_', ' ')} PORTAL:
          </span>

          {navItems.map((item) => {
            const Icon = item.icon
            const isCurrent = location.pathname + location.search === item.route ||
              (location.pathname === item.route.split('?')[0] && !location.search && item.route.includes('tab=overview')) ||
              (location.pathname === item.route.split('?')[0] && !location.search && item.route.includes('tab=schedule')) ||
              (location.pathname === item.route.split('?')[0] && !location.search && item.route.includes('tab=desk')) ||
              (location.pathname === item.route.split('?')[0] && !location.search && item.route.includes('tab=worklist')) ||
              (location.pathname === item.route.split('?')[0] && !location.search && item.route.includes('tab=queue'))

            return (
              <Link
                key={item.label}
                to={item.route}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                  isCurrent
                    ? 'bg-healthcare-navy text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white border border-transparent hover:border-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                <span>{item.label}</span>
              </Link>
            )
          })}
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden p-4 bg-white border-t border-slate-200 space-y-2 animate-fade-in text-xs">
          <p className="font-bold text-slate-400 uppercase tracking-wider">Hospital Navigation</p>
          <div className="grid grid-cols-2 gap-2">
            <Link to="/" onClick={() => setMobileMenuOpen(false)} className="p-2 rounded-lg bg-slate-50 font-semibold text-slate-700">← Back to Home</Link>
            <Link to="/hospital-management" onClick={() => setMobileMenuOpen(false)} className="p-2 rounded-lg bg-blue-50 text-blue-800 font-semibold">Switch Portal</Link>
          </div>
        </div>
      )}
    </header>
  )
}
