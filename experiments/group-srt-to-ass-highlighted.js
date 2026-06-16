#!/usr/bin/env node

const fs = require("fs/promises")

const DEFAULT_CONFIG = {
  maxWords: 5,
  maxChars: 42,
  maxGapSeconds: 0.35,
  maxDurationSeconds: 2.2,
  minDurationSeconds: 0.7,
  minGapBetweenSubtitlesSeconds: 0.05,
  breakAfterSentencePunctuation: true,

  fontName: "Arial",
  fontSize: 64,
  bold: true,
  marginV: 120,
  outline: 4,
  shadow: 1,

  highlightCurrentWord: true,
  primaryColor: "&H00FFFFFF", // white, ASS format: &HAABBGGRR
  highlightColor: "&H0000FFFF", // yellow, ASS format: &HAABBGGRR
  outlineColor: "&H00000000", // black
  shadowColor: "&H80000000", // semi-transparent black

  playResX: 1920,
  playResY: 1080,
}

function parseArgs(argv) {
  const args = argv.slice(2)

  const input = args[0]
  const output = args[1]

  const config = { ...DEFAULT_CONFIG }

  for (const arg of args.slice(2)) {
    const match = arg.match(/^--([^=]+)=(.+)$/)
    if (!match) continue

    const key = match[1]
    const value = match[2]

    if (key === "max-words") config.maxWords = Number(value)
    if (key === "max-chars") config.maxChars = Number(value)
    if (key === "max-gap") config.maxGapSeconds = Number(value)
    if (key === "max-duration") config.maxDurationSeconds = Number(value)
    if (key === "min-duration") config.minDurationSeconds = Number(value)
    if (key === "min-gap") config.minGapBetweenSubtitlesSeconds = Number(value)

    if (key === "break-after-punctuation") {
      config.breakAfterSentencePunctuation = value !== "false"
    }

    if (key === "font") config.fontName = value
    if (key === "font-size") config.fontSize = Number(value)
    if (key === "bold") config.bold = value !== "false"
    if (key === "margin-v") config.marginV = Number(value)
    if (key === "outline") config.outline = Number(value)
    if (key === "shadow") config.shadow = Number(value)

    if (key === "highlight-current") {
      config.highlightCurrentWord = value !== "false"
    }

    if (key === "primary-color") config.primaryColor = value
    if (key === "highlight-color") config.highlightColor = value
    if (key === "outline-color") config.outlineColor = value
    if (key === "shadow-color") config.shadowColor = value

    if (key === "play-res-x") config.playResX = Number(value)
    if (key === "play-res-y") config.playResY = Number(value)
  }

  return { input, output, config }
}

function parseTimeToMs(time) {
  const match = time.match(/^(\d{1,3}):(\d{2}):(\d{2}),(\d{3})$/)

  if (!match) {
    throw new Error(`Invalid SRT timestamp: ${time}`)
  }

  const hours = Number(match[1])
  const minutes = Number(match[2])
  const seconds = Number(match[3])
  const ms = Number(match[4])

  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + ms
}

function formatMsToAssTime(totalMs) {
  totalMs = Math.max(0, Math.round(totalMs))

  const centiseconds = Math.floor((totalMs % 1000) / 10)
  const totalSeconds = Math.floor(totalMs / 1000)
  const seconds = totalSeconds % 60
  const totalMinutes = Math.floor(totalSeconds / 60)
  const minutes = totalMinutes % 60
  const hours = Math.floor(totalMinutes / 60)

  return (
    String(hours) +
    ":" +
    String(minutes).padStart(2, "0") +
    ":" +
    String(seconds).padStart(2, "0") +
    "." +
    String(centiseconds).padStart(2, "0")
  )
}

function parseSrt(srtText) {
  const normalized = srtText.replace(/\r\n/g, "\n").replace(/\r/g, "\n")
  const blocks = normalized.split(/\n\s*\n/g)

  const entries = []

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)

    if (lines.length < 2) continue

    const timeLineIndex = lines.findIndex((line) => line.includes("-->"))

    if (timeLineIndex === -1) continue

    const timeLine = lines[timeLineIndex]
    const timeMatch = timeLine.match(
      /(\d{1,3}:\d{2}:\d{2},\d{3})\s*-->\s*(\d{1,3}:\d{2}:\d{2},\d{3})/,
    )

    if (!timeMatch) continue

    const startMs = parseTimeToMs(timeMatch[1])
    const endMs = parseTimeToMs(timeMatch[2])

    const textLines = lines.slice(timeLineIndex + 1)
    const text = textLines.join(" ").trim()

    if (!text) continue

    entries.push({
      startMs,
      endMs,
      text,
    })
  }

  entries.sort((a, b) => a.startMs - b.startMs)

  return entries
}

function endsWithSentencePunctuation(text) {
  return /[.!?…]["')\]]?$/.test(text.trim())
}

function getGroupText(group) {
  return group.map((word) => word.text).join(" ")
}

function shouldBreakBeforeAddingWord(group, nextWord, config) {
  if (group.length === 0) return false

  const firstWord = group[0]
  const previousWord = group[group.length - 1]

  const currentText = getGroupText(group)
  const candidateText = currentText + " " + nextWord.text

  const gapMs = nextWord.startMs - previousWord.endMs
  const candidateDurationMs = nextWord.endMs - firstWord.startMs

  const maxGapMs = config.maxGapSeconds * 1000
  const maxDurationMs = config.maxDurationSeconds * 1000

  if (
    config.breakAfterSentencePunctuation &&
    endsWithSentencePunctuation(previousWord.text)
  ) {
    return true
  }

  if (gapMs > maxGapMs) {
    return true
  }

  if (candidateText.length > config.maxChars) {
    return true
  }

  if (group.length >= config.maxWords) {
    return true
  }

  if (candidateDurationMs > maxDurationMs) {
    return true
  }

  return false
}

function groupWords(words, config) {
  const groups = []
  let currentGroup = []

  for (const word of words) {
    if (currentGroup.length === 0) {
      currentGroup.push(word)
      continue
    }

    if (shouldBreakBeforeAddingWord(currentGroup, word, config)) {
      groups.push(currentGroup)
      currentGroup = [word]
    } else {
      currentGroup.push(word)
    }
  }

  if (currentGroup.length > 0) {
    groups.push(currentGroup)
  }

  return groups.map((group) => {
    const first = group[0]
    const last = group[group.length - 1]

    return {
      startMs: first.startMs,
      endMs: last.endMs,
      naturalEndMs: last.endMs,
      text: getGroupText(group),
      words: group,
    }
  })
}

function adjustMinimumDurations(groups, config) {
  const minDurationMs = config.minDurationSeconds * 1000
  const minGapMs = config.minGapBetweenSubtitlesSeconds * 1000

  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]
    const nextGroup = groups[i + 1]

    let desiredEndMs = Math.max(group.endMs, group.startMs + minDurationMs)

    if (nextGroup) {
      const latestAllowedEndMs = nextGroup.startMs - minGapMs

      if (latestAllowedEndMs > group.startMs) {
        desiredEndMs = Math.min(desiredEndMs, latestAllowedEndMs)
      }
    }

    group.endMs = Math.max(group.startMs + 1, desiredEndMs)
  }

  return groups
}

function escapeAssText(text) {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\r?\n/g, " ")
    .trim()
}

function assColorWithoutAlpha(color) {
  const match = color.match(/^&H([0-9A-Fa-f]{2})([0-9A-Fa-f]{6})$/)

  if (!match) {
    return "FFFFFF"
  }

  return match[2].toUpperCase()
}

function buildHighlightedLine(words, currentWordIndex, config) {
  if (!config.highlightCurrentWord) {
    return words.map((word) => escapeAssText(word.text)).join(" ")
  }

  const primaryColor = assColorWithoutAlpha(config.primaryColor)
  const highlightColor = assColorWithoutAlpha(config.highlightColor)

  return words
    .map((word, index) => {
      const escaped = escapeAssText(word.text)

      if (index === currentWordIndex) {
        return `{\\1c&H${highlightColor}&}${escaped}{\\1c&H${primaryColor}&}`
      }

      return escaped
    })
    .join(" ")
}

function createRollingEvents(groups, config) {
  const events = []

  for (const group of groups) {
    for (let i = 0; i < group.words.length; i++) {
      const word = group.words[i]
      const nextWord = group.words[i + 1]

      const startMs = word.startMs
      const endMs = nextWord ? nextWord.startMs : group.endMs

      if (endMs <= startMs) continue

      events.push({
        startMs,
        endMs,
        text: buildHighlightedLine(group.words, i, config),
      })
    }
  }

  return events
}

function writeAss(groups, config) {
  const events = createRollingEvents(groups, config)

  const boldValue = config.bold ? -1 : 0

  const header = `[Script Info]
Title: Highlighted Word Subtitles
ScriptType: v4.00+
WrapStyle: 2
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709
PlayResX: ${config.playResX}
PlayResY: ${config.playResY}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${config.fontName},${config.fontSize},${config.primaryColor},${config.highlightColor},${config.outlineColor},${config.shadowColor},${boldValue},0,0,0,100,100,0,0,1,${config.outline},${config.shadow},2,80,80,${config.marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`

  const eventLines = events.map((event) => {
    return [
      "Dialogue: 0",
      formatMsToAssTime(event.startMs),
      formatMsToAssTime(event.endMs),
      "Default",
      "",
      "0",
      "0",
      "0",
      "",
      event.text,
    ].join(",")
  })

  return header + "\n" + eventLines.join("\n") + "\n"
}

async function main() {
  const { input, output, config } = parseArgs(process.argv)

  if (!input || !output) {
    console.error(`
Usage:
  node group-srt.js input.srt output.ass

Options:
  --max-words=5
  --max-chars=42
  --max-gap=0.35
  --max-duration=2.2
  --min-duration=0.7
  --min-gap=0.05
  --break-after-punctuation=true

ASS styling:
  --font=Arial
  --font-size=64
  --bold=true
  --margin-v=120
  --outline=4
  --shadow=1
  --highlight-current=true
  --primary-color=&H00FFFFFF
  --highlight-color=&H0000FFFF
  --outline-color=&H00000000
  --shadow-color=&H80000000
  --play-res-x=1920
  --play-res-y=1080

Example:
  node group-srt.js words.srt highlighted.ass --max-words=5 --max-chars=38 --max-gap=0.35
`)
    process.exit(1)
  }

  const srtText = await fs.readFile(input, "utf8")

  const words = parseSrt(srtText)

  if (words.length === 0) {
    throw new Error("No valid SRT word entries found.")
  }

  let groups = groupWords(words, config)
  groups = adjustMinimumDurations(groups, config)

  const outputAss = writeAss(groups, config)

  await fs.writeFile(output, outputAss, "utf8")

  const rollingEvents = createRollingEvents(groups, config)

  console.log(`Done.`)
  console.log(`Input words: ${words.length}`)
  console.log(`Subtitle groups: ${groups.length}`)
  console.log(`Highlighted ASS events: ${rollingEvents.length}`)
  console.log(`Saved to: ${output}`)
}

main().catch((error) => {
  console.error("Error:", error.message)
  process.exit(1)
})
