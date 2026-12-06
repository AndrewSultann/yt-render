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

SRC="$(spec video_url)"
if [[ "$SRC" == file://* ]]; then cp "${SRC#file://}" "$W/source.mp4"; else curl -sSL --fail --retry 3 -o "$W/source.mp4" "$SRC"; fi
# even keyframes make frame-accurate seeking fast and reliable
ffmpeg -loglevel error -y -i "$W/source.mp4" -c:v libx264 -preset veryfast -crf 16 -g 24 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart "$W/even.mp4"
# fixed narrator voice (Kokoro), mixed over the video's own sound
python3 "$HERE/narrate.py" "$W/spec.json" "$W/even.mp4" "$W/project/episode.mp4" "$W"
ffmpeg -loglevel error -y -sseof -0.15 -i "$W/project/episode.mp4" -frames:v 1 -update 1 "$W/project/last.jpg"
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$W/project/episode.mp4")
ffmpeg -loglevel error -y -i "$W/project/episode.mp4" -vn -ac 1 -ar 16000 "$W/audio.wav"

python3 "$HERE/transcribe.py" "$W/audio.wav" "$W/spec.json" "$W/words.json"
cp "$HERE/hyperframes.json" "$W/project/hyperframes.json"
echo "{\"id\":\"job-$JOB\",\"name\":\"job-$JOB\"}" > "$W/project/meta.json"
python3 "$HERE/build.py" "$W/spec.json" "$W/words.json" "$DUR" "$W/project"
npx --yes hyperframes@0.10.15 render "$W/project" -o "$W/final.mp4" -q delivery --quiet
mkdir -p "$GITHUB_WORKSPACE/out" && cp "$W/final.mp4" "$W/words.json" "$GITHUB_WORKSPACE/out/"; cp "$W"/narration.wav "$GITHUB_WORKSPACE/out/" 2>/dev/null || true
trap - ERR
send "$W/final.mp4"
