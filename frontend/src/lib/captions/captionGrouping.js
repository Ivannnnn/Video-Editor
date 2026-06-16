export const DEFAULT_CAPTION_GROUPING = {
  maxChars: 42,

  // Keep these configured in the file, like the working experiment.
  maxGapSeconds: 0.35,
  maxDurationSeconds: 2.2,
  minDurationSeconds: 0.7,
  minGapBetweenSubtitlesSeconds: 0.05,
  breakAfterSentencePunctuation: true,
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

export function parseSrt(srtText) {
  const normalized = String(srtText ?? "").replace(/\r\n/g, "\n").replace(/\r/g, "\n")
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
    const text = lines.slice(timeLineIndex + 1).join(" ").trim()

    if (!text) continue

    entries.push({ startMs, endMs, text })
  }

  entries.sort((a, b) => a.startMs - b.startMs)
  return entries
}

function endsWithSentencePunctuation(text) {
  return /[.!?…]["')\]]?$/.test(String(text ?? "").trim())
}

function getGroupText(group) {
  return group.map((word) => word.text).join(" ")
}

function shouldBreakBeforeAddingWord(group, nextWord, config) {
  if (group.length === 0) return false

  const firstWord = group[0]
  const previousWord = group[group.length - 1]
  const currentText = getGroupText(group)
  const candidateText = `${currentText} ${nextWord.text}`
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

  if (gapMs > maxGapMs) return true
  if (candidateText.length > config.maxChars) return true
  if (candidateDurationMs > maxDurationMs) return true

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

  if (currentGroup.length > 0) groups.push(currentGroup)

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

  for (let i = 0; i < groups.length; i += 1) {
    const group = groups[i]
    const nextGroup = groups[i + 1]
    let desiredEndMs = Math.max(group.endMs, group.startMs + minDurationMs)

    if (nextGroup) {
      const latestAllowedEndMs = nextGroup.startMs - minGapMs

      if (latestAllowedEndMs > group.startMs) {
        desiredEndMs = Math.min(desiredEndMs, latestAllowedEndMs)
      } else {
        desiredEndMs = Math.min(desiredEndMs, nextGroup.startMs)
      }
    }

    group.endMs = Math.max(group.startMs + 1, desiredEndMs)
  }

  return groups
}

function toSecondsGroup(group) {
  return {
    start: group.startMs / 1000,
    end: group.endMs / 1000,
    naturalEnd: group.naturalEndMs / 1000,
    text: group.text,
    words: group.words.map((word) => ({
      start: word.startMs / 1000,
      end: word.endMs / 1000,
      text: word.text,
    })),
  }
}

function normalizeGroupingConfig(config = {}) {
  return {
    ...DEFAULT_CAPTION_GROUPING,
    ...config,
    maxChars: Math.max(
      1,
      Math.round(Number(config.maxChars ?? DEFAULT_CAPTION_GROUPING.maxChars)),
    ),
  }
}

export function groupCaptionWords(words, config = {}) {
  const finalConfig = normalizeGroupingConfig(config)
  return adjustMinimumDurations(groupWords(words, finalConfig), finalConfig)
}

export function buildCaptionGroupsFromSrt(srtText, config = {}) {
  const text = String(srtText ?? "").trim()
  if (!text) return []

  try {
    const finalConfig = normalizeGroupingConfig(config)
    let groups = groupWords(parseSrt(text), finalConfig)
    groups = adjustMinimumDurations(groups, finalConfig)

    return groups.map(toSecondsGroup)
  } catch {
    return []
  }
}