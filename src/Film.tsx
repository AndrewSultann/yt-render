import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { FILMS } from './films';
import { FilmEngine } from './types';
import { Captions } from './Captions';
import { SpeedLines } from './SpeedLines';

export interface FilmProps {
  film: string; // a FilmDef id
  quality: number; // 0: one subframe per frame (stills, previews); 1: each shot's motion blur
  scale: number; // render scale (0.5 for quick drafts; measure at 1, see references/loop.md)
  captions: boolean;
  audio: boolean;
  [key: string]: unknown;
}

let fontsReady: Promise<void> | null = null;
/** Open fonts only (SIL OFL, licences in public/fonts): Inter for in-world text, Archivo Black for captions. */
export function loadFonts() {
  if (!fontsReady) {
    const faces = [
      new FontFace('Inter', `url(${staticFile('fonts/Inter-Bold.ttf')}) format('truetype')`, { weight: '700' }),
      new FontFace('Inter', `url(${staticFile('fonts/Inter-Black.ttf')}) format('truetype')`, { weight: '900' }),
      new FontFace('CapSans', `url(${staticFile('fonts/ArchivoBlack-Regular.ttf')}) format('truetype')`, { weight: '900' }),
    ];
    fontsReady = Promise.all(faces.map((f) => f.load())).then((fs) => {
      for (const f of fs) (document.fonts as unknown as { add: (f: FontFace) => void }).add(f);
    });
  }
  return fontsReady;
}

export const FilmPlayer: React.FC<FilmProps> = ({ film: id, quality, scale, captions, audio, thumbCam }) => {
  const film = FILMS.find((f) => f.id === id);
  if (!film) throw new Error(`No film "${id}" in src/films/index.ts`);
  // a thumbnail's own camera ({ pos, tgt, fov }), read by an engine's renderShot if it supports one
  (globalThis as { __thumbCam?: unknown }).__thumbCam = thumbCam ?? null;
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<FilmEngine | null>(null);
  const [init] = useState(() => delayRender(`Building ${id}`));
  const first = useRef(true);

  useEffect(() => {
    let e: FilmEngine | null = null;
    loadFonts()
      .then(() => film.create(canvas.current!, { width, height, scale }))
      .then((x) => {
        e = x;
        setEngine(x);
      })
      .catch((err) => cancelRender(err));
    return () => e?.dispose();
  }, [film, width, height, scale]);

  useLayoutEffect(() => {
    if (!engine) return;
    const h = delayRender(`frame ${frame}`);
    try {
      engine.frame(frame / fps, fps, quality);
    } catch (err) {
      cancelRender(err);
    }
    continueRender(h);
    if (first.current) {
      first.current = false;
      continueRender(init);
    }
  }, [engine, frame, fps, quality, init]);

  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      <canvas ref={canvas} width={width} height={height} style={{ width, height }} />
      <SpeedLines bursts={film.bursts ?? []} />
      {captions ? <Captions words={film.words} style={film.captions} /> : null}
      {audio && film.voice ? <Audio src={staticFile(film.voice)} /> : null}
    </AbsoluteFill>
  );
};
