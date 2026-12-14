"""Voices one narrator line to a wav file.

The spec's narrator picks the engine and an optional sound effect:
  {"engine": "kokoro", "voice": "bm_lewis", "speed": 0.92, "fx": "cigar"}
  {"engine": "elevenlabs", "voice": "<voice id>", "model": "eleven_multilingual_v2"}
  {"engine": "clone", "voice": "andrew", "model": "turbo", "exaggeration": 0.5, "speed": 1.0}

Kokoro runs here through HyperFrames (free). ElevenLabs needs the ELEVENLABS_API_KEY repository secret.
"clone" reads the line in a real person's voice with Chatterbox (Resemble AI, MIT licence, free), from a short
reference recording: voices/<voice>.wav in this repository, or a https URL in "ref". It needs the extra
packages in render/requirements-clone.txt (installed by the workflow only when a clone voice is used).
"model": "turbo" (faster, default) or "standard". If the clone fails, the line is read by Kokoro instead,
so a video is never lost to the voice step.
"cigar" makes a voice lower, warmer and slightly rough: pitched down, more bass, a little saturation,
gentle compression and a small room.
"""
import hashlib
import json
import os
import re
import subprocess
import urllib.error
import urllib.request

HF = ["npx", "--yes", "hyperframes@0.10.15"]

FX = {
    "cigar": "lowshelf=f=140:g=4,equalizer=f=3200:t=q:w=1.2:g=-2.5,volume=9dB,asoftclip=type=tanh,volume=-9dB,"
             "acompressor=threshold=-22dB:ratio=3:attack=8:release=160:makeup=2,aecho=0.85:0.5:32:0.10",
}
# Polish for a cloned voice: cleaner, fuller, more "studio" (no pitch change), and a deeper documentary take.
FX["studio"] = ("highpass=f=70,afftdn=nf=-28,equalizer=f=250:t=q:w=1.2:g=-3,lowshelf=f=110:g=3,"
                "equalizer=f=3800:t=q:w=1.5:g=3.5,deesser=i=0.35,"
                "acompressor=threshold=-21dB:ratio=3.5:attack=6:release=110:makeup=3.5,alimiter=limit=0.95")
FX["deep"] = ("highpass=f=60,afftdn=nf=-35,equalizer=f=320:t=q:w=1.4:g=-2,lowshelf=f=140:g=3.5,"
              "equalizer=f=4500:t=q:w=1.2:g=4.5,highshelf=f=8000:g=2,deesser=i=0.2,"
              "acompressor=threshold=-22dB:ratio=3:attack=4:release=120:makeup=3,alimiter=limit=0.95")
PITCH = {"cigar": 0.92, "studio": 1.0, "deep": 0.97}

_rubberband = None


def _has_rubberband():
    global _rubberband
    if _rubberband is None:
        out = subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True).stdout
        _rubberband = " rubberband " in out
    return _rubberband


def _pitch(ratio):
    """Lower the pitch without changing the length."""
    if _has_rubberband():
        return f"rubberband=pitch={ratio}"
    return f"asetrate=24000*{ratio},aresample=24000,atempo={1 / ratio:.5f}"


def fx_chain(name):
    if name not in FX:
        return None
    if abs(PITCH.get(name, 1.0) - 1.0) < 0.001:
        return FX[name]
    return _pitch(PITCH[name]) + "," + FX[name]


def _elevenlabs(text, nar, out_mp3):
    key = os.environ.get("ELEVENLABS_API_KEY", "")
    if not key:
        raise SystemExit("voice: ElevenLabs was picked, but the ELEVENLABS_API_KEY secret is not set on GitHub")
    body = json.dumps({
        "text": text,
        "model_id": nar.get("model", "eleven_multilingual_v2"),
        "voice_settings": {"stability": 0.5, "similarity_boost": 0.8, "style": 0.2},
    }).encode()
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{nar['voice']}?output_format=mp3_44100_128",
        data=body, headers={"xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/mpeg"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            open(out_mp3, "wb").write(r.read())
    except urllib.error.HTTPError as e:
        raise SystemExit(f"voice: ElevenLabs refused the line ({e.code}): {e.read()[:300].decode(errors='replace')}")


HERE = os.path.dirname(os.path.abspath(__file__))
CLONE_PY = os.environ.get("CLONE_PY") or os.path.expanduser("~/.venv-clone/bin/python")


def clone_ref(nar, work):
    """The reference recording for a clone voice, as a local wav path."""
    ref = nar.get("ref") or ""
    if ref.startswith("http"):
        path = os.path.join(work, "clone-ref" + (os.path.splitext(ref.split("?")[0])[1] or ".wav"))
        if not os.path.exists(path):
            urllib.request.urlretrieve(ref, path)
        return path
    path = ref or os.path.join(HERE, "..", "voices", f"{nar.get('voice', 'andrew')}.wav")
    if not os.path.exists(path):
        raise RuntimeError(f"voice: no reference recording for clone voice '{nar.get('voice')}' ({path})")
    return path


def _clone_file(text, nar, work):
    key = hashlib.sha1(json.dumps([text, nar.get("voice"), nar.get("ref"), nar.get("model"),
                                   nar.get("exaggeration"), nar.get("cfg")]).encode()).hexdigest()[:16]
    os.makedirs(os.path.join(work, "clone"), exist_ok=True)
    return os.path.join(work, "clone", key + ".wav")


def prepare(texts, nar, work):
    """Reads every line of a clone voice in one go (the model loads once). Other engines: nothing to do."""
    nar = nar or {}
    if nar.get("engine") != "clone":
        return
    said = [c for t in texts for c, _ in parts(t, nar)]
    todo = [{"text": t, "out": _clone_file(t, nar, work)} for t in dict.fromkeys(said) if t.strip()]
    todo = [it for it in todo if not os.path.exists(it["out"])]
    if not todo:
        return
    try:
        job = {"model": nar.get("model", "turbo"), "ref": clone_ref(nar, work),
               "exaggeration": nar.get("exaggeration", 0.5), "cfg": nar.get("cfg", 0.5), "items": todo}
        path = os.path.join(work, "clone", "job.json")
        json.dump(job, open(path, "w"))
        if not os.path.exists(CLONE_PY):
            raise RuntimeError("the clone voice packages are not installed")
        subprocess.run([CLONE_PY, os.path.join(HERE, "clone_tts.py"), path], check=True)
    except Exception as e:  # the lines left unread fall back to Kokoro in speak()
        print(f"voice: clone voice failed ({e}); missing lines are read by Kokoro", flush=True)


def _clone_speak(text, nar, raw, work):
    src = _clone_file(text, nar, work)
    if not os.path.exists(src):
        prepare([text], nar, work)
    if not os.path.exists(src):
        raise RuntimeError("no clone reading for this line")
    tempo = float(nar.get("speed", 1.0))
    af = ["-af", f"atempo={tempo:.3f}"] if abs(tempo - 1.0) > 0.005 else []
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, *af, "-ac", "1", "-ar", "24000", raw], check=True)


def _kokoro(text, nar, raw, base):
    txt = base + ".raw.txt"
    open(txt, "w").write(text)
    subprocess.run(HF + ["tts", "--text-file", txt, "--voice", nar.get("voice", "bm_george"),
                         "--speed", str(nar.get("speed", 1.0)), "--output", raw], check=True)


# ---- Script marks for the narrator (captions never show them) ----
#   Centralia{sen-TRAY-lee-uh}   the narrator says the part in braces; captions show "Centralia"
#   [pause] / [pause 1.2]       a silence of 0.6 s (or the given seconds) at that point
# A file render/pronounce.json ({"word": "how to say it"}) and the narrator's own "say" map apply everywhere.
_MARK = re.compile(r"(\S+?)\{([^}]+)\}")
_PAUSE = re.compile(r"\[pause(?:\s+([\d.]+))?\]", re.I)
_DICT = None


def shown(text):
    """The text as captions show it: no marks."""
    text = _PAUSE.sub(" ", _MARK.sub(r"\1", text))
    return re.sub(r"\s{2,}", " ", text).strip()


def _dictionary(nar):
    global _DICT
    if _DICT is None:
        f = os.path.join(HERE, "pronounce.json")
        _DICT = json.load(open(f)) if os.path.exists(f) else {}
    return {**_DICT, **(nar.get("say") or {})}


def parts(text, nar=None):
    """[(words to say, pause in seconds after them)] for a line, with every pronunciation applied."""
    said = _MARK.sub(r"\2", text)
    for word, sound in _dictionary(nar or {}).items():
        said = re.sub(r"\b" + re.escape(word) + r"\b", sound, said, flags=re.I)
    out, pos = [], 0
    for m in _PAUSE.finditer(said):
        chunk = said[pos:m.start()].strip()
        gap = float(m.group(1) or 0.6)
        if chunk:
            out.append([chunk, gap])
        elif out:
            out[-1][1] += gap
        pos = m.end()
    tail = said[pos:].strip()
    if tail:
        out.append([tail, 0.0])
    return [tuple(x) for x in out] or [(shown(text), 0.0)]


def speak(text, nar, wav, work):
    """Writes the narrator's reading of text to wav (24 kHz mono), with its pronunciations and pauses."""
    nar = nar or {}
    ps = parts(text, nar)
    if len(ps) > 1 or ps[0][0] != text:
        base = os.path.splitext(wav)[0]
        pieces = []
        for k, (chunk, gap) in enumerate(ps):
            pw = f"{base}.p{k}.wav"
            _speak_one(chunk, nar, pw, work)
            pieces.append(pw)
            if gap > 0:
                sw = f"{base}.s{k}.wav"
                subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
                                "-t", f"{gap:.2f}", sw], check=True)
                pieces.append(sw)
        lst = base + ".parts.txt"
        open(lst, "w").write("".join(f"file '{os.path.abspath(x)}'\n" for x in pieces))
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst,
                        "-ac", "1", "-ar", "24000", wav], check=True)
        return
    _speak_one(text, nar, wav, work)


def _speak_one(text, nar, wav, work):
    nar = nar or {}
    base = os.path.splitext(wav)[0]
    raw = base + ".raw.wav"
    if nar.get("engine") == "clone":
        try:
            _clone_speak(text, nar, raw, work)
        except Exception as e:  # never lose a video to the voice: fall back to the Kokoro narrator
            print(f"voice: clone failed ({type(e).__name__}: {e}); reading this line with Kokoro", flush=True)
            fb = dict(nar.get("fallback") or {"voice": "bm_george"})
            _kokoro(text, fb, raw, base)
    elif nar.get("engine") == "elevenlabs":
        mp3 = base + ".raw.mp3"
        _elevenlabs(text, nar, mp3)
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", mp3, "-ac", "1", "-ar", "24000", raw], check=True)
    else:
        _kokoro(text, nar, raw, base)
    chain = fx_chain(nar.get("fx", ""))
    if chain:
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", raw, "-af", chain, "-ac", "1", "-ar", "24000", wav],
                       check=True)
    else:
        os.replace(raw, wav)


def label(nar):
    nar = nar or {}
    return f"{nar.get('engine', 'kokoro')}:{nar.get('voice', 'bm_george')}" + (f"+{nar['fx']}" if nar.get("fx") else "")
