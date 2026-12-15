"""Contact sheet of PNG stills: python scripts/sheet.py <folder> <out.jpg> [cols] [cell_width]

cols: cells a row (default 5). cell_width: each cell's width in pixels (default 360), not the sheet's: 10 columns at
360 make a 3,600 px sheet. Stills named f<frame>.png (stills.mjs) are labelled with their frame and time at 30 fps;
any other PNG is labelled with its file name.
"""
import sys, pathlib
from PIL import Image, ImageDraw
if len(sys.argv) < 3:
    sys.exit(__doc__)
src, dst = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
cols = int(sys.argv[3]) if len(sys.argv) > 3 else 5
w = int(sys.argv[4]) if len(sys.argv) > 4 else 360
files = sorted(src.glob('*.png'))
if not files:
    sys.exit(f'no PNG stills in {src}')
if cols * w > 20000:
    sys.exit(f'{cols} cells of {w} px make a sheet {cols * w} px wide: cell_width is per cell, try {max(120, 3600 // cols)}')


def label(f):
    st = f.stem
    if st[:1] == 'f' and st[1:].isdigit():
        return f'{st}  {int(st[1:]) / 30:.2f}s'
    return st


ims = [Image.open(f).convert('RGB') for f in files]
h = round(w * ims[0].height / ims[0].width)
rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (cols * w, rows * (h + 22)), (20, 20, 20))
d = ImageDraw.Draw(sheet)
for i, (f, im) in enumerate(zip(files, ims)):
    x, y = (i % cols) * w, (i // cols) * (h + 22)
    sheet.paste(im.resize((w, h), Image.LANCZOS), (x, y + 22))
    d.text((x + 6, y + 4), label(f), fill=(230, 230, 230))
sheet.save(dst, quality=90)
print(dst, sheet.size)
