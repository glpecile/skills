#!/usr/bin/env node
// Usage: node visual.mjs <spec.json> <out.html>
// Spec: { "title": string, "since"?: string, "video"?: file, "next": [ { "text": string, "url"?: string } ],
//   "items": [ { "title": string, "url"?: string, "state"?: string, "caption"?: string, "commit"?: string, "old"?: true,
//     "before"?: image, "after"?: image, "clip"?: video, "marks"?: [ { "at": [left, top, width, height], "text": string } ] } ] }
// Paths are relative to the spec file. "at" is in % of the after image. Writes one page that holds every picture and video.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';

const [specArg, outArg] = process.argv.slice(2);
const fail = msg => {
  console.error(`visual: ${msg}`);
  process.exit(1);
};
if (!specArg || !outArg) fail('usage: node visual.mjs <spec.json> <out.html>');
let spec;
try {
  spec = JSON.parse(readFileSync(specArg, 'utf8'));
} catch (e) {
  fail(`${specArg}: cannot read or parse (${e.message})`);
}
if (!spec?.title || !Array.isArray(spec.next) || !Array.isArray(spec.items) || !spec.items.length) fail('the spec needs "title", "next" and at least one item');

const IMAGE = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const VIDEO = { '.mp4': 'video/mp4', '.webm': 'video/webm' };
const inline = (file, types, where) => {
  const path = resolve(dirname(resolve(specArg)), file);
  const type = types[extname(path).toLowerCase()];
  if (!type) fail(`${where}: ${file} must end in ${Object.keys(types).join(', ')}`);
  if (!existsSync(path)) fail(`${where}: file not found: ${file}`);
  return `data:${type};base64,${readFileSync(path).toString('base64')}`;
};
const link = (url, where) => {
  if (url !== undefined && !/^https?:\/\//.test(url)) fail(`${where}: "url" must start with http:// or https://`);
};
spec.next.forEach((n, i) => {
  if (!n?.text) fail(`next[${i}] needs "text"`);
  link(n.url, `next[${i}]`);
});
spec.items.forEach((x, i) => {
  const where = `items[${i}]`;
  if (!x?.title) fail(`${where} needs "title"`);
  link(x.url, where);
  for (const k of ['before', 'after']) if (x[k]) x[k] = inline(x[k], IMAGE, where);
  if (x.clip) x.clip = inline(x.clip, VIDEO, where);
  if (x.marks && !x.after) fail(`${where} has "marks" but no "after"`);
  for (const m of x.marks ?? []) if (m?.at?.length !== 4 || !m.at.every(Number.isFinite) || !m.text) fail(`${where}: each mark needs "at" with 4 numbers, and "text"`);
});
if (spec.video) spec.video = inline(spec.video, VIDEO, 'video');

const page = readFileSync(new URL('../assets/visual.html', import.meta.url), 'utf8');
writeFileSync(outArg, page.replace('"SPEC"', () => JSON.stringify(spec).replaceAll('<', '\\u003c')));
console.log(resolve(outArg));
