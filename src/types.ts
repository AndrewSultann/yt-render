// What a film gives the player: its length, its words (for the captions), and an engine that draws any time.
export interface Word {
  w: string; // the word
  s: number; // start, seconds
  e: number; // end, seconds
  p: string; // punctuation after it
}

/** Frame-wide speed lines on a panic beat: from a to b seconds, round a clear oval at (cx, cy) (0-1 of the frame). */
export interface Burst {
  a: number;
  b: number;
  cx: number;
  cy: number;
}

/** How the captions look and move: set these from the teardown's caption section (reverse-video). */
export interface CaptionStyle {
  words: number; // words a caption (the worked example's reference: 1; the cold test's: 3)
  minHold: number; // with words > 1: a caption that would be gone sooner (s) takes one more word
  y: number; // the caption's centre, 0-1 of the frame height
  lead: number; // seconds a caption comes up before its first word is spoken
  font: string; // 'CapSans' (Archivo Black) or 'Inter' (open fonts in public/fonts)
  weight: number;
  size: number; // px at 1080 wide
  color: string;
  stroke: number; // outline width, px (0: none)
  strokeColor: string;
  shadow: string; // CSS text-shadow
}

export interface FilmEngine {
  /** draw the film at t seconds; quality 0 = one subframe (previews), 1 = each shot's motion blur */
  frame(t: number, fps: number, quality: number): void;
  dispose(): void;
}

export interface FilmDef {
  id: string; // the Remotion composition id
  duration: number; // seconds
  words: Word[];
  bursts?: Burst[];
  /** the captions, if they differ from the worked example's (src/Captions.tsx, DEFAULT_CAPTIONS) */
  captions?: Partial<CaptionStyle>;
  /** the narration under public/, e.g. 'mill/voice.wav' (played when the audio prop is on) */
  voice?: string;
  create(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }): FilmEngine | Promise<FilmEngine>;
}
