#!/usr/bin/env bash
# Finishes one episode: download -> Whisper word timings -> HyperFrames captions + end card -> send back to the server.
# Needs: SPEC_B64 (job spec), JOB, RENDER_SECRET. Called by .github/workflows/render.yml.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
W="$RUNNER_TEMP/job-$JOB"; mkdir -p "$W/project"
echo "$SPEC_B64" | base64 -d > "$W/spec.json"
spec() { python3 -c "import json,sys;d=json.load(open('$W/spec.json'));v=d.get('$1','');print(v if isinstance(v,str) else json.dumps(v))"; }
CALLBACK="$(spec callback)"

send() { # send back the finished video, or an error (skipped when there is no callback, e.g. self-test)
  local ts sig
  [ -z "$CALLBACK" ] && { echo "no callback: ${2:-done}"; return 0; }
  ts=$(date +%s)
  if [ -n "${1:-}" ] && [ -f "$1" ]; then
    sig=$(printf '%s.%s.%s' "$JOB" "$ts" "$(sha256sum "$1" | cut -d' ' -f1)" | openssl dgst -sha256 -hmac "$RENDER_SECRET" -r | cut -d' ' -f1)
    curl -sS --fail-with-body --retry 3 -X POST "$CALLBACK" --form-string "job=$JOB" --form-string "ts=$ts" --form-string "sig=$sig" -F "video=@$1;type=video/mp4"
  else
    local err="${2:-render failed}"
    sig=$(printf '%s.%s.%s' "$JOB" "$ts" "$err" | openssl dgst -sha256 -hmac "$RENDER_SECRET" -r | cut -d' ' -f1)
    curl -sS --retry 3 -X POST "$CALLBACK" --form-string "job=$JOB" --form-string "ts=$ts" --form-string "sig=$sig" --form-string "error=$err"
  fi
  echo
}
trap 'send "" "Render step failed on GitHub (see the Actions log for job $JOB)"' ERR

fetch() { if [[ "$1" == file://* ]]; then cp "${1#file://}" "$2"; else curl -sSL --fail --retry 3 -o "$2" "$1"; fi; }
if [ "$(spec slides)" != "" ] && [ "$(spec slides)" != "[]" ]; then
  # story video: still paintings, one per narrator line (writes source.mp4 and clips.json)
  python3 "$HERE/slides.py" "$W/spec.json" "$W"
  URLS=()
else
mapfile -t URLS < <(python3 -c "import json;d=json.load(open('$W/spec.json'));print('\n'.join(d.get('video_urls') or [d['video_url']]))")
fi
# wanted length of each clip, when the model made fixed 5/10 s clips (empty: keep the whole clip)
mapfile -t CUT < <(python3 -c "import json;d=json.load(open('$W/spec.json'));print('\n'.join(str(x) for x in (d.get('clip_secs') or [])))")
for i in "${!URLS[@]}"; do
  fetch "${URLS[$i]}" "$W/raw$i.mp4"
  # same size, frame rate and sound format for every clip (adds silence if a clip has no sound)
  VF="scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,fps=24,setsar=1"
  ENC=(-c:v libx264 -preset veryfast -crf 16 -pix_fmt yuv420p -c:a aac -ar 48000 -ac 2 -b:a 192k)
  T=(); [ -n "${CUT[$i]:-}" ] && T=(-t "${CUT[$i]}")
  if [ -n "$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$W/raw$i.mp4")" ]; then
    ffmpeg -loglevel error -y -i "$W/raw$i.mp4" -map 0:v:0 -map 0:a:0 -vf "$VF" "${T[@]}" "${ENC[@]}" "$W/part$i.mp4"
  else # no sound in this clip: add silence so the clips join cleanly
    ffmpeg -loglevel error -y -i "$W/raw$i.mp4" -f lavfi -i anullsrc=r=48000:cl=stereo -map 0:v:0 -map 1:a -shortest -vf "$VF" "${T[@]}" "${ENC[@]}" "$W/part$i.mp4"
  fi
done
# each clip's real length, in order (narration lines that belong to a clip start on it)
if [ "${#URLS[@]}" -gt 0 ]; then
: > "$W/parts.txt"; LENS=()
for i in "${!URLS[@]}"; do
  printf "file '%s'\n" "$W/part$i.mp4" >> "$W/parts.txt"
  LENS+=("$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$W/part$i.mp4")")
done
(IFS=,; echo "[${LENS[*]}]") > "$W/clips.json"
if [ "${#URLS[@]}" -gt 1 ]; then
  ffmpeg -loglevel error -y -f concat -safe 0 -i "$W/parts.txt" -c copy "$W/source.mp4"
  echo "joined ${#URLS[@]} clips"
else
  mv "$W/part0.mp4" "$W/source.mp4"
fi
fi
# even keyframes make frame-accurate seeking fast and reliable
ffmpeg -loglevel error -y -i "$W/source.mp4" -c:v libx264 -preset veryfast -crf 16 -g 24 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart "$W/even.mp4"
# fixed narrator voice (Kokoro), mixed over the video's own sound
python3 "$HERE/narrate.py" "$W/spec.json" "$W/even.mp4" "$W/project/episode.mp4" "$W"
if [ "$(spec aspect)" = "16:9" ]; then
  # long video: phrase captions in the lower third (no end card); Andrew's overlay in the corner, then straight back
  ffmpeg -loglevel error -y -i "$W/project/episode.mp4" -vn -ac 1 -ar 16000 "$W/audio.wav"
  python3 "$HERE/transcribe.py" "$W/audio.wav" "$W/spec.json" "$W/words.json"
  mkdir -p "$W/fonts"
  [ -f "$W/fonts/Anton-Regular.ttf" ] || curl -sfL -o "$W/fonts/Anton-Regular.ttf" https://github.com/google/fonts/raw/main/ofl/anton/Anton-Regular.ttf || true
  if python3 "$HERE/longcaps.py" "$W/words.json" "$W/project/episode.mp4" "$W/captioned.mp4" "$W/fonts"; then
    mv "$W/captioned.mp4" "$W/project/episode.mp4"
  else
    echo "longcaps failed: sending the long video without captions" >&2
  fi
  python3 "$HERE/overlay.py" "$W/spec.json" "$W/clips.json" "$W/project/episode.mp4" "$W/final.mp4"
  mkdir -p "$GITHUB_WORKSPACE/out" && cp "$W/final.mp4" "$GITHUB_WORKSPACE/out/"
  trap - ERR
  send "$W/final.mp4"
  exit 0
fi
ffmpeg -loglevel error -y -sseof -0.15 -i "$W/project/episode.mp4" -frames:v 1 -update 1 "$W/project/last.jpg"
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$W/project/episode.mp4")
ffmpeg -loglevel error -y -i "$W/project/episode.mp4" -vn -ac 1 -ar 16000 "$W/audio.wav"

python3 "$HERE/transcribe.py" "$W/audio.wav" "$W/spec.json" "$W/words.json"
cp "$HERE/hyperframes.json" "$W/project/hyperframes.json"
echo "{\"id\":\"job-$JOB\",\"name\":\"job-$JOB\"}" > "$W/project/meta.json"
python3 "$HERE/build.py" "$W/spec.json" "$W/words.json" "$DUR" "$W/project"
npx --yes hyperframes@0.10.15 render "$W/project" -o "$W/final.mp4" -q delivery --quiet
if [ -n "$(spec overlay)" ]; then # Andrew's overlay (channels that use it): small, in a top corner
  python3 "$HERE/overlay.py" "$W/spec.json" "$W/clips.json" "$W/final.mp4" "$W/final-ov.mp4" && mv "$W/final-ov.mp4" "$W/final.mp4"
fi
mkdir -p "$GITHUB_WORKSPACE/out" && cp "$W/final.mp4" "$W/words.json" "$GITHUB_WORKSPACE/out/"; cp "$W"/narration.wav "$GITHUB_WORKSPACE/out/" 2>/dev/null || true
trap - ERR
send "$W/final.mp4"
