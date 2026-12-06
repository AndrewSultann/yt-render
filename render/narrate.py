"""Adds one fixed narrator voice (Kokoro, through HyperFrames) over the episode.

Each narrator line is spoken at the start of its own shot. The video's own sound (music, effects and the
characters' on-camera lines) is turned down under the narrator and comes back up between lines.
If the narration would run into the final seconds, it is sped up slightly (at most 15%) so the
cliffhanger is left on screen with music only.

usage: python narrate.py spec.json episode.mp4 out.mp4 workdir
"""
import json
import os
import subprocess
import sys

HF = ["npx", "--yes", "hyperframes@0.10.15"]
LEAD_IN = 0.25      # seconds after a shot starts before its line begins
GAP = 0.2           # minimum pause between two narrator lines
TAIL = 1.6          # seconds at the end kept free of narration (cliffhanger hold)
MAX_TEMPO = 1.15


def run(cmd):
    subprocess.run(cmd, check=True)


def duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                         check=True, capture_output=True, text=True).stdout.strip()
    return float(out)


def has_audio(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", path],
                         capture_output=True, text=True).stdout.strip()
    return bool(out)


def place(lines, durs, total, tempo):
    starts, prev_end = [], 0.0
    for ln, d in zip(lines, durs):
        s = max(ln["start"] + LEAD_IN, prev_end + GAP)
        starts.append(s)
        prev_end = s + d / tempo
    return starts, prev_end <= total - TAIL, prev_end


def main():
    spec_path, video, out, work = sys.argv[1:5]
    spec = json.load(open(spec_path))
    nar = spec.get("narrator") or {}
    lines = [ln for ln in spec.get("lines", []) if not ln.get("speaker")]
    if not nar or not lines:
        os.replace(video, out) if video != out else None
        print("narrate: no narrator for this channel")
        return
    total = duration(video)
    voice, speed = nar.get("voice", "bm_george"), str(nar.get("speed", 1.0))

    wavs, durs = [], []
    for i, ln in enumerate(lines):
        txt = os.path.join(work, f"line{i}.txt")
        wav = os.path.join(work, f"line{i}.wav")
        open(txt, "w").write(ln["text"])
        run(HF + ["tts", "--text-file", txt, "--voice", voice, "--speed", speed, "--output", wav])
        wavs.append(wav)
        durs.append(duration(wav))

    tempo = 1.0
    starts, fits, end = place(lines, durs, total, tempo)
    if not fits:
        need = (sum(durs)) / max(0.5, sum(durs) - (end - (total - TAIL)))
        tempo = min(MAX_TEMPO, max(1.0, need))
        starts, fits, end = place(lines, durs, total, tempo)
    print(f"narrate: {len(lines)} lines, voice {voice}, tempo {tempo:.2f}, narration ends at {end:.1f}s of {total:.1f}s")

    # one narration track: each line delayed to its start
    inputs, chains, labels = [], [], []
    for i, (wav, s) in enumerate(zip(wavs, starts)):
        inputs += ["-i", wav]
        t = f",atempo={tempo:.3f}" if tempo > 1.001 else ""
        chains.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=mono{t},adelay={int(s * 1000)}:all=1[n{i}]")
        labels.append(f"[n{i}]")
    narration = os.path.join(work, "narration.wav")
    run(["ffmpeg", "-loglevel", "error", "-y", *inputs, "-filter_complex",
         ";".join(chains) + f";{''.join(labels)}amix=inputs={len(labels)}:normalize=0,apad=whole_dur={total:.3f},"
         f"atrim=0:{total:.3f},loudnorm=I=-15:TP=-1.5:LRA=7[out]", "-map", "[out]", "-ar", "48000", narration])

    # duck the video's own sound under the narrator, then mix
    if has_audio(video):
        fc = ("[1:a]asplit=2[sc][nar];"
              "[0:a]aresample=48000,volume=0.85[bg];"
              "[bg][sc]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=350:makeup=1[duck];"
              "[duck][nar]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95[a]")
    else:
        fc = "[1:a]anull[a]"
    run(["ffmpeg", "-loglevel", "error", "-y", "-i", video, "-i", narration, "-filter_complex", fc,
         "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out])


if __name__ == "__main__":
    main()
