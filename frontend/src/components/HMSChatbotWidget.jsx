import { useState, useEffect, useRef } from 'react'
import { OLLAMA_TEXT_MODEL } from '../config/ollamaConfig.js'
import {
  Bot, Send, X, Sparkles, AlertCircle, RefreshCw,
  ChevronDown, MessageSquare, Shield, HelpCircle, CheckCircle2
} from 'lucide-react'

const ROLE_PROMPTS = {
  admin: `You are the Arogya 2.0 Hospital Operations AI Assistant for Hospital Administrators.
Your role:
- Provide guidance on hospital administrative workflows, staff provisioning, and system auditing.
- Help navigate operational metrics (patient registrations, bed census, appointment volume).
- Clarify hospital compliance and data privacy regulations.
- Never reveal private clinical notes unless relevant to high-level compliance.`,

  receptionist: `You are the Arogya 2.0 Reception Desk AI Assistant.
Your role:
- Assist receptionists with patient registration, duplicate detection, and demographic entry.
- Guide appointment booking, doctor specialty selection, and patient check-in workflows.
- Explain scheduling policies and triage queue management.
- Do not provide clinical diagnoses or private medical records.`,

  doctor: `You are the Arogya 2.0 Clinical Decision Support AI Assistant for licensed doctors.
Your role:
- Explain lab biomarker reference intervals (CBC, LFT, KFT, HbA1c, Lipids, Thyroid).
- Assist with differential considerations, standard treatment guideline references, and drug interactions.
- Clarify hospital lab ordering and prescription sign-off procedures.
- REMINDER: All prescriptions and final clinical decisions must be explicitly signed off by the attending doctor. You cannot independently prescribe or diagnose.`,

  lab_staff: `You are the Arogya 2.0 Laboratory Technical Assistant.
Your role:
- Guide lab technicians through test protocols, specimen handling (EDTA, Serum, Urine), and turnaround times.
- Explain normal biomarker reference ranges and critical alert values.
- Guide status transitions: ordered -> sample_collected -> in_progress -> completed.
- You do not prescribe medications or alter doctor treatment plans.`,

  pharmacist: `You are the Arogya 2.0 Pharmacy Dispensing Assistant for certified pharmacists.
Your role:
- Assist with medicine inventory management, dosage forms, and standard dispensing verification.
- Help identify potential drug interactions, contraindications, and storage conditions.
- Explain partial dispensing and stock deduction rules.
- Pharmacists cannot independently alter doctor prescriptions without prescriber approval.`,

  patient: `You are the Arogya 2.0 Patient Care Health Assistant.
Your role:
- Explain released lab report values and medical terminology in compassionate, simple language.
- Explain dosage schedules (e.g. before meals, OD, BD) and general wellness tips.
- ALWAYS remind patients to consult their doctor for clinical advice.
- You cannot prescribe, diagnose, or view unreleased draft reports.`
}

const ROLE_SUGGESTIONS = {
  admin: [
    'How do I audit staff dispensing activities?',
    'Explain the role permission hierarchy',
    'How are daily appointment metrics computed?'
  ],
  receptionist: [
    'How to avoid duplicate patient registration?',
    'What information is required to book an appointment?',
    'How do I check in an arriving patient?'
  ],
  doctor: [
    'What are normal reference intervals for CBC?',
    'How to order a STAT lab test for urgent care?',
    'Explain contraindications for Atorvastatin with antibiotics'
  ],
  lab_staff: [
    'What are specimen requirements for Lipid Profile?',
    'Explain critical alert flags in Hematology',
    'How do I upload and attach lab reports?'
  ],
  pharmacist: [
    'How to verify stock before dispensing medicines?',
    'What is the standard adult dose for Paracetamol?',
    'How is partial dispensing recorded in the audit log?'
  ],
  patient: [
    'What does a normal HbA1c level mean?',
    'How should I take my prescribed medications?',
    'How do I download my approved laboratory reports?'
  ]
}

export default function HMSChatbotWidget({ role = 'doctor', userName = 'User' }) {
  const [isOpen, setIsOpen] = useState(false)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [ollamaStatus, setOllamaStatus] = useState('checking') // 'online' | 'offline' | 'checking'
  const [messages, setMessages] = useState([])
  const messagesEndRef = useRef(null)

  const normalizedRole = role === 'lab' ? 'lab_staff' : role === 'pharmacy' ? 'pharmacist' : role

  useEffect(() => {
    // Set initial welcome message based on role
    const welcome = `Hello ${userName}! I'm your **Arogya 2.0 ${getRoleLabel(normalizedRole)} AI Assistant**, powered by local Ollama (\`${OLLAMA_TEXT_MODEL}\`). How can I help you today?`
    setMessages([{ role: 'assistant', content: welcome }])
    checkOllama()
  }, [role, userName])

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, isOpen])

  async function checkOllama() {
    try {
      const res = await fetch('/ollama/api/tags')
      if (res.ok) setOllamaStatus('online')
      else setOllamaStatus('offline')
    } catch {
      setOllamaStatus('offline')
    }
  }

  function getRoleLabel(r) {
    switch (r) {
      case 'admin': return 'Hospital Admin'
      case 'receptionist': return 'Reception Desk'
      case 'doctor': return 'Clinical'
      case 'lab_staff': return 'Laboratory'
      case 'pharmacist': return 'Pharmacy'
      case 'patient': return 'Personal Care'
      default: return 'Healthcare'
    }
  }

  async function handleSend(textToSend = null) {
    const text = (textToSend || input).trim()
    if (!text || loading) return

    const userMessage = { role: 'user', content: text }
    const updatedMessages = [...messages, userMessage]
    setMessages(updatedMessages)
    setInput('')
    setLoading(true)

    const basePrompt = ROLE_PROMPTS[normalizedRole] || ROLE_PROMPTS.doctor
    const systemPrompt = `${basePrompt}\nSTRICT LANGUAGE RULE: Respond ONLY in clear English using standard Latin letters, numbers, and medical units. Never output Chinese, Japanese, or other non-English scripts.`

    const estimateTokens = (str) => Math.ceil((str || '').length / 3)
    const maxInputTokens = 4096 - 400 - 192
    const systemTokens = estimateTokens(systemPrompt) + 12
    const latestMsg = { role: 'user', content: text }
    const latestTokens = estimateTokens(latestMsg.content) + 12

    if (systemTokens + latestTokens > maxInputTokens) {
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: '⚠️ **Message Too Long**\n\nYour message exceeds the local 4096-token context limit. Please shorten your question and try again.',
          isError: true
        }
      ])
      setLoading(false)
      return
    }

    const priorCandidates = messages.filter(m => !m.isError).slice(-5).map(m => ({ role: m.role, content: m.content }))
    const keptPrior = []
    let runningTokens = systemTokens + latestTokens
    for (let i = priorCandidates.length - 1; i >= 0; i -= 1) {
      const turn = priorCandidates[i]
      const t = estimateTokens(turn.content) + 12
      if (runningTokens + t <= maxInputTokens) {
        keptPrior.unshift(turn)
        runningTokens += t
      } else {
        break
      }
    }

    const conversationHistory = [
      { role: 'system', content: systemPrompt },
      ...keptPrior,
      latestMsg
    ]

    const chatPayload = JSON.stringify({
      model: OLLAMA_TEXT_MODEL,
      messages: conversationHistory,
      stream: false,
      options: { temperature: 0.3, num_ctx: 4096, num_predict: 400 }
    })

    try {
      let response
      try {
        response = await fetch('/ollama/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: chatPayload
        })
      } catch {
        response = await fetch('http://127.0.0.1:11434/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: chatPayload
        })
      }

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}))
        throw new Error(errBody.error || `Engine returned status ${response.status}`)
      }

      const data = await response.json()
      const botResponse = data?.message?.content || 'No response generated.'

      setMessages(prev => [...prev, { role: 'assistant', content: botResponse }])
      setOllamaStatus('online')
    } catch (err) {
      setOllamaStatus('offline')
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: `⚠️ **Ollama Service Unavailable**\n\nCould not reach the local \`${OLLAMA_TEXT_MODEL}\` engine (${err.message}).\n\n**To connect:**\n1. Ensure Ollama is running in your terminal: \`ollama serve\`\n2. Verify the model is installed with \`ollama run ${OLLAMA_TEXT_MODEL}\``,
          isError: true
        }
      ])
    } finally {
      setLoading(false)
    }
  }

  const suggestions = ROLE_SUGGESTIONS[normalizedRole] || ROLE_SUGGESTIONS.doctor

  return (
    <div className="fixed bottom-6 right-6 z-50 font-sans">
      {/* Floating Launcher Button */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="group flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-teal-600 to-emerald-600 text-white rounded-full shadow-2xl hover:shadow-teal-500/30 hover:scale-105 transition-all duration-300 border-2 border-white/30"
          title={`Open ${getRoleLabel(normalizedRole)} AI Chatbot`}
        >
          <div className="relative">
            <Bot className="w-5 h-5 text-white" />
            <span className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border border-white ${
              ollamaStatus === 'online' ? 'bg-emerald-300 animate-pulse' : 'bg-amber-400'
            }`} />
          </div>
          <span className="text-xs font-bold tracking-wide">
            Arogya AI · {getRoleLabel(normalizedRole)}
          </span>
        </button>
      )}

      {/* Chat Window */}
      {isOpen && (
        <div className="w-[360px] sm:w-[420px] h-[540px] max-h-[85vh] bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-fade-in">
          {/* Header */}
          <div className="bg-gradient-to-r from-slate-900 via-healthcare-navy to-teal-900 p-4 text-white flex items-center justify-between shadow-md">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-2xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-300">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white tracking-tight">
                    Arogya AI Assistant
                  </h3>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-teal-400/20 text-teal-300 font-mono">
                    {normalizedRole}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-slate-300 mt-0.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${
                    ollamaStatus === 'online' ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'
                  }`} />
                  <span>{ollamaStatus === 'online' ? `Ollama ${OLLAMA_TEXT_MODEL} Active` : 'Engine Offline'}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={checkOllama}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition"
                title="Refresh AI Engine Connection"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-slate-50/50">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`flex gap-2.5 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {m.role === 'assistant' && (
                  <div className="w-7 h-7 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center text-xs flex-shrink-0 mt-0.5">
                    <Bot className="w-4 h-4" />
                  </div>
                )}
                <div
                  className={`p-3 rounded-2xl text-xs leading-relaxed max-w-[85%] whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-healthcare-navy text-white rounded-br-none shadow-sm'
                      : m.isError
                      ? 'bg-red-50 text-red-800 border border-red-200 rounded-bl-none'
                      : 'bg-white text-slate-800 border border-slate-200/80 rounded-bl-none shadow-sm'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex gap-2.5 items-center text-slate-400 text-xs py-1">
                <div className="w-7 h-7 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center flex-shrink-0">
                  <Bot className="w-4 h-4 animate-spin" />
                </div>
                <div className="p-3 bg-white border border-slate-200 rounded-2xl text-xs flex items-center gap-2">
                  <span className="w-1.5 h-1.5 bg-teal-600 rounded-full animate-bounce" />
                  <span className="w-1.5 h-1.5 bg-teal-600 rounded-full animate-bounce [animation-delay:0.2s]" />
                  <span className="w-1.5 h-1.5 bg-teal-600 rounded-full animate-bounce [animation-delay:0.4s]" />
                  <span className="text-slate-500 font-medium">Analyzing with {OLLAMA_TEXT_MODEL}...</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Suggested Quick Prompts */}
          <div className="p-2.5 bg-white border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto">
            {suggestions.map((prompt, idx) => (
              <button
                key={idx}
                onClick={() => handleSend(prompt)}
                disabled={loading}
                className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 text-[10px] font-medium border border-teal-200/60 transition whitespace-nowrap flex-shrink-0"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input Area */}
          <div className="p-3 bg-white border-t border-slate-200">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleSend()
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                placeholder={`Ask ${getRoleLabel(normalizedRole)} AI...`}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={loading}
                className="flex-1 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white transition"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="p-2 bg-teal-600 hover:bg-teal-700 disabled:bg-slate-200 text-white rounded-xl transition shadow-sm flex-shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
            <p className="text-[9px] text-slate-400 text-center mt-1.5">
              Local Ollama {OLLAMA_TEXT_MODEL} · Data processed entirely on-device
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
