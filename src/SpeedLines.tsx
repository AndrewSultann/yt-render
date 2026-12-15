import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { Burst } from './types';

/** Speed lines: frame-wide white wedges from the edges toward a clear oval round the face, popped on for under a
 *  second on a panic beat, redrawn every two frames, under the captions. The film lists its bursts (FilmDef.bursts). */

function rand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const SpeedLines: React.FC<{ bursts: Burst[] }> = ({ bursts }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  const b = bursts.find((x) => t >= x.a && t < x.b);
  if (!b) return null;
  const r = rand(1241 + Math.floor(frame / 2) * 7919);
  const cx = b.cx * W, cy = b.cy * H;
  const R = Math.hypot(W, H);
  // pop on, hold, and thin out over the last frames
  const fade = Math.min(1, (b.b - t) / 0.12);
  const paths: string[] = [];
  const n = 54;
  for (let i = 0; i < n; i++) {
    const a = ((i + r() * 0.8) / n) * Math.PI * 2;
    // the clear oval round the face: wider than tall, lines stop short of it by a random amount
    const inner = (0.3 + r() * 0.22) * Math.min(W, H);
    const ex = Math.cos(a), ey = Math.sin(a);
    const x0 = cx + ex * inner * 1.05, y0 = cy + ey * inner * 1.25;
    const w = (3 + r() * 9) * (W / 1080);
    const px = -ey * w, py = ex * w;
    const x1 = cx + ex * R, y1 = cy + ey * R;
    paths.push(`M${x0.toFixed(1)},${y0.toFixed(1)} L${(x1 + px).toFixed(1)},${(y1 + py).toFixed(1)} L${(x1 - px).toFixed(1)},${(y1 - py).toFixed(1)} Z`);
  }
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <path d={paths.join(' ')} fill="#ffffff" fillOpacity={0.82 * fade} />
      </svg>
    </AbsoluteFill>
  );
};
