export const DEFAULT_PREVIEW_LAYOUT = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  opacity: 1,
  playbackRate: 1,
  previewWidthPercent: 100,
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

export function roundTime(value, precision = 1000) {
  return Math.round(value * precision) / precision
}

export function numberOrFallback(value, fallback) {
  return Number.isFinite(value) ? value : fallback
}

export function clipEnd(clip) {
  return roundTime((clip.timelineStart ?? 0) + (clip.duration ?? 0))
}

export function getClipPlaybackRate(clip) {
  const playbackRate = Number(clip.playbackRate)
  return Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1
}

export function getVideoSrc(clip) {
  return clip.sourceUrl || clip.objectUrl || clip.blobUrl || clip.streamUrl || clip.src || ""
}

export function isClipAtTime(clip, timelineTime) {
  return (
    timelineTime >= (clip.timelineStart ?? 0) &&
    timelineTime < clipEnd(clip)
  )
}

export function getMappedSourceTime(clip, timelineTime) {
  const timelineStart = numberOrFallback(clip.timelineStart, 0)
  const duration = Math.max(0, numberOrFallback(clip.duration, 0))
  const sourceStart = Math.max(0, numberOrFallback(clip.sourceStart, 0))
  const playbackRate = getClipPlaybackRate(clip)

  let localTimelineTime = 0

  if (timelineTime <= timelineStart) {
    localTimelineTime = 0
  } else if (timelineTime >= timelineStart + duration) {
    localTimelineTime = duration
  } else {
    localTimelineTime = timelineTime - timelineStart
  }

  const mappedTime = sourceStart + localTimelineTime * playbackRate

  if (Number.isFinite(clip.sourceDuration)) {
    return roundTime(clamp(mappedTime, 0, clip.sourceDuration), 10000)
  }

  return roundTime(Math.max(0, mappedTime), 10000)
}

export function flattenVideoClips(tracks) {
  return tracks.flatMap((track, trackIndex) =>
    track.clips
      .filter((clip) => clip.type === "video")
      .map((clip, clipIndex) => ({
        clip,
        track,
        trackIndex,
        clipIndex,
        zIndex: trackIndex * 1000 + clipIndex,
      })),
  )
}
