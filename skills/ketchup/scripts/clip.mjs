#!/usr/bin/env node
// Usage: node clip.mjs <spec.json> <out.mp4>
// Spec: { "title": string, "pairs": [ { "caption": string, "before"?: image, "after"?: image } ] }
// Image paths are relative to the spec file. Writes a silent 1280x720 30 fps mp4: a title card,
// then one slide per pair (before left, after right, caption below). Needs magick and ffmpeg.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const [specArg, outArg] = process.argv.slice(2);
const fail = msg => {
  console.error(msg);
  process.exit(1);
};
if (!specArg || !outArg) fail('usage: node clip.mjs <spec.json> <out.mp4>');
for (const tool of ['magick', 'ffmpeg']) {
  try {
    execFileSync(tool, ['-version'], { stdio: 'ignore' });
  } catch {
    fail(`${tool} is not installed or not on the PATH`);
  }
}

let spec;
try {
  spec = JSON.parse(readFileSync(specArg, 'utf8'));
} catch (e) {
  fail(`${specArg}: cannot read or parse (${e.message})`);
}
if (typeof spec?.title !== 'string' || !spec.title) fail(`${specArg}: "title" must be a non-empty string`);
if (!Array.isArray(spec.pairs) || !spec.pairs.length) fail(`${specArg}: "pairs" must be a non-empty array`);
const dir = dirname(resolve(specArg));
spec.pairs.forEach((p, i) => {
  if (typeof p?.caption !== 'string' || !p.caption) fail(`${specArg}: pairs[${i}] needs a "caption" string`);
  if (!p.before && !p.after) fail(`${specArg}: pairs[${i}] needs a "before" or an "after" image`);
  for (const k of ['before', 'after']) {
    if (p[k] && !existsSync(resolve(dir, p[k]))) fail(`${specArg}: pairs[${i}].${k} not found: ${p[k]}`);
  }
});

const FONT = '/System/Library/Fonts/Helvetica.ttc';
const font = existsSync(FONT) ? ['-font', FONT] : [];
const seconds = text => Math.max(3, Math.ceil(text.split(' ').filter(Boolean).length / 3));
const tmp = mkdtempSync(join(tmpdir(), 'clip-'));
// Text goes through a file: caption:@file shows %, @ and \ as typed.
const textTile = (name, text, size, pointsize, fill) => {
  const file = join(tmp, name);
  writeFileSync(file, text);
  return ['(', '-background', 'none', '-fill', fill, ...font, '-pointsize', String(pointsize), '-size', size,
    '-gravity', 'center', `caption:@${file}`, '+repage', ')'];
};
const place = (x, y) => ['-gravity', 'NorthWest', '-geometry', `+${x}+${y}`, '-composite'];

let failed;
try {
  const slides = [{ text: spec.title, args: [...textTile('title.txt', spec.title, '1100x400', 72, 'white'), ...place(90, 160)] }];
  spec.pairs.forEach((p, i) => {
    const shots = [['Before', p.before], ['After', p.after]].filter(([, f]) => f);
    const w = shots.length === 2 ? 588 : 1200;
    const args = [];
    shots.forEach(([label, f], j) => {
      const x = shots.length === 2 ? 40 + j * 612 : 40;
      args.push(
        ...textTile(`l${i}${j}.txt`, label, `${w}x36`, 26, '#aaaaaa'), ...place(x, 70),
        '(', resolve(dir, f), '-resize', `${w}x440`, '-background', 'none', '-gravity', 'center', '-extent', `${w}x440`, '+repage', ')',
        ...place(x, 120),
      );
    });
    args.push(...textTile(`c${i}.txt`, p.caption, '1120x110', 32, 'white'), ...place(80, 585));
    slides.push({ text: p.caption, args });
  });

  const inputs = [];
  slides.forEach((s, i) => {
    const png = join(tmp, `s${i}.png`);
    execFileSync('magick', ['-size', '1280x720', 'xc:#111111', '-gravity', 'NorthWest', ...s.args, png]);
    inputs.push('-loop', '1', '-t', String(seconds(s.text)), '-i', png);
  });
  const chain = slides.map((_, i) => `[${i}:v]`).join('');
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex',
    `${chain}concat=n=${slides.length}:v=1:a=0,fps=30,format=yuv420p[v]`, '-map', '[v]', '-c:v', 'libx264',
    '-movflags', '+faststart', resolve(outArg)], { stdio: ['ignore', 'ignore', 'pipe'] });
  console.log(resolve(outArg));
} catch (e) {
  failed = `clip failed: ${String(e.stderr || e.message).trim()}`;
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
if (failed) fail(failed);
