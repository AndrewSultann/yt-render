#!/usr/bin/env bash
# Self-test: a Bite of History job made one clip per beat (4 clips of different lengths, each a different
# colour, Grok-style music, no voice). The spec plans 6/7/7/8 s, the last clip really runs 9 s.
set -euo pipefail
D="$1"; mkdir -p "$D"
i=0
for spec in "red:6" "green:7" "blue:7" "yellow:9"; do
  c="${spec%%:*}"; s="${spec##*:}"
  ffmpeg -loglevel error -y -f lavfi -i "color=c=$c:s=480x864:r=24:d=$s" -f lavfi -i "sine=f=$((220 + i * 40)):d=$s,volume=0.15" \
    -map 0:v -map 1:a -c:v libx264 -pix_fmt yuv420p -c:a aac "$D/clip$i.mp4"
  i=$((i + 1))
done
cat > "$D/spec.json" <<JSON
{"job": 0, "video_url": "file://$D/clip0.mp4", "video_urls": ["file://$D/clip0.mp4", "file://$D/clip1.mp4", "file://$D/clip2.mp4", "file://$D/clip3.mp4"], "callback": "",
 "lines": [
  {"text": "She expected the bar in her dough to melt away.", "speaker": null, "start": 0, "end": 6, "clip": 0},
  {"text": "Massachusetts, 1938. Ruth Wakefield chopped chocolate into her cookie dough.", "speaker": null, "start": 6, "end": 13, "clip": 1},
  {"text": "Instead of melting, every piece held its shape.", "speaker": null, "start": 13, "end": 20, "clip": 2},
  {"text": "She sold Nestle the recipe, for a lifetime supply of chocolate.", "speaker": null, "start": 20, "end": 28, "clip": 3}],
 "names": [], "end_card": {"series": "Bite of History", "next": "New story tomorrow", "cta": "Follow for a food story every day"},
 "whisper_model": "small.en", "caption_style": {"accent": "#F5B14C"}, "narrator": {"engine": "kokoro", "voice": "am_michael", "speed": 1}, "sfx": false, "voice_all": false}
JSON
