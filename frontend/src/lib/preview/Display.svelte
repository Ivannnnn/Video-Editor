<script>
  import VideoTrackRenderer from "./VideoTrackRenderer.svelte"
  import TitleOverlay from "./TitleOverlay.svelte"
  import CaptionsOverlay from "./CaptionsOverlay.svelte"
  import { flattenVideoClips } from "../playback/rendererMath.js"

  export let tracks = []
  export let currentTime = 0
  export let prevTime = 0
  export let playState = "paused"
  export let seekToken = 0
  export let selectedClipIds = []
  export let aspectRatio = "16:9"
  export let titleText = ""
  export let titleColor = "#ff0000"
  export let titleLayout = { x: 0, y: 0, scale: 1 }
  export let captions = []
  export let captionsLayout = { x: 120, y: 470, scale: 1 }
  export let showTitleOverlay = false
  export let showCaptionsOverlay = false

  export let onAspectRatioChange = () => {}
  export let onEnded = () => {}
  export let onActiveRendererReady = () => {}
  export let onClipSelect = () => {}
  export let onClipTransformStart = () => {}
  export let onClipTransformPreview = () => {}
  export let onClipTransformCommit = () => {}
  export let onTitleLayoutChange = () => {}
  export let onCaptionsLayoutChange = () => {}

  $: videoItems = flattenVideoClips(tracks)
  $: isPortrait = aspectRatio === "9:16"
  $: stageStyle = isPortrait
    ? "width: min(42vh, 520px); aspect-ratio: 9 / 16; max-height: 78vh;"
    : "width: min(78vw, 1040px); aspect-ratio: 16 / 9; max-height: 78vh;"
  $: activeCaption = [...captions]
    .reverse()
    .find((caption) => currentTime >= caption.start && currentTime < caption.end)
  $: captionText =
    activeCaption?.text ??
    (showCaptionsOverlay && captions.length === 0 ? "Captions preview" : "")
</script>

<div class="flex h-full w-full items-center justify-center bg-black p-8">
  <div class="flex flex-col items-stretch gap-3">
    <div
      class="relative overflow-hidden bg-neutral-950 shadow-[0_0_0_1px_rgba(255,255,255,0.08)]"
      style={stageStyle}
    >
      {#each videoItems as item (item.clip.id)}
        <VideoTrackRenderer
          clip={item.clip}
          {currentTime}
          {prevTime}
          {playState}
          {seekToken}
          selected={selectedClipIds.includes(item.clip.id)}
          zIndex={item.zIndex}
          onEnded={onEnded}
          onActiveReady={onActiveRendererReady}
          onClipSelect={onClipSelect}
          onClipTransformStart={onClipTransformStart}
          onClipTransformPreview={onClipTransformPreview}
          onClipTransformCommit={onClipTransformCommit}
        />
      {/each}

      <TitleOverlay
        text={titleText}
        color={titleColor}
        layout={titleLayout}
        visible={showTitleOverlay}
        {aspectRatio}
        onLayoutChange={onTitleLayoutChange}
      />

      <CaptionsOverlay
        text={captionText}
        layout={captionsLayout}
        visible={Boolean(captionText)}
        editable={showCaptionsOverlay}
        {aspectRatio}
        onLayoutChange={onCaptionsLayoutChange}
      />

      {#if videoItems.length === 0}
        <div class="absolute inset-0 flex items-center justify-center text-sm text-white/35">
          Import a browser-playable video file to preview it.
        </div>
      {/if}
    </div>

    <div class="flex justify-end gap-2">
      <button
        class={`editor-starter-focus-ring rounded-md border px-3 py-1 text-xs ${
          aspectRatio === "16:9"
            ? "border-white/35 bg-white/10 text-white"
            : "border-white/10 text-white/60 hover:border-white/20 hover:text-white"
        }`}
        type="button"
        onclick={() => onAspectRatioChange("16:9")}
      >
        16:9
      </button>

      <button
        class={`editor-starter-focus-ring rounded-md border px-3 py-1 text-xs ${
          aspectRatio === "9:16"
            ? "border-white/35 bg-white/10 text-white"
            : "border-white/10 text-white/60 hover:border-white/20 hover:text-white"
        }`}
        type="button"
        onclick={() => onAspectRatioChange("9:16")}
      >
        9:16
      </button>
    </div>
  </div>
</div>
