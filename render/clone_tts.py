"""Reads many lines in a cloned voice with Chatterbox, loading the model once.

Runs in its own Python environment (render/requirements-clone.txt), so its packages never clash with
Whisper and Kokoro. Called by voice.py; not meant to be run by hand.

usage: python clone_tts.py job.json
job.json: {"model": "turbo"|"standard", "ref": "voice.wav", "exaggeration": 0.5, "cfg": 0.5,
           "items": [{"text": "...", "out": "/path/line.wav"}, ...]}
Writes each wav at the model's own sample rate and prints one timing line per item.
"""
import json
import os
import sys
import time

os.environ.setdefault("HF_HUB_CACHE", os.path.expanduser("~/.cache/clone-hf"))

import torch  # noqa: E402
import torchaudio  # noqa: E402


def load(kind):
    if kind == "standard":
        from chatterbox.tts import ChatterboxTTS
        return ChatterboxTTS.from_pretrained(device="cpu")
    from chatterbox.tts_turbo import ChatterboxTurboTTS
    return ChatterboxTurboTTS.from_pretrained(device="cpu")


def main():
    job = json.load(open(sys.argv[1]))
    torch.set_num_threads(max(1, os.cpu_count() or 1))
    kind = "standard" if job.get("model") == "standard" else "turbo"
    t0 = time.time()
    model = load(kind)
    print(f"clone: {kind} model loaded in {time.time() - t0:.1f}s", flush=True)
    model.prepare_conditionals(job["ref"], exaggeration=float(job.get("exaggeration", 0.5)))
    for it in job["items"]:
        t = time.time()
        args = {}
        if kind == "standard":
            args = {"exaggeration": float(job.get("exaggeration", 0.5)), "cfg_weight": float(job.get("cfg", 0.5))}
        with torch.inference_mode():
            wav = model.generate(it["text"], **args)
        torchaudio.save(it["out"], wav, model.sr)
        secs = wav.shape[-1] / model.sr
        print(f"clone: {secs:.1f}s of speech in {time.time() - t:.1f}s  ({it['text'][:50]!r})", flush=True)


if __name__ == "__main__":
    main()
