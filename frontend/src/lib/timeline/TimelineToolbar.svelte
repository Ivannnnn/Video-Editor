<script>
  import { formatTime } from "./timelineMath.js"

  export let duration = 0
  export let currentTime = 0
  export let zoom = 20
  export let isPlaying = false
  export let selectedClipIds = []
  export let selectedTransitionId = null
  export let canSplit = false
  export let hasDeletableSelection = false

  export let onSeek = () => {}
  export let onZoomChange = () => {}
  export let onPlaybackToggle = () => {}
  export let onSplit = () => {}
  export let onClipDelete = () => {}
  export let onClipDuplicate = () => {}
  export let onTransitionDelete = () => {}
  export let onVideoFilesAdd = () => {}
  export let onSeekToCurrentClipStart = () => {}
  export let onSeekToCurrentClipEnd = () => {}

  let fileInputEl

  function handleZoomInput(event) {
    onZoomChange(Number(event.currentTarget.value))
  }

  function handleFileInput(event) {
    const files = Array.from(event.currentTarget.files ?? [])
    if (files.length === 0) return

    onVideoFilesAdd(files)
    event.currentTarget.value = ""
  }
</script>

<div
  class="relative flex h-12 w-full shrink-0 select-none flex-row items-center justify-between gap-4 overflow-hidden bg-black px-4 text-white"
>
  <div class="flex min-w-0 flex-1 items-center gap-2">
    <div class="flex max-w-full items-center gap-2">
      <input
        bind:this={fileInputEl}
        class="hidden"
        type="file"
        accept="video/*,.mp4,.m4v,.webm,.ogv,.ogg,.mov"
        multiple
        onchange={handleFileInput}
      />

      <button
        class="editor-starter-focus-ring rounded-md border border-white/10 px-3 py-1.5 text-xs text-neutral-200 hover:border-white/20 hover:text-white"
        type="button"
        onclick={() => fileInputEl?.click()}
      >
        Import video files
      </button>
    </div>
  </div>

  <div class="flex shrink-0 items-center gap-8">
    <div
      title="Current time"
      class="select-none text-xs tabular-nums opacity-80 sm:text-sm"
    >
      {formatTime(currentTime)}
    </div>

    <div class="flex items-center gap-2">
      <button
        class="editor-starter-focus-ring p-2 text-neutral-300 hover:text-white"
        type="button"
        aria-label="Go to Start"
        onclick={onSeekToCurrentClipStart}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 320 512"
          class="text-neutral-300"
          style="width: 13px;"
          aria-hidden="true"
        >
          <path
            fill="currentColor"
            d="M267.5 440.6c9.5 7.9 22.8 9.7 34.1 4.4s18.4-16.6 18.4-29l0-320c0-12.4-7.2-23.7-18.4-29s-24.5-3.6-34.1 4.4l-192 160L64 241 64 96c0-17.7-14.3-32-32-32S0 78.3 0 96L0 416c0 17.7 14.3 32 32 32s32-14.3 32-32l0-145 11.5 9.6 192 160z"
          />
        </svg>
      </button>

      <button
        type="button"
        class="editor-starter-focus-ring p-2 text-neutral-300 hover:text-white"
        aria-label={isPlaying ? "Pause" : "Play"}
        title={isPlaying ? "Pause (Space)" : "Play (Space)"}
        onclick={onPlaybackToggle}
      >
        {#if isPlaying}
          <svg
            viewBox="0 0 320 512"
            class="text-neutral-300"
            style="width: 13px;"
            aria-hidden="true"
          >
            <path
              fill="currentColor"
              d="M48 64C21.5 64 0 85.5 0 112v288c0 26.5 21.5 48 48 48h32c26.5 0 48-21.5 48-48V112c0-26.5-21.5-48-48-48H48zm192 0c-26.5 0-48 21.5-48 48v288c0 26.5 21.5 48 48 48h32c26.5 0 48-21.5 48-48V112c0-26.5-21.5-48-48-48h-32z"
            />
          </svg>
        {:else}
          <svg
            viewBox="0 0 448 512"
            class="text-neutral-300"
            style="width: 14px;"
            aria-hidden="true"
          >
            <path
              fill="currentColor"
              d="M424.4 214.7L72.4 6.6C43.8-10.3 0 6.1 0 47.9V464c0 37.5 40.7 60.1 72.4 41.3l352-208c31.4-18.5 31.5-64.1 0-82.6z"
            />
          </svg>
        {/if}
      </button>

      <button
        class="editor-starter-focus-ring p-2 text-neutral-300 hover:text-white"
        type="button"
        aria-label="Go to End"
        onclick={onSeekToCurrentClipEnd}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 320 512"
          class="text-neutral-300"
          style="width: 13px;"
          aria-hidden="true"
        >
          <path
            fill="currentColor"
            d="M52.5 440.6c-9.5 7.9-22.8 9.7-34.1 4.4S0 428.4 0 416L0 96C0 83.6 7.2 72.3 18.4 67s24.5-3.6 34.1 4.4l192 160L256 241l0-145c0-17.7 14.3-32 32-32s32 14.3 32 32l0 320c0 17.7-14.3 32-32 32s-32-14.3-32-32l0-145-11.5 9.6-192 160z"
          />
        </svg>
      </button>
    </div>

    <div
      title="Project duration"
      class="select-none text-xs tabular-nums opacity-80 sm:text-sm"
    >
      {formatTime(duration)}
    </div>
  </div>

  <div class="flex flex-1 items-center justify-end gap-1">
    <button
      class="editor-starter-focus-ring p-2 text-neutral-300 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
      type="button"
      title="Split at playhead"
      aria-label="Split at playhead"
      disabled={!canSplit}
      onclick={onSplit}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 640 640"
        fill="currentColor"
        stroke="currentColor"
        class="w-4"
        aria-hidden="true"
      >
        <path
          d="M256 320L216.5 359.5C203.9 354.6 190.3 352 176 352C114.1 352 64 402.1 64 464C64 525.9 114.1 576 176 576C237.9 576 288 525.9 288 464C288 449.7 285.3 436.1 280.5 423.5L563.2 140.8C570.3 133.7 570.3 122.3 563.2 115.2C534.9 86.9 489.1 86.9 460.8 115.2L320 256L280.5 216.5C285.4 203.9 288 190.3 288 176C288 114.1 237.9 64 176 64C114.1 64 64 114.1 64 176C64 237.9 114.1 288 176 288C190.3 288 203.9 285.3 216.5 280.5L256 320zM353.9 417.9L460.8 524.8C489.1 553.1 534.9 553.1 563.2 524.8C570.3 517.7 570.3 506.3 563.2 499.2L417.9 353.9L353.9 417.9zM128 176C128 149.5 149.5 128 176 128C202.5 128 224 149.5 224 176C224 202.5 202.5 224 176 224C149.5 224 128 202.5 128 176zM176 416C202.5 416 224 437.5 224 464C224 490.5 202.5 512 176 512C149.5 512 128 490.5 128 464C128 437.5 149.5 416 176 416z"
        />
      </svg>
    </button>

    <button
      class="editor-starter-focus-ring p-2 text-neutral-300 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
      type="button"
      title="Duplicate selected clips"
      aria-label="Duplicate selected clips"
      disabled={selectedClipIds.length === 0}
      onclick={() => onClipDuplicate(selectedClipIds, currentTime)}
    >
      <svg viewBox="0 0 512 512" class="size-4" aria-hidden="true">
        <path
          fill="currentColor"
          d="M64 464h224c17.7 0 32-14.3 32-32V208c0-17.7-14.3-32-32-32H64c-17.7 0-32 14.3-32 32v224c0 17.7 14.3 32 32 32zM192 128h224c17.7 0 32 14.3 32 32v224c0 17.7-14.3 32-32 32h-48V208c0-44.2-35.8-80-80-80h-96z"
        />
      </svg>
    </button>

    <button
      class="editor-starter-focus-ring p-2 text-neutral-300 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
      type="button"
      title="Delete selected clips"
      aria-label="Delete selected clips"
      disabled={!hasDeletableSelection}
      onclick={() => selectedClipIds.length > 0 ? onClipDelete(selectedClipIds) : onTransitionDelete(selectedTransitionId)}
    >
      <svg viewBox="0 0 448 512" class="size-4" aria-hidden="true">
        <path
          fill="currentColor"
          d="M135.2 17.7C140.6 6.8 151.7 0 163.8 0h120.4c12.1 0 23.2 6.8 28.6 17.7L328 48h88c13.3 0 24 10.7 24 24s-10.7 24-24 24H32C18.7 96 8 85.3 8 72s10.7-24 24-24h88l15.2-30.3zM53.2 467c-1.8-26.4-13.2-197.4-21.2-315h384c-8 117.6-19.4 288.6-21.2 315c-1.7 25.7-23.1 45-48.8 45H102c-25.7 0-47.1-19.3-48.8-45z"
        />
      </svg>
    </button>

    <div class="ml-2 flex items-center gap-2">
      <button
        class="editor-starter-focus-ring p-1 text-white"
        type="button"
        aria-label="Zoom out"
        onclick={() => onZoomChange(Math.max(4, zoom - 2))}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 448 512"
          fill="currentColor"
          class="size-3"
          aria-hidden="true"
        >
          <path
            fill="currentColor"
            d="M400 288h-352c-17.69 0-32-14.32-32-32.01s14.31-31.99 32-31.99h352c17.69 0 32 14.3 32 31.99S417.7 288 400 288z"
          />
        </svg>
      </button>

      <div class="relative flex w-28 touch-none items-center select-none">
        <input
          min="4"
          max="36"
          step="2"
          title="Zoom"
          aria-label="Zoom"
          class="slider-thumb relative my-2 h-2 w-full cursor-pointer appearance-none rounded-full bg-white/20 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/20 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
          type="range"
          value={zoom}
          oninput={handleZoomInput}
        />
      </div>

      <button
        class="editor-starter-focus-ring p-1 text-white"
        type="button"
        aria-label="Zoom in"
        onclick={() => onZoomChange(Math.min(36, zoom + 2))}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 448 512"
          fill="currentColor"
          class="size-3"
          aria-hidden="true"
        >
          <path
            fill="currentColor"
            d="M400 272h-144v144c0 17.69-14.31 32-32 32s-32-14.31-32-32V272H48c-17.69 0-32-14.31-32-32s14.31-32 32-32h144V64c0-17.69 14.31-32 32-32s32 14.31 32 32v144h144c17.69 0 32 14.31 32 32s-14.31 32-32 32z"
          />
        </svg>
      </button>
    </div>
  </div>
</div>