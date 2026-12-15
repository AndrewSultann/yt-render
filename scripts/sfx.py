"""Sound effects from ElevenLabs' sound generation: public/<film>/sfx/<name>.wav, one or several in one run.

python scripts/sfx.py --film <name> <file name> "<what it sounds like>" [<name 2> "<desc 2>" ...] [--secs 1.5] [--force]

Each name can carry its own length, name:secs (whoosh:1 crowd:1.5); --secs sets the rest (unset: ElevenLabs picks).

Costs ElevenLabs credits, priced by length: in the cold test a 1 to 2 s effect cost about 15 to 20. Make one first,
report its cost, then the rest in one run (the credits are read once the account counter catches up, about a
minute, so a batch waits once). Say the cost to the user and get a yes first.
Free instead: CC0 effects from Openverse or Freesound (check each one's licence), saved in public/<name>/sfx/.

As many as the reference has, and no more: count them in the teardown (listen.py's "Added effects" line). It varies a
lot by channel, so never carry a count over from another film: a mix with far more than the reference reads as busy. Put them on story actions or on the cuts the reference
marks, sitting under the music. Then add each event to sound.json.
"""
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import sys, time  # noqa: E402
from _common import Film, film_name, args_without_film, eleven, counter, counter_cost, ff  # noqa: E402

f = Film(film_name())
rest = args_without_film()
secs = None
if '--secs' in rest:
    i = rest.index('--secs')
    secs = float(rest[i + 1])
    del rest[i:i + 2]
pos = [a for a in rest if not a.startswith('--')]
if len(pos) < 2 or len(pos) % 2:
    sys.exit(__doc__)
d = f.pub / 'sfx'
d.mkdir(exist_ok=True)
todo = []
for name, text in zip(pos[0::2], pos[1::2]):
    name, _, own = name.partition(':')  # name:secs, a length for this one effect
    name = name.removesuffix('.wav')
    if (d / f'{name}.wav').exists() and '--force' not in rest:
        print(f'{d / name}.wav exists: reusing it (no credits).')
    else:
        todo.append((name, text, float(own) if own else secs))
if not todo:
    sys.exit(0)
before = counter()
for name, text, length in todo:
    body = {'text': text, 'prompt_influence': 0.5}
    if length:
        body['duration_seconds'] = length
    mp3 = f.out / f'sfx_{name}.mp3'
    mp3.write_bytes(eleven('/v1/sound-generation?output_format=mp3_44100_128', body, raw=True))
    ff(['-i', str(mp3), '-ar', '48000', str(d / f'{name}.wav')])
    print(f'{d / name}.wav')
counter_cost(before)  # one wait for the whole batch
