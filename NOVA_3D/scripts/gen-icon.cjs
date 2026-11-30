/* Génère resources/icon.png (512×512) sans dépendance externe. Exécution : node scripts/gen-icon.cjs */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 512;

function crc32(buf) {
  let c;
  const table = crc32.table || (crc32.table = (() => {
    const t = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c;
    }
    return t;
  })());
  c = 0 ^ -1;
  for (let i = 0; i < buf.length; i++) c = (c >>> 8) ^ table[(c ^ buf[i]) & 0xff];
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function inRoundedRect(x, y, s, r) {
  const cx = Math.min(Math.max(x, r), s - r);
  const cy = Math.min(Math.max(y, r), s - r);
  return (x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r || (x >= r && x <= s - r) || (y >= r && y <= s - r);
}

function inTriangle(px, py, a, b, c) {
  const sign = (o1, o2, o3) => (o1.x - o3.x) * (o2.y - o3.y) - (o2.x - o3.x) * (o1.y - o3.y);
  const d1 = sign({ x: px, y: py }, a, b);
  const d2 = sign({ x: px, y: py }, b, c);
  const d3 = sign({ x: px, y: py }, c, a);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

const S = SIZE;
const CX = S / 2, CY = S / 2 + 10;
const W = S * 0.27, H = S * 0.155, TOP = S * 0.31;
const T = { x: CX, y: CY - TOP };
const L = { x: CX - W, y: CY - TOP + H };
const R = { x: CX + W, y: CY - TOP + H };
const M = { x: CX, y: CY - TOP + 2 * H };
const BL = { x: CX - W, y: CY - TOP + 2 * H + H };
const BR = { x: CX + W, y: CY - TOP + 2 * H + H };
const B = { x: CX, y: CY - TOP + 3 * H };

const BG = [26, 29, 46];
const TOPC = [150, 120, 255];
const LEFTC = [92, 62, 210];
const RIGHTC = [196, 160, 255];

const rows = [];
for (let y = 0; y < S; y++) {
  const row = Buffer.alloc(1 + S * 4);
  for (let x = 0; x < S; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    if (inRoundedRect(x, y, S, S * 0.22)) {
      const t = Math.min(1, Math.hypot(x - S * 0.2, y - S * 0.15) / (S * 1.05));
      r = Math.round(BG[0] + (58 - BG[0]) * (1 - t));
      g = Math.round(BG[1] + (40 - BG[1]) * (1 - t));
      b = Math.round(BG[2] + (96 - BG[2]) * (1 - t));
      a = 255;
      if (inTriangle(x + 0.5, y + 0.5, T, R, M) || inTriangle(x + 0.5, y + 0.5, T, M, L)) {
        r = TOPC[0]; g = TOPC[1]; b = TOPC[2];
      } else if (inTriangle(x + 0.5, y + 0.5, L, M, B) || inTriangle(x + 0.5, y + 0.5, L, B, BL)) {
        r = LEFTC[0]; g = LEFTC[1]; b = LEFTC[2];
      } else if (inTriangle(x + 0.5, y + 0.5, M, R, BR) || inTriangle(x + 0.5, y + 0.5, M, BR, B)) {
        r = RIGHTC[0]; g = RIGHTC[1]; b = RIGHTC[2];
      }
    }
    const o = 1 + x * 4;
    row[o] = r; row[o + 1] = g; row[o + 2] = b; row[o + 3] = a;
  }
  rows.push(row);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0);
ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(Buffer.concat(rows), { level: 9 })),
  chunk('IEND', Buffer.alloc(0))
]);

const outDir = path.join(__dirname, '..', 'resources');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon.png'), png);
console.log('icon.png écrit (' + png.length + ' octets)');
