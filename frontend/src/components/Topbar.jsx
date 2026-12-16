import { Bell, Menu, Search } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

export default function Topbar({ onMenuClick }) {
  const { profile } = useAuth()
  const [searchQuery, setSearchQuery] = useState('')
  const navigate = useNavigate()

  const greeting = () => {
    const h = new Date().getHours()
    if (h < 12) return 'Good morning'
    if (h < 17) return 'Good afternoon'
    return 'Good evening'
  }

  return (
    <header className="sticky top-0 z-20 bg-white border-b border-healthcare-border px-4 md:px-6 h-16 flex items-center gap-4">
      {/* Mobile menu toggle */}
      <button
        onClick={onMenuClick}
        className="md:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors"
      >
        <Menu className="w-5 h-5" />
      </button>

      {/* Greeting */}
      <div className="hidden md:block">
        <p className="text-sm font-medium text-slate-800">
          {greeting()}, {profile?.full_name?.split(' ')[0] ?? 'User'} 👋
        </p>
        <p className="text-xs text-slate-400">
          {new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        </p>
      </div>

      {/* Quick Nav Links on Desktop */}
      <nav className="hidden lg:flex items-center gap-1.5 ml-6">
        <button
          onClick={() => navigate('/')}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition"
        >
          Home
        </button>
        <button
          onClick={() => navigate('/medical-records')}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-teal-700 hover:bg-teal-50 transition"
        >
          Medical Records
        </button>
        <button
          onClick={() => navigate('/ai-assistant')}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 hover:bg-indigo-50 transition"
        >
          AI Assistant
        </button>
        <button
          onClick={() => navigate('/hospital-management')}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-700 hover:bg-blue-50 transition"
        >
          Hospital Management
        </button>
      </nav>

      {/* Search */}
      <div className="flex-1 max-w-sm ml-auto md:ml-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search patients, appointments…"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-100 border border-transparent rounded-lg text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white transition"
          />
        </div>
      </div>

      {/* Notifications */}
      <button className="relative p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors">
        <Bell className="w-5 h-5" />
        <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-healthcare-teal rounded-full"></span>
      </button>

      {/* Avatar */}
      <div className="w-8 h-8 rounded-full bg-healthcare-navy flex items-center justify-center text-white text-sm font-semibold flex-shrink-0">
        {profile?.full_name?.[0]?.toUpperCase() ?? 'U'}
      </div>
    </header>
  )
}
