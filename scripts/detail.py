"""How much detail is in a video's picture: the STYLE.md "detail" row. Measure theirs and ours with this same script.

python scripts/detail.py <video.mp4> [--step 1.0]

On full-size frames every --step seconds, cropped to the part above the captions (the top 62%, so caption edges don't
count as picture), it prints two numbers:
- edge pixels: the share of pixels on an edge (Canny 80/160). The row to use. Busy, dressed sets score high: the
  worked example's reference 4.3 to 5.7%, the worked example (mill) 3.1%, a test film with plain walls 1.2 to 1.6%.
- Laplacian variance: sharpness. Don't compare it across sources: it measures the encoder and the engine more than
  the set (the reference's YouTube frames read 971 to 1,014, mill's renders 66, a test film 43 to 51).
Always at full size: a half-size render reads sharper. Needs opencv (reverse-video's venv has it).
"""
import sys
import numpy as np
import cv2

if len(sys.argv) < 2 or sys.argv[1].startswith('--'):
    sys.exit(__doc__)
p = sys.argv[1]
step = float(sys.argv[sys.argv.index('--step') + 1]) if '--step' in sys.argv else 1.0
cap = cv2.VideoCapture(p)
if not cap.isOpened():
    sys.exit(f"can't open {p}")
fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
lap, edge = [], []
i, nxt = 0, 0.0
while True:
    ok, im = cap.read()
    if not ok:
        break
    if i / fps >= nxt:
        g = cv2.cvtColor(cv2.resize(im, (1080, 1920)), cv2.COLOR_BGR2GRAY)
        g = g[:int(0.62 * 1920)]
        lap.append(cv2.Laplacian(g, cv2.CV_64F).var())
        edge.append((cv2.Canny(g, 80, 160) > 0).mean() * 100)
        nxt += step
    i += 1
if not lap:
    sys.exit(f'no frames read from {p}')
print(f'{p}: edge pixels median {np.median(edge):.2f}% (p10 {np.percentile(edge, 10):.2f}, p90 {np.percentile(edge, 90):.2f}), '
      f'laplacian median {np.median(lap):.0f} (p10 {np.percentile(lap, 10):.0f}, p90 {np.percentile(lap, 90):.0f}), {len(lap)} frames')
