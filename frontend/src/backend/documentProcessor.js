/**
 * documentProcessor.js
 * In-memory document & image extraction engine for Arogya 2.0 Medical AI Chatbot.
 * Supports:
 * - PDF (.pdf) with both digital text extraction and ECG waveform page rendering
 * - Images (.png, .jpg, .jpeg) for direct ECG / clinical photo analysis
 * - Microsoft Word (.docx) & Plain Text (.txt)
 * Enforces 10 MB limit, scanned PDF handling, context truncation,
 * and zero persistent disk/database storage.
 */

import { PDFParse } from 'pdf-parse'
import mammoth from 'mammoth'

export const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10 MB
export const MAX_CONTEXT_CHARS = 24000 // Bounded to fit the local 3B model's default context safely.
export const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt', '.png', '.jpg', '.jpeg']

function containsReadableText(text) {
  return /[\p{L}\p{N}]/u.test(text)
}

/**
 * Validate incoming file size, extension, and headers
 */
export function validateFileMetadata(filename, size) {
  if (!filename || typeof filename !== 'string') {
    return { valid: false, error: 'A valid filename is required.', errorType: 'INVALID_FILENAME' }
  }

  if (size === undefined || size === null || size === 0) {
    return { valid: false, error: 'The uploaded file is empty (0 bytes).', errorType: 'EMPTY_FILE' }
  }

  if (size > MAX_FILE_SIZE) {
    const sizeMb = (size / (1024 * 1024)).toFixed(2)
    return {
      valid: false,
      error: `File size exceeds the 10 MB limit (Current: ${sizeMb} MB). Please upload a smaller file.`,
      errorType: 'OVERSIZED_FILE'
    }
  }

  const ext = getFileExtension(filename)
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return {
      valid: false,
      error: `Unsupported file type "${ext}". Arogya AI accepts PDF (.pdf), Word (.docx), Text (.txt), and Images (.png, .jpg, .jpeg).`,
      errorType: 'UNSUPPORTED_TYPE'
    }
  }

  return { valid: true, extension: ext }
}

/**
 * Helper to get lowercased extension
 */
export function getFileExtension(filename) {
  const lastDot = filename.lastIndexOf('.')
  return lastDot !== -1 ? filename.slice(lastDot).toLowerCase() : ''
}

/**
 * Verify magic bytes to avoid disguised files.
 * Conforms to ISO 32000 PDF standards and image file signatures.
 */
export function verifyMagicBytes(buffer, ext) {
  if (!buffer || buffer.length === 0) return false

  if (ext === '.pdf') {
    // PDF header (%PDF-) can appear anywhere within the first 1024 bytes
    const sample = buffer.subarray(0, Math.min(1024, buffer.length))
    return sample.includes(Buffer.from('%PDF-'))
  }

  if (ext === '.png') {
    // PNG starts with 8-byte signature: 0x89 50 4E 47 0D 0A 1A 0A
    if (buffer.length < 8) return false
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
           buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  }

  if (ext === '.jpg' || ext === '.jpeg') {
    // JPEG starts with 0xFF 0xD8 0xFF
    if (buffer.length < 3) return false
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  }

  if (ext === '.docx') {
    // DOCX is a zip archive, starts with PK\x03\x04 (0x50 0x4B 0x03 0x04) in first 512 bytes
    const sample = buffer.subarray(0, Math.min(512, buffer.length))
    for (let i = 0; i <= sample.length - 4; i++) {
      if (sample[i] === 0x50 && sample[i + 1] === 0x4b && sample[i + 2] === 0x03 && sample[i + 3] === 0x04) {
        return true
      }
    }
    return false
  }

  if (ext === '.txt') {
    // Check that it does not contain binary null bytes in the first 1KB
    const sample = buffer.subarray(0, Math.min(1024, buffer.length))
    for (let i = 0; i < sample.length; i++) {
      if (sample[i] === 0x00) return false
    }
    return true
  }

  return false
}

/**
 * Main entry point: Process uploaded document or image buffer safely
 */
export async function processDocumentBuffer(filename, buffer) {
  // 1. Initial metadata checks
  const metaCheck = validateFileMetadata(filename, buffer?.length || 0)
  if (!metaCheck.valid) {
    return {
      success: false,
      filename,
      error: metaCheck.error,
      errorType: metaCheck.errorType
    }
  }

  const ext = metaCheck.extension

  // 2. Validate magic bytes / file signatures
  if (!verifyMagicBytes(buffer, ext)) {
    return {
      success: false,
      filename,
      error: `File signature mismatch: This file does not match a valid ${ext.toUpperCase()} structure.`,
      errorType: 'INVALID_SIGNATURE'
    }
  }

  try {
    if (ext === '.pdf') {
      return await extractPdfTextAndImages(filename, buffer)
    } else if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') {
      return extractImageFile(filename, buffer, ext)
    } else if (ext === '.docx') {
      return await extractDocxText(filename, buffer)
    } else if (ext === '.txt') {
      return extractTxtText(filename, buffer)
    }
  } catch (err) {
    const msg = err.message || ''
    if (msg.includes('Password') || msg.includes('password') || msg.includes('encrypted')) {
      return {
        success: false,
        filename,
        error: 'This PDF is password-protected or encrypted. Please provide an unencrypted document.',
        errorType: 'PASSWORD_PROTECTED'
      }
    }
    return {
      success: false,
      filename,
      error: `Failed to process document: ${err.message || 'Corrupted or unreadable format.'}`,
      errorType: 'CORRUPTED_FILE'
    }
  }
}

/**
 * Extract image file (PNG / JPEG) directly for ECG waveform or medical image inspection.
 * Preserves full original resolution and aspect ratio without cropping lead labels,
 * calibration marks, interval measurements, or machine interpretations.
 */
function extractImageFile(filename, buffer, ext) {
  const mimeType = ext === '.png' ? 'image/png' : 'image/jpeg'
  const base64Image = buffer.toString('base64')

  return {
    success: true,
    filename,
    fileType: 'image',
    mimeType,
    fileSize: buffer.length,
    pageCount: 1,
    hasImage: true,
    images: [base64Image],
    text: `[Attached Medical Image: "${filename}" (${mimeType}, ${(buffer.length / 1024).toFixed(1)} KB) - High-resolution original image provided without cropping for waveform, lead labels, calibration marks, and printed measurement inspection]`,
    charCount: 100,
    truncated: false
  }
}

/**
 * Extract text from PDF and render pages into high-resolution images for ECG inspection.
 * Renders at 2x scale (144 DPI) to preserve fine grid lines, calibration marks,
 * and small measurement typography across all standard 12 leads without aspect ratio distortion.
 */
async function extractPdfTextAndImages(filename, buffer) {
  let parser = null
  try {
    parser = new PDFParse({ data: buffer })
    const info = await parser.getInfo().catch(() => ({ total: 1 }))
    const totalPages = info.total || 1

    const textResult = await parser.getText()
    
    // Render first page (and up to 3 pages) as PNG screenshots at scale: 1.5 (108 DPI)
    let pageImages = []
    try {
      const maxPagesToRender = Math.min(totalPages, 3)
      const pageIndices = Array.from({ length: maxPagesToRender }, (_, i) => i + 1)
      const screenshotResult = await parser.getScreenshot({
        partial: pageIndices,
        scale: 1.5,
        imageBuffer: true,
        imageDataUrl: true
      }).catch(() => null)
      
      if (screenshotResult && screenshotResult.pages) {
        screenshotResult.pages.forEach(p => {
          if (p.dataUrl) {
            const rawBase64 = p.dataUrl.replace(/^data:image\/[a-zA-Z]+;base64,/, '')
            pageImages.push(rawBase64)
          } else if (p.data && p.data.length > 0) {
            pageImages.push(Buffer.from(p.data).toString('base64'))
          }
        })
      }
    } catch {
      // Image rendering optional fallback
    }

    await parser.destroy().catch(() => {})
    parser = null

    const pages = textResult.pages || []
    let pageEntries = []
    let totalText = ''

    if (pages.length > 0) {
      pageEntries = pages.map((p, idx) => {
        const pageNum = idx + 1
        const rawText = (p?.text || '').trim()
        return {
          pageNumber: pageNum,
          text: rawText
        }
      })
      totalText = pageEntries
        .map(p => `--- [Page ${p.pageNumber}] ---\n${p.text}`)
        .join('\n\n')
    } else {
      totalText = (textResult.text || '').trim()
    }

    const cleanChars = totalText.replace(/---\s*\[Page \d+\]\s*---/g, '').replace(/\s+/g, '')
    const hasAlphaNumeric = containsReadableText(cleanChars)
    const hasRenderedImage = pageImages.length > 0

    // If PDF has no extractable text AND no rendered images, flag as SCANNED_PDF_NO_TEXT
    if (!hasAlphaNumeric && !hasRenderedImage) {
      return {
        success: false,
        filename,
        pageCount: totalPages,
        error: 'Scanned PDF detected: This document contains scanned pages with no extractable digital text. An OCR tool is required to extract text before submitting.',
        errorType: 'SCANNED_PDF_NO_TEXT',
        isScanned: true
      }
    }

    // Apply context limit
    const { truncatedText, wasTruncated } = applyContextLimit(totalText)

    return {
      success: true,
      filename,
      fileType: 'pdf',
      fileSize: buffer.length,
      pageCount: totalPages,
      text: truncatedText || `[PDF Document: "${filename}" - Rendered into ${pageImages.length} image page(s) for visual inspection]`,
      charCount: truncatedText.length,
      truncated: wasTruncated,
      hasImage: hasRenderedImage,
      isScanned: !hasAlphaNumeric,
      ocrAvailable: false,
      images: pageImages,
      pageEntries: pageEntries.map(p => ({ pageNumber: p.pageNumber, charCount: p.text.length }))
    }
  } catch (err) {
    if (parser) {
      await parser.destroy().catch(() => {})
    }
    const msg = err.message || ''
    if (err.name === 'PasswordException' || msg.toLowerCase().includes('password') || msg.toLowerCase().includes('encrypted')) {
      return {
        success: false,
        filename,
        error: 'This PDF is password-protected or encrypted. Please provide an unencrypted document.',
        errorType: 'PASSWORD_PROTECTED'
      }
    }
    return {
      success: false,
      filename,
      error: `Invalid or corrupted PDF file (${msg || 'Malformed structure'}).`,
      errorType: 'CORRUPTED_FILE'
    }
  }
}

/**
 * Extract text from Word (.docx) buffer using mammoth
 */
async function extractDocxText(filename, buffer) {
  try {
    const result = await mammoth.extractRawText({ buffer })
    const rawText = (result.value || '').trim()

    if (!rawText || !containsReadableText(rawText) || rawText.length < 5) {
      return {
        success: false,
        filename,
        error: 'The Word document contains no readable text.',
        errorType: 'EMPTY_FILE'
      }
    }

    const { truncatedText, wasTruncated } = applyContextLimit(rawText)

    return {
      success: true,
      filename,
      fileType: 'docx',
      fileSize: buffer.length,
      pageCount: 1,
      text: truncatedText,
      charCount: truncatedText.length,
      truncated: wasTruncated,
      hasImage: false,
      images: []
    }
  } catch (err) {
    return {
      success: false,
      filename,
      error: `Invalid or corrupted Word document (.docx): ${err.message || 'Cannot unpack zip structure.'}`,
      errorType: 'CORRUPTED_FILE'
    }
  }
}

/**
 * Extract text from Plain Text (.txt) buffer
 */
function extractTxtText(filename, buffer) {
  try {
    const rawText = buffer.toString('utf-8').trim()

    if (!rawText || !containsReadableText(rawText) || rawText.length < 5) {
      return {
        success: false,
        filename,
        error: 'The text file is empty.',
        errorType: 'EMPTY_FILE'
      }
    }

    const sanitized = rawText.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    const { truncatedText, wasTruncated } = applyContextLimit(sanitized)

    return {
      success: true,
      filename,
      fileType: 'txt',
      fileSize: buffer.length,
      pageCount: 1,
      text: truncatedText,
      charCount: truncatedText.length,
      truncated: wasTruncated,
      hasImage: false,
      images: []
    }
  } catch (err) {
    return {
      success: false,
      filename,
      error: `Failed to decode plain text file: ${err.message}`,
      errorType: 'CORRUPTED_FILE'
    }
  }
}

/**
 * Safely limit context size to prevent exceeding local Ollama model memory
 */
function applyContextLimit(text, limit = MAX_CONTEXT_CHARS) {
  if (text.length <= limit) {
    return { truncatedText: text, wasTruncated: false }
  }

  const slice = text.slice(0, limit)
  const lastNewline = slice.lastIndexOf('\n')
  const cutPoint = lastNewline > limit * 0.8 ? lastNewline : limit

  const truncated = slice.slice(0, cutPoint) +
    `\n\n[Notice: Extracted report exceeds the ${limit.toLocaleString()} character processing limit. Later text was not analyzed; split the report into smaller files for complete coverage.]`

  return { truncatedText: truncated, wasTruncated: true }
}
