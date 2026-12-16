/**
 * vitePluginDocumentBackend.js
 * Vite dev-server middleware plugin providing local endpoints:
 * - POST /api/document/process (document/image extraction & waveform rendering)
 * - POST /api/document/chat    (document & ECG image-grounded Ollama chat)
 * - GET  /api/document/health  (system & Ollama capability status)
 */

import { processDocumentBuffer, MAX_FILE_SIZE } from './documentProcessor.js'
import { chatWithOllama, detectOllamaCapabilities } from './ollamaChatService.js'
import { extractBearerToken, requireAuthenticatedUser, verifyReportAuthorization } from './authMiddleware.js'
import {
  handleNomineeSendInvite,
  handleNomineeInvitationPreview,
  handleNomineeInvitationRespond,
  handleNomineeReportAccess,
} from './nomineeService.js'

function sendJson(res, statusCode, data) {
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(data))
}

function readBody(req, limit = MAX_FILE_SIZE * 2) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let totalLength = 0
    let tooLarge = false

    req.on('data', chunk => {
      if (tooLarge) return
      totalLength += chunk.length
      if (totalLength > limit) {
        tooLarge = true
        const error = new Error(`Request exceeds the ${Math.round(limit / (1024 * 1024))} MB limit.`)
        error.status = 413
        error.errorType = 'PAYLOAD_TOO_LARGE'
        reject(error)
        return
      }
      chunks.push(chunk)
    })

    req.on('end', () => {
      if (!tooLarge) resolve(Buffer.concat(chunks))
    })

    req.on('error', reject)
  })
}

function withTimeout(promise, timeoutMs, message, errorType) {
  let timeoutId
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timeoutId = setTimeout(() => {
        const error = new Error(message)
        error.status = 504
        error.errorType = errorType
        reject(error)
      }, timeoutMs)
    })
  ]).finally(() => clearTimeout(timeoutId))
}

export function documentBackendPlugin() {
  return {
    name: 'arogya-document-backend',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0]

        // 1. Health & Capability endpoint
        if (url === '/api/document/health' && req.method === 'GET') {
          try {
            const caps = await detectOllamaCapabilities('http://127.0.0.1:11434')
            return sendJson(res, 200, {
              status: 'healthy',
              ollamaOnline: caps.online,
              textModel: caps.textModel,
              visionModel: caps.visionModel,
              installedModels: caps.installedModels || [],
              timestamp: new Date().toISOString()
            })
          } catch {
            return sendJson(res, 200, {
              status: 'healthy',
              ollamaOnline: false,
              timestamp: new Date().toISOString()
            })
          }
        }

        // 2. Document text and image extraction endpoint (authenticated users only)
        if (url === '/api/document/process' && req.method === 'POST') {
          try {
            const authUser = await requireAuthenticatedUser(req, res)
            if (!authUser) return

            const rawBody = await readBody(req)
            const json = JSON.parse(rawBody.toString('utf-8'))
            const { filename, fileBase64, fileSize, reportId, shareId } = json

            if (reportId || shareId) {
              const authz = await verifyReportAuthorization({
                reportId,
                shareId,
                token: extractBearerToken(req),
                authUser,
              })
              if (!authz.authorized) {
                return sendJson(res, authz.status || 403, {
                  success: false,
                  error: authz.error,
                  errorType: authz.errorType || 'FORBIDDEN',
                })
              }
            }

            if (!filename || !fileBase64) {
              return sendJson(res, 400, {
                success: false,
                error: 'Filename and base64 file data are required.',
                errorType: 'MISSING_DATA'
              })
            }

            const buffer = Buffer.from(fileBase64, 'base64')
            const extractionStarted = Date.now()
            const result = await withTimeout(
              processDocumentBuffer(filename, buffer),
              90000,
              'Document processing exceeded 90 seconds. Try a smaller or text-based report.',
              'DOCUMENT_TIMEOUT'
            )

            result.timings = { ...(result.timings || {}), extractionMs: Date.now() - extractionStarted }

            if (!result.success) {
              return sendJson(res, 400, result)
            }

            return sendJson(res, 200, result)
          } catch (err) {
            console.error('[Arogya backend] document processing failed:', err?.errorType || err?.name || 'Error')
            const status = err.status || (err instanceof SyntaxError ? 400 : 500)
            return sendJson(res, status, {
              success: false,
              error: err instanceof SyntaxError ? 'Request body must be valid JSON.' : (err.message || 'Document processing failed.'),
              errorType: err.errorType || (err instanceof SyntaxError ? 'INVALID_JSON' : 'SERVER_ERROR')
            })
          }
        }

        // 3. Document chat endpoint (authenticated users only)
        if (url === '/api/document/chat' && req.method === 'POST') {
          try {
            const authUser = await requireAuthenticatedUser(req, res)
            if (!authUser) return

            const rawBody = await readBody(req, MAX_FILE_SIZE * 3)
            const json = JSON.parse(rawBody.toString('utf-8'))
          const { messages, activeDocuments, model, temperature, language, languageCode, stream, reportId, shareId } = json

            if (reportId || shareId) {
              const authz = await verifyReportAuthorization({
                reportId,
                shareId,
                token: extractBearerToken(req),
                authUser,
              })
              if (!authz.authorized) {
                return sendJson(res, authz.status || 403, {
                  success: false,
                  error: authz.error,
                  errorType: authz.errorType || 'FORBIDDEN',
                })
              }
            }

            if (!messages || !Array.isArray(messages)) {
              return sendJson(res, 400, {
                success: false,
                error: 'A valid messages array is required.',
                errorType: 'INVALID_MESSAGES'
              })
            }

            const abortController = new AbortController()
            res.on('close', () => {
              if (!res.writableEnded) abortController.abort()
            })
            const streamEvent = event => {
              if (!res.destroyed) res.write(`${JSON.stringify(event)}\n`)
            }
            if (stream) {
              res.statusCode = 200
              res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
              res.setHeader('Cache-Control', 'no-cache, no-transform')
              res.setHeader('X-Accel-Buffering', 'no')
              res.flushHeaders?.()
            }
            const result = await chatWithOllama({
              messages,
              activeDocuments: activeDocuments || [],
              model,
              temperature,
              language,
              languageCode,
              onToken: stream ? content => streamEvent({ type: 'token', content }) : undefined,
              onStage: stream ? stage => streamEvent({ type: 'stage', ...stage }) : undefined,
              onReset: stream ? () => streamEvent({ type: 'reset' }) : undefined,
              signal: abortController.signal
            })

            if (stream) {
              if (result.success) streamEvent({ type: 'done', referencedDocs: result.referencedDocs, model: result.model, timings: result.timings })
              else streamEvent({ type: 'error', error: result.error, errorType: result.errorType })
              return res.end()
            }
            const statusCode = result.success ? 200 : (result.status || (result.isOffline ? 503 : 500))
            if (!result.success) console.error('[Arogya backend] Ollama request failed:', result.errorType || 'INFERENCE_ERROR')
            return sendJson(res, statusCode, result)
          } catch (err) {
            console.error('[Arogya backend] chat request failed:', err?.errorType || err?.name || 'Error')
            const status = err.status || (err instanceof SyntaxError ? 400 : 500)
            return sendJson(res, status, {
              success: false,
              error: err instanceof SyntaxError ? 'Request body must be valid JSON.' : (err.message || 'Chat service failed.'),
              errorType: err.errorType || (err instanceof SyntaxError ? 'INVALID_JSON' : 'SERVER_ERROR')
            })
          }
        }

        // 4. Nominee Gmail invitation & report-access endpoints
        if (url === '/api/nominee/send-invite' && req.method === 'POST') {
          try {
            const rawBody = await readBody(req, 1024 * 1024)
            return await handleNomineeSendInvite(req, res, rawBody)
          } catch (err) {
            return sendJson(res, err.status || 500, { success: false, error: err.message })
          }
        }

        if (url === '/api/nominee/invitation/preview' && req.method === 'POST') {
          try {
            const rawBody = await readBody(req, 1024 * 1024)
            return await handleNomineeInvitationPreview(req, res, rawBody)
          } catch (err) {
            return sendJson(res, err.status || 500, { success: false, error: err.message })
          }
        }

        if (url === '/api/nominee/invitation/respond' && req.method === 'POST') {
          try {
            const rawBody = await readBody(req, 1024 * 1024)
            return await handleNomineeInvitationRespond(req, res, rawBody)
          } catch (err) {
            return sendJson(res, err.status || 500, { success: false, error: err.message })
          }
        }

        if (url === '/api/nominee/report-access' && req.method === 'POST') {
          try {
            const rawBody = await readBody(req, 1024 * 1024)
            return await handleNomineeReportAccess(req, res, rawBody)
          } catch (err) {
            return sendJson(res, err.status || 500, { success: false, error: err.message })
          }
        }

        next()
      })
    }
  }
}
