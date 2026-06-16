# Word-Timed Highlight Subtitles

This script converts a word-level `.srt` file into an `.ass` subtitle file.

It is designed for subtitles where:

- the input `.srt` has **one word per subtitle entry**
- words are grouped into short subtitle lines
- the **whole line is visible**
- the **currently spoken word is highlighted**
- the result can be previewed in VLC or burned into a video with FFmpeg

Example visual behavior:

    I really like this

When `really` is being spoken:

    I [really] like this

When `like` is being spoken:

    I really [like] this

The line stays stable because the whole grouped line is shown, while only the active word changes color.

---

## Requirements

You need:

- Node.js
- FFmpeg
- VLC, optional, for previewing subtitles

Check that Node.js and FFmpeg are installed:

    node --version
    ffmpeg -version

---

## Input Format

The input should be a word-level `.srt` file.

Example:

    1
    00:00:01,000 --> 00:00:01,200
    I

    2
    00:00:01,200 --> 00:00:01,450
    really

    3
    00:00:01,450 --> 00:00:01,700
    like

    4
    00:00:01,700 --> 00:00:02,000
    this

Each subtitle entry should contain one word, or at least one short text token.

---

## Basic Usage

    node group-srt.js input.srt output.ass

Example:

    node group-srt.js words.srt highlighted.ass

This creates:

    highlighted.ass

The `.ass` file contains styled subtitles with the current word highlighted.

---

## Recommended Usage

    node group-srt.js words.srt highlighted.ass \
      --max-words=5 \
      --max-chars=38 \
      --max-gap=0.35 \
      --max-duration=2.2 \
      --font-size=72 \
      --margin-v=140

This usually works well for short-form videos.

---

## Options

### Grouping Options

    --max-words=5

Maximum number of words in one subtitle line.

    --max-chars=42

Maximum number of characters in one subtitle line.

    --max-gap=0.35

Start a new subtitle group if the gap between words is longer than this many seconds.

    --max-duration=2.2

Maximum duration of one subtitle group in seconds.

    --min-duration=0.7

Minimum display duration of a subtitle group in seconds.

    --min-gap=0.05

Minimum gap between subtitle groups in seconds.

    --break-after-punctuation=true

Start a new group after sentence-ending punctuation such as `.`, `!`, or `?`.

To disable:

    --break-after-punctuation=false

---

## Styling Options

    --font=Arial

Font name.

    --font-size=64

Subtitle font size.

    --bold=true

Use bold text.

To disable:

    --bold=false

    --margin-v=120

Distance from the bottom of the video.

Higher number means the subtitles move upward.

    --outline=4

Text outline thickness.

    --shadow=1

Text shadow size.

---

## Highlight Options

By default, the current word is highlighted.

    --highlight-current=true

To disable highlighting:

    --highlight-current=false

Default text color:

    --primary-color="&H00FFFFFF"

Default highlight color:

    --highlight-color="&H0000FFFF"

Important: quote color values in the shell because `&` has special meaning in Bash.

Example:

    node group-srt.js words.srt highlighted.ass \
      --primary-color="&H00FFFFFF" \
      --highlight-color="&H0000FFFF"

ASS color format is:

    &HAA BB GG RR

Examples:

    &H00FFFFFF = white
    &H0000FFFF = yellow
    &H000000FF = red
    &H00FF0000 = blue
    &H0000FF00 = green
    &H00000000 = black

---

## Video Resolution Options

The generated ASS file defaults to 1920x1080:

    --play-res-x=1920
    --play-res-y=1080

For vertical video, use:

    --play-res-x=1080 --play-res-y=1920

Example for vertical short-form video:

    node group-srt.js words.srt highlighted.ass \
      --play-res-x=1080 \
      --play-res-y=1920 \
      --font-size=76 \
      --margin-v=260

---

## Preview in VLC

Open the video:

    vlc input.mp4

Then add the subtitle file manually:

    Subtitle → Add Subtitle File...

Select:

    highlighted.ass

Or open both directly from the command line:

    vlc input.mp4 --sub-file=highlighted.ass

If the timing is slightly off:

    Tools → Track Synchronization

Then adjust:

    Subtitle track synchronization

---

## Burn Subtitles Into Video With FFmpeg

Basic command:

    ffmpeg -i input.mp4 -vf "ass=highlighted.ass" -c:a copy output.mp4

This burns the subtitles permanently into the video.

---

## Burn With Good Quality

Recommended H.264 command:

    ffmpeg -i input.mp4 -vf "ass=highlighted.ass" -c:v libx264 -crf 18 -preset medium -c:a copy output.mp4

Smaller file:

    ffmpeg -i input.mp4 -vf "ass=highlighted.ass" -c:v libx264 -crf 23 -preset medium -c:a copy output.mp4

Higher quality, larger file:

    ffmpeg -i input.mp4 -vf "ass=highlighted.ass" -c:v libx264 -crf 16 -preset medium -c:a copy output.mp4

---

## Burn Into Vertical Video

If the video is already vertical:

    ffmpeg -i input.mp4 -vf "ass=highlighted.ass" -c:v libx264 -crf 18 -preset medium -c:a copy output.mp4

If you generated the ASS file for vertical video, use:

    node group-srt.js words.srt highlighted.ass \
      --play-res-x=1080 \
      --play-res-y=1920 \
      --font-size=76 \
      --margin-v=260

Then burn:

    ffmpeg -i input.mp4 -vf "ass=highlighted.ass" -c:v libx264 -crf 18 -preset medium -c:a copy output.mp4

---

## If FFmpeg Cannot Find the Subtitle File

Use an absolute path:

    ffmpeg -i input.mp4 -vf "ass=/home/ivan/videos/highlighted.ass" -c:a copy output.mp4

If the path contains spaces, quote it:

    ffmpeg -i input.mp4 -vf "ass='/home/ivan/my videos/highlighted.ass'" -c:a copy output.mp4

---

## If the Font Looks Wrong

ASS subtitles use the font name specified in the subtitle file.

Example:

    --font=Arial

If the font is not installed, FFmpeg/libass will substitute another font.

Use a font that exists on your system, for example:

    fc-list | grep -i arial

Or try:

    fc-list | head

Example using DejaVu Sans:

    node group-srt.js words.srt highlighted.ass --font="DejaVu Sans"

---

## Useful Examples

### Normal horizontal video

    node group-srt.js words.srt highlighted.ass \
      --max-words=5 \
      --max-chars=38 \
      --font-size=72 \
      --margin-v=140

    ffmpeg -i input.mp4 -vf "ass=highlighted.ass" -c:v libx264 -crf 18 -preset medium -c:a copy output.mp4

### Vertical short-form video

    node group-srt.js words.srt highlighted.ass \
      --play-res-x=1080 \
      --play-res-y=1920 \
      --max-words=5 \
      --max-chars=32 \
      --font-size=76 \
      --margin-v=260

    ffmpeg -i input.mp4 -vf "ass=highlighted.ass" -c:v libx264 -crf 18 -preset medium -c:a copy output.mp4

### No current-word highlight

    node group-srt.js words.srt subtitles.ass --highlight-current=false

### Bigger subtitles

    node group-srt.js words.srt highlighted.ass --font-size=88 --outline=5

### Move subtitles higher

    node group-srt.js words.srt highlighted.ass --margin-v=220

---

## Output Files

Input:

    words.srt

Generated subtitle file:

    highlighted.ass

Final burned video:

    output.mp4

Typical workflow:

    node group-srt.js words.srt highlighted.ass
    ffmpeg -i input.mp4 -vf "ass=highlighted.ass" -c:v libx264 -crf 18 -preset medium -c:a copy output.mp4
