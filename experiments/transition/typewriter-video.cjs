#!/usr/bin/env node

const fs = require("node:fs/promises")
const path = require("node:path")
const { spawn } = require("node:child_process")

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

const DEFAULT_ASS_HEADER = `[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Typewriter,ERODED PERSONAL USE,116,&H00FFFFFF,&H000000FF,&HAA000000,&H80000000,1,0,0,0,100,100,0,0,1,3,1,7,60,60,60,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`

function parseArgs(argv) {
  const args = {}

  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i]

    if (!arg.startsWith("--")) {
      continue
    }

    const key = arg.slice(2)
    const next = argv[i + 1]

    if (!next || next.startsWith("--")) {
      args[key] = true
    } else {
      args[key] = next
      i++
    }
  }

  return args
}

function usage() {
  console.log(`
Usage:

  node typewriter-video.cjs \\
    --video input.mp4 \\
    --audio typewriter.mp3 \\
    --text "Mordkomplott an dem Deutschen Volk" \\
    --x 140 \\
    --y 160 \\
    --scale 1 \\
    --out output.mp4

Required:

  --video input.mp4         Input video
  --text "..."              Text to type

Optional:

  --text-file text.txt      Read text from file instead
  --audio typewriter.mp3    Mix this typing audio into the original video audio
  --x 140                   Text X position
  --y 160                   Text Y position
  --scale 1                 Text scale: 1 = normal, 0.5 = half, 2 = double
  --out output.mp4          Output video, written to current dir
  --template typewriter.ass Reuse style/header from existing ASS file
  --fonts-dir ./fonts       Folder containing the typewriter font
  --hold 2                  Seconds to keep final text visible
  --typing-volume 1         Volume of the typing audio
  --typing-tail 0.3         Keep typing audio this long after final keypress
  --crf 18                  Video quality, lower = better/larger
  --preset medium           FFmpeg x264 preset
  --keep-ass                Keep generated ASS file
`)
}

function assTime(seconds) {
  const totalCentiseconds = Math.max(0, Math.round(seconds * 100))

  const cs = totalCentiseconds % 100
  const totalSeconds = Math.floor(totalCentiseconds / 100)

  const s = totalSeconds % 60
  const totalMinutes = Math.floor(totalSeconds / 60)

  const m = totalMinutes % 60
  const h = Math.floor(totalMinutes / 60)

  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`
}

function escapeAssText(text) {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n/g, "\\N")
    .replace(/{/g, "｛")
    .replace(/}/g, "｝")
}

function getHeaderFromTemplate(templateText) {
  const eventsIndex = templateText.indexOf("[Events]")

  if (eventsIndex === -1) {
    return DEFAULT_ASS_HEADER
  }

  const beforeEvents = templateText.slice(0, eventsIndex)
  const afterEvents = templateText.slice(eventsIndex)

  const formatMatch = afterEvents.match(/\[Events\][\s\S]*?^Format:.*$/m)

  if (!formatMatch) {
    return DEFAULT_ASS_HEADER
  }

  return `${beforeEvents}${formatMatch[0]}\n`
}

function escapeFfmpegFilterPath(filePath) {
  return filePath
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/,/g, "\\,")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
    .replace(/ /g, "\\ ")
}

async function readStdin() {
  return new Promise((resolve, reject) => {
    let data = ""

    process.stdin.setEncoding("utf8")

    process.stdin.on("data", (chunk) => {
      data += chunk
    })

    process.stdin.on("end", () => {
      resolve(data)
    })

    process.stdin.on("error", reject)
  })
}

function runCommand(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
    })

    child.on("error", reject)

    child.on("close", (code) => {
      if (code === 0) {
        resolve()
      } else {
        reject(new Error(`${command} exited with code ${code}`))
      }
    })
  })
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath)
    return true
  } catch {
    return false
  }
}

async function buildAss({ text, x, y, scale, holdSeconds, templatePath }) {
  const chars = [...text]
  const times = KEYPRESS_TIMESTAMPS_MS.map((ms) => ms / 1000)

  if (chars.length > times.length) {
    throw new Error(
      [
        "",
        "Not enough hardcoded keypress timestamps for the text.",
        `Text characters:      ${chars.length}`,
        `Keypress timestamps:  ${times.length}`,
        "",
        "Shorten the text or add more timestamps to KEYPRESS_TIMESTAMPS_MS.",
      ].join("\n"),
    )
  }

  if (times.length > chars.length) {
    console.warn(
      `Warning: ${times.length - chars.length} extra keypress timestamps will be ignored.`,
    )
  }

  let header = DEFAULT_ASS_HEADER

  if (templatePath && (await fileExists(templatePath))) {
    const templateText = await fs.readFile(templatePath, "utf8")
    header = getHeaderFromTemplate(templateText)
  }

  const scalePercent = Math.round(scale * 100)
  const override = `{\\an7\\pos(${x},${y})\\fscx${scalePercent}\\fscy${scalePercent}}`

  const lines = []

  for (let i = 0; i < chars.length; i++) {
    const start = times[i]
    const end =
      i + 1 < chars.length
        ? Math.max(times[i + 1], start + 0.01)
        : start + holdSeconds

    const visibleText = escapeAssText(chars.slice(0, i + 1).join(""))

    lines.push(
      `Dialogue: 0,${assTime(start)},${assTime(end)},Typewriter,,0,0,0,,${override}${visibleText}`,
    )
  }

  return header + lines.join("\n") + "\n"
}

async function main() {
  const args = parseArgs(process.argv)

  if (args.help || args.h) {
    usage()
    process.exit(0)
  }

  if (!args.video) {
    console.error("Missing required argument: --video input.mp4")
    usage()
    process.exit(1)
  }

  let text = ""

  if (args["text-file"]) {
    text = await fs.readFile(args["text-file"], "utf8")
  } else if (args.text) {
    text = args.text
  } else if (!process.stdin.isTTY) {
    text = await readStdin()
  } else {
    console.error("Missing text. Use --text or --text-file.")
    usage()
    process.exit(1)
  }

  text = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n")

  if (!text.trim()) {
    console.error("Text is empty.")
    process.exit(1)
  }

  const cwd = process.cwd()

  const videoPath = path.resolve(cwd, args.video)
  const audioPath = args.audio ? path.resolve(cwd, args.audio) : null
  const outPath = path.resolve(cwd, args.out || "typewriter-output.mp4")
  const assPath = path.resolve(cwd, `.typewriter-effect-${process.pid}.ass`)

  const templatePath = args.template ? path.resolve(cwd, args.template) : null

  const fontsDir = args["fonts-dir"]
    ? path.resolve(cwd, args["fonts-dir"])
    : null

  const x = Number(args.x ?? 140)
  const y = Number(args.y ?? 160)
  const scale = Number(args.scale ?? 1)
  const holdSeconds = Number(args.hold ?? 2)
  const typingVolume = Number(args["typing-volume"] ?? 1)
  const typingTailSeconds = Number(args["typing-tail"] ?? 0.3)
  const crf = String(args.crf ?? "18")
  const preset = String(args.preset ?? "medium")

  const typedCharacterCount = [...text].length

  if (typedCharacterCount > KEYPRESS_TIMESTAMPS_MS.length) {
    throw new Error(
      [
        "",
        "Not enough hardcoded keypress timestamps for the text.",
        `Text characters:      ${typedCharacterCount}`,
        `Keypress timestamps:  ${KEYPRESS_TIMESTAMPS_MS.length}`,
        "",
        "Shorten the text or add more timestamps to KEYPRESS_TIMESTAMPS_MS.",
      ].join("\n"),
    )
  }

  const lastTypedMs = KEYPRESS_TIMESTAMPS_MS[typedCharacterCount - 1]
  const typingAudioEndSeconds = lastTypedMs / 1000 + typingTailSeconds

  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new Error("--x and --y must be numbers.")
  }

  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error("--scale must be a positive number. Example: --scale 1")
  }

  if (!Number.isFinite(typingVolume) || typingVolume < 0) {
    throw new Error(
      "--typing-volume must be a positive number. Example: --typing-volume 0.7",
    )
  }

  if (!Number.isFinite(typingTailSeconds) || typingTailSeconds < 0) {
    throw new Error(
      "--typing-tail must be a positive number. Example: --typing-tail 0.3",
    )
  }

  if (!(await fileExists(videoPath))) {
    throw new Error(`Video file not found: ${videoPath}`)
  }

  if (audioPath && !(await fileExists(audioPath))) {
    throw new Error(`Audio file not found: ${audioPath}`)
  }

  const assText = await buildAss({
    text,
    x,
    y,
    scale,
    holdSeconds,
    templatePath,
  })

  await fs.writeFile(assPath, assText, "utf8")

  const escapedAssPath = escapeFfmpegFilterPath(assPath)

  let vf = `ass=${escapedAssPath}`

  if (fontsDir) {
    vf += `:fontsdir=${escapeFfmpegFilterPath(fontsDir)}`
  }

  const ffmpegArgs = ["-y", "-i", videoPath]

  if (audioPath) {
    ffmpegArgs.push("-i", audioPath)

    const filterComplex = [
      `[0:v]${vf}[v]`,
      `[1:a]atrim=0:${typingAudioEndSeconds.toFixed(3)},asetpts=PTS-STARTPTS,volume=${typingVolume}[typing]`,
      `[0:a][typing]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a]`,
    ].join(";")

    ffmpegArgs.push(
      "-filter_complex",
      filterComplex,
      "-map",
      "[v]",
      "-map",
      "[a]",
      "-c:v",
      "libx264",
      "-crf",
      crf,
      "-preset",
      preset,
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      outPath,
    )
  } else {
    ffmpegArgs.push(
      "-vf",
      vf,
      "-map",
      "0:v:0",
      "-map",
      "0:a?",
      "-c:v",
      "libx264",
      "-crf",
      crf,
      "-preset",
      preset,
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "copy",
      outPath,
    )
  }

  console.log("")
  console.log(`Input video:       ${videoPath}`)

  if (audioPath) {
    console.log(`Typing audio:      ${audioPath}`)
    console.log(`Typing audio ends: ${typingAudioEndSeconds.toFixed(3)}s`)
    console.log(`Typing volume:     ${typingVolume}`)
  }

  console.log(`Temp ASS:          ${assPath}`)
  console.log(`Output:            ${outPath}`)
  console.log("")

  try {
    await runCommand("ffmpeg", ffmpegArgs)
  } finally {
    if (!args["keep-ass"]) {
      await fs.rm(assPath, { force: true })
    }
  }

  console.log("")
  console.log(`Done: ${outPath}`)
}

main().catch((err) => {
  console.error("")
  console.error(err.message || err)
  process.exit(1)
})
