// Draws the app icons (black tile, white cup, grey saucer and steam) as PNG files for the installable app. No dependencies.
// Usage: node tools/make-icons.mjs   → src/pwa/icons/icon-180.png, icon-192.png, icon-512.png, icon-maskable-512.png
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'pwa', 'icons');
mkdirSync(out, { recursive: true });

const BG = [11, 11, 12], CUP = [255, 255, 255], SAUCER = [161, 161, 166];
// signed distances in the 64-unit design space of the favicon
const box = (x, y, x0, y0, x1, y1, r) => { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2 - r, hy = (y1 - y0) / 2 - r; const dx = Math.abs(x - cx) - hx, dy = Math.abs(y - cy) - hy; return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r; };
const seg = (x, y, ax, ay, bx, by, w) => { const px = x - ax, py = y - ay, vx = bx - ax, vy = by - ay; const t = Math.max(0, Math.min(1, (px * vx + py * vy) / (vx * vx + vy * vy))); return Math.hypot(px - vx * t, py - vy * t) - w / 2; };
const cupBody = (x, y) => Math.min(box(x, y, 17, 22, 43, 34, 0), y >= 34 ? Math.hypot(x - 30, y - 34) - 13 : 1e9, y < 34 && y > 22 && x > 17 && x < 43 ? -1 : 1e9);
const handle = (x, y) => Math.min(x >= 46 ? Math.abs(Math.hypot(x - 46, y - 32) - 5) - 1.9 : 1e9, seg(x, y, 42, 27, 46, 27, 3.8), seg(x, y, 42, 37, 46, 37, 3.8));
const steam = (x, y) => Math.min(seg(x, y, 25, 9, 25, 16, 3), seg(x, y, 31, 7, 31, 16, 3), seg(x, y, 37, 9, 37, 16, 3));
const saucer = (x, y) => seg(x, y, 14, 51, 46, 51, 3.8);

function draw(size, { maskable = false, rounded = true } = {}) {
  const px = new Uint8Array(size * size * 4), SS = 4;
  // maskable icons keep the cup inside the central safe zone
  const scale = maskable ? 0.74 : 0.9, off = 32 - 32 / scale;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sj = 0; sj < SS; sj++) for (let si = 0; si < SS; si++) {
      const u = ((i + (si + 0.5) / SS) / size) * 64, v = ((j + (sj + 0.5) / SS) / size) * 64;
      const inTile = maskable || !rounded ? true : box(u, v, 0, 0, 64, 64, 14) <= 0;
      if (!inTile) continue;
      const x = off + u / scale * 1, y = off + v / scale * 1 + 1.5;
      let c = BG;
      if (saucer(x, y) <= 0) c = SAUCER;
      if (cupBody(x, y) <= 0 || handle(x, y) <= 0) c = CUP;
      if (steam(x, y) <= 0) c = SAUCER;
      r += c[0]; g += c[1]; b += c[2]; a += 255;
    }
    const n = SS * SS, k = (j * size + i) * 4, cov = a / n / 255;
    px[k] = cov ? Math.round(r / (cov * n)) : 0; px[k + 1] = cov ? Math.round(g / (cov * n)) : 0; px[k + 2] = cov ? Math.round(b / (cov * n)) : 0; px[k + 3] = Math.round(a / n);
  }
  return png(size, size, px);
}

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (const x of buf) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

writeFileSync(join(out, 'icon-180.png'), draw(180, { rounded: false }));
writeFileSync(join(out, 'icon-192.png'), draw(192));
writeFileSync(join(out, 'icon-512.png'), draw(512));
writeFileSync(join(out, 'icon-maskable-512.png'), draw(512, { maskable: true }));
console.log('icons written to', out);
