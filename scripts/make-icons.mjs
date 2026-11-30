/**
 * 生成扩展图标（纯 Node，无第三方依赖）。
 * 图形：蓝色圆角方块 + 白色「中」字，16px 下仍可辨认。
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT_DIR = join(ROOT, 'src', 'icons');

const COLORS = {
  top: [56, 139, 253],
  bottom: [11, 75, 168]
};

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function insideRoundedRect(x, y, w, h, radius) {
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  const r = Math.min(radius, w / 2, h / 2);
  const cx = Math.min(Math.max(x, r), w - r);
  const cy = Math.min(Math.max(y, r), h - r);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

function insideRect(x, y, rect) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

function glyphRects(size) {
  const u = (v) => v * size;
  const stroke = u(0.06);
  const left = u(0.26);
  const right = u(0.74);
  const top = u(0.285);
  const bottom = u(0.715);
  const mid = u(0.5);
  return [
    { x: left, y: top, w: right - left, h: stroke },
    { x: left, y: bottom - stroke, w: right - left, h: stroke },
    { x: left, y: top, w: stroke, h: bottom - top },
    { x: right - stroke, y: top, w: stroke, h: bottom - top },
    { x: mid - stroke / 2, y: u(0.16), w: stroke, h: u(0.68) },
    { x: left, y: mid - stroke / 2, w: right - left, h: stroke }
  ];
}

function renderIcon(size, scale = 4) {
  const big = size * scale;
  const radius = big * 0.225;
  const rects = glyphRects(big);
  const source = Buffer.alloc(big * big * 4);

  for (let y = 0; y < big; y += 1) {
    for (let x = 0; x < big; x += 1) {
      const index = (y * big + x) * 4;
      if (!insideRoundedRect(x, y, big, big, radius)) {
        source[index + 3] = 0;
        continue;
      }

      const t = (x / big + y / big) / 2;
      const r = Math.round(COLORS.top[0] + (COLORS.bottom[0] - COLORS.top[0]) * t);
      const g = Math.round(COLORS.top[1] + (COLORS.bottom[1] - COLORS.top[1]) * t);
      const b = Math.round(COLORS.top[2] + (COLORS.bottom[2] - COLORS.top[2]) * t);

      let white = false;
      for (const rect of rects) {
        if (insideRect(x, y, rect)) {
          white = true;
          break;
        }
      }

      source[index] = white ? 255 : r;
      source[index + 1] = white ? 255 : g;
      source[index + 2] = white ? 255 : b;
      source[index + 3] = white ? 255 : 255;
    }
  }

  // 盒式降采样，得到平滑边缘。
  const out = Buffer.alloc(size * size * 4);
  const samples = scale * scale;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < scale; sy += 1) {
        for (let sx = 0; sx < scale; sx += 1) {
          const src = ((y * scale + sy) * big + (x * scale + sx)) * 4;
          r += source[src];
          g += source[src + 1];
          b += source[src + 2];
          a += source[src + 3];
        }
      }
      const dst = (y * size + x) * 4;
      out[dst] = Math.round(r / samples);
      out[dst + 1] = Math.round(g / samples);
      out[dst + 2] = Math.round(b / samples);
      out[dst + 3] = Math.round(a / samples);
    }
  }

  return encodePng(size, size, out);
}

function svgSource() {
  const u = (v) => +(v * 128).toFixed(2);
  const stroke = u(0.06);
  const left = u(0.26);
  const right = u(0.74);
  const top = u(0.285);
  const bottom = u(0.715);
  const mid = u(0.5);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="GitHub 中英助手">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#388bfd"/>
      <stop offset="1" stop-color="#0b4ba8"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="28.8" fill="url(#g)"/>
  <g fill="#fff">
    <rect x="${left}" y="${top}" width="${(right - left).toFixed(2)}" height="${stroke}"/>
    <rect x="${left}" y="${(bottom - stroke).toFixed(2)}" width="${(right - left).toFixed(2)}" height="${stroke}"/>
    <rect x="${left}" y="${top}" width="${stroke}" height="${(bottom - top).toFixed(2)}"/>
    <rect x="${(right - stroke).toFixed(2)}" y="${top}" width="${stroke}" height="${(bottom - top).toFixed(2)}"/>
    <rect x="${(mid - stroke / 2).toFixed(2)}" y="${u(0.16)}" width="${stroke}" height="${u(0.68)}"/>
    <rect x="${left}" y="${(mid - stroke / 2).toFixed(2)}" width="${(right - left).toFixed(2)}" height="${stroke}"/>
  </g>
</svg>
`;
}

mkdirSync(OUT_DIR, { recursive: true });
for (const size of [16, 32, 48, 128]) {
  const png = renderIcon(size);
  writeFileSync(join(OUT_DIR, `icon${size}.png`), png);
  console.log(`icon${size}.png  ${png.length} bytes`);
}
writeFileSync(join(OUT_DIR, 'icon.svg'), svgSource());
console.log('icon.svg written');
