"""Cuts campaign clips from one long video (stream, podcast, YouTube video).

download -> loudness map -> transcript (whole video, or the loudest stretches of a long one)
-> moment picker (GitHub Models, free with the workflow token; loudness fallback)
-> 9:16 clips with word-by-word captions and a hook line -> each clip is sent to the server.

usage: python clips.py spec.json workdir
env:   SOURCE, RENDER_SECRET, GITHUB_TOKEN (models: read), optional YTDLP_COOKIES, CLIPS_WORDS (test: skip Whisper)
"""
import hashlib
import hmac
import json
import math
import os
import re
import subprocess
import sys
import time
import urllib.request

import numpy as np
import soundfile as sf

W, H = 1080, 1920
MODEL_URL = "https://models.github.ai/inference/chat/completions"
LLM = "openai/gpt-4.1-mini"
FONT_URL = "https://github.com/google/fonts/raw/main/ofl/anton/Anton-Regular.ttf"


def log(*a):
    print("[clips]", *a, flush=True)


def run(cmd, **kw):
    log(" ".join(str(c) for c in cmd)[:300])
    return subprocess.run(cmd, check=True, **kw)


def probe_duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                         capture_output=True, text=True, check=True).stdout.strip()
    return float(out or 0)


def probe_size(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                          "-of", "csv=p=0:s=x", path], capture_output=True, text=True, check=True).stdout.strip()
    w, h = out.split("x")[:2]
    return int(w), int(h)


# ---------------------------------------------------------------- download

def download(url, work):
    """Returns the path of the downloaded video. Google Drive via gdown, direct files via curl, the rest via yt-dlp."""
    out = os.path.join(work, "source.mp4")
    if url.startswith("file://"):
        return url[7:]
    if "drive.google.com" in url or "docs.google.com" in url:
        import gdown
        got = gdown.download(url, out, quiet=False, fuzzy=True)
        if not got or not os.path.exists(out):
            raise RuntimeError("Google Drive refused the download: share the file as 'Anyone with the link'")
        return out
    if re.search(r"\.(mp4|mov|mkv|webm)(\?|$)", url, re.I) or "dropbox.com" in url or "dropboxusercontent.com" in url:
        run(["curl", "-sSL", "--fail", "--retry", "3", "-o", out, url])
        return out
    cmd = ["yt-dlp", "--no-playlist", "--no-progress", "-f", "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]/b",
           "--merge-output-format", "mp4", "-o", out, "--js-runtimes", "node", url]
    cookies = os.environ.get("YTDLP_COOKIES", "").strip()
    if cookies:
        cpath = os.path.join(work, "cookies.txt")
        open(cpath, "w").write(cookies + "\n")
        cmd[1:1] = ["--cookies", cpath]
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0 or not os.path.exists(out):
        err = (p.stderr or p.stdout or "").strip().splitlines()
        msg = next((l for l in reversed(err) if "ERROR" in l), err[-1] if err else "download failed")
        if "confirm you" in msg.lower() or "sign in" in msg.lower():
            msg = ("YouTube blocked the download from GitHub's servers. Put the video in Google Drive or Dropbox "
                   "and paste that link instead. (" + msg[:160] + ")")
        raise RuntimeError(msg[:400])
    return out


# ---------------------------------------------------------------- loudness and transcript

def loudness(wav):
    """Loudness in dB for every second of the 16 kHz mono wav."""
    out = []
    for block in sf.blocks(wav, blocksize=16000, dtype="float32"):
        if block.ndim > 1:
            block = block.mean(axis=1)
        rms = float(np.sqrt(np.mean(block ** 2)) + 1e-9)
        out.append(20 * math.log10(rms))
    return np.array(out)


REACT = re.compile(r"\b(no way|what+|wha+t|bro+|oh my god|omg|holy|wtf|dude|yo+|let'?s go+|no+|stop|wait|insane|crazy|bruh|why|help|run|oh no|shut up|are you serious|dead|screaming|ha(ha)+|lmao|lol)\b", re.I)
SWEAR = re.compile(r"\b(f+u+c+k\w*|shit\w*|damn|hell|bitch\w*|ass)\b", re.I)


def zscore(a):
    a = np.asarray(a, dtype=float)
    sd = a.std()
    return (a - a.mean()) / sd if sd > 1e-6 else a * 0


def scene_changes(src, duration, step):
    """Big picture changes per bin, from keyframes only (fast even on long streams)."""
    bins = np.zeros(int(duration // step) + 1)
    p = subprocess.run(["ffmpeg", "-hide_banner", "-skip_frame", "nokey", "-i", src, "-an", "-vf",
                        "scale=160:-2,select='gt(scene,0.22)',metadata=print", "-f", "null", "-"],
                       capture_output=True, text=True)
    for m in re.finditer(r"pts_time:([\d.]+)", p.stderr):
        i = int(float(m.group(1)) // step)
        if i < len(bins):
            bins[i] += 1
    return bins


def chat_speed(url, work, duration, step):
    """Messages per bin from a Twitch VOD's chat replay (empty for anything else)."""
    bins = np.zeros(int(duration // step) + 1)
    if "twitch.tv" not in url:
        return bins
    try:
        subprocess.run(["yt-dlp", "--skip-download", "--write-subs", "--sub-langs", "rechat,live_chat", "-o",
                        os.path.join(work, "chat"), url], capture_output=True, text=True, timeout=1800)
        for f in os.listdir(work):
            if f.startswith("chat") and f.endswith(".json"):
                raw = open(os.path.join(work, f), encoding="utf-8", errors="ignore").read()
                for m in re.finditer(r'"content_offset_seconds"\s*:\s*([\d.]+)', raw):
                    i = int(float(m.group(1)) // step)
                    if i < len(bins):
                        bins[i] += 1
        log(f"chat replay: {int(bins.sum())} messages")
    except Exception as ex:  # noqa: BLE001
        log("no chat replay:", ex)
    return bins


def tension_map(db, words, scenes, chat, duration, step=10):
    """0-100 tension for every `step` seconds of the whole video."""
    n = int(duration // step) + 1
    sec = np.asarray(db, dtype=float)
    base = np.convolve(sec, np.ones(120) / 120, mode="same") if len(sec) > 120 else np.full(len(sec), sec.mean() if len(sec) else 0)
    excite = np.clip(sec - base, 0, None)
    loud, spike = np.zeros(n), np.zeros(n)
    for i in range(n):
        seg = excite[i * step:(i + 1) * step]
        if len(seg):
            loud[i], spike[i] = seg.mean(), seg.max()
    rate, react = np.zeros(n), np.zeros(n)
    for w in words:
        i = int(w["s"] // step)
        if i < n:
            rate[i] += 1
            t = w["w"]
            if REACT.search(t) or SWEAR.search(t) or t.endswith(("!", "?!")) or (t.isupper() and len(t) > 2):
                react[i] += 1
    parts = [(1.2, zscore(loud)), (0.8, zscore(spike)), (0.6, zscore(rate)), (1.0, zscore(react)), (0.5, zscore(scenes[:n]))]
    if chat.sum() > 50:
        parts.append((1.6, zscore(chat[:n])))
    score = sum(wt * z for wt, z in parts) / sum(wt for wt, _ in parts)
    score = np.convolve(score, [0.25, 0.5, 0.25], mode="same")      # a moment builds up and lands
    lo, hi = np.percentile(score, 5), np.percentile(score, 99.5)
    return np.clip((score - lo) / max(1e-6, hi - lo) * 100, 0, 100).round().astype(int).tolist()


def heat_at(heat, s, e, step=10):
    sl = heat[int(s // step):int(e // step) + 1]
    return max(sl) if sl else 0


def transcribe(wav, windows, names, model_name):
    from faster_whisper import WhisperModel
    model = WhisperModel(model_name, device="cpu", compute_type="int8", cpu_threads=os.cpu_count() or 4)
    info = sf.info(wav)
    words, segs = [], []
    for (s, e) in windows:
        a, b = int(s * info.samplerate), int(e * info.samplerate)
        samples, _ = sf.read(wav, start=a, stop=b, dtype="float32")
        if samples.ndim > 1:
            samples = samples.mean(axis=1)
        result, _ = model.transcribe(samples, language="en", word_timestamps=True, vad_filter=True, beam_size=3,
                                     initial_prompt=", ".join(names) if names else None)
        for seg in result:
            sw = [{"w": w.word.strip(), "s": round(s + w.start, 2), "e": round(s + w.end, 2)} for w in (seg.words or []) if w.word.strip()]
            if not sw:
                continue
            words.extend(sw)
            segs.append({"s": sw[0]["s"], "e": sw[-1]["e"], "t": " ".join(x["w"] for x in sw)})
        log(f"transcribed {s:.0f}-{e:.0f}s: {len(words)} words so far")
    return words, segs


# ---------------------------------------------------------------- moment picking

def ask_llm(prompt):
    token = os.environ.get("GITHUB_TOKEN", "")
    if not token:
        raise RuntimeError("no GITHUB_TOKEN")
    body = json.dumps({"model": LLM, "temperature": 0.4, "response_format": {"type": "json_object"},
                       "messages": [{"role": "system", "content": "You are an expert short-form video editor who finds viral clips in long streams and podcasts. Answer only with JSON."},
                                    {"role": "user", "content": prompt}]}).encode()
    for attempt in range(4):
        req = urllib.request.Request(MODEL_URL, data=body, headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json",
                                                                     "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                data = json.loads(r.read())
            return json.loads(data["choices"][0]["message"]["content"])
        except urllib.error.HTTPError as ex:
            if ex.code == 429 and attempt < 3:
                time.sleep(20 * (attempt + 1))
                continue
            raise RuntimeError(f"GitHub Models HTTP {ex.code}: {ex.read()[:200]!r}")
    raise RuntimeError("GitHub Models: too many requests")


def chunks(segs, max_words=2600):
    cur, n = [], 0
    for s in segs:
        k = len(s["t"].split())
        if cur and n + k > max_words:
            yield cur
            cur, n = [], 0
        cur.append(s)
        n += k
    if cur:
        yield cur


def llm_moments(spec, segs, want, heat):
    lo, hi = spec.get("min_len", 15), spec.get("max_len", 45)
    out = []
    parts = list(chunks(segs))
    if len(parts) > 14:   # free model limits: read the 14 hottest parts of a very long video
        rank = sorted(range(len(parts)), key=lambda k: -np.mean([heat_at(heat, x["s"], x["e"]) for x in parts[k]]))[:14]
        parts = [parts[k] for k in sorted(rank)]
    per = max(2, math.ceil(want * 1.6 / max(1, len(parts))))
    for part in parts:
        lines = "\n".join(f"[{s['s']:.1f}-{s['e']:.1f}] (heat {heat_at(heat, s['s'], s['e'])}) {s['t']}" for s in part)
        prompt = f"""Below is part of a video transcript. Each line is [start-end seconds], a heat score 0-100
(how intense the moment is from voice energy, reactions, on-screen action and chat speed), then the words.
Pick the {per} best moments to post as vertical short clips (TikTok, Reels, Shorts).

Rules:
- Each clip is {lo} to {hi} seconds and must make sense on its own, with no context needed.
- The first 2 seconds must grab attention: start right on the reaction, the punchline setup or the surprising line, never on filler.
- End right after the payoff (laugh, reveal, reaction), not in the middle of a sentence.
- Prefer the highest tension: high heat plus a clear payoff. Funny, shocking, angry, wholesome, hype, a crazy story, a strong opinion.
- A moment needs build-up and a payoff: start a few seconds before the tension rises, end just after it lands.
- Prefer moments that chain open loops: a line that makes viewers think "wait, what?", answered by a line that raises a new question, again and again, until the payoff closes the last one.
- {('The main subject must be ' + spec['focus'] + '.') if spec.get('focus') else ''}
- {('Skip any moment where someone says: ' + ', '.join(spec['banned']) + '.') if spec.get('banned') else ''}
- Skip anything negative or mocking about the creator, gambling, or anything unsafe for advertisers.
- {spec.get('notes') or ''}

For each moment give:
- start, end: seconds taken from the transcript times
- hook: 3 to 7 words shown on screen at the start, plain English, no emojis, no hashtags, makes people stay
- caption: one short English post caption (under 110 characters), {('naming ' + ' or '.join(spec['names'])) if spec.get('names') else 'naming who is in the clip'}, no hashtags
- score: 0-100, how likely it goes viral
- payoff: the second (from the transcript times) where the big moment lands
- setup: one sentence (max 14 words) a narrator says before the clip. It must OPEN A LOOP: give the context the viewer needs as a question they now need answered ("He thought it was a normal fan. It wasn't."). Never spoil the payoff. Plain, conversational English.
- pops: 1 or 2 short reactions shown on screen at key seconds, like a friend watching along: [{{"at": seconds, "text": "max 5 words"}}]
- question: a short question shown at the end that makes people comment (max 8 words)

Answer as JSON: {{"moments": [{{"start": 0, "end": 0, "payoff": 0, "hook": "", "setup": "", "pops": [{{"at": 0, "text": ""}}], "question": "", "caption": "", "score": 0}}]}}

Transcript:
{lines}"""
        try:
            got = ask_llm(prompt).get("moments", [])
            out.extend(m for m in got if isinstance(m, dict))
            log(f"model picked {len(got)} moments from a part of {len(part)} lines")
        except Exception as ex:  # noqa: BLE001
            log("moment picker failed for one part:", ex)
    return out


def fallback_moments(heat, segs, spec, want, step=10):
    """Without the AI: the hottest points of the tension map, cut to a sentence start."""
    lo, hi = spec.get("min_len", 15), spec.get("max_len", 45)
    length = (lo + hi) / 2
    out, used = [], []
    for i in sorted(range(len(heat)), key=lambda k: -heat[k]):
        if len(out) >= want * 2 or heat[i] < 30:
            break
        peak = i * step + step / 2
        if any(abs(peak - u) < length * 1.5 for u in used):
            continue
        used.append(peak)
        s = max(0.0, peak - length * 0.6)
        first = next((x for x in segs if x["s"] >= s and x["s"] < peak), None)
        start = first["s"] if first else s
        out.append({"start": start, "end": start + length, "payoff": peak,
                    "hook": " ".join(first["t"].split()[:6]) if first else "", "caption": "", "score": heat[i] * 0.6})
    return out


def snap(moments, words, spec, duration):
    """Clean the AI's times: start on a word, end after a word, keep the length allowed, no overlaps."""
    lo, hi = spec.get("min_len", 15), spec.get("max_len", 45)
    good = []
    for m in sorted(moments, key=lambda m: -float(m.get("score", 0) or 0)):
        try:
            s, e = float(m["start"]), float(m["end"])
        except (KeyError, TypeError, ValueError):
            continue
        if e - s < lo:
            e = s + lo
        if e - s > hi:
            e = s + hi
        ws = [w for w in words if w["s"] >= s - 0.6 and w["e"] <= e + 1.2]
        if ws:
            s = max(0.0, ws[0]["s"] - 0.15)
            last = [w for w in ws if w["e"] <= e + 1.2][-1]
            e = min(duration, last["e"] + 0.35)
        if e - s < lo - 2 or e - s > hi + 3:
            continue
        if any(not (e <= g["start"] or s >= g["end"]) for g in good):
            continue
        good.append({**m, "start": round(s, 2), "end": round(e, 2)})
    return good


# ---------------------------------------------------------------- rendering

def ass_time(t):
    t = max(0.0, t)
    return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"


def ass_escape(s):
    return s.replace("\\", "").replace("{", "(").replace("}", ")").replace("\n", " ").strip()


def make_ass(words, m, intro, length, path, layout, edit):
    """Captions, hook, narrator setup, pop-up comments and the end question. `intro` = seconds of freeze before the clip."""
    start, end = m["start"], m["end"]
    cap_y = 640 if layout != "split" else 600            # distance from the bottom
    hook_y = 260 if layout != "split" else 720           # distance from the top
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Anton,92,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,1,0,1,7,2,2,70,70,{cap_y},1
Style: Hook,Anton,74,&H00000000,&H00000000,&H00FFFFFF,&H00FFFFFF,0,0,0,0,100,100,1,0,3,18,0,8,90,90,{hook_y},1
Style: Setup,Anton,66,&H00000000,&H00000000,&H0000D7FF,&H0000D7FF,0,0,0,0,100,100,1,0,3,20,0,2,90,90,{cap_y + 40},1
Style: Pop,Anton,64,&H00FFFFFF,&H00FFFFFF,&H003B30E6,&H003B30E6,0,0,0,0,100,100,1,-4,3,16,0,5,120,120,0,1
Style: Ask,Anton,78,&H00000000,&H00000000,&H00FFFFFF,&H00FFFFFF,0,0,0,0,100,100,1,0,3,24,0,5,90,90,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    hook = (m.get("hook") or "").strip()
    setup = (m.get("setup") or "").strip()
    if edit == "text" and setup:
        hook = setup                                          # no voice: the setup is the hook text
    if hook:
        ev.append(f"Dialogue: 2,{ass_time(0.05)},{ass_time(min(intro + 3.0, length))},Hook,,0,0,0,,{{\\fad(120,200)}}{ass_escape(hook.upper())}")
    if edit == "voice" and setup and intro > 0:
        ev.append(f"Dialogue: 2,{ass_time(0.1)},{ass_time(intro)},Setup,,0,0,0,,{{\\fad(100,100)}}{ass_escape(setup.upper())}")
    if edit != "plain":
        for pop in (m.get("pops") or [])[:2]:
            try:
                at = float(pop["at"]) - start + intro
                txt = ass_escape(str(pop["text"]))[:40]
            except (KeyError, TypeError, ValueError):
                continue
            if txt and intro + 1.0 < at < length - 2.5:
                y = 760 if layout != "split" else 1050
                ev.append(f"Dialogue: 3,{ass_time(at)},{ass_time(min(at + 1.8, length - 2.2))},Pop,,0,0,0,,"
                          f"{{\\pos({W // 2},{y})\\fscx60\\fscy60\\t(0,140,\\fscx108\\fscy108)\\t(140,240,\\fscx100\\fscy100)}}{txt.upper()}")
        q = ass_escape(m.get("question") or "")[:60]
        if q:
            ev.append(f"Dialogue: 3,{ass_time(max(intro + 1, length - 2.2))},{ass_time(length)},Ask,,0,0,0,,"
                      f"{{\\pos({W // 2},{H // 2 - 120})\\fad(150,0)}}{q.upper()}")
    ws = [w for w in words if w["s"] >= start - 0.05 and w["e"] <= end + 0.3]
    groups, cur = [], []
    for w in ws:                                          # 3 words a line, new line after a pause
        if cur and (len(cur) == 3 or w["s"] - cur[-1]["e"] > 0.6):
            groups.append(cur)
            cur = []
        cur.append(w)
    if cur:
        groups.append(cur)
    for g in groups:
        for i, w in enumerate(g):
            s = w["s"] - start + intro
            e = (g[i + 1]["s"] if i + 1 < len(g) else w["e"] + 0.15) - start + intro
            text = " ".join(("{\\c&H00E1FF&\\fscx108\\fscy108}" + ass_escape(x["w"]).upper() + "{\\c&HFFFFFF&\\fscx100\\fscy100}")
                            if j == i else ass_escape(x["w"]).upper() for j, x in enumerate(g))
            ev.append(f"Dialogue: 0,{ass_time(s)},{ass_time(max(s + 0.05, e))},Cap,,0,0,0,,{text}")
    open(path, "w", encoding="utf-8").write(head + "\n".join(ev) + "\n")


def layout_filter(layout, corner, src_w, src_h):
    if layout == "crop":
        return f"[0:v]scale=-2:{H},crop={W}:{H}[v0]"
    if layout == "split":
        cw, ch = int(src_w * 0.3) // 2 * 2, int(src_h * 0.3) // 2 * 2
        x = 0 if corner in ("tl", "bl") else src_w - cw
        y = 0 if corner in ("tl", "tr") else src_h - ch
        top_h = 700
        return (f"[0:v]split[a][b];[a]crop={cw}:{ch}:{x}:{y},scale={W}:{top_h}:force_original_aspect_ratio=increase,crop={W}:{top_h}[top];"
                f"[b]scale=-2:{H - top_h},crop={W}:{H - top_h}[bot];[top][bot]vstack[v0]")
    # blur: the whole picture in the middle, a blurred copy fills the rest
    return (f"[0:v]split[a][b];[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=24:3,eq=brightness=-0.12[bg];"
            f"[b]scale={W}:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2-80[v0]")


def narrate(text, spec, work, idx):
    """The narrator's setup line as a wav; None when there is no voice."""
    if not text or spec.get("edit") != "voice":
        return None
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import voice as V
        nar = spec.get("narrator") or {"engine": "kokoro", "voice": "am_onyx", "speed": 0.92, "fx": "cigar"}
        wav = os.path.join(work, f"setup{idx}.wav")
        V.speak(text, nar, wav, work)
        return wav if os.path.exists(wav) and probe_duration(wav) > 0.5 else None
    except BaseException as ex:  # noqa: BLE001  (voice raises SystemExit on a missing key)
        log("narrator failed, using text instead:", ex)
        return None


def render_clip(src, m, words, spec, out, fonts_dir, size, work, idx):
    start, end = m["start"], m["end"]
    edit = spec.get("edit", "voice")
    layout = spec.get("layout", "blur")
    setup_wav = narrate((m.get("setup") or "").strip(), spec, work, idx)
    if edit == "voice" and not setup_wav:
        edit = "text"
    intro = round(probe_duration(setup_wav) + 0.35, 2) if setup_wav else 0.0
    length = intro + (end - start)
    ass = out.replace(".mp4", ".ass")
    make_ass(words, m, intro, length, ass, layout, edit)

    vf = layout_filter(layout, spec.get("facecam", "tr"), *size)
    if intro:   # freeze the first frame while the narrator speaks
        vf += f";[v0]tpad=start_mode=clone:start_duration={intro}[v1]"
    else:
        vf += ";[v0]null[v1]"
    zoom = []
    if intro:
        zoom.append(f"0.06*min(t/{intro},1)*lt(t,{intro})")              # slow push-in during the setup
    if edit not in ("plain", "raw"):
        try:
            p = float(m.get("payoff")) - start + intro
            if intro + 0.5 < p < length - 0.5:
                zoom.append(f"0.13*between(t,{p - 0.15:.2f},{p + 1.3:.2f})")    # punch in on the payoff
        except (TypeError, ValueError):
            pass
    if zoom:
        z = "+".join(zoom)
        vf += f";[v1]scale=w='trunc({W}*(1+{z})/2)*2':h='trunc({H}*(1+{z})/2)*2':eval=frame,crop={W}:{H}[v2]"
    else:
        vf += ";[v1]null[v2]"
    fdir = f":fontsdir={fonts_dir}" if fonts_dir else ""
    vf += f";[v2]fps=30,setsar=1[v]" if edit == "raw" else f";[v2]fps=30,subtitles={ass}{fdir},setsar=1[v]"

    cmd = ["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{start:.2f}", "-to", f"{end:.2f}", "-i", src]
    if setup_wav:
        cmd += ["-i", setup_wav]
        ms = int(intro * 1000)
        af = (f"[0:a]aresample=48000,adelay={ms}|{ms},loudnorm=I=-14:TP=-1.5:LRA=11[o];"
              f"[1:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-13:TP=-1.5:LRA=7[n];"
              f"[o][n]amix=inputs=2:duration=longest:normalize=0[a]")
        cmd += ["-filter_complex", vf + ";" + af, "-map", "[v]", "-map", "[a]"]
    else:
        cmd += ["-filter_complex", vf, "-map", "[v]", "-map", "0:a:0?", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11"]
    cmd += ["-t", f"{length:.2f}", "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-maxrate", "3500k", "-bufsize", "7000k",
            "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-movflags", "+faststart", out]
    run(cmd)
    return edit


# ---------------------------------------------------------------- talking to the server

def sign(payload):
    src, ts = os.environ["SOURCE"], str(int(time.time()))
    sig = hmac.new(os.environ["RENDER_SECRET"].encode(), f"clip-{src}.{ts}.{payload}".encode(), hashlib.sha256).hexdigest()
    return src, ts, sig


def post(callback, fields, file=None):
    if not callback:
        log("no callback:", fields.get("error") or fields.get("done") or "clip")
        return
    cmd = ["curl", "-sS", "--fail-with-body", "--retry", "3", "--retry-all-errors", "-X", "POST", callback]
    for k, v in fields.items():
        cmd += ["--form-string", f"{k}={v}"]
    if file:
        cmd += ["-F", f"video=@{file};type=video/mp4"]
    p = subprocess.run(cmd, capture_output=True, text=True)
    log("server:", (p.stdout or p.stderr).strip()[:200])
    if p.returncode != 0:
        raise RuntimeError("server refused: " + (p.stdout or p.stderr)[:200])


def send_clip(callback, path, meta):
    meta_s = json.dumps(meta, ensure_ascii=False)
    fh = hashlib.sha256(open(path, "rb").read()).hexdigest()
    src, ts, sig = sign(f"{fh}.{hashlib.sha256(meta_s.encode()).hexdigest()}")
    post(callback, {"source": src, "ts": ts, "sig": sig, "meta": meta_s}, path)


def send_done(callback, n, heat):
    heat_s = json.dumps(heat)
    src, ts, sig = sign(f"done:{n}:{hashlib.sha256(heat_s.encode()).hexdigest()}")
    post(callback, {"source": src, "ts": ts, "sig": sig, "done": str(n), "heat": heat_s})


def send_error(callback, msg):
    msg = msg.replace("\n", " ")[:480]
    src, ts, sig = sign(msg)
    try:
        post(callback, {"source": src, "ts": ts, "sig": sig, "error": msg})
    except Exception as ex:  # noqa: BLE001
        log("could not report the error:", ex)


# ---------------------------------------------------------------- main

def words_to_segs(words):
    segs = []
    for w in words:
        if segs and w["s"] - segs[-1]["e"] < 0.8 and len(segs[-1]["t"].split()) < 25:
            segs[-1]["e"], segs[-1]["t"] = w["e"], segs[-1]["t"] + " " + w["w"]
        else:
            segs.append({"s": w["s"], "e": w["e"], "t": w["w"]})
    return segs


def main():
    spec = json.load(open(sys.argv[1]))
    work = sys.argv[2]
    os.makedirs(work, exist_ok=True)
    cb = spec.get("callback", "")
    want = int(spec.get("count", 12))
    try:
        src = download(spec["url"], work)
        duration = probe_duration(src)
        size = probe_size(src)
        log(f"footage: {duration / 60:.1f} min, {size[0]}x{size[1]}")
        if duration < spec.get("min_len", 15):
            raise RuntimeError("The video is shorter than the shortest clip allowed")
        wav = os.path.join(work, "audio.wav")
        run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-vn", "-ac", "1", "-ar", "16000", wav])

        # 1. scan the whole video
        db = loudness(wav)
        if os.environ.get("CLIPS_WORDS"):                       # test mode: words given, no Whisper
            words = json.load(open(os.environ["CLIPS_WORDS"]))
        else:
            model = spec.get("whisper_model", "small.en") if duration <= 2 * 3600 else "base.en"
            log(f"transcribing all {duration / 60:.0f} min with {model}")
            words, _ = transcribe(wav, [(0.0, duration)], spec.get("names", []), model)
        segs = words_to_segs(words)
        json.dump(words, open(os.path.join(work, "words.json"), "w"))
        if not segs:
            raise RuntimeError("Nobody speaks in this video (no words found), so there are no moments to cut")
        heat = tension_map(db, words, scene_changes(src, duration, 10), chat_speed(spec["url"], work, duration, 10), duration)
        log("tension peaks:", sorted(range(len(heat)), key=lambda k: -heat[k])[:10])

        # 2. pick moments: the AI reads the transcript with the heat beside it
        moments = llm_moments(spec, segs, want, heat) if os.environ.get("GITHUB_TOKEN") else []
        for m in moments:
            try:
                m["score"] = round(0.6 * float(m.get("score") or 0) + 0.4 * heat_at(heat, float(m["start"]), float(m["end"])))
            except (TypeError, ValueError, KeyError):
                pass
        moments = snap(moments, words, spec, duration)
        if len(moments) < max(3, want // 3):
            log("few moments from the model, adding the hottest stretches")
            moments = snap(moments + fallback_moments(heat, segs, spec, want), words, spec, duration)
        moments = moments[:want]
        if not moments:
            raise RuntimeError("No moment between the shortest and longest length was found")
        log(f"{len(moments)} moments")

        # 3. edit and send
        fonts = os.path.join(work, "fonts")
        os.makedirs(fonts, exist_ok=True)
        if not os.path.exists(os.path.join(fonts, "Anton-Regular.ttf")):
            try:
                urllib.request.urlretrieve(FONT_URL, os.path.join(fonts, "Anton-Regular.ttf"))
            except Exception as ex:  # noqa: BLE001
                log("font download failed, using the default font:", ex)
        outdir = os.path.join(os.environ.get("GITHUB_WORKSPACE", work), "out")
        os.makedirs(outdir, exist_ok=True)
        sent = 0
        for i, m in enumerate(moments):
            out = os.path.join(outdir, f"clip{i + 1:02d}.mp4")
            try:
                used = render_clip(src, m, words, spec, out, fonts, size, work, i)
                spoken = " ".join(w["w"] for w in words if m["start"] <= w["s"] <= m["end"])
                pops = [str(p.get("text", "")) for p in (m.get("pops") or []) if isinstance(p, dict)]
                overlay = "\n".join(x for x in [("Narrator: " if used == "voice" else "On screen: ") + (m.get("setup") or "") if m.get("setup") and used not in ("plain", "raw") else "",
                                                 ("Pop-ups: " + " / ".join(pops)) if pops and used not in ("plain", "raw") else "",
                                                 ("End question: " + m["question"]) if m.get("question") and used not in ("plain", "raw") else ""] if x)
                send_clip(cb, out, {"start": m["start"], "end": m["end"], "hook": "" if used == "raw" else (m.get("hook") or "")[:120], "overlay": overlay[:900],
                                    "caption": (m.get("caption") or "")[:300], "spoken": spoken[:3800],
                                    "score": int(float(m.get("score") or 0))})
                sent += 1
            except Exception as ex:  # noqa: BLE001
                log(f"clip {i + 1} failed:", ex)
        if not sent:
            raise RuntimeError("Every clip failed to render or upload (see the Actions log)")
        marks = [[m["start"], m["end"]] for m in moments]
        send_done(cb, sent, {"step": 10, "heat": heat, "clips": marks})
        log(f"sent {sent} clips")
    except Exception as ex:  # noqa: BLE001
        log("FAILED:", ex)
        send_error(cb, str(ex))
        sys.exit(1)


if __name__ == "__main__":
    main()
