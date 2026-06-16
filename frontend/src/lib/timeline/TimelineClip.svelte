<script>
  import { clamp, formatTime, pxToTime, snapTime, timeToPx } from "./timelineMath.js"

  export let clip
  export let trackId
  export let zoom = 80
  export let selected = false
  export let snapEnabled = true
  export let snapInterval = 0.1
  export let trackSnapPoints = []
  export let minClipDuration = 0.2
  export let getTrackIdFromClientY = () => trackId

  export let onClipSelect = () => {}
  export let onClipMove = () => {}
  export let onClipTrim = () => {}
  export let onEditStart = () => {}
  export let onEditPreview = () => {}
  export let onEditCommit = () => {}

  let previewLeft = null
  let previewWidth = null

  $: left = timeToPx(clip.timelineStart, zoom)
  $: width = Math.max(timeToPx(clip.duration, zoom), 14)
  $: displayLeft = previewLeft ?? left
  $: displayWidth = previewWidth ?? width
  $: label = clip.text || clip.name || clip.sourceId || clip.id
  $: clipKindClass =
    clip.type === "text"
      ? "border-amber-400/70 bg-amber-500/20"
      : clip.type === "audio"
        ? "border-emerald-400/70 bg-emerald-500/20"
        : "border-blue-400/70 bg-blue-500/20"


  $: playbackRate = getPlaybackRate(clip)

  function getPlaybackRate(candidateClip) {
    const rate = Number(candidateClip.playbackRate)
    return Number.isFinite(rate) && rate > 0 ? rate : 1
  }

  function snapToTrackEdges(start, clipDuration = clip.duration) {
    const threshold = Math.max(0.04, pxToTime(10, zoom))
    const candidates = []

    for (const point of trackSnapPoints) {
      candidates.push(point)
      candidates.push(point - clipDuration)
    }

    let best = start
    let bestDistance = threshold

    for (const candidate of candidates) {
      if (!Number.isFinite(candidate) || candidate < 0) continue

      const distance = Math.abs(candidate - start)
      if (distance <= bestDistance) {
        best = candidate
        bestDistance = distance
      }
    }

    return best
  }

  function snapEdgeToTrackEdges(edgeTime) {
    const threshold = Math.max(0.04, pxToTime(10, zoom))
    let best = edgeTime
    let bestDistance = threshold

    for (const point of trackSnapPoints) {
      const distance = Math.abs(point - edgeTime)
      if (distance <= bestDistance) {
        best = point
        bestDistance = distance
      }
    }

    return best
  }

  function selectFromPointer(event) {
    onClipSelect({
      clipId: clip.id,
      append: event.shiftKey,
      toggle: event.metaKey || event.ctrlKey,
    })
  }

  function beginMove(event) {
    if (event.button !== 0) return

    event.preventDefault()
    event.stopPropagation()
    selectFromPointer(event)

    const startX = event.clientX
    const initialStart = clip.timelineStart
    const initialTrackId = trackId

    let latestChange = {
      type: "moveClip",
      clipId: clip.id,
      trackId: initialTrackId,
      timelineStart: initialStart,
    }

    onEditStart(latestChange)

    function handlePointerMove(moveEvent) {
      const deltaTime = pxToTime(moveEvent.clientX - startX, zoom)
      const rawStart = initialStart + deltaTime
      const gridSnappedStart = snapTime(rawStart, snapEnabled, snapInterval)
      const nextStart = clamp(
        snapToTrackEdges(gridSnappedStart, clip.duration),
        0,
        Number.POSITIVE_INFINITY,
      )
      const nextTrackId = getTrackIdFromClientY(moveEvent.clientY) || initialTrackId

      latestChange = {
        type: "moveClip",
        clipId: clip.id,
        trackId: nextTrackId,
        timelineStart: nextStart,
      }

      previewLeft = timeToPx(nextStart, zoom)
      previewWidth = width

      onEditPreview(latestChange)
    }

    function handlePointerUp() {
      window.removeEventListener("pointermove", handlePointerMove)
      window.removeEventListener("pointerup", handlePointerUp)

      onEditCommit(latestChange)
      onClipMove({
        clipId: clip.id,
        trackId: latestChange.trackId,
        timelineStart: latestChange.timelineStart,
      })

      previewLeft = null
      previewWidth = null
    }

    window.addEventListener("pointermove", handlePointerMove)
    window.addEventListener("pointerup", handlePointerUp)
  }

  function beginTrim(event, edge) {
    if (event.button !== 0) return

    event.preventDefault()
    event.stopPropagation()
    selectFromPointer(event)

    const startX = event.clientX
    const initialStart = clip.timelineStart
    const initialDuration = clip.duration
    const initialSourceStart = clip.sourceStart ?? 0
    const initialEnd = initialStart + initialDuration

    let latestChange = {
      type: "trimClip",
      clipId: clip.id,
      edge,
      timelineStart: initialStart,
      duration: initialDuration,
      sourceStart: clip.sourceStart,
    }

    onEditStart(latestChange)

    function handlePointerMove(moveEvent) {
      const deltaTime = pxToTime(moveEvent.clientX - startX, zoom)

      if (edge === "left") {
        let nextStart = snapTime(initialStart + deltaTime, snapEnabled, snapInterval)
        nextStart = snapEdgeToTrackEdges(nextStart)

        const earliestStartAllowedBySource =
          clip.sourceStart === undefined
            ? 0
            : initialStart - initialSourceStart / playbackRate

        nextStart = clamp(
          nextStart,
          earliestStartAllowedBySource,
          initialEnd - minClipDuration,
        )

        const actualDelta = nextStart - initialStart
        const nextDuration = initialDuration - actualDelta

        latestChange = {
          type: "trimClip",
          clipId: clip.id,
          edge,
          timelineStart: nextStart,
          duration: nextDuration,
          sourceStart:
            clip.sourceStart === undefined
              ? undefined
              : Math.max(0, initialSourceStart + actualDelta * playbackRate),
        }

        previewLeft = timeToPx(nextStart, zoom)
        previewWidth = Math.max(timeToPx(nextDuration, zoom), 14)
      } else {
        let nextEnd = snapTime(initialStart + initialDuration + deltaTime, snapEnabled, snapInterval)
        nextEnd = snapEdgeToTrackEdges(nextEnd)
        let nextDuration = nextEnd - initialStart

        const maxDurationBeforeSourceEnd =
          clip.sourceDuration === undefined
            ? Number.POSITIVE_INFINITY
            : Math.max(minClipDuration, (clip.sourceDuration - initialSourceStart) / playbackRate)

        nextDuration = clamp(
          nextDuration,
          minClipDuration,
          maxDurationBeforeSourceEnd,
        )

        latestChange = {
          type: "trimClip",
          clipId: clip.id,
          edge,
          timelineStart: initialStart,
          duration: nextDuration,
          sourceStart: clip.sourceStart,
        }

        previewLeft = left
        previewWidth = Math.max(timeToPx(nextDuration, zoom), 14)
      }

      onEditPreview(latestChange)
    }

    function handlePointerUp() {
      window.removeEventListener("pointermove", handlePointerMove)
      window.removeEventListener("pointerup", handlePointerUp)

      onEditCommit(latestChange)
      onClipTrim({
        clipId: clip.id,
        edge: latestChange.edge,
        timelineStart: latestChange.timelineStart,
        duration: latestChange.duration,
        sourceStart: latestChange.sourceStart,
      })

      previewLeft = null
      previewWidth = null
    }

    window.addEventListener("pointermove", handlePointerMove)
    window.addEventListener("pointerup", handlePointerUp)
  }
</script>

<div
  class={`absolute top-1 bottom-1 cursor-grab overflow-hidden rounded-sm border select-none active:cursor-grabbing ${clipKindClass} ${
    selected ? "ring-2 ring-white/80 ring-offset-1 ring-offset-black" : ""
  }`}
  style={`left: ${displayLeft}px; width: ${displayWidth}px;`}
  role="button"
  tabindex="0"
  aria-label={`${clip.type} clip ${label}`}
  aria-selected={selected}
  title={`${label} · ${formatTime(clip.timelineStart)} → ${formatTime(clip.timelineStart + clip.duration)}`}
  onpointerdown={beginMove}
>
  <div
    class="absolute top-0 bottom-0 left-0 z-10 w-2 cursor-ew-resize bg-white/0 hover:bg-white/25"
    role="presentation"
    onpointerdown={(event) => beginTrim(event, "left")}
  ></div>

  <div class="flex h-full flex-col justify-between px-2 py-1">
    <div class="truncate text-xs font-medium text-white/90">
      {label}
    </div>

    <div class="truncate text-[10px] text-white/55">
      {formatTime(clip.timelineStart)} · {formatTime(clip.duration)}
    </div>
  </div>

  <div
    class="absolute top-0 right-0 bottom-0 z-10 w-2 cursor-ew-resize bg-white/0 hover:bg-white/25"
    role="presentation"
    onpointerdown={(event) => beginTrim(event, "right")}
  ></div>
</div>