<script>
  import { onDestroy } from "svelte"
  import EditorSidebar from "./lib/sidebar/EditorSidebar.svelte"
  import Display from "./lib/preview/Display.svelte"
  import Timeline from "./lib/timeline/Timeline.svelte"
  import {
    DEFAULT_PREVIEW_LAYOUT,
    clipEnd,
    getClipPlaybackRate,
    roundTime,
  } from "./lib/playback/rendererMath.js"
  import { generateFfmpegExportCommand } from "./lib/export/ffmpegCommand.js"
  import { extractCaptionAudio } from "./lib/api/videoSources.js"
  import { createOneWordSrtFromAudioUrl } from "./lib/captions/huggingFaceSubtitles.js"
  import { buildCaptionGroupsFromSrt } from "./lib/captions/captionGrouping.js"

  const MIN_CLIP_DURATION = 0.2
  const DEFAULT_IMPORTED_VIDEO_DURATION = 5
  const EPSILON = 0.000001
  const METADATA_TIMEOUT_MS = 3000

  let projectTitle = ""
let projectTitleColor = "#ff0000"
let projectTitleHoldSeconds = 1.5
  let projectCaptions = ""
  let titleLayout = { x: 260, y: 360, scale: 1 }
  let captionsLayout = { x: 520, y: 470, scale: 1 }
  let captionLanguage = "en"
  let captionMaxChars = 42
  let captionStatus = "Ready."
  let captionsGenerating = false

  let currentTime = 0
  let prevTime = 0
  let zoom = 20
  let playbackAnimationFrame = null
  let playState = "paused"
  let pendingPlayback = false
  let seekToken = 1
  let selectedClipIds = []
  let selectedTransitionId = null
  let snapEnabled = true
  let editingMode = "select"
  let activeEditChange = null
  let sidebarPanel = "title"
  let previewAspectRatio = "16:9"

  const objectUrls = new Set()

  let tracks = [
    {
      id: "video-1",
      type: "video",
      name: "Video 1",
      clips: [],
      transitions: [],
    },
  ]

  $: previewTracks = activeEditChange
    ? applyEditPreviewChange(tracks, activeEditChange)
    : tracks

  $: selectedClipForSidebar =
    selectedClipIds.length === 1
      ? findClip(selectedClipIds[0], previewTracks)?.clip ?? null
      : null

  $: selectedTransitionForSidebar = selectedTransitionId
    ? findTransition(selectedTransitionId, previewTracks)?.transition ?? null
    : null

  $: captionGroups = buildCaptionGroupsFromSrt(projectCaptions, {
    maxChars: captionMaxChars,
  })

  $: duration = getProjectDuration(tracks)

  $: if (currentTime > duration) {
    prevTime = currentTime
    currentTime = duration
    bumpSeekToken()
  }

  $: isPlaying = playState === "playing"

  $: if (playState === "playing" && currentTime >= duration - EPSILON) {
    pauseTransport()
    setTimelineTime(duration)
  }

  onDestroy(() => {
    cancelPlaybackClock()

    for (const objectUrl of objectUrls) {
      URL.revokeObjectURL(objectUrl)
    }
  })

  function createId(prefix) {
    return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.round(Math.random() * 100000)}`}`
  }

  function bumpSeekToken() {
    seekToken += 1
    return seekToken
  }

  function cancelPlaybackClock() {
    if (playbackAnimationFrame !== null) {
      cancelAnimationFrame(playbackAnimationFrame)
      playbackAnimationFrame = null
    }
  }

  function setTimelineTime(time, { seek = false } = {}) {
    const nextTime = roundTime(Math.max(0, Math.min(duration, time)))

    if (nextTime === currentTime && !seek) return

    prevTime = currentTime
    currentTime = nextTime

    if (seek) {
      bumpSeekToken()
    }
  }

  function pauseTransport() {
    pendingPlayback = false
    cancelPlaybackClock()
    playState = "paused"
  }

  function beginInteractiveChange() {
    pauseTransport()
  }

  function seekTransport(time) {
    pauseTransport()
    setTimelineTime(time, { seek: true })
  }


  function findActiveVideoClipAtTime(time = currentTime) {
    for (let trackIndex = tracks.length - 1; trackIndex >= 0; trackIndex -= 1) {
      const clip = tracks[trackIndex].clips.find((candidate) =>
        candidate.type === "video" &&
        time >= candidate.timelineStart &&
        time < clipEnd(candidate),
      )

      if (clip) return clip
    }

    return null
  }

  function requestPlaybackAfterReady() {
    if (duration <= 0) {
      playState = "paused"
      return
    }

    if (currentTime >= duration - EPSILON) {
      setTimelineTime(0, { seek: true })
    }

    const activeClip = findActiveVideoClipAtTime(currentTime)

    if (!activeClip) {
      startPlaybackClock()
      return
    }

    pendingPlayback = true
    bumpSeekToken()
  }

  function handleActiveRendererReady(clipId) {
    if (!pendingPlayback) return

    const activeClip = findActiveVideoClipAtTime(currentTime)
    if (activeClip && activeClip.id !== clipId) return

    pendingPlayback = false
    startPlaybackClock()
  }

  function startPlaybackClock() {
    pendingPlayback = false
    cancelPlaybackClock()

    if (duration <= 0) {
      playState = "paused"
      return
    }

    if (currentTime >= duration - EPSILON) {
      setTimelineTime(0, { seek: true })
    }

    playState = "playing"

    const anchorStartedAt = performance.now()
    const anchorTimelineTime = currentTime

    function frame(now) {
      if (playState !== "playing") {
        playbackAnimationFrame = null
        return
      }

      const elapsed = (now - anchorStartedAt) / 1000
      const nextTime = roundTime(anchorTimelineTime + elapsed)

      if (nextTime >= duration - EPSILON) {
        setTimelineTime(duration)
        playState = "paused"
        playbackAnimationFrame = null
        return
      }

      setTimelineTime(nextTime)
      playbackAnimationFrame = requestAnimationFrame(frame)
    }

    playbackAnimationFrame = requestAnimationFrame(frame)
  }

  function getProjectDuration(projectTracks) {
    const maxClipEnd = Math.max(
      0,
      ...projectTracks.flatMap((track) => track.clips.map(clipEnd)),
    )

    return roundTime(maxClipEnd)
  }

  function findTrack(trackId, projectTracks = tracks) {
    return projectTracks.find((track) => track.id === trackId)
  }

  function findClip(clipId, projectTracks = tracks) {
    for (const track of projectTracks) {
      const clip = track.clips.find((candidate) => candidate.id === clipId)
      if (clip) return { track, clip }
    }

    return null
  }

  function findTransition(transitionId, projectTracks = tracks) {
    for (const track of projectTracks) {
      const transition = (track.transitions ?? []).find((candidate) => candidate.id === transitionId)
      if (transition) return { track, transition }
    }

    return null
  }

  function numberOrFallback(value, fallback) {
    return Number.isFinite(value) ? value : fallback
  }

  function applyClipTransform(clip, change) {
    return {
      ...clip,
      x: Math.round(numberOrFallback(change.x, numberOrFallback(clip.x, 0))),
      y: Math.round(numberOrFallback(change.y, numberOrFallback(clip.y, 0))),
      scale: roundTime(Math.max(0.01, numberOrFallback(change.scale, numberOrFallback(clip.scale, 1))), 100),
      rotation: roundTime(numberOrFallback(change.rotation, numberOrFallback(clip.rotation, 0))),
      opacity: Math.max(
        0,
        Math.min(
          1,
          numberOrFallback(change.opacity, numberOrFallback(clip.opacity, 1)),
        ),
      ),
    }
  }

  function updateClipInTracks(projectTracks, clipId, updater) {
    return projectTracks.map((track) => ({
      ...track,
      clips: track.clips.map((clip) => {
        if (clip.id !== clipId) return clip
        return updater(clip, track)
      }),
    }))
  }

  function applyEditPreviewChange(projectTracks, change) {
    if (!change?.clipId) return projectTracks

    const found = findClip(change.clipId, projectTracks)
    if (!found) return projectTracks

    const targetTrackId =
      change.trackId && findTrack(change.trackId, projectTracks)
        ? change.trackId
        : found.track.id

    let previewClip = { ...found.clip }

    if (change.type === "moveClip") {
      previewClip = {
        ...previewClip,
        timelineStart: roundTime(Math.max(0, change.timelineStart)),
      }
    }

    if (change.type === "trimClip") {
      previewClip = {
        ...previewClip,
        timelineStart: roundTime(change.timelineStart ?? previewClip.timelineStart),
        duration: roundTime(Math.max(MIN_CLIP_DURATION, change.duration ?? previewClip.duration)),
        sourceStart: change.sourceStart,
      }
    }

    if (change.type === "transformClip") {
      previewClip = applyClipTransform(previewClip, change)
    }

    return projectTracks.map((track) => {
      if (track.id === found.track.id && track.id !== targetTrackId) {
        return {
          ...track,
          clips: track.clips.filter((clip) => clip.id !== change.clipId),
        }
      }

      if (track.id === targetTrackId && found.track.id !== targetTrackId) {
        return {
          ...track,
          clips: [...track.clips, previewClip].sort(
            (a, b) => a.timelineStart - b.timelineStart,
          ),
        }
      }

      if (track.id === targetTrackId) {
        return {
          ...track,
          clips: track.clips
            .map((clip) => (clip.id === change.clipId ? previewClip : clip))
            .sort((a, b) => a.timelineStart - b.timelineStart),
        }
      }

      return track
    })
  }

  function getPrimaryVideoTrackId(projectTracks = tracks) {
    const existingVideoTrack = projectTracks.find((track) => track.type === "video")
    if (existingVideoTrack) return existingVideoTrack.id

    return projectTracks[0]?.id
  }

  function sortedTrackClips(trackId, exceptClipIds = [], projectTracks = tracks) {
    const except = new Set(exceptClipIds)
    const track = findTrack(trackId, projectTracks)

    if (!track) return []

    return track.clips
      .filter((clip) => !except.has(clip.id))
      .sort((a, b) => a.timelineStart - b.timelineStart)
  }

  function findNearestLegalStart({
    trackId,
    clipId,
    desiredStart,
    duration: clipDuration,
    projectTracks = tracks,
  }) {
    const clips = sortedTrackClips(trackId, clipId ? [clipId] : [], projectTracks)
    const safeDuration = Math.max(MIN_CLIP_DURATION, clipDuration)
    const gaps = []

    let cursor = 0

    for (const clip of clips) {
      const gapStart = cursor
      const gapEnd = clip.timelineStart

      if (gapEnd - gapStart >= safeDuration - EPSILON) {
        gaps.push({
          min: gapStart,
          max: Math.max(gapStart, gapEnd - safeDuration),
        })
      }

      cursor = Math.max(cursor, clipEnd(clip))
    }

    gaps.push({
      min: cursor,
      max: Number.POSITIVE_INFINITY,
    })

    const safeDesiredStart = Math.max(0, desiredStart)

    for (const gap of gaps) {
      if (safeDesiredStart >= gap.min - EPSILON && safeDesiredStart <= gap.max + EPSILON) {
        return roundTime(safeDesiredStart)
      }
    }

    let bestStart = gaps[0]?.min ?? 0
    let bestDistance = Number.POSITIVE_INFINITY

    for (const gap of gaps) {
      const candidate = Math.min(Math.max(safeDesiredStart, gap.min), gap.max)
      const distance = Math.abs(candidate - safeDesiredStart)

      if (distance < bestDistance) {
        bestDistance = distance
        bestStart = candidate
      }
    }

    return roundTime(bestStart)
  }

  function getTrimBounds(trackId, clipId) {
    const clips = sortedTrackClips(trackId, [clipId])
    const found = findClip(clipId)

    if (!found) {
      return {
        previousEnd: 0,
        nextStart: Number.POSITIVE_INFINITY,
      }
    }

    const { clip } = found

    const previousClip = clips
      .filter((candidate) => clipEnd(candidate) <= clip.timelineStart + EPSILON)
      .at(-1)

    const nextClip = clips.find(
      (candidate) => candidate.timelineStart >= clipEnd(clip) - EPSILON,
    )

    return {
      previousEnd: previousClip ? clipEnd(previousClip) : 0,
      nextStart: nextClip ? nextClip.timelineStart : Number.POSITIVE_INFINITY,
    }
  }

  function waitForVideoEvent(video, eventName, timeoutMs) {
    return new Promise((resolve, reject) => {
      let done = false

      const cleanup = () => {
        video.removeEventListener(eventName, handleSuccess)
        video.removeEventListener("error", handleError)
        clearTimeout(timeoutId)
      }

      const finish = (value) => {
        if (done) return
        done = true
        cleanup()
        resolve(value)
      }

      const fail = (error) => {
        if (done) return
        done = true
        cleanup()
        reject(error)
      }

      const handleSuccess = () => finish()
      const handleError = () => fail(new Error("Video metadata could not be loaded"))
      const timeoutId = setTimeout(() => fail(new Error("Video metadata timed out")), timeoutMs)

      video.addEventListener(eventName, handleSuccess, { once: true })
      video.addEventListener("error", handleError, { once: true })
    })
  }

  async function readVideoMetadata(sourceUrl) {
    const video = document.createElement("video")
    video.preload = "metadata"
    video.muted = true
    video.src = sourceUrl

    try {
      await waitForVideoEvent(video, "loadedmetadata", METADATA_TIMEOUT_MS)

      return {
        duration: Number.isFinite(video.duration) ? video.duration : undefined,
        width: video.videoWidth || undefined,
        height: video.videoHeight || undefined,
      }
    } finally {
      video.removeAttribute("src")
      video.load()
    }
  }

  async function createSourceFromFile(file) {
    const objectUrl = URL.createObjectURL(file)
    objectUrls.add(objectUrl)

    const metadata = await readVideoMetadata(objectUrl).catch((error) => {
      console.warn(`Could not read metadata for ${file.name}`, error)
      return {}
    })

    return {
      sourceId: createId("source"),
      sourceUrl: objectUrl,
      objectUrl,
      sourcePath: file.name,
      fileName: file.name,
      name: file.name,
      duration: metadata.duration,
      width: metadata.width,
      height: metadata.height,
      file,
      mediaKind: file.type || "local-file",
    }
  }

  function addClipToTrack(projectTracks, trackId, clip) {
    return projectTracks.map((track) => {
      if (track.id !== trackId) return track

      return {
        ...track,
        clips: [...track.clips, clip].sort((a, b) => a.timelineStart - b.timelineStart),
      }
    })
  }

  async function insertVideoSources(sourcePromises) {
    beginInteractiveChange()

    if (sourcePromises.length === 0) return

    let nextTracks = tracks

    if (nextTracks.length === 0) {
      nextTracks = [
        {
          id: "video-1",
          type: "video",
          name: "Video 1",
          clips: [],
          transitions: [],
        },
      ]
    }

    const trackId = getPrimaryVideoTrackId(nextTracks)
    const createdClipIds = []
    let insertionTime = currentTime

    for (const sourcePromise of sourcePromises) {
      let source

      try {
        source = await sourcePromise
      } catch (error) {
        console.error("Could not create video source", error)
        continue
      }

      const clipDuration = Math.max(
        MIN_CLIP_DURATION,
        source.duration || DEFAULT_IMPORTED_VIDEO_DURATION,
      )

      const legalStart = findNearestLegalStart({
        trackId,
        desiredStart: insertionTime,
        duration: clipDuration,
        projectTracks: nextTracks,
      })

      const clip = {
        id: createId("clip"),
        type: "video",
        sourceId: source.sourceId,
        sourceUrl: source.sourceUrl,
        objectUrl: source.objectUrl,
        sourcePath: source.sourcePath,
        fileName: source.fileName,
        src: source.src || source.sourceUrl,
        sourceStart: 0,
        sourceDuration: source.duration,
        playbackRate: 1,
        timelineStart: legalStart,
        duration: clipDuration,
        name: source.name,
        width: source.width,
        height: source.height,
        mediaKind: source.mediaKind || "unknown",
        file: source.file,
        ...DEFAULT_PREVIEW_LAYOUT,
      }

      nextTracks = addClipToTrack(nextTracks, trackId, clip)
      createdClipIds.push(clip.id)
      insertionTime = roundTime(legalStart + clip.duration)
    }

    if (createdClipIds.length === 0) return

    tracks = nextTracks
    selectedClipIds = createdClipIds
    selectedTransitionId = null

    const firstCreated = findClip(createdClipIds[0], nextTracks)
    if (firstCreated) {
      seekTransport(firstCreated.clip.timelineStart)
    } else {
      bumpSeekToken()
    }
  }

  async function handleVideoFilesAdd(files) {
    const videoFiles = Array.from(files ?? []).filter((file) =>
      file.type.startsWith("video/") || /\.(mp4|m4v|webm|ogv|ogg|mov)$/i.test(file.name),
    )

    await insertVideoSources(videoFiles.map((file) => createSourceFromFile(file)))
  }

  function handleSeek(time) {
    seekTransport(time)
  }

  function handleZoomChange(nextZoom) {
    zoom = Math.max(4, Math.min(36, nextZoom))
  }

  function handlePlaybackToggle() {
    if (playState === "playing" || pendingPlayback) {
      pauseTransport()
      return
    }

    requestPlaybackAfterReady()
  }

  function handlePreviewEnded() {
    pauseTransport()
  }

  function handleSelectClips(ids) {
    selectedClipIds = ids
    selectedTransitionId = null

    if (ids.length === 1) {
      sidebarPanel = "clip"
    }
  }

  function handleSidebarPanelChange(panel) {
    sidebarPanel = panel
  }

  function handlePreviewAspectRatioChange(aspectRatio) {
    previewAspectRatio = aspectRatio
  }

  async function copyTextToClipboard(text) {
    try {
      await navigator.clipboard?.writeText(text)
      return true
    } catch {
      return false
    }
  }

  async function handleExport() {
    const command = generateFfmpegExportCommand({
      tracks,
      aspectRatio: previewAspectRatio,
      duration,
      titleText: projectTitle,
      titleColor: projectTitleColor,
      titleHoldSeconds: projectTitleHoldSeconds,
      titleLayout,
      captions: captionGroups,
      captionsLayout,
    })

    if (!command) {
      alert("Import at least one video block before exporting.")
      return
    }

    console.log("FFmpeg export command:", command)
    await copyTextToClipboard(command)

    window.prompt(
      "FFmpeg command copied to clipboard. If needed, replace the input filenames with absolute paths before running it:",
      command,
    )
  }


  function applySimpleTransform(layout, change) {
    return {
      ...layout,
      x: Math.round(numberOrFallback(change.x, numberOrFallback(layout.x, 0))),
      y: Math.round(numberOrFallback(change.y, numberOrFallback(layout.y, 0))),
      scale: roundTime(
        Math.max(0.01, numberOrFallback(change.scale, numberOrFallback(layout.scale, 1))),
        100,
      ),
    }
  }

  function handleTitleLayoutChange(change) {
    titleLayout = applySimpleTransform(titleLayout, change)
  }

function handleTitleColorChange(color) {
  projectTitleColor = color || "#ff0000"
}

function handleTitleHoldSecondsChange(seconds) {
  projectTitleHoldSeconds = Math.max(0, numberOrFallback(seconds, 1.5))
}


  function handleCaptionsLayoutChange(change) {
    captionsLayout = applySimpleTransform(captionsLayout, change)
  }

  function handleCaptionLanguageChange(language) {
    captionLanguage = String(language || "en").trim() || "en"
  }

  function handleCaptionMaxCharsChange(value) {
    captionMaxChars = Math.max(1, Math.round(numberOrFallback(Number(value), 42)))
  }

  function getCaptionExtractionClips() {
    return tracks.flatMap((track) =>
      track.clips
        .filter((clip) => clip.type === "video")
        .map((clip) => ({
          sourcePath: clip.sourcePath || clip.filePath || clip.path || "",
          sourceStart: numberOrFallback(clip.sourceStart, 0),
          timelineStart: numberOrFallback(clip.timelineStart, 0),
          duration: numberOrFallback(clip.duration, 0),
          playbackRate: getClipPlaybackRate(clip),
          name: clip.name || clip.fileName || clip.id,
          file: clip.file,
        })),
    )
  }

  async function handleGenerateCaptions() {
    if (captionsGenerating) return

    const clips = getCaptionExtractionClips()

    if (clips.length === 0 || duration <= 0) {
      captionStatus = "Import at least one video block before generating captions."
      return
    }

    pauseTransport()
    captionsGenerating = true
    sidebarPanel = "captions"
    captionStatus = "Extracting cut timeline audio with ffmpeg..."

    try {
      const extractedAudio = await extractCaptionAudio({
        duration,
        clips,
      })

      captionStatus = "Sending extracted MP3 to subtitle service..."

      const srt = await createOneWordSrtFromAudioUrl(extractedAudio.audioUrl, {
        language: captionLanguage,
        onLog(message) {
          captionStatus = message
        },
      })

      projectCaptions = srt
      captionStatus = `Captions ready. Words: ${buildCaptionGroupsFromSrt(srt, { maxChars: captionMaxChars }).flatMap((group) => group.words).length}.`
    } catch (error) {
      captionStatus = `Error: ${error.message}`
    } finally {
      captionsGenerating = false
    }
  }

  function handleSidebarClipTransformChange(change) {
    if (!change?.clipId) return

    beginInteractiveChange()

    tracks = updateClipInTracks(tracks, change.clipId, (clip) =>
      applyClipTransform(clip, change),
    )

    selectedClipIds = [change.clipId]
    selectedTransitionId = null
    sidebarPanel = "clip"
    bumpSeekToken()
  }

  function findCurrentVideoClip() {
    const selected = selectedClipIds.length === 1 ? findClip(selectedClipIds[0])?.clip : null

    if (selected?.type === "video" && currentTime >= selected.timelineStart && currentTime < clipEnd(selected)) {
      return selected
    }

    for (let trackIndex = tracks.length - 1; trackIndex >= 0; trackIndex -= 1) {
      const clip = tracks[trackIndex].clips.find((candidate) =>
        candidate.type === "video" &&
        currentTime >= candidate.timelineStart &&
        currentTime < clipEnd(candidate),
      )

      if (clip) return clip
    }

    return selected?.type === "video" ? selected : null
  }

  function handleSeekToCurrentClipStart() {
    const clip = findCurrentVideoClip()
    seekTransport(clip ? clip.timelineStart : 0)
  }

  function handleSeekToCurrentClipEnd() {
    const clip = findCurrentVideoClip()
    seekTransport(clip ? clipEnd(clip) : duration)
  }

  function handlePreviewClipSelect(clipId) {
    selectedClipIds = [clipId]
    selectedTransitionId = null
    sidebarPanel = "clip"
  }


  function handleTransitionSelect(slot) {
    if (!slot?.trackId || !slot?.fromClipId || !slot?.toClipId) return

    selectedClipIds = []

    let selectedId = slot.id

    if (slot.placeholder) {
      selectedId = createId("transition")

      tracks = tracks.map((track) => {
        if (track.id !== slot.trackId) return track

        return {
          ...track,
          transitions: [
            ...(track.transitions ?? []),
            {
              id: selectedId,
              type: "transition",
              fromClipId: slot.fromClipId,
              toClipId: slot.toClipId,
              transition: "",
              audio: "",
            },
          ],
        }
      })
    }

    selectedTransitionId = selectedId
    sidebarPanel = "transition"
  }

  function handleTransitionChange(change) {
    if (!selectedTransitionId) return

    tracks = tracks.map((track) => ({
      ...track,
      transitions: (track.transitions ?? []).map((transition) => {
        if (transition.id !== selectedTransitionId) return transition

        return {
          ...transition,
          transition: change.transition ?? transition.transition ?? "",
          audio: change.audio ?? transition.audio ?? "",
        }
      }),
    }))
  }

  function handleTransitionDelete(transitionId) {
    if (!transitionId) return

    tracks = tracks.map((track) => ({
      ...track,
      transitions: (track.transitions ?? []).filter((transition) => transition.id !== transitionId),
    }))

    if (selectedTransitionId === transitionId) {
      selectedTransitionId = null
      sidebarPanel = "clip"
    }
  }

  function handlePreviewClipTransformStart() {
    beginInteractiveChange()
  }

  function handlePreviewClipTransformPreview(change) {
    beginInteractiveChange()

    activeEditChange = {
      type: "transformClip",
      ...change,
    }
  }

  function handlePreviewClipTransformCommit(change) {
    beginInteractiveChange()
    activeEditChange = null

    tracks = updateClipInTracks(tracks, change.clipId, (clip) =>
      applyClipTransform(clip, change),
    )

    selectedClipIds = [change.clipId]
    selectedTransitionId = null
    bumpSeekToken()
  }

  function handleClipMove({ clipId, trackId, timelineStart }) {
    beginInteractiveChange()

    const found = findClip(clipId)
    if (!found) return

    const targetTrackId = findTrack(trackId) ? trackId : found.track.id
    const legalStart = findNearestLegalStart({
      trackId: targetTrackId,
      clipId,
      desiredStart: timelineStart,
      duration: found.clip.duration,
    })

    const movedClip = {
      ...found.clip,
      timelineStart: legalStart,
    }

    tracks = tracks.map((track) => {
      if (track.id === found.track.id && track.id !== targetTrackId) {
        return {
          ...track,
          clips: track.clips.filter((clip) => clip.id !== clipId),
        }
      }

      if (track.id === targetTrackId && found.track.id !== targetTrackId) {
        return {
          ...track,
          clips: [...track.clips, movedClip].sort(
            (a, b) => a.timelineStart - b.timelineStart,
          ),
        }
      }

      if (track.id === targetTrackId) {
        return {
          ...track,
          clips: track.clips
            .map((clip) => (clip.id === clipId ? movedClip : clip))
            .sort((a, b) => a.timelineStart - b.timelineStart),
        }
      }

      return track
    })

    bumpSeekToken()
  }

  function handleClipTrim({
    clipId,
    edge,
    timelineStart,
    duration: nextDuration,
  }) {
    beginInteractiveChange()

    const found = findClip(clipId)
    if (!found) return

    const { track, clip } = found
    const { previousEnd, nextStart } = getTrimBounds(track.id, clipId)
    const oldEnd = clipEnd(clip)
    const playbackRate = getClipPlaybackRate(clip)

    let nextClip = { ...clip }

    if (edge === "left") {
      const earliestStartAllowedBySource =
        clip.sourceStart === undefined
          ? 0
          : clip.timelineStart - clip.sourceStart / playbackRate

      const minTimelineStart = Math.max(previousEnd, earliestStartAllowedBySource)

      const nextStart = roundTime(
        Math.max(
          minTimelineStart,
          Math.min(timelineStart, oldEnd - MIN_CLIP_DURATION),
        ),
      )

      const delta = nextStart - clip.timelineStart

      nextClip = {
        ...nextClip,
        timelineStart: nextStart,
        duration: roundTime(oldEnd - nextStart),
      }

      if (clip.sourceStart !== undefined) {
        nextClip.sourceStart = roundTime(Math.max(0, clip.sourceStart + delta * playbackRate))
      }
    }

    if (edge === "right") {
      const maxDurationBeforeNextClip = nextStart - clip.timelineStart
      const maxDurationBeforeSourceEnd =
        clip.sourceDuration === undefined
          ? Number.POSITIVE_INFINITY
          : Math.max(
              MIN_CLIP_DURATION,
              (clip.sourceDuration - (clip.sourceStart ?? 0)) / playbackRate,
            )

      const maxDuration = Math.min(maxDurationBeforeNextClip, maxDurationBeforeSourceEnd)

      const legalDuration = roundTime(
        Math.max(
          MIN_CLIP_DURATION,
          Math.min(nextDuration, maxDuration),
        ),
      )

      nextClip = {
        ...nextClip,
        duration: legalDuration,
      }
    }

    tracks = tracks.map((candidateTrack) => {
      if (candidateTrack.id !== track.id) return candidateTrack

      return {
        ...candidateTrack,
        clips: candidateTrack.clips
          .map((candidateClip) => (candidateClip.id === clipId ? nextClip : candidateClip))
          .sort((a, b) => a.timelineStart - b.timelineStart),
      }
    })

    bumpSeekToken()
  }

  function handleClipSplit({ clipId, time }) {
    beginInteractiveChange()

    const found = findClip(clipId)
    if (!found) return

    const { clip, track } = found
    const splitTime = roundTime(time)
    const splitOffset = roundTime(splitTime - clip.timelineStart)
    const playbackRate = getClipPlaybackRate(clip)

    if (splitOffset <= MIN_CLIP_DURATION || splitOffset >= clip.duration - MIN_CLIP_DURATION) {
      return
    }

    const leftClip = {
      ...clip,
      duration: splitOffset,
    }

    const rightClip = {
      ...clip,
      id: createId(`${clip.id}-split`),
      timelineStart: splitTime,
      duration: roundTime(clip.duration - splitOffset),
    }

    if (clip.sourceStart !== undefined) {
      rightClip.sourceStart = roundTime(clip.sourceStart + splitOffset * playbackRate)
    }

    tracks = tracks.map((candidateTrack) => {
      if (candidateTrack.id !== track.id) return candidateTrack

      return {
        ...candidateTrack,
        clips: candidateTrack.clips
          .flatMap((candidateClip) => {
            if (candidateClip.id !== clipId) return [candidateClip]
            return [leftClip, rightClip]
          })
          .sort((a, b) => a.timelineStart - b.timelineStart),
      }
    })

    selectedClipIds = [rightClip.id]
    selectedTransitionId = null
    bumpSeekToken()
  }

  function handleClipDelete(clipIds) {
    beginInteractiveChange()

    const ids = new Set(clipIds)

    tracks = tracks.map((track) => ({
      ...track,
      clips: track.clips.filter((clip) => !ids.has(clip.id)),
      transitions: (track.transitions ?? []).filter((transition) =>
        !ids.has(transition.fromClipId) && !ids.has(transition.toClipId),
      ),
    }))

    selectedClipIds = selectedClipIds.filter((id) => !ids.has(id))

    if (selectedTransitionId && !findTransition(selectedTransitionId)) {
      selectedTransitionId = null
    }

    bumpSeekToken()
  }

  function handleClipDuplicate(clipIds, atTime = currentTime) {
    beginInteractiveChange()

    const ids = new Set(clipIds)
    const duplicatedIds = []

    let nextTracks = tracks.map((track) => ({
      ...track,
      clips: [...track.clips],
    }))

    for (const track of tracks) {
      const selectedClips = track.clips
        .filter((clip) => ids.has(clip.id))
        .sort((a, b) => a.timelineStart - b.timelineStart)

      if (selectedClips.length === 0) continue

      const groupStart = Math.min(...selectedClips.map((clip) => clip.timelineStart))
      const groupEnd = Math.max(...selectedClips.map(clipEnd))
      const groupDuration = groupEnd - groupStart

      const legalGroupStart = findNearestLegalStart({
        trackId: track.id,
        desiredStart: atTime,
        duration: groupDuration,
        projectTracks: nextTracks,
      })

      const duplicates = selectedClips.map((clip) => {
        const duplicate = {
          ...clip,
          id: createId(`${clip.id}-copy`),
          timelineStart: roundTime(legalGroupStart + (clip.timelineStart - groupStart)),
        }

        duplicatedIds.push(duplicate.id)
        return duplicate
      })

      nextTracks = nextTracks.map((candidateTrack) => {
        if (candidateTrack.id !== track.id) return candidateTrack

        return {
          ...candidateTrack,
          clips: [...candidateTrack.clips, ...duplicates].sort(
            (a, b) => a.timelineStart - b.timelineStart,
          ),
        }
      })
    }

    tracks = nextTracks
    selectedClipIds = duplicatedIds
    selectedTransitionId = null
    bumpSeekToken()
  }

  function handleTrackAdd() {
    beginInteractiveChange()

    const nextIndex = tracks.length + 1

    tracks = [
      ...tracks,
      {
        id: createId("track"),
        type: "video",
        name: `Video ${nextIndex}`,
        clips: [],
        transitions: [],
      },
    ]

    bumpSeekToken()
  }

  function handleTrackReorder({ trackId, index }) {
    beginInteractiveChange()

    const fromIndex = tracks.findIndex((track) => track.id === trackId)
    if (fromIndex === -1) return

    const toIndex = Math.max(0, Math.min(tracks.length - 1, index))
    if (fromIndex === toIndex) return

    const nextTracks = [...tracks]
    const [track] = nextTracks.splice(fromIndex, 1)
    nextTracks.splice(toIndex, 0, track)

    tracks = nextTracks
    bumpSeekToken()
  }

  function handleEditPreview(change) {
    activeEditChange = change
  }

  function handleEditStart(change) {
    beginInteractiveChange()
    activeEditChange = change
  }

  function handleEditCommit() {
    activeEditChange = null
    bumpSeekToken()
  }
</script>

<main class="flex h-screen min-h-screen overflow-hidden bg-black text-white">
  <EditorSidebar
    bind:titleText={projectTitle}
    titleColor={projectTitleColor}
    titleHoldSeconds={projectTitleHoldSeconds}
    bind:captionsText={projectCaptions}
    captionLanguage={captionLanguage}
    captionMaxChars={captionMaxChars}
    captionStatus={captionStatus}
    captionsGenerating={captionsGenerating}
    activePanel={sidebarPanel}
    selectedClip={selectedClipForSidebar}
    selectedTransition={selectedTransitionForSidebar}
    {titleLayout}
    {captionsLayout}
    onPanelChange={handleSidebarPanelChange}
    onClipTransformChange={handleSidebarClipTransformChange}
    onTransitionChange={handleTransitionChange}
    onTitleLayoutChange={handleTitleLayoutChange}
    onCaptionsLayoutChange={handleCaptionsLayoutChange}
    onTitleColorChange={handleTitleColorChange}
    onTitleHoldSecondsChange={handleTitleHoldSecondsChange}
    onCaptionLanguageChange={handleCaptionLanguageChange}
    onCaptionMaxCharsChange={handleCaptionMaxCharsChange}
    onGenerateCaptions={handleGenerateCaptions}
    onExport={handleExport}
  />

  <div class="flex min-w-0 flex-1 flex-col overflow-hidden">
    <section class="flex min-h-0 flex-1 bg-black">
      <Display
        tracks={previewTracks}
        {currentTime}
        {prevTime}
        {playState}
        {seekToken}
        {selectedClipIds}
        aspectRatio={previewAspectRatio}
        titleText={projectTitle}
        titleColor={projectTitleColor}
        {titleLayout}
        showTitleOverlay={sidebarPanel === "title"}
        captions={captionGroups}
        {captionsLayout}
        showCaptionsOverlay={sidebarPanel === "captions"}
        onTitleLayoutChange={handleTitleLayoutChange}
        onCaptionsLayoutChange={handleCaptionsLayoutChange}
        onAspectRatioChange={handlePreviewAspectRatioChange}
        onActiveRendererReady={handleActiveRendererReady}
        onEnded={handlePreviewEnded}
        onClipSelect={handlePreviewClipSelect}
        onClipTransformStart={handlePreviewClipTransformStart}
        onClipTransformPreview={handlePreviewClipTransformPreview}
        onClipTransformCommit={handlePreviewClipTransformCommit}
      />
    </section>

    <Timeline
      {duration}
      {currentTime}
      {zoom}
      {isPlaying}
      {tracks}
      {selectedClipIds}
      {selectedTransitionId}
      {snapEnabled}
      {editingMode}
      onSeek={handleSeek}
      onZoomChange={handleZoomChange}
      onPlaybackToggle={handlePlaybackToggle}
      onSelectClips={handleSelectClips}
      onTransitionSelect={handleTransitionSelect}
      onTransitionDelete={handleTransitionDelete}
      onClipMove={handleClipMove}
      onClipTrim={handleClipTrim}
      onClipSplit={handleClipSplit}
      onClipDelete={handleClipDelete}
      onClipDuplicate={handleClipDuplicate}
      onVideoFilesAdd={handleVideoFilesAdd}
      onSeekToCurrentClipStart={handleSeekToCurrentClipStart}
      onSeekToCurrentClipEnd={handleSeekToCurrentClipEnd}
      onTrackAdd={handleTrackAdd}
      onTrackReorder={handleTrackReorder}
      onEditStart={handleEditStart}
      onEditPreview={handleEditPreview}
      onEditCommit={handleEditCommit}
    />
  </div>
</main>
