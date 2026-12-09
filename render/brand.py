"""Wraps a finished video in the channel's branded post template (9:16):
top band (logo, series name, "Episode 7", "Watch full episodes on YouTube under", YouTube icon + channel name),
the video in the middle, a bold line of text at the bottom. Then sends it back to the server.

usage: python brand.py spec.json workdir      env: JOB, RENDER_SECRET
"""
import hashlib
import hmac
import json
import os
import subprocess
import sys
import time
import urllib.request

from PIL import Image, ImageDraw, ImageFont

W, H = 1080, 1920
AREAS = {"wide": 608, "square": 1080, "tall": 1350}          # height of the video in the middle
OVERLAY_H = 640                                              # 'overlay' / 'intro': the whole video, branding on a fade at the top
GF = "https://github.com/google/fonts/raw/main/ofl/"
FONTS = {                                                    # file, variation (for variable fonts)
    "cinzel": ("cinzel/Cinzel%5Bwght%5D.ttf", 700),
    "anton": ("anton/Anton-Regular.ttf", None),
    "bebas": ("bebasneue/BebasNeue-Regular.ttf", None),
    "montserrat": ("montserrat/Montserrat%5Bwght%5D.ttf", 800),
    "playfair": ("playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf", 700),
    "dmserif": ("dmserifdisplay/DMSerifDisplay-Regular.ttf", None),
}
HEAVY = ("montserrat/Montserrat%5Bwght%5D.ttf", 900)        # the bottom line (weight axis)


def log(*a):
    print("[brand]", *a, flush=True)


def fetch(url, path):
    if not os.path.exists(path):
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 ThePlus-render"})
        with urllib.request.urlopen(req, timeout=120) as r, open(path, "wb") as f:
            f.write(r.read())
    return path


def font_file(work, key):
    rel, var = key
    path = os.path.join(work, rel.split("/")[-1].replace("%5B", "[").replace("%5D", "]"))
    try:
        fetch(GF + rel, path)
        return path, var
    except Exception as ex:  # noqa: BLE001
        log("font download failed:", ex)
    for d in ("/usr/share/fonts", os.path.expanduser("~/.fonts")):
        for root, _, files in os.walk(d):
            for f in files:
                if f.lower().startswith(rel.split("/")[0][:5].lower()) and f.endswith(".ttf"):
                    return os.path.join(root, f), var
    return None, None


def load(spec_font, size):
    path, var = spec_font
    if not path:
        return ImageFont.load_default(size)
    f = ImageFont.truetype(path, size)
    if var:
        try:
            f.set_variation_by_axes([var])      # weight axis of a variable font
        except Exception:  # noqa: BLE001
            pass
    return f


def hexrgb(h, alpha=255):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (alpha,)


def fit(draw, text, font_spec, start, max_w, spacing=0.0, min_size=18):
    """Largest font size (from `start` down) at which the text fits max_w."""
    size = start
    while size > min_size:
        f = load(font_spec, size)
        if text_w(draw, text, f, spacing * size) <= max_w:
            return f, size
        size -= 2
    return load(font_spec, min_size), min_size


def text_w(draw, text, font, track=0.0):
    if not text:
        return 0
    return sum(draw.textlength(ch, font=font) for ch in text) + track * max(0, len(text) - 1)


def draw_tracked(draw, x, y, text, font, fill, track):
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill)
        x += draw.textlength(ch, font=font) + track
    return x


def top_band(spec, band_h, fonts, work, fade=False, auto=False):
    if fade:   # background colour fading from strong at the top to clear, so the video shows through
        img = Image.new("RGBA", (W, band_h), (0, 0, 0, 0))
        base = hexrgb(spec["bg"])[:3]
        grad = Image.new("RGBA", (1, band_h))
        for yy in range(band_h):
            grad.putpixel((0, yy), base + (int(235 * max(0.0, 1 - (yy / band_h) ** 1.6)),))
        img = grad.resize((W, band_h))
    else:
        img = Image.new("RGBA", (W, band_h), hexrgb(spec["bg"]))
    d = ImageDraw.Draw(img)
    fg, ac = hexrgb(spec["text"]), hexrgb(spec["accent"])
    blocks = []                       # (height, painter) stacked and centred

    logo = None
    if spec.get("logo_url") and spec.get("area") != "tall":
        try:
            lp = fetch(spec["logo_url"], os.path.join(work, "logo"))
            logo = Image.open(lp).convert("RGBA")
        except Exception as ex:  # noqa: BLE001
            log("logo failed:", ex)
    scale = band_h / 790                                       # everything is designed for the 'wide' band

    if logo:
        lh = int(min(band_h * 0.34, 270 * scale + 40))
        lw = int(logo.width * lh / logo.height)
        if lw > W * 0.6:
            lw = int(W * 0.6)
            lh = int(logo.height * lw / logo.width)
        logo_r = logo.resize((max(1, lw), max(1, lh)), Image.LANCZOS)
        blocks.append((lh, lambda y, im=logo_r: img.alpha_composite(im, ((W - im.width) // 2, y))))

    title = (spec.get("title") or "").upper()
    if title:
        tf, ts = fit(d, title, fonts["main"], int(110 * max(scale, 0.55)), W * 0.88, spacing=0.12)
        track = ts * 0.12
        th = int(ts * 1.05)

        def paint_title(y, t=title, f=tf, tr=track):
            x = (W - text_w(d, t, f, tr)) / 2
            draw_tracked(d, x, y, t, f, fg, tr)
        blocks.append((th, paint_title))

    line = (spec.get("line") or "").upper()
    if line:
        num = str(spec.get("number", ""))
        parts = line.split("{N}") if "{N}" in line else [line]
        lf, ls = fit(d, line.replace("{N}", num), fonts["main"], int(64 * max(scale, 0.55)), W * 0.62, spacing=0.06)
        nf = load(fonts["main"], int(ls * 1.35))
        track = ls * 0.06
        lh = int(ls * 1.4)

        def paint_line(y, parts=parts, lf=lf, nf=nf, tr=track, ls=ls):
            widths = sum(text_w(d, p, lf, tr) for p in parts) + (text_w(d, num, nf) + ls * 0.3 if len(parts) > 1 else 0)
            x = (W - widths) / 2
            dash = W * 0.08
            cy = y + ls * 0.62
            d.line([(x - dash - ls * 0.6, cy), (x - ls * 0.5, cy)], fill=fg, width=max(2, int(ls * 0.06)))
            for i, p in enumerate(parts):
                x = draw_tracked(d, x, y + (lh - ls) * 0.3, p, lf, fg, tr)
                if i < len(parts) - 1:
                    x += ls * 0.15
                    d.text((x, y + (lh - ls) * 0.3 - ls * 0.22), num, font=nf, fill=ac)
                    x += text_w(d, num, nf) + ls * 0.15
            d.line([(x + ls * 0.5, cy), (x + dash + ls * 0.6, cy)], fill=fg, width=max(2, int(ls * 0.06)))
        blocks.append((lh, paint_line))

    note = (spec.get("note") or "").upper()
    if note:
        nf2, ns = fit(d, note, fonts["main"], int(30 * max(scale, 0.6)), W * 0.86, spacing=0.18)
        tr2 = ns * 0.18
        blocks.append((int(ns * 1.5), lambda y, t=note, f=nf2, tr=tr2: draw_tracked(d, (W - text_w(d, t, f, tr)) / 2, y, t, f, fg, tr)))

    yt = spec.get("yt_name") or ""
    if yt:
        yf, ys = fit(d, yt, fonts["main"], int(44 * max(scale, 0.6)), W * 0.7)
        ih = int(ys * 0.95)
        iw = int(ih * 1.42)

        def paint_yt(y, t=yt, f=yf, ys=ys, ih=ih, iw=iw):
            total = iw + ys * 0.45 + text_w(d, t, f)
            x = (W - total) / 2
            d.rounded_rectangle([x, y + ys * 0.12, x + iw, y + ys * 0.12 + ih], radius=ih * 0.25, fill=(255, 0, 0, 255))
            cx, cy, s = x + iw / 2, y + ys * 0.12 + ih / 2, ih * 0.22
            d.polygon([(cx - s * 0.8, cy - s), (cx - s * 0.8, cy + s), (cx + s * 1.1, cy)], fill=(255, 255, 255, 255))
            d.text((x + iw + ys * 0.45, y), t, font=f, fill=fg)
        blocks.append((int(ys * 1.3), paint_yt))

    gap = int(18 * max(scale, 0.5))
    total = sum(h for h, _ in blocks) + gap * max(0, len(blocks) - 1)
    if total > band_h * 0.92 and blocks:                     # too tall: shrink the logo first, then drop it
        blocks = [b for b in blocks if b[0] < band_h * 0.3] if logo else blocks
        total = sum(h for h, _ in blocks) + gap * max(0, len(blocks) - 1)
    pad = int(46 * max(scale, 0.6))
    if auto:                         # the band is only as tall as its content
        y = pad
    else:
        y = max(0, (band_h - total) // 2) if not fade else int(band_h * 0.07)
    for h, paint in blocks:
        paint(y)
        y += h + gap
    if auto:
        used = min(band_h, (total + 2 * pad) if blocks else 0) // 2 * 2
        return img.crop((0, 0, W, used)) if used else None
    return img


def bottom_band(spec, band_h, fonts, auto=False):
    img = Image.new("RGBA", (W, band_h), hexrgb(spec["bg"]))
    text = (spec.get("bottom") or "").upper().strip()
    if not text or band_h < 60:
        return None if auto else img
    d = ImageDraw.Draw(img)
    size = min(96, int(band_h * 0.28))
    while size > 30:
        f = load(fonts["heavy"], size)
        words, lines, cur = text.split(), [], ""
        for w in words:
            t = (cur + " " + w).strip()
            if d.textlength(t, font=f) <= W * 0.88:
                cur = t
            else:
                if cur:
                    lines.append(cur)
                cur = w
        if cur:
            lines.append(cur)
        if len(lines) <= 2 and all(d.textlength(l, font=f) <= W * 0.9 for l in lines):
            break
        size -= 4
    lh = int(size * 1.12)
    if auto:
        pad = int(size * 0.7)
        band_h = (lh * min(2, len(lines)) + 2 * pad) // 2 * 2
        img = Image.new("RGBA", (W, band_h), hexrgb(spec["bg"]))
        d = ImageDraw.Draw(img)
    y = (band_h - lh * min(2, len(lines))) // 2
    for l in lines[:2]:
        d.text(((W - d.textlength(l, font=f)) / 2, y), l, font=f, fill=hexrgb(spec["text"]))
        y += lh
    return img


def sign(payload):
    job, ts = os.environ["JOB"], str(int(time.time()))
    sig = hmac.new(os.environ["RENDER_SECRET"].encode(), f"brand-{job}.{ts}.{payload}".encode(), hashlib.sha256).hexdigest()
    return job, ts, sig


def post(cb, fields, file=None):
    if not cb:
        log("no callback", fields.get("error", ""))
        return
    cmd = ["curl", "-sS", "--fail-with-body", "--retry", "3", "--retry-all-errors", "-X", "POST", cb]
    for k, v in fields.items():
        cmd += ["--form-string", f"{k}={v}"]
    if file:
        cmd += ["-F", f"video=@{file};type=video/mp4"]
    p = subprocess.run(cmd, capture_output=True, text=True)
    log("server:", (p.stdout or p.stderr).strip()[:200])
    if p.returncode != 0:
        raise RuntimeError("server refused: " + (p.stdout or p.stderr)[:200])


def main():
    spec = json.load(open(sys.argv[1]))
    work = sys.argv[2]
    os.makedirs(work, exist_ok=True)
    cb, test = spec.get("callback", ""), "1" if spec.get("test") else "0"
    try:
        src = spec["video_url"]
        if not src.startswith("/"):
            src = fetch(src, os.path.join(work, "video.mp4"))
        fonts = {"main": font_file(work, FONTS.get(spec.get("font"), FONTS["cinzel"])), "heavy": font_file(work, HEAVY)}
        area = spec.get("area")
        out = os.path.join(os.environ.get("GITHUB_WORKSPACE", work), "out", "post.mp4")
        os.makedirs(os.path.dirname(out), exist_ok=True)
        tail = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-maxrate", "6000k", "-bufsize", "12000k",
                "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-movflags", "+faststart", out]
        if area in ("overlay", "intro"):
            top = top_band(spec, OVERLAY_H, fonts, work, fade=True)
            tp = os.path.join(work, "top.png")
            top.save(tp)
            fade = ",fade=t=out:st=3:d=0.7:alpha=1" if area == "intro" else ""
            vf = (f"[0:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1,fps=30[v0];"
                  f"[1:v]format=rgba{fade}[t];[v0][t]overlay=0:0:shortest=1[v]")
            cmd = ["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-loop", "1", "-framerate", "30", "-i", tp,
                   "-filter_complex", vf, "-map", "[v]", "-map", "0:a:0?"]
            if int(spec.get("max_len") or 0) > 0:
                cmd += ["-t", str(int(spec["max_len"]))]
            subprocess.run(cmd + ["-shortest"] + tail, check=True)
            fh = hashlib.sha256(open(out, "rb").read()).hexdigest()
            job, ts, sig = sign(f"{fh}.{test}")
            post(cb, {"job": job, "ts": ts, "sig": sig, "test": test}, out)
            return
        if area == "auto":   # bands only as tall as their text; the video gets everything else
            top = top_band(spec, 620, fonts, work, auto=True)
            bot = bottom_band(spec, 400, fonts, auto=True)
            top = top if top is not None else Image.new("RGBA", (W, 2), hexrgb(spec["bg"]))
            bot = bot if bot is not None else Image.new("RGBA", (W, 2), hexrgb(spec["bg"]))
            top_h, bot_h = top.height, bot.height
            vh = (H - top_h - bot_h) // 2 * 2
        else:
            vh = AREAS.get(area, 608)
            rest = H - vh
            top_h = int(rest * 0.6) // 2 * 2
            bot_h = rest - top_h
            top = top_band(spec, top_h, fonts, work)
            bot = bottom_band(spec, bot_h, fonts)
        tp, bp = os.path.join(work, "top.png"), os.path.join(work, "bottom.png")
        top.save(tp)
        bot.save(bp)
        out = os.path.join(os.environ.get("GITHUB_WORKSPACE", work), "out", "post.mp4")
        os.makedirs(os.path.dirname(out), exist_ok=True)
        bg = spec["bg"].lstrip("#")
        vf = (f"color=c=0x{bg}:s={W}x{H}:r=30[base];"
              f"[0:v]scale={W}:{vh}:force_original_aspect_ratio=increase,crop={W}:{vh},setsar=1,fps=30[mid];"
              f"[base][1:v]overlay=0:0:shortest=0[b1];[b1][mid]overlay=0:{top_h}:shortest=1[b2];[b2][2:v]overlay=0:{top_h + vh}[v]")
        cmd = ["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-loop", "1", "-i", tp, "-loop", "1", "-i", bp,
               "-filter_complex", vf, "-map", "[v]", "-map", "0:a:0?"]
        if int(spec.get("max_len") or 0) > 0:
            cmd += ["-t", str(int(spec["max_len"]))]
        cmd += ["-shortest", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-maxrate", "6000k", "-bufsize", "12000k",
                "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-movflags", "+faststart", out]
        log(" ".join(cmd)[:300])
        subprocess.run(cmd, check=True)
        fh = hashlib.sha256(open(out, "rb").read()).hexdigest()
        job, ts, sig = sign(f"{fh}.{test}")
        post(cb, {"job": job, "ts": ts, "sig": sig, "test": test}, out)
    except Exception as ex:  # noqa: BLE001
        log("FAILED:", ex)
        msg = str(ex).replace("\n", " ")[:480]
        job, ts, sig = sign(msg)
        try:
            post(cb, {"job": job, "ts": ts, "sig": sig, "test": test, "error": msg})
        except Exception as ex2:  # noqa: BLE001
            log("could not report:", ex2)
        sys.exit(1)


if __name__ == "__main__":
    main()
