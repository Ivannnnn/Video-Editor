<script>
  import { onMount } from "svelte"
  import TimelineToolbar from "./TimelineToolbar.svelte"
  import TimelineTrackHeader from "./TimelineTrackHeader.svelte"
  import TimelineTrack from "./TimelineTrack.svelte"
  import { clamp, formatWholeTime, isClipAtTime, pxToTime, roundTime, snapTime } from "./timelineMath.js"

  export let duration = 0
  export let currentTime = 0
  export let zoom = 20
  export let isPlaying = false
  export let tracks = []
  export let selectedClipIds = []
  export let selectedTransitionId = null
  export let snapEnabled = true
  export let editingMode = "select"

  export let onSeek = () => {}
  export let onZoomChange = () => {}
  export let onPlaybackToggle = () => {}
  export let onSelectClips = () => {}
  export let onTransitionSelect = () => {}
  export let onTransitionDelete = () => {}

  export let onClipMove = () => {}
  export let onClipTrim = () => {}
  export let onClipSplit = () => {}
  export let onClipDelete = () => {}
  export let onClipDuplicate = () => {}

  export let onVideoFilesAdd = () => {}
  export let onSeekToCurrentClipStart = () => {}
  export let onSeekToCurrentClipEnd = () => {}
  export let onTrackAdd = () => {}
  export let onTrackReorder = () => {}

  export let onEditStart = () => {}
  export let onEditPreview = () => {}
  export let onEditCommit = () => {}

  const trackHeaderWidth = 122
  const rulerHeight = 30
  const trackHeight = 70
  const snapInterval = 0.1

  let scrollEl
  let tracksEl
  let visibleScrollLeft = 0
  let visibleWidth = 1200

  const rulerOverscanPx = 600

  $: contentWidth = Math.max(Math.ceil(duration * zoom), 1)
  $: playheadLeft = currentTime * zoom

  /*
    Critical performance fix:
    Do not render one ruler mark per second for the whole project.
    A long video can create thousands/tens of thousands of DOM nodes and make
    the page feel blocked immediately after insertion.
  */
  $: markStep = zoom >= 70 ? 1 : zoom >= 36 ? 2 : zoom >= 18 ? 5 : zoom >= 8 ? 10 : 30
  $: visibleStartTime = clamp(
    pxToTime(Math.max(visibleScrollLeft - rulerOverscanPx, 0), zoom),
    0,
    duration,
  )
  $: visibleEndTime = clamp(
    pxToTime(visibleScrollLeft + visibleWidth + rulerOverscanPx, zoom),
    0,
    duration,
  )
  $: firstMark = Math.floor(visibleStartTime / markStep) * markStep
  $: markCount =
    duration > 0
      ? Math.max(0, Math.floor((visibleEndTime - firstMark) / markStep) + 1)
      : 0
  $: secondMarks = Array.from({ length: markCount }, (_, index) =>
    roundTime(firstMark + index * markStep),
  )

  $: canSplit = selectedClipIds.some((clipId) => {
    const found = findClip(clipId)
    return found && isClipAtTime(found.clip, currentTime)
  })
  $: hasDeletableSelection = selectedClipIds.length > 0 || !!selectedTransitionId

  function updateVisibleWindow() {
    if (!scrollEl) return

    visibleScrollLeft = scrollEl.scrollLeft
    visibleWidth = scrollEl.clientWidth || visibleWidth
  }

  function keepPlayheadVisible() {
    if (!scrollEl) return

    const playheadX = currentTime * zoom
    const left = scrollEl.scrollLeft
    const width = scrollEl.clientWidth || visibleWidth
    const right = left + width

    if (playheadX < left || playheadX > right) {
      scrollEl.scrollLeft = Math.max(0, playheadX - width * 0.35)
      updateVisibleWindow()
    }
  }

  $: if (scrollEl) {
    keepPlayheadVisible(currentTime, zoom)
  }

  onMount(() => {
    function handleGlobalKeydown(event) {
      const target = event.target
      const tagName = target?.tagName?.toLowerCase()

      if (tagName === "input" || tagName === "textarea" || target?.isContentEditable) {
        return
      }

      if (event.key === "Delete" || event.key === "Backspace") {
        if (selectedClipIds.length === 0 && !selectedTransitionId) return

        event.preventDefault()

        if (selectedClipIds.length > 0) {
          onClipDelete(selectedClipIds)
        } else {
          onTransitionDelete(selectedTransitionId)
        }
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "d") {
        if (selectedClipIds.length === 0) return

        event.preventDefault()
        onClipDuplicate(selectedClipIds, currentTime)
      }

      if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === "s") {
        event.preventDefault()
        splitAtPlayhead()
      }

      if (event.code === "Space") {
        event.preventDefault()
        onPlaybackToggle()
      }
    }

    let resizeObserver = null

    updateVisibleWindow()

    window.addEventListener("keydown", handleGlobalKeydown)
    scrollEl?.addEventListener("scroll", updateVisibleWindow, { passive: true })

    if (typeof ResizeObserver !== "undefined" && scrollEl) {
      resizeObserver = new ResizeObserver(updateVisibleWindow)
      resizeObserver.observe(scrollEl)
    }

    return () => {
      window.removeEventListener("keydown", handleGlobalKeydown)
      scrollEl?.removeEventListener("scroll", updateVisibleWindow)
      resizeObserver?.disconnect()
    }
  })

  function findClip(clipId) {
    for (const track of tracks) {
      const clip = track.clips.find((candidate) => candidate.id === clipId)
      if (clip) return { track, clip }
    }

    return null
  }

  function getTimeFromPointer(event, { snap = true } = {}) {
    if (!scrollEl) return 0

    const rect = scrollEl.getBoundingClientRect()
    const x = event.clientX - rect.left + scrollEl.scrollLeft
    const time = pxToTime(x, zoom)

    return clamp(snapTime(time, snap && snapEnabled, snapInterval), 0, duration)
  }

  function seekFromPointer(event) {
    onSeek(getTimeFromPointer(event, { snap: false }))
  }

  function beginScrub(event) {
    if (event.button !== 0) return

    event.preventDefault()
    seekFromPointer(event)

    function handlePointerMove(moveEvent) {
      onSeek(getTimeFromPointer(moveEvent, { snap: false }))
    }

    function handlePointerUp() {
      window.removeEventListener("pointermove", handlePointerMove)
      window.removeEventListener("pointerup", handlePointerUp)
    }

    window.addEventListener("pointermove", handlePointerMove)
    window.addEventListener("pointerup", handlePointerUp)
  }

  function getTrackIdFromClientY(clientY) {
    if (!tracksEl || tracks.length === 0) return tracks[0]?.id

    const rect = tracksEl.getBoundingClientRect()
    const y = clientY - rect.top
    const index = clamp(Math.floor(y / trackHeight), 0, tracks.length - 1)

    return tracks[index]?.id
  }

  function handleClipSelect({ clipId, append = false, toggle = false }) {
    if (toggle) {
      if (selectedClipIds.includes(clipId)) {
        onSelectClips(selectedClipIds.filter((id) => id !== clipId))
      } else {
        onSelectClips([...selectedClipIds, clipId])
      }

      return
    }

    if (append) {
      if (!selectedClipIds.includes(clipId)) {
        onSelectClips([...selectedClipIds, clipId])
      }

      return
    }

    onSelectClips([clipId])
  }

  function splitAtPlayhead() {
    const selectedSplittableIds = selectedClipIds.filter((clipId) => {
      const found = findClip(clipId)
      return found && isClipAtTime(found.clip, currentTime)
    })

    if (selectedSplittableIds.length > 0) {
      selectedSplittableIds.forEach((clipId) => {
        onClipSplit({ clipId, time: currentTime })
      })

      return
    }

    for (const track of tracks) {
      const clip = track.clips.find((candidate) => isClipAtTime(candidate, currentTime))

      if (clip) {
        onClipSplit({ clipId: clip.id, time: currentTime })
        return
      }
    }
  }
</script>

<section
  class="timeline-ui border-t-editor-starter-border shrink-0 border-t border-white/10 bg-black text-white shadow-[0_-1px_0_rgba(255,255,255,0.06)]"
>
  <TimelineToolbar
    {duration}
    {currentTime}
    {zoom}
    {isPlaying}
    {selectedClipIds}
    {selectedTransitionId}
    {canSplit}
    {hasDeletableSelection}
    {editingMode}
    onSeek={onSeek}
    onZoomChange={onZoomChange}
    onPlaybackToggle={onPlaybackToggle}
    onSplit={splitAtPlayhead}
    onClipDelete={onClipDelete}
    onClipDuplicate={onClipDuplicate}
    onTransitionDelete={onTransitionDelete}
    onVideoFilesAdd={onVideoFilesAdd}
    onSeekToCurrentClipStart={onSeekToCurrentClipStart}
    onSeekToCurrentClipEnd={onSeekToCurrentClipEnd}
  />

  <div class="flex w-full overflow-hidden border-t border-white/10 bg-black">
    <div
      class="shrink-0 border-r border-white/10 bg-black"
      style={`width: ${trackHeaderWidth}px;`}
    >
      <div
        class="bg-editor-starter-panel border-b border-white/10"
        style={`height: ${rulerHeight}px;`}
      ></div>

      {#each tracks as track, index (track.id)}
        <TimelineTrackHeader
          {track}
          {index}
          trackCount={tracks.length}
          height={trackHeight}
          onTrackReorder={onTrackReorder}
        />
      {/each}
    </div>

    <div bind:this={scrollEl} class="timeline-scroll min-w-0 flex-1 bg-black">
      <div
        class="relative"
        style={`width: ${contentWidth}px;`}
      >
        <div
          class="bg-editor-starter-panel sticky top-0 z-10 flex cursor-ew-resize border-b border-white/10"
          style={`height: ${rulerHeight}px; width: ${contentWidth}px;`}
          onpointerdown={beginScrub}
          role="presentation"
        >
          {#each secondMarks as second}
            <div
              class="absolute top-0 bottom-0 select-none border-l border-white/5 pl-1 pt-3 text-[10px] text-slate-400"
              style={`left: ${second * zoom}px;`}
            >
              {formatWholeTime(second)}
            </div>
          {/each}
        </div>

        <div bind:this={tracksEl} class="relative">
          {#each tracks as track (track.id)}
            <TimelineTrack
              {track}
              {zoom}
              {trackHeight}
              {duration}
              {selectedClipIds}
              {selectedTransitionId}
              {snapEnabled}
              {snapInterval}
              {getTrackIdFromClientY}
              onSeekPointer={seekFromPointer}
              onClipSelect={handleClipSelect}
              onClipMove={onClipMove}
              onClipTrim={onClipTrim}
              onEditStart={onEditStart}
              onEditPreview={onEditPreview}
              onEditCommit={onEditCommit}
              onTransitionSelect={onTransitionSelect}
            />
          {/each}

          <div
            class="pointer-events-none absolute top-0 flex h-full flex-col items-center"
            style={`left: ${playheadLeft}px; margin-left: -9.5px;`}
          >
            <div style="position: sticky; z-index: 20; top: 0px;">
              <svg
                viewBox="0 0 54 55"
                fill="none"
                style="width: 19px; aspect-ratio: 54 / 55; overflow: visible; margin-top: -1px;"
                aria-hidden="true"
              >
                <path
                  d="M50.4313 37.0917 L30.4998 51.4424 L 30.4998 705.1266105263157 L 25 705.1266105263157 L 25 51.4424 L3.73299 37.0763C2.65291 36.382 2 35.1861 2 33.9021V5.77359C2 3.68949 3.68949 2 5.77358 2H48.2264C50.3105 2 52 3.68949 52 5.77358V34.0293C52 35.243 51.4163 36.3826 50.4313 37.0917Z"
                  class="fill-editor-starter-accent"
                  stroke-width="3"
                  stroke="black"
                  stroke-linejoin="round"
                  stroke-linecap="round"
                  stroke-opacity="1"
                />
              </svg>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</section>