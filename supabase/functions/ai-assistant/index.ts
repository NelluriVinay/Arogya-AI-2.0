/// <reference path="../deno.d.ts" />
// Supabase Edge Function: ai-assistant
// Deploy: npx supabase functions deploy ai-assistant --project-ref jntxkclbeqthqfarnjjj
// Secrets: OPENROUTER_API_KEY or GEMINI_API_KEY

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // 1. Safe JSON parsing of request body
    let body: any
    try {
      body = await req.json()
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid JSON request payload' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const { messages, userId, reportId } = body || {}

    if (!Array.isArray(messages) || messages.length === 0) {
      return new Response(JSON.stringify({ error: 'Messages array is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // 2. Authenticate user caller
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    const token = authHeader.replace(/^Bearer\s+/i, '')
    const supabaseUserClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } }
    })

    const { data: { user }, error: authError } = await supabaseUserClient.auth.getUser(token)
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid or expired authentication session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // 3. If a patient report is referenced, verify user permissions securely via Admin client
    let reportContext = ''
    if (reportId) {
      const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)

      const { data: report, error: reportError } = await supabaseAdmin
        .from('lab_reports')
        .select('*, patients(full_name)')
        .eq('id', reportId)
        .single()

      if (reportError || !report) {
        return new Response(JSON.stringify({ error: 'Requested report not found or inaccessible' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      // Role check: patient can only see own report, staff (doctor/admin/lab) can see permitted reports
      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

      const allowedStaffRoles = ['admin', 'doctor', 'lab_staff']
      const isOwner = report.patient_user_id === user.id
      if (!isOwner && !allowedStaffRoles.includes(profile?.role)) {
        return new Response(JSON.stringify({ error: 'Access denied to this report' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      if (report.file_path) {
        reportContext = `\n\n[ATTACHED MEDICAL REPORT]\nReport: ${report.report_name}\nPatient: ${report.patients?.full_name ?? 'N/A'}\nType: ${report.test_type ?? 'Medical'}\nDate: ${new Date(report.created_at).toLocaleDateString()}\nNotes: ${report.notes ?? 'None'}\n`
      }
    }

    // 4. Retrieve AI API key from server-side secret environment
    const openRouterKey = Deno.env.get('OPENROUTER_API_KEY')
    const geminiKey = Deno.env.get('GEMINI_API_KEY')
    const apiKey = openRouterKey || geminiKey

    if (!apiKey) {
      return new Response(JSON.stringify({
        content: '⚙️ **AI service not configured yet.**\n\nTo enable the AI assistant:\n1. Set your AI API key in Supabase Edge Secrets (`OPENROUTER_API_KEY` or `GEMINI_API_KEY`)\n2. Deploy the function:\n```bash\nnpx supabase secrets set GEMINI_API_KEY=your_key --project-ref jntxkclbeqthqfarnjjj\n```',
        sources: []
      }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // 5. Append report context to the last user message
    const messagesWithContext = [...messages]
    if (reportContext && messagesWithContext.length > 0) {
      const lastIndex = messagesWithContext.length - 1
      if (messagesWithContext[lastIndex].role === 'user') {
        messagesWithContext[lastIndex] = {
          ...messagesWithContext[lastIndex],
          content: messagesWithContext[lastIndex].content + reportContext
        }
      }
    }

    // 6. Invoke AI Provider
    let responseContent = ''
    const sources: Array<{ title: string; section?: string }> = []

    if (openRouterKey) {
      const aiResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${openRouterKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://arogya-healthcare.app',
          'X-Title': 'Arogya AI Medical Assistant',
        },
        body: JSON.stringify({
          model: 'google/gemini-2.0-flash-001',
          messages: messagesWithContext,
          max_tokens: 1500,
          temperature: 0.3,
        }),
      })

      if (!aiResponse.ok) {
        const errBody = await aiResponse.json().catch(() => ({}))
        const msg = errBody?.error?.message ?? `HTTP ${aiResponse.status}`
        throw new Error(`OpenRouter Error: ${msg}`)
      }

      const aiData = await aiResponse.json()
      responseContent = aiData.choices?.[0]?.message?.content ?? 'No response generated.'
    } else {
      // Gemini API (supports gemini-2.0-flash and gemini-1.5-flash)
      const geminiMessages = messagesWithContext
        .filter(m => m.role !== 'system')
        .map(m => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }]
        }))

      const systemPrompt = messagesWithContext.find(m => m.role === 'system')?.content

      const payload: any = {
        contents: geminiMessages,
        generationConfig: { maxOutputTokens: 1500, temperature: 0.3 }
      }
      if (systemPrompt) {
        payload.system_instruction = { parts: [{ text: systemPrompt }] }
      }

      // Use Gemini 3.8 Flash
      const aiResponse = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${geminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      )

      if (!aiResponse.ok) {
        const errBody = await aiResponse.json().catch(() => ({}))
        const msg = errBody?.error?.message ?? `HTTP ${aiResponse.status}`
        throw new Error(`Google Gemini Error: ${msg}`)
      }

      const aiData = await aiResponse.json()
      responseContent = aiData.candidates?.[0]?.content?.parts?.[0]?.text ?? 'No response generated.'
    }

    // 7. Clinical disclaimer
    if (!responseContent.toLowerCase().includes('consult') && !responseContent.toLowerCase().includes('doctor')) {
      responseContent += '\n\n---\n⚕️ *This information is for educational purposes only. Please consult your physician or healthcare specialist for medical diagnosis or treatment.*'
    }

    // 8. Server-side audit logging
    if (supabaseServiceKey) {
      try {
        const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)
        await supabaseAdmin.from('audit_events').insert({
          user_id: user.id,
          action: 'view',
          table_name: 'ai_assistant',
          description: `AI assistant query processed${reportId ? ` with report ${reportId}` : ''}`,
        })
      } catch (logErr) {
        console.error('Audit log notice:', logErr)
      }
    }

    return new Response(JSON.stringify({ content: responseContent, sources }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })

  } catch (error: any) {
    console.error('Edge Function processing error:', error?.message)
    return new Response(JSON.stringify({
      error: error?.message ?? 'An error occurred while communicating with the AI service. Please verify your AI API key.'
    }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})
