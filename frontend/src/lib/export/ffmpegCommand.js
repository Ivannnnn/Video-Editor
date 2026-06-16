const TARGETS = {
  "16:9": {
    width: 1920,
    height: 1080,
    previewWidth: 1040,
    previewHeight: 585,
  },
  "9:16": {
    width: 1080,
    height: 1920,
    previewWidth: 520,
    previewHeight: 924.444444,
  },
}

const DEFAULT_FPS = 30
const LIGHTNING_ASSET_PATH = "assets/lightning.mp4"
const CLICK_ASSET_PATH = "assets/click.mp3"
const TYPEWRITER_AUDIO_PATH = "assets/typewriter.mp3"
const TITLE_ASS_PATH = ".editor-title.ass"
const CAPTIONS_ASS_PATH = ".editor-captions.ass"
const TITLE_FONT_NAME = "ERODED PERSONAL USE"
const TITLE_FONTS_DIR = "assets/fonts"
const TITLE_PREVIEW_FONT_SIZE = 62

const TITLE_ASS_SCALE_X = 113.8
const TITLE_ASS_SCALE_Y = 100
const TITLE_PREVIEW_LETTER_SPACING = 2
const CAPTIONS_PREVIEW_FONT_SIZE = 40
const CAPTIONS_PREVIEW_LETTER_SPACING = 1.25
const CAPTIONS_PREVIEW_BOX_WIDTH = 800
const CAPTIONS_ASS_SCALE_X = 113.8
const CAPTIONS_ASS_SCALE_Y = 100
const CAPTIONS_ASS_PRIMARY_COLOR = "&H00FFFFFF"
const CAPTIONS_ASS_HIGHLIGHT_COLOR = "&H000000FF"
const CAPTIONS_ASS_SECONDARY_COLOR = "&H00FFFFFF"
const CAPTIONS_ASS_OUTLINE_COLOR = "&H00000000"
const CAPTIONS_ASS_BACK_COLOR = "&HFF000000"
const CAPTIONS_ASS_BOLD = 0
const CAPTIONS_ASS_OUTLINE = 7
const CAPTIONS_ASS_SHADOW = 0
const CAPTIONS_ASS_BLUR = 7

const TITLE_ASS_X_OFFSET = 0
const TITLE_ASS_Y_OFFSET = -47

const TITLE_ASS_TEXT_COLOR = "&H000000FF"
const TITLE_ASS_SECONDARY_COLOR = "&H000000FF"
const TITLE_ASS_OUTLINE_COLOR = "&H00000000"
const TITLE_ASS_BACK_COLOR = "&HFF000000"

const TITLE_ASS_BOLD = 0
const TITLE_ASS_OUTLINE = 13
const TITLE_ASS_SHADOW = 0
const TITLE_ASS_BLUR = 4
const LIGHTNING_DURATION = 0.22
const LIGHTNING_PTS_SCALE = 0.225225
const LIGHTNING_FADE_DURATION = 0.04

const KEYPRESS_TIMESTAMPS_MS = [
  49, 130, 200, 248, 335, 394, 422, 535, 668, 728, 866, 1045, 1118, 1155, 1225,
  1256, 1338, 1478, 1564, 1651, 1710, 1857, 1906, 1948, 2055, 2332, 2517, 2599,
  2672, 2694, 2789, 2833, 2986, 3047, 3163, 3201, 3269, 3419, 3499, 3544, 3624,
  3675, 3791, 3868, 3987, 4059, 4123, 4186, 4302, 4387, 4565, 4640, 4715, 4818,
  4903, 4994, 5092, 5230, 5328, 5359, 5465, 5596, 5693, 5734, 5817, 6020, 6104,
  6177, 6283, 6339, 6412, 6459, 6529, 6610, 6693, 6742, 6866, 6961, 7044, 7164,
  7203, 7277, 7335, 7425, 7534, 7667, 7848, 8063, 8177, 8229, 8342, 8476, 8670,
  8752, 8846, 8938, 9043, 9131, 9224, 9453, 9519, 10008, 10090, 10211, 10281,
  10409, 10619, 10707, 10817, 10879, 11151, 11471, 11525, 11556, 11652, 11744,
  11884, 12098, 12166, 12279, 12348, 12469, 12673, 12752, 12850, 13428, 14136,
]

function round(value, precision = 1000) {
  return Math.round(value * precision) / precision
}

function numberOrFallback(value, fallback) {
  return Number.isFinite(value) ? value : fallback
}

function shellQuote(value) {
  return `"${String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`
}

function label(name, index) {
  return `${name}_${index}`
}

function getClipEnd(clip) {
  return round((clip.timelineStart ?? 0) + (clip.duration ?? 0))
}

function getPlaybackRate(clip) {
  const playbackRate = Number(clip.playbackRate)
  return Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1
}

function getInputPath(clip) {
  return clip.sourcePath || clip.fileName || clip.name || clip.src || clip.sourceUrl || `INPUT_FOR_${clip.id}.mp4`
}

function flattenVideoClips(tracks) {
  return tracks.flatMap((track, trackIndex) =>
    (track.clips ?? [])
      .filter((clip) => clip.type === "video")
      .map((clip, clipIndex) => ({
        clip,
        track,
        trackIndex,
        clipIndex,
        zIndex: trackIndex * 1000 + clipIndex,
      })),
  ).sort((a, b) => a.zIndex - b.zIndex)
}

function getClipById(videoItems, clipId) {
  return videoItems.find(({ clip }) => clip.id === clipId)?.clip ?? null
}

function findSelectedTransitions(tracks, videoItems) {
  return tracks.flatMap((track) =>
    (track.transitions ?? [])
      .map((transition) => {
        const fromClip = getClipById(videoItems, transition.fromClipId)
        const toClip = getClipById(videoItems, transition.toClipId)

        if (!fromClip || !toClip) return null

        const boundary = round((getClipEnd(fromClip) + toClip.timelineStart) / 2)
        const start = Math.max(0, round(boundary - LIGHTNING_DURATION / 2))
        const end = round(start + LIGHTNING_DURATION)

        return {
          ...transition,
          fromClip,
          toClip,
          boundary,
          start,
          end,
        }
      })
      .filter(Boolean),
  )
}

function buildAtempoFilter(playbackRate) {
  const filters = []
  let remaining = playbackRate

  while (remaining > 2) {
    filters.push("atempo=2")
    remaining /= 2
  }

  while (remaining < 0.5) {
    filters.push("atempo=0.5")
    remaining /= 0.5
  }

  filters.push(`atempo=${round(remaining, 10000)}`)
  return filters.join(",")
}

function getOutputTarget(aspectRatio) {
  return TARGETS[aspectRatio] ?? TARGETS["16:9"]
}

function getExportDuration(clips, projectDuration) {
  if (Number.isFinite(projectDuration) && projectDuration > 0) {
    return round(projectDuration)
  }

  return round(Math.max(0, ...clips.map(({ clip }) => getClipEnd(clip))))
}

function getOverlayPositionExpression(clip, target) {
  const x = Math.round(numberOrFallback(clip.x, 0) * (target.width / target.previewWidth))
  const y = Math.round(numberOrFallback(clip.y, 0) * (target.height / target.previewHeight))

  return {
    x: `(W-w)/2${x >= 0 ? "+" : ""}${x}`,
    y: `(H-h)/2${y >= 0 ? "+" : ""}${y}`,
  }
}

function getScaledWidth(clip, target) {
  const previewWidthPercent = Math.max(1, numberOrFallback(clip.previewWidthPercent, 100))
  const scale = Math.max(0.01, numberOrFallback(clip.scale, 1))

  return Math.max(2, Math.round(target.width * (previewWidthPercent / 100) * scale))
}

function hasTitle(titleText) {
  return Boolean(String(titleText ?? "").trim())
}

function hasCaptions(captions) {
  return Array.isArray(captions) && captions.some((caption) =>
    String(caption?.text ?? "").trim() &&
    Number.isFinite(Number(caption?.start)) &&
    Number.isFinite(Number(caption?.end)) &&
    Number(caption.end) > Number(caption.start),
  )
}

function assTime(seconds) {
  const totalCentiseconds = Math.max(0, Math.round(seconds * 100))
  const centiseconds = totalCentiseconds % 100
  const totalSeconds = Math.floor(totalCentiseconds / 100)
  const s = totalSeconds % 60
  const totalMinutes = Math.floor(totalSeconds / 60)
  const m = totalMinutes % 60
  const h = Math.floor(totalMinutes / 60)

  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(centiseconds).padStart(2, "0")}`
}

function escapeAssText(text) {
  return String(text)
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n/g, "\\N")
    .replace(/{/g, "｛")
    .replace(/}/g, "｝")
}

function normalizeHexColor(value, fallback = "#ff0000") {
  const text = String(value ?? "").trim()
  const match = /^#?([0-9a-f]{6})$/i.exec(text)

  return match ? `#${match[1].toLowerCase()}` : fallback
}

function hexToAssColors(value, fallback = "#ff0000") {
  const hex = normalizeHexColor(value, fallback).slice(1)
  const rr = hex.slice(0, 2).toUpperCase()
  const gg = hex.slice(2, 4).toUpperCase()
  const bb = hex.slice(4, 6).toUpperCase()

  return {
    // ASS style color format: &HAABBGGRR
    style: `&H00${bb}${gg}${rr}`,

    // ASS override tag color format: &HBBGGRR&
    tag: `&H${bb}${gg}${rr}&`,
  }
}

function getTitlePosition(target, titleLayout = {}) {
  const x =
    Math.round(numberOrFallback(titleLayout.x, 0) * (target.width / target.previewWidth)) +
    TITLE_ASS_X_OFFSET
  const y =
    Math.round(numberOrFallback(titleLayout.y, 0) * (target.height / target.previewHeight)) +
    TITLE_ASS_Y_OFFSET

  return { x, y }
}

function getTitleTypingTimes(text) {
  const chars = [...String(text)]

  return chars.map((_, index) => {
    if (KEYPRESS_TIMESTAMPS_MS[index] !== undefined) {
      return KEYPRESS_TIMESTAMPS_MS[index] / 1000
    }

    const lastKnown = KEYPRESS_TIMESTAMPS_MS.at(-1) / 1000
    return round(lastKnown + (index - KEYPRESS_TIMESTAMPS_MS.length + 1) * 0.085, 10000)
  })
}

function getTitleFontSize(target, titleLayout = {}) {
  const fontScale = Math.max(0.1, numberOrFallback(titleLayout?.scale, 1))
  return Math.round(TITLE_PREVIEW_FONT_SIZE * fontScale * (target.height / target.previewHeight))
}

function getTitleLetterSpacing(target, titleLayout = {}) {
  const fontScale = Math.max(0.1, numberOrFallback(titleLayout?.scale, 1))
  return round(TITLE_PREVIEW_LETTER_SPACING * fontScale * (target.height / target.previewHeight), 100)
}

function getTitleHoldSeconds(value) {
  return Math.max(0, numberOrFallback(value, 1.5))
}

function getCaptionsPosition(target, captionsLayout = {}) {
  const x = Math.round(
    numberOrFallback(captionsLayout.x, target.previewWidth / 2) *
      (target.width / target.previewWidth),
  )
  const y = Math.round(
    numberOrFallback(captionsLayout.y, 470) *
      (target.height / target.previewHeight),
  )

  return { x, y }
}

function getCaptionsFontSize(target, captionsLayout = {}) {
  const fontScale = Math.max(0.1, numberOrFallback(captionsLayout?.scale, 1))
  return Math.round(CAPTIONS_PREVIEW_FONT_SIZE * fontScale * (target.height / target.previewHeight))
}

function getCaptionsLetterSpacing(target, captionsLayout = {}) {
  const fontScale = Math.max(0.1, numberOrFallback(captionsLayout?.scale, 1))
  return round(CAPTIONS_PREVIEW_LETTER_SPACING * fontScale * (target.height / target.previewHeight), 100)
}

function getCaptionsBoxWidth(target, captionsLayout = {}) {
  const fontScale = Math.max(0.1, numberOrFallback(captionsLayout?.scale, 1))

  return Math.round(
    CAPTIONS_PREVIEW_BOX_WIDTH *
      fontScale *
      (target.width / target.previewWidth),
  )
}

function assColorWithoutAlpha(color) {
  const match = String(color || "").match(/^&H([0-9A-Fa-f]{2})([0-9A-Fa-f]{6})$/)
  return match ? match[2].toUpperCase() : "FFFFFF"
}

function buildHighlightedCaptionText(words, currentWordIndex) {
  const primaryColor = assColorWithoutAlpha(CAPTIONS_ASS_PRIMARY_COLOR)
  const highlightColor = assColorWithoutAlpha(CAPTIONS_ASS_HIGHLIGHT_COLOR)

  return words
    .map((word, index) => {
      const escaped = escapeAssText(String(word.text ?? "").toUpperCase())

      if (index === currentWordIndex) {
        return `{\\1c&H${highlightColor}&}${escaped}{\\1c&H${primaryColor}&}`
      }

      return escaped
    })
    .join(" ")
}

function createCaptionAssEvents(captions) {
  const validCaptions = captions
    .filter((caption) => String(caption?.text ?? "").trim())
    .map((caption) => ({
      start: Math.max(0, Number(caption.start) || 0),
      end: Math.max(0, Number(caption.end) || 0),
      text: String(caption.text ?? ""),
      words: Array.isArray(caption.words) ? caption.words : [],
    }))
    .filter((caption) => caption.end > caption.start)
    .sort((a, b) => a.start - b.start)

  const events = []

  validCaptions.forEach((caption, captionIndex) => {
    const nextCaption = validCaptions[captionIndex + 1]
    const latestAllowedEnd = nextCaption
      ? Math.max(caption.start + 0.01, nextCaption.start - 0.001)
      : caption.end

    const words = caption.words
      .filter((word) => String(word?.text ?? "").trim())
      .map((word) => ({
        start: Math.max(caption.start, Number(word.start) || caption.start),
        end: Math.max(caption.start, Number(word.end) || caption.start),
        text: String(word.text ?? ""),
      }))
      .sort((a, b) => a.start - b.start)

    if (words.length === 0) {
      events.push({
        start: caption.start,
        end: Math.min(Math.max(caption.start + 0.01, caption.end), latestAllowedEnd),
        text: escapeAssText(caption.text.toUpperCase()),
      })
      return
    }

    words.forEach((word, wordIndex) => {
      const nextWord = words[wordIndex + 1]
      const start = Math.max(caption.start, word.start)
      let end = nextWord
        ? Math.max(start + 0.01, nextWord.start)
        : Math.max(start + 0.01, caption.end)

      end = Math.min(end, latestAllowedEnd)

      if (end <= start) return

      events.push({
        start,
        end,
        text: buildHighlightedCaptionText(words, wordIndex),
      })
    })
  })

  return events
}

function buildTitleAss({ titleText, titleColor, titleHoldSeconds, titleLayout, target }) {
  const rawText = String(titleText ?? "").trim().toUpperCase()
  const times = getTitleTypingTimes(rawText)
  const finalTypedTime = times.at(-1) ?? 0
  const disappearAt = round(finalTypedTime + getTitleHoldSeconds(titleHoldSeconds))
  const { x, y } = getTitlePosition(target, titleLayout)
  const fontSize = getTitleFontSize(target, titleLayout)
  const letterSpacing = getTitleLetterSpacing(target, titleLayout)
  const fillColor = hexToAssColors(titleColor, "#ff0000")

  const override =
    `{\\an8\\q2\\pos(${centeredX},${y})` +
    `\\fscx${TITLE_ASS_SCALE_X}` +
    `\\fscy${TITLE_ASS_SCALE_Y}` +
    `\\fsp${letterSpacing}` +
    `\\1c${fillColor.tag}` +
    `\\3c&H000000&` +
    `\\4c&H000000&` +
    `\\bord${TITLE_ASS_OUTLINE}` +
    `\\blur${TITLE_ASS_BLUR}` +
    `\\shad${TITLE_ASS_SHADOW}}`

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${target.width}
PlayResY: ${target.height}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Typewriter,${TITLE_FONT_NAME},${fontSize},${fillColor.style},${fillColor.style},${TITLE_ASS_OUTLINE_COLOR},${TITLE_ASS_BACK_COLOR},${TITLE_ASS_BOLD},0,0,0,100,100,0,0,1,${TITLE_ASS_OUTLINE},${TITLE_ASS_SHADOW},7,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`

  const chars = [...rawText]
  const lines = chars.map((_, index) => {
    const start = times[index] ?? 0
    const end = index + 1 < chars.length
      ? Math.max(times[index + 1], start + 0.01)
      : disappearAt
    const visibleText = escapeAssText(chars.slice(0, index + 1).join(""))

    return `Dialogue: 0,${assTime(start)},${assTime(end)},Typewriter,,0,0,0,,${override}${visibleText}`
  })

  return `${header}${lines.join("\n")}\n`
}

function buildTitleAssScript(assText) {
  return `cat > ${shellQuote(TITLE_ASS_PATH)} <<'EOF'\n${assText}EOF\n\n`
}

function buildAssScript(assPath, assText) {
  return `cat > ${shellQuote(assPath)} <<'EOF'\n${assText}EOF\n\n`
}

function buildCaptionsAssLegacy({ captions, captionsLayout, target }) {
  const { x, y } = getCaptionsPosition(target, captionsLayout)
  const fontSize = getCaptionsFontSize(target, captionsLayout)
  const letterSpacing = getCaptionsLetterSpacing(target, captionsLayout)
  const centeredX = x

  const override =
    `{\\an7\\q2\\pos(${x},${y})` +
    `\\fscx${CAPTIONS_ASS_SCALE_X}` +
    `\\fscy${CAPTIONS_ASS_SCALE_Y}` +
    `\\fsp${letterSpacing}` +
    `\\1c&HFFFFFF&` +
    `\\3c&H000000&` +
    `\\4c&H000000&` +
    `\\bord${CAPTIONS_ASS_OUTLINE}` +
    `\\blur${CAPTIONS_ASS_BLUR}` +
    `\\shad${CAPTIONS_ASS_SHADOW}}`

  const header = `[Script Info]
Title: Grouped Captions
ScriptType: v4.00+
WrapStyle: 2
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709
PlayResX: ${target.width}
PlayResY: ${target.height}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Captions,${TITLE_FONT_NAME},${fontSize},${CAPTIONS_ASS_PRIMARY_COLOR},${CAPTIONS_ASS_SECONDARY_COLOR},${CAPTIONS_ASS_OUTLINE_COLOR},${CAPTIONS_ASS_BACK_COLOR},${CAPTIONS_ASS_BOLD},0,0,0,100,100,0,0,1,${CAPTIONS_ASS_OUTLINE},${CAPTIONS_ASS_SHADOW},8,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`

  const lines = createCaptionAssEvents(captions).map((event) => {
    return `Dialogue: 1,${assTime(event.start)},${assTime(event.end)},Captions,,0,0,0,,${override}${event.text}`
  })

  return `${header}${lines.join("\n")}\n`
}

function buildCaptionsAss({ captions, captionsLayout, target }) {
  const x = Math.round(
    numberOrFallback(captionsLayout?.x, target.previewWidth / 2) *
      (target.width / target.previewWidth),
  )
  const y = Math.round(
    numberOrFallback(captionsLayout?.y, 470) *
      (target.height / target.previewHeight),
  )

  const fontSize = getCaptionsFontSize(target, captionsLayout)
  const letterSpacing = getCaptionsLetterSpacing(target, captionsLayout)

  /*
    IMPORTANT:
    captionsLayout.x is treated as the CENTER anchor.

    Browser:
      transform: translate(x, y) translateX(-50%)

    ASS/video:
      \an8 means top-center anchor, so \pos(x, y) is also center.
  */
  const override =
    `{\\an8\\q2\\pos(${x},${y})` +
    `\\fscx${CAPTIONS_ASS_SCALE_X}` +
    `\\fscy${CAPTIONS_ASS_SCALE_Y}` +
    `\\fsp${letterSpacing}` +
    `\\1c&HFFFFFF&` +
    `\\3c&H000000&` +
    `\\4c&H000000&` +
    `\\bord${CAPTIONS_ASS_OUTLINE}` +
    `\\blur${CAPTIONS_ASS_BLUR}` +
    `\\shad${CAPTIONS_ASS_SHADOW}}`

  const header = `[Script Info]
Title: Grouped Captions
ScriptType: v4.00+
WrapStyle: 2
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709
PlayResX: ${target.width}
PlayResY: ${target.height}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Captions,${TITLE_FONT_NAME},${fontSize},${CAPTIONS_ASS_PRIMARY_COLOR},${CAPTIONS_ASS_SECONDARY_COLOR},${CAPTIONS_ASS_OUTLINE_COLOR},${CAPTIONS_ASS_BACK_COLOR},${CAPTIONS_ASS_BOLD},0,0,0,100,100,0,0,1,${CAPTIONS_ASS_OUTLINE},${CAPTIONS_ASS_SHADOW},8,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`

  const lines = createCaptionAssEvents(captions).map((event) => {
    return `Dialogue: 1,${assTime(event.start)},${assTime(event.end)},Captions,,0,0,0,,${override}${event.text}`
  })

  return `${header}${lines.join("\n")}\n`
}

function appendClipInputs({ clips, inputArgs, filterParts, audioLabels, target }) {
  clips.forEach(({ clip }, index) => {
    const sourceStart = Math.max(0, numberOrFallback(clip.sourceStart, 0))
    const playbackRate = getPlaybackRate(clip)
    const inputDuration = Math.max(0.001, numberOrFallback(clip.duration, 0) * playbackRate)

    inputArgs.push(`-ss ${round(sourceStart)} -t ${round(inputDuration)} -i ${shellQuote(getInputPath(clip))}`)

    const clipStart = Math.max(0, numberOrFallback(clip.timelineStart, 0))
    const clipEnd = getClipEnd(clip)
    const scaledWidth = getScaledWidth(clip, target)
    const { x, y } = getOverlayPositionExpression(clip, target)
    const videoLabel = label("v", index)

    filterParts.push(
      `[${index}:v]setpts=(PTS-STARTPTS)/${round(playbackRate, 10000)}+${round(clipStart)}/TB,scale=w=${scaledWidth}:h=-2:flags=lanczos,setsar=1[${videoLabel}]`,
    )

    const audioLabel = label("a", index)
    const timelineDelayMs = Math.max(0, Math.round(clipStart * 1000))
    const atempo = playbackRate === 1 ? "" : `,${buildAtempoFilter(playbackRate)}`

    filterParts.push(
      `[${index}:a]asetpts=PTS-STARTPTS${atempo},atrim=duration=${round(clip.duration)},adelay=${timelineDelayMs}:all=1[${audioLabel}]`,
    )
    audioLabels.push(`[${audioLabel}]`)

    const previousBase = index === 0 ? "base_0" : label("base", index)
    const nextBase = index === clips.length - 1 ? "clips_vout" : label("base", index + 1)

    filterParts.push(
      `[${previousBase}][${videoLabel}]overlay=x='${x}':y='${y}':enable='between(t,${round(clipStart)},${round(clipEnd)})':eof_action=pass:shortest=0[${nextBase}]`,
    )
  })
}

function appendLightningTransitionInputs({ transitions, firstInputIndex, inputArgs, filterParts, target }) {
  let currentVideoLabel = "clips_vout"
  let inputIndex = firstInputIndex

  transitions.forEach((transition, transitionIndex) => {
    if (transition.transition !== "lightning") return

    const transitionVideoLabel = label("lightning", transitionIndex)
    const baseRgbLabel = label("base_rgb", transitionIndex)
    const transitionRgbLabel = label("lightning_rgb", transitionIndex)
    const nextVideoLabel = label("transition_vout", transitionIndex)
    const fadeOutStart = Math.max(transition.start, round(transition.end - LIGHTNING_FADE_DURATION))

    inputArgs.push(`-i ${shellQuote(LIGHTNING_ASSET_PATH)}`)

    filterParts.push(
      `[${inputIndex}:v]setpts=(PTS-STARTPTS)*${LIGHTNING_PTS_SCALE}+${round(transition.start)}/TB,scale=w=${target.width}:h=${target.height}:force_original_aspect_ratio=increase,crop=${target.width}:${target.height},setsar=1,fade=t=in:st=${round(transition.start)}:d=${LIGHTNING_FADE_DURATION},fade=t=out:st=${round(fadeOutStart)}:d=${LIGHTNING_FADE_DURATION}[${transitionVideoLabel}]`,
    )
    filterParts.push(`[${currentVideoLabel}]format=gbrp[${baseRgbLabel}]`)
    filterParts.push(`[${transitionVideoLabel}]format=gbrp[${transitionRgbLabel}]`)
    filterParts.push(
      `[${baseRgbLabel}][${transitionRgbLabel}]blend=all_mode=screen:all_opacity=1:enable='between(t,${round(transition.start)},${round(transition.end)})',format=yuv420p[${nextVideoLabel}]`,
    )

    currentVideoLabel = nextVideoLabel
    inputIndex += 1
  })

  return {
    nextInputIndex: inputIndex,
    videoLabel: currentVideoLabel,
  }
}

function appendClickTransitionInputs({ transitions, firstInputIndex, inputArgs, filterParts, audioLabels }) {
  let inputIndex = firstInputIndex

  transitions.forEach((transition, transitionIndex) => {
    if (transition.audio !== "click") return

    const audioLabel = label("click", transitionIndex)
    const timelineDelayMs = Math.max(0, Math.round(transition.start * 1000))

    inputArgs.push(`-i ${shellQuote(CLICK_ASSET_PATH)}`)
    filterParts.push(
      `[${inputIndex}:a]asetpts=PTS-STARTPTS,adelay=${timelineDelayMs}:all=1[${audioLabel}]`,
    )
    audioLabels.push(`[${audioLabel}]`)
    inputIndex += 1
  })

  return inputIndex
}

function appendTitleInputs({ titleText, firstInputIndex, inputArgs, filterParts, audioLabels, videoLabel }) {
  if (!hasTitle(titleText)) {
    return {
      nextInputIndex: firstInputIndex,
      videoLabel,
    }
  }

  const inputIndex = firstInputIndex
  const typingTimes = getTitleTypingTimes(titleText)
  const typingAudioEnd = round((typingTimes.at(-1) ?? 0) + 0.3)
  const audioLabel = "typewriter_audio"
  const titledVideoLabel = "title_vout"

  inputArgs.push(`-i ${shellQuote(TYPEWRITER_AUDIO_PATH)}`)
  filterParts.push(`[${videoLabel}]ass=${TITLE_ASS_PATH}:fontsdir=${TITLE_FONTS_DIR}[${titledVideoLabel}]`)
  filterParts.push(
    `[${inputIndex}:a]atrim=0:${typingAudioEnd},asetpts=PTS-STARTPTS,volume=1[${audioLabel}]`,
  )
  audioLabels.push(`[${audioLabel}]`)

  return {
    nextInputIndex: inputIndex + 1,
    videoLabel: titledVideoLabel,
  }
}

function appendCaptionsFilter({ captions, filterParts, videoLabel }) {
  if (!hasCaptions(captions)) {
    return { videoLabel }
  }

  const captionedVideoLabel = "with_captions_v"
  filterParts.push(
    `[${videoLabel}]ass=${CAPTIONS_ASS_PATH}:fontsdir=${TITLE_FONTS_DIR}[${captionedVideoLabel}]`,
  )

  return {
    videoLabel: captionedVideoLabel,
  }
}

function appendAudioMix({ audioLabels, filterParts, outputDuration }) {
  if (audioLabels.length > 1) {
    filterParts.push(
      `${audioLabels.join("")}amix=inputs=${audioLabels.length}:duration=longest:normalize=0,atrim=duration=${outputDuration},asetpts=PTS-STARTPTS[aout]`,
    )
    return true
  }

  if (audioLabels.length === 1) {
    filterParts.push(
      `${audioLabels[0]}atrim=duration=${outputDuration},asetpts=PTS-STARTPTS[aout]`,
    )
    return true
  }

  return false
}

export function generateFfmpegExportCommand({
  tracks,
  aspectRatio = "16:9",
  duration,
  outputPath,
  titleText = "",
  titleColor = "#ff0000",
  titleHoldSeconds = 1.5,
  titleLayout = { x: 260, y: 360, scale: 1 },
  captions = [],
  captionsLayout = { x: 520, y: 470, scale: 1 },
} = {}) {
  const clips = flattenVideoClips(tracks ?? [])

  if (clips.length === 0) return ""

  const target = getOutputTarget(aspectRatio)
  const outputDuration = getExportDuration(clips, duration)
  const finalOutputPath = outputPath || `export_${aspectRatio.replace(":", "x")}.mp4`
  const transitions = findSelectedTransitions(tracks ?? [], clips)
  const shouldRenderTitle = hasTitle(titleText)
  const shouldRenderCaptions = hasCaptions(captions)

  const inputArgs = []
  const filterParts = [
    `color=c=black:s=${target.width}x${target.height}:r=${DEFAULT_FPS}:d=${outputDuration}[base_0]`,
  ]
  const audioLabels = []

  appendClipInputs({
    clips,
    inputArgs,
    filterParts,
    audioLabels,
    target,
  })

  let nextInputIndex = clips.length
  const lightningResult = appendLightningTransitionInputs({
    transitions,
    firstInputIndex: nextInputIndex,
    inputArgs,
    filterParts,
    target,
  })

  nextInputIndex = lightningResult.nextInputIndex
  nextInputIndex = appendClickTransitionInputs({
    transitions,
    firstInputIndex: nextInputIndex,
    inputArgs,
    filterParts,
    audioLabels,
  })

  const titleResult = appendTitleInputs({
    titleText,
    titleColor,
    firstInputIndex: nextInputIndex,
    inputArgs,
    filterParts,
    audioLabels,
    videoLabel: lightningResult.videoLabel,
  })

  const captionsResult = appendCaptionsFilter({
    captions,
    filterParts,
    videoLabel: titleResult.videoLabel,
  })

  const hasAudio = appendAudioMix({
    audioLabels,
    filterParts,
    outputDuration,
  })

  const ffmpegCommand = [
    "ffmpeg \\",
    ...inputArgs.map((arg) => `  ${arg} \\`),
    `  -filter_complex ${shellQuote(filterParts.join("; "))} \\`,
    `  -map "[${captionsResult.videoLabel}]" \\`,
    ...(hasAudio ? ["  -map \"[aout]\" \\"] : []),
    "  -c:v libx264 -crf 18 -preset slow -pix_fmt yuv420p \\",
    ...(hasAudio ? ["  -c:a aac -b:a 192k \\"] : []),
    "  -movflags +faststart -shortest -y \\",
    `  ${shellQuote(finalOutputPath)}`,
  ].join("\n")

  const setupScripts = []
  const cleanupCommands = []

  if (shouldRenderTitle) {
    const titleAssText = buildTitleAss({
      titleText,
      titleColor,
      titleHoldSeconds,
      titleLayout,
      target,
    })

    setupScripts.push(buildAssScript(TITLE_ASS_PATH, titleAssText))
    cleanupCommands.push(`rm -f ${shellQuote(TITLE_ASS_PATH)}`)
  }

  if (shouldRenderCaptions) {
    const captionsAssText = buildCaptionsAss({
      captions,
      captionsLayout,
      target,
    })

    setupScripts.push(buildAssScript(CAPTIONS_ASS_PATH, captionsAssText))
    cleanupCommands.push(`rm -f ${shellQuote(CAPTIONS_ASS_PATH)}`)
  }

  if (setupScripts.length === 0) {
    return ffmpegCommand
  }

  return `${setupScripts.join("")}${ffmpegCommand}\n\n${cleanupCommands.join("\n")}`
}
