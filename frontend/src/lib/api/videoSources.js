const API_BASE_URL = import.meta.env.VITE_BACKEND_URL || "http://127.0.0.1:5174"

export async function checkBackendHealth() {
  const response = await fetch(`${API_BASE_URL}/api/health`)

  if (!response.ok) {
    throw new Error(`Backend health check failed: ${response.status}`)
  }

  return response.json()
}

export async function resolveVideoSource(input) {
  const response = await fetch(`${API_BASE_URL}/api/video-sources/resolve`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ input }),
  })

  if (!response.ok) {
    const text = await response.text().catch(() => "")
    throw new Error(`Backend video resolver failed: ${response.status} ${text}`)
  }

  return response.json()
}

export async function extractCaptionAudio(payload) {
  const clips = Array.isArray(payload?.clips) ? payload.clips : []
  const fileClips = clips
    .map((clip, index) => ({ clip, index }))
    .filter(({ clip }) => clip.file instanceof File)

  let requestInit

  if (fileClips.length > 0) {
    const formData = new FormData()

    const serializableClips = clips.map((clip, index) => {
      const { file, ...rest } = clip

      if (file instanceof File) {
        return {
          ...rest,
          uploadField: `source_${index}`,
          fileName: file.name,
        }
      }

      return rest
    })

    formData.append(
      "payload",
      JSON.stringify({
        ...payload,
        clips: serializableClips,
      }),
    )

    for (const { clip, index } of fileClips) {
      formData.append(`source_${index}`, clip.file, clip.file.name)
    }

    requestInit = {
      method: "POST",
      body: formData,
    }
  } else {
    requestInit = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    }
  }

  const response = await fetch(`${API_BASE_URL}/api/captions/extract-audio`, requestInit)

  if (!response.ok) {
    const text = await response.text().catch(() => "")
    throw new Error(`Backend caption audio extraction failed: ${response.status} ${text}`)
  }

  return response.json()
}