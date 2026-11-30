#!/usr/bin/env node
// Generate one location/dungeon background through KodikRouter's Images API.
//
// Usage:
//   node art_extraction/tools/gen_bg.mjs --id hunter_camp --model black-forest-labs/flux-3-image-klein
//   node art_extraction/tools/gen_bg.mjs --id zarya --model google/gemini-2.5-flash-image --aspect 21:9 --resolution 2K
//
// The prompt is read from art_extraction/08-bg-prompts-ready.md (heading `## N. \`id\``
// followed by a ```text fence), so the doc stays the single source of truth.
// The API key is taken from KODIK_API_KEY or from ~/.kodik/kodik_key.
// Raw output goes to import/bg_generated/<id>_<model-slug>.png.

import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DOC = join(ROOT, 'art_extraction', '08-bg-prompts-ready.md');
const API = 'https://api.kodikrouter.ru/v1/images';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i].replace(/^--/, '');
    out[key] = argv[i + 1];
  }
  return out;
}

function readKey() {
  if (process.env.KODIK_API_KEY) return process.env.KODIK_API_KEY.trim();
  const p = join(homedir(), '.kodik', 'kodik_key');
  if (existsSync(p)) return readFileSync(p, 'utf8').trim();
  throw new Error('no API key: set KODIK_API_KEY or create ~/.kodik/kodik_key');
}

const CAMERA = `CAMERA: standing person eye level, near-horizontal view, horizon line clearly visible at about 28 to 30 percent from the top edge, ground receding into depth. Not a top-down map, not a bird's-eye view, not an isometric diagram.`;

const NO_LANDMARKS = `NO INTERACTIVE LANDMARKS: this scene is wilderness or road only. Do not draw shop stalls, counters, doorways, gates, cave mouths, tents or any building front, and do not leave any landmark-shaped structure in the frame. Nothing in this background is clickable.`;

function shortSpec(id) {
  const text = readFileSync(DOC, 'utf8');
  const re = new RegExp('^### ' + id + '\\nREFS: ([^\\n]+)\\nPROMPT: ([^\\n]+)', 'm');
  const m = text.match(re);
  if (!m) return null;
  return {
    refs: m[1].trim() ? m[1].split(',').map((s) => s.trim()) : [],
    prompt: m[2].trim(),
  };
}

function promptById(id) {
  const text = readFileSync(DOC, 'utf8');
  const re = new RegExp('^## \\d+\\. `' + id + '`\\n\\n```text\\n([\\s\\S]*?)```', 'm');
  let prompt = text.match(re)?.[1];

  if (!prompt) {
    // Prompts without a full block reuse the shared template plus a LOCATION/HOTSPOTS tail.
    const template = text.match(/^## 1\. `zarya`\n\n```text\n([\s\S]*?)```/m)?.[1];
    const tailRe = new RegExp('^### ' + id + '\\n([\\s\\S]*?)(?=\\n### |\\n## |$)', 'm');
    const tail = text.match(tailRe)?.[1];
    if (!template || !tail) throw new Error(`prompt for "${id}" not found in ${DOC}`);
    const head = template.split('\nLOCATION:')[0].trim();
    prompt = `${head}\n${tail.trim()}`;
  }

  // The doc keeps one shared INTERACTIVE LANDMARKS paragraph; for locations without
  // hotspot zones it pushes the model to invent shop doors and cave mouths. Swap it.
  if (/HOTSPOTS: No building hotspots/i.test(prompt)) {
    prompt = prompt.replace(/INTERACTIVE LANDMARKS:[\s\S]*?(?=\n\n)/, NO_LANDMARKS);
  }

  // Models default to a top-down "battle map" when the camera is not stated.
  prompt = prompt.replace('\n\nCOMPOSITION:', `\n\n${CAMERA}\n\nCOMPOSITION:`);
  return prompt.trim();
}

const args = parseArgs(process.argv.slice(2));
const id = args.id;
const model = args.model || 'black-forest-labs/flux-3-image-klein';
const aspect = args.aspect || '21:9';
const resolution = args.resolution || '2K';
if (!id) {
  console.error('usage: gen_bg.mjs --id <locationId> [--model <model>] [--aspect 21:9] [--resolution 2K]');
  process.exit(2);
}

const STYLE_TAIL =
  ' Asymmetric composition, no vertical symmetry, no mirror axis. Dark overcast light, muted desaturated palette, deep shadows.';

const spec = shortSpec(id);
const refIds = args.refs
  ? args.refs.split(',').map((s) => s.trim())
  : (spec?.refs ?? []);

const prompt = args.prompt
  ? args.prompt
  : args['prompt-file']
    ? readFileSync(args['prompt-file'], 'utf8').trim()
    : spec
      ? spec.prompt + STYLE_TAIL
      : promptById(id);
console.error(`model=${model} aspect=${aspect} resolution=${resolution} promptChars=${prompt.length}`);

const body = {
  model,
  prompt,
  n: 1,
  aspect_ratio: aspect,
  resolution,
  output_format: 'png',
  response_format: 'b64_json',
};

if (refIds.length) {
  body.input_references = refIds.map((ref) => {
    const path = ref.includes('/') ? ref : join(ROOT, 'import', `${ref}_background_v0.3.0.png`);
    return {
      type: 'image_url',
      image_url: { url: `data:image/png;base64,${readFileSync(path).toString('base64')}` },
    };
  });
}

const res = await fetch(API, {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${readKey()}`,
    'Content-Type': 'application/json',
    'Idempotency-Key': `bg-${id}-${model.replace(/\W+/g, '-')}-${createHash('sha1').update(JSON.stringify(body)).digest('hex').slice(0, 10)}`,
  },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(300000),
});

const text = await res.text();
if (!res.ok) {
  console.error(`HTTP ${res.status}: ${text.slice(0, 800)}`);
  process.exit(1);
}

const json = JSON.parse(text);
const item = json.data?.[0];
if (!item?.b64_json) {
  console.error('no b64_json in response: ' + text.slice(0, 800));
  process.exit(1);
}

const outDir = join(ROOT, 'import', 'bg_generated');
mkdirSync(outDir, { recursive: true });
const out = join(outDir, `${id}_${model.split('/').pop()}${args.tag ? '_' + args.tag : ''}.png`);
writeFileSync(out, Buffer.from(item.b64_json, 'base64'));
console.log(JSON.stringify({ out, usage: json.usage ?? null }, null, 2));
