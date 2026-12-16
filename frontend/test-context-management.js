/**
 * test-context-management.js
 * Verifies Ollama num_ctx=4096 configuration, token-aware input management,
 * history trimming, oversized pre-flight error handling, chunked large-PDF extraction
 * and hierarchical combining, and live end-to-end requests across English, Telugu,
 * Tamil, short PDFs, and large multi-page medical PDFs.
 */

import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { processDocumentBuffer } from './src/backend/documentProcessor.js'
import {
  chatWithOllama,
  OLLAMA_NUM_CTX,
  OLLAMA_TEXT_MODEL,
  estimateTokenCount,
  estimateMessagesTokens,
  splitReportText,
  fitMessagesToTokenBudget,
  validateLanguageOutput
} from './src/backend/ollamaChatService.js'

console.log('🧪 ========================================================')
console.log('🧪 STARTING OLLAMA CONTEXT-LENGTH & CHUNKING VERIFICATION')
console.log('🧪 ========================================================\n')

/**
 * Generates a valid multi-page PDF buffer from an array of pages (each an array of text lines).
 */
function createMultiPagePdf(pagesLines) {
  const objects = []
  const pageObjNums = []
  let nextObj = 3 // 1 = Catalog, 2 = Pages, 3 = Font

  const fontObjNum = 3
  nextObj = 4

  for (const lines of pagesLines) {
    const pageObjNum = nextObj++
    const contentObjNum = nextObj++
    pageObjNums.push({ pageObjNum, contentObjNum, lines })
  }

  objects.push({ id: 1, body: `1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj` })
  objects.push({ id: 2, body: `2 0 obj << /Type /Pages /Kids [${pageObjNums.map(p => `${p.pageObjNum} 0 R`).join(' ')}] /Count ${pageObjNums.length} >> endobj` })
  objects.push({ id: 3, body: `3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj` })

  for (const p of pageObjNums) {
    const streamLines = ['BT', '/F1 10 Tf', '40 750 Td']
    p.lines.forEach((line, idx) => {
      if (idx > 0) streamLines.push('0 -14 Td')
      streamLines.push(`(${line.replace(/[()\\]/g, '')}) Tj`)
    })
    streamLines.push('ET')
    const sb = streamLines.join('\n')
    objects.push({
      id: p.pageObjNum,
      body: `${p.pageObjNum} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${p.contentObjNum} 0 R /Resources << /Font << /F1 3 0 R >> >> >> endobj`
    })
    objects.push({
      id: p.contentObjNum,
      body: `${p.contentObjNum} 0 obj << /Length ${sb.length} >>\nstream\n${sb}\nendstream\nendobj`
    })
  }

  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  objects.sort((a, b) => a.id - b.id)
  for (const obj of objects) {
    offsets[obj.id] = Buffer.byteLength(pdf, 'utf-8')
    pdf += obj.body + '\n'
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf-8')
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let id = 1; id <= objects.length; id += 1) {
    pdf += String(offsets[id]).padStart(10, '0') + ' 00000 n \n'
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  return Buffer.from(pdf, 'utf-8')
}

async function runTests() {
  // ── 1. Context Configuration Check ──────────────────────────────────────
  console.log('▶ Test 1: Verifying OLLAMA_NUM_CTX = 4096 and token estimation...')
  assert.strictEqual(OLLAMA_NUM_CTX, 4096, 'Default context size must be 4096')
  const enTokens = estimateTokenCount('Explain systolic and diastolic blood pressure.')
  const labTokens = estimateTokenCount('Hemoglobin 11.2 g/dL (Ref: 13.5-17.5) LOW | Glucose 142 mg/dL HIGH')
  const teTokens = estimateTokenCount('నమస్కారం. రక్తపోటు అంటే ఏమిటి?')
  assert.ok(enTokens > 0 && labTokens > enTokens && teTokens > enTokens, 'Estimator must account for dense lab tables and Indic scripts')
  console.log(`  ✓ OLLAMA_NUM_CTX=${OLLAMA_NUM_CTX}; sample estimates: EN=${enTokens}, Lab=${labTokens}, TE=${teTokens}.\n`)

  // ── 2. History Trimming & Oversized Pre-Flight Guard ────────────────────
  console.log('▶ Test 2: Verifying history trimming and pre-flight context guard...')
  const largeHistory = Array.from({ length: 12 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `Turn ${i}: ` + 'Detailed clinical follow-up note with measurements 120/80 mmHg and 142 mg/dL. '.repeat(8)
  }))
  const fitted = fitMessagesToTokenBudget({
    systemContent: 'You are Arogya AI.',
    priorHistory: largeHistory,
    latestUserContent: 'Summarize my latest reading.',
    maxInputTokens: 600,
    maxHistoryTurns: 6
  })
  assert.strictEqual(fitted.fits, true, 'History should trim cleanly to fit budget')
  assert.ok(fitted.trimmedTurns > 0, 'Older conversation turns must be trimmed when exceeding token budget')
  assert.ok(estimateMessagesTokens(fitted.messages) <= 600, 'Final fitted messages must fit within budget')
  assert.strictEqual(fitted.messages[0].role, 'system')
  assert.strictEqual(fitted.messages[fitted.messages.length - 1].content, 'Summarize my latest reading.')

  // Verify oversized single prompt is blocked BEFORE hitting Ollama
  const originalFetch = global.fetch
  let chatEndpointCalled = false
  try {
    global.fetch = async (url) => {
      if (String(url).endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: OLLAMA_TEXT_MODEL }] }), { status: 200 })
      }
      chatEndpointCalled = true
      throw new Error('Should not send oversized single message to /api/chat')
    }
    const oversizedUserMsg = 'Hemoglobin 11.2 g/dL, Glucose 142 mg/dL, Cholesterol 240 mg/dL. '.repeat(260)
    const oversizedRes = await chatWithOllama({
      messages: [{ role: 'user', content: oversizedUserMsg }],
      language: 'English',
      languageCode: 'en'
    })
    assert.strictEqual(oversizedRes.success, false)
    assert.strictEqual(oversizedRes.errorType, 'CONTEXT_LIMIT_EXCEEDED')
    assert.strictEqual(oversizedRes.status, 413)
    assert.strictEqual(chatEndpointCalled, false, 'Oversized request must be blocked BEFORE sending to Ollama')
    console.log('  ✓ History trimmed cleanly and oversized request blocked pre-flight without calling /api/chat.\n')
  } finally {
    global.fetch = originalFetch
  }

  // ── 3. Verify num_ctx=4096 and num_predict separation on all Ollama payloads ──
  console.log('▶ Test 3: Verifying num_ctx=4096 and num_predict separation in outgoing Ollama requests...')
  const recordedPayloads = []
  try {
    global.fetch = async (url, init) => {
      if (String(url).endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: OLLAMA_TEXT_MODEL }] }), { status: 200 })
      }
      const body = JSON.parse(init.body)
      recordedPayloads.push(body)
      return new Response(JSON.stringify({
        model: OLLAMA_TEXT_MODEL,
        message: { content: 'Systolic is top pressure and diastolic is bottom pressure.' },
        done: true
      }), { status: 200 })
    }
    const checkRes = await chatWithOllama({
      messages: [{ role: 'user', content: 'Explain BP briefly.' }],
      language: 'English',
      languageCode: 'en'
    })
    assert.strictEqual(checkRes.success, true)
    assert.strictEqual(recordedPayloads.length, 1)
    assert.strictEqual(recordedPayloads[0].options.num_ctx, 4096)
    assert.notStrictEqual(recordedPayloads[0].options.num_predict, 4096, 'num_predict must remain separate from num_ctx')
    assert.strictEqual(recordedPayloads[0].options.num_predict, 280)
    console.log('  ✓ Outgoing payload sets num_ctx=4096 and num_predict=280 independently.\n')
  } finally {
    global.fetch = originalFetch
  }

  // ── 4. Live Ollama: Small EN, TE, TA, and Short Medical PDF ─────────────
  console.log('▶ Test 4: Live Ollama tests (Small EN question, TE question, TA question, Short PDF)...')
  const smallEn = await chatWithOllama({
    messages: [{ role: 'user', content: 'What is a normal resting heart rate for adults?' }],
    language: 'English',
    languageCode: 'en'
  })
  assert.strictEqual(smallEn.success, true, `Small EN failed: ${smallEn.error}`)
  assert.strictEqual(validateLanguageOutput(smallEn.content, 'en').valid, true)
  console.log('  [Small EN OK]:', smallEn.content.replace(/\n+/g, ' '))

  const teRes = await chatWithOllama({
    messages: [{ role: 'user', content: 'నమస్కారం. రక్తపోటు అంటే ఏమిటి? సులభమైన తెలుగులో వివరించండి.' }],
    language: 'Telugu',
    languageCode: 'te'
  })
  assert.strictEqual(teRes.success, true, `Telugu failed: ${teRes.error}`)
  assert.strictEqual(validateLanguageOutput(teRes.content, 'te').valid, true)
  console.log('  [Telugu OK]:', teRes.content)

  const taRes = await chatWithOllama({
    messages: [{ role: 'user', content: 'வணக்கம். இரத்த அழுத்தம் என்றால் என்ன? எளிய தமிழில் விளக்குங்கள்.' }],
    language: 'Tamil',
    languageCode: 'ta'
  })
  assert.strictEqual(taRes.success, true, `Tamil failed: ${taRes.error}`)
  assert.strictEqual(validateLanguageOutput(taRes.content, 'ta').valid, true)
  console.log('  [Tamil OK]:', taRes.content)

  const shortPdfPath = path.resolve('scratch/Sample_Blood_Test.pdf')
  const shortDoc = await processDocumentBuffer('Sample_Blood_Test.pdf', fs.readFileSync(shortPdfPath))
  assert.strictEqual(shortDoc.success, true)
  const shortPdfRes = await chatWithOllama({
    messages: [{ role: 'user', content: 'Summarize the abnormal values in this report.' }],
    activeDocuments: [shortDoc],
    language: 'English',
    languageCode: 'en'
  })
  assert.strictEqual(shortPdfRes.success, true, `Short PDF failed: ${shortPdfRes.error}`)
  assert.ok(shortPdfRes.content.includes('11.2') || shortPdfRes.content.includes('142'), 'Short PDF preserves lab values')
  console.log('  [Short PDF OK]:', shortPdfRes.content.replace(/\n+/g, ' '))

  // ── 5. Live Ollama: Large Multi-Page Medical PDF (>3000 tokens, chunked & RAG-analyzed) ──
  console.log('\n▶ Test 5: Live Large Multi-Page Medical PDF (chunk extraction + combining + RAG in EN & TE)...')
  const page1 = [
    'COMPREHENSIVE CLINICAL DIAGNOSTIC REPORT - PAGE 1',
    'Patient: Meena Krishnan | Age: 54 | Sex: Female | Report Date: 2026-11-18',
    'Section 1: Complete Blood Count (CBC)',
    'Hemoglobin: 9.8 g/dL | Reference: 12.0 - 15.5 g/dL | Flag: LOW (Anemia)',
    'RBC Count: 3.7 million/mcL | Reference: 3.9 - 5.0 | Flag: LOW',
    'WBC Count: 7400 /mcL | Reference: 4500 - 11000 | Flag: Normal',
    'Platelet Count: 245000 /mcL | Reference: 150000 - 450000 | Flag: Normal',
    'Hematocrit (PCV): 30.2 % | Reference: 36.0 - 46.0 % | Flag: LOW',
    'MCV: 74.0 fL | Reference: 80.0 - 100.0 fL | Flag: LOW (Microcytic)',
    'MCH: 24.5 pg | Reference: 27.0 - 33.0 pg | Flag: LOW',
    ...Array.from({ length: 24 }, (_, idx) => `CBC Differential Marker ${idx + 1}: Within standard normal reference interval (Flag: Normal)`)
  ]
  const page2 = [
    'COMPREHENSIVE CLINICAL DIAGNOSTIC REPORT - PAGE 2',
    'Report Date: 2026-11-18 | Section 2: Metabolic, Glycemic & Renal Panel',
    'Fasting Blood Glucose: 168 mg/dL | Reference: 70 - 99 mg/dL | Flag: HIGH',
    'HbA1c (Glycated Hemoglobin): 8.4 % | Reference: <5.7 % | Flag: HIGH',
    'Serum Creatinine: 1.9 mg/dL | Reference: 0.6 - 1.1 mg/dL | Flag: HIGH',
    'Blood Urea Nitrogen (BUN): 28 mg/dL | Reference: 7 - 20 mg/dL | Flag: HIGH',
    'eGFR: 38 mL/min/1.73m2 | Reference: >=60 | Flag: LOW',
    'Sodium: 139 mEq/L | Reference: 135 - 145 | Flag: Normal',
    'Potassium: 4.6 mEq/L | Reference: 3.5 - 5.1 | Flag: Normal',
    ...Array.from({ length: 24 }, (_, idx) => `Electrolyte & Trace Panel Item ${idx + 1}: Normal physiological value (Flag: Normal)`)
  ]
  const page3 = [
    'COMPREHENSIVE CLINICAL DIAGNOSTIC REPORT - PAGE 3',
    'Report Date: 2026-11-18 | Section 3: Lipid & Liver Function Panel',
    'Total Cholesterol: 238 mg/dL | Reference: <200 mg/dL | Flag: HIGH',
    'LDL Cholesterol: 156 mg/dL | Reference: <100 mg/dL | Flag: HIGH',
    'HDL Cholesterol: 38 mg/dL | Reference: >50 mg/dL | Flag: LOW',
    'Triglycerides: 210 mg/dL | Reference: <150 mg/dL | Flag: HIGH',
    'SGOT (AST): 31 U/L | Reference: 8 - 40 U/L | Flag: Normal',
    'SGPT (ALT): 29 U/L | Reference: 7 - 45 U/L | Flag: Normal',
    ...Array.from({ length: 24 }, (_, idx) => `Urinalysis & Microscopy Row ${idx + 1}: Negative / Normal limits`)
  ]

  const page4 = [
    'COMPREHENSIVE CLINICAL DIAGNOSTIC REPORT - PAGE 4',
    'Report Date: 2026-11-18 | Section 4: Thyroid & Iron Studies',
    'TSH (Thyroid Stimulating Hormone): 6.8 uIU/mL | Reference: 0.4 - 4.0 uIU/mL | Flag: HIGH (Subclinical Hypothyroidism)',
    'Free T4: 0.9 ng/dL | Reference: 0.8 - 1.8 ng/dL | Flag: Normal',
    'Serum Ferritin: 9.0 ng/mL | Reference: 15.0 - 150.0 ng/mL | Flag: LOW',
    'Serum Iron: 34 mcg/dL | Reference: 50 - 170 mcg/dL | Flag: LOW',
    ...Array.from({ length: 28 }, (_, idx) => `Endocrine & Iron Panel Marker ${idx + 1}: Within expected standard normal limits (Flag: Normal)`)
  ]

  const largePdfBuf = createMultiPagePdf([page1, page2, page3, page4])
  const largeDoc = await processDocumentBuffer('Comprehensive_MultiPage_Lab_Report.pdf', largePdfBuf)
  assert.strictEqual(largeDoc.success, true, 'Large PDF parsing must succeed')
  assert.strictEqual(largeDoc.truncated, false, 'Large PDF should stay within documentProcessor char cap')
  const rawTokens = estimateTokenCount(largeDoc.text)
  console.log(`  Large PDF stats: pages=${largeDoc.pageCount}, chars=${largeDoc.charCount}, estimatedTokens=${rawTokens}`)
  assert.ok(rawTokens > 2500, `Large PDF must exceed 2500 tokens to force chunked extraction (got ${rawTokens})`)

  const stages = []
  const largeEnRes = await chatWithOllama({
    messages: [{ role: 'user', content: 'List the report date and the key abnormal lab values with their units from all sections.' }],
    activeDocuments: [largeDoc],
    language: 'English',
    languageCode: 'en',
    onStage: (s) => stages.push(s.phase)
  })
  assert.strictEqual(largeEnRes.success, true, `Large PDF English RAG failed: ${largeEnRes.error}`)
  assert.ok(stages.includes('summarizing_report'), 'Large PDF must trigger chunk-based extraction stage')
  assert.strictEqual(validateLanguageOutput(largeEnRes.content, 'en').valid, true)
  const out = largeEnRes.content
  assert.ok(
    out.includes('9.8') || out.includes('8.4') || out.includes('1.9') || out.includes('168') || out.includes('238'),
    'Large PDF RAG answer must preserve abnormal measurements across sections'
  )
  assert.ok(out.includes('2026-11-18') || out.includes('November 18') || out.includes('Nov 18'), 'Large PDF RAG answer must preserve report date')
  console.log('  [Large PDF RAG English OK]:', out.replace(/\n+/g, ' '))

  // Test RAG follow-up on the SAME large PDF in Telugu!
  const largeTeRes = await chatWithOllama({
    messages: [
      { role: 'user', content: 'List the report date and abnormal values.', languageCode: 'en' },
      { role: 'assistant', content: out, languageCode: 'en' },
      { role: 'user', content: 'ఈ రిపోర్ట్‌లో HbA1c మరియు Hemoglobin విలువలు ఎంత ఉన్నాయి? సులభమైన తెలుగులో చెప్పండి.', languageCode: 'te' }
    ],
    activeDocuments: [largeDoc],
    language: 'Telugu',
    languageCode: 'te'
  })
  assert.strictEqual(largeTeRes.success, true, `Large PDF Telugu RAG failed: ${largeTeRes.error}`)
  assert.strictEqual(validateLanguageOutput(largeTeRes.content, 'te').valid, true, 'Large PDF Telugu RAG must stay in Telugu script')
  assert.ok(largeTeRes.content.includes('8.4') || largeTeRes.content.includes('9.8'), 'Large PDF Telugu RAG must preserve measurements')
  console.log('  [Large PDF RAG Telugu OK]:', largeTeRes.content.replace(/\n+/g, ' '))

  console.log('\n========================================================')
  console.log('🎉 ALL CONTEXT-LENGTH, CHUNKING & RAG TESTS PASSED!')
  console.log('========================================================')
}

runTests().catch(err => {
  console.error('❌ Context-management verification failed:', err)
  process.exit(1)
})
