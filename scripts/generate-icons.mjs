// Gera os ícones PWA do Lastro (monograma "L" geométrico) sem dependências.
// Uso: node scripts/generate-icons.mjs
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const BG = [0x09, 0x09, 0x0b];
const FG = [0xfa, 0xfa, 0xfa];
const ACCENT = [0x10, 0xb9, 0x81];

// Grid de 512. Conteúdo dentro de 128..384 => dentro da safe zone "maskable" (80%).
const RECTS = [
  { x: 128, y: 120, w: 64, h: 272, color: FG }, // haste vertical
  { x: 128, y: 328, w: 176, h: 64, color: FG }, // base
  { x: 320, y: 328, w: 64, h: 64, color: ACCENT }, // acento esmeralda
];

function overlap(a0, a1, b0, b1) {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

function render(size) {
  const s = size / 512;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let py = 0; py < size; py++) {
    raw[py * (size * 4 + 1)] = 0; // filtro: none
    for (let px = 0; px < size; px++) {
      let [r, g, b] = BG;
      for (const rect of RECTS) {
        const cx = overlap(px, px + 1, rect.x * s, (rect.x + rect.w) * s);
        const cy = overlap(py, py + 1, rect.y * s, (rect.y + rect.h) * s);
        const a = cx * cy;
        if (a > 0) {
          r = r * (1 - a) + rect.color[0] * a;
          g = g * (1 - a) + rect.color[1] * a;
          b = b * (1 - a) + rect.color[2] * a;
        }
      }
      const i = py * (size * 4 + 1) + 1 + px * 4;
      raw[i] = Math.round(r);
      raw[i + 1] = Math.round(g);
      raw[i + 2] = Math.round(b);
      raw[i + 3] = 255;
    }
  }
  return raw;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(render(size), { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const hex = (c) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
function svg({ rounded }) {
  const rects = RECTS.map(
    (r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${hex(r.color)}"/>`,
  ).join("");
  const bg = rounded
    ? `<rect width="512" height="512" rx="112" fill="${hex(BG)}"/>`
    : `<rect width="512" height="512" fill="${hex(BG)}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${bg}${rects}</svg>\n`;
}

mkdirSync("public/icons", { recursive: true });
writeFileSync("public/icons/icon-192.png", png(192));
writeFileSync("public/icons/icon-512.png", png(512));
writeFileSync("public/icons/icon-maskable-512.png", png(512));
writeFileSync("public/icons/apple-touch-icon.png", png(180));
writeFileSync("public/icons/icon.svg", svg({ rounded: true }));
console.log("Ícones gerados em public/icons/");
