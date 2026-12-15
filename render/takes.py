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

_SAME = {"neighbours": "neighbors", "licence": "license", "colour": "color", "favourite": "favorite", "pound": "pounds"}

def words(t):
    t = re.sub(r"\{[^}]*\}|\[pause[^\]]*\]", " ", t)
    t = t.replace("£", " pound ")
    t = re.sub(r"\b(1[0-9])(\d\d)\b", lambda m: " " + num2words(int(m.group(1))) + " " + num2words(int(m.group(2))) + " ", t)
    t = re.sub(r"\d+", lambda m: " " + num2words(int(m.group())) + " ", t)
    return [_SAME.get(w, w) for w in re.findall(r"[a-z']+", t.lower().replace("-", " "))]

def said(line):
    """What the voice reads: respellings applied, mid-line pauses as a spoken pause; a trailing [pause x] is kept apart."""
    tail = 0.0
    m = re.search(r"\[pause(?:\s+([\d.]+))?\]\s*$", line, re.I)
    if m:
        tail = float(m.group(1) or 0.6); line = line[:m.start()]
    ps = voice.parts(line)
    return " ... ".join(c for c, _ in ps).strip(), tail

def dur(f):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f],
                                capture_output=True, text=True).stdout or 0)

def main():
    cfg = json.load(open(sys.argv[1])); out = os.path.abspath(sys.argv[2]); os.makedirs(out, exist_ok=True)
    k = int(cfg.get("takes", 3)); rounds = int(cfg.get("rounds", 3)); lines = cfg["lines"]
    nar = {"engine": "clone", "voice": cfg.get("voice", "andrew"), "model": "turbo"}
    ref = voice.clone_ref(nar, out)
    wm = WhisperModel("small.en", device="cpu", compute_type="int8")
    scored = {i: [] for i in range(len(lines))}
    todo = list(range(len(lines)))
    for r in range(rounds):
        items = [{"text": said(lines[i])[0], "out": f"{out}/l{i}_r{r}_t{j}.wav"} for i in todo for j in range(k)]
        json.dump({"model": "turbo", "ref": ref, "items": items}, open(f"{out}/job{r}.json", "w"))
        subprocess.run([voice.CLONE_PY, os.path.join(HERE, "clone_tts.py"), f"{out}/job{r}.json"], check=True)
        for i in todo:
            want = words(voice.shown(lines[i]))
            for j in range(k):
                f = f"{out}/l{i}_r{r}_t{j}.wav"
                segs, _ = wm.transcribe(pcm(f), language="en", beam_size=5)
                heard = " ".join(x.text for x in segs)
                sc = difflib.SequenceMatcher(None, want, words(heard)).ratio()
                scored[i].append((sc, -dur(f), f, heard))
            scored[i].sort(reverse=True)
            print(f"round {r} line {i}: best {scored[i][0][0]:.2f}  {scored[i][0][3]!r}", flush=True)
        todo = [i for i in todo if scored[i][0][0] < 0.999]
        if not todo:
            break
    best = [scored[i][0][2] for i in range(len(lines))]
    report = [{"line": lines[i], "takes": [{"file": os.path.basename(f), "score": round(s, 3), "secs": round(-d, 2), "heard": h}
                                           for s, d, f, h in scored[i][:5]]} for i in range(len(lines))]
    gap = float(cfg.get("gap", 0.45)); lead = float(cfg.get("lead", 0.0)); chain = voice.fx_chain(cfg.get("fx", "deep"))
    def silence(sec, name):
        g = f"{out}/{name}.wav"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", f"{sec:.3f}", g], check=True)
        return g
    seq, t, timing = [], 0.0, []
    if lead > 0:
        seq.append(silence(lead, "lead")); t = lead
    for i, f in enumerate(best):
        g = f"{out}/fx{i}.wav"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", f, "-af", chain + ",aresample=44100", "-ac", "1", g], check=True)
        d = dur(g)
        timing.append({"line": i, "text": voice.shown(lines[i]), "start": round(t, 3), "end": round(t + d, 3)})
        seq.append(g); t += d
        if i < len(best) - 1:
            sp = gap + said(lines[i])[1]
            seq.append(silence(sp, f"gap{i}")); t += sp
    with open(f"{out}/concat.txt", "w") as c:
        c.write("".join(f"file '{p}'\n" for p in seq))
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", f"{out}/concat.txt",
                    "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "44100", "-ac", "2", f"{out}/narr.wav"], check=True)
    shown = [voice.shown(l) for l in lines]
    segs, _ = wm.transcribe(pcm(f"{out}/narr.wav"), language="en", word_timestamps=True, initial_prompt=" ".join(shown))
    ws = [{"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3)} for s in segs for w in s.words]
    json.dump({"lines": timing, "heard_words": ws}, open(f"{out}/lines.json", "w"), indent=1)
    json.dump(report, open(f"{out}/report.json", "w"), indent=1)

if __name__ == "__main__":
    main()
