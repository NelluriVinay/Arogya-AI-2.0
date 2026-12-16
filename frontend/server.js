/**
 * server.js
 * Standalone Node.js HTTP backend server for Arogya 2.0 Document Processing & Ollama Chat.
 * Provides /api/document/process, /api/document/chat, and /api/document/health.
 */

import http from 'node:http'
import { processDocumentBuffer, MAX_FILE_SIZE } from './src/backend/documentProcessor.js'
import { chatWithOllama, detectOllamaCapabilities } from './src/backend/ollamaChatService.js'
import { extractBearerToken, requireAuthenticatedUser, verifyReportAuthorization } from './src/backend/authMiddleware.js'
import {
  handleNomineeSendInvite,
  handleNomineeInvitationPreview,
  handleNomineeInvitationRespond,
  handleNomineeReportAccess,
} from './src/backend/nomineeService.js'

export const PORT = process.env.PORT || 3001

export function createArogyaServer() {
  return http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')

    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }

    const url = req.url?.split('?')[0]

    // 1. Health check
    if (url === '/api/document/health' && req.method === 'GET') {
      try {
        const caps = await detectOllamaCapabilities('http://127.0.0.1:11434')
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({
          status: 'healthy',
          ollamaOnline: caps.online,
          textModel: caps.textModel,
          visionModel: caps.visionModel,
          installedModels: caps.installedModels || [],
          timestamp: new Date().toISOString()
        }))
        return
      } catch {
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({
          status: 'healthy',
          ollamaOnline: false,
          timestamp: new Date().toISOString()
        }))
        return
      }
    }

    // 2. Document & Image extraction (authenticated users only)
    if (url === '/api/document/process' && req.method === 'POST') {
      try {
        const authUser = await requireAuthenticatedUser(req, res)
        if (!authUser) return

        const chunks = []
        let total = 0
        for await (const chunk of req) {
          total += chunk.length
          if (total > MAX_FILE_SIZE * 2) {
            res.statusCode = 413
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ success: false, error: 'File payload exceeds 20MB limit.' }))
            return
          }
          chunks.push(chunk)
        }

        const rawBody = Buffer.concat(chunks).toString('utf-8')
        const { filename, fileBase64, fileSize, reportId, shareId } = JSON.parse(rawBody)

        if (reportId || shareId) {
          const authz = await verifyReportAuthorization({
            reportId,
            shareId,
            token: extractBearerToken(req),
            authUser,
          })
          if (!authz.authorized) {
            res.statusCode = authz.status || 403
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ success: false, errorType: authz.errorType, error: authz.error }))
            return
          }
        }

        if (!filename || !fileBase64) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ success: false, error: 'Filename and base64 data required.' }))
          return
        }

        const buffer = Buffer.from(fileBase64, 'base64')
        const result = await processDocumentBuffer(filename, buffer)

        res.statusCode = result.success ? 200 : 400
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(result))
        return
      } catch (err) {
        res.statusCode = 500
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ success: false, error: err.message }))
        return
      }
    }

    // 3. Document chat (authenticated users only)
    if (url === '/api/document/chat' && req.method === 'POST') {
      try {
        const authUser = await requireAuthenticatedUser(req, res)
        if (!authUser) return

        const chunks = []
        for await (const chunk of req) chunks.push(chunk)
        const rawBody = Buffer.concat(chunks).toString('utf-8')
        const { messages, activeDocuments, model, temperature, language, languageCode, reportId, shareId } = JSON.parse(rawBody)

        if (reportId || shareId) {
          const authz = await verifyReportAuthorization({
            reportId,
            shareId,
            token: extractBearerToken(req),
            authUser,
          })
          if (!authz.authorized) {
            res.statusCode = authz.status || 403
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ success: false, errorType: authz.errorType, error: authz.error }))
            return
          }
        }

        const result = await chatWithOllama({
          messages: messages || [],
          activeDocuments: activeDocuments || [],
          model,
          temperature,
          language,
          languageCode
        })

        res.statusCode = result.success ? 200 : (result.isOffline ? 503 : 500)
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(result))
        return
      } catch (err) {
        res.statusCode = 500
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ success: false, error: err.message }))
        return
      }
    }

    // 4. Nominee Gmail invitation & shared-report access endpoints
    if (
      req.method === 'POST' &&
      [
        '/api/nominee/send-invite',
        '/api/nominee/invitation/preview',
        '/api/nominee/invitation/respond',
        '/api/nominee/report-access',
      ].includes(url)
    ) {
      try {
        const chunks = []
        for await (const chunk of req) chunks.push(chunk)
        const rawBody = Buffer.concat(chunks)
        if (url === '/api/nominee/send-invite') return await handleNomineeSendInvite(req, res, rawBody)
        if (url === '/api/nominee/invitation/preview') return await handleNomineeInvitationPreview(req, res, rawBody)
        if (url === '/api/nominee/invitation/respond') return await handleNomineeInvitationRespond(req, res, rawBody)
        if (url === '/api/nominee/report-access') return await handleNomineeReportAccess(req, res, rawBody)
      } catch (err) {
        res.statusCode = 500
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ success: false, error: err.message }))
        return
      }
    }

    res.statusCode = 404
    res.end('Not Found')
  })
}

if (process.argv[1] && process.argv[1].endsWith('server.js')) {
  const server = createArogyaServer()
  server.listen(PORT, () => {
    console.log(`[Arogya Document Backend] Running on http://127.0.0.1:${PORT}`)
  })
}
