/**
 * test-blood-report-analysis.js
 * Automated verification of Blood Test Report PDF analysis and Q&A:
 * 1. "Summarize my uploaded report."
 * 2. "What is the hemoglobin value?"
 * 3. "Which results are outside their listed reference ranges?"
 * 4. "Explain the report in simple English."
 *
 * Verifies that the chatbot does NOT return generic welcome/capabilities boilerplate
 * and strictly answers using extracted report evidence.
 */

import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { processDocumentBuffer } from './src/backend/documentProcessor.js'
import { chatWithOllama } from './src/backend/ollamaChatService.js'

console.log('🧪 ========================================================')
console.log('🧪 STARTING BLOOD TEST REPORT PDF ANALYSIS VERIFICATION')
console.log('🧪 ========================================================\n')

async function runReportTests() {
  // 1. Read the synthetic blood test PDF
  const pdfPath = path.resolve('scratch/Sample_Blood_Test.pdf')
  assert.ok(fs.existsSync(pdfPath), 'Sample_Blood_Test.pdf must exist')
  const pdfBuffer = fs.readFileSync(pdfPath)

  console.log('▶ Step 1: Processing Sample_Blood_Test.pdf buffer...')
  const processResult = await processDocumentBuffer('Sample_Blood_Test.pdf', pdfBuffer)
  assert.strictEqual(processResult.success, true, 'PDF extraction must succeed')
  assert.strictEqual(processResult.fileType, 'pdf')
  assert.ok(processResult.text.includes('Hemoglobin 11.2 g/dL'), 'Extracted text contains Hemoglobin')
  assert.ok(processResult.text.includes('13.5 - 17.5'), 'Extracted text contains reference range')
  assert.ok(processResult.text.includes('Fasting Blood Glucose 142 mg/dL'), 'Extracted glucose')
  assert.ok(processResult.text.includes('HbA1c') && processResult.text.includes('6.9 %'), 'Extracted HbA1c')
  console.log('  ✓ PDF text extraction succeeded with full biomarker data.\n')

  const activeDocs = [processResult]

  // 2. Test Question 1: "Summarize my uploaded report."
  console.log('▶ Step 2: Testing "Summarize my uploaded report."...')
  const res1 = await chatWithOllama({
    messages: [
      { role: 'user', content: 'Summarize my uploaded report.' }
    ],
    activeDocuments: activeDocs
  })
  assert.strictEqual(res1.success, true, 'Ollama query 1 must succeed')
  const t1 = res1.content
  assert.ok(!t1.includes('Hello! I am your Arogya AI'), 'Must NOT return generic welcome greeting!')
  assert.ok(!t1.includes('I can answer general health questions, explain medical terminology'), 'Must NOT return generic capabilities boilerplate!')
  assert.ok(t1.includes('11.2') || t1.includes('Hemoglobin') || t1.includes('hemoglobin'), 'Summary must mention hemoglobin')
  assert.ok(t1.includes('Amit Patel') || t1.includes('Blood Panel') || t1.includes('report') || t1.includes('glucose'), 'Summary must analyze report content')
  console.log('  ✓ Summarization test passed without generic welcome boilerplate.\n')

  // 3. Test Question 2: "What is the hemoglobin value?"
  console.log('▶ Step 3: Testing "What is the hemoglobin value?"...')
  const res2 = await chatWithOllama({
    messages: [
      { role: 'user', content: 'Summarize my uploaded report.' },
      { role: 'assistant', content: t1 },
      { role: 'user', content: 'What is the hemoglobin value?' }
    ],
    activeDocuments: activeDocs
  })
  assert.strictEqual(res2.success, true, 'Ollama query 2 must succeed')
  const t2 = res2.content
  assert.ok(!t2.includes('Hello! I am your Arogya AI'), 'Must NOT return generic welcome greeting!')
  assert.ok(t2.includes('11.2'), 'Must cite exact hemoglobin value 11.2 g/dL')
  assert.ok(t2.includes('g/dL') || t2.toLowerCase().includes('hemoglobin'), 'Must mention hemoglobin or units')
  console.log('  ✓ Hemoglobin extraction test passed with exact value (11.2 g/dL).\n')

  // 4. Test Question 3: "Which results are outside their listed reference ranges?"
  console.log('▶ Step 4: Testing "Which results are outside their listed reference ranges?"...')
  const res3 = await chatWithOllama({
    messages: [
      { role: 'user', content: 'Which results are outside their listed reference ranges?' }
    ],
    activeDocuments: activeDocs
  })
  assert.strictEqual(res3.success, true, 'Ollama query 3 must succeed')
  const t3 = res3.content.toLowerCase()
  assert.ok(!t3.includes('hello! i am your arogya ai'), 'Must NOT return generic welcome greeting!')
  assert.ok(t3.includes('hemoglobin') || t3.includes('glucose') || t3.includes('hba1c') || t3.includes('cholesterol'), 'Must identify out-of-range tests')
  assert.ok(t3.includes('low') || t3.includes('high') || t3.includes('outside'), 'Must indicate outside status')
  console.log('  ✓ Out-of-range comparison test passed.\n')

  // 5. Test Question 4: "Explain the report in simple English."
  console.log('▶ Step 5: Testing "Explain the report in simple English."...')
  const res4 = await chatWithOllama({
    messages: [
      { role: 'user', content: 'Explain the report in simple English.' }
    ],
    activeDocuments: activeDocs
  })
  assert.strictEqual(res4.success, true, 'Ollama query 4 must succeed')
  const t4 = res4.content
  assert.ok(!t4.includes('Hello! I am your Arogya AI'), 'Must NOT return generic welcome greeting!')
  assert.ok(t4.length > 100, 'Must provide detailed plain-English explanation')
  console.log('  ✓ Simple English explanation test passed.\n')

  console.log('========================================================')
  console.log('🎉 ALL 4 BLOOD REPORT ANALYSIS TESTS COMPLETED & PASSED!')
  console.log('========================================================')
}

runReportTests().catch(err => {
  console.error('❌ Blood report analysis test failed:', err)
  process.exit(1)
})
