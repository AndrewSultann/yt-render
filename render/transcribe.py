"""Word-level timings for an episode.

Whisper listens to the audio and returns every spoken word with its start and end time.
The script (what the episode was supposed to say) is then lined up against what Whisper heard,
so names like "Vivienne" are spelled correctly while the timing comes from the real audio.

usage: python transcribe.py audio.wav spec.json words.json
"""
import difflib
import json
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from voice import shown  # noqa: E402
import re
import sys

import soundfile as sf
from faster_whisper import WhisperModel


def norm(w):
    return re.sub(r"[^a-z0-9']", "", w.lower())


def whisper_words(audio, names, model_name):
    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    prompt = ", ".join(names) if names else None
    samples, rate = sf.read(audio, dtype="float32")  # 16 kHz mono wav made by ffmpeg; avoids PyAV version issues
    if samples.ndim > 1:
        samples = samples.mean(axis=1)
    assert rate == 16000, f"expected 16 kHz audio, got {rate}"
    segments, _ = model.transcribe(samples, language="en", word_timestamps=True, initial_prompt=prompt,
                                   vad_filter=True, beam_size=5)
    out = []
    for seg in segments:
        for w in seg.words or []:
            text = w.word.strip()
            if text:
                out.append({"w": text, "s": round(w.start, 3), "e": round(w.end, 3)})
    return out


def align(script_words, heard):
    """Gives each script word the time of the matching heard word; fills gaps by spreading time evenly."""
    a = [norm(w) for w in script_words]
    b = [norm(h["w"]) for h in heard]
    sm = difflib.SequenceMatcher(a=a, b=b, autojunk=False)
    times = [None] * len(script_words)
    matched = 0
    for blk in sm.get_matching_blocks():
        for k in range(blk.size):
            h = heard[blk.b + k]
            times[blk.a + k] = (h["s"], h["e"])
            matched += 1
    ratio = matched / max(1, len(script_words))
    # fill unmatched words between known neighbours
    i = 0
    n = len(times)
    while i < n:
        if times[i] is not None:
            i += 1
            continue
        j = i
        while j < n and times[j] is None:
            j += 1
        lo = times[i - 1][1] if i > 0 else (heard[0]["s"] if heard else 0.0)
        hi = times[j][0] if j < n else (heard[-1]["e"] if heard else lo + 0.4 * (j - i))
        if hi <= lo:
            hi = lo + 0.3 * (j - i)
        step = (hi - lo) / (j - i)
        for k in range(i, j):
            times[k] = (round(lo + (k - i) * step, 3), round(lo + (k - i + 1) * step, 3))
        i = j
    return [{"w": w, "s": t[0], "e": t[1]} for w, t in zip(script_words, times)], ratio


def main():
    audio, spec_path, out_path = sys.argv[1:4]
    spec = json.load(open(spec_path))
    heard = whisper_words(audio, spec.get("names", []), spec.get("whisper_model", "small.en"))
    lines = spec.get("lines", [])
    script_words, line_of = [], []
    for li, line in enumerate(lines):
        for w in shown(line["text"]).split():
            script_words.append(w)
            line_of.append(li)

    words, ratio = align(script_words, heard) if script_words and heard else ([], 0.0)
    source = "script"
    if ratio < 0.55:
        # The video did not say the script closely enough: show what was actually said.
        words = [{"w": h["w"], "s": h["s"], "e": h["e"]} for h in heard]
        line_of = []
        source = "heard"
    for k, w in enumerate(words):
        w["line"] = line_of[k] if k < len(line_of) else None
    json.dump({"source": source, "match": round(ratio, 2), "words": words, "heard": heard}, open(out_path, "w"), indent=1)
    print(f"transcribe: {len(heard)} heard words, script match {ratio:.0%}, using {source}")


if __name__ == "__main__":
    main()
