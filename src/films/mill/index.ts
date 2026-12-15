// The worked example: "Why Flour Mills Banned Lanterns", 54 s. An original story, cast and set, built in one night
// by the loop in this skill. Copy this folder to start a new film (see the skill's references/engine.md).
import { FilmDef, Word } from '../../types';
import { DURATION, Film } from './film';
import words from './words.json';

export const mill: FilmDef = {
  id: 'Mill',
  duration: DURATION,
  words: words as Word[],
  // thrown out into the snow: "out" (Mole's shock)
  bursts: [{ a: 26.45, b: 27.0, cx: 0.5, cy: 0.33 }],
  voice: 'mill/voice.wav',
  create: (canvas, o) => Film.create(canvas, o),
};
