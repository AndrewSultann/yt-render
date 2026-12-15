"""Brightness per 3-second section and overall, the way reverse-video's measure.py reads it (64 px wide, Rec.709
luma, p3/p97, medians), from a video or a folder of stills: a quick check between full measures. Needs numpy and
opencv-python (the reverse-video skill's venv has both).
  python scripts/look.py out/mill/draft7.mp4 [fps=4]
  python scripts/look.py out/stills/
Look per section, not only overall: an average hides a dark opening and a flat middle.
"""
import sys, pathlib, numpy as np, cv2

def per(im):
    sm = cv2.resize(im, (64, max(2, int(64 * im.shape[0] / im.shape[1]))), interpolation=cv2.INTER_AREA)
    rgb = sm[..., ::-1].astype(np.float32)
    y = rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722
    return y.mean() / 255, np.percentile(y, 3) / 255, np.percentile(y, 97) / 255

src = pathlib.Path(sys.argv[1]); rows = []
if src.is_dir():
    for p in sorted(src.glob('*.png')):
        rows.append((p.stem, *per(cv2.imread(str(p)))))
else:
    fps = float(sys.argv[2]) if len(sys.argv) > 2 else 4
    cap = cv2.VideoCapture(str(src)); vf = cap.get(cv2.CAP_PROP_FPS); i = 0; step = vf / fps; nxt = 0.0
    while True:
        ok, im = cap.read()
        if not ok: break
        if i >= nxt:
            rows.append((round(i / vf, 2), *per(im))); nxt += step
        i += 1
L = np.array([r[1] for r in rows]); K = np.array([r[2] for r in rows]); Wt = np.array([r[3] for r in rows])
if not src.is_dir():
    for b in range(0, int(rows[-1][0]) + 1, 3):
        s = [r for r in rows if b <= r[0] < b + 3]
        if s: print(f"{b:2d}-{b+3:2d}s luma {np.mean([r[1] for r in s]):.3f} black {np.median([r[2] for r in s]):.3f} white {np.median([r[3] for r in s]):.3f}  dark {sum(r[1] < 0.25 for r in s)}/{len(s)}")
else:
    for r in rows: print(f"{r[0]} luma {r[1]:.3f} black {r[2]:.3f} white {r[3]:.3f}")
print(f"ALL brightness {L.mean():.3f} black {np.median(K):.3f} white {np.median(Wt):.3f} dark {100*(L<0.25).mean():.1f}% light {100*(L>0.65).mean():.1f}%")
