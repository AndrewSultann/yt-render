"""Long videos (16:9): burns phrase captions into the picture, long-form style.

3-5 words at a time (a phrase never splits across a full stop or comma when it can be helped), in the lower third,
white Anton with a dark outline, years in gold. Kept clear of the corners, where Andrew's overlay sits.

usage: python longcaps.py words.json in.mp4 out.mp4 fonts_dir
words.json: as transcribe.py writes it ({"words": [{"w", "s", "e"}, ...]}), or a bare list of those.
"""
import json
import re
import subprocess
import sys

W, H = 1920, 1080
MAX_WORDS = 5
MAX_CHARS = 30
GOLD = "&H0042C5F5&"  # #F5C542 in ASS's BGR order


def t(sec):
    sec = max(0.0, sec)
    h = int(sec // 3600)
    m = int(sec % 3600 // 60)
    s = sec % 60
    return f"{h}:{m:02d}:{s:05.2f}"


def esc(s):
    return s.replace("\\", "\\\\").replace("{", "(").replace("}", ")")


def word_text(w):
    return (w.get("w") or w.get("word") or w.get("text") or "").strip()


def phrases(words):
    """Groups of 3-5 words, broken after punctuation, never longer than MAX_CHARS, never over a long pause."""
    out, cur = [], []
    for i, w in enumerate(words):
        cur.append(w)
        txt = " ".join(word_text(x) for x in cur)
        nxt = words[i + 1] if i + 1 < len(words) else None
        gap = (nxt["s"] - w["e"]) if nxt else 9
        ends = word_text(w)[-1:] in ".!?;:"
        comma = word_text(w)[-1:] == ","
        nxt_len = len(txt) + 1 + len(word_text(nxt)) if nxt else 999
        if (ends or gap > 0.6 or len(cur) >= MAX_WORDS or nxt_len > MAX_CHARS
                or (comma and len(cur) >= 2)):
            out.append(cur)
            cur = []
    if cur:
        out.append(cur)
    return out


def main():
    words_path, src, dst, fonts = sys.argv[1:5]
    data = json.load(open(words_path))
    words = [w for w in (data["words"] if isinstance(data, dict) else data) if word_text(w)]
    groups = phrases(words)
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Anton,74,&H00FFFFFF,&H00FFFFFF,&H00101010,&H78000000,0,0,0,0,100,100,1,0,1,5,2,2,330,330,96,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    for gi, g in enumerate(groups):
        a = g[0]["s"]
        nxt = groups[gi + 1][0]["s"] if gi + 1 < len(groups) else g[-1]["e"] + 1.2
        b = min(g[-1]["e"] + 0.5, nxt - 0.02)  # held a moment after the last word, never over the next phrase
        parts = []
        for w in g:
            txt = esc(word_text(w))
            if re.fullmatch(r"\(?1[0-9]{3}s?[.,!?;:)]*", txt):  # a year, in gold
                parts.append(f"{{\\c{GOLD}}}{txt}{{\\c&H00FFFFFF&}}")
            else:
                parts.append(txt)
        ev.append(f"Dialogue: 0,{t(a)},{t(b)},Cap,,0,0,0,,{{\\fad(60,60)}}{' '.join(parts)}")
    ass = dst.rsplit(".", 1)[0] + ".ass"
    open(ass, "w").write(head + "\n".join(ev) + "\n")
    fdir = f":fontsdir={fonts}" if fonts else ""
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-vf", f"subtitles={ass}{fdir}",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
                    "-c:a", "copy", "-movflags", "+faststart", dst], check=True)
    print(f"longcaps: {len(words)} words in {len(groups)} captions")


if __name__ == "__main__":
    main()
