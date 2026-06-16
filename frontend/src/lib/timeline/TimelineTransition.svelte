<script>
  import { formatTime, timeToPx } from "./timelineMath.js"

  export let slot
  export let zoom = 20
  export let selected = false
  export let onTransitionSelect = () => {}

  const visualWidth = 30

  $: boundaryTime = slot.timelineStart ?? 0
  $: left = Math.max(0, timeToPx(boundaryTime, zoom) - visualWidth / 2)
  $: title = `Transition at ${formatTime(boundaryTime)}`

  function selectTransition(event) {
    event.preventDefault()
    event.stopPropagation()
    onTransitionSelect(slot)
  }
</script>

<div
  class={`absolute top-2 bottom-2 z-30 flex cursor-pointer items-center justify-center rounded-sm border text-[10px] font-semibold select-none ${
    selected
      ? "border-white bg-white/25 text-white ring-2 ring-white/70 ring-offset-1 ring-offset-black"
      : "border-dashed border-white/25 bg-white/[0.06] text-white/45 hover:border-white/45 hover:text-white/70"
  }`}
  style={`left: ${left}px; width: ${visualWidth}px;`}
  role="button"
  tabindex="0"
  aria-label={title}
  title={title}
  onpointerdown={selectTransition}
>
  ⇄
</div>
