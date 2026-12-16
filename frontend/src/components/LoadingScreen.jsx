import { Activity } from 'lucide-react'

export default function LoadingScreen({ message = 'Loading your workspace…' }) {
  return (
    <div className="fixed inset-0 bg-white flex flex-col items-center justify-center gap-4 z-50 px-4">
      <div className="relative">
        <div className="w-16 h-16 rounded-2xl bg-slate-900 flex items-center justify-center shadow-lg">
          <Activity className="w-8 h-8 text-teal-400" />
        </div>
        <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-teal-500 rounded-full animate-ping" />
      </div>
      <div className="text-center">
        <p className="text-lg font-bold text-slate-900">Arogya</p>
        <p className="text-sm text-slate-500 mt-0.5">{message}</p>
      </div>
      <div className="flex gap-1.5 mt-2">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="w-2 h-2 bg-teal-600 rounded-full animate-bounce"
            style={{ animationDelay: `${i * 0.15}s` }}
          />
        ))}
      </div>
    </div>
  )
}
