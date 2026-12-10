// Browser decoder for the ".px" text art format used by the drago repo (art/px/**/*.px).
// Same format as drago's scripts/px_codec.mjs, decoded at runtime so no PNG is ever committed:
//   px 1
//   out <ignored here>
//   size <w> <h>
//   pal <2-char key> #rrggbb      ".." is always transparent
//   rows
//   <one line per pixel row, two characters per pixel>

export function decodePx(text) {
  const lines = text.split('\n');
  const pal = new Map();
  let w = 0, h = 0, i = 0;
  for (; i < lines.length; i++) {
    const [cmd, a, b] = lines[i].split(' ');
    if (cmd === 'size') { w = Number(a); h = Number(b); }
    else if (cmd === 'pal') {
      const r = parseInt(b.slice(1, 3), 16), g = parseInt(b.slice(3, 5), 16), bl = parseInt(b.slice(5, 7), 16);
      // ImageData is little-endian RGBA, so pack as ABGR in a Uint32.
      pal.set(a, ((255 << 24) | (bl << 16) | (g << 8) | r) >>> 0);
    } else if (cmd === 'rows') { i++; break; }
  }
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const px = new Uint32Array(img.data.buffer);
  for (let y = 0; y < h; y++) {
    const line = lines[i + y] || '';
    const base = y * w;
    for (let x = 0; x < w; x++) {
      const c = pal.get(line.substr(x * 2, 2));
      if (c !== undefined) px[base + x] = c;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export async function loadPx(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return decodePx(await res.text());
}

// Trim fully transparent borders so sprites anchor cleanly.
export function trim(src) {
  const { width: w, height: h } = src;
  const d = src.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (d[(y * w + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return src;
  return crop(src, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
}

export function crop(src, sx, sy, sw, sh) {
  const c = document.createElement('canvas');
  c.width = sw; c.height = sh;
  c.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
  return c;
}

// High-quality downscale by repeated halving (one big drawImage step aliases badly on phones).
export function scaleTo(src, tw, th) {
  tw = Math.max(1, Math.round(tw)); th = Math.max(1, Math.round(th));
  let cur = src, cw = src.width, ch = src.height;
  while (cw / 2 >= tw && ch / 2 >= th) {
    const n = document.createElement('canvas');
    n.width = Math.round(cw / 2); n.height = Math.round(ch / 2);
    const c = n.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(cur, 0, 0, n.width, n.height);
    cur = n; cw = n.width; ch = n.height;
  }
  const out = document.createElement('canvas');
  out.width = tw; out.height = th;
  const c = out.getContext('2d');
  c.imageSmoothingQuality = 'high';
  c.drawImage(cur, 0, 0, tw, th);
  return out;
}
