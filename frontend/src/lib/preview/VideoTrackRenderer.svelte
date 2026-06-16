<script>
  import { onDestroy } from "svelte"
  import {
    clamp,
    getClipPlaybackRate,
    getMappedSourceTime,
    getVideoSrc,
    isClipAtTime,
    numberOrFallback,
    roundTime,
  } from "../playback/rendererMath.js"

  export let clip
  export let currentTime = 0
  export let prevTime = 0
  export let playState = "paused"
  export let seekToken = 0
  export let selected = false
  export let zIndex = 0

  export let onEnded = () => {}
  export let onActiveReady = () => {}
  export let onClipSelect = () => {}
  export let onClipTransformStart = () => {}
  export let onClipTransformPreview = () => {}
  export let onClipTransformCommit = () => {}

  const SEEK_TIMEOUT_MS = 220
  const METADATA_TIMEOUT_MS = 900
  const SEEK_EPSILON = 0.035
  const SNAP_THRESHOLD_PX = 14

  let videoEl
  let handledSeekToken = null
  let previousSrc = ""
  let seekInFlight = false
  let pendingSeekTarget = null
  let localTransform = null
  let pointerMode = null
  let lastActiveState = false

  $: src = getVideoSrc(clip)
  $: active = isClipAtTime(clip, currentTime)
  $: playbackRate = getClipPlaybackRate(clip)
  $: visibleOpacity = active ? numberOrFallback(clip.opacity, 1) : 0
  $: layout = localTransform ?? clip
  $: wrapperStyle = buildWrapperStyle({
    clip: layout,
    active,
    selected,
    zIndex,
    opacity: visibleOpacity,
  })

  $: if (videoEl && src !== previousSrc) {
    previousSrc = src
    handledSeekToken = null
    videoEl.pause()
    videoEl.src = src
    videoEl.load()
  }

  $: if (videoEl && src && seekToken !== handledSeekToken) {
    handledSeekToken = seekToken
    seekAsync(getMappedSourceTime(clip, currentTime))
  }

  $: if (videoEl && src && active !== lastActiveState) {
    const becameActive = active && !lastActiveState
    lastActiveState = active

    if (becameActive) {
      seekAsync(getMappedSourceTime(clip, currentTime), { force: true })
    }
  }

  $: if (videoEl) {
    videoEl.playbackRate = playbackRate
  }

  $: if (videoEl) {
    syncPlaybackState(active, playState)
  }

  onDestroy(() => {
    if (videoEl) {
      videoEl.pause()
      videoEl.removeAttribute("src")
      videoEl.load()
    }
  })

  function buildWrapperStyle({ clip, active, selected, zIndex, opacity }) {
    const x = numberOrFallback(clip.x, 0)
    const y = numberOrFallback(clip.y, 0)
    const scale = Math.max(0.05, numberOrFallback(clip.scale, 1))
    const rotation = numberOrFallback(clip.rotation, 0)
    const width = Math.max(5, numberOrFallback(clip.previewWidthPercent, 100))
    return [
      "position: absolute",
      "left: 50%",
      "top: 50%",
      `width: ${width}%`,
      `z-index: ${zIndex}`,
      `opacity: ${opacity}`,
      `visibility: ${active ? "visible" : "hidden"}`,
      `pointer-events: ${active ? "auto" : "none"}`,
      "outline: none",
      `transform: translate(-50%, -50%) translate(${x}px, ${y}px) scale(${scale}) rotate(${rotation}deg)`,
    ].join(";")
  }

  function waitForEvent(target, eventName, timeoutMs) {
    return new Promise((resolve) => {
      let done = false

      const finish = () => {
        if (done) return
        done = true
        target.removeEventListener(eventName, finish)
        clearTimeout(timeoutId)
        resolve()
      }

      const timeoutId = setTimeout(finish, timeoutMs)
      target.addEventListener(eventName, finish, { once: true })
    })
  }

  async function waitForMetadata() {
    if (!videoEl || videoEl.readyState >= 1) return
    await waitForEvent(videoEl, "loadedmetadata", METADATA_TIMEOUT_MS)
  }

  async function seekAsync(targetTime, { force = false } = {}) {
    if (!videoEl || !src || !Number.isFinite(targetTime)) return

    const target = Math.max(0, targetTime)

    if (seekInFlight || videoEl.seeking) {
      pendingSeekTarget = target
      return
    }

    seekInFlight = true

    try {
      await waitForMetadata()

      if (!videoEl.paused) {
        videoEl.pause()
      }

      if (force || Math.abs(videoEl.currentTime - target) > SEEK_EPSILON) {
        videoEl.currentTime = target
        await waitForEvent(videoEl, "seeked", SEEK_TIMEOUT_MS)
      }
    } catch (error) {
      console.warn("Video seek failed", error)
    } finally {
      seekInFlight = false

      const nextTarget = pendingSeekTarget
      pendingSeekTarget = null

      if (nextTarget !== null && Math.abs(nextTarget - target) > SEEK_EPSILON) {
        seekAsync(nextTarget)
        return
      }

      syncPlaybackState(active, playState)
      notifyActiveReady()
    }
  }


  function notifyActiveReady() {
    if (!active || !videoEl || seekInFlight || videoEl.seeking) return
    if (videoEl.readyState < 2) return

    onActiveReady(clip.id)
  }

  function syncPlaybackState(isActive, currentPlayState) {
    if (!videoEl) return

    videoEl.muted = !isActive

    if (!isActive || currentPlayState !== "playing") {
      if (!videoEl.paused) videoEl.pause()
      return
    }

    if (seekInFlight || videoEl.seeking) return
    if (!videoEl.paused && !videoEl.ended) return

    const playPromise = videoEl.play()
    if (playPromise?.catch) {
      playPromise.catch((error) => {
        console.warn("Video play failed", error)
      })
    }
  }



  function snapToCandidates(value, candidates, threshold) {
    let bestValue = value
    let bestDistance = threshold

    for (const candidate of candidates) {
      if (!Number.isFinite(candidate)) continue

      const distance = Math.abs(value - candidate)
      if (distance <= bestDistance) {
        bestDistance = distance
        bestValue = candidate
      }
    }

    return bestValue
  }

  function getSnapMetrics() {
    const stage = videoEl?.parentElement?.parentElement
    const wrapper = videoEl?.parentElement

    if (!stage || !wrapper) return null

    const stageRect = stage.getBoundingClientRect()
    const wrapperRect = wrapper.getBoundingClientRect()
    const scale = Math.max(0.05, numberOrFallback(localTransform?.scale, numberOrFallback(clip.scale, 1)))

    return {
      stageWidth: stageRect.width,
      stageHeight: stageRect.height,
      baseWidth: Math.max(1, wrapperRect.width / scale),
      baseHeight: Math.max(1, wrapperRect.height / scale),
    }
  }

  function snapMovement({ x, y, scale }) {
    const metrics = getSnapMetrics()
    if (!metrics) return { x, y }

    const scaledWidth = metrics.baseWidth * scale
    const scaledHeight = metrics.baseHeight * scale

    const xCandidates = [
      0,
      -metrics.stageWidth / 2 + scaledWidth / 2,
      metrics.stageWidth / 2 - scaledWidth / 2,
    ]

    const yCandidates = [
      0,
      -metrics.stageHeight / 2 + scaledHeight / 2,
      metrics.stageHeight / 2 - scaledHeight / 2,
    ]

    return {
      x: snapToCandidates(x, xCandidates, SNAP_THRESHOLD_PX),
      y: snapToCandidates(y, yCandidates, SNAP_THRESHOLD_PX),
    }
  }

  function snapScale({ x, y, scale }) {
    const metrics = getSnapMetrics()
    if (!metrics) return scale

    const candidates = [
      1,
      metrics.stageWidth / metrics.baseWidth,
      metrics.stageHeight / metrics.baseHeight,
      (metrics.stageWidth + 2 * x) / metrics.baseWidth,
      (metrics.stageWidth - 2 * x) / metrics.baseWidth,
      (metrics.stageHeight + 2 * y) / metrics.baseHeight,
      (metrics.stageHeight - 2 * y) / metrics.baseHeight,
    ].filter((candidate) => Number.isFinite(candidate) && candidate > 0.05 && candidate <= 6)

    const scaleThreshold = SNAP_THRESHOLD_PX / Math.max(metrics.baseWidth, metrics.baseHeight)
    return snapToCandidates(scale, candidates, Math.max(0.015, scaleThreshold))
  }

  function selectClip(event) {
    event.stopPropagation()
    onClipSelect(clip.id)
  }

  function beginMove(event) {
    if (event.button !== 0 || !active) return

    event.preventDefault()
    event.stopPropagation()

    pointerMode = "move"
    onClipSelect(clip.id)
    onClipTransformStart({ clipId: clip.id })

    const startX = event.clientX
    const startY = event.clientY
    const initialX = numberOrFallback(clip.x, 0)
    const initialY = numberOrFallback(clip.y, 0)

    function handlePointerMove(moveEvent) {
      if (pointerMode !== "move") return

      const currentScale = Math.max(0.05, numberOrFallback(localTransform?.scale, numberOrFallback(clip.scale, 1)))
      const snapped = snapMovement({
        x: initialX + moveEvent.clientX - startX,
        y: initialY + moveEvent.clientY - startY,
        scale: currentScale,
      })

      const change = {
        clipId: clip.id,
        x: Math.round(snapped.x),
        y: Math.round(snapped.y),
      }

      localTransform = { ...clip, ...change }
      onClipTransformPreview(change)
    }

    function handlePointerUp() {
      window.removeEventListener("pointermove", handlePointerMove)
      window.removeEventListener("pointerup", handlePointerUp)

      const finalChange = {
        clipId: clip.id,
        x: numberOrFallback(localTransform?.x, initialX),
        y: numberOrFallback(localTransform?.y, initialY),
      }

      pointerMode = null
      localTransform = null
      onClipTransformCommit(finalChange)
    }

    window.addEventListener("pointermove", handlePointerMove)
    window.addEventListener("pointerup", handlePointerUp)
  }

  function beginScale(event) {
    if (event.button !== 0 || !active) return

    event.preventDefault()
    event.stopPropagation()

    pointerMode = "scale"
    onClipSelect(clip.id)
    onClipTransformStart({ clipId: clip.id })

    const startX = event.clientX
    const startY = event.clientY
    const initialScale = Math.max(0.05, numberOrFallback(clip.scale, 1))

    function handlePointerMove(moveEvent) {
      if (pointerMode !== "scale") return

      const delta = (moveEvent.clientX - startX + moveEvent.clientY - startY) / 260
      const x = numberOrFallback(localTransform?.x, numberOrFallback(clip.x, 0))
      const y = numberOrFallback(localTransform?.y, numberOrFallback(clip.y, 0))
      const snappedScale = snapScale({
        x,
        y,
        scale: clamp(initialScale + delta, 0.05, 6),
      })

      const snappedPosition = snapMovement({
        x,
        y,
        scale: snappedScale,
      })

      const change = {
        clipId: clip.id,
        x: Math.round(snappedPosition.x),
        y: Math.round(snappedPosition.y),
        scale: roundTime(clamp(snappedScale, 0.01, 6), 100),
      }

      localTransform = { ...clip, ...change }
      onClipTransformPreview(change)
    }

    function handlePointerUp() {
      window.removeEventListener("pointermove", handlePointerMove)
      window.removeEventListener("pointerup", handlePointerUp)

      const finalChange = {
        clipId: clip.id,
        x: numberOrFallback(localTransform?.x, numberOrFallback(clip.x, 0)),
        y: numberOrFallback(localTransform?.y, numberOrFallback(clip.y, 0)),
        scale: Math.max(0.01, numberOrFallback(localTransform?.scale, initialScale)),
      }

      pointerMode = null
      localTransform = null
      onClipTransformCommit(finalChange)
    }

    window.addEventListener("pointermove", handlePointerMove)
    window.addEventListener("pointerup", handlePointerUp)
  }
</script>

<div
  class="group outline-none"
  style={wrapperStyle}
  role="button"
  tabindex="0"
  aria-label={clip.name || clip.id}
  aria-selected={selected}
  onpointerdown={beginMove}
  onclick={selectClip}
>
  <video
    bind:this={videoEl}
    class="block h-auto w-full bg-black"
    playsinline
    preload="auto"
    oncanplay={notifyActiveReady}
    onloadeddata={notifyActiveReady}
    onended={() => onEnded(clip.id)}
  ></video>

  {#if selected && active}
    <div
      class="absolute right-0 bottom-0 h-6 w-6 translate-x-1/2 translate-y-1/2 cursor-nwse-resize rounded-full border border-black bg-white"
      role="presentation"
      onpointerdown={beginScale}
    ></div>
  {/if}
</div>
