const BASE_URL = "https://nick088-fast-subtitle-maker.hf.space"

function log(onLog, message) {
  if (typeof onLog === "function") {
    onLog(message)
  }
}

function randomBytes(length) {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return bytes
}

function randomHex(length) {
  return Array.from(randomBytes(length), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("")
}

function bytesToBase64(bytes) {
  let binary = ""
  const chunkSize = 0x8000

  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize)
    binary += String.fromCharCode(...chunk)
  }

  return btoa(binary)
}

function generateZerogpuToken() {
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const randomData = bytesToBase64(randomBytes(256))
  return `${timestamp}:${randomData}`
}

function getMimeType(fileName) {
  const ext = fileName.toLowerCase().split(".").pop()
  const mimeTypes = {
    wav: "audio/wav",
    mp3: "audio/mpeg",
    ogg: "audio/ogg",
    flac: "audio/flac",
    m4a: "audio/mp4",
    wma: "audio/x-ms-wma",
  }

  return mimeTypes[ext] || "audio/mpeg"
}

function makeFileData(uploadPath, file) {
  return {
    path: uploadPath,
    url: `${BASE_URL}/gradio_api/file=${uploadPath}`,
    orig_name: file.name,
    size: file.size,
    mime_type: file.type || getMimeType(file.name),
    meta: { _type: "gradio.FileData" },
  }
}

async function uploadFile(file, onLog) {
  const uploadId = randomHex(5)
  const formData = new FormData()
  formData.append("files", file, file.name)

  log(onLog, `Uploading extracted audio (${file.name})...`)

  const response = await fetch(
    `${BASE_URL}/gradio_api/upload?upload_id=${uploadId}`,
    {
      method: "POST",
      body: formData,
    },
  )

  if (!response.ok) {
    throw new Error(`Upload failed: ${response.status} ${response.statusText}`)
  }

  const result = await response.json()
  const uploadedPath = Array.isArray(result) ? result[0] : result

  if (!uploadedPath) {
    throw new Error("Upload finished, but no uploaded file path was returned.")
  }

  log(onLog, "Audio upload completed.")
  return makeFileData(uploadedPath, file)
}

async function createOneWordSrt(fileData, { language, model, onLog }) {
  const sessionHash = randomHex(6)
  const zerogpuToken = generateZerogpuToken()
  const zerogpuUuid = randomHex(12)

  const queueData = {
    data: [
      fileData,
      "",
      "word",
      language || "en",
      false,
      model || "whisper-large-v3",
      false,
      "Arial",
      null,
      "#FFFFFF",
      24,
      1,
      "#000000",
    ],
    event_data: null,
    fn_index: 6,
    trigger_id: 11,
    session_hash: sessionHash,
  }

  log(onLog, "Joining subtitle queue...")

  const response = await fetch(`${BASE_URL}/gradio_api/queue/join?__theme=system`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-zerogpu-token": zerogpuToken,
      "x-zerogpu-uuid": zerogpuUuid,
    },
    body: JSON.stringify(queueData),
  })

  if (!response.ok) {
    throw new Error(`Queue join failed: ${response.status} ${response.statusText}`)
  }

  log(onLog, "Waiting for word-level SRT...")
  return await waitForResult(sessionHash, onLog)
}

async function waitForResult(sessionHash, onLog, timeoutMs = 300000) {
  const startedAt = Date.now()
  let reconnectCount = 0

  while (Date.now() - startedAt < timeoutMs) {
    const remainingMs = timeoutMs - (Date.now() - startedAt)
    const controller = new AbortController()
    const connectionTimeoutId = setTimeout(
      () => controller.abort(),
      Math.min(45000, remainingMs),
    )

    try {
      const response = await fetch(
        `${BASE_URL}/gradio_api/queue/data?session_hash=${sessionHash}`,
        {
          headers: { Accept: "text/event-stream" },
          signal: controller.signal,
        },
      )

      if (!response.ok) {
        throw new Error(`Queue data failed: ${response.status} ${response.statusText}`)
      }

      const result = await readQueueDataResponse(response, onLog)

      if (result?.type === "completed") {
        return result.data
      }
    } catch (error) {
      if (error.name !== "AbortError") {
        throw error
      }
    } finally {
      clearTimeout(connectionTimeoutId)
    }

    reconnectCount += 1

    if (reconnectCount % 5 === 0) {
      log(onLog, "Still waiting for subtitle result...")
    }

    await sleep(1200)
  }

  throw new Error("Timeout waiting for subtitle generation.")
}

async function readQueueDataResponse(response, onLog) {
  if (!response.body) {
    const text = await response.text()
    const chunks = text.split("\n\n")

    for (const chunk of chunks) {
      const result = parseSseChunk(chunk)
      if (result?.type === "log") log(onLog, result.message)
      if (result?.type === "completed") return result
    }

    return null
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""

  while (true) {
    const { done, value } = await reader.read()

    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const chunks = buffer.split("\n\n")
    buffer = chunks.pop() || ""

    for (const chunk of chunks) {
      const result = parseSseChunk(chunk)
      if (result?.type === "log") log(onLog, result.message)
      if (result?.type === "completed") return result
    }
  }

  if (buffer.trim()) {
    const result = parseSseChunk(buffer)
    if (result?.type === "log") log(onLog, result.message)
    if (result?.type === "completed") return result
  }

  return null
}

function parseSseChunk(chunk) {
  const lines = chunk.split("\n")

  for (const line of lines) {
    if (!line.startsWith("data: ")) continue

    let data
    try {
      data = JSON.parse(line.slice(6))
    } catch {
      continue
    }

    if (data.msg === "queue_full") {
      throw new Error("The Hugging Face queue is full. Try again later.")
    }

    if (data.msg === "process_failed") {
      throw new Error("Subtitle generation failed on Hugging Face.")
    }

    if (data.msg === "process_starts") {
      return { type: "log", message: "Processing started..." }
    }

    if (data.msg === "estimation" && typeof data.rank === "number") {
      return { type: "log", message: `Queue rank: ${data.rank}` }
    }

    if (data.msg === "process_completed" && data.success) {
      const srtFileData = data.output?.data?.[0]

      if (!srtFileData?.path) {
        throw new Error("Generation completed, but no SRT file path was returned.")
      }

      return { type: "completed", data: srtFileData }
    }
  }

  return null
}

async function downloadSrtFromHuggingFace(srtFileData, onLog) {
  log(onLog, "Downloading generated SRT...")

  const response = await fetch(`${BASE_URL}/gradio_api/file=${srtFileData.path}`)

  if (!response.ok) {
    throw new Error(`SRT download failed: ${response.status} ${response.statusText}`)
  }

  const srt = await response.text()
  log(onLog, "SRT downloaded.")
  return srt
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function createOneWordSrtFromAudioUrl(audioUrl, {
  language = "en",
  model = "whisper-large-v3",
  onLog,
} = {}) {
  log(onLog, "Fetching extracted MP3 from backend...")

  const audioResponse = await fetch(audioUrl)

  if (!audioResponse.ok) {
    throw new Error(`Could not fetch extracted audio: ${audioResponse.status}`)
  }

  const audioBlob = await audioResponse.blob()
  const audioFile = new File([audioBlob], "timeline-audio.mp3", {
    type: audioBlob.type || "audio/mpeg",
  })

  const fileData = await uploadFile(audioFile, onLog)
  const srtFileData = await createOneWordSrt(fileData, { language, model, onLog })

  return await downloadSrtFromHuggingFace(srtFileData, onLog)
}