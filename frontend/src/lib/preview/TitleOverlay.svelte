<script>
  import { onMount } from "svelte"
  import { clamp, numberOrFallback } from "../playback/rendererMath.js"

  const REFERENCE_SIZES = {
    "16:9": {
      width: 1040,
      height: 585,
    },
    "9:16": {
      width: 520,
      height: 924.444444,
    },
  }

  const BASE_FONT_SIZE = 62
  const LETTER_SPACING = 2

  export let text = ""
  export let color = "#ff0000"
  export let layout = { x: 260, y: 360, scale: 1 }
  export let visible = false
  export let aspectRatio = "16:9"
  export let onLayoutChange = () => {}

  let stageProbe
  let localLayout = null
  let stageWidth = REFERENCE_SIZES["16:9"].width
  let stageHeight = REFERENCE_SIZES["16:9"].height

  $: activeLayout = localLayout ?? layout
  $: safeText = text.trim()
  $: displayText = text || " "
  $: reference = REFERENCE_SIZES[aspectRatio] ?? REFERENCE_SIZES["16:9"]
  $: stageScaleX = stageWidth / reference.width
  $: stageScaleY = stageHeight / reference.height
  $: fontScale = Math.max(0.1, numberOrFallback(activeLayout.scale, 1))
  $: overlayStyle = [
    "position:absolute",
    "left:0",
    "top:0",
    "z-index:5000",
    "display:inline-block",
    "width:max-content",
    "height:max-content",
    "overflow:visible",
    "touch-action:none",
    `--font-scale:${fontScale}`,
    `--stage-scale:${stageScaleY}`,
    `--title-letter-spacing:${LETTER_SPACING}px`,
    `--title-fill-color:${color || "#ff0000"}`,
    `transform:translate(${Math.round(numberOrFallback(activeLayout.x, 0) * stageScaleX)}px, ${Math.round(numberOrFallback(activeLayout.y, 0) * stageScaleY)}px)`,
  ].join(";")

  onMount(() => {
    if (!stageProbe) return

    function updateStageSize() {
      const rect = stageProbe.getBoundingClientRect()
      stageWidth = rect.width || reference.width
      stageHeight = rect.height || reference.height
    }

    updateStageSize()

    const observer = new ResizeObserver(updateStageSize)
    observer.observe(stageProbe)

    return () => observer.disconnect()
  })

  function getInitialLayout() {
    return {
      x: numberOrFallback(layout.x, 0),
      y: numberOrFallback(layout.y, 0),
      scale: Math.max(0.1, numberOrFallback(layout.scale, 1)),
    }
  }

  function emitLayout(nextLayout) {
    localLayout = nextLayout
    onLayoutChange(nextLayout)
  }

  function beginMove(event) {
    if (event.button !== 0) return

    event.preventDefault()
    event.stopPropagation()

    const startX = event.clientX
    const startY = event.clientY
    const initial = getInitialLayout()

    function handlePointerMove(moveEvent) {
      emitLayout({
        ...initial,
        x: Math.round(initial.x + (moveEvent.clientX - startX) / stageScaleX),
        y: Math.round(initial.y + (moveEvent.clientY - startY) / stageScaleY),
      })
    }

    function handlePointerUp() {
      window.removeEventListener("pointermove", handlePointerMove)
      window.removeEventListener("pointerup", handlePointerUp)
      localLayout = null
    }

    window.addEventListener("pointermove", handlePointerMove)
    window.addEventListener("pointerup", handlePointerUp)
  }

  function beginScale(event) {
    if (event.button !== 0) return

    event.preventDefault()
    event.stopPropagation()

    const startX = event.clientX
    const startY = event.clientY
    const initial = getInitialLayout()

    function handlePointerMove(moveEvent) {
      const dx = (moveEvent.clientX - startX) / stageScaleX
      const dy = (moveEvent.clientY - startY) / stageScaleY
      const dragAmount = Math.max(dx, dy)
      const factor = clamp(1 + dragAmount / 260, 0.25, 4)

      emitLayout({
        ...initial,
        scale: clamp(initial.scale * factor, 0.35, 4),
      })
    }

    function handlePointerUp() {
      window.removeEventListener("pointermove", handlePointerMove)
      window.removeEventListener("pointerup", handlePointerUp)
      localLayout = null
    }

    window.addEventListener("pointermove", handlePointerMove)
    window.addEventListener("pointerup", handlePointerUp)
  }
</script>

<div bind:this={stageProbe} class="pointer-events-none absolute inset-0 z-[5000]">
  {#if visible && safeText}
    <div
      class="title-overlay-box pointer-events-auto cursor-grab border border-dashed border-white/90 bg-transparent active:cursor-grabbing"
      style={overlayStyle}
      role="button"
      tabindex="0"
      aria-label="Title overlay"
      onpointerdown={beginMove}
    >
      <div class="title-overlay-text">
        {displayText}
      </div>

      <button
        class="scale-ball"
        type="button"
        aria-label="Scale title"
        onpointerdown={beginScale}
      ></button>
    </div>
  {/if}
</div>

<style>
  .title-overlay-box {
    border-radius: 6px;
    user-select: none;
  }

  .title-overlay-text {
    display: block;
    width: max-content;
    height: max-content;
    padding: 0;

    font-family:
      "ERODED PERSONAL USE", "Arial Black", Impact, Arial, Helvetica,
      sans-serif;
    font-size: calc(62px * var(--font-scale) * var(--stage-scale));
    line-height: 0.95;
    font-weight: 700;
    letter-spacing: calc(
      var(--title-letter-spacing) * var(--font-scale) * var(--stage-scale)
    );
    text-align: left;
    text-transform: uppercase;
    white-space: pre;

    color: var(--title-fill-color);
    font-synthesis: none;

    -webkit-text-stroke: calc(0.22px * var(--font-scale) * var(--stage-scale)) #000;

    text-shadow:
      calc(-1.15px * var(--font-scale) * var(--stage-scale))
        calc(-1.15px * var(--font-scale) * var(--stage-scale)) 0 #000,
      calc(1.15px * var(--font-scale) * var(--stage-scale))
        calc(-1.15px * var(--font-scale) * var(--stage-scale)) 0 #000,
      calc(-1.15px * var(--font-scale) * var(--stage-scale))
        calc(1.15px * var(--font-scale) * var(--stage-scale)) 0 #000,
      calc(1.15px * var(--font-scale) * var(--stage-scale))
        calc(1.15px * var(--font-scale) * var(--stage-scale)) 0 #000,
      calc(-2px * var(--font-scale) * var(--stage-scale)) 0
        calc(1.75px * var(--font-scale) * var(--stage-scale)) #000,
      calc(2px * var(--font-scale) * var(--stage-scale)) 0
        calc(1.75px * var(--font-scale) * var(--stage-scale)) #000,
      0 calc(-2px * var(--font-scale) * var(--stage-scale))
        calc(1.75px * var(--font-scale) * var(--stage-scale)) #000,
      0 calc(2px * var(--font-scale) * var(--stage-scale))
        calc(1.75px * var(--font-scale) * var(--stage-scale)) #000,
      0 0 calc(5px * var(--font-scale) * var(--stage-scale)) #000,
      0 0 calc(9px * var(--font-scale) * var(--stage-scale)) rgba(0, 0, 0, 0.88);

    pointer-events: none;
  }

  .scale-ball {
    position: absolute;
    right: -17px;
    bottom: -17px;
    z-index: 2147483647;

    width: 34px;
    height: 34px;

    border: 2px solid #000;
    border-radius: 50%;

    background: #fff;
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.6);

    cursor: nwse-resize;
    touch-action: none;
  }

  .scale-ball::before {
    content: "⤡";
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;

    font-size: 16px;
    font-weight: 900;
    color: #000;
  }
</style>
