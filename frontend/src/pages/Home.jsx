import { useState } from 'react'
import { Link } from 'react-router-dom'
import { OLLAMA_TEXT_MODEL } from '../config/ollamaConfig.js'
import { useAuth } from '../hooks/useAuth'
import {
  FileText, Bot, Building2, ArrowRight, ShieldCheck,
  Sparkles, Activity, Plus, HeartPulse, Brain, Lock,
  Phone, Mail, MapPin, X, CheckCircle2, ChevronRight, LogOut
} from 'lucide-react'

export default function Home() {
  const [modalContent, setModalContent] = useState(null) // 'about' | 'features' | 'contact' | null
  const { user, userProfile, signOut } = useAuth()

  const cards = [
    {
      id: 'medical-records',
      title: 'Medical Reports Vault',
      description: 'Sign in with Google to upload, preview, and organize your private PDF medical reports with encrypted storage and explicit consent control.',
      route: '/medical-records',
      accentColor: 'teal',
      // Logo: Rounded teal square with medical document + plus badge in circle
      icon: (
        <div className="relative">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-teal-400 to-emerald-500 flex items-center justify-center text-white shadow-lg shadow-teal-500/25 group-hover:scale-105 transition-transform duration-300">
            <FileText className="w-8 h-8" />
          </div>
          <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-teal-600 border-2 border-white flex items-center justify-center text-white shadow">
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
          </div>
        </div>
      ),
      cardBorder: 'hover:border-teal-400',
      buttonBg: 'bg-teal-600 hover:bg-teal-700 text-white',
      badgeColor: 'bg-teal-50 text-teal-700 border-teal-200',
      cardShadow: 'hover:shadow-teal-100/80',
    },
    {
      id: 'ai-assistant',
      title: 'Medical AI Chatbot Assistant',
      description: `Google-authenticated AI medical assistant with saved conversation history and Vault PDF report analysis, powered locally by Ollama (${OLLAMA_TEXT_MODEL}).`,
      route: '/ai-assistant',
      accentColor: 'violet',
      // Logo: Rounded violet/blue container with cute robot / brain symbol + sparkles
      icon: (
        <div className="relative">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 via-purple-600 to-violet-500 flex items-center justify-center text-white shadow-lg shadow-purple-500/25 group-hover:scale-105 transition-transform duration-300">
            <Bot className="w-8 h-8" />
          </div>
          <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-purple-600 border-2 border-white flex items-center justify-center text-white shadow">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
        </div>
      ),
      cardBorder: 'hover:border-purple-400',
      buttonBg: 'bg-indigo-600 hover:bg-indigo-700 text-white',
      badgeColor: 'bg-purple-50 text-purple-700 border-purple-200',
      cardShadow: 'hover:shadow-purple-100/80',
    },
    {
      id: 'hospital-management',
      title: 'Hospital Management',
      description: 'Dedicated clinical platform connecting Receptionists, Doctors, Lab Technicians, Pharmacists, Patients, and Hospital Admins.',
      route: '/hospital-management',
      accentColor: 'blue',
      // Logo: 3D Hospital building with red cross
      icon: (
        <div className="relative">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-500 to-sky-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/25 group-hover:scale-105 transition-transform duration-300">
            <Building2 className="w-8 h-8" />
          </div>
          <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-red-500 border-2 border-white flex items-center justify-center text-white shadow">
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
          </div>
        </div>
      ),
      cardBorder: 'hover:border-blue-400',
      buttonBg: 'bg-blue-600 hover:bg-blue-700 text-white',
      badgeColor: 'bg-blue-50 text-blue-700 border-blue-200',
      cardShadow: 'hover:shadow-blue-100/80',
    },
  ]

  return (
    <div className="min-h-screen bg-[#F0F7FD] flex flex-col relative overflow-x-hidden selection:bg-teal-500 selection:text-white font-sans">
      {/* Background Hospital Hero Imagery (matching reference image) */}
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
        <img
          src="/hospital_hero_bg.jpg"
          alt="Modern Hospital Architecture"
          className="w-full h-[520px] md:h-[620px] object-cover object-top opacity-35 mix-blend-multiply"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#F0F7FD]/70 via-[#F0F7FD]/90 to-[#F0F7FD]" />
      </div>

      {/* Top Header Navigation */}
      <header className="relative z-10 w-full max-w-7xl mx-auto px-6 py-6 flex items-center justify-between">
        {/* Brand Logo */}
        <Link to="/" className="flex items-center gap-3 group">
          <div className="w-10 h-10 rounded-xl bg-healthcare-teal flex items-center justify-center text-white shadow-md shadow-teal-600/30 group-hover:scale-105 transition">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <div className="text-slate-900 font-extrabold text-xl tracking-tight flex items-center gap-1.5">
              <span>Arogya</span>
            </div>
            <div className="text-teal-700 text-[10px] font-bold tracking-widest uppercase">
              AI HEALTHCARE 2.0
            </div>
          </div>
        </Link>

        {/* Public Top Nav Links & Session Indicator */}
        <nav className="flex items-center gap-5 sm:gap-7 text-sm font-semibold text-slate-700">
          <button
            onClick={() => setModalContent('about')}
            className="hover:text-teal-700 transition"
          >
            About
          </button>
          <button
            onClick={() => setModalContent('features')}
            className="hover:text-teal-700 transition"
          >
            Features
          </button>
          <button
            onClick={() => setModalContent('contact')}
            className="hover:text-teal-700 transition"
          >
            Contact
          </button>

          {user && (
            <div className="hidden sm:flex items-center gap-2 pl-4 border-l border-slate-300/70">
              {userProfile?.avatar_url ? (
                <img
                  src={userProfile.avatar_url}
                  alt={userProfile.full_name || 'User'}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover border border-teal-300"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-teal-600 text-white text-xs font-bold flex items-center justify-center">
                  {(userProfile?.full_name || user.email || 'U').charAt(0).toUpperCase()}
                </div>
              )}
              <span className="text-xs font-bold text-slate-800 max-w-[130px] truncate">
                {userProfile?.full_name || user.email}
              </span>
              <button
                type="button"
                onClick={signOut}
                className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition"
                title="Sign Out"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </nav>
      </header>

      {/* Main Hero Content */}
      <main className="relative z-10 flex-1 max-w-7xl mx-auto px-6 pt-10 pb-20 flex flex-col items-center justify-center text-center">
        {/* Centered Hero Heading & Subtitle */}
        <div className="max-w-3xl space-y-4">
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-black text-slate-900 tracking-tight leading-tight">
            Your Health. <span className="text-healthcare-teal">Smarter Care.</span>
          </h1>
          <p className="text-slate-600 text-base sm:text-lg md:text-xl font-normal leading-relaxed max-w-2xl mx-auto">
            One secure platform for hospital operations, medical records, and AI-powered healthcare assistance.
          </p>
        </div>

        {/* 3 Main Action Cards (arranged horizontally on desktop) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8 mt-12 sm:mt-16 w-full max-w-5xl">
          {cards.map((card) => (
            <div
              key={card.id}
              className={`group bg-white/95 backdrop-blur-md rounded-3xl p-8 border border-white/80 shadow-md hover:shadow-2xl ${card.cardShadow} ${card.cardBorder} transition-all duration-300 flex flex-col justify-between items-center text-center transform hover:-translate-y-1.5`}
            >
              {/* Card Top: Icon & Text */}
              <div className="flex flex-col items-center space-y-5">
                {card.icon}
                <div>
                  <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                    {card.title}
                  </h2>
                  <p className="text-slate-600 text-sm leading-relaxed mt-2.5 max-w-xs">
                    {card.description}
                  </p>
                </div>
              </div>

              {/* Card Bottom: Open Module Button */}
              <div className="pt-8 w-full">
                <Link
                  to={card.route}
                  className={`w-full py-3.5 px-6 rounded-2xl font-semibold text-sm transition-all duration-200 flex items-center justify-center gap-2 shadow-sm hover:shadow group-hover:scale-[1.02] ${card.buttonBg}`}
                >
                  <span>Open Module</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </Link>
              </div>
            </div>
          ))}
        </div>

        {/* Security & System Info Footer Note */}
        <div className="mt-16 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/80 backdrop-blur-sm border border-slate-200 text-xs text-slate-600 shadow-sm">
          <ShieldCheck className="w-4 h-4 text-healthcare-teal" />
          <span>Role-Based Access Control • Local Ollama AI ({OLLAMA_TEXT_MODEL}) • Encrypted access controls</span>
        </div>
      </main>

      {/* Information Modals for About, Features, Contact */}
      {modalContent && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl animate-fade-in relative border border-slate-100">
            <button
              onClick={() => setModalContent(null)}
              className="absolute top-5 right-5 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition"
            >
              <X className="w-4 h-4" />
            </button>

            {modalContent === 'about' && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
                    <Activity className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">About Arogya AI 2.0</h3>
                    <p className="text-xs text-slate-500">Next-Generation Healthcare Technology</p>
                  </div>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Arogya 2.0 is an all-in-one clinical management suite unifying electronic medical records (EHR), multi-department hospital operations, and on-premise AI assistants running locally with zero cloud leakage.
                </p>
                <div className="p-3 bg-teal-50 rounded-2xl border border-teal-100 text-xs text-teal-900 space-y-1">
                  <p className="font-semibold">Key Capabilities:</p>
                  <p>• Multi-role permissions for Doctors, Patients, Receptionists & Labs</p>
                  <p>• Offline, private AI medical reasoning powered by Ollama</p>
                  <p>• Consent-driven clinical document governance</p>
                </div>
              </div>
            )}

            {modalContent === 'features' && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">Independent Architecture</h3>
                    <p className="text-xs text-slate-500">Three Decoupled Healthcare Systems</p>
                  </div>
                </div>
                <div className="space-y-2.5 text-xs text-slate-700">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <strong className="text-slate-900">1. Medical Records (Personal Health Vault)</strong>
                    <p className="text-slate-500 mt-0.5">Standalone open-access platform. Store personal health files in private bucket `medical-documents` with strict user-level Storage RLS and explicit consent control.</p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <strong className="text-slate-900">2. Medical AI Chatbot Assistant</strong>
                    <p className="text-slate-500 mt-0.5">Public chatbot that requires no login. Explains medical terms and concepts locally via Ollama ({OLLAMA_TEXT_MODEL}) without accessing private records.</p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <strong className="text-slate-900">3. Hospital Management System (HMS)</strong>
                    <p className="text-slate-500 mt-0.5">Dedicated clinical platform connecting Receptionists, Doctors, Lab Techs, Pharmacists, Patients, and Hospital Admins across hospital workflows.</p>
                  </div>
                </div>
              </div>
            )}

            {modalContent === 'contact' && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
                    <Phone className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">Hospital Support</h3>
                    <p className="text-xs text-slate-500">Healthcare Helpdesk</p>
                  </div>
                </div>
                <div className="space-y-3 text-sm text-slate-700">
                  <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <Mail className="w-4 h-4 text-teal-600" />
                    <span>support@arogya-healthcare.com</span>
                  </div>
                  <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <Phone className="w-4 h-4 text-teal-600" />
                    <span>+91 (080) 4567-8900 (24x7 Emergency)</span>
                  </div>
                  <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <MapPin className="w-4 h-4 text-teal-600" />
                    <span>Arogya Medical Center, Bengaluru, India</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
