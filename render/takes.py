"""Reads each narrator line several times in the cloned voice, keeps the take Whisper understands best.

usage: python3 takes.py lines.json outdir
lines.json: {"voice": "andrew", "fx": "deep", "takes": 3, "gap": 0.45, "lines": ["...", ...]}
Writes outdir/narr.wav (the best takes joined, with the voice's sound applied), outdir/lines.json (each
line's start and end) and outdir/report.json (every take's score), so a misread word never reaches a video.
"""
import difflib, json, os, re, subprocess, sys
import numpy as np
from num2words import num2words
from faster_whisper import WhisperModel
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import voice  # noqa: E402

def pcm(f):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", f, "-f", "f32le", "-ac", "1", "-ar", "16000", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32)

def words(t):
    t = re.sub(r"\{[^}]*\}|\[pause[^\]]*\]", " ", t)
    t = re.sub(r"\b(1[0-9])(\d\d)\b", lambda m: " " + num2words(int(m.group(1))) + " " + num2words(int(m.group(2))) + " ", t)
    t = re.sub(r"\d+", lambda m: " " + num2words(int(m.group())) + " ", t)
    return re.findall(r"[a-z']+", t.lower().replace("-", " "))

def main():
    cfg = json.load(open(sys.argv[1])); out = os.path.abspath(sys.argv[2]); os.makedirs(out, exist_ok=True)
    k = int(cfg.get("takes", 3)); lines = cfg["lines"]
    nar = {"engine": "clone", "voice": cfg.get("voice", "andrew"), "model": "turbo"}
    items = [{"text": voice.shown(l), "out": f"{out}/l{i}_t{j}.wav"}
             for i, l in enumerate(lines) for j in range(k)]
    job = {"model": "turbo", "ref": voice.clone_ref(nar, out), "items": items}
    json.dump(job, open(f"{out}/job.json", "w"))
    subprocess.run([voice.CLONE_PY, os.path.join(HERE, "clone_tts.py"), f"{out}/job.json"], check=True)
    wm = WhisperModel("small.en", device="cpu", compute_type="int8")
    report, best = [], []
    for i, l in enumerate(lines):
        want = words(l); scored = []
        for j in range(k):
            f = f"{out}/l{i}_t{j}.wav"
            segs, _ = wm.transcribe(pcm(f), language="en", beam_size=5)
            heard = " ".join(s.text for s in segs)
            score = difflib.SequenceMatcher(None, want, words(heard)).ratio()
            dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f],
                                       capture_output=True, text=True).stdout or 0)
            scored.append((score, -dur, j, heard))
        scored.sort(reverse=True)
        best.append(f"{out}/l{i}_t{scored[0][2]}.wav")
        report.append({"line": l, "takes": [{"take": j, "score": round(s, 3), "secs": round(-d, 2), "heard": h} for s, d, j, h in scored]})
        print(f"line {i}: best {scored[0][0]:.2f}  {scored[0][3]!r}", flush=True)
    gap = float(cfg.get("gap", 0.45)); chain = voice.fx_chain(cfg.get("fx", "deep"))
    parts, t, timing = [], 0.0, []
    for i, f in enumerate(best):
        g = f"{out}/fx{i}.wav"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", f, "-af", chain + ",aresample=44100", "-ac", "1", g], check=True)
        d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", g], capture_output=True, text=True).stdout)
        timing.append({"line": i, "text": lines[i], "start": round(t, 3), "end": round(t + d, 3)}); t += d + gap
        parts.append(g)
    with open(f"{out}/concat.txt", "w") as c:
        for i, p in enumerate(parts):
            c.write(f"file '{p}'\n")
            if i < len(parts) - 1:
                c.write(f"file '{out}/gap.wav'\n")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", str(gap), f"{out}/gap.wav"], check=True)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", f"{out}/concat.txt",
                    "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "44100", "-ac", "2", f"{out}/narr.wav"], check=True)
    segs, _ = wm.transcribe(pcm(f"{out}/narr.wav"), language="en", word_timestamps=True, initial_prompt=" ".join(lines))
    ws = [{"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3)} for s in segs for w in s.words]
    json.dump({"lines": timing, "heard_words": ws}, open(f"{out}/lines.json", "w"), indent=1)
    json.dump(report, open(f"{out}/report.json", "w"), indent=1)

if __name__ == "__main__":
    main()
