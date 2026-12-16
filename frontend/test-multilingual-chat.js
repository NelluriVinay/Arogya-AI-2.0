/**
 * test-multilingual-chat.js
 * Comprehensive verification of strict multilingual enforcement (en, te, ta),
 * script contamination detection, single bounded retry, conversation history isolation,
 * streaming deduplication, RAG medical report analysis across languages, and live Ollama tests.
 */

import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { processDocumentBuffer } from './src/backend/documentProcessor.js'
import {
  chatWithOllama,
  buildHardenedSystemPrompt,
  normalizeLanguageChoice,
  validateLanguageOutput,
  sanitizeConversationHistory,
  hasRepetitiveAnswer,
  OLLAMA_TEXT_MODEL
} from './src/backend/ollamaChatService.js'

console.log('🧪 ========================================================')
console.log('🧪 STARTING MULTILINGUAL CHATBOT VERIFICATION SUITE')
console.log('🧪 ========================================================\n')

async function runTests() {
  // ── 1. Language Normalization ───────────────────────────────────────────
  console.log('▶ Test 1: Language normalization (en, te, ta & legacy variants)...')
  assert.strictEqual(normalizeLanguageChoice('English', 'en').code, 'en')
  assert.strictEqual(normalizeLanguageChoice('Telugu', 'te').code, 'te')
  assert.strictEqual(normalizeLanguageChoice('Tamil', 'ta').code, 'ta')
  assert.strictEqual(normalizeLanguageChoice('', 'te-IN').code, 'te')
  assert.strictEqual(normalizeLanguageChoice('', 'ta-IN').code, 'ta')
  assert.strictEqual(normalizeLanguageChoice('', '').code, 'en')
  console.log('  ✓ Language normalization verified for en, te, ta.\n')

  // ── 2. Output Script Contamination & Language Validation ────────────────
  console.log('▶ Test 2: Output script validation & contamination detection...')
  const chineseBugExample = 'Systolic blood pressure is the top number representing the force of your heart pumping out blood. Together they indicate how efficiently your心脏在泵血和血管中流动的阻力。正常范围通常为120/80 mmHg或以下。'
  const bugCheck = validateLanguageOutput(chineseBugExample, 'en')
  assert.strictEqual(bugCheck.valid, false, 'Must reject English+Chinese mixed output')
  assert.strictEqual(bugCheck.errorType, 'SCRIPT_CONTAMINATION')

  const validEn = validateLanguageOutput('Systolic pressure (top number) measures force when the heart beats. Normal blood pressure is around 120/80 mmHg.', 'en')
  assert.strictEqual(validEn.valid, true)

  const validTeWithUnits = validateLanguageOutput('మీ రక్త నివేదిక ప్రకారం Hemoglobin విలువ 11.2 g/dL (సాధారణ పరిధి 13.5 - 17.5 g/dL) గా ఉంది. సాధారణ రక్తపోటు 120/80 mmHg ఉంటుంది.', 'te')
  assert.strictEqual(validTeWithUnits.valid, true, 'Must allow medical units & abbreviations in Telugu')

  const validTaWithUnits = validateLanguageOutput('உங்கள் அறிக்கையின்படி Hemoglobin அளவு 11.2 g/dL ஆகும். சாதாரண இரத்த அழுத்தம் 120/80 mmHg வரை இருக்கும்.', 'ta')
  assert.strictEqual(validTaWithUnits.valid, true, 'Must allow medical units & abbreviations in Tamil')

  const transliteratedTe = validateLanguageOutput('Namaskaram, rakthapotu ante heart blood pump chesinappudu kalige pressure.', 'te')
  assert.strictEqual(transliteratedTe.valid, false, 'Must reject Latin transliteration when Telugu is selected')

  const wrongLangTa = validateLanguageOutput('Blood pressure is the force of blood pushing against artery walls.', 'ta')
  assert.strictEqual(wrongLangTa.valid, false, 'Must reject English reply when Tamil is selected')

  const mixedJa = validateLanguageOutput('రక్తపోటు అంటే గుండె కొట్టుకున్నప్పుడు 血圧 అழுத்தம்.', 'te')
  assert.strictEqual(mixedJa.valid, false, 'Must reject CJK/Japanese mixed into Telugu')
  console.log('  ✓ Output validation catches CJK, wrong scripts, English leaks, and transliteration while preserving medical units.\n')

  // ── 3. Conversation History Isolation & Deduplication ───────────────────
  console.log('▶ Test 3: Conversation history language isolation & deduplication...')
  const mixedHistory = [
    { role: 'assistant', isWelcome: true, content: 'Hello! I am your Arogya AI Medical Assistant...' },
    { role: 'user', content: 'What is BP?', languageCode: 'en' },
    { role: 'assistant', content: 'Blood pressure is...', languageCode: 'en' },
    { role: 'user', content: 'రక్తపోటు అంటే ఏమిటి?', languageCode: 'te' },
    { role: 'user', content: 'రక్తపోటు అంటే ఏమిటి?', languageCode: 'te' },
  ]
  const isolatedTe = sanitizeConversationHistory(mixedHistory, 'te')
  assert.strictEqual(isolatedTe.length, 1, 'Should exclude welcome, prior English turns, and duplicate consecutive turns')
  assert.strictEqual(isolatedTe[0].content, 'రక్తపోటు అంటే ఏమిటి?')

  // Ensure system prompt prioritizes selected language after RAG block too
  const ragSysPrompt = buildHardenedSystemPrompt([{ filename: 'lab.pdf', text: 'Hemoglobin 11.2 g/dL' }], false, 'Tamil', 'ta')
  assert.ok(ragSysPrompt.includes('STRICT LANGUAGE RULE') && ragSysPrompt.includes('Tamil'))
  assert.ok(ragSysPrompt.endsWith('Never mix Chinese, Japanese, or unexpected languages into the reply.'))
  console.log('  ✓ History isolation, deduplication, and system prompt priority verified.\n')

  // ── 4. Bounded Single Retry & Error on Persistent Contamination ─────────
  console.log('▶ Test 4: Bounded single-retry behavior (mocked Ollama)...')
  const originalFetch = global.fetch
  let chatCallCount = 0
  try {
    // 4a: First response has Chinese contamination, second retry succeeds cleanly
    global.fetch = async (url) => {
      if (String(url).endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: OLLAMA_TEXT_MODEL }] }), { status: 200 })
      }
      chatCallCount += 1
      const reply = chatCallCount === 1
        ? 'Systolic pressure measures your心脏在泵血.'
        : 'Systolic pressure is the top number when your heart beats, and diastolic is the bottom number when it rests.'
      return new Response(JSON.stringify({ model: OLLAMA_TEXT_MODEL, message: { content: reply }, done: true }), { status: 200 })
    }

    const retryOk = await chatWithOllama({
      messages: [{ role: 'user', content: 'Explain systolic and diastolic blood pressure.' }],
      language: 'English',
      languageCode: 'en'
    })
    assert.strictEqual(retryOk.success, true, 'Retry after contamination should succeed')
    assert.strictEqual(chatCallCount, 2, 'Should retry exactly once (2 total chat calls)')
    assert.ok(!/[\p{Script=Han}]/u.test(retryOk.content))

    // 4b: Both initial and retry fail validation -> stops at 1 retry and returns safe error
    chatCallCount = 0
    global.fetch = async (url) => {
      if (String(url).endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: OLLAMA_TEXT_MODEL }] }), { status: 200 })
      }
      chatCallCount += 1
      return new Response(JSON.stringify({
        model: OLLAMA_TEXT_MODEL,
        message: { content: 'Blood pressure 心脏在泵血.' },
        done: true
      }), { status: 200 })
    }

    const retryFail = await chatWithOllama({
      messages: [{ role: 'user', content: 'Explain hypertension.' }],
      language: 'English',
      languageCode: 'en'
    })
    assert.strictEqual(retryFail.success, false, 'Persistent contamination must return error instead of broken text')
    assert.strictEqual(retryFail.errorType, 'SCRIPT_CONTAMINATION')
    assert.strictEqual(chatCallCount, 2, 'Must NOT retry indefinitely (max 1 retry = 2 calls)')
    console.log('  ✓ Single bounded retry and safe error verified.\n')
  } finally {
    global.fetch = originalFetch
  }

  // ── 5. Live Ollama Tests: English, Telugu, Tamil & Streaming ────────────
  console.log(`▶ Test 5: Live Ollama tests using model "${OLLAMA_TEXT_MODEL}"...`)

  // 5A. English (fresh conversation, streaming enabled to verify no duplicate chunks)
  let streamedEn = ''
  const enRes = await chatWithOllama({
    messages: [{ role: 'user', content: 'Explain systolic and diastolic blood pressure in simple English.' }],
    language: 'English',
    languageCode: 'en',
    onToken: (tok) => { streamedEn += tok },
    onReset: () => { streamedEn = '' }
  })
  assert.strictEqual(enRes.success, true, `English chat failed: ${enRes.error}`)
  assert.strictEqual(validateLanguageOutput(enRes.content, 'en').valid, true, 'English output must pass script check')
  assert.strictEqual(hasRepetitiveAnswer(enRes.content), false, 'English output must not repeat sentences')
  assert.strictEqual(streamedEn.trim(), enRes.content.trim(), 'Streamed text must match final content without duplication')
  console.log('  [English OK]:', enRes.content)

  // 5B. Telugu (fresh conversation)
  let streamedTe = ''
  const teRes = await chatWithOllama({
    messages: [{ role: 'user', content: 'నమస్కారం. రక్తపోటు అంటే ఏమిటి? సులభమైన తెలుగులో వివరించండి.' }],
    language: 'Telugu',
    languageCode: 'te',
    onToken: (tok) => { streamedTe += tok },
    onReset: () => { streamedTe = '' }
  })
  assert.strictEqual(teRes.success, true, `Telugu chat failed: ${teRes.error}`)
  assert.strictEqual(validateLanguageOutput(teRes.content, 'te').valid, true, 'Telugu output must pass script check')
  assert.strictEqual(hasRepetitiveAnswer(teRes.content), false, 'Telugu output must not repeat sentences')
  assert.strictEqual(streamedTe.trim(), teRes.content.trim(), 'Telugu streamed text must match final content')
  console.log('  [Telugu OK]:', teRes.content)

  // 5C. Tamil (fresh conversation)
  let streamedTa = ''
  const taRes = await chatWithOllama({
    messages: [{ role: 'user', content: 'வணக்கம். இரத்த அழுத்தம் என்றால் என்ன? எளிய தமிழில் விளக்குங்கள்.' }],
    language: 'Tamil',
    languageCode: 'ta',
    onToken: (tok) => { streamedTa += tok },
    onReset: () => { streamedTa = '' }
  })
  assert.strictEqual(taRes.success, true, `Tamil chat failed: ${taRes.error}`)
  assert.strictEqual(validateLanguageOutput(taRes.content, 'ta').valid, true, 'Tamil output must pass script check')
  assert.strictEqual(hasRepetitiveAnswer(taRes.content), false, 'Tamil output must not repeat sentences')
  assert.strictEqual(streamedTa.trim(), taRes.content.trim(), 'Tamil streamed text must match final content')
  console.log('  [Tamil OK]:', taRes.content)

  // ── 6. RAG & Medical Report Preservation across Languages ───────────────
  console.log('\n▶ Test 6: RAG Medical Report preservation in English & Telugu...')
  const pdfPath = path.resolve('scratch/Sample_Blood_Test.pdf')
  assert.ok(fs.existsSync(pdfPath), 'Sample_Blood_Test.pdf must exist')
  const pdfDoc = await processDocumentBuffer('Sample_Blood_Test.pdf', fs.readFileSync(pdfPath))
  assert.strictEqual(pdfDoc.success, true)

  const ragEn = await chatWithOllama({
    messages: [{ role: 'user', content: 'What is the hemoglobin value and fasting blood glucose?' }],
    activeDocuments: [pdfDoc],
    language: 'English',
    languageCode: 'en'
  })
  assert.strictEqual(ragEn.success, true, `RAG English failed: ${ragEn.error}`)
  assert.strictEqual(validateLanguageOutput(ragEn.content, 'en').valid, true)
  assert.ok(ragEn.content.includes('11.2') && ragEn.content.includes('142'), 'RAG English must preserve 11.2 and 142')
  console.log('  [RAG English OK]:', ragEn.content)

  const ragTe = await chatWithOllama({
    messages: [{ role: 'user', content: 'ఈ రిపోర్ట్‌లో హీమోగ్లోబిన్ (Hemoglobin) విలువ ఎంత ఉంది? సులభమైన తెలుగులో చెప్పండి.' }],
    activeDocuments: [pdfDoc],
    language: 'Telugu',
    languageCode: 'te'
  })
  assert.strictEqual(ragTe.success, true, `RAG Telugu failed: ${ragTe.error}`)
  assert.strictEqual(validateLanguageOutput(ragTe.content, 'te').valid, true, 'RAG Telugu output must be in Telugu script')
  assert.ok(ragTe.content.includes('11.2'), 'RAG Telugu must preserve exact measurement 11.2')
  console.log('  [RAG Telugu OK]:', ragTe.content)

  console.log('\n========================================================')
  console.log('🎉 ALL MULTILINGUAL CHATBOT VERIFICATION TESTS PASSED!')
  console.log('========================================================')
}

runTests().catch(err => {
  console.error('❌ Multilingual verification failed:', err)
  process.exit(1)
})
