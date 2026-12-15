// The Cat That Sold Gin (Bite of History): a 1736 London alley at night, our bean-headed cast, Andrew's voice.
import { FilmDef, Word } from '../../types';
import { DURATION, Film } from './film';
import words from './words.json';

const variant = (id: string, style: 'engrave' | 'toy' | 'shadow' | 'carica' | 'clay' | 'rounded'): FilmDef => ({ id, duration: DURATION, words: words as Word[], create: (canvas, o) => Film.create(canvas, o, style) });
export const gincatEngrave = variant('GinCatEngrave', 'engrave');
export const gincatToy = variant('GinCatToy', 'toy');
export const gincatShadow = variant('GinCatShadow', 'shadow');
export const gincatCarica = variant('GinCatCarica', 'carica');
export const gincatClay = variant('GinCatClay', 'clay');
export const gincatRounded = variant('GinCatRounded', 'rounded');

export const gincat: FilmDef = {
  id: 'GinCat',
  duration: DURATION,
  words: (words as Word[]).filter((w) => w.s < DURATION),
  voice: 'gincat/voice.wav',
  create: (canvas, o) => Film.create(canvas, o, 'rounded'),
};
