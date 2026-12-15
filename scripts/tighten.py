"""Close the narrator's pauses, for a reference whose narrator never stops (the worked example's reference talks
99% of the time; an ElevenLabs take leaves about 0.23 s after nearly every comma and full stop, so it talks 83 to 88%).

Two ways:
- stretch (the default): every phrase keeps its start time (so every cut, which lands on a phrase start, stays where
  it is); the gap after it shrinks to GAP, and the phrase is slowed with atempo just enough to fill the time, at most
  MAXSTRETCH. Dramatic pauses (over 0.3 s) keep KEEP. It can't remove a gap, only fill it: a take that pauses 25% of
  the time tops out at about 84% talking at --max 1.15.
- close (--close): the stretch, then what each gap has left is REMOVED and every later phrase moves earlier; a short
  gap keeps --gap, a pause over 0.3 s keeps --keep. The take gets shorter and every time in the film moves: use it on
  a fresh take, before the film is built on it, in a film whose W table reads words.json (the starter's at() does).
  Aim the word gaps at about 0.1 s: reverse-video measures pauses with Whisper, which ends words about 0.06 s earlier
  than ElevenLabs' timings, so a 0.22 s gap by the take's own times measured as a 0.26 to 0.40 s pause. In the
  candle-auction test film, --close --max 1.08 --keep 0.06 --gap 0.05 took a take from 83% talking and 269 words a
  minute (too fast: re-taken slower) to 98.7% and 219, the reference's 99% and 201 to 222.

LISTEN before you keep it. In the worked example, closing the pauses scored as the second-biggest win by the
numbers, and it was the change that broke the voice: an earlier version stretched with rubberband, whose phase
vocoder smeared the consonants into a reverby, robotic voice nobody noticed until a human played it. atempo
(time-domain) keeps them. Play the result next to voice_orig.wav before building on it.

With nobody to listen (an unattended loop), keep the stretch at the default 1.15 or under and put "listen to the
tightened voice against voice_orig.wav" on the list of things the user must judge. The cold test ran it at 1.25 by
the numbers alone.

python scripts/tighten.py --film <name>                 dry run: the stretch per phrase
python scripts/tighten.py --film <name> --apply         writes public/<name>/voice.wav (the take kept as
                                                        voice_orig.wav) and words.json (kept as words_orig.json)
  --max 1.15     the most a phrase may be slowed (default 1.15)
  --map 12.4 20  print where those times (in the original take) land after tightening
  --close        remove what each gap has left after the stretch (above)
  --keep 0.22    what a pause over 0.3 s keeps (the word gap is this plus TAIL, 0.04)
  --gap 0.08     with --close: what a short gap keeps

Words inside a phrase move (and with --close, everything after the first gap), so after --apply it lists every time
written as plain seconds in the film's folder (film.ts, index.ts, world.ts, sound.json: anything but words.json) that
sat on a word whose time moved, with its new time. Update them before the next render, or better, write them from W.
"""
import json, pathlib, re, shutil, subprocess, sys, tempfile
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from _common import Film, film_name, ff, dur

GAP = 0.0        # the gap left after a phrase (0.07 still left Whisper hearing 9.9 pauses a minute)
KEEP = 0.22      # what a dramatic pause (> 0.3 s now) keeps
SPLIT = 0.15     # gaps longer than this are pauses
TAIL = 0.04      # audio kept after a phrase's last word (its release)
MAXSTRETCH = float(sys.argv[sys.argv.index('--max') + 1]) if '--max' in sys.argv else 1.15
CLOSE = '--close' in sys.argv
CLOSE_GAP = float(sys.argv[sys.argv.index('--gap') + 1]) if '--gap' in sys.argv else 0.08  # --close: a short gap keeps
if '--keep' in sys.argv:  # what a pause over 0.3 s keeps (the word gap is this plus TAIL)
    KEEP = float(sys.argv[sys.argv.index('--keep') + 1])


def plan(words, total):
    """Phrases as (start, end_of_audio_kept, new_length): start fixed, end = next phrase start - gap."""
    starts = [0]
    for i in range(len(words) - 1):
        if words[i + 1]['s'] - words[i]['e'] > SPLIT:
            starts.append(i + 1)
    ph = []
    for k, i0 in enumerate(starts):
        i1 = (starts[k + 1] - 1) if k + 1 < len(starts) else len(words) - 1
        a = 0.0 if k == 0 else words[i0]['s']
        if k + 1 < len(starts):
            nxt = words[i1 + 1]['s']
            gap = nxt - words[i1]['e']
            keep = KEEP if gap > 0.3 else (CLOSE_GAP if CLOSE else GAP)
            b = min(words[i1]['e'] + TAIL, nxt)
            new_len = (nxt - keep) - a
            new_len = min(new_len, (b - a) * MAXSTRETCH)  # a lone word ("Then,") can't drawl: the rest stays gap
            new_len = max(new_len, b - a)  # never squeeze
            rest = nxt - a - new_len
            ph.append(dict(i0=i0, i1=i1, a=a, b=b, new=new_len, keep=min(rest, keep) if CLOSE else rest, gap=gap))
        else:
            ph.append(dict(i0=i0, i1=i1, a=a, b=total, new=total - a, keep=0.0, gap=0.0))
    na = 0.0  # each phrase's start in the new take (equal to `a` unless --close)
    for p in ph:
        p['na'] = na
        na += p['new'] + p['keep']
    return ph


def tmap(ph):
    def f(t):
        for p in ph:
            if p['a'] <= t <= p['b'] + 1e-6:
                return p['na'] + (t - p['a']) * p['new'] / (p['b'] - p['a'])
        for p in ph:  # inside a gap: after its phrase, at most `keep` on
            if p['b'] < t:
                last = p
        return last['na'] + last['new'] + min(t - last['b'], last['keep'])
    return f


def main():
    apply = '--apply' in sys.argv
    f_ = Film(film_name())
    voice = f_.voice
    orig = f_.pub / 'voice_orig.wav'
    words_p = f_.words
    words_o = f_.src / 'words_orig.json'
    src = orig if orig.exists() else voice
    words = json.loads((words_o if words_o.exists() else words_p).read_text(encoding='utf-8'))
    total = dur(src)
    ph = plan(words, total)
    f = tmap(ph)
    for p in ph:
        r = p['new'] / (p['b'] - p['a'])
        print(f"{p['a']:6.2f}-{p['b']:6.2f} x{r:.3f}  gap {p['gap']:.2f} -> {p['keep']:.2f}  '{words[p['i0']]['w']} .. {words[p['i1']]['w']}'")
    talk = sum(w['e'] - w['s'] for w in words)
    print(f'phrases {len(ph)}, length {total:.2f}s; stretch mean x{sum(p["new"] for p in ph) / sum(p["b"] - p["a"] for p in ph):.3f}')
    if CLOSE:
        print(f'--close: the new take is {ph[-1]["na"] + ph[-1]["new"]:.2f}s (was {total:.2f}s)')
    if '--map' in sys.argv:
        for t in [float(x) for x in sys.argv[sys.argv.index('--map') + 1:] if re.fullmatch(r'[\d.]+', x)]:
            print(f'{t:.3f} -> {f(t):.3f}')
    if not apply:
        return
    with tempfile.TemporaryDirectory() as td:
        td = pathlib.Path(td)
        parts = []
        for k, p in enumerate(ph):
            seg = td / f'p{k:03d}.wav'
            tempo = (p['b'] - p['a']) / p['new']
            af = f'atrim={p["a"]:.4f}:{p["b"]:.4f},asetpts=PTS-STARTPTS'
            if abs(tempo - 1) > 0.002:
                # atempo (time-domain WSOLA), not rubberband: rubberband's phase vocoder with transients=smooth
                # smeared the consonants into a reverby, robotic voice (scored against the raw take, round 133)
                af += f',atempo={tempo:.5f}'
            af += f',apad=whole_dur={p["new"]:.4f},atrim=0:{p["new"]:.4f}'
            ff(['-i', str(src), '-af', af, '-ar', '44100', '-ac', '1', str(seg)])
            parts.append(seg)
            if p['keep'] > 0:
                sil = td / f's{k:03d}.wav'
                ff(['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', f'{p["keep"]:.4f}', str(sil)])
                parts.append(sil)
        lst = td / 'list.txt'
        lst.write_text(''.join(f"file '{x.as_posix()}'\n" for x in parts), encoding='utf-8')
        sr = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate,channels', '-of', 'csv=p=0', str(src)], capture_output=True, text=True).stdout.strip()
        rate, ch = sr.split(',')[:2]
        new_take = td / 'voice_new.wav'
        ff(['-f', 'concat', '-safe', '0', '-i', str(lst), '-ar', rate, '-ac', ch, str(new_take)])
        # only now that the new take exists: keep the originals (once), then put the new take in place
        if not orig.exists():
            shutil.copy(voice, orig)
        if not words_o.exists():
            shutil.copy(words_p, words_o)
        shutil.copy(new_take, voice)
    prev = json.loads(words_p.read_text(encoding='utf-8'))  # the timings film.ts was written against
    new_words = [dict(w, s=round(f(w['s']), 3), e=round(f(w['e']), 3)) for w in words]
    words_p.write_text(json.dumps(new_words, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'wrote {voice} ({dur(voice):.2f}s, was {total:.2f}s) and {words_p}')
    report_moved(f_.src, prev if len(prev) == len(new_words) else words, words, new_words)
    if CLOSE:
        print('--close moved every phrase after the first gap: any time in the film written as raw seconds and not on a '
              'word has moved too (an offset from W, like W.x + 0.3, follows by itself)')


def report_moved(src, prev, words, new_words):
    """Every number in the film's folder that sat on a word start or end (in the last words.json or the original
    take) whose time moved: file, line, old -> new."""
    marks = []
    for ref in (prev, words):
        if len(ref) != len(new_words):
            continue
        for i, w in enumerate(ref):
            marks.append((w['s'], new_words[i]['s'], w['w'], 'start'))
            marks.append((w['e'], new_words[i]['e'], w['w'], 'end'))
    hits = []
    for fp in sorted(src.iterdir()):
        # the files that hold times; world.ts and looks.ts are metres and colours, and match word times by chance
        if fp.suffix not in ('.ts', '.tsx', '.json') or fp.name.startswith('words') or fp.stem in ('world', 'looks'):
            continue
        for n, line in enumerate(fp.read_text(encoding='utf-8').splitlines(), 1):
            # a time copied from words.json has 2 or 3 decimals; 1.5 or 0.3 is an offset or a length
            for m in re.finditer(r'(?<![\w.])(\d+\.\d{2,3})(?![\w.])', line):
                t = float(m.group(1))
                if t < 0.3:
                    continue
                mk = next((x for x in marks if abs(x[0] - t) < 0.006), None)
                if mk and abs(mk[1] - t) > 0.015:
                    hits.append((fp.name, n, t, mk[1], mk[2], mk[3]))
    if hits:
        print('times in the film on words that moved: update them (or write them from W) before the next render')
        print('(a guess from the numbers: a value that only looks like a time, a distance or a size, can show up here)')
        for name, n, t, nt, w, which in hits:
            print(f'  {name}:{n}  {t} -> {nt:.3f}   (the {which} of "{w}")')
    else:
        print('no plain-seconds times in the film sat on a moved word')


if __name__ == '__main__':
    main()
