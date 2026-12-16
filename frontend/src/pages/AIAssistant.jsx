import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { OLLAMA_TEXT_MODEL } from '../config/ollamaConfig.js'
import { useAuth } from '../hooks/useAuth'
import { useChatStore } from '../hooks/useChatStore'
import { useMedicalVault, getReportTypeLabel } from '../hooks/useMedicalVault'
import AIAssistantAuth from './AIAssistantAuth'
import LoadingScreen from '../components/LoadingScreen'
import {
  Bot, Send, ArrowLeft, RotateCcw, Cpu, Sparkles,
  ShieldCheck, AlertTriangle, AlertCircle, HelpCircle, MessageSquare,
  Activity, Heart, CheckCircle2, Paperclip, FileText, X, Loader2,
  FileCheck, FileWarning, Info, Trash2, Image as ImageIcon, Eye,
  Mic, MicOff, Volume2, VolumeX, Plus, History, LogOut, FolderLock,
  PanelLeftClose, PanelLeftOpen
} from 'lucide-react'

const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10 MB limit
const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt', '.png', '.jpg', '.jpeg']

const GENERAL_SUGGESTIONS = [
  'What do systolic and diastolic blood pressure numbers mean?',
  'What is the difference between viral and bacterial infections?',
  'What are common early signs of dehydration?',
  'Explain what HDL and LDL cholesterol indicate.',
  'What are effective lifestyle habits to improve sleep quality?',
  'What is a normal fasting blood sugar range for an adult?',
]

const REPORT_SUGGESTIONS = [
  'Summarize my uploaded report.',
  'What is the hemoglobin value?',
  'Which results are outside their listed reference ranges?',
  'Explain the report in simple English.',
  'Extract all test names, measured values, and reference ranges.',
  'Are there any critical alert values or abnormal markers?',
]

const ECG_SUGGESTIONS = [
  'Analyze this ECG report and explain visible waveform details.',
  'What is the heart rate, rhythm, and axis indicated on this ECG?',
  'Explain the PR, QRS, and QTc interval measurements.',
  'What does the machine-generated interpretation state?',
  'Are there any signs of ST-segment changes or arrhythmias?',
  'Explain what each ECG lead measures in simple language.',
]

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = () => {
      const base64 = reader.result.split(',')[1]
      resolve(base64)
    }
    reader.onerror = error => reject(error)
  })
}

function buildWelcomeMessage() {
  return {
    role: 'assistant',
    isWelcome: true,
    content: `Hello! I am your Arogya AI Medical Assistant, running completely on-device via local Ollama (${OLLAMA_TEXT_MODEL}).\n\nI can answer general health questions, explain medical terminology, and discuss wellness topics.\n\n📎 **Medical Documents, Blood Reports & ECG Analysis:**\nUpload a PDF report, Word document, or ECG image (PNG / JPEG), or choose a single saved report from your **Medical Vault**, and ask me to summarize it, interpret visible leads, check intervals, extract key values, or explain findings in simple language.`,
  }
}

export default function AIAssistant() {
  const { user, userProfile, loading: authLoading, signOut, getAccessToken } = useAuth()

  if (authLoading) {
    return <LoadingScreen message="Verifying your Google authentication session..." />
  }

  if (!user) {
    return <AIAssistantAuth />
  }

  return (
    <AuthenticatedAIAssistant
      user={user}
      userProfile={userProfile}
      signOut={signOut}
      getAccessToken={getAccessToken}
    />
  )
}

/**
 * Authenticated AI Medical Assistant Workspace with persistent Supabase conversation history
 * and explicit single-report selection from Medical Reports Vault.
 */
function AuthenticatedAIAssistant({ user, userProfile, signOut, getAccessToken }) {
  const {
    canPersist,
    conversations,
    loadingConversations,
    loadingMessages,
    chatStoreError,
    schemaMissing: chatSchemaMissing,
    createConversation,
    deleteConversation,
    fetchMessages,
    saveMessage,
  } = useChatStore()

  const {
    reports: vaultReports,
    loading: loadingVaultReports,
    extractSingleReportForAi,
  } = useMedicalVault()

  const [activeConversationId, setActiveConversationId] = useState(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [showVaultModal, setShowVaultModal] = useState(false)
  const [loadingVaultDocId, setLoadingVaultDocId] = useState(null)
  const hasRestoredInitialRef = useRef(false)
  const userStartedNewChatRef = useRef(false)

  const [messages, setMessages] = useState([buildWelcomeMessage()])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [processingStatus, setProcessingStatus] = useState('')
  const [ollamaStatus, setOllamaStatus] = useState('checking')
  const [visionModelName, setVisionModelName] = useState(null)
  const [lastMessageTime, setLastMessageTime] = useState(0)
  const [language, setLanguage] = useState('English')
  const [listening, setListening] = useState(false)
  const [voiceMuted, setVoiceMuted] = useState(false)
  const [voiceStatus, setVoiceStatus] = useState('')
  const [speaking, setSpeaking] = useState(false)

  // Document & Image upload states
  const [selectedFile, setSelectedFile] = useState(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState(null)
  const [fileError, setFileError] = useState(null)
  const [uploadSuccessNotice, setUploadSuccessNotice] = useState(null)
  const [activeDocuments, setActiveDocuments] = useState([])
  const fileInputRef = useRef(null)
  const messagesEndRef = useRef(null)
  const isSubmittingRef = useRef(false)
  const recognitionRef = useRef(null)
  const activeRequestControllerRef = useRef(null)
  const languageConfig = {
    English: { code: 'en', speechCode: 'en-IN', label: 'English' },
    Telugu: { code: 'te', speechCode: 'te-IN', label: 'Telugu' },
    Tamil: { code: 'ta', speechCode: 'ta-IN', label: 'Tamil' }
  }

  const stopSpeech = () => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel()
      setSpeaking(false)
    }
  }

  const speakText = async (text, selectedLanguage = language) => {
    if (voiceMuted || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return
    stopSpeech()
    const locale = languageConfig[selectedLanguage]?.speechCode || 'en-IN'
    let voices = window.speechSynthesis.getVoices()
    if (!voices.length) {
      await Promise.race([
        new Promise(resolve => window.speechSynthesis.addEventListener('voiceschanged', resolve, { once: true })),
        new Promise(resolve => window.setTimeout(resolve, 1200))
      ])
      voices = window.speechSynthesis.getVoices()
    }
    const voice = voices.find(v => v.lang?.toLowerCase() === locale.toLowerCase())
      || voices.find(v => v.lang?.toLowerCase().startsWith(locale.slice(0, 2)))
    if (!voice) {
      setVoiceStatus(`No ${selectedLanguage} speech voice is installed. The response is available as text.`)
      return
    }
    setVoiceStatus('')
    const utterance = new window.SpeechSynthesisUtterance(text)
    utterance.lang = locale
    utterance.voice = voice
    utterance.onstart = () => setSpeaking(true)
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = () => { setSpeaking(false); setVoiceStatus('Speech playback was unavailable. You can still read the response.') }
    window.speechSynthesis.speak(utterance)
  }

  const startListening = () => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) {
      setVoiceStatus('Speech recognition is not supported in this browser. You can type your question instead.')
      return
    }
    if (recognitionRef.current) recognitionRef.current.abort()
    const recognition = new Recognition()
    recognition.lang = languageConfig[language]?.speechCode || 'en-IN'
    recognition.continuous = false
    recognition.interimResults = true
    recognition.onstart = () => { setListening(true); setVoiceStatus(`Listening in ${language}…`) }
    recognition.onresult = event => {
      const transcript = Array.from(event.results).map(result => result[0]?.transcript || '').join('')
      if (transcript) setInput(transcript)
    }
    recognition.onerror = event => {
      setListening(false)
      const errors = {
        'not-allowed': 'Microphone permission was denied. Allow microphone access in your browser settings.',
        'no-speech': 'No speech was detected. Try again when you are ready.',
        'network': 'Speech recognition needs a network connection in this browser.',
        'audio-capture': 'No microphone was found. Check your microphone and try again.'
      }
      setVoiceStatus(errors[event.error] || 'Speech recognition could not start. You can type your question instead.')
    }
    recognition.onend = () => setListening(false)
    recognitionRef.current = recognition
    try { recognition.start() } catch { setListening(false); setVoiceStatus('Could not start the microphone. Please try again.') }
  }

  const stopListening = () => {
    recognitionRef.current?.stop()
    setListening(false)
    setVoiceStatus('Listening stopped. Review or edit the recognized text before sending.')
  }

  const cancelListening = () => {
    recognitionRef.current?.abort()
    recognitionRef.current = null
    setListening(false)
    setVoiceStatus('Listening cancelled.')
  }

  useEffect(() => () => {
    recognitionRef.current?.abort()
    window.speechSynthesis?.cancel()
  }, [])

  useEffect(() => {
    if (listening) cancelListening()
    stopSpeech()
  }, [language])

  useEffect(() => {
    checkOllama()
    const interval = setInterval(checkOllama, 15000)
    return () => clearInterval(interval)
  }, [])

  const langCodeToDisplay = {
    en: 'English',
    te: 'Telugu',
    ta: 'Tamil',
  }

  const handleSelectConversation = async (conversation) => {
    if (!conversation?.id || loading) return
    stopSpeech()
    cancelListening()
    setActiveConversationId(conversation.id)
    userStartedNewChatRef.current = false
    const loaded = await fetchMessages(conversation.id)
    if (loaded.length > 0) {
      setMessages(
        loaded.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          languageCode: m.language || 'en',
          referencedDocs: m.sources?.length ? m.sources : null,
        }))
      )
    } else {
      setMessages([buildWelcomeMessage()])
    }
    if (conversation.language && langCodeToDisplay[conversation.language]) {
      setLanguage(langCodeToDisplay[conversation.language])
    }
    setActiveDocuments([])
    setSelectedFile(null)
    setFileError(null)
    setUploadSuccessNotice(null)
  }

  const handleDeleteConversation = async (e, conversationId) => {
    e?.stopPropagation()
    try {
      await deleteConversation(conversationId)
      if (activeConversationId === conversationId) {
        handleReset()
      }
    } catch (err) {
      setFileError(err.message || 'Could not delete conversation.')
    }
  }

  const handleAttachSingleVaultReport = async (report) => {
    if (!report || loadingVaultDocId) return
    setLoadingVaultDocId(report.id)
    setFileError(null)
    try {
      const processed = await extractSingleReportForAi(report)
      const vaultDoc = {
        filename: processed.filename || report.report_name,
        fileType: processed.fileType || 'pdf',
        fileSize: processed.fileSize || report.file_size,
        pageCount: processed.pageCount || 1,
        text: processed.text || '',
        truncated: processed.truncated || false,
        charCount: processed.charCount || (processed.text || '').length,
        hasImage: processed.hasImage || false,
        isScanned: processed.isScanned || false,
        ocrAvailable: processed.ocrAvailable || false,
        images: processed.images || [],
        fromVaultId: report.id,
      }
      // Explicitly replace active context with only the single chosen report
      setActiveDocuments([vaultDoc])
      setUploadSuccessNotice(`✓ Attached single report from Medical Vault: ${vaultDoc.filename}`)
      setShowVaultModal(false)
    } catch (err) {
      setFileError(err.message || 'Failed to load selected report from Medical Vault.')
    } finally {
      setLoadingVaultDocId(null)
    }
  }

  // Restore most recent conversation automatically after Google login / refresh
  useEffect(() => {
    if (
      canPersist &&
      !loadingConversations &&
      conversations.length > 0 &&
      !hasRestoredInitialRef.current &&
      !userStartedNewChatRef.current &&
      !activeConversationId
    ) {
      hasRestoredInitialRef.current = true
      handleSelectConversation(conversations[0])
    }
  }, [canPersist, loadingConversations, conversations, activeConversationId])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading, processingStatus])

  async function checkOllama() {
    try {
      const healthRes = await fetch('/api/document/health').catch(() => null)
      if (healthRes && healthRes.ok) {
        const data = await healthRes.json()
        if (data.ollamaOnline) {
          setOllamaStatus('online')
          setVisionModelName(data.visionModel || null)
          return
        }
      }

      const res = await fetch('/ollama/api/tags')
      if (res.ok) {
        setOllamaStatus('online')
      } else {
        const directRes = await fetch('http://127.0.0.1:11434/api/tags').catch(() => null)
        setOllamaStatus(directRes && directRes.ok ? 'online' : 'offline')
      }
    } catch {
      setOllamaStatus('offline')
    }
  }

  // Handle file selection from local device (PDF, DOCX, TXT, PNG, JPEG)
  const handleFileChange = (e) => {
    setFileError(null)
    setUploadSuccessNotice(null)
    const file = e.target.files?.[0]
    if (!file) return

    // 1. Validate file size (10 MB limit)
    if (file.size > MAX_FILE_SIZE) {
      setFileError(`File size exceeds the 10 MB limit (${formatBytes(file.size)}). Please choose a smaller report or image.`)
      e.target.value = ''
      setSelectedFile(null)
      setImagePreviewUrl(null)
      return
    }

    if (file.size === 0) {
      setFileError('The selected file is empty (0 bytes).')
      e.target.value = ''
      setSelectedFile(null)
      setImagePreviewUrl(null)
      return
    }

    // 2. Validate extension
    const ext = '.' + file.name.split('.').pop().toLowerCase()
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setFileError(`Unsupported file format "${ext}". Please attach a PDF (.pdf), Word (.docx), Text (.txt), or ECG image (.png, .jpg, .jpeg).`)
      e.target.value = ''
      setSelectedFile(null)
      setImagePreviewUrl(null)
      return
    }

    // Generate local thumbnail preview if it's an image
    if (['.png', '.jpg', '.jpeg'].includes(ext)) {
      const preview = URL.createObjectURL(file)
      setImagePreviewUrl(preview)
    } else {
      setImagePreviewUrl(null)
    }

    setSelectedFile({
      file,
      name: file.name,
      size: file.size,
      extension: ext,
      isImage: ['.png', '.jpg', '.jpeg'].includes(ext)
    })
  }

  const handleRemoveSelectedFile = () => {
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl)
    }
    setSelectedFile(null)
    setImagePreviewUrl(null)
    setFileError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleClearActiveDocs = () => {
    setActiveDocuments([])
    setSelectedFile(null)
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl)
    }
    setImagePreviewUrl(null)
    setUploadSuccessNotice(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleSend = async (e, textOverride, options = {}) => {
    e?.preventDefault()
    let textToSend = (textOverride || input).trim()
    const sendFile = options.fileOverride || selectedFile

    // Default question for reports or ECGs if input is empty
    if (!textToSend && sendFile) {
      const isEcg = sendFile.name.toLowerCase().includes('ecg') || sendFile.isImage
      textToSend = isEcg
        ? "Analyze this ECG report. Explain visible lead details, printed measurements (heart rate, intervals), and machine interpretation."
        : "Summarize my uploaded report, extract key test values with reference ranges, and highlight any abnormal results."
    }

    if (!textToSend || loading || isSubmittingRef.current) return

    // Cooldown check (1 second)
    const now = Date.now()
    if (now - lastMessageTime < 1000) return
    setLastMessageTime(now)
    isSubmittingRef.current = true
    const requestController = new AbortController()
    activeRequestControllerRef.current = requestController

    setLoading(true)
    stopSpeech()
    setFileError(null)

    let currentFile = sendFile
    let currentPreviewUrl = imagePreviewUrl
    let updatedActiveDocs = [...activeDocuments]
    let filePendingRetry = currentFile

    // Construct user message tagged with active language code
    const currentLangCode = languageConfig[language]?.code || 'en'
    const requestId = `analysis-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const userMsg = {
      id: `${requestId}-user`,
      requestId,
      role: 'user',
      content: textToSend,
      languageCode: currentLangCode,
      attachedFile: currentFile ? {
        name: currentFile.name,
        size: currentFile.size,
        extension: currentFile.extension,
        isImage: currentFile.isImage,
        previewUrl: currentPreviewUrl
      } : null
    }

    setMessages(prev => [...prev, userMsg])
    setInput('')
    setSelectedFile(null)
    setImagePreviewUrl(null)
    if (fileInputRef.current) fileInputRef.current.value = ''

    let resolvedConversationId = activeConversationId

    try {
      const accessToken = await getAccessToken()
      if (!accessToken) {
        const authErr = new Error('Authentication required. Please sign in with Google again to continue.')
        authErr.errorType = 'UNAUTHORIZED'
        throw authErr
      }

      if (canPersist && !resolvedConversationId) {
        const createdConv = await createConversation({
          title: textToSend,
          language: currentLangCode,
        })
        if (createdConv?.id) {
          resolvedConversationId = createdConv.id
          setActiveConversationId(createdConv.id)
          userStartedNewChatRef.current = false
        }
      }

      if (canPersist && resolvedConversationId) {
        saveMessage({
          conversationId: resolvedConversationId,
          role: 'user',
          content: textToSend,
          language: currentLangCode,
        }).catch(() => {})
      }

      // Step 1: If a document or image was attached, process and extract on the backend
      if (currentFile) {
        setProcessingStatus(`Extracting report text from ${currentFile.name}...`)
        const base64Data = await fileToBase64(currentFile.file)

        const sendProcess = (token) =>
          fetch('/api/document/process', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              filename: currentFile.name,
              fileSize: currentFile.size,
              fileBase64: base64Data
            }),
            signal: AbortSignal.any([requestController.signal, AbortSignal.timeout(90000)])
          })

        let processRes = await sendProcess(accessToken)
        if (processRes.status === 401) {
          const refreshed = await getAccessToken({ forceRefresh: true })
          if (refreshed) {
            processRes = await sendProcess(refreshed)
          }
        }

        const processData = await processRes.json().catch(() => ({}))

        if (processRes.status === 401 || processRes.status === 403 || ['UNAUTHORIZED', 'SESSION_EXPIRED', 'FORBIDDEN', 'AUTH_SERVICE_UNAVAILABLE', 'AUTH_TIMEOUT'].includes(processData.errorType)) {
          const authErr = new Error(processData.error || 'Your login session has expired. Please sign in with Google again.')
          authErr.errorType = processData.errorType || (processRes.status === 403 ? 'FORBIDDEN' : 'SESSION_EXPIRED')
          throw authErr
        }

        if (!processRes.ok || !processData.success) {
          const errMsg = processData.error || 'Failed to process document.'
          const isScanned = processData.isScanned || processData.errorType === 'SCANNED_PDF_NO_TEXT'

          setSelectedFile(currentFile)
          setImagePreviewUrl(currentPreviewUrl)
          setInput(textToSend)
          setMessages(prev => [
            ...prev,
            {
              id: `${requestId}-error`,
              requestId,
              retryRequestId: requestId,
              retryText: textToSend,
              retryFile: { ...currentFile, previewUrl: currentPreviewUrl },
              role: 'assistant',
              content: isScanned
                ? `⚠️ **Scanned PDF Detected**\n\nThe uploaded file **${currentFile.name}** contains scanned images with no extractable digital text.\n\nAn **OCR tool** or high-resolution ECG image (.png, .jpg) is recommended for visual waveform analysis.`
                : `⚠️ **Processing Error**\n\nCould not process **${currentFile.name}**.\n\n*Reason:* ${errMsg}`,
              isError: true,
              errorType: processData.errorType
            }
          ])
          return
        }

        // Add newly processed document/image to active session documents
        const newDoc = {
          filename: processData.filename,
          fileType: processData.fileType,
          fileSize: processData.fileSize,
          pageCount: processData.pageCount || 1,
          text: processData.text,
          truncated: processData.truncated,
          charCount: processData.charCount,
          hasImage: processData.hasImage || false,
          isScanned: processData.isScanned || false,
          ocrAvailable: processData.ocrAvailable || false,
          images: processData.images || []
        }

        if (newDoc.truncated) {
          setSelectedFile(currentFile)
          setImagePreviewUrl(currentPreviewUrl)
          setInput(textToSend)
          setMessages(prev => [...prev, {
            id: `${requestId}-error`, requestId, retryRequestId: requestId,
            retryText: textToSend, retryFile: { ...currentFile, previewUrl: currentPreviewUrl },
            role: 'assistant', isError: true, errorType: 'REPORT_TOO_LARGE',
            content: `This report is larger than the safe local extraction limit (${newDoc.charCount.toLocaleString()} characters were retained). It was not sent for analysis because later pages could be omitted. Split the PDF into smaller sections and upload each section separately.`
          }])
          return
        }

        updatedActiveDocs = [...updatedActiveDocs, newDoc]
        setActiveDocuments(updatedActiveDocs)
        filePendingRetry = null
        setUploadSuccessNotice(newDoc.isScanned
          ? `✓ ${currentFile.name} is scanned. No OCR text is available; image reading will be attempted only if a compatible vision model is installed.`
          : `✓ ${currentFile.name} loaded ${newDoc.hasImage ? '(Waveform Image Ready)' : `(${newDoc.pageCount}p)`}`)
        if (newDoc.truncated) {
          setUploadSuccessNotice(`✓ ${currentFile.name} loaded. Long report text was limited to ${newDoc.charCount.toLocaleString()} characters; review the report in sections for complete coverage.`)
        }
      }

      // Step 2: Prepare clean conversation history for API (Omit initial welcome message)
      setProcessingStatus(updatedActiveDocs.some(doc => doc.text?.length > 12000)
        ? 'Preparing extracted report sections for local analysis...'
        : 'Generating AI explanation with local Ollama...')

      const historyForApi = messages
        .filter(m =>
          !m.isError &&
          !m.isWelcome &&
          m.requestId !== options.excludeRequestId &&
          (!m.languageCode || m.languageCode === currentLangCode)
        )
        .map(m => ({ role: m.role, content: m.content, languageCode: m.languageCode || currentLangCode }))
      historyForApi.push({ role: 'user', content: textToSend, languageCode: currentLangCode })

      let chatRes
      let assistantText = ''
      let referencedDocs = []
      const streamedMessageId = `${requestId}-stream`
      let streamedMessageAdded = false

      try {
        const vaultDocMeta = updatedActiveDocs.find(d => d.fromVaultId)
        const sendChat = (token) =>
          fetch('/api/document/chat', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              messages: historyForApi,
              activeDocuments: updatedActiveDocs,
              ...(vaultDocMeta?.fromVaultId ? { reportId: vaultDocMeta.fromVaultId } : {}),
              model: OLLAMA_TEXT_MODEL,
              temperature: 0.2,
              language,
              languageCode: currentLangCode,
              stream: true
            }),
            signal: requestController.signal
          })

        let chatToken = await getAccessToken()
        chatRes = await sendChat(chatToken)
        if (chatRes.status === 401) {
          const refreshed = await getAccessToken({ forceRefresh: true })
          if (refreshed) {
            chatToken = refreshed
            chatRes = await sendChat(refreshed)
          }
        }

        if (!chatRes.ok) {
          const errorData = await chatRes.json().catch(() => ({}))
          const err = new Error(errorData.error || `Chat API failed with status ${chatRes.status}`)
          err.errorType = errorData.errorType
          throw err
        }

        if (chatRes.headers.get('content-type')?.includes('application/x-ndjson')) {
          streamedMessageAdded = true
          setProcessingStatus('Generating a live response with local Ollama...')
          setMessages(prev => [...prev, { id: streamedMessageId, requestId, role: 'assistant', content: '', languageCode: currentLangCode, isStreaming: true }])
          const reader = chatRes.body.getReader()
          const decoder = new TextDecoder()
          let pending = ''
          let streamError = ''
          let streamErrorType = ''
          const handleStreamEvent = event => {
            if (event.type === 'stage') setProcessingStatus(event.detail || 'Processing with local Ollama...')
            if (event.type === 'reset') {
              assistantText = ''
              setMessages(prev => prev.map(msg => msg.id === streamedMessageId ? { ...msg, content: '' } : msg))
            }
            if (event.type === 'token' && event.content) {
              assistantText += event.content
              setMessages(prev => prev.map(msg => msg.id === streamedMessageId ? { ...msg, content: assistantText } : msg))
            }
            if (event.type === 'done') referencedDocs = event.referencedDocs || []
            if (event.type === 'error') {
              streamError = event.error || 'Local analysis failed.'
              streamErrorType = event.errorType || ''
            }
          }
          while (true) {
            const { value, done } = await reader.read()
            pending += decoder.decode(value || new Uint8Array(), { stream: !done })
            const lines = pending.split('\n')
            pending = lines.pop() || ''
            for (const line of lines) if (line.trim()) handleStreamEvent(JSON.parse(line))
            if (done) break
          }
          if (pending.trim()) handleStreamEvent(JSON.parse(pending))
          if (streamError) {
            const err = new Error(streamError)
            err.errorType = streamErrorType
            throw err
          }
          if (!assistantText.trim()) throw new Error('Ollama ended the stream without generating a response.')
        } else {
          const chatData = await chatRes.json().catch(() => ({}))
          if (!chatData.success) {
            const err = new Error(chatData.error || 'The local AI service did not return a response.')
            err.errorType = chatData.errorType
            throw err
          }
          assistantText = chatData.content
          referencedDocs = chatData.referencedDocs || []
        }
      } catch (backendErr) {
        const wrapped = new Error(backendErr.message || 'The local AI service did not return a response.')
        wrapped.errorType = backendErr.errorType
        throw wrapped
      }

      setProcessingStatus('Preparing final response...')
      const responseMessage = {
        id: streamedMessageAdded ? streamedMessageId : `${requestId}-assistant`,
        requestId,
        role: 'assistant',
        content: assistantText,
        languageCode: currentLangCode,
        referencedDocs: referencedDocs.length > 0 ? referencedDocs : (updatedActiveDocs.length > 0 ? [{ filename: updatedActiveDocs[updatedActiveDocs.length - 1].filename }] : null)
      }
      if (streamedMessageAdded) {
        setMessages(prev => prev.map(msg => msg.id === streamedMessageId ? { ...msg, ...responseMessage, isStreaming: false } : msg))
      } else {
        setMessages(prev => [...prev, responseMessage])
      }

      if (canPersist && resolvedConversationId && assistantText.trim()) {
        saveMessage({
          conversationId: resolvedConversationId,
          role: 'assistant',
          content: assistantText,
          language: currentLangCode,
          sources: responseMessage.referencedDocs || [],
        }).catch(() => {})
      }

      // Medical documents may contain sensitive records; only read those aloud after an explicit speaker-button action.
      if (!updatedActiveDocs.length && !voiceMuted) speakText(assistantText, language)
      setOllamaStatus('online')
    } catch (err) {
      const wasCancelled = requestController.signal.aborted
      const isAuthRejection = [
        'UNAUTHORIZED',
        'SESSION_EXPIRED',
        'FORBIDDEN',
        'AUTH_SERVICE_UNAVAILABLE',
        'AUTH_TIMEOUT',
        'SERVER_CONFIG_ERROR',
      ].includes(err.errorType)
      const isOnlineRejection = [
        'CONTEXT_LIMIT_EXCEEDED',
        'REPORT_SECTION_TOO_DENSE',
        'LANGUAGE_VALIDATION_FAILED',
        'SCRIPT_CONTAMINATION',
        'WRONG_LANGUAGE',
        'REPETITION_DETECTED',
        'INVALID_MESSAGES',
        'INVALID_DOCUMENT',
        'EMPTY_DOCUMENT'
      ].includes(err.errorType)
      if (!wasCancelled && !isOnlineRejection && !isAuthRejection) setOllamaStatus('offline')
      setMessages(prev => prev.filter(msg => !(msg.requestId === requestId && msg.isStreaming)))
      setMessages(prev => [
        ...prev,
        {
          id: `${requestId}-error`,
          requestId,
          retryRequestId: requestId,
          retryText: textToSend,
          retryFile: filePendingRetry ? { ...filePendingRetry, previewUrl: currentPreviewUrl } : null,
          role: 'assistant',
          content: wasCancelled
            ? 'Analysis cancelled. You can retry when ready.'
            : isAuthRejection
            ? `🔒 **Authentication Required**\n\n${err.message}`
            : isOnlineRejection
            ? `⚠️ **Report analysis stopped**\n\n${err.message}`
            : `⚠️ **Report analysis failed**\n\n${err.message}\n\nIf Ollama is stopped, start it with \`ollama serve\`, then verify the selected model with \`ollama run ${OLLAMA_TEXT_MODEL}\`.`,
          isError: true,
        }
      ])
    } finally {
      setLoading(false)
      setProcessingStatus('')
      isSubmittingRef.current = false
      activeRequestControllerRef.current = null
    }
  }

  const handleRetry = (message) => {
    setMessages(prev => prev.filter(item => item.requestId !== message.retryRequestId))
    setFileError(null)
    setUploadSuccessNotice(null)
    handleSend(null, message.retryText || '', {
      fileOverride: message.retryFile || null,
      excludeRequestId: message.retryRequestId
    })
  }

  const handleReset = () => {
    activeRequestControllerRef.current?.abort()
    stopSpeech()
    cancelListening()
    userStartedNewChatRef.current = true
    setActiveConversationId(null)
    setMessages([buildWelcomeMessage()])
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl)
    setSelectedFile(null)
    setImagePreviewUrl(null)
    setFileError(null)
    setUploadSuccessNotice(null)
    setActiveDocuments([])
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const activeDocCount = activeDocuments.length
  const hasEcgDoc = activeDocuments.some(d => d.filename.toLowerCase().includes('ecg') || d.hasImage) || (selectedFile && (selectedFile.name.toLowerCase().includes('ecg') || selectedFile.isImage))
  const suggestionsToDisplay = hasEcgDoc ? ECG_SUGGESTIONS : (selectedFile || activeDocCount > 0 ? REPORT_SUGGESTIONS : GENERAL_SUGGESTIONS)

  return (
    <div className="min-h-screen bg-[#F0F7FD] flex flex-col font-sans">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 bg-white border-b border-indigo-100 shadow-sm font-sans">
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand Logo & Title */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(prev => !prev)}
              className="p-2 rounded-xl text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 border border-slate-200 transition"
              title={sidebarOpen ? 'Hide conversation history' : 'Show conversation history'}
            >
              {sidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
            </button>
            <Link to="/" className="flex items-center gap-2.5 group">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 via-purple-600 to-violet-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/20 group-hover:scale-105 transition">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <div className="text-slate-900 font-extrabold text-lg leading-tight tracking-tight flex items-center gap-1.5">
                  <span>Arogya</span>
                  <span className="text-indigo-600 font-bold text-xs uppercase px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200">
                    AI Assistant
                  </span>
                </div>
                <p className="text-[10px] text-indigo-700 font-semibold tracking-wider uppercase">
                  Authenticated Clinical Chat · Multimodal ECG & Report Analysis
                </p>
              </div>
            </Link>
          </div>

          {/* Engine Status Badge */}
          <div className="hidden lg:flex items-center gap-2">
            <div className={`px-3 py-1 rounded-full text-xs font-semibold border flex items-center gap-1.5 ${
              ollamaStatus === 'online'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}>
              <Cpu className="w-3.5 h-3.5" />
              <span>Ollama: {OLLAMA_TEXT_MODEL}</span>
              {visionModelName && (
                <span className="text-[10px] bg-purple-100 text-purple-700 px-1.5 py-0.2 rounded font-bold">
                  Vision: {visionModelName}
                </span>
              )}
              <span className={`w-2 h-2 rounded-full ${ollamaStatus === 'online' ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
            </div>
          </div>

          {/* User Profile, Vault Link & Actions */}
          <div className="flex items-center gap-2">
            <Link
              to="/medical-records"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 transition"
              title="Open your private Medical Reports Vault"
            >
              <FolderLock className="w-3.5 h-3.5" />
              <span>Medical Vault</span>
            </Link>

            <div className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded-xl bg-slate-50 border border-slate-200">
              {userProfile?.avatar_url ? (
                <img
                  src={userProfile.avatar_url}
                  alt={userProfile.full_name || 'User avatar'}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover border border-indigo-200"
                />
              ) : (
                <div className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center">
                  {(userProfile?.full_name || user?.email || 'U').charAt(0).toUpperCase()}
                </div>
              )}
              <div className="leading-tight max-w-[140px]">
                <div className="text-[11px] font-semibold text-slate-800 truncate">
                  {userProfile?.full_name || 'Authenticated User'}
                </div>
                <div className="text-[10px] text-slate-500 truncate">
                  {userProfile?.email || user?.email}
                </div>
              </div>
            </div>

            <button
              onClick={handleReset}
              className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition border border-transparent hover:border-slate-200"
              title="New Conversation"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-red-700 hover:bg-red-50 border border-slate-200 transition"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>

            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 hover:text-indigo-700 bg-slate-100 hover:bg-indigo-50 border border-slate-200 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Back to Home</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Chat Workspace with Persistent Conversation History Sidebar */}
      <main className="flex-1 w-full max-w-7xl mx-auto p-3 sm:p-5 flex gap-4 h-[calc(100vh-4.5rem)]">
        {sidebarOpen && (
          <aside className="w-64 lg:w-72 flex-shrink-0 bg-white rounded-3xl border border-slate-200/90 shadow-lg flex flex-col overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-600" />
                <span className="text-sm font-bold text-slate-800">Chat History</span>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Chat</span>
              </button>
            </div>

            {chatSchemaMissing && (
              <div className="m-3 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                Run SQL migration <code className="font-mono font-semibold">005_google_auth_chatbot_vault.sql</code> in Supabase to enable cloud history persistence.
              </div>
            )}

            {chatStoreError && (
              <div className="m-3 p-2.5 rounded-xl bg-red-50 border border-red-200 text-[11px] text-red-700">
                {chatStoreError}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              {loadingConversations ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
                  <span>Loading history...</span>
                </div>
              ) : conversations.length === 0 ? (
                <div className="text-center py-8 px-3 text-xs text-slate-400">
                  Your saved consultations will appear here automatically.
                </div>
              ) : (
                conversations.map((conv) => {
                  const isActive = conv.id === activeConversationId
                  return (
                    <div
                      key={conv.id}
                      onClick={() => handleSelectConversation(conv)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') handleSelectConversation(conv)
                      }}
                      className={`group flex items-start justify-between gap-2 p-2.5 rounded-2xl border text-left cursor-pointer transition ${
                        isActive
                          ? 'bg-indigo-50 border-indigo-200 text-indigo-950'
                          : 'bg-white hover:bg-slate-50 border-transparent hover:border-slate-200 text-slate-700'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold truncate">{conv.title || 'Health Consultation'}</div>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-400">
                          <span className="uppercase font-bold text-indigo-600">{conv.language || 'en'}</span>
                          <span>·</span>
                          <span>{new Date(conv.updated_at || conv.created_at).toLocaleDateString()}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteConversation(e, conv.id)}
                        className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 opacity-75 group-hover:opacity-100 transition"
                        title="Delete conversation"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </aside>
        )}

        <div className="flex-1 min-w-0 bg-white rounded-3xl border border-slate-200/90 shadow-xl flex flex-col overflow-hidden">
          
          {/* Active Documents Retained in Current Session */}
          {activeDocCount > 0 && (
            <div className="px-4 py-2.5 bg-gradient-to-r from-indigo-50/90 via-sky-50/80 to-purple-50/90 border-b border-indigo-100 flex items-center justify-between text-xs text-indigo-900 flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold flex items-center gap-1 text-indigo-800">
                  <FileCheck className="w-4 h-4 text-indigo-600" />
                  Active Document ({activeDocCount}):
                </span>
                {activeDocuments.map((doc, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white shadow-xs border border-indigo-200 text-indigo-800 font-medium text-[11px]"
                  >
                    {doc.hasImage ? <ImageIcon className="w-3.5 h-3.5 text-purple-600" /> : <FileText className="w-3.5 h-3.5 text-indigo-500" />}
                    <span className="max-w-[180px] truncate">{doc.filename}</span>
                    {doc.hasImage && <span className="text-purple-600 font-bold text-[10px]">ECG Image</span>}
                    {doc.pageCount > 1 && <span className="text-slate-400">({doc.pageCount}p)</span>}
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500 hidden sm:inline">
                  Retained for follow-up questions
                </span>
                <button
                  onClick={handleClearActiveDocs}
                  className="inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:text-red-600 font-medium px-2 py-0.5 rounded hover:bg-white/80 transition"
                  title="Remove document from context"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear Document</span>
                </button>
              </div>
            </div>
          )}

          {/* Messages Container */}
          <div className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-4">
            {loadingMessages && (
              <div className="flex items-center gap-2 text-xs text-slate-500 pb-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                <span>Restoring conversation messages...</span>
              </div>
            )}
            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user'
              return (
                <div
                  key={msg.id || idx}
                  className={`flex gap-3 max-w-3xl animate-fade-in ${isUser ? 'ml-auto flex-row-reverse' : 'mr-auto'}`}
                >
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 text-white text-xs font-bold shadow-sm ${
                    isUser ? 'bg-slate-900' : 'bg-gradient-to-br from-indigo-500 to-purple-600'
                  }`}>
                    {isUser ? 'You' : <Bot className="w-4 h-4" />}
                  </div>

                  <div className={`p-4 rounded-2xl text-sm leading-relaxed ${
                    isUser
                      ? 'bg-slate-900 text-white rounded-tr-sm shadow-sm'
                      : msg.isError
                      ? 'bg-red-50 text-red-900 border border-red-200 rounded-tl-sm'
                      : 'bg-slate-50 text-slate-800 border border-slate-200/70 rounded-tl-sm shadow-sm'
                  }`}>
                    {/* User Attached Document or Image Badge */}
                    {isUser && msg.attachedFile && (
                      <div className="mb-2.5 inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white/10 text-blue-200 text-xs border border-white/20">
                        {msg.attachedFile.isImage ? (
                          <ImageIcon className="w-3.5 h-3.5 text-purple-300" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 text-indigo-300" />
                        )}
                        <span className="font-medium">{msg.attachedFile.name}</span>
                        <span className="text-slate-400 text-[10px]">({formatBytes(msg.attachedFile.size)})</span>
                        {msg.attachedFile.previewUrl && (
                          <img
                            src={msg.attachedFile.previewUrl}
                            alt="ECG preview"
                            className="w-10 h-10 object-cover rounded border border-white/30 ml-1"
                          />
                        )}
                      </div>
                    )}

                    {/* Assistant Referenced Document Badge */}
                    {!isUser && Array.isArray(msg.referencedDocs) && msg.referencedDocs.length > 0 && (
                      <div className="mb-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-indigo-50 border border-indigo-200/80 text-indigo-800 text-[11px] font-semibold">
                        <FileCheck className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Evidence Analyzed: {msg.referencedDocs.map(d => d?.filename || d?.report_name || 'Document').join(', ')}</span>
                      </div>
                    )}

                    <div className="whitespace-pre-line">{msg.content}</div>
                    {!isUser && !msg.isWelcome && !msg.isError && (
                      <div className="mt-2 flex items-center gap-2">
                        <button type="button" onClick={() => speakText(msg.content)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-indigo-700 hover:bg-indigo-100" aria-label="Read this response aloud">
                          <Volume2 className="w-3.5 h-3.5" /> Replay
                        </button>
                        {speaking && <button type="button" onClick={stopSpeech} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-600 hover:bg-slate-200" aria-label="Stop speaking"><VolumeX className="w-3.5 h-3.5" /> Stop</button>}
                      </div>
                    )}
                    {msg.isError && msg.retryText !== undefined && (
                      <button type="button" onClick={() => handleRetry(msg)} className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-red-200 text-red-800 hover:bg-red-100 font-semibold" aria-label="Retry report analysis">
                        <RotateCcw className="w-3.5 h-3.5" /> Retry analysis
                      </button>
                    )}
                  </div>
                </div>
              )
            })}

            {/* Processing / Loading Indicator */}
            {loading && (
              <div className="flex gap-3 max-w-3xl mr-auto animate-fade-in">
                <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center flex-shrink-0 text-white shadow-sm">
                  <Bot className="w-4 h-4 animate-spin" />
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200/70 rounded-2xl rounded-tl-sm text-sm text-slate-600 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />
                  <span>{processingStatus || 'Ollama is analyzing the medical report & ECG data...'}</span>
                </div>
              </div>
            )}

            {/* Quick Starter Topics when only initial greeting is shown */}
            {messages.length === 1 && !loading && (
              <div className="mt-8 pt-6 border-t border-slate-100 space-y-3">
                <div className="p-3.5 bg-gradient-to-r from-indigo-50/80 to-purple-50/80 rounded-2xl border border-indigo-100 text-xs text-indigo-900 flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-indigo-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-semibold block mb-0.5">Medical Reports & ECG Waveform Mode:</strong>
                    Upload a blood report (PDF), clinical note (DOCX), or an ECG report (PDF / PNG / JPEG). The AI inspects printed measurements, visible lead details, intervals, and machine interpretations.
                  </div>
                </div>

                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5 pt-2">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                  Suggested Questions:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {suggestionsToDisplay.map((q, i) => (
                    <button
                      key={i}
                      onClick={() => handleSend(null, q)}
                      className="text-left p-3 rounded-2xl bg-slate-50 hover:bg-indigo-50/70 border border-slate-200/80 hover:border-indigo-200 text-xs text-slate-700 hover:text-indigo-900 transition flex items-center justify-between group"
                    >
                      <span className="line-clamp-2">{q}</span>
                      <Sparkles className="w-3.5 h-3.5 text-slate-300 group-hover:text-indigo-500 flex-shrink-0 ml-2" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Bar, File Attachment Preview & Medical Disclaimer */}
          <div className="p-4 bg-white border-t border-slate-100 flex-shrink-0 space-y-2">
            
            {/* Selected File Preview Pill (PDF or ECG Image) */}
            {selectedFile && (
              <div className="flex items-center justify-between px-3.5 py-2 bg-indigo-50 rounded-xl border border-indigo-200 text-xs text-indigo-900 animate-fade-in shadow-xs">
                <div className="flex items-center gap-2.5 truncate">
                  {selectedFile.isImage ? (
                    <div className="flex items-center gap-2">
                      {imagePreviewUrl ? (
                        <img src={imagePreviewUrl} alt="ECG preview" className="w-8 h-8 object-cover rounded-lg border border-indigo-200 shadow-xs" />
                      ) : (
                        <ImageIcon className="w-4 h-4 text-purple-600 flex-shrink-0" />
                      )}
                      <span className="font-semibold truncate">{selectedFile.name}</span>
                      <span className="text-purple-700 bg-purple-100 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded">ECG Image</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 truncate">
                      <FileText className="w-4 h-4 text-indigo-600 flex-shrink-0" />
                      <span className="font-semibold truncate">{selectedFile.name}</span>
                      <span className="text-indigo-500 text-[11px]">({formatBytes(selectedFile.size)})</span>
                    </div>
                  )}
                  <span className="text-emerald-700 bg-emerald-100/70 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded">Ready to Send</span>
                </div>
                <button
                  type="button"
                  onClick={handleRemoveSelectedFile}
                  disabled={loading}
                  className="p-1 rounded-lg text-indigo-400 hover:text-red-600 hover:bg-white/80 transition"
                  title="Remove document"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* File Validation Error Banner */}
            {fileError && (
              <div className="flex items-center gap-2 p-2.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 animate-fade-in">
                <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                <span className="flex-1">{fileError}</span>
                <button
                  type="button"
                  onClick={() => setFileError(null)}
                  className="text-red-500 hover:text-red-700 text-xs font-semibold"
                >
                  Dismiss
                </button>
              </div>
            )}

            <form onSubmit={handleSend} className="flex items-center gap-2">
              {/* Hidden File Input */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,image/png,image/jpeg"
                onChange={handleFileChange}
                className="hidden"
                id="ai-document-upload"
              />

              {/* Attachment Paperclip Button */}
              <button
                id="ai-attach-btn"
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={loading}
                className={`p-3 rounded-2xl border transition flex items-center justify-center ${
                  selectedFile
                    ? 'bg-indigo-100 text-indigo-700 border-indigo-400 shadow-inner'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-500 hover:text-slate-800 border-slate-200'
                }`}
                title="Attach Document or ECG Image (.pdf, .png, .jpg, .docx, .txt - Max 10MB)"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              {/* Select ONE report explicitly from personal Medical Reports Vault */}
              <button
                type="button"
                onClick={() => setShowVaultModal(true)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-3 rounded-2xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold transition flex-shrink-0"
                title="Attach one report explicitly from your Medical Reports Vault"
              >
                <FolderLock className="w-4 h-4 text-teal-700" />
                <span className="hidden sm:inline">Vault</span>
              </button>

              <select value={language} onChange={e => { setLanguage(e.target.value); setVoiceStatus('') }} disabled={loading} aria-label="Response and voice language" className="max-w-[112px] px-2 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500">
                <option value="English">English</option>
                <option value="Telugu">తెలుగు</option>
                <option value="Tamil">தமிழ்</option>
              </select>

              {/* Chat Input */}
              <input
                id="ai-chat-input"
                type="text"
                placeholder={
                  selectedFile
                    ? `Ask anything about ${selectedFile.name} (e.g., analyze ECG waveform, check heart rate)...`
                    : activeDocCount > 0
                    ? `Ask about your uploaded report (e.g., heart rate, lead details, intervals)...`
                    : "Ask any general health question or attach a medical/ECG report..."
                }
                value={input}
                onChange={e => setInput(e.target.value)}
                disabled={loading}
                className="flex-1 px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
              />

              <button type="button" onClick={listening ? stopListening : startListening} disabled={loading} aria-label={listening ? 'Stop listening' : 'Start voice input'} title={listening ? 'Stop listening' : `Speak in ${language}`} className={`relative p-3 rounded-2xl border transition flex items-center justify-center ${listening ? 'bg-red-50 text-red-600 border-red-300 animate-pulse' : 'bg-slate-50 text-slate-600 hover:bg-indigo-50 border-slate-200'}`}>
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              {/* Send Button */}
              <button
                id="ai-send-btn"
                type="submit"
                disabled={(!input.trim() && !selectedFile) || loading}
                className="p-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-2xl transition shadow-md shadow-indigo-600/20 flex items-center justify-center flex-shrink-0"
                title="Send Question"
              >
                <Send className="w-4 h-4" />
              </button>
              {loading && <button type="button" onClick={() => activeRequestControllerRef.current?.abort()} className="px-3 py-2 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-sm" aria-label="Cancel analysis">Cancel</button>}
            </form>

            <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
              <div className="flex items-center gap-2 text-slate-500" aria-live="polite">
                {listening && <span className="inline-flex items-center gap-1.5 text-red-600"><span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" /> Listening in {language}…</span>}
                {!listening && voiceStatus && <span>{voiceStatus}</span>}
                {listening && <><button type="button" onClick={stopListening} className="underline">Stop</button><button type="button" onClick={cancelListening} className="underline">Cancel</button></>}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-slate-400">Voice output</span>
                <button type="button" onClick={() => { const next = !voiceMuted; setVoiceMuted(next); if (next) stopSpeech() }} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-slate-600 hover:bg-slate-100" aria-label={voiceMuted ? 'Unmute voice output' : 'Mute voice output'}>
                  {voiceMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}{voiceMuted ? 'Muted' : 'On'}
                </button>
                {speaking && <button type="button" onClick={stopSpeech} className="text-red-600 hover:underline">Stop speaking</button>}
              </div>
            </div>

            {/* Medical Disclaimer */}
            <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-slate-400 text-center">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
              <span>
                <strong>Medical Disclaimer:</strong> Informational AI only. ECG interpretations cannot confirm or exclude an acute heart attack. Seek immediate emergency medical care for chest pain or severe symptoms.
              </span>
            </div>
          </div>
        </div>
      </main>

      {/* Explicit Single-Report Vault Picker Modal */}
      {showVaultModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-5 bg-teal-50 border-b border-teal-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <FolderLock className="w-5 h-5 text-teal-700" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Select Report from Medical Vault</h3>
                  <p className="text-[11px] text-slate-500">Only the single selected PDF report is sent for local Ollama analysis.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowVaultModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-white/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 max-h-80 overflow-y-auto space-y-2">
              {loadingVaultReports ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
                  <span>Loading your private vault reports...</span>
                </div>
              ) : vaultReports.length === 0 ? (
                <div className="text-center py-8 space-y-2">
                  <p className="text-xs text-slate-500">No PDF reports saved in your Medical Reports Vault yet.</p>
                  <Link
                    to="/medical-records"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
                  >
                    Upload Report to Vault
                  </Link>
                </div>
              ) : (
                vaultReports.map((report) => (
                  <button
                    key={report.id}
                    type="button"
                    disabled={Boolean(loadingVaultDocId)}
                    onClick={() => handleAttachSingleVaultReport(report)}
                    className="w-full p-3 rounded-2xl border border-slate-200 hover:border-teal-300 hover:bg-teal-50/50 text-left flex items-center justify-between gap-3 transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 truncate">{report.report_name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 font-semibold">
                          {getReportTypeLabel(report.report_type)}
                        </span>
                        <span>{new Date(report.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                    {loadingVaultDocId === report.id ? (
                      <Loader2 className="w-4 h-4 animate-spin text-teal-600 flex-shrink-0" />
                    ) : (
                      <span className="text-xs font-semibold text-teal-700 flex-shrink-0">Attach</span>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
