<script>
  import TimelineClip from "./TimelineClip.svelte"
  import TimelineTransition from "./TimelineTransition.svelte"

  export let track
  export let zoom = 20
  export let trackHeight = 70
  export let duration = 0
  export let selectedClipIds = []
  export let selectedTransitionId = null
  export let snapEnabled = true
  export let snapInterval = 0.1
  export let getTrackIdFromClientY = () => track.id

  export let onSeekPointer = () => {}
  export let onClipSelect = () => {}
  export let onClipMove = () => {}
  export let onClipTrim = () => {}
  export let onEditStart = () => {}
  export let onEditPreview = () => {}
  export let onEditCommit = () => {}
  export let onTransitionSelect = () => {}

  $: sortedClips = [...track.clips].sort((a, b) => a.timelineStart - b.timelineStart)
  $: width = Math.max(Math.ceil(duration * zoom), 1)
  $: gridStepSeconds = zoom < 8 ? 30 : zoom < 14 ? 10 : zoom < 24 ? 5 : 1
  $: gridSizePx = Math.max(1, zoom * gridStepSeconds)
  $: transitionSlots = getTransitionSlots(sortedClips, track.transitions ?? [])

  function getClipEnd(clip) {
    return clip.timelineStart + clip.duration
  }

  function getTransitionSlots(clips, transitions) {
    const slots = []

    for (let index = 0; index < clips.length - 1; index += 1) {
      const fromClip = clips[index]
      const toClip = clips[index + 1]
      const boundaryTime = getClipEnd(fromClip)

      if (Math.abs(boundaryTime - toClip.timelineStart) > 0.0001) continue

      const existing = transitions.find((transition) =>
        transition.fromClipId === fromClip.id && transition.toClipId === toClip.id,
      )

      slots.push({
        id: existing?.id ?? `transition-slot-${fromClip.id}-${toClip.id}`,
        trackId: track.id,
        fromClipId: fromClip.id,
        toClipId: toClip.id,
        timelineStart: boundaryTime,
        transition: existing?.transition ?? "",
        audio: existing?.audio ?? "",
        placeholder: !existing,
      })
    }

    return slots
  }
</script>

<div
  class="relative border-b border-white/10 bg-black"
  style={`height: ${trackHeight}px; width: ${width}px; background-image: linear-gradient(to right, rgba(255,255,255,0.035) 1px, transparent 1px); background-size: ${gridSizePx}px 100%; background-position: 0 0;`}
  onpointerdown={onSeekPointer}
  role="presentation"
>
  {#each sortedClips as clip (clip.id)}
    <TimelineClip
      {clip}
      trackId={track.id}
      {zoom}
      selected={selectedClipIds.includes(clip.id)}
      {snapEnabled}
      {snapInterval}
      trackSnapPoints={sortedClips
        .filter((candidate) => candidate.id !== clip.id)
        .flatMap((candidate) => [candidate.timelineStart, getClipEnd(candidate)])}
      {getTrackIdFromClientY}
      onClipSelect={onClipSelect}
      onClipMove={onClipMove}
      onClipTrim={onClipTrim}
      onEditStart={onEditStart}
      onEditPreview={onEditPreview}
      onEditCommit={onEditCommit}
    />
  {/each}

  {#each transitionSlots as slot (slot.id)}
    <TimelineTransition
      {slot}
      {zoom}
      selected={selectedTransitionId === slot.id}
      onTransitionSelect={onTransitionSelect}
    />
  {/each}
</div>