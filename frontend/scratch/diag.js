import { processDocumentBuffer } from '../src/backend/documentProcessor.js'
import { chatWithOllama } from '../src/backend/ollamaChatService.js'

async function run() {
  const reportLines = [
    'METROPOLIS DIAGNOSTIC HEALTHCARE LABORATORY',
    'PATIENT REPORT: COMPREHENSIVE BLOOD PANEL',
    'Patient Name: Amit Patel | Age: 45 | Sex: Male | Date: 20-Oct-2026',
    '------------------------------------------------------------------',
    'TEST NAME                   VALUE     UNIT       REFERENCE RANGE   STATUS',
    'Hemoglobin                  11.2      g/dL       13.5 - 17.5       LOW',
    'RBC Count                   4.1       mil/uL     4.5 - 5.9         LOW',
    'WBC (Total Leucocytes)      7500      cells/uL   4500 - 11000      NORMAL',
    'Platelet Count              210000    /uL        150000 - 450000   NORMAL',
    'Fasting Blood Glucose       142       mg/dL      70 - 99           HIGH',
    'HbA1c Glycated Hemoglobin   6.9       %          < 5.7             HIGH (Diabetes)',
    'Total Cholesterol           220       mg/dL      < 200             HIGH',
    'Serum Creatinine            0.9       mg/dL      0.7 - 1.3         NORMAL',
    '------------------------------------------------------------------',
    'Report verified by Dr. K. Mehta, MD (Pathology)'
  ]

  const streamBody = ['BT', '/F1 10 Tf', '40 750 Td']
  reportLines.forEach((l, idx) => {
    if (idx > 0) streamBody.push('0 -18 Td')
    streamBody.push('(' + l.replace(/[()\\]/g, '') + ') Tj')
  })
  streamBody.push('ET')
  const sb = streamBody.join('\n')

  const pdfStr = [
    '%PDF-1.4',
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Courier >> >> >> >> endobj',
    '4 0 obj << /Length ' + sb.length + ' >>',
    'stream',
    sb,
    'endstream',
    'endobj',
    'xref',
    '0 5',
    '0000000000 65535 f ',
    '0000000009 00000 n ',
    '0000000058 00000 n ',
    '0000000115 00000 n ',
    '0000000285 00000 n ',
    'trailer << /Size 5 /Root 1 0 R >>',
    'startxref',
    '400',
    '%%EOF'
  ].join('\n')

  const buf = Buffer.from(pdfStr)
  const processRes = await processDocumentBuffer('Amit_Patel_Blood_Report.pdf', buf)
  console.log('processRes success:', processRes.success)
  console.log('Extracted text preview:\n', processRes.text)

  const historyForApi = [
    {
      role: 'assistant',
      content: "Hello! I am your Arogya AI Medical Assistant, running completely on-device via local Ollama (`llama3.2:3b`).\n\nI can answer general health questions, explain medical terminology, and discuss wellness topics.\n\n📎 **Document Analysis:** You can upload a PDF, Word (.docx), or text file, and I will summarize it, explain sections, extract key information, or answer questions based on its contents."
    },
    {
      role: 'user',
      content: 'Please summarize this document, explain its key clinical findings, and highlight any important values.'
    }
  ]

  console.log('\nCalling chatWithOllama with extracted doc and history...')
  const chatRes = await chatWithOllama({
    messages: historyForApi,
    activeDocuments: [processRes],
    model: 'llama3.2:3b'
  })

  console.log('\n--- CHAT RESPONSE ---')
  console.log(chatRes.content)
}

run().catch(console.error)
