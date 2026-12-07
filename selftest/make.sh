#!/usr/bin/env bash
# Builds a fake 30 s episode (test pattern + soft music + one on-screen line) and a spec, to test the whole finishing step.
set -euo pipefail
D="$1"; mkdir -p "$D"
ffmpeg -loglevel error -y -f lavfi -i "testsrc2=s=480x864:r=24:d=15" \
  -f lavfi -i "sine=f=220:d=15,volume=0.25" -f lavfi -i "sine=f=330:d=15,volume=0.15" \
  -filter_complex "[1:a][2:a]amix=inputs=2[a]" -map 0:v -map "[a]" -c:v libx264 -pix_fmt yuv420p -c:a aac "$D/clip1.mp4"
ffmpeg -loglevel error -y -f lavfi -i "smptebars=s=480x864:r=24:d=15" -c:v libx264 -pix_fmt yuv420p "$D/clip2.mp4"
cat > "$D/spec.json" <<JSON
{"job": 0, "video_url": "file://$D/clip1.mp4", "video_urls": ["file://$D/clip1.mp4", "file://$D/clip2.mp4"], "callback": "",
 "lines": [
  {"text": "On the night Lord Ashford died, a storm broke over the Hall.", "speaker": null, "start": 0, "end": 5},
  {"text": "With his last breath, he called for no one but his butler.", "speaker": null, "start": 5, "end": 10},
  {"text": "Give it to the boy. Promise me.", "speaker": "edmund", "start": 10, "end": 15},
  {"text": "Arthur promised. But he was not alone.", "speaker": null, "start": 15, "end": 22.5},
  {"text": "Lady Vivienne saw everything. And she wanted that envelope.", "speaker": null, "start": 22.5, "end": 30}],
 "names": ["Lady Vivienne Ashford", "Arthur Hale", "Lord Edmund Ashford"],
 "end_card": {"series": "The Whiskers of Ashford Hall", "next": "Episode 2 · Tomorrow", "cta": "Follow so you don't miss it"},
 "whisper_model": "small.en", "caption_style": {"accent": "#E8C46A"},
 "narrator": {"engine": "kokoro", "voice": "bm_george", "speed": 0.95}, "sfx": true}
JSON
