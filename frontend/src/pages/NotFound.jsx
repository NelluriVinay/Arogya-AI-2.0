import { Link } from 'react-router-dom'
import { Activity, Home } from 'lucide-react'

export default function NotFound() {
  return (
    <div className="min-h-screen bg-healthcare-bg flex items-center justify-center p-6">
      <div className="text-center max-w-sm">
        <div className="w-20 h-20 bg-healthcare-navy rounded-3xl flex items-center justify-center mx-auto mb-6">
          <Activity className="w-10 h-10 text-healthcare-teal" />
        </div>
        <h1 className="text-6xl font-bold text-slate-200 mb-2">404</h1>
        <h2 className="text-2xl font-bold text-slate-800 mb-2">Page Not Found</h2>
        <p className="text-slate-500 mb-8">The page you're looking for doesn't exist or you don't have access to it.</p>
        <Link to="/dashboard" className="btn-teal mx-auto">
          <Home className="w-4 h-4" /> Go to Dashboard
        </Link>
      </div>
    </div>
  )
}
