import { Outlet } from 'react-router-dom'
import HMSTopNavbar from '../components/HMSTopNavbar'
import { useAuth } from '../hooks/useAuth'

export default function DashboardLayout() {
  const { user } = useAuth()

  // If user is unauthenticated (e.g. on module-specific login screens), render clean full screen
  if (!user) {
    return (
      <div className="min-h-screen bg-[#F0F7FD]">
        <Outlet />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      {/* Clean Top Navigation Bar (replaces left sidebar) */}
      <HMSTopNavbar />

      {/* Main Workspace (Full Available Width) */}
      <main className="flex-1 w-full p-4 sm:p-6 lg:p-8 animate-fade-in max-w-7xl mx-auto">
        <Outlet />
      </main>
    </div>
  )
}

