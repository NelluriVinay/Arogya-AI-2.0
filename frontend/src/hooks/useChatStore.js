/**
 * useChatStore.js
 * User-scoped Supabase persistence hook for AI Medical Assistant conversations
 * (`chat_conversations`) and messages (`chat_messages`).
 *
 * Security:
 * - Every read, insert, update, and delete scopes to the authenticated user's `user.id`
 *   AND is backed by strict Supabase Row Level Security (`auth.uid() = user_id`).
 * - Demo users (without a real Supabase UUID) are gracefully kept in-memory only.
 */

import { useState, useCallback, useEffect } from 'react'
import { supabase } from '../services/supabaseClient'
import { useAuth } from './useAuth'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isValidSupabaseUuid(id) {
  return typeof id === 'string' && UUID_REGEX.test(id)
}

export function isMissingChatSchemaError(err) {
  const code = err?.code || ''
  const msg = (err?.message || '').toLowerCase()
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('chat_conversations') && msg.includes('does not exist')
  )
}

export function buildConversationTitle(firstPrompt, fallback = 'New Health Consultation') {
  const cleaned = String(firstPrompt || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return fallback
  return cleaned.length > 56 ? `${cleaned.slice(0, 53)}...` : cleaned
}

export function formatChatMessageInsert({ conversationId, userId, role, content, language = 'en', sources = [] }) {
  return {
    conversation_id: conversationId,
    user_id: userId,
    role,
    content: String(content || ''),
    language: language || 'en',
    sources: Array.isArray(sources) ? sources : [],
  }
}

export function useChatStore() {
  const { user, isDemoSession } = useAuth()
  const [conversations, setConversations] = useState([])
  const [loadingConversations, setLoadingConversations] = useState(false)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [chatStoreError, setChatStoreError] = useState(null)
  const [schemaMissing, setSchemaMissing] = useState(false)

  const canPersist = Boolean(user?.id && !isDemoSession && isValidSupabaseUuid(user.id))

  const fetchConversations = useCallback(async () => {
    if (!canPersist) {
      setConversations([])
      return []
    }

    setLoadingConversations(true)
    setChatStoreError(null)
    try {
      const { data, error } = await supabase
        .from('chat_conversations')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })

      if (error) throw error
      setSchemaMissing(false)
      const list = data || []
      setConversations(list)
      return list
    } catch (err) {
      if (isMissingChatSchemaError(err)) {
        setSchemaMissing(true)
      } else {
        setChatStoreError(err.message || 'Failed to load chat history.')
      }
      return []
    } finally {
      setLoadingConversations(false)
    }
  }, [canPersist, user?.id])

  useEffect(() => {
    if (canPersist) {
      fetchConversations()
    } else {
      setConversations([])
      setSchemaMissing(false)
      setChatStoreError(null)
    }
  }, [canPersist, fetchConversations])

  const createConversation = useCallback(
    async ({ title = 'New Health Consultation', language = 'en' } = {}) => {
      if (!canPersist) return null

      const { data, error } = await supabase
        .from('chat_conversations')
        .insert({
          user_id: user.id,
          title: buildConversationTitle(title),
          language,
        })
        .select('*')
        .single()

      if (error) {
        if (isMissingChatSchemaError(error)) {
          setSchemaMissing(true)
          return null
        }
        throw error
      }

      setConversations((prev) => [data, ...prev.filter((c) => c.id !== data.id)])
      return data
    },
    [canPersist, user?.id]
  )

  const updateConversationMeta = useCallback(
    async (conversationId, updates = {}) => {
      if (!canPersist || !conversationId) return null

      const payload = {}
      if (updates.title !== undefined) payload.title = buildConversationTitle(updates.title)
      if (updates.language !== undefined) payload.language = updates.language

      const { data, error } = await supabase
        .from('chat_conversations')
        .update(payload)
        .eq('id', conversationId)
        .eq('user_id', user.id)
        .select('*')
        .single()

      if (error) {
        if (isMissingChatSchemaError(error)) {
          setSchemaMissing(true)
          return null
        }
        throw error
      }

      setConversations((prev) => {
        const rest = prev.filter((c) => c.id !== conversationId)
        return [data, ...rest]
      })
      return data
    },
    [canPersist, user?.id]
  )

  const deleteConversation = useCallback(
    async (conversationId) => {
      if (!canPersist || !conversationId) return false

      const { error } = await supabase
        .from('chat_conversations')
        .delete()
        .eq('id', conversationId)
        .eq('user_id', user.id)

      if (error) throw error
      setConversations((prev) => prev.filter((c) => c.id !== conversationId))
      return true
    },
    [canPersist, user?.id]
  )

  const fetchMessages = useCallback(
    async (conversationId) => {
      if (!canPersist || !conversationId) return []

      setLoadingMessages(true)
      try {
        const { data, error } = await supabase
          .from('chat_messages')
          .select('*')
          .eq('conversation_id', conversationId)
          .eq('user_id', user.id)
          .order('created_at', { ascending: true })

        if (error) throw error
        return (data || []).map((row) => ({
          id: row.id,
          role: row.role,
          content: row.content,
          language: row.language || 'en',
          sources: Array.isArray(row.sources) ? row.sources : [],
          timestamp: row.created_at,
        }))
      } catch (err) {
        if (isMissingChatSchemaError(err)) {
          setSchemaMissing(true)
        } else {
          setChatStoreError(err.message || 'Failed to load messages.')
        }
        return []
      } finally {
        setLoadingMessages(false)
      }
    },
    [canPersist, user?.id]
  )

  const saveMessage = useCallback(
    async ({ conversationId, role, content, language = 'en', sources = [] }) => {
      if (!canPersist || !conversationId) return null

      const row = formatChatMessageInsert({
        conversationId,
        userId: user.id,
        role,
        content,
        language,
        sources,
      })

      const { data, error } = await supabase
        .from('chat_messages')
        .insert(row)
        .select('*')
        .single()

      if (error) {
        if (isMissingChatSchemaError(error)) {
          setSchemaMissing(true)
          return null
        }
        throw error
      }

      // Bump conversation's updated_at & language so sidebar shows most recent first
      await supabase
        .from('chat_conversations')
        .update({ language, updated_at: new Date().toISOString() })
        .eq('id', conversationId)
        .eq('user_id', user.id)

      setConversations((prev) => {
        const target = prev.find((c) => c.id === conversationId)
        if (!target) return prev
        const updated = { ...target, language, updated_at: new Date().toISOString() }
        return [updated, ...prev.filter((c) => c.id !== conversationId)]
      })

      return data
    },
    [canPersist, user?.id]
  )

  return {
    canPersist,
    conversations,
    loadingConversations,
    loadingMessages,
    chatStoreError,
    schemaMissing,
    fetchConversations,
    createConversation,
    updateConversationMeta,
    deleteConversation,
    fetchMessages,
    saveMessage,
  }
}
