"""Voice tone the way reverse-video's measure.py reads it (low / presence / air re 1 kHz, over the words),
so an EQ chain can be tried without a full render and measure.

python scripts/tone.py --film <name> [audio] ["ffmpeg -af chain"]      (default audio: public/<name>/voice.wav)

A number to compare, not a target to chase: a reference recorded on a real microphone measures differently from a
synthetic voice, and pushing an AI voice's EQ to match it brings out a metallic edge. Judge the voice by ear.
"""
import json, math, subprocess, sys
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from _common import Film, film_name, args_without_film
import numpy as np
from scipy.signal import welch

f_ = Film(film_name())
rest = args_without_film()
src = rest[0] if rest else str(f_.voice)
af = rest[1] if len(rest) > 1 else ''
sr = 16000
cmd = ['ffmpeg', '-hide_banner', '-v', 'error', '-i', src] + (['-af', af] if af else []) + ['-ac', '1', '-ar', str(sr), '-f', 'f32le', '-']
a = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, dtype=np.float32)
words = json.loads(f_.words.read_text(encoding='utf-8'))
x = np.concatenate([a[int(w['s'] * sr):int(w['e'] * sr)] for w in words])
f, p = welch(x, sr, nperseg=2048)
band = lambda lo, hi: float(p[(f >= lo) & (f < hi)].sum() + 1e-12)
mid = band(800, 1250)
print(f"low {10 * math.log10(band(63, 200) / mid):+.1f}  presence {10 * math.log10(band(2000, 5000) / mid):+.1f}  air {10 * math.log10(band(5000, 7900) / mid):+.1f}")
