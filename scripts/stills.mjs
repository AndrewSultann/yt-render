// Render chosen frames of a film as PNGs, bundling once: the quickest way to look at a change.
//   node scripts/stills.mjs 0 60 120 ... --id Mill [--quality 0] [--scale 1] [--out out/stills] [--nocaps]
// --id is required (a missing id used to render the worked example without a word).
// Frames are at 30 fps (frame = seconds x 30). Make a contact sheet: python scripts/sheet.py out/stills out/sheet.jpg
import fs from 'node:fs';
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';

const args = process.argv.slice(2);
const opt = (name, d) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : d;
};
const frames = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1] || '').startsWith('--')).map(Number);
const id = opt('--id', null);
if (!id || !frames.length) {
  console.error('Usage: node scripts/stills.mjs <frame> [<frame> ...] --id <composition id> (the worked example is Mill).');
  process.exit(2);
}
try {
  const inputProps = { film: id, quality: Number(opt('--quality', 0)), scale: Number(opt('--scale', 1)), captions: !args.includes('--nocaps'), audio: false };
  const outDir = path.resolve(opt('--out', 'out/stills'));
  fs.mkdirSync(outDir, { recursive: true });
  const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts'), publicDir: path.resolve('public') });
  const chromiumOptions = { gl: process.env.RGL || 'angle' };
  const composition = await selectComposition({ serveUrl, id, inputProps, chromiumOptions, browserExecutable: process.env.CHROME || null });
  const t0 = Date.now();
  for (const f of frames) {
    const output = path.join(outDir, `f${String(f).padStart(4, '0')}.png`);
    await renderStill({ serveUrl, composition, frame: f, output, overwrite: true, inputProps, chromiumOptions, timeoutInMilliseconds: 600000, browserExecutable: process.env.CHROME || null });
    process.stdout.write(`${f} `);
  }
  console.log(`\ndone in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
} catch (err) {
  console.error(`\nSTILLS FAILED: ${err?.stack || err}`);
  process.exit(1);
}
