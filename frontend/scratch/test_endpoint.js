async function testProcessEndpoint() {
  const reportLines = [
    'METROPOLIS DIAGNOSTIC HEALTHCARE LABORATORY',
    'PATIENT REPORT: COMPREHENSIVE BLOOD PANEL',
    'Patient Name: Amit Patel | Age: 45 | Sex: Male | Date: 20-Oct-2026',
    'Hemoglobin 11.2 g/dL (Reference: 13.5 - 17.5) LOW',
    'Fasting Blood Glucose 142 mg/dL (Reference: 70 - 99) HIGH',
    'HbA1c 6.9 % (Reference: < 5.7) HIGH'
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
  const base64 = buf.toString('base64')

  console.log('Sending POST to http://localhost:5173/api/document/process...')
  const res = await fetch('http://localhost:5173/api/document/process', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: 'Blood_Test.pdf',
      fileSize: buf.length,
      fileBase64: base64
    })
  })

  console.log('Response status:', res.status)
  const data = await res.json()
  console.log('Response data:', data)

  if (data.success) {
    console.log('\nNow testing /api/document/chat with this document...')
    const chatRes = await fetch('http://localhost:5173/api/document/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [
          { role: 'user', content: 'What is the hemoglobin value and is it normal?' }
        ],
        activeDocuments: [data],
        model: 'llama3.2:3b'
      })
    })
    console.log('Chat response status:', chatRes.status)
    const chatData = await chatRes.json()
    console.log('Chat response content:\n', chatData.content)
  }
}

testProcessEndpoint().catch(console.error)
