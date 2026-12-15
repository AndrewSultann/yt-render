"""Why did measure.py call a cut here? Prints the cut detector's per-frame score around given times.

usage: python scripts/cutspots.py work/draft29 14.1 21.9 35.6 [--win 0.5]

s = 2*D + HD (measure.py's frame-change score), base = its median over +-0.4 s, and the detector's line
3.5*base + 0.03: a frame above the line (and a local peak) starts a cut. A camera move reads as movement,
not a cut, when its frames rise together so the median rises with them.
"""
import sys
from pathlib import Path

import numpy as np

wd = Path(sys.argv[1])
args = sys.argv[2:]
win = 0.5
if "--win" in args:
    i = args.index("--win")
    win = float(args[i + 1])
    del args[i:i + 2]
p = next((wd / "cache").glob("pass1*.npz"))
z = np.load(p)
d, hd = z["d"], z["hd"]
s = d * 2.0 + hd
fps = 30.0
w = int(round(fps * 0.4))
pad = np.pad(s, (w, w), mode="edge")
base = np.array([np.median(pad[i:i + 2 * w + 1]) for i in range(len(s))])
line = 3.5 * base + 0.03
for t in map(float, args):
    print(f"== {t:.2f} s")
    a, b = int((t - win) * fps), int((t + win) * fps)
    for f in range(max(1, a), min(len(s), b)):
        flag = " <-- over" if s[f] > line[f] and s[f] >= 0.06 else ""
        bar = "#" * int(min(60, s[f] * 200))
        print(f"  {f / fps:6.2f}  s {s[f]:.3f}  line {line[f]:.3f}  {bar}{flag}")
