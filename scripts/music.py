"""The music bed from ElevenLabs Music: public/<film>/music.mp3, one steady cue under the whole film.

python scripts/music.py --film <name> "<prompt>" [--secs N] [--force]
python scripts/music.py --film <name> --check       free: the level per second of the music.mp3 already there

Costs ElevenLabs credits (a minute of music was about 1,000 in the worked example, 40 s about 550 in the cold test):
say the cost to the user and get a yes before running it. It reports the credits once the account counter has
caught up (about a minute). Cached: an existing music.mp3 is reused unless --force.

Length: by default it asks for the film's length (sound.json "end") plus 10 s, because a cue doesn't stay steady to
its last second even when the prompt says "no ending": in the cold test a 40 s cue faded in over 2 s and was silent
from 33 s. After the call (or with --check) it prints the level of every second, finds the steady part and suggests
"music_start" for sound.json (mix.py starts the bed there). If the steady part is shorter than the film, loop it by
hand: two cuts a whole number of bars apart, joined with a 0.25 s crossfade (ffmpeg acrossfade), saved as a new file.

Write the prompt from the reference's teardown (reverse-video's listen.py names the genre, mood and instruments).
What worked: the mood in the teardown's own words, the instruments, the key and tempo, and "steady from the first
second to the last, no intro, no drops, no ending, instrumental". A bed CLAP hears as "playful" when the
reference reads "tense" is a gap: check the mood with listen.py on the mix, not by the prompt.
Free instead: any instrumental you have the rights to (CC0 from Openverse or Freesound, or your own), saved as
public/<name>/music.mp3, then --check it.
"""
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import sys, time  # noqa: E402
from _common import Film, film_name, args_without_film, eleven, counter, counter_cost, per_second_db  # noqa: E402


def check(path, need):
    """Print the level of every second, and where the steady part starts and ends."""
    db = per_second_db(path)
    loud = sorted(db)[len(db) // 2] if db else -99  # the median second
    steady = [i for i, d in enumerate(db) if d > loud - 6]
    print('level per second (dBFS):', ' '.join(f'{d:.0f}' for d in db))
    if not steady:
        print('No steady part found: the file is silent or broken.')
        return
    a, b = steady[0], steady[-1] + 1
    gaps = [i for i in range(a, b) if db[i] <= loud - 6]
    print(f'steady from {a} s to {b} s ({b - a} s; the film needs {need:.1f} s)' + (f'; dips at {gaps} s' if gaps else ''))
    if a > 0:
        print(f'set "music_start": {a} in sound.json, so the bed skips the {a} s fade-in')
    if b - a < need:
        print(f'TOO SHORT: the steady part is {need - (b - a):.1f} s shorter than the film. Loop it (see this file\'s top) '
              'or make a longer cue.')


f = Film(film_name())
rest = args_without_film()
S = f.read_json('sound.json', default={})
film_len = float(S.get('end', 60))
out = f.pub / 'music.mp3'
if '--check' in rest:
    if not out.exists():
        sys.exit(f'No {out} yet.')
    check(out, film_len)
    sys.exit(0)
secs = int(film_len + 10)
if '--secs' in rest:
    secs = int(rest[rest.index('--secs') + 1])
prompt = next((a for i, a in enumerate(rest) if not a.startswith('--') and (i == 0 or rest[i - 1] != '--secs')), None)
if not prompt:
    sys.exit(__doc__)
if out.exists() and '--force' not in rest:
    print(f'{out} exists: reusing it (no credits). --force to make a new one.')
    check(out, film_len)
    sys.exit(0)
print(f'Asking for {secs} s of music (the film is {film_len:.1f} s).')
before = counter()
t0 = time.time()
audio = eleven('/v1/music?output_format=mp3_44100_192',
               {'prompt': prompt, 'music_length_ms': secs * 1000, 'model_id': 'music_v1', 'force_instrumental': True}, raw=True)
out.write_bytes(audio)
print(f'{out} in {time.time() - t0:.0f} s')
check(out, film_len)
counter_cost(before)
