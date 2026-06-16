<script>
  export let titleText = ""
  export let titleColor = "#ff0000"
  export let titleHoldSeconds = 1.5
  export let captionsText = ""
  export let captionLanguage = "en"
  export let captionMaxChars = 42
  export let captionStatus = "Ready."
  export let captionsGenerating = false
  export let activePanel = "title"
  export let selectedClip = null
  export let selectedTransition = null
  export let titleLayout = { x: 260, y: 360, scale: 1 }
  export let captionsLayout = { x: 0, y: 0, scale: 1 }

  export let onPanelChange = () => {}
  export let onClipTransformChange = () => {}
  export let onTransitionChange = () => {}
  export let onTitleLayoutChange = () => {}
  export let onTitleColorChange = () => {}
  export let onTitleHoldSecondsChange = () => {}
  export let onCaptionsLayoutChange = () => {}
  export let onCaptionLanguageChange = () => {}
  export let onCaptionMaxCharsChange = () => {}
  export let onGenerateCaptions = () => {}
  export let onExport = () => {}

  function setPanel(panel) {
    activePanel = panel
    onPanelChange(panel)
  }

  function toTransformValue(field, rawValue) {
    if (!Number.isFinite(rawValue)) return null

    if (field === "scale") {
      return Math.max(1, Math.round(rawValue)) / 100
    }

    return Math.round(rawValue)
  }

  function updateClipNumber(field, event) {
    if (!selectedClip) return

    const value = toTransformValue(field, Number(event.currentTarget.value))
    if (value === null) return

    onClipTransformChange({
      clipId: selectedClip.id,
      [field]: value,
    })
  }

  function updateLayoutNumber(layoutName, field, event) {
    const value = toTransformValue(field, Number(event.currentTarget.value))
    if (value === null) return

    if (layoutName === "title") {
      onTitleLayoutChange({ [field]: value })
    } else {
      onCaptionsLayoutChange({ [field]: value })
    }
  }

  function updateTitleColor(event) {
    const value = event.currentTarget.value || "#ff0000"
    titleColor = value
    onTitleColorChange(value)
  }

  function updateTitleHoldSeconds(event) {
    const value = Math.max(0, Number(event.currentTarget.value || 0))
    titleHoldSeconds = value
    onTitleHoldSecondsChange(value)
  }

  function updateCaptionLanguage(event) {
    const value = event.currentTarget.value || "en"
    captionLanguage = value
    onCaptionLanguageChange(value)
  }

  function updateCaptionMaxChars(event) {
    const value = Math.max(1, Math.round(Number(event.currentTarget.value || 42)))
    captionMaxChars = value
    onCaptionMaxCharsChange(value)
  }


  function updateTransitionField(field, value) {
    if (!selectedTransition) return

    onTransitionChange({
      [field]: value,
    })
  }

  function getRoundedPosition(value) {
    return Math.round(Number.isFinite(value) ? value : 0)
  }

  function getZoomPercent(value) {
    return Math.max(1, Math.round((Number.isFinite(value) ? value : 1) * 100))
  }
</script>

<aside class="flex w-80 shrink-0 border-r border-white/10 bg-black">
  <div class="flex w-12 shrink-0 flex-col items-center gap-2 border-r border-white/10 py-3">
    <button
      class={`editor-starter-focus-ring flex h-9 w-9 items-center justify-center text-sm font-semibold ${
        activePanel === "title" ? "bg-white/10 text-white" : "text-white/55"
      }`}
      type="button"
      title="Title"
      aria-label="Title"
      onclick={() => setPanel("title")}
    >
      T
    </button>

    <button
      class={`editor-starter-focus-ring flex h-9 w-9 items-center justify-center text-[11px] font-semibold ${
        activePanel === "captions" ? "bg-white/10 text-white" : "text-white/55"
      }`}
      type="button"
      title="Captions"
      aria-label="Captions"
      onclick={() => setPanel("captions")}
    >
      CC
    </button>

    <button
      class={`editor-starter-focus-ring flex h-9 w-9 items-center justify-center text-[11px] font-semibold ${
        activePanel === "clip" ? "bg-white/10 text-white" : "text-white/55"
      }`}
      type="button"
      title="Selected clip"
      aria-label="Selected clip"
      onclick={() => setPanel("clip")}
    >
      ⛶
    </button>

    <button
      class={`editor-starter-focus-ring flex h-9 w-9 items-center justify-center text-[11px] font-semibold ${
        activePanel === "transition" ? "bg-white/10 text-white" : "text-white/55"
      }`}
      type="button"
      title="Transition"
      aria-label="Transition"
      onclick={() => setPanel("transition")}
    >
      FX
    </button>

    <button
      class={`editor-starter-focus-ring flex h-9 w-9 items-center justify-center text-[11px] font-semibold ${
        activePanel === "export" ? "bg-white/10 text-white" : "text-white/55"
      }`}
      type="button"
      title="Export"
      aria-label="Export"
      onclick={() => setPanel("export")}
    >
      EX
    </button>
  </div>

  <div class="flex min-w-0 flex-1 flex-col p-3">
    {#if activePanel === "title"}
      <div class="mb-2 text-xs font-medium uppercase tracking-wide text-white/45">
        Title
      </div>

      <textarea
        bind:value={titleText}
        class="h-32 w-full resize-none rounded-lg border border-white/10 bg-white/[0.04] p-3 text-sm leading-5 text-white outline-none placeholder:text-white/25 focus:border-white/25"
        placeholder="Write the video title..."
        spellcheck="true"
      ></textarea>

      <div class="mt-3 flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2">
        <div class="min-w-0">
          <div class="text-[11px] font-medium uppercase tracking-wide text-white/45">
            Fill color
          </div>
          <div class="mt-0.5 font-mono text-[11px] text-white/35">
            {titleColor}
          </div>
        </div>

        <input
          class="h-9 w-12 cursor-pointer rounded-md border border-white/10 bg-transparent p-0.5"
          type="color"
          value={titleColor}
          oninput={updateTitleColor}
          aria-label="Title fill color"
        />
      </div>

      <label class="mt-3 flex flex-col gap-1 text-[11px] uppercase tracking-wide text-white/45">
        Hold after typing (seconds)
        <input
          class="h-8 rounded-md border border-white/10 bg-white/[0.04] px-2 text-sm text-white outline-none focus:border-white/25"
          type="number"
          min="0"
          step="0.1"
          value={titleHoldSeconds}
          oninput={updateTitleHoldSeconds}
        />
      </label>


      <div class="mt-4 grid grid-cols-2 gap-2">
        <label class="flex flex-col gap-1 text-[11px] uppercase tracking-wide text-white/45">
          X
          <input
            class="h-8 rounded-md border border-white/10 bg-white/[0.04] px-2 text-sm text-white outline-none focus:border-white/25"
            type="number"
            step="1"
            value={getRoundedPosition(titleLayout.x)}
            oninput={(event) => updateLayoutNumber("title", "x", event)}
          />
        </label>

        <label class="flex flex-col gap-1 text-[11px] uppercase tracking-wide text-white/45">
          Y
          <input
            class="h-8 rounded-md border border-white/10 bg-white/[0.04] px-2 text-sm text-white outline-none focus:border-white/25"
            type="number"
            step="1"
            value={getRoundedPosition(titleLayout.y)}
            oninput={(event) => updateLayoutNumber("title", "y", event)}
          />
        </label>

        <label class="col-span-2 flex flex-col gap-1 text-[11px] uppercase tracking-wide text-white/45">
          Scale (%)
          <input
            class="h-8 rounded-md border border-white/10 bg-white/[0.04] px-2 text-sm text-white outline-none focus:border-white/25"
            type="number"
            min="1"
            max="600"
            step="1"
            value={getZoomPercent(titleLayout.scale)}
            oninput={(event) => updateLayoutNumber("title", "scale", event)}
          />
        </label>
      </div>
    {:else if activePanel === "captions"}
      <div class="mb-2 text-xs font-medium uppercase tracking-wide text-white/45">
        Captions
      </div>

      <div class="grid grid-cols-2 gap-2">
        <label class="flex flex-col gap-1 text-[11px] uppercase tracking-wide text-white/45">
          Language
          <input
            class="h-8 rounded-md border border-white/10 bg-white/[0.04] px-2 text-sm text-white outline-none focus:border-white/25"
            type="text"
            value={captionLanguage}
            placeholder="en, de, es..."
            oninput={updateCaptionLanguage}
          />
        </label>

        <label class="flex flex-col gap-1 text-[11px] uppercase tracking-wide text-white/45">
          Max chars
          <input
            class="h-8 rounded-md border border-white/10 bg-white/[0.04] px-2 text-sm text-white outline-none focus:border-white/25"
            type="number"
            min="1"
            step="1"
            value={captionMaxChars}
            oninput={updateCaptionMaxChars}
          />
        </label>
      </div>

      <button
        class="editor-starter-focus-ring mt-3 rounded-lg border border-white/10 bg-white/[0.08] px-3 py-2 text-sm font-medium text-white hover:border-white/25 hover:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-50"
        type="button"
        disabled={captionsGenerating}
        onclick={onGenerateCaptions}
      >
        {captionsGenerating ? "Generating captions..." : "Extract audio + generate captions"}
      </button>

      <div class="mt-3 rounded-lg border border-white/10 bg-white/[0.04] p-3 text-xs leading-5 text-white/55">
        {captionStatus}
      </div>

      <textarea
        bind:value={captionsText}
        class="mt-3 h-[calc(100vh-29rem)] min-h-48 w-full resize-none rounded-lg border border-white/10 bg-white/[0.04] p-3 font-mono text-xs leading-5 text-white outline-none placeholder:text-white/25 focus:border-white/25"
        placeholder={`Generated one-word SRT appears here.

    1
    00:00:00,000 --> 00:00:00,250
    First`}
        spellcheck="false"
      ></textarea>

      <div class="mt-4 grid grid-cols-2 gap-2">
        <label class="flex flex-col gap-1 text-[11px] uppercase tracking-wide text-white/45">
          X
          <input
            class="h-8 rounded-md border border-white/10 bg-white/[0.04] px-2 text-sm text-white outline-none focus:border-white/25"
            type="number"
            step="1"
            value={getRoundedPosition(captionsLayout.x)}
            oninput={(event) => updateLayoutNumber("captions", "x", event)}
          />
        </label>

        <label class="flex flex-col gap-1 text-[11px] uppercase tracking-wide text-white/45">
          Y
          <input
            class="h-8 rounded-md border border-white/10 bg-white/[0.04] px-2 text-sm text-white outline-none focus:border-white/25"
            type="number"
            step="1"
            value={getRoundedPosition(captionsLayout.y)}
            oninput={(event) => updateLayoutNumber("captions", "y", event)}
          />
        </label>

        <label class="col-span-2 flex flex-col gap-1 text-[11px] uppercase tracking-wide text-white/45">
          Scale (%)
          <input
            class="h-8 rounded-md border border-white/10 bg-white/[0.04] px-2 text-sm text-white outline-none focus:border-white/25"
            type="number"
            min="1"
            max="600"
            step="1"
            value={getZoomPercent(captionsLayout.scale)}
            oninput={(event) => updateLayoutNumber("captions", "scale", event)}
          />
        </label>
      </div>
    {:else if activePanel === "clip"}
      <div class="mb-2 text-xs font-medium uppercase tracking-wide text-white/45">
        Selected video block
      </div>

      {#if selectedClip}
        <div class="mb-3 truncate rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white/75">
          {selectedClip.name || selectedClip.id}
        </div>

        <div class="grid grid-cols-2 gap-2">
          <label class="flex flex-col gap-1 text-[11px] uppercase tracking-wide text-white/45">
            X
            <input
              class="h-8 rounded-md border border-white/10 bg-white/[0.04] px-2 text-sm text-white outline-none focus:border-white/25"
              type="number"
              step="1"
              value={getRoundedPosition(selectedClip.x)}
              oninput={(event) => updateClipNumber("x", event)}
            />
          </label>

          <label class="flex flex-col gap-1 text-[11px] uppercase tracking-wide text-white/45">
            Y
            <input
              class="h-8 rounded-md border border-white/10 bg-white/[0.04] px-2 text-sm text-white outline-none focus:border-white/25"
              type="number"
              step="1"
              value={getRoundedPosition(selectedClip.y)}
              oninput={(event) => updateClipNumber("y", event)}
            />
          </label>

          <label class="col-span-2 flex flex-col gap-1 text-[11px] uppercase tracking-wide text-white/45">
            Zoom (%)
            <input
              class="h-8 rounded-md border border-white/10 bg-white/[0.04] px-2 text-sm text-white outline-none focus:border-white/25"
              type="number"
              min="1"
              max="600"
              step="1"
              value={getZoomPercent(selectedClip.scale)}
              oninput={(event) => updateClipNumber("scale", event)}
            />
          </label>
        </div>
      {:else}
        <div class="rounded-lg border border-white/10 bg-white/[0.04] p-3 text-sm leading-5 text-white/45">
          Select a video block in the preview or timeline to edit its position and zoom.
        </div>
      {/if}
    {:else if activePanel === "transition"}
      <div class="mb-2 text-xs font-medium uppercase tracking-wide text-white/45">
        Transition
      </div>

      {#if selectedTransition}
        <div class="mb-3 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white/75">
          Between selected touching blocks
        </div>

        <div class="flex flex-col gap-4">
          <div>
            <div class="mb-2 text-[11px] font-medium uppercase tracking-wide text-white/45">
              Transition
            </div>

            <div class="grid grid-cols-2 gap-2">
              <button
                class={`rounded-md border px-3 py-2 text-left text-xs ${
                  (selectedTransition.transition ?? "") === ""
                    ? "border-white/35 bg-white/10 text-white"
                    : "border-white/10 bg-white/[0.04] text-white/60 hover:border-white/25 hover:text-white"
                }`}
                type="button"
                onclick={() => updateTransitionField("transition", "")}
              >
                None
              </button>

              <button
                class={`rounded-md border px-3 py-2 text-left text-xs ${
                  selectedTransition.transition === "lightning"
                    ? "border-white/35 bg-white/10 text-white"
                    : "border-white/10 bg-white/[0.04] text-white/60 hover:border-white/25 hover:text-white"
                }`}
                type="button"
                onclick={() => updateTransitionField("transition", "lightning")}
              >
                Lightning
              </button>
            </div>
          </div>

          <div>
            <div class="mb-2 text-[11px] font-medium uppercase tracking-wide text-white/45">
              Audio
            </div>

            <div class="grid grid-cols-2 gap-2">
              <button
                class={`rounded-md border px-3 py-2 text-left text-xs ${
                  (selectedTransition.audio ?? "") === ""
                    ? "border-white/35 bg-white/10 text-white"
                    : "border-white/10 bg-white/[0.04] text-white/60 hover:border-white/25 hover:text-white"
                }`}
                type="button"
                onclick={() => updateTransitionField("audio", "")}
              >
                None
              </button>

              <button
                class={`rounded-md border px-3 py-2 text-left text-xs ${
                  selectedTransition.audio === "click"
                    ? "border-white/35 bg-white/10 text-white"
                    : "border-white/10 bg-white/[0.04] text-white/60 hover:border-white/25 hover:text-white"
                }`}
                type="button"
                onclick={() => updateTransitionField("audio", "click")}
              >
                Click
              </button>
            </div>
          </div>
        </div>
      {:else}
        <div class="rounded-lg border border-white/10 bg-white/[0.04] p-3 text-sm leading-5 text-white/45">
          Click the transition block that appears between two touching clips.
        </div>
      {/if}
    {:else if activePanel === "export"}
      <button
        class="editor-starter-focus-ring rounded-lg border border-white/10 bg-white/[0.08] px-3 py-2 text-sm font-medium text-white hover:border-white/25 hover:bg-white/[0.12]"
        type="button"
        onclick={onExport}
      >
        Export
      </button>
    {/if}
  </div>
</aside>
