"""Ours beside theirs at full size, the same beat: the look that found what the numbers missed.

python scripts/side.py <ours.png> <theirs.png> <out.jpg> [--crop x,y,w,h] [--labels OURS,MILL]

Both are scaled to the same height (1920) and put side by side with a label on each. --crop zooms both to the
same region (fractions of the frame, e.g. 0.2,0.3,0.6,0.4) to compare a texture, an outline or a face up close.
Their frame comes from the teardown's work folder (reverse-video's strips.py, or ffmpeg -ss <t> -i video -frames:v 1).
Our frame: node scripts/stills.mjs <frame> --quality 1.
--labels names the two sides (default OURS,THEIRS): OURS,MILL to set a frame beside the worked example's.
"""
import sys
from PIL import Image, ImageDraw, ImageFont

args = [a for a in sys.argv[1:] if not a.startswith('--')]
labels = ['OURS', 'THEIRS']
if '--labels' in sys.argv:
    lv = sys.argv[sys.argv.index('--labels') + 1]
    labels = (lv.split(',') + labels)[:2]
    args = [a for a in args if a != lv]
if len(args) < 3:
    sys.exit(__doc__)
crop = None
if '--crop' in sys.argv:
    crop = [float(x) for x in sys.argv[sys.argv.index('--crop') + 1].split(',')]
    args = [a for a in args if a != sys.argv[sys.argv.index('--crop') + 1]]
ims = []
for p in args[:2]:
    im = Image.open(p).convert('RGB')
    if crop:
        x, y, w, h = crop
        im = im.crop((int(x * im.width), int(y * im.height), int((x + w) * im.width), int((y + h) * im.height)))
    H = 1920 if not crop else 960
    ims.append(im.resize((round(im.width * H / im.height), H), Image.LANCZOS))
out = Image.new('RGB', (ims[0].width + ims[1].width + 12, ims[0].height), (12, 12, 12))
out.paste(ims[0], (0, 0))
out.paste(ims[1], (ims[0].width + 12, 0))
d = ImageDraw.Draw(out)
try:
    font = ImageFont.load_default(size=max(24, out.height // 40))  # Pillow 10.1+
except TypeError:
    font = ImageFont.load_default()
for x, label in ((16, labels[0]), (ims[0].width + 28, labels[1])):
    box = d.textbbox((x, 16), label, font=font)
    d.rectangle((box[0] - 10, box[1] - 8, box[2] + 10, box[3] + 8), fill=(0, 0, 0))
    d.text((x, 16), label, fill=(255, 255, 255), font=font)
out.save(args[2], quality=92)
print(args[2], out.size)
