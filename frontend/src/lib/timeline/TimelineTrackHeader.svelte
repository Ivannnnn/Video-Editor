<script>
  export let track
  export let index = 0
  export let trackCount = 0
  export let height = 70
  export let onTrackReorder = () => {}
</script>

<div
  class="group flex w-full select-none items-center gap-2 border-b border-white/10 bg-black px-3 text-xs"
  style={`height: ${height}px;`}
>
  <div class="w-4 text-right text-neutral-500">{index + 1}</div>

  <div class="min-w-0 flex-1">
    <div class="truncate font-medium text-neutral-200">{track.name}</div>
    <div class="truncate text-[10px] uppercase tracking-wide text-neutral-500">{track.type}</div>
  </div>

  <div class="flex opacity-0 transition-opacity group-hover:opacity-100">
    <button
      class="editor-starter-focus-ring p-1 text-neutral-400 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
      type="button"
      aria-label="Move track up"
      disabled={index === 0}
      onclick={() => onTrackReorder({ trackId: track.id, index: index - 1 })}
    >
      ↑
    </button>

    <button
      class="editor-starter-focus-ring p-1 text-neutral-400 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
      type="button"
      aria-label="Move track down"
      disabled={index >= trackCount - 1}
      onclick={() => onTrackReorder({ trackId: track.id, index: index + 1 })}
    >
      ↓
    </button>
  </div>
</div>