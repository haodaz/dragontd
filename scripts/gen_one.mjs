// Generate ONE image with a Gemini image model. Reads GEMINI_API_KEY from dragontd/.env.local only
// (that file is git-ignored; never commit it, this repository is public).
//   node scripts/gen_one.mjs <name> [--ref=a.png,b.px] [--aspect=16:9] [--size=2K] [--force]
// Reads art/prompts/<name>.txt and writes art/gen/<name>.png. One call per run, by design: no batching.
// An existing output is kept unless --force is given, so a run is never paid for twice.
// --ref takes PNG/JPEG files or .px art sources (decoded here), comma-separated.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || '1']; }));
const [name] = args.filter((a) => !a.startsWith('--'));
if (!name) { console.error('usage: node scripts/gen_one.mjs <name> [--ref=..] [--aspect=16:9] [--size=2K] [--force]'); process.exit(1); }
const promptFile = join(root, 'art/prompts', name + '.txt');
const out = join(root, 'art/gen', name + '.png');
if (fs.existsSync(out) && !flags.force) { console.log('exists, skipped (no call):', out); process.exit(0); }
const envPath = join(root, '.env.local');
const envLine = fs.existsSync(envPath) && fs.readFileSync(envPath, 'utf8').split('\n').find((l) => l.startsWith('GEMINI_API_KEY='));
if (!envLine) { console.error('GEMINI_API_KEY missing: put GEMINI_API_KEY=... in dragontd/.env.local'); process.exit(1); }
const KEY = envLine.slice(envLine.indexOf('=') + 1).trim();
let prompt = fs.readFileSync(promptFile, 'utf8').trim();
// A prompt may start with "# aspect: 1:1" / "# ref: path,path" lines.
for (const m of prompt.matchAll(/^# (\w+): (.+)$/gm)) if (!(m[1] in flags)) flags[m[1]] = m[2].trim();
prompt = prompt.replace(/^# \w+: .+\n?/gm, '').trim();

// Minimal .px -> PNG (RGBA) so the dragons' own art can be used as a reference.
function pxToPng(text) {
  const lines = text.split('\n'); const pal = new Map(); let w = 0, h = 0, i = 0;
  for (; i < lines.length; i++) { const [c, a, b] = lines[i].split(' '); if (c === 'size') { w = +a; h = +b; } else if (c === 'pal') pal.set(a, b); else if (c === 'rows') { i++; break; } }
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { const line = lines[i + y] || ''; for (let x = 0; x < w; x++) { const col = pal.get(line.substr(x * 2, 2)); const o = y * (w * 4 + 1) + 1 + x * 4; if (col) { raw[o] = parseInt(col.slice(1, 3), 16); raw[o + 1] = parseInt(col.slice(3, 5), 16); raw[o + 2] = parseInt(col.slice(5, 7), 16); raw[o + 3] = 255; } } }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const parts = [];
for (const r of (flags.ref ? String(flags.ref).split(',') : []).map((s) => s.trim()).filter(Boolean)) {
  const p = join(root, r);
  if (!fs.existsSync(p)) { console.error('reference not found:', r, '(generate it first?)'); process.exit(1); }
  const data = r.endsWith('.px') ? pxToPng(fs.readFileSync(p, 'utf8')) : fs.readFileSync(p);
  parts.push({ inlineData: { mimeType: /\.jpe?g$/i.test(r) ? 'image/jpeg' : 'image/png', data: data.toString('base64') } });
}
parts.push({ text: prompt });
const model = flags.model || 'gemini-3-pro-image';
const body = { contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: flags.aspect || '16:9', imageSize: flags.size || '2K' } } };
console.log(`1 paid call: ${model}, ${name}, refs ${parts.length - 1}`);
const t0 = Date.now();
const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': KEY, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const data = await res.json();
if (data.error) { console.error('API error', data.error.code, String(data.error.message).slice(0, 400)); process.exit(1); }
const img = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
if (!img) { console.error('no image returned:', JSON.stringify(data, (k, v) => (k === 'data' ? '…' : v)).slice(0, 600)); process.exit(1); }
fs.mkdirSync(dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.from(img.inlineData.data, 'base64'));
fs.appendFileSync(join(root, 'art/gen/usage.jsonl'), JSON.stringify({ at: new Date().toISOString(), name, model, ms: Date.now() - t0, usage: data.usageMetadata }) + '\n');
console.log('saved', out, `${Date.now() - t0}ms`);
