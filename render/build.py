"""Writes the HyperFrames composition for one episode: the video, word-by-word captions and an end card.

usage: python build.py spec.json words.json duration project_dir
"""
import html
import json
import sys

CHUNK_MAX_WORDS = 3      # words on screen at once
CHUNK_MAX_GAP = 0.6      # a pause longer than this starts a new caption
END_CARD = 3.0           # seconds


def chunks(words):
    out, cur = [], []
    for w in words:
        new_line = cur and w.get("line") != cur[-1].get("line")
        gap = cur and w["s"] - cur[-1]["e"] > CHUNK_MAX_GAP
        ends_sentence = cur and cur[-1]["w"][-1:] in ".?!"
        if cur and (len(cur) >= CHUNK_MAX_WORDS or new_line or gap or ends_sentence):
            out.append(cur)
            cur = []
        cur.append(w)
    if cur:
        out.append(cur)
    return out


def main():
    spec_path, words_path, duration, project = sys.argv[1:5]
    spec = json.load(open(spec_path))
    words = json.load(open(words_path))["words"]
    D = round(float(duration), 3)
    card = spec.get("end_card") or None
    total = round(D + (END_CARD if card else 0), 3)
    style = spec.get("caption_style", {})
    accent = style.get("accent", "#FFD54A")
    top = int(style.get("top", 1180))   # px from the top of a 1080x1920 frame; Shorts buttons cover the lower part

    cap_html, cap_js = [], []
    groups = chunks(sorted(words, key=lambda w: w["s"]))
    # Never two captions on screen at once: each one starts after the previous ends, and ends before the next starts.
    spans_t, prev_end = [], 0.0
    for ci, ch in enumerate(groups):
        start = max(0.0, ch[0]["s"] - 0.05, prev_end + 0.02)
        end = min(D, ch[-1]["e"] + 0.35)
        if ci + 1 < len(groups):
            end = min(end, groups[ci + 1][0]["s"] - 0.07)
        end = max(end, start + 0.25)
        spans_t.append((start, end))
        prev_end = end
    for ci, ch in enumerate(groups):
        start, end = spans_t[ci]
        dur = round(end - start, 3)
        spans = []
        for wi, w in enumerate(ch):
            wid = f"w{ci}_{wi}"
            spans.append(f'<span id="{wid}" class="word">{html.escape(w["w"])}</span>')
            cap_js.append(f'tl.to("#{wid}", {{color: "{accent}", scale: 1.12, duration: 0.08, ease: "power2.out"}}, {w["s"]:.3f});')
            cap_js.append(f'tl.to("#{wid}", {{color: "#ffffff", scale: 1, duration: 0.12}}, {max(w["e"], w["s"] + 0.1):.3f});')
        cap_html.append(
            f'<div id="c{ci}" class="clip caption" data-start="{start:.3f}" data-duration="{dur}">{" ".join(spans)}</div>')
        cap_js.append(f'tl.fromTo("#c{ci}", {{opacity: 0, y: 18}}, {{opacity: 1, y: 0, duration: 0.12, ease: "power2.out"}}, {start:.3f});')

    card_html = card_js = ""
    if card:
        card_html = f"""
      <div id="card" class="clip" data-start="{D}" data-duration="{END_CARD}">
        <img class="still" src="last.jpg" alt="">
        <div class="shade"></div>
        <div class="card-text">
          <div class="series">{html.escape(card.get("series", ""))}</div>
          <div class="rule"></div>
          <div class="next">{html.escape(card.get("next", ""))}</div>
          {f'<div class="tag">{html.escape(card["tag"])}</div>' if card.get("tag") else ''}
          <div class="cta">{html.escape(card.get("cta", "Follow so you don't miss it"))}</div>
        </div>
      </div>"""
        card_js = f"""
      tl.fromTo("#card .still", {{scale: 1.08}}, {{scale: 1, duration: {END_CARD}, ease: "none"}}, {D});
      tl.fromTo("#card .series", {{opacity: 0, y: 30}}, {{opacity: 1, y: 0, duration: 0.6, ease: "power3.out"}}, {D + 0.15});
      tl.fromTo("#card .rule", {{scaleX: 0}}, {{scaleX: 1, duration: 0.5, ease: "power2.out"}}, {D + 0.5});
      tl.fromTo("#card .next", {{opacity: 0, y: 20}}, {{opacity: 1, y: 0, duration: 0.5, ease: "power3.out"}}, {D + 0.75});
      tl.fromTo("#card .tag", {{opacity: 0}}, {{opacity: 1, duration: 0.5}}, {D + 1.05});
      tl.fromTo("#card .cta", {{opacity: 0}}, {{opacity: 1, duration: 0.5}}, {D + 1.3});"""

    page = f"""<!doctype html>
<html lang="en" data-resolution="portrait">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1080, height=1920" />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@800&family=Playfair+Display:ital,wght@1,600&display=block" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ width: 1080px; height: 1920px; overflow: hidden; background: #000; }}
      #root {{ position: relative; width: 1080px; height: 1920px; }}
      .clip {{ position: absolute; }}
      #ep {{ left: 0; top: 0; width: 1080px; height: 1920px; object-fit: cover; }}
      .caption {{ left: 90px; right: 90px; top: {top}px; text-align: center; z-index: 5;
        font-family: "Montserrat", sans-serif; font-weight: 800; font-size: 64px; line-height: 1.18; color: #fff;
        text-transform: uppercase; letter-spacing: 0.01em; }}
      .word {{ display: inline-block; margin: 0 .1em; -webkit-text-stroke: 10px #000; paint-order: stroke fill;
        text-shadow: 0 6px 18px rgba(0,0,0,.55); transform-origin: 50% 60%; }}
      #card {{ left: 0; top: 0; width: 1080px; height: 1920px; overflow: hidden; z-index: 10; }}
      #card .still {{ position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; filter: blur(14px) brightness(.45); }}
      #card .shade {{ position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(0,0,0,.1), rgba(0,0,0,.65)); }}
      #card .card-text {{ position: absolute; left: 80px; right: 80px; top: 640px; text-align: center; color: #f6ead0; }}
      #card .series {{ font-family: "Playfair Display", serif; font-style: italic; font-weight: 600; font-size: 92px; line-height: 1.08; }}
      #card .rule {{ width: 260px; height: 3px; margin: 44px auto; background: #c9a45c; transform-origin: center; }}
      #card .next {{ font-family: "Montserrat", sans-serif; font-weight: 800; font-size: 44px; line-height: 1.2; letter-spacing: .06em; text-transform: uppercase; color: #fff; }}
      #card .tag {{ margin-top: 22px; font-family: "Playfair Display", serif; font-style: italic; font-size: 40px; line-height: 1.25; color: rgba(255,255,255,.85); }}
      #card .cta {{ margin-top: 34px; font-family: "Montserrat", sans-serif; font-weight: 800; font-size: 36px; letter-spacing: .06em; color: #c9a45c; text-transform: uppercase; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{total}" data-width="1080" data-height="1920">
      <video id="ep" class="clip" src="episode.mp4" data-start="0" data-duration="{D}" data-has-audio="true" playsinline></video>
      {"".join(cap_html)}{card_html}
    </div>
    <script>
      window.__timelines = window.__timelines || {{}};
      const tl = gsap.timeline({{ paused: true }});
      {chr(10).join(cap_js)}{card_js}
      window.__timelines["main"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>
"""
    open(f"{project}/index.html", "w").write(page)
    print(f"build: {len(words)} words in {len(cap_html)} captions, {D}s video" + (f" + {END_CARD}s end card" if card else ""))


if __name__ == "__main__":
    main()
