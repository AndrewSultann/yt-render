"""Adds one fixed narrator voice and cinematic sound accents (Kokoro, through HyperFrames) over the episode.

Each narrator line is spoken at the start of its own shot. The video's own sound (music, effects and the
characters' on-camera lines) is turned down under the narrator and comes back up between lines.
If the narration would run into the final seconds, it is sped up slightly (at most 15%) so the
cliffhanger is left on screen with music only.

Sound accents (spec "sfx": true), made with FFmpeg so there is nothing to license:
a whoosh into the hook, a swell at the halfway cut, a deep impact on the cliffhanger shot and a
sub-bass drop into the end card.

usage: python narrate.py spec.json episode.mp4 out.mp4 workdir
"""
import json
import os
import shutil
import subprocess
import sys

import voice as V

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


SFX = {
    "impact": ["-f", "lavfi", "-i", "aevalsrc='0.9*sin(2*PI*(52*t-9*t*t))*exp(-1.6*t)+0.5*sin(2*PI*(104*t-18*t*t))*exp(-3*t)':s=48000:d=2.6",
               "-f", "lavfi", "-i", "anoisesrc=color=brown:d=2.6:a=0.6", "-filter_complex",
               "[1:a]afade=t=out:st=0:d=0.5,lowpass=f=900[n];[0:a][n]amix=inputs=2:normalize=0,aecho=0.8:0.6:120|260:0.35|0.2,"
               "afade=t=out:st=1.6:d=1,loudnorm=I=-12:TP=-1[a]", "-map", "[a]"],
    "whoosh": ["-f", "lavfi", "-i", "anoisesrc=color=pink:d=1.4:a=0.8", "-af",
               "highpass=f=250,lowpass=f=5000,afade=t=in:st=0:d=0.9:curve=exp,afade=t=out:st=0.9:d=0.5,aecho=0.8:0.5:90:0.3,loudnorm=I=-18:TP=-2"],
    "drop": ["-f", "lavfi", "-i", "aevalsrc='sin(2*PI*(48*t-6*t*t))*exp(-1.1*t)':s=48000:d=3", "-af",
             "afade=t=in:st=0:d=0.03,afade=t=out:st=2:d=1,loudnorm=I=-14:TP=-1"],
}


def add_sfx(spec, video, out, work):
    """Lays the sound accents over the finished mix at fixed story moments."""
    total = duration(video)
    lines = spec.get("lines", [])
    cliff = lines[-1]["start"] if lines else total * 0.75
    # (effect, time in seconds, volume); the whoosh peaks ~0.9 s after it starts
    cues = [("whoosh", 0.0, 0.55), ("whoosh", max(0.0, total / 2 - 0.9), 0.45),
            ("impact", cliff, 0.9), ("drop", max(0.0, total - 1.2), 0.8)]
    inputs, chains, labels = ["-i", video], [], []
    for i, (name, at, vol) in enumerate(cues, start=1):
        wav = os.path.join(work, f"sfx-{name}.wav")
        if not os.path.exists(wav):
            run(["ffmpeg", "-loglevel", "error", "-y", *SFX[name], wav])
        inputs += ["-i", wav]
        chains.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=stereo,volume={vol},adelay={int(at * 1000)}:all=1[s{i}]")
        labels.append(f"[s{i}]")
    base = "[0:a]aresample=48000,aformat=channel_layouts=stereo[base]" if has_audio(video) else \
        f"anullsrc=r=48000:cl=stereo,atrim=0:{total:.3f}[base]"
    fc = base + ";" + ";".join(chains) + f";[base]{''.join(labels)}amix=inputs={len(labels) + 1}:normalize=0:duration=first,alimiter=limit=0.95[a]"
    run(["ffmpeg", "-loglevel", "error", "-y", *inputs, "-filter_complex", fc, "-map", "0:v", "-map", "[a]",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out])
    print(f"sfx: whoosh 0s, swell {total / 2 - 0.9:.1f}s, impact {cliff:.1f}s, drop {total - 1.2:.1f}s")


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
    if spec.get("sfx"):
        mixed = os.path.join(work, "voiced.mp4")
        narrate(spec, video, mixed, work)
        add_sfx(spec, mixed, out, work)
    else:
        narrate(spec, video, out, work)


def narrate(spec, video, out, work):
    nar = spec.get("narrator") or {}
    if spec.get("voice_all"):
        # The video has no audio of its own (copyright fallback): read every line, characters included.
        nar = nar or {"voice": "af_heart", "speed": 1.0}
        lines = list(spec.get("lines", []))
    else:
        lines = [ln for ln in spec.get("lines", []) if not ln.get("speaker")]
    if not nar or not lines:
        shutil.copyfile(video, out)
        print("narrate: no narrator for this channel")
        return
    total = duration(video)
    voice, speed = nar.get("voice", "bm_george"), str(nar.get("speed", 1.0))
    # One clip per beat: start each line on its own clip, using the clips' real lengths.
    clips_file = os.path.join(work, "clips.json")
    if os.path.exists(clips_file) and all("clip" in ln for ln in lines):
        bounds, t = [], 0.0
        for d in json.load(open(clips_file)):
            bounds.append((t, t + d))
            t += d
        for ln in lines:
            if ln["clip"] < len(bounds):
                ln["start"], ln["end"] = bounds[ln["clip"]]

    V.prepare([ln["text"] for ln in lines], nar, work)
    wavs, durs = [], []
    for i, ln in enumerate(lines):
        txt = os.path.join(work, f"line{i}.txt")
        wav = os.path.join(work, f"line{i}.wav")
        # slides.py may already have voiced this exact line with this voice: reuse it
        if not (os.path.exists(wav) and os.path.exists(txt) and open(txt).read() == ln["text"] and spec.get("slides")):
            V.speak(ln["text"], nar, wav, work)
            open(txt, "w").write(ln["text"])
        wavs.append(wav)
        durs.append(duration(wav))

    tempo = 1.0
    starts, fits, end = place(lines, durs, total, tempo)
    if not fits:
        need = (sum(durs)) / max(0.5, sum(durs) - (end - (total - TAIL)))
        tempo = min(MAX_TEMPO, max(1.0, need))
        starts, fits, end = place(lines, durs, total, tempo)
    print(f"narrate: {len(lines)} lines, voice {V.label(nar)}, tempo {tempo:.2f}, narration ends at {end:.1f}s of {total:.1f}s")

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

    # optional background music: looped, quiet, faded in and out, then ducked with the video's sound
    music = None
    if spec.get("music"):
        music = os.path.join(work, "music.audio")
        try:
            if spec["music"].startswith("file://"):
                shutil.copyfile(spec["music"][7:], music)
            else:
                run(["curl", "-sSL", "--fail", "--retry", "3", "-o", music, spec["music"]])
        except Exception as ex:  # no music is better than no video
            print(f"music: could not fetch ({ex}), continuing without")
            music = None
    if music and has_audio(video):
        lufs = float(spec.get("music_lufs", -29))
        fc = ("[1:a]asplit=2[sc][nar];"
              "[0:a]aresample=48000,volume=0.85[v];"
              f"[2:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:{total:.3f},asetpts=PTS-STARTPTS,"
              f"loudnorm=I={lufs}:TP=-6:LRA=11,afade=t=in:d=2,afade=t=out:st={max(0.0, total - 2.5):.3f}:d=2.5[m];"
              "[v][m]amix=inputs=2:normalize=0:duration=first[bg];"
              "[bg][sc]sidechaincompress=threshold=0.03:ratio=4:attack=30:release=600:makeup=1[duck];"
              "[duck][nar]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95[a]")
        run(["ffmpeg", "-loglevel", "error", "-y", "-i", video, "-i", narration, "-stream_loop", "-1", "-i", music,
             "-filter_complex", fc, "-map", "0:v", "-map", "[a]", "-t", f"{total:.3f}",
             "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out])
        print(f"music: mixed at {lufs} LUFS under the narrator")
        return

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
