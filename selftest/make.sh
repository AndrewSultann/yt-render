#!/usr/bin/env bash
# Self-test (pronunciation + pause marks, deep voice): a vertical Short cut from the long Centralia video, reusing its 16:9 pictures (cropped to 9:16).
set -euo pipefail
D="$1"; mkdir -p "$D"
python3 - "$D" <<'PY'
import json, sys
D = sys.argv[1]
B = "https://automation.theplusagency.com/media/food/slides/centralia-long/"
imgs = ["28-f72455a0.png", "27-74f4f473.png", "29-e6754e9e.png", "30-669114a2.png", "31-5ff4e81f.png", "44-430ee8da.png", "45-6c78d14a.png"]
lines = [
 "In nineteen eighty-one, the ground in Centralia{sen-TRAY-lee-uh}, Pennsylvania, opened up under a twelve-year-old boy.",
 "He was walking through his grandmother's backyard on Valentine's Day.",
 "He dropped into a steaming hole [pause 0.5] and grabbed a tree root to hold on.",
 "His cousin pulled him out. He survived.",
 "The hole was a hundred and fifty feet deep, [pause] full of enough gas to kill him in minutes.",
 "Under that town, a coal fire had been burning since nineteen sixty-two. [pause 0.8] It is still burning today.",
 "The full story of Centralia is on our channel.",
]
spec = {"job": 0, "video_url": "", "video_urls": [], "callback": "",
  "slides": [B + f for f in imgs],
  "lines": [{"text": t, "speaker": None, "start": 0, "end": 0, "clip": i} for i, t in enumerate(lines)],
  "names": [], "end_card": {"series": "Bite of History", "next": "Full story on the channel", "cta": "Follow for more true stories"},
  "whisper_model": "small.en", "caption_style": {"accent": "#F5B14C"}, "sfx": False, "voice_all": False,
  "narrator": {"engine": "clone", "voice": "andrew", "model": "turbo", "fx": "deep", "fallback": {"engine": "kokoro", "voice": "bm_george", "speed": 1.0}},
  "overlay": {"poses": ["a-1", "a-2", "a-3", "a-4"], "final": "a-final", "every": 3, "width": 200, "margin": 36, "margin_top": 150, "corner": "top-right"}}
json.dump(spec, open(f"{D}/spec.json", "w"))
PY
