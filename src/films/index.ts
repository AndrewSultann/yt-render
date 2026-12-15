// Every film in this project. A new film: copy films/starter (the minimal template, a day and a night look) or
// films/mill (the full worked example) to films/<name>, then add it here.
import { FilmDef } from '../types';
import { mill } from './mill';
import { starterDay, starterNight } from './starter';
import { gincat, gincatEngrave, gincatShadow, gincatToy, gincatCarica, gincatClay, gincatRounded } from './gincat';

export const FILMS: FilmDef[] = [mill, starterDay, starterNight, gincat, gincatEngrave, gincatToy, gincatShadow, gincatCarica, gincatClay, gincatRounded];
