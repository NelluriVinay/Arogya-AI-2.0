import fs from 'node:fs';
import { processDocumentBuffer } from '../src/backend/documentProcessor.js';
import { chatWithOllama } from '../src/backend/ollamaChatService.js';

async function test() {
  const buf = fs.readFileSync('scratch/deidentified_clinical_12lead_ecg.jpg');
  const doc = await processDocumentBuffer('deidentified_clinical_12lead_ecg.jpg', buf);
  
  const testPrompt = "Analyze this ECG report. Extract visible lead details, printed measurements (heart rate, intervals), and machine interpretation.";

  const res = await chatWithOllama({
    messages: [{ role: 'user', content: testPrompt }],
    activeDocuments: [doc]
  });
  console.log('--- STATUS:', res.success, 'MODEL:', res.model);
  console.log('--- LLAVA RESPONSE ---');
  console.log(res.content);
}
test().catch(console.error);

