"""Voices one narrator line to a wav file.

The spec's narrator picks the engine and an optional sound effect:
  {"engine": "kokoro", "voice": "bm_lewis", "speed": 0.92, "fx": "cigar"}
  {"engine": "elevenlabs", "voice": "<voice id>", "model": "eleven_multilingual_v2"}

Kokoro runs here through HyperFrames (free). ElevenLabs needs the ELEVENLABS_API_KEY repository secret.
"cigar" makes a voice lower, warmer and slightly rough: pitched down, more bass, a little saturation,
gentle compression and a small room.
"""
import os
import subprocess
import json
import urllib.error
import urllib.request

HF = ["npx", "--yes", "hyperframes@0.10.15"]

FX = {
    "cigar": "lowshelf=f=140:g=4,equalizer=f=3200:t=q:w=1.2:g=-2.5,volume=9dB,asoftclip=type=tanh,volume=-9dB,"
             "acompressor=threshold=-22dB:ratio=3:attack=8:release=160:makeup=2,aecho=0.85:0.5:32:0.10",
}
PITCH = {"cigar": 0.92}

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


def speak(text, nar, wav, work):
    """Writes the narrator's reading of text to wav (24 kHz mono)."""
    nar = nar or {}
    base = os.path.splitext(wav)[0]
    raw = base + ".raw.wav"
    if nar.get("engine") == "elevenlabs":
        mp3 = base + ".raw.mp3"
        _elevenlabs(text, nar, mp3)
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", mp3, "-ac", "1", "-ar", "24000", raw], check=True)
    else:
        txt = base + ".raw.txt"
        open(txt, "w").write(text)
        subprocess.run(HF + ["tts", "--text-file", txt, "--voice", nar.get("voice", "bm_george"),
                             "--speed", str(nar.get("speed", 1.0)), "--output", raw], check=True)
    chain = fx_chain(nar.get("fx", ""))
    if chain:
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", raw, "-af", chain, "-ac", "1", "-ar", "24000", wav],
                       check=True)
    else:
        os.replace(raw, wav)


def label(nar):
    nar = nar or {}
    return f"{nar.get('engine', 'kokoro')}:{nar.get('voice', 'bm_george')}" + (f"+{nar['fx']}" if nar.get("fx") else "")
