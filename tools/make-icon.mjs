// Draws the connector's icon and writes connector/icon.png, 512 by 512 with transparent corners.
//   node tools/make-icon.mjs [other file to write instead]
// The drawing, on a grid of 160 by 160: a deep purple tile that fills the square (corner radius 36), a folder in
// white outline (line 9), and a gold padlock in outline at its lower right (line 9.5, a dot for the keyhole), with
// a patch in the tile's colour behind the padlock that interrupts the folder's line. Original artwork.
// Needs nothing but Node: every point is tested against the shapes themselves, 64 times per pixel.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const SIZE = 512;            // the picture, in pixels
const GRID = 160;            // the grid the drawing is given on
const SUB = 8;               // points tested per pixel, in each direction
const TILE = [0x3B, 0x2A, 0x6B]; const WHITE = [0xFF, 0xFF, 0xFF]; const GOLD = [0xFF, 0xD2, 0x7A];

// Distance from a point to a rounded rectangle's edge: negative inside.
function roundRect(px, py, x, y, w, h, r) {
  const qx = Math.abs(px - (x + w / 2)) - (w / 2 - r); const qy = Math.abs(py - (y + h / 2)) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function toSegment(px, py, [ax, ay, bx, by]) {
  const dx = bx - ax; const dy = by - ay; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
// An arc: centre, radius, the angle it starts at and how far it turns (angles grow clockwise on the screen).
function toArc(px, py, [cx, cy, r, from, turn]) {
  const TWO = 2 * Math.PI; const at = ((Math.atan2(py - cy, px - cx) - from) % TWO + TWO) % TWO;
  if (at <= turn) return Math.abs(Math.hypot(px - cx, py - cy) - r);
  return Math.min(Math.hypot(px - (cx + r * Math.cos(from)), py - (cy + r * Math.sin(from))), Math.hypot(px - (cx + r * Math.cos(from + turn)), py - (cy + r * Math.sin(from + turn))));
}
const toLine = (px, py, line) => Math.min(...line.segments.map((s) => toSegment(px, py, s)), ...line.arcs.map((a) => toArc(px, py, a)));
const Q = Math.PI / 2;
// The folder: a closed line with a tab at the upper left, its corners rounded with radius 9.
const folder = {
  segments: [[30, 103, 30, 50], [39, 41, 59, 41], [59, 41, 70, 52], [70, 52, 113, 52], [122, 61, 122, 103], [113, 112, 39, 112]],
  arcs: [[39, 50, 9, 2 * Q, Q], [113, 61, 9, 3 * Q, Q], [113, 103, 9, 0, Q], [39, 103, 9, Q, Q]],
};
// The padlock's shackle: two short uprights joined by a half circle, with round ends.
const shackle = { segments: [[106, 106, 106, 97], [128, 97, 128, 106]], arcs: [[117, 97, 11, 2 * Q, 2 * Q]] };
const FOLDER_LINE = 9; const PADLOCK_LINE = 9.5;

// The colour at one point of the grid, or null outside the tile. Later shapes lie over earlier ones.
function colourAt(x, y) {
  if (roundRect(x, y, 0, 0, GRID, GRID, 36) > 0) return null;
  let c = TILE;
  if (toLine(x, y, folder) <= FOLDER_LINE / 2) c = WHITE;
  if (roundRect(x, y, 88, 74, 58, 70, 14) <= 0) c = TILE;          // the patch behind the padlock
  if (toLine(x, y, shackle) <= PADLOCK_LINE / 2) c = GOLD;
  const body = roundRect(x, y, 98, 104, 38, 30, 7);
  if (body <= PADLOCK_LINE / 2) c = body >= -PADLOCK_LINE / 2 ? GOLD : TILE;
  if (Math.hypot(x - 117, y - 119) <= 4) c = GOLD;                  // the keyhole
  return c;
}

const pixels = Buffer.alloc(SIZE * SIZE * 4);
for (let py = 0; py < SIZE; py++) {
  for (let px = 0; px < SIZE; px++) {
    let r = 0; let g = 0; let b = 0; let n = 0;
    for (let sy = 0; sy < SUB; sy++) {
      for (let sx = 0; sx < SUB; sx++) {
        const c = colourAt((px + (sx + 0.5) / SUB) * GRID / SIZE, (py + (sy + 0.5) / SUB) * GRID / SIZE);
        if (c) { r += c[0]; g += c[1]; b += c[2]; n++; }
      }
    }
    const o = (py * SIZE + px) * 4;
    if (n) { pixels[o] = Math.round(r / n); pixels[o + 1] = Math.round(g / n); pixels[o + 2] = Math.round(b / n); pixels[o + 3] = Math.round(255 * n / (SUB * SUB)); }
  }
}

// A PNG file: 8 bits per channel, with transparency, each row stored as it is.
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xFFFFFFFF; for (const byte of buf) c = crcTable[(c ^ byte) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function chunk(kind, data) {
  const body = Buffer.concat([Buffer.from(kind, 'latin1'), data]); const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4);
  return out;
}
const header = Buffer.alloc(13); header.writeUInt32BE(SIZE, 0); header.writeUInt32BE(SIZE, 4); header[8] = 8; header[9] = 6;
const rows = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) pixels.copy(rows, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
const out = process.argv[2] ? path.resolve(process.argv[2]) : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'connector', 'icon.png');
fs.writeFileSync(out, png);
console.log(`written ${out} (${png.length} bytes)`);
