"""Shared helpers for the kit's scripts: a film's paths, ffmpeg, and the ElevenLabs key.

Every script takes --film <name> (default: mill), the folder under src/films/. A film's files:
  src/films/<name>/script.txt   the narration, as it will be read
  src/films/<name>/voice.json   the ElevenLabs voice: {"voice_id": "...", "model": "...", "settings": {...}}
  src/films/<name>/words.json   every word with its start and end (from voice.py or words.py)
  src/films/<name>/sound.json   the mix: the bed level, the voice EQ, the effects and when they land
  public/<name>/voice.wav       the narration the film plays (voice_orig.wav: the untouched take)
  public/<name>/music.mp3       the music bed
  public/<name>/sfx/*.wav       the effects
  out/<name>/                   renders, stills, mixes (never shipped)

The ElevenLabs key is read from the ELEVENLABS_API_KEY environment variable or a .env file in the kit folder.
It is never printed.
"""
import json, os, pathlib, re, subprocess, sys, time, urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]


def film_name(argv=None):
    argv = sys.argv if argv is None else argv
    if '--film' in argv:
        return argv[argv.index('--film') + 1]
    return 'mill'


def args_without_film(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if '--film' in argv:
        i = argv.index('--film')
        del argv[i:i + 2]
    return argv


class Film:
    def __init__(self, name):
        self.name = name
        self.src = ROOT / 'src/films' / name
        self.pub = ROOT / 'public' / name
        self.out = ROOT / 'out' / name
        if not self.src.is_dir():
            sys.exit(f'No film folder {self.src}. Copy src/films/mill to start one.')
        self.pub.mkdir(parents=True, exist_ok=True)
        self.out.mkdir(parents=True, exist_ok=True)

    @property
    def words(self):
        return self.src / 'words.json'

    @property
    def voice(self):
        return self.pub / 'voice.wav'

    def read_json(self, name, default=None):
        p = self.src / name
        if not p.exists():
            if default is not None:
                return default
            sys.exit(f'Missing {p}')
        return json.loads(p.read_text(encoding='utf-8'))


def ff(args):
    return subprocess.run(['ffmpeg', '-hide_banner', '-y', *args], capture_output=True, text=True, check=True)


def dur(p):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(p)],
                       capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


def per_second_db(path):
    """The RMS level of every second of an audio file, in dBFS (mono, 8 kHz is plenty to see a fade)."""
    import array, math
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', '8000', '-f', 's16le', '-'],
                       capture_output=True, check=True)
    a = array.array('h')
    a.frombytes(r.stdout[:len(r.stdout) // 2 * 2])
    out = []
    for i in range(0, len(a) - 7999, 8000):
        sec = a[i:i + 8000]
        rms = math.sqrt(sum(x * x for x in sec) / len(sec)) / 32768
        out.append(20 * math.log10(rms) if rms > 0 else -99.0)
    return out


def loud(path, af=''):
    """Integrated loudness (LUFS), true peak and range, by ffmpeg's loudnorm, optionally after a filter chain."""
    r = ff(['-i', str(path), '-af', (af + ',' if af else '') + 'loudnorm=I=-14:TP=-2:print_format=json', '-f', 'null', '-'])
    return json.loads(re.findall(r'\{[^{}]*"input_i"[^{}]*\}', r.stderr)[-1])


# ------------------------------------------------------------------ ElevenLabs

def eleven_key():
    k = os.environ.get('ELEVENLABS_API_KEY')
    if not k:
        env = ROOT / '.env'
        if env.exists():
            for line in env.read_text(encoding='utf-8').splitlines():
                m = re.match(r'\s*ELEVENLABS_API_KEY\s*=\s*"?([^"\s]+)"?', line)
                if m:
                    k = m.group(1)
    if not k:
        sys.exit('No ElevenLabs key: set ELEVENLABS_API_KEY, or put ELEVENLABS_API_KEY=... in a .env file in the kit folder.')
    return k


def eleven(path, body=None, raw=False, timeout=600, headers=False):
    """Call the ElevenLabs API. body=None is a GET. Returns parsed JSON, or bytes with raw=True; with headers=True,
    (result, response headers), so a caller can find its own request in the account's history by its request-id."""
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request('https://api.elevenlabs.io' + path, data=data,
                                 headers={'xi-api-key': eleven_key(), 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        b = r.read()
        h = {k.lower(): v for k, v in r.headers.items()}
    out = b if raw else json.loads(b)
    return (out, h) if headers else out


# ------------------------------------------------------------------ credits
# What a call cost, read honestly. The cold test (29 Nov 2026) showed the old way, the account counter read 2 s
# after the call, printed "about 0" every time: the counter lags about a minute.
#  - Speech: the account's history keeps each request with the counter before and after it. Exact, and only ours.
#  - Music and effects aren't in the history. The counter, re-read once it has caught up, is the only measure, and
#    it's account-wide: anything else spent on the same key in that minute counts too. Say so when reporting.

def counter():
    """(characters used this period, the limit) for the whole account."""
    d = eleven('/v1/user/subscription')
    return d.get('character_count'), d.get('character_limit')


def speech_cost(request_id, tries=10):
    """The exact credits one text-to-speech request cost, from the account history; None if it can't be found."""
    if not request_id:
        return None
    for _ in range(tries):
        for it in eleven('/v1/history?page_size=30').get('history', []):
            if it.get('request_id') == request_id:
                a, b = it.get('character_count_change_from'), it.get('character_count_change_to')
                if a is not None and b is not None:
                    return b - a
        time.sleep(3)
    return None


def counter_cost(before, wait=75):
    """Credits used since `before` (a counter() reading), once the counter has caught up. An upper bound."""
    print(f'Waiting {wait} s for the account counter to catch up (it lags about a minute)...', flush=True)
    time.sleep(wait)
    after = counter()
    used = after[0] - before[0]
    print(f'Credits: {used} by the account counter ({after[0]:,} of {after[1]:,} used this period). It is '
          'account-wide: anything else that used this key in the last minute is counted too, so this is an upper bound.')
    return used
