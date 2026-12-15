// The captions, set per film (FilmDef.captions) from the reference's teardown. The defaults are the worked example's
// reference, measured with reverse-video: one word at a time, 0.13 s ahead of the voice, centred at 70.4% of the
// height, white #FCFCFA in a heavy grotesque (Archivo Black, open licence), cap height about 55 px, a thin near-black
// outline and a soft drop shadow, the transcript's own case and punctuation.
// The cold test's reference (another channel) used three words at 78.2% in a bold sans: { words: 3, y: 0.782,
// lead: 0.1, font: 'Inter', weight: 700, size: 72, stroke: 5 }. A group never runs across a comma or a full stop.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { CaptionStyle, Word } from './types';

export const DEFAULT_CAPTIONS: CaptionStyle = {
  words: 1,
  minHold: 0.65,
  y: 0.704,
  lead: 0.13,
  font: 'CapSans',
  weight: 900,
  size: 74,
  color: '#FCFCFA',
  stroke: 6,
  strokeColor: '#080606',
  shadow: '0px 4px 8px rgba(0,0,0,0.55)',
};

interface Group {
  s: number;
  e: number;
  text: string;
}

/** words in groups of `per`, broken at punctuation; a group that would be gone in under minHold takes one more */
function groups(words: Word[], per: number, minHold: number): Group[] {
  const out: Group[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (!cur.length) return;
    out.push({ s: cur[0].s, e: cur[cur.length - 1].e, text: cur.map((w) => w.w + w.p).join(' ').replace(/["“”]/g, '') });
    cur = [];
  };
  for (let i = 0; i < words.length; i++) {
    cur.push(words[i]);
    if (per > 1 && /[.,!?;:]/.test(words[i].p)) {
      flush();
      continue;
    }
    if (cur.length >= per) {
      const nxt = words[i + 1];
      if (per > 1 && nxt && cur.length < per + 1 && nxt.s - cur[0].s < minHold) continue;
      flush();
    }
  }
  flush();
  return out;
}

export const Captions: React.FC<{ words: Word[]; style?: Partial<CaptionStyle> }> = ({ words, style }) => {
  const c = { ...DEFAULT_CAPTIONS, ...style };
  const frame = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const t = frame / fps;
  const gs = React.useMemo(() => groups(words, c.words, c.minHold), [words, c.words, c.minHold]);
  let shown: string | null = null;
  for (let i = 0; i < gs.length; i++) {
    const on = gs[i].s - c.lead;
    const off = i + 1 < gs.length ? Math.max(gs[i + 1].s - c.lead, gs[i].e) : gs[i].e + 0.6;
    if (t >= on && t < off) shown = gs[i].text;
  }
  if (!shown) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div
        style={{
          position: 'absolute',
          left: 40,
          right: 40,
          top: height * c.y,
          transform: 'translateY(-50%)',
          textAlign: 'center',
          fontFamily: c.font,
          fontWeight: c.weight,
          fontSize: c.size,
          letterSpacing: c.font === 'CapSans' ? '-0.015em' : '0.005em',
          color: /\b1[0-9]{3}\b/.test(shown) ? '#F5C542' : c.color, // a year is gold
          WebkitTextStroke: c.stroke ? `${c.stroke}px ${c.strokeColor}` : undefined,
          paintOrder: 'stroke fill',
          textShadow: c.shadow,
          whiteSpace: c.words > 1 ? 'nowrap' : undefined,
        }}
      >
        {shown}
      </div>
    </AbsoluteFill>
  );
};
