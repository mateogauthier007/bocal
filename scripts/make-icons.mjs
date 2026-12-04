// Génère les icônes de l'app (PNG) sans dépendance : un bocal rempli des quatre couleurs de repas.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const C = { bg: hex('#FFF8EE'), surface: hex('#FFFDF9'), ink: hex('#2A2420'), pdj: hex('#F39B4E'), dej: hex('#3E8E5E'), col: hex('#E4587C'), din: hex('#6B2F5B') };

/** Distance signée à un rectangle arrondi (négative à l'intérieur). */
function box(px, py, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, bx = (x1 - x0) / 2 - r, by = (y1 - y0) / 2 - r;
  const qx = Math.abs(px - cx) - bx, qy = Math.abs(py - cy) - by;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function colorAt(x, y) {
  const st = 0.034;
  const body = [0.2, 0.31, 0.8, 0.87, 0.12];
  const neck = [0.29, 0.245, 0.71, 0.315, 0.035];
  const lid = [0.235, 0.155, 0.765, 0.25, 0.04];
  if (box(x, y, ...lid) <= 0) return C.ink;
  const dBody = box(x, y, ...body);
  if (Math.abs(dBody + st / 2) <= st / 2) return C.ink;
  if (dBody < 0) {
    // Couches de bas en haut : matin, midi, goûter, soir.
    const top = 0.87 - st, levels = [[0.12, C.pdj], [0.105, C.dej], [0.075, C.col], [0.1, C.din]];
    let yb = top;
    for (const [h, c] of levels) { if (y <= yb && y > yb - h) return c; yb -= h; }
    return C.surface;
  }
  const dNeck = box(x, y, ...neck);
  if (dNeck <= 0) return C.ink;
  return C.bg;
}

function render(size, pad = 0) {
  const SS = 4, px = Buffer.alloc(size * size * 3);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let r = 0, g = 0, b = 0;
    for (let sj = 0; sj < SS; sj++) for (let si = 0; si < SS; si++) {
      let u = (i + (si + 0.5) / SS) / size, v = (j + (sj + 0.5) / SS) / size;
      u = (u - pad) / (1 - 2 * pad); v = (v - pad) / (1 - 2 * pad);
      const c = colorAt(u, v + 0.01);
      r += c[0]; g += c[1]; b += c[2];
    }
    const o = (j * size + i) * 3, n = SS * SS;
    px[o] = Math.round(r / n); px[o + 1] = Math.round(g / n); px[o + 2] = Math.round(b / n);
  }
  return png(size, px);
}

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = buf => { let c = ~0; for (const x of buf) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
function png(size, rgb) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) { raw[y * (size * 3 + 1)] = 0; rgb.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const out = resolve(import.meta.dirname, '../public');
mkdirSync(out, { recursive: true });
writeFileSync(resolve(out, 'apple-touch-icon.png'), render(180));
writeFileSync(resolve(out, 'icon-192.png'), render(192));
writeFileSync(resolve(out, 'icon-512.png'), render(512));
// Version « maskable » : marge de sécurité pour les lanceurs qui découpent en cercle.
writeFileSync(resolve(out, 'icon-maskable-512.png'), render(512, 0.1));
console.log('Icônes écrites dans', out);
