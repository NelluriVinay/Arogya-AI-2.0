/// <reference path="../deno.d.ts" />
// Supabase Edge Function: summarize-report
// Deploy: npx supabase functions deploy summarize-report
// Purpose: Extract text from PDF and generate AI summary — server-side only

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { reportId } = await req.json()

    const authHeader = req.headers.get('Authorization')
    if (!authHeader || !reportId) {
      return new Response(JSON.stringify({ error: 'Missing authorization or report ID' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Verify user
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    )
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders })
    }

    // Fetch report with admin client (bypass RLS for server-side access)
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const { data: report, error: reportError } = await supabaseAdmin
      .from('lab_reports')
      .select('*, patients(full_name, date_of_birth, blood_group, allergies)')
      .eq('id', reportId)
      .single()

    if (reportError || !report?.file_path) {
      return new Response(JSON.stringify({ error: 'Report not found or no file attached' }), {
        status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Verify access
    const { data: profile } = await supabaseAdmin
      .from('profiles').select('role').eq('id', user.id).single()

    const isPatientOwner = report.patient_user_id === user.id
    const hasStaffAccess = ['admin', 'doctor', 'lab_staff'].includes(profile?.role)
    if (!isPatientOwner && !hasStaffAccess) {
      return new Response(JSON.stringify({ error: 'Access denied' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Get signed URL for the file (10 minute expiry)
    const { data: signedUrlData, error: urlError } = await supabaseAdmin.storage
      .from('medical-reports')
      .createSignedUrl(report.file_path, 600)

    if (urlError || !signedUrlData?.signedUrl) {
      return new Response(JSON.stringify({ error: 'Failed to access report file' }), {
        status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // For PDF text extraction, ideally use a service or Deno-compatible PDF parser
    // Here we build a context from report metadata
    const reportContext = `
Lab Report Summary Request:
- Patient: ${report.patients?.full_name}
- Report: ${report.report_name}
- Type: ${report.test_type ?? 'Not specified'}
- Date: ${new Date(report.created_at).toLocaleDateString()}
- Lab Notes: ${report.notes ?? 'None'}
- Patient Info: Blood Group ${report.patients?.blood_group}, Known Allergies: ${report.patients?.allergies ?? 'None'}

Please provide:
1. A plain-language summary of what this report type measures
2. What the test results typically indicate
3. What values to be aware of
4. Any follow-up recommendations based on the report type
5. A reminder to consult the treating physician for interpretation of actual results
`

    const apiKey = Deno.env.get('OPENROUTER_API_KEY') ?? Deno.env.get('GEMINI_API_KEY')
    if (!apiKey) {
      return new Response(JSON.stringify({
        summary: '⚙️ AI API key not configured. Add OPENROUTER_API_KEY or GEMINI_API_KEY to Edge Function secrets.',
        sources: []
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const isOpenRouter = !!Deno.env.get('OPENROUTER_API_KEY')
    let summary = ''

    if (isOpenRouter) {
      const aiRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://arogya-healthcare.app',
          'X-Title': 'Arogya Report Summarizer',
        },
        body: JSON.stringify({
          model: 'google/gemini-2.0-flash-001',
          messages: [
            { role: 'system', content: 'You are a medical AI assistant. Summarize lab reports in clear, patient-friendly language. Always recommend consulting a doctor for actual diagnosis.' },
            { role: 'user', content: reportContext }
          ],
          max_tokens: 1000,
          temperature: 0.2,
        }),
      })
      const aiData = await aiRes.json()
      summary = aiData.choices?.[0]?.message?.content ?? 'Unable to generate summary.'
    } else {
      const aiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: reportContext }] }],
            generationConfig: { maxOutputTokens: 1000, temperature: 0.2 },
          }),
        }
      )
      const aiData = await aiRes.json()
      summary = aiData.candidates?.[0]?.content?.parts?.[0]?.text ?? 'Unable to generate summary.'
    }

    // Save AI summary to DB
    await supabaseAdmin
      .from('lab_reports')
      .update({ ai_summary: summary, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
      .eq('id', reportId)

    // Audit log
    await supabaseAdmin.from('audit_events').insert({
      user_id: user.id, action: 'view', table_name: 'lab_reports',
      record_id: reportId, description: `AI summary generated for report ${report.report_name}`,
    })

    return new Response(JSON.stringify({
      summary,
      reportName: report.report_name,
      patientName: report.patients?.full_name,
      sources: [{
        title: 'AI-Generated Summary',
        section: 'Based on report metadata and general medical knowledge',
      }]
    }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

  } catch (error) {
    console.error('summarize-report error:', error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})
