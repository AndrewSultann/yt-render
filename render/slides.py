"""Story videos: turns still paintings into the picture track, one image per narrator line.

usage: python slides.py spec.json work_dir

Each line is voiced first (Kokoro, the spec's narrator), so each image stays on screen exactly as long as its
line takes to say, plus a short breath (the last one longer, so the ending lands). Every image gets a slow,
smooth camera move (alternately pushing in and pulling out, with a slight drift). Writes part<i>.mp4 for each
image, clips.json (their lengths), the voiced lines (line<i>.wav, reused by narrate.py) and source.mp4.
"""
import json
import os
import subprocess
import sys

import voice as V

HF = ["npx", "--yes", "hyperframes@0.10.15"]
FPS = 24
LEAD_IN = 0.25   # narrate.py starts each line this long after its clip starts
BREATH = 0.45    # pause after each line
LAST_HOLD = 1.6  # extra time on the final image


def run(cmd):
    subprocess.run(cmd, check=True)


def duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                         capture_output=True, text=True, check=True).stdout.strip()
    return float(out)


def fetch(url, dest):
    if url.startswith("file://"):
        run(["cp", url[7:], dest])
    else:
        run(["curl", "-sSL", "--fail", "--retry", "3", "-o", dest, url])


def move(k, frames):
    """ffmpeg zoompan expressions for image k: push in on even images, pull out on odd ones, drifting a little."""
    zin = f"1.0+0.10*on/{frames}"
    zout = f"1.10-0.10*on/{frames}"
    drift = ["-0.03", "0.03", "0", "0.02"][k % 4]
    z = zin if k % 2 == 0 else zout
    x = f"(iw-iw/zoom)/2+({drift})*iw*on/{frames}"
    y = "(ih-ih/zoom)/2"
    return z, x, y


def main():
    spec_path, work = sys.argv[1:3]
    spec = json.load(open(spec_path))
    slides = spec["slides"]
    lines = [ln for ln in spec["lines"] if not ln.get("speaker")]
    nar = spec.get("narrator") or {}
    wide = spec.get("aspect") == "16:9"
    if len(slides) != len(lines):
        sys.exit(f"slides: {len(slides)} images but {len(lines)} lines")

    V.prepare([ln["text"] for ln in lines], nar, work)
    lens = []
    for i, (url, ln) in enumerate(zip(slides, lines)):
        txt, wav = os.path.join(work, f"line{i}.txt"), os.path.join(work, f"line{i}.wav")
        V.speak(ln["text"], nar, wav, work)
        open(txt, "w").write(ln["text"])
        length = LEAD_IN + duration(wav) + BREATH + (LAST_HOLD if i == len(slides) - 1 else 0)
        frames = max(FPS, round(length * FPS))
        length = frames / FPS
        img = os.path.join(work, f"img{i}")
        fetch(url, img)
        z, x, y = move(i, frames)
        if wide:  # long video: 16:9 at 1920x1080 (the picture is scaled up a little first, so the zoom stays sharp)
            vf = (f"scale=2304:1296:force_original_aspect_ratio=increase,crop=2304:1296,setsar=1,"
                  f"zoompan=z='{z}':x='{x}':y='{y}':d={frames}:s=1920x1080:fps={FPS},format=yuv420p")
        else:
            vf = (f"scale=1440:2560:force_original_aspect_ratio=increase,crop=1440:2560,setsar=1,"
                  f"zoompan=z='{z}':x='{x}':y='{y}':d={frames}:s=720x1280:fps={FPS},format=yuv420p")
        run(["ffmpeg", "-loglevel", "error", "-y", "-loop", "1", "-framerate", str(FPS), "-i", img,
             "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-filter_complex", f"[0:v]{vf}[v]",
             "-map", "[v]", "-map", "1:a", "-frames:v", str(frames), "-t", f"{length:.3f}",
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p",
             "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "192k", os.path.join(work, f"part{i}.mp4")])
        lens.append(duration(os.path.join(work, f"part{i}.mp4")))

    with open(os.path.join(work, "parts.txt"), "w") as f:
        for i in range(len(slides)):
            f.write(f"file '{os.path.join(work, f'part{i}.mp4')}'\n")
    json.dump(lens, open(os.path.join(work, "clips.json"), "w"))
    run(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", os.path.join(work, "parts.txt"),
         "-c", "copy", os.path.join(work, "source.mp4")])
    print(f"slides: {len(slides)} images, {sum(lens):.1f}s, voice {V.label(nar)}")


if __name__ == "__main__":
    main()
