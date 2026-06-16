import http from "node:http"
import fs from "node:fs"
import fsp from "node:fs/promises"
import path from "node:path"
import crypto from "node:crypto"
import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"

const HOST = process.env.HOST || "127.0.0.1"
const PORT = Number(process.env.PORT || 5174)
const TEMP_CAPTIONS_DIR = path.resolve(".tmp", "captions")

const MIME_TYPES = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".ogg": "video/ogg",
  ".ogv": "video/ogg",
  ".mov": "video/quicktime",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
  ".wmv": "video/x-ms-wmv",
  ".flv": "video/x-flv",
}

function sendCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*")
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS")
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Range")
  res.setHeader("Access-Control-Expose-Headers", "Content-Range, Accept-Ranges, Content-Length")
}

function sendJson(res, statusCode, payload) {
  sendCorsHeaders(res)
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
  })
  res.end(JSON.stringify(payload))
}

function sendText(res, statusCode, text) {
  sendCorsHeaders(res)
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
  })
  res.end(text)
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = ""

    req.setEncoding("utf8")

    req.on("data", (chunk) => {
      body += chunk
    })

    req.on("end", () => {
      resolve(body)
    })

    req.on("error", reject)
  })
}

function readRequestBuffer(req) {
  return new Promise((resolve, reject) => {
    const chunks = []

    req.on("data", (chunk) => {
      chunks.push(chunk)
    })

    req.on("end", () => {
      resolve(Buffer.concat(chunks))
    })

    req.on("error", reject)
  })
}

function getMultipartBoundary(req) {
  const contentType = req.headers["content-type"] || ""
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i)

  return match?.[1] || match?.[2] || ""
}

function parseContentDisposition(headerValue) {
  const result = {}

  for (const part of String(headerValue || "").split(";")) {
    const [rawKey, ...rawValueParts] = part.trim().split("=")
    const key = rawKey.trim().toLowerCase()
    const rawValue = rawValueParts.join("=")

    if (!key) continue

    result[key] = rawValue
      ? rawValue.trim().replace(/^"|"$/g, "")
      : true
  }

  return result
}

function parseMultipartFormData(req, bodyBuffer) {
  const boundary = getMultipartBoundary(req)

  if (!boundary) {
    throw new Error("Missing multipart boundary")
  }

  const body = bodyBuffer.toString("binary")
  const boundaryText = `--${boundary}`
  const fields = {}
  const files = []

  for (const rawPart of body.split(boundaryText)) {
    if (!rawPart || rawPart === "--\r\n" || rawPart === "--") continue

    const part = rawPart
      .replace(/^\r\n/, "")
      .replace(/\r\n--$/, "")
      .replace(/\r\n$/, "")

    const headerEndIndex = part.indexOf("\r\n\r\n")
    if (headerEndIndex === -1) continue

    const rawHeaders = part.slice(0, headerEndIndex)
    const rawContent = part.slice(headerEndIndex + 4)
    const headers = {}

    for (const line of rawHeaders.split("\r\n")) {
      const separatorIndex = line.indexOf(":")
      if (separatorIndex === -1) continue

      headers[line.slice(0, separatorIndex).trim().toLowerCase()] = line
        .slice(separatorIndex + 1)
        .trim()
    }

    const disposition = parseContentDisposition(headers["content-disposition"])
    const name = disposition.name
    const filename = disposition.filename

    if (!name) continue

    const contentBuffer = Buffer.from(rawContent, "binary")

    if (filename) {
      files.push({
        fieldName: name,
        filename,
        contentType: headers["content-type"] || "application/octet-stream",
        buffer: contentBuffer,
      })
    } else {
      fields[name] = contentBuffer.toString("utf8")
    }
  }

  return { fields, files }
}

function safeFileExtension(fileName) {
  const ext = path.extname(String(fileName || "")).toLowerCase()

  if (/^\.[a-z0-9]{1,8}$/.test(ext)) {
    return ext
  }

  return ".bin"
}

async function saveMultipartFiles(files) {
  const uploadDir = path.join(TEMP_CAPTIONS_DIR, "sources", crypto.randomUUID())
  const savedFiles = new Map()

  await fsp.mkdir(uploadDir, { recursive: true })

  for (const file of files) {
    const outputPath = path.join(
      uploadDir,
      `${file.fieldName}-${crypto.randomUUID()}${safeFileExtension(file.filename)}`,
    )

    await fsp.writeFile(outputPath, file.buffer)
    savedFiles.set(file.fieldName, outputPath)
  }

  return savedFiles
}

function isRemoteUrl(input) {
  return /^https?:\/\//i.test(input)
}

function normalizeLocalPath(input) {
  const trimmed = input.trim()

  if (trimmed.startsWith("file://")) {
    return fileURLToPath(trimmed)
  }

  return path.resolve(trimmed)
}

function getContentType(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream"
}

function createStreamUrl(filePath) {
  const encodedPath = encodeURIComponent(filePath)
  return `http://${HOST}:${PORT}/api/video-sources/stream?path=${encodedPath}`
}

function createCaptionAudioUrl(filePath) {
  const encodedPath = encodeURIComponent(filePath)
  return `http://${HOST}:${PORT}/api/captions/audio?path=${encodedPath}`
}

function numberOrFallback(value, fallback) {
  return Number.isFinite(value) ? value : fallback
}

function formatFilterNumber(value) {
  return Number(value).toFixed(6).replace(/0+$/, "").replace(/\.$/, "") || "0"
}

function buildAtempoFilter(playbackRate) {
  let rate = Math.max(0.25, Math.min(4, numberOrFallback(playbackRate, 1)))

  if (Math.abs(rate - 1) < 0.000001) return ""

  const parts = []

  while (rate > 2) {
    parts.push(2)
    rate /= 2
  }

  while (rate < 0.5) {
    parts.push(0.5)
    rate /= 0.5
  }

  parts.push(rate)

  return parts.map((part) => `,atempo=${formatFilterNumber(part)}`).join("")
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    execFile(
      "ffmpeg",
      args,
      {
        timeout: 1000 * 60 * 10,
        maxBuffer: 1024 * 1024 * 20,
      },
      (error, stdout, stderr) => {
        if (error) {
          error.message = `${error.message}\n${stderr || stdout || ""}`.trim()
          reject(error)
          return
        }

        resolve({ stdout, stderr })
      },
    )
  })
}

async function extractCaptionAudio(req, res) {
  let payload
  let uploadedFiles = new Map()

  try {
    const contentType = req.headers["content-type"] || ""

    if (contentType.toLowerCase().startsWith("multipart/form-data")) {
      const bodyBuffer = await readRequestBuffer(req)
      const multipart = parseMultipartFormData(req, bodyBuffer)

      payload = JSON.parse(multipart.fields.payload || "{}")
      uploadedFiles = await saveMultipartFiles(multipart.files)
    } else {
      const body = await readRequestBody(req)
      payload = JSON.parse(body)
    }
  } catch (error) {
    sendJson(res, 400, {
      error: "Invalid caption extraction request",
      detail: error.message,
    })
    return
  }

  const clips = Array.isArray(payload.clips) ? payload.clips : []
  const duration = Math.max(0.1, numberOrFallback(Number(payload.duration), 0))

  if (duration <= 0) {
    sendJson(res, 400, { error: "Missing or invalid project duration" })
    return
  }

  const usableClips = []

  for (const clip of clips) {
    let filePath = ""

    if (clip.uploadField && uploadedFiles.has(clip.uploadField)) {
      filePath = uploadedFiles.get(clip.uploadField)
    } else {
      const rawPath = String(clip.sourcePath || clip.filePath || "").trim()

      if (!rawPath || rawPath.startsWith("blob:") || isRemoteUrl(rawPath)) {
        continue
      }

      filePath = normalizeLocalPath(rawPath)
    }

    try {
      const stats = await fsp.stat(filePath)

      if (!stats.isFile()) continue

      usableClips.push({
        filePath,
        sourceStart: Math.max(0, numberOrFallback(Number(clip.sourceStart), 0)),
        timelineStart: Math.max(0, numberOrFallback(Number(clip.timelineStart), 0)),
        duration: Math.max(0.001, numberOrFallback(Number(clip.duration), 0)),
        playbackRate: Math.max(0.01, numberOrFallback(Number(clip.playbackRate), 1)),
      })
    } catch {
      // Ignore unreadable clips and report below if none are usable.
    }
  }

  if (usableClips.length === 0) {
    sendJson(res, 400, {
      error:
        "No readable clips found. Import browser File clips again or use local file paths that the backend can read.",
    })
    return
  }

  await fsp.mkdir(TEMP_CAPTIONS_DIR, { recursive: true })

  const outputPath = path.join(
    TEMP_CAPTIONS_DIR,
    `caption-audio-${Date.now()}-${crypto.randomUUID()}.mp3`,
  )

  const inputArgs = []
  const filterParts = []

  usableClips.forEach((clip, index) => {
    inputArgs.push("-i", clip.filePath)

    const sourceDuration = clip.duration * clip.playbackRate
    const delayMs = Math.max(0, Math.round(clip.timelineStart * 1000))
    const atempo = buildAtempoFilter(clip.playbackRate)

    filterParts.push(
      `[${index}:a]` +
        `atrim=start=${formatFilterNumber(clip.sourceStart)}:duration=${formatFilterNumber(sourceDuration)},` +
        `asetpts=PTS-STARTPTS` +
        `${atempo},` +
        `aresample=44100,` +
        `adelay=${delayMs}:all=1` +
        `[caption_audio_${index}]`,
    )
  })

  const audioLabels = usableClips.map((_, index) => `[caption_audio_${index}]`).join("")

  if (usableClips.length === 1) {
    filterParts.push(
      `${audioLabels}atrim=0:${formatFilterNumber(duration)},asetpts=PTS-STARTPTS[caption_out]`,
    )
  } else {
    filterParts.push(
      `${audioLabels}amix=inputs=${usableClips.length}:duration=longest:dropout_transition=0,` +
        `atrim=0:${formatFilterNumber(duration)},asetpts=PTS-STARTPTS[caption_out]`,
    )
  }

  const ffmpegArgs = [
    "-y",
    ...inputArgs,
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "[caption_out]",
    "-vn",
    "-ac",
    "1",
    "-ar",
    "44100",
    "-b:a",
    "192k",
    outputPath,
  ]

  try {
    await runFfmpeg(ffmpegArgs)

    sendJson(res, 200, {
      ok: true,
      audioPath: outputPath,
      audioUrl: createCaptionAudioUrl(outputPath),
      clipCount: usableClips.length,
      duration,
    })
  } catch (error) {
    sendJson(res, 500, {
      error: "Could not extract caption audio with ffmpeg",
      detail: error.message,
    })
  }
}

function probeVideo(filePath) {
  return new Promise((resolve) => {
    execFile(
      "ffprobe",
      [
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ],
      {
        timeout: 10000,
        maxBuffer: 1024 * 1024 * 10,
      },
      (error, stdout) => {
        if (error) {
          resolve({})
          return
        }

        try {
          const metadata = JSON.parse(stdout)
          const videoStream = metadata.streams?.find((stream) => stream.codec_type === "video")
          let width = videoStream?.width
          let height = videoStream?.height
          const rotateTag = videoStream?.tags?.rotate

          if (rotateTag && Math.abs(Number.parseInt(rotateTag, 10)) === 90) {
            ;[width, height] = [height, width]
          }

          resolve({
            duration: Number.parseFloat(metadata.format?.duration) || undefined,
            width,
            height,
          })
        } catch {
          resolve({})
        }
      },
    )
  })
}

async function resolveVideoSource(req, res) {
  const body = await readRequestBody(req)
  let payload

  try {
    payload = JSON.parse(body)
  } catch {
    sendJson(res, 400, { error: "Invalid JSON body" })
    return
  }

  const input = String(payload.input || "").trim()

  if (!input) {
    sendJson(res, 400, { error: "Missing input" })
    return
  }

  if (isRemoteUrl(input)) {
    sendJson(res, 200, {
      kind: "remote",
      sourceId: `remote:${input}`,
      input,
      name: input,
      streamUrl: input,
    })
    return
  }

  const filePath = normalizeLocalPath(input)

  try {
    const stats = await fsp.stat(filePath)

    if (!stats.isFile()) {
      sendJson(res, 400, { error: "Path is not a file", filePath })
      return
    }

    const metadata = await probeVideo(filePath)

    sendJson(res, 200, {
      kind: "local",
      sourceId: `local:${filePath}`,
      input,
      filePath,
      name: path.basename(filePath),
      streamUrl: createStreamUrl(filePath),
      size: stats.size,
      contentType: getContentType(filePath),
      ...metadata,
    })
  } catch (error) {
    sendJson(res, 404, {
      error: "File not found or not readable",
      filePath,
      detail: error.message,
    })
  }
}

async function streamVideo(req, res, url) {
  const encodedPath = url.searchParams.get("path")

  if (!encodedPath) {
    sendText(res, 400, "Missing path")
    return
  }

  const filePath = decodeURIComponent(encodedPath)

  let stats

  try {
    stats = await fsp.stat(filePath)
  } catch {
    sendText(res, 404, "File not found")
    return
  }

  if (!stats.isFile()) {
    sendText(res, 400, "Path is not a file")
    return
  }

  const fileSize = stats.size
  const contentType = getContentType(filePath)
  const range = req.headers.range

  sendCorsHeaders(res)
  res.setHeader("Accept-Ranges", "bytes")
  res.setHeader("Content-Type", contentType)

  if (req.method === "HEAD") {
    res.writeHead(200, {
      "Content-Length": fileSize,
    })
    res.end()
    return
  }

  if (!range) {
    /*
      Return the normal full response when the browser does not ask for Range.
      Some MP4 files have metadata near the end of the file; responding with
      only the first chunk can leave the video element black forever.
    */
    res.writeHead(200, {
      "Content-Length": fileSize,
    })

    fs.createReadStream(filePath).pipe(res)
    return
  }

  const match = range.match(/bytes=(\d*)-(\d*)/)
  if (!match) {
    res.writeHead(416, {
      "Content-Range": `bytes */${fileSize}`,
    })
    res.end()
    return
  }

  const start = match[1] ? Number.parseInt(match[1], 10) : 0
  const end = match[2] ? Number.parseInt(match[2], 10) : fileSize - 1
  const safeEnd = Math.min(end, fileSize - 1)

  if (start >= fileSize || safeEnd < start) {
    res.writeHead(416, {
      "Content-Range": `bytes */${fileSize}`,
    })
    res.end()
    return
  }

  const chunkSize = safeEnd - start + 1

  res.writeHead(206, {
    "Content-Range": `bytes ${start}-${safeEnd}/${fileSize}`,
    "Content-Length": chunkSize,
  })

  fs.createReadStream(filePath, { start, end: safeEnd }).pipe(res)
}

const server = http.createServer(async (req, res) => {
  sendCorsHeaders(res)

  if (req.method === "OPTIONS") {
    res.writeHead(204)
    res.end()
    return
  }

  const url = new URL(req.url, `http://${req.headers.host}`)

  try {
    if (req.method === "GET" && url.pathname === "/api/health") {
      sendJson(res, 200, {
        ok: true,
        service: "video-editor-backend",
      })
      return
    }

    if (req.method === "POST" && url.pathname === "/api/video-sources/resolve") {
      await resolveVideoSource(req, res)
      return
    }

    if (
      (req.method === "GET" || req.method === "HEAD") &&
      url.pathname === "/api/video-sources/stream"
    ) {
      await streamVideo(req, res, url)
      return
    }

    if (req.method === "POST" && url.pathname === "/api/captions/extract-audio") {
      await extractCaptionAudio(req, res)
      return
    }

    if (
      (req.method === "GET" || req.method === "HEAD") &&
      url.pathname === "/api/captions/audio"
    ) {
      await streamVideo(req, res, url)
      return
    }

    sendJson(res, 404, {
      error: "Not found",
      method: req.method,
      pathname: url.pathname,
      expectedRoutes: [
        "GET /api/health",
        "POST /api/video-sources/resolve",
        "GET /api/video-sources/stream?path=...",
        "HEAD /api/video-sources/stream?path=...",
        "POST /api/captions/extract-audio",
        "GET /api/captions/audio?path=...",
        "HEAD /api/captions/audio?path=...",
      ],
    })
  } catch (error) {
    console.error(error)
    sendJson(res, 500, {
      error: "Internal server error",
      detail: error.message,
    })
  }
})

server.listen(PORT, HOST, () => {
  console.log(`Video backend listening at http://${HOST}:${PORT}`)
})