"""The narration from ElevenLabs, with every word's timing: public/<film>/voice.wav and src/films/<film>/words.json.

python scripts/voice.py --film <name> [--force]

Reads src/films/<name>/script.txt and voice.json ({"voice_id", "model", "settings"}). ElevenLabs lists its v2 voices
at one credit a character (Flash and Turbo at half), and some plans pay less: on the account this kit was built on,
644 characters on eleven_multilingual_v2 cost 283. Quote the user "up to one credit a character" (it prints the
count first) and get a yes before running it. After the call it reads the exact cost from the account history.
Cached by a hash of the text and settings, so a re-run is free.

Recording the narration yourself instead (recommended: a human voice is the part an AI channel can't copy):
put it at public/<name>/voice.wav and run scripts/words.py, which times the words locally for free.
"""
import base64, hashlib, json, re, sys, time
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from _common import Film, film_name, ff, eleven, speech_cost

f = Film(film_name())
text = (f.src / 'script.txt').read_text(encoding='utf-8').strip()
V = f.read_json('voice.json')
meta_p = f.out / 'voice_meta.json'
sig = hashlib.sha1(json.dumps([text, V], sort_keys=True).encode()).hexdigest()[:12]
meta = json.loads(meta_p.read_text()) if meta_p.exists() else {}
if '--force' not in sys.argv and meta.get('sig') == sig and f.voice.exists() and f.words.exists():
    print('Voice unchanged: reusing it (no credits).')
    sys.exit(0)

print(f'{len(text)} characters to ElevenLabs')
t0 = time.time()
res, hdr = eleven(f'/v1/text-to-speech/{V["voice_id"]}/with-timestamps?output_format=mp3_44100_128',
                  {'text': text, 'model_id': V.get('model', 'eleven_multilingual_v2'), 'voice_settings': V.get('settings', {})},
                  headers=True)
mp3 = f.out / 'voice_raw.mp3'
mp3.write_bytes(base64.b64decode(res['audio_base64']))
ff(['-i', str(mp3), '-ac', '1', '-ar', '44100', str(f.voice)])
for old in (f.pub / 'voice_orig.wav', f.src / 'words_orig.json'):  # a new take: tighten.py starts again from it
    old.unlink(missing_ok=True)

al = res['alignment']
words, cur = [], None
for ch, s, e in zip(al['characters'], al['character_start_times_seconds'], al['character_end_times_seconds']):
    if re.match(r"[\w'’]", ch):
        if cur is None:
            cur = {'w': '', 's': s, 'e': e, 'p': ''}
        cur['w'] += ch
        cur['e'] = e
    else:
        if cur is not None:
            words.append(cur)
            cur = None
        if words and ch.strip():
            words[-1]['p'] += ch
if cur:
    words.append(cur)
for w in words:
    w['s'], w['e'] = round(w['s'], 3), round(w['e'], 3)
f.words.write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding='utf-8')
cost = speech_cost(hdr.get('request-id'))
meta_p.write_text(json.dumps({'sig': sig, 'chars': len(text), 'credits': cost}))
print(f'{f.voice} in {time.time() - t0:.0f} s; ' + (f'credits: {cost} (exact, from the account history)' if cost is not None
      else 'credits: not found in the account history; check the ElevenLabs usage page'))
for w in words:
    print(f"{w['s']:6.2f}-{w['e']:5.2f} {w['w']}{w['p']}")
