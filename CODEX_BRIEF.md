# Brief: "The Cat That Sold Gin", a Rick's Clips–quality Short in three.js

You are building a 60–75 second vertical (1080×1920, 30 fps) animated history Short for the YouTube channel **Bite of History**. Everything is code: three.js scenes inside Remotion. No paid AI images or video. The quality bar is the YouTube channel **Rick's Clips**: fast, clear visual storytelling where every spoken line is *shown* by a character doing something, with a lively camera.

The characters are already made (the **rounded cast**, see below). Your job is the directing: staging, acting, camera, timing, sound, and a clean render.

---

## 1. The repository

- Repo: `github.com/AndrewSultann/yt-render` (private; Andrew gives you access)
- Branch: **`film`**. Clone with `git clone -b film https://github.com/AndrewSultann/yt-render.git`
- Do your work on a new branch from `film` (for example `codex-gincat`). Don't touch `main` (the production renderer).

What's in the `film` branch:

| Path | What it is |
|---|---|
| `src/engine/core.ts` | Renderer, ink outline pass, depth of field, bloom, grade. |
| `src/engine/rounded.ts` | **The rounded cast**: `figure(spec)` builds one character; `.pose(state, angle, blink)` poses it. Ported from Andrew's character pack (`rounded-cast/cast.mjs`). Includes our additions: per-character `skin`, period clothes (`coat`, `dress`, `apron`), hats (`tricorn`, `tophat`, `cap`, `bonnet`) and `round` build. |
| `src/engine/rmoves.ts` | The cast's motion library: 21 original moves (idle, walk, run, talk, explain, point, nod, shrug, shock, scared, think, sit, crouch, lean…) plus 13 story moves we added (hammer, laugh, smirk, whisper, hush, peek, offer, grab, pour, hang, lantern, march, dragged, walkQuiet). `sample(name, t)` returns a pose; `blendPose(a, b, k)` eases between two. |
| `src/engine/styles.ts` | `RoundedActor`: the adapter that puts the rounded cast in a film (placement, heading, moves, props in hands: hammer, lantern, jug, coin, key, cup). Ignore the other test styles in this file. |
| `src/engine/cast.ts`, `paint.ts`, `sky.ts`, `fx2.ts`, `util.ts` | Older flat-card cast (not used now), painted surface textures, sky, effects, easing/noise helpers. |
| `src/films/gincat/world.ts` | The set: a 1736 London alley at night: houses, lanterns, the cat sign, the lead pipe, his room with the funnel, the notice board with the Gin Act poster, the lock-up door, the city skyline. |
| `src/films/gincat/film.ts` | The film: shot list (`shots()`), camera helpers (`move`, `drift`, `shake`, `joinAt`), cast list and poses. **Currently only the first 7 lines are staged, as a 30 s test, and the staging is weak. Treat it as a starting point, not a model.** |
| `src/films/gincat/looks.ts` | Lighting looks (NIGHT, ROOM). |
| `src/films/gincat/script.json` / `words.json` | The 16 narration lines; every word's start/end time in seconds (already includes a 0.5 s lead-in). |
| `public/gincat/voice.wav` | The current test soundtrack (first 36 s only, with effects). |
| `assets/voice/gincat_v2_full.wav` + `gincat_v2_lines.json` | **Andrew's full narration** (his cloned voice), with per-line start/end and per-word timings. |
| `assets/voice/gincat_retake_lines13_14.wav` + `.json` | Clean re-takes of lines 13 and 14 (index 12 and 13: "The informers came running…" and "But you see, to report a gin seller…"). In the full take those two lines say "gin" wrong; splice these in. |
| `scripts/stills.mjs`, `scripts/render.mjs` | Render single frames / a video (see §6). |
| `.github/workflows/film.yml` | Parallel render on GitHub Actions (18–30 runners, then join). |

The original character pack (zip: `bite-of-history-threejs-cast`) has the untouched `rounded-cast/` demo (`index.html`, `cast.mjs`, `moves.mjs`, preview PNGs). Use it to see how the cast is meant to look and move.

---

## 2. The story (final script, do not change the words)

The narration is recorded. Captions show the words as written here.

1. He nailed a wooden cat to his window, and told all of London to talk to it.
2. The neighbours laughed at him. Who buys anything from a cat?
3. You see, in 1736, London banned selling gin without a £50 licence.
4. Get caught, and an informer could turn you in for a reward.
5. Informers prowled every alley. Gin sellers were dragged off to prison by the dozen.
6. So he had a friend rent the house, so his name was on nothing.
7. He hung up the cat, and slid a thin lead pipe under its paw.
8. That night, a voice whispered at the window.
9. Puss, give me two pennies of gin.
10. Two coins dropped into the cat's mouth.
11. Inside, he poured gin into a funnel, and it trickled out of the pipe under the cat's paw.
12. By the end of the week, half of London was lining up to whisper at the cat.
13. The informers came running. They watched the coins go in. They watched the gin come out.
14. But you see, to report a gin seller, an informer had to name the person renting the house.
15. And nobody knew who that was.
16. You can't arrest a cat.

Facts behind it (from Dudley Bradstreet's 1755 memoir): the 1736 Gin Act required a £50 licence and rewarded informers. A friend rented a house in Blue Anchor Alley and sublet it to him privately. He hung a cat sign in the window with a lead pipe under its paw and a funnel inside. Buyers said "Puss, give me two pennyworth of gin", put the coins in the cat's mouth, and the gin came out of the pipe. To report a seller, an informer needed the name of the person renting the house. **Never say or show his real name**; he is only "he".

---

## 3. The look

- **Cast:** the rounded cast only (`RoundedActor`). Period clothes: long coats and tricorns for gentlemen, top hat for the head informer, caps for workers, dresses with aprons and mob caps (bonnets) for women. Give every character a different skin tone and build.
- **World:** the existing alley at night: blue-violet moonlight, warm lanterns, wet cobbles. Keep the ink outlines light (`ink ≈ 0.45`) so the soft 3D cast and the world match.
- **Captions:** Rick's Clips style. 1–2 words at a time, bold white with a dark outline, about 70% down the frame, never covering the key action. **Years in gold** (`1736`); this is already in `src/Captions.tsx`.

### Cast list

| Who | Look |
|---|---|
| **Hero** | Tricorn with gold trim, dark green long coat, waistcoat, sly. |
| **Neighbour man** | Cap, mustache, round. |
| **Neighbour woman** | Mob cap, red dress, apron. |
| **Gin seller (woman)** | Teal dress, apron. |
| **Head informer** | Top hat, black coat, mustache, tall. |
| **Second informer / constable** | Tricorn, brown coat. |
| **Buyer** | Worker, scarf. |
| **Friend** | Cap, waistcoat. |
| **Landlord** | Tricorn, round. |
| **Crowd** | 4–6 extras for the queue and the background. |

---

## 4. Directing rules (the part that matters most)

These come from a frame-by-frame study of Rick's Clips and from what went wrong in our tests.

1. **Every line gets a visible action that tells the story on mute.** Before building a shot, write one sentence: "We see ___ do ___." If a viewer with no sound couldn't follow the line, the shot fails. Narration over a character standing still is the #1 failure to avoid.
2. **Framing changes every ~2.1 s on average** (median). No shot over ~3 s unless the camera or action is clearly evolving. Our test had 3–4.5 s dead holds. Don't.
3. **Camera: move, land, hold.** The camera moves into a framing and *settles before the payoff word*. Mix angles: low, high, top-down, over-the-shoulder, through-an-object (through the cat's mouth slot), close-ups for faces, inserts for props. No two consecutive shots from the same angle; never reuse a framing. No whip moves shorter than 0.7 s (they read as glitches).
4. **Acting is big and early.**
   - A lead-up before every action (a wind-up before the hammer strike, a glance down the alley before the whisper).
   - Actions land on their word, 2–4 frames before the stressed syllable.
   - Reactions are held ~1 s (double takes for the informers).
   - Characters look at and face each other, not the camera.
   - No one is ever frozen: blinks, weight shifts, breathing.
5. **Mouths move only for quoted lines** ("Who buys anything from a cat?", "Puss, give me two pennies of gin"), and only on those words. During narration, faces act with eyes, brows and body.
6. **Props must be readable:** big enough to see on a phone, lit, and not hidden behind bodies. Coins are big and shiny; the key is visible; the cup is visible.
7. **Composition:**
   - Subject 25–50% of the frame height.
   - Faces never cropped at the top.
   - Foreground depth where possible (out-of-focus object in front).
   - Nobody blocks the action with their back unless it's an intentional over-the-shoulder shot.
8. **Continuity:**
   - At the start the cat is a bare board in his hands.
   - The pipe doesn't exist until line 7.
   - The room's funnel is only shown in line 11.
   - Nothing appears before it's introduced.
9. **Frame 0 is the thumbnail:** hero mid-swing with the cat big in frame. Speech starts at 0.5 s. End by holding on the grinning cat through "cat", then a soft wooden knock so the Short loops back to the hammer.

### Shot-by-shot beats (minimum; add more shots if it helps the ~2 s rhythm)

| # | Line | What we must see |
|---|---|---|
| 1 | Nailed a wooden cat | He holds the cat board against the wall and hammers it up: three strikes landing on "nailed", "cat", "window", the board jolting. |
|  | Told all of London | He turns to the alley and opens his arms like a showman; people in windows look. |
| 2 | Neighbours laughed | Two neighbours in a doorway burst out laughing, looking at him: shoulder bounce, one laughs a beat later. |
|  | Who buys…? | Close on the cap neighbour asking (lip sync), pointing at the cat. |
| 3 | You see, in 1736 | The camera rises over the rooftops to London and the dome under the moon ("1736" in gold). |
|  | Banned selling gin… £50 licence | Straight-on insert of the poster; the "£50" lands as the word is said. |
| 4 | Get caught | A woman sells a cup of gin from a barrel; a top hat leans out of the shadows behind her. |
|  | Turn you in for a reward | The informer points; a hand drops a big shiny coin into his palm. |
| 5 | Prowled every alley | Low angle: two informers with a lantern stalk toward the camera through fog. |
|  | Dragged off to prison | A constable hauls the seller by the collar across frame to the barred lock-up door, which slams. |
| 6 | Friend rent the house | The landlord hands a friend a big key at the door; the hero hides around the corner. |
|  | Name was on nothing | Close: the hero, finger to his lips, wink. |
| 7 | Hung up the cat | He lifts the cat onto its hooks in the window. |
|  | Lead pipe under its paw | Macro: the pipe slides in under the raised paw. |
| 8 | That night… whispered | High wide shot: empty moonlit alley; a buyer creeps in, glancing over his shoulder. |
| 9 | Puss, give me… | Close: the buyer leans to the cat and whispers (lip sync). |
| 10 | Two coins dropped | Insert: two big coins, one after the other, clink into the cat's mouth. |
| 11 | Poured gin into a funnel | Inside the room: he pours from a jug into the funnel. |
|  | Trickled out of the pipe | Outside: a thin stream from the pipe under the paw fills the buyer's cup. |
| 12 | Half of London lining up | Top-down: a long queue down the alley to the cat; the line steps forward once. |
| 13 | Informers came running | They run in and skid to a stop. |
|  | Coins go in | Their eyes follow a coin into the mouth. |
|  | Gin come out | Their eyes follow the stream into a cup (point of view: buyer, cup filling, empty dark window). |
| 14 | Had to name the person renting the house | The informer bangs on the door; the landlord shrugs, the friend shrugs. |
| 15 | Nobody knew who that was | The informers peer into the empty dark window, frustrated. |
| 16 | You can't arrest a cat | Push in to the grinning cat; the informers slump behind; hold, then knock. |

---

## 5. Sound

- **Voice:** `assets/voice/gincat_v2_full.wav`, with lines 13 and 14 replaced by the clean re-takes. Use `gincat_v2_lines.json` / `gincat_retake_lines13_14.json` for the timings, and rebuild `src/films/gincat/words.json` from the final cut.
  - Keep a 0.5 s lead-in.
  - Shorten any pause between phrases longer than ~0.5 s (don't speed up the voice; Andrew found a sped-up voice too fast).
- **Effects on exact words:**
  - three hammer knocks, a burst of laughter
  - a whoosh on the rise, a coin clink for the reward
  - footsteps, the lock-up door slam, a key jingle
  - the pipe scraping in, two distinct coin clinks into the mouth, a muffled pour inside, liquid into the cup
  - crowd murmur for the queue, running footsteps, a door knock
  - a soft knock at the very end (loop point)
- **Music:** a free CC0 or self-generated quiet bed (period feel, e.g. harpsichord or lute) that sits **18–20 dB under the voice**, rises at "You see" and at the payoff, and ducks under speech.
- **Final mix:** stereo, −14 LUFS integrated, true peak ≤ −1.5 dBFS. Our test had the music too loud and peaks over full scale.

---

## 6. Rendering

```
npm ci
# one frame or a few frames (fast check)
CHROME=/usr/bin/google-chrome RGL=swiftshader node scripts/stills.mjs 0 150 300 --id GinCat --scale 0.5 --out out/check
# a video segment
CHROME=/usr/bin/google-chrome RGL=swiftshader node scripts/render.mjs --id GinCat --name test --quality 0 --scale 0.75 --from 0 --to 299 --concurrency 1
```

- Without a GPU, use `RGL=swiftshader` (with a local Chrome) or `RGL=swangle` (on GitHub runners). With a GPU, leave `RGL` unset.
- **Known bug:** with `--concurrency 2` (two tabs in one browser), SwiftShader produces corrupted tiled frames and black frames. Use `--concurrency 1` and run separate processes on separate frame ranges to go faster.
- `--quality 1` = full motion blur (slow); `--quality 0` = preview.
- `scripts/sheet.py <dir> <out.jpg>` makes a contact sheet.
- **GitHub:** `.github/workflows/film.yml` renders in parallel on push to `film`, reading `film.id`, `film.frames`, `film.jobs`, `film.quality`, `film.voice`. Andrew's free Actions minutes for this month are used up, so the workflow will fail until they reset or he sets a spending limit. Render locally.
- **Composition id:** `GinCat` (registered in `src/films/gincat/index.ts`). `DURATION` is currently cut at line 7 (`TEST_LINES = 7` in `film.ts`); remove that limit for the full film.

---

## 7. How to check your work before showing it

Never judge from single stills: our earlier versions looked fine as stills and were static in motion.

1. **For every shot,** render an 8-frame strip across its length and confirm the action named in the beat table is visible *and changes across the strip*.
2. **Measure the cut:** framing changes, median shot length (target ~2.1 s), longest hold (≤3 s), frozen frames (none), black or glitched frames (none).
3. **Check every caption frame:** the caption doesn't cover the action, and no next-line words leak at the end.
4. **Watch for these known flaws from our tests:**
   - neighbours standing side by side not laughing
   - the seller and landlord shown from behind blocking the action
   - the bonnet from behind looking like a bald head with red blobs (the hair pokes through)
   - the hammer held sideways never touching the board
   - a blue flash off the hammer head
   - the pipe already in place before line 7
   - the camera never actually rising over London
   - washing on the lines reading as floating squares in the sky
   - finger-to-lips reading as hand-on-chin
   - the paw looking like an orange sausage
   - everyone the same skin tone
5. **Sound:** check loudness and peaks with `ffmpeg -af ebur128`.

## 8. Deliverables

- `GinCat - full.mp4`: 1080×1920, 30 fps, full motion blur, with the final mix.
- A contact sheet (1 frame per second) and a short report: shot list with timings, the measurements from §7, and anything you couldn't solve.
- All code committed on your branch.
