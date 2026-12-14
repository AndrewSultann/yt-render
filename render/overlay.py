"""Long videos: puts Andrew's overlay (a small round portrait) in one corner for the whole video.

The pose changes every few pictures, with a short cross-fade, looping through the look's poses in order;
the look's "final" pose takes over on the last picture. Images: overlays/<look>-<n>.png in this repository.

usage: python overlay.py spec.json clips.json in.mp4 out.mp4
spec["overlay"] = {"poses": ["a-1", ...], "final": "a-final", "every": 4, "width": 230, "margin": 36,
                   "corner": "bottom-right"}
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
FADE = 0.35


def segments(lens, poses, final, every):
    """[(pose, start, end)] for the whole video: a pose per group of pictures, the final pose on the last one."""
    starts, t = [], 0.0
    for d in lens:
        starts.append(t)
        t += d
    total = t
    out = []
    n = len(lens)
    last = n - 1 if final and n > 1 else n
    k = 0
    for g in range(0, last, every):
        a = starts[g]
        b = starts[min(g + every, last)] if min(g + every, last) < n else total
        out.append([poses[k % len(poses)], a, b])
        k += 1
    if last < n:
        out.append([final, starts[last], total])
    # a short last group (under 2 pictures' worth) joins the one before, so poses never flash by
    merged = []
    for seg in out:
        if merged and seg[2] - seg[1] < 4.0 and seg[0] != final:
            merged[-1][2] = seg[2]
        else:
            merged.append(seg)
    return merged, total


def main():
    spec_path, clips_path, src, dst = sys.argv[1:5]
    spec = json.load(open(spec_path))
    ov = spec.get("overlay") or {}
    lens = json.load(open(clips_path))
    if not ov.get("poses") or not lens:
        os.replace(src, dst)
        print("overlay: none")
        return
    segs, total = segments(lens, ov["poses"], ov.get("final"), int(ov.get("every", 4)))
    w, m = int(ov.get("width", 230)), int(ov.get("margin", 36))
    corner = ov.get("corner", "bottom-right")
    x = f"W-w-{m}" if "right" in corner else str(m)
    y = f"H-h-{m}" if "bottom" in corner else str(int(ov.get("margin_top", m)))  # Shorts: below YouTube's top icons

    args = ["ffmpeg", "-loglevel", "error", "-y", "-i", src]
    chains, last = [], "[0:v]"
    for i, (pose, a, b) in enumerate(segs):
        img = os.path.join(HERE, "..", "overlays", f"{pose}.png")
        if not os.path.exists(img):
            sys.exit(f"overlay: missing image {pose}.png")
        d = b - a + (FADE if i < len(segs) - 1 else 0)  # overlaps the next pose by the fade
        args += ["-loop", "1", "-framerate", "24", "-t", f"{d:.3f}", "-i", img]
        f = [f"scale={w}:-1:flags=lanczos", "format=rgba"]
        if i > 0:
            f.append(f"fade=t=in:st=0:d={FADE}:alpha=1")
        f.append(f"fade=t=out:st={max(0.0, d - FADE):.3f}:d={FADE}:alpha=1")  # the last one fades out too
        f.append(f"setpts=PTS-STARTPTS+{a:.3f}/TB")
        chains.append(f"[{i + 1}:v]" + ",".join(f) + f"[o{i}]")
        nxt = f"[v{i}]"
        chains.append(f"{last}[o{i}]overlay=x={x}:y={y}:eof_action=pass:format=auto{nxt}")
        last = nxt
    graph = ";".join(chains)
    args += ["-filter_complex", graph, "-map", last, "-map", "0:a?", "-c:v", "libx264", "-preset", "veryfast",
             "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", dst]
    subprocess.run(args, check=True)
    print(f"overlay: {len(segs)} poses over {total:.1f}s ({', '.join(s[0] for s in segs)})")


if __name__ == "__main__":
    main()
