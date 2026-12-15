// The Cat That Sold Gin (Bite of History): a 1736 London alley at night, our bean-headed cast, Andrew's voice.
import { FilmDef, Word } from '../../types';
import { DURATION, Film } from './film';
import words from './words.json';

export const gincat: FilmDef = {
  id: 'GinCat',
  duration: DURATION,
  words: words as Word[],
  voice: 'gincat/voice.wav',
  create: (canvas, o) => Film.create(canvas, o),
};
