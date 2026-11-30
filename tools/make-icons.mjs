import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "icons");

function crc(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), 8 + data.length);
  return out;
}

function png(size, paint) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = paint(x, y, size);
      const i = row + 1 + x * 4;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function paint(x, y, size) {
  const nx = x / size;
  const ny = y / size;
  const m = 0.08;
  const inset = nx < m || ny < m || nx > 1 - m || ny > 1 - m;
  const bg = inset ? [246, 239, 228, 255] : [255, 250, 243, 255];
  const cx = 0.46 * size;
  const cupTop = 0.34 * size;
  const cupBot = 0.72 * size;
  const half = 0.22 * size;
  const inCup = Math.abs(x - cx) < half && y > cupTop && y < cupBot;
  const water = inCup && y > cupTop + (cupBot - cupTop) * 0.42;
  if (water) return [62, 192, 226, 255];
  if (inCup) return [255, 255, 255, 255];
  const rim = Math.abs(y - cupTop) < size * 0.015 && Math.abs(x - cx) < half;
  const wall = inCup === false && Math.abs(Math.abs(x - cx) - half) < size * 0.012 && y > cupTop && y < cupBot;
  const bottom = Math.abs(y - cupBot) < size * 0.02 && Math.abs(x - cx) < half;
  if (rim || wall || bottom) return [42, 33, 24, 255];
  const dx = (x - 0.72 * size) / (0.1 * size);
  const dy = (y - 0.22 * size) / (0.14 * size);
  if (dx * dx + dy * dy < 1 && y < 0.3 * size) return [23, 131, 173, 255];
  return bg;
}

for (const size of [192, 512]) {
  writeFileSync(join(dir, `icon-${size}.png`), png(size, paint));
}
console.log("icons written");
