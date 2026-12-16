import fs from 'node:fs';
import { processDocumentBuffer } from '../src/backend/documentProcessor.js';
import { chatWithOllama } from '../src/backend/ollamaChatService.js';

async function testBoth() {
  console.log('=== TEST 1: Genuine De-identified Educational ECG ===');
  const clinicalBuf = fs.readFileSync('scratch/deidentified_clinical_12lead_ecg.jpg');
  const clinicalDoc = await processDocumentBuffer('deidentified_clinical_12lead_ecg.jpg', clinicalBuf);
  
  const structuredInstruction = `Please analyze the attached ECG report document / image following these clinical guidelines:
1. Extract visible printed values separately with their units:
   - Heart Rate (bpm)
   - PR Interval (ms)
   - QRS Duration (ms)
   - QT/QTc (ms)
   - Axis (degrees)
   - Machine Interpretation (quote verbatim)
   If any value is clearly printed, report it accurately with units. If a value is not visible or unreadable, say "Not legible" or "Not provided". Never invent measurements.
2. Waveform Observations: Describe only features you can reasonably identify (e.g. 12-lead layout, regularity). State uncertainty clearly. Do not claim to confirm or rule out a heart attack. If you cannot interpret the waveform, state that limitation clearly and still summarize all legible printed report information.
3. Authenticity: Do not automatically label this ECG as synthetic. Call it synthetic only if the document explicitly indicates it is synthetic. Otherwise, state that authenticity cannot be determined from the image alone.`;

  const clinicalRes = await chatWithOllama({
    messages: [
      { role: 'user', content: `Analyze this ECG report.\n\n${structuredInstruction}` }
    ],
    activeDocuments: [clinicalDoc]
  });
  console.log('--- Clinical ECG Result ---');
  console.log('Success:', clinicalRes.success, 'Model:', clinicalRes.model);
  console.log(clinicalRes.content);

  console.log('\n=== TEST 2: Synthetic Sample ECG PDF ===');
  const ecgPdfLines = [
    'SYNTHETIC TRAINING SAMPLE - NOT A REAL PATIENT',
    'CARDIOLOGY SIMULATION SYSTEM - 12-LEAD ELECTROCARDIOGRAM',
    'Ventricular Rate: 72 bpm | PR Interval: 156 ms | QRS Duration: 88 ms | QT/QTc: 382/418 ms',
    'P-R-T Axes: 45 / 58 / 32 degrees',
    'Speed: 25 mm/s | Voltage: 10 mm/mV | Filter: 0.05 - 150 Hz',
    'Leads: I, II, III, aVR, aVL, aVF, V1, V2, V3, V4, V5, V6',
    'Machine Interpretation: Normal Sinus Rhythm. Simulated waveform.'
  ];
  const streamBody = ['BT', '/F1 10 Tf', '30 750 Td'];
  ecgPdfLines.forEach((l, idx) => {
    if (idx > 0) streamBody.push('0 -18 Td');
    streamBody.push('(' + l.replace(/[()\\]/g, '') + ') Tj');
  });
  streamBody.push('ET');
  const sb = streamBody.join('\n');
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
  ].join('\n');
  const synthDoc = await processDocumentBuffer('Synthetic_ECG_Sample.pdf', Buffer.from(pdfStr));
  const synthRes = await chatWithOllama({
    messages: [
      { role: 'user', content: `Analyze this ECG report.\n\n${structuredInstruction}` }
    ],
    activeDocuments: [synthDoc]
  });
  console.log('--- Synthetic ECG Result ---');
  console.log('Success:', synthRes.success, 'Model:', synthRes.model);
  console.log(synthRes.content);
}

testBoth().catch(console.error);
