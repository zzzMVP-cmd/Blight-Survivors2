'use strict';

// 生成网页版（添加到主屏幕）用的图标 PNG，不依赖任何第三方图像库：
// 手写 PNG 编码（zlib 是 Node 内置），图案用距离场直接算，带 1px 羽化抗锯齿。
// 图案沿用游戏里的虚拟摇杆：深色底 + 白色外圈 + 金色内圈。

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT_DIR = path.join(__dirname, '..', 'assets', 'icons');

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    const rowStart = y * (w * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// 覆盖率：距离 d 与阈值 edge 比较，edge±0.7px 之间线性过渡，边缘不出现锯齿
function cover(d, edge) {
  return Math.max(0, Math.min(1, edge + 0.7 - d));
}

function drawIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const c = size / 2;
  // 比例控制在 80% 安全区内，这样同一张图也能当 maskable 图标（被裁成圆形/圆角都不会切到图案）
  const rOuter = size * 0.30;
  const rRing = size * 0.022;
  const rKnob = size * 0.13;

  const bg = [10, 10, 18];
  const ring = [232, 232, 240];
  const knob = [255, 215, 110];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      let r = bg[0], g = bg[1], b = bg[2];

      // 外圈：以 rOuter 为中心、宽 2*rRing 的环
      const ringA = cover(Math.abs(d - rOuter), rRing) * 0.55;
      if (ringA > 0) {
        r = r * (1 - ringA) + ring[0] * ringA;
        g = g * (1 - ringA) + ring[1] * ringA;
        b = b * (1 - ringA) + ring[2] * ringA;
      }

      // 内圈：实心圆，越靠中心越亮，和游戏里内圈的渐变观感一致
      const knobA = cover(d, rKnob);
      if (knobA > 0) {
        const k = 0.85 + 0.15 * Math.max(0, 1 - d / rKnob);
        r = r * (1 - knobA) + knob[0] * k * knobA;
        g = g * (1 - knobA) + knob[1] * k * knobA;
        b = b * (1 - knobA) + knob[2] * k * knobA;
      }

      const i = (y * size + x) * 4;
      buf[i] = Math.round(r);
      buf[i + 1] = Math.round(g);
      buf[i + 2] = Math.round(b);
      buf[i + 3] = 255;
    }
  }
  return encodePng(size, size, buf);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

const targets = [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180]
];

for (const [name, size] of targets) {
  const file = path.join(OUT_DIR, name);
  fs.writeFileSync(file, drawIcon(size));
  console.log('已生成 ' + name + '（' + size + 'x' + size + '，' + fs.statSync(file).size + ' 字节）');
}