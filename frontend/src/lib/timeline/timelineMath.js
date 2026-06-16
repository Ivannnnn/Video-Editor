export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

export function roundTime(value, precision = 1000) {
  return Math.round(value * precision) / precision
}

export function timeToPx(time, zoom) {
  return roundTime(time * zoom, 100000)
}

export function pxToTime(px, zoom) {
  if (zoom <= 0) return 0
  return roundTime(px / zoom, 100000)
}

export function snapTime(time, enabled, interval = 0.1) {
  if (!enabled || interval <= 0) return roundTime(time)
  return roundTime(Math.round(time / interval) * interval)
}

export function formatTime(totalSeconds) {
  const safeSeconds = Math.max(0, totalSeconds)
  const minutes = Math.floor(safeSeconds / 60)
  const seconds = Math.floor(safeSeconds % 60)
  const centiseconds = Math.floor((safeSeconds % 1) * 100)

  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(centiseconds).padStart(2, "0")}`
}

export function formatWholeTime(totalSeconds) {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(safeSeconds / 60)
  const seconds = safeSeconds % 60

  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
}

export function isClipAtTime(clip, time) {
  return (
    time >= clip.timelineStart &&
    time < clip.timelineStart + clip.duration
  )
}