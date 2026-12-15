"""Time every word of a narration you recorded yourself: src/films/<film>/words.json, locally and free.

python scripts/words.py --film <name> [audio file]     (default: public/<name>/voice.wav)

Uses faster-whisper (pip install faster-whisper; the reverse-video skill's venv already has it) with word
timestamps, on the CPU. If script.txt exists, each word Whisper hears is matched to the script's word in the same
place, so the captions keep your exact spelling and punctuation; a word Whisper got wrong keeps the script's text
and Whisper's timing. Converts the audio to public/<name>/voice.wav (mono 44.1 kHz) if you gave another file.
"""
import difflib, json, re, sys
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from _common import Film, film_name, args_without_film, ff

f = Film(film_name())
rest = [a for a in args_without_film() if not a.startswith('--')]
src = rest[0] if rest else str(f.voice)
if src != str(f.voice):
    ff(['-i', src, '-ac', '1', '-ar', '44100', str(f.voice)])
    for old in (f.pub / 'voice_orig.wav', f.src / 'words_orig.json'):
        old.unlink(missing_ok=True)

from faster_whisper import WhisperModel  # noqa: E402

model = WhisperModel('medium', device='cpu', compute_type='int8')
segs, _ = model.transcribe(str(f.voice), word_timestamps=True, vad_filter=False, language='en')
heard = [w for s in segs for w in s.words]
words = []
for w in heard:
    m = re.match(r"\s*([\w'’-]+)(\W*)", w.word)
    if not m:
        continue
    words.append({'w': m.group(1), 's': round(w.start, 3), 'e': round(w.end, 3), 'p': m.group(2).strip()})

script_p = f.src / 'script.txt'
if script_p.exists():
    toks = re.findall(r"([\w'’-]+)([^\w\s'’-]*)", script_p.read_text(encoding='utf-8'))
    norm = lambda s: re.sub(r'[^\w]', '', s.lower())
    sm = difflib.SequenceMatcher(a=[norm(w['w']) for w in words], b=[norm(t[0]) for t in toks], autojunk=False)
    for tag, a0, a1, b0, b1 in sm.get_opcodes():
        if tag in ('equal', 'replace') and a1 - a0 == b1 - b0:
            for k in range(a1 - a0):
                words[a0 + k]['w'], words[a0 + k]['p'] = toks[b0 + k]
    print(f'matched to script.txt: {sm.ratio() * 100:.0f}% of words the same')

f.words.write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding='utf-8')
print(f'{len(words)} words -> {f.words}')
for w in words:
    print(f"{w['s']:6.2f}-{w['e']:5.2f} {w['w']}{w['p']}")
