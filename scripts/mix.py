"""The film's sound: the narration, one music bed under it, and a few effects, mastered by measurement.

python scripts/mix.py --film <name> [picture.mp4] [out.mp4]

Reads src/films/<name>/sound.json:
  end          the film's length in seconds, or "last+0.45" (0.45 s after the last word ends)
  music        the bed, in public/<name>/ (default music.mp3); leave it out for no music
  music_start  where in the music file the bed starts, in seconds (skip a fade-in: music.py --check suggests it)
  bed_under    how far the bed sits under the voice, in LU. Start at 20 to 22, then measure YOURS with reverse-video
               the way the reference was measured and move it. The right number depends on the music file: the
               worked example's 17.7 put the cold test's bed only 13 dB under its voice. Lowering the bed also
               lowers reverse-video's "music heard" share: trade the two, don't chase one.
  voice_eq     an ffmpeg filter chain on the voice (keep it light, at most +-3 dB a band: judge it by ear)
  lufs         the master's loudness (default -14). YouTube and Instagram turn louder masters down to about -14, so
               a reference at -9 to -11 doesn't need matching: going louder only adds limiting.
  ceiling_db   the master's true-peak ceiling (default -1.0 dBTP)
  events       [file in public/<name>/sfx/, when its peak lands (s), the peak's offset in the file (s), gain dB,
                trim [from, to] or null, fade-out s]
               "When" can be a word instead of seconds, so the effects follow a new take or tighten.py the way W does:
               "went" (the word's start), "went#1" (its second saying), "went.e" (its end), with an offset after it,
               "went+0.12" or "Oi.e-0.05". Plain seconds stay where they are when the words move.

Writes out/<name>/mix.wav and, given the picture, the film with sound (default out/<name>/<name>.mp4). The master is
measured after the limiter and corrected (up to four passes) until it lands within 0.3 LU of the target with its true
peak under the ceiling: the old single pass at a fixed sample-peak limit landed 0.5 LU off and 3 dB under.

Measure the mix with reverse-video's measure.py, the same tool and the same stem as the reference: in the worked
example the bed sat 6 to 10 dB too quiet for 131 rounds because ours was measured one way and the reference
another. The bed never ducks (a bed that dips under every effect reads as missing music).
"""
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import re, sys  # noqa: E402
from pathlib import Path  # noqa: E402
from _common import Film, film_name, args_without_film, ff, loud  # noqa: E402

f = Film(film_name())
S = f.read_json('sound.json')
WORDS = f.read_json('words.json', [])


def when(v):
    """Seconds, or a word: "went", "went#1" (its second saying), "went.e" (its end), each with an optional +/- offset;
    "last" is the last word."""
    if isinstance(v, (int, float)):
        return float(v)
    m = re.fullmatch(r'(.+?)(?:#(\d+))?(\.e)?([+-]\d*\.?\d+)?', str(v).strip())
    if not m:
        sys.exit(f'sound.json: "{v}" is neither seconds nor a word')
    w, n, end, off = m.group(1), int(m.group(2) or 0), bool(m.group(3)), float(m.group(4) or 0)
    if w == 'last':
        if not WORDS:
            sys.exit('sound.json: "last" needs words.json')
        return WORDS[-1]['e'] + off
    hits = [x for x in WORDS if x['w'] == w]
    if n >= len(hits):
        sys.exit(f'sound.json: "{w}" (#{n}) is not in words.json')
    return (hits[n]['e'] if end else hits[n]['s']) + off


END = when(S['end'])
VOICE_EQ = S.get('voice_eq') or 'anull'
BED_UNDER = float(_os.environ.get('BED_UNDER', S.get('bed_under', 21)))  # BED_UNDER=19 tries a level without editing
MUSIC_START = float(S.get('music_start', 0))
EVENTS = S.get('events', [])
LUFS = float(S.get('lufs', -14))
CEIL = float(S.get('ceiling_db', -1.0))
music = f.pub / S['music'] if S.get('music') else None


def master(pre, dst):
    """Gain and a limiter, re-measured until loudness and true peak are both on target."""
    m = loud(pre)
    gain = LUFS - float(m['input_i'])
    limit = CEIL - 0.5  # alimiter holds sample peaks; true peaks between samples run higher
    for _ in range(6):
        ff(['-i', str(pre), '-af', f'volume={gain:.2f}dB,alimiter=limit={10 ** (limit / 20):.4f}:attack=2:release=60:level=false', str(dst)])
        m2 = loud(dst)
        miss, over = LUFS - float(m2['input_i']), float(m2['input_tp']) - CEIL
        if abs(miss) < 0.3 and over <= 0:
            break
        gain += miss * 1.3 if miss > 0 else miss  # going up, the limiter eats some of each step
        if over > 0:
            limit -= over + 0.1
    else:
        print(f'note: the master landed {miss:+.2f} LU from the target: the limiter is working hard. A lower target is cleaner.')
    return m2


def main():
    voice = f.voice
    vI = float(loud(voice, VOICE_EQ)['input_i'])
    ins = [voice] + ([music] if music else []) + [f.pub / 'sfx' / e[0] for e in EVENTS]
    first_fx = 2 if music else 1
    chains, labels = [], []
    for i, (name, t, pk, g, trim, fo) in enumerate(EVENTS):
        t = when(t)
        start = max(0.0, t - pk)
        c = f'[{i + first_fx}]'
        if trim:
            c += f'atrim={trim[0]}:{trim[1]},asetpts=PTS-STARTPTS,'
            start = max(0.0, t - (pk - trim[0]))
            c += f'afade=t=out:st={max(0, trim[1] - trim[0] - fo):.3f}:d={fo},'
        c += f'volume={g}dB,aformat=channel_layouts=stereo,adelay={int(start * 1000)}:all=1[e{i}]'
        chains.append(c)
        labels.append(f'[e{i}]')
    mix_in = []
    # the voice is mono: every branch is stereo, or the first input folds the whole mix to mono
    chains.append(f'[0]aformat=channel_layouts=stereo,{VOICE_EQ},apad=whole_dur={END}[v]')
    mix_in.append('[v]')
    if music:
        span = f'atrim={MUSIC_START}:{MUSIC_START + END},asetpts=PTS-STARTPTS'
        mI = float(loud(music, span)['input_i'])
        mgain = (vI - BED_UNDER) - mI
        chains.append(f'[1]{span},afade=t=in:d=0.12,afade=t=out:st={END - 0.8}:d=0.8,volume={mgain:.2f}dB,aformat=channel_layouts=stereo[bed]')
        mix_in.append('[bed]')
        print(f'voice {vI:.1f} LUFS, music {mI:.1f} -> bed gain {mgain:+.1f} dB ({BED_UNDER} LU under the voice)')
    if labels:
        chains.append(''.join(labels) + f'amix=inputs={len(labels)}:normalize=0:duration=longest,extrastereo=m=0.35,apad=whole_dur={END}[fx]')
        mix_in.append('[fx]')
    chains.append(''.join(mix_in) + f'amix=inputs={len(mix_in)}:normalize=0:duration=longest,atrim=0:{END},aformat=sample_rates=48000:channel_layouts=stereo[mix]')
    pre = f.out / 'mix_pre.wav'
    args = []
    for p in ins:
        args += ['-i', str(p)]
    ff(args + ['-filter_complex', ';'.join(chains), '-map', '[mix]', str(pre)])
    m2 = master(pre, f.out / 'mix.wav')
    print(f"mix {m2['input_i']} LUFS (target {LUFS}), {m2['input_tp']} dBTP (ceiling {CEIL}), LRA {m2['input_lra']} -> {f.out / 'mix.wav'}")

    rest = [a for a in args_without_film() if not a.startswith('--')]
    if rest:
        pic = Path(rest[0])
        if not pic.exists():
            sys.exit(f'No picture at {pic}: did the render fail?')
        final = Path(rest[1]) if len(rest) > 1 else f.out / f'{f.name}.mp4'
        ff(['-i', str(pic), '-i', str(f.out / 'mix.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest', str(final)])
        print('wrote', final)


if __name__ == '__main__':
    main()
