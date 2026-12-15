// The starter: the smallest whole film (one place, one actor, four shots, two of them joined, 8.5 s, no audio) in two looks, a day and a
// night, from the same film.ts. To start a new film from it: copy this folder to films/<name>, keep one FilmDef with
// your own id, register it in films/index.ts, then follow the "YOURS" marks in film.ts, looks.ts and world.ts.
import { FilmDef, Word } from '../../types';
import { DURATION, Film } from './film';
import words from './words.json';

// placeholder narration, made-up timings: replace words.json with the one voice.py or words.py writes for your script.
// Once you have the audio, add `voice: '<name>/voice.wav'` (under public/). `bursts` adds speed lines on a panic beat:
// take its times from the words, like W in film.ts, never raw seconds, so a new take or tighten.py moves it too (a test
// film hard-coded them and a re-take left them 0.4 s early), e.g. with a word lookup like film.ts's at():
//   bursts: [{ a: word('went').s, b: word('wild').e + 0.24, cx: 0.5, cy: 0.36 }]
const words_ = words as Word[];

export const starterDay: FilmDef = {
  id: 'StarterDay',
  duration: DURATION,
  words: words_,
  create: (canvas, o) => Film.create(canvas, o, 'day'),
};

export const starterNight: FilmDef = {
  id: 'StarterNight',
  duration: DURATION,
  words: words_,
  create: (canvas, o) => Film.create(canvas, o, 'night'),
};
