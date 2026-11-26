#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const PATTERNS = {
  none: 0,
  points: 1,
  tabby: 2,
  tuxedo: 3,
  cow: 4,
  calico: 5,
  mustache: 6,
};
const TAILS = { long: 0, bob: 2, kirin: 2 };
const PAINT_SIZES = {
  head: [512, 512],
  body: [512, 512],
  armL: [128, 512],
  armR: [128, 512],
  tail: [128, 512],
};
const DEFAULT_COLORS = {
  fur: '#C8A06A',
  furHead: '#D8B47C',
  furTail: '#C08E55',
  patternColor: '#6B4A36',
  patternColor2: '#3F2E24',
  eyeLeft: '#7EC8F0',
  eyeRight: '#7EC8F0',
  pupilLeft: '#2B2A33',
  pupilRight: '#2B2A33',
  keyboardFrame: '#3D4763',
  keycap: '#F7F4EE',
  keycapAccent: '#8FD3C2',
  mouse: '#FFFFFF',
  mousePad: '#BFE1D8',
  box: '#C99A63',
  tape: '#F2DEB8',
  bowColor: '#F0A7B6',
  hatColor: '#454C70',
  collarColor: '#D9534F',
};

function fail(message) {
  throw new Error(message);
}

function readJson(file) {
  if (!fs.existsSync(file)) fail(`分析 JSON 不存在：${file}`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function number(value, label, fallback, min, max) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${label} 必须是数字`);
  return clamp(value, min, max);
}

function bool(value, fallback = false) {
  return value === undefined || value === null ? fallback : Boolean(value);
}

function hexToColor(hex, label) {
  if (typeof hex !== 'string') fail(`${label} 必须是 HEX 颜色字符串`);
  let s = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(s)) fail(`${label} 必须是 #RRGGBB 或 #RGB`);
  return {
    r: Number.parseInt(s.slice(0, 2), 16) / 255,
    g: Number.parseInt(s.slice(2, 4), 16) / 255,
    b: Number.parseInt(s.slice(4, 6), 16) / 255,
    a: 1,
  };
}

function normalizeColor(value, label, fallbackHex) {
  if (value === undefined || value === null) return hexToColor(fallbackHex, label);
  if (typeof value === 'string') return hexToColor(value, label);
  if (typeof value !== 'object' || Array.isArray(value)) fail(`${label} 必须是 HEX 字符串或 Unity Color 对象`);
  for (const key of ['r', 'g', 'b']) {
    if (typeof value[key] !== 'number' || !Number.isFinite(value[key])) fail(`${label}.${key} 必须是 0..1 数字`);
  }
  const alpha = value.a === undefined ? 1 : value.a;
  if (typeof alpha !== 'number' || !Number.isFinite(alpha)) fail(`${label}.a 必须是 0..1 数字`);
  return { r: clamp(value.r, 0, 1), g: clamp(value.g, 0, 1), b: clamp(value.b, 0, 1), a: clamp(alpha, 0, 1) };
}

function enumValue(value, map, label, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'number' && Number.isInteger(value)) {
    if (value < 0 || value > Math.max(...Object.values(map))) fail(`${label} 数值越界`);
    return value;
  }
  if (typeof value === 'string') {
    const key = value.trim().toLowerCase();
    if (key in map) return map[key];
  }
  fail(`${label} 未知值：${String(value)}`);
}

function safeFileName(name) {
  return String(name || 'my-cat')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .slice(0, 80) || 'my-cat';
}

function resolveInputPath(input, baseDir) {
  if (typeof input !== 'string' || !input.trim()) fail('paint / thumb 路径必须是非空字符串');
  return path.isAbsolute(input) ? input : path.resolve(baseDir, input);
}

function pngInfo(file) {
  const buf = fs.readFileSync(file);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(sig)) fail(`不是 PNG：${file}`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bitDepth: buf[24],
    colorType: buf[25],
  };
}

const crcTable = (() => {
  const table = [];
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime() {
  const d = new Date();
  return {
    time: ((d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2)) & 0xffff,
    date: (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff,
  };
}

function writeZip(files, outputPath) {
  const { time, date } = dosDateTime();
  const locals = [];
  let offset = 0;
  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const data = file.data;
    const crc = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0800, 6);
    header.writeUInt16LE(0, 8);
    header.writeUInt16LE(time, 10);
    header.writeUInt16LE(date, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(nameBuf.length, 26);
    header.writeUInt16LE(0, 28);
    locals.push({ file, nameBuf, crc, header, offset });
    offset += header.length + nameBuf.length + data.length;
  }

  const centralStart = offset;
  const centrals = [];
  for (const item of locals) {
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(0x0800, 8);
    header.writeUInt16LE(0, 10);
    header.writeUInt16LE(time, 12);
    header.writeUInt16LE(date, 14);
    header.writeUInt32LE(item.crc, 16);
    header.writeUInt32LE(item.file.data.length, 20);
    header.writeUInt32LE(item.file.data.length, 24);
    header.writeUInt16LE(item.nameBuf.length, 28);
    header.writeUInt16LE(0, 30);
    header.writeUInt16LE(0, 32);
    header.writeUInt16LE(0, 34);
    header.writeUInt16LE(0, 36);
    header.writeUInt32LE(0, 38);
    header.writeUInt32LE(item.offset, 42);
    centrals.push(header, item.nameBuf);
  }
  const centralSize = centrals.reduce((sum, buf) => sum + buf.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(centralStart, 16);
  eocd.writeUInt16LE(0, 20);

  const parts = [];
  for (const item of locals) parts.push(item.header, item.nameBuf, item.file.data);
  parts.push(...centrals, eocd);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, Buffer.concat(parts));
}

function makeSolidPng(width, height, color) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  const rgb = [color.r, color.g, color.b].map((v) => Math.round(clamp(v, 0, 1) * 255));
  for (let y = 0; y < height; y += 1) {
    const row = y * (1 + width * 4);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const p = row + 1 + x * 4;
      raw[p] = rgb[0];
      raw[p + 1] = rgb[1];
      raw[p + 2] = rgb[2];
      raw[p + 3] = Math.round(clamp(color.a, 0, 1) * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crc]);
  };
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function buildLook(a) {
  const pattern = enumValue(a.pattern, PATTERNS, 'pattern', 0);
  const tail = enumValue(a.tail, TAILS, 'tail', 0);
  const accessories = a.accessories && typeof a.accessories === 'object' ? a.accessories : {};
  const env = a.environment && typeof a.environment === 'object' ? a.environment : {};

  return {
    chin: number(a.chin, 'chin', 0.35, 0, 1),
    width: number(a.width, 'width', 1.15, 1, 1.4),
    tail,
    fur: normalizeColor(a.bodyColor, 'bodyColor', DEFAULT_COLORS.fur),
    furHead: normalizeColor(a.headColor, 'headColor', DEFAULT_COLORS.furHead),
    furTail: normalizeColor(a.tailColor, 'tailColor', DEFAULT_COLORS.furTail),
    whiteMarkings: bool(a.whiteMarkings, false),
    pattern,
    patternColor: normalizeColor(a.patternColor, 'patternColor', DEFAULT_COLORS.patternColor),
    patternColor2: normalizeColor(a.patternColor2, 'patternColor2', DEFAULT_COLORS.patternColor2),
    patternStrength: number(a.patternStrength, 'patternStrength', 0.6, 0, 1),
    patternSeed: Math.floor(number(a.patternSeed, 'patternSeed', 1, 0, 2147483647)),
    eyeLeft: normalizeColor(a.eyeLeft, 'eyeLeft', DEFAULT_COLORS.eyeLeft),
    eyeRight: normalizeColor(a.eyeRight, 'eyeRight', DEFAULT_COLORS.eyeRight),
    pupilLeft: normalizeColor(a.pupilLeft, 'pupilLeft', DEFAULT_COLORS.pupilLeft),
    pupilRight: normalizeColor(a.pupilRight, 'pupilRight', DEFAULT_COLORS.pupilRight),
    keyboardFrame: normalizeColor(env.keyboardFrame, 'environment.keyboardFrame', DEFAULT_COLORS.keyboardFrame),
    keycap: normalizeColor(env.keycap, 'environment.keycap', DEFAULT_COLORS.keycap),
    keycapAccent: normalizeColor(env.keycapAccent, 'environment.keycapAccent', DEFAULT_COLORS.keycapAccent),
    mouse: normalizeColor(env.mouse, 'environment.mouse', DEFAULT_COLORS.mouse),
    mousePad: normalizeColor(env.mousePad, 'environment.mousePad', DEFAULT_COLORS.mousePad),
    box: normalizeColor(env.box, 'environment.box', DEFAULT_COLORS.box),
    tape: normalizeColor(env.tape, 'environment.tape', DEFAULT_COLORS.tape),
    ruff: 0,
    roundEars: bool(accessories.roundEars, bool(a.roundEars, false)),
    wings: bool(accessories.wings),
    halo: bool(accessories.halo),
    bow: bool(accessories.bow),
    hat: bool(accessories.hat),
    bell: bool(accessories.bell),
    glasses: bool(accessories.glasses),
    bowColor: normalizeColor(accessories.bowColor, 'accessories.bowColor', DEFAULT_COLORS.bowColor),
    hatColor: normalizeColor(accessories.hatColor, 'accessories.hatColor', DEFAULT_COLORS.hatColor),
    collarColor: normalizeColor(accessories.collarColor, 'accessories.collarColor', DEFAULT_COLORS.collarColor),
  };
}

function main() {
  const [analysisPath, outputArg] = process.argv.slice(2);
  if (!analysisPath) fail('用法：node build_typincat.mjs <analysis.json> [output.typincat]');
  const analysis = readJson(analysisPath);
  if (!analysis || typeof analysis !== 'object' || Array.isArray(analysis)) fail('分析 JSON 顶层必须是对象');

  const name = String(analysis.name || 'My TYPINCAT Cat').trim() || 'My TYPINCAT Cat';
  const baseDir = path.dirname(path.resolve(analysisPath));
  const look = buildLook(analysis);

  const files = [
    { name: 'look.json', data: Buffer.from(`${JSON.stringify(look, null, 2)}\n`, 'utf8') },
    { name: 'name.txt', data: Buffer.from(`${name}\n`, 'utf8') },
  ];

  if (analysis.thumb) {
    const thumbPath = resolveInputPath(analysis.thumb, baseDir);
    if (!fs.existsSync(thumbPath)) fail(`thumb 不存在：${thumbPath}`);
    const info = pngInfo(thumbPath);
    if (info.bitDepth !== 8 || ![2, 6].includes(info.colorType)) fail('thumb 必须是 8-bit RGB/RGBA PNG');
    files.push({ name: 'thumb.png', data: fs.readFileSync(thumbPath) });
  } else {
    files.push({ name: 'thumb.png', data: makeSolidPng(128, 128, look.fur) });
  }

  const paint = analysis.paint && typeof analysis.paint === 'object' ? analysis.paint : {};
  const includedPaint = [];
  for (const [part, expected] of Object.entries(PAINT_SIZES)) {
    const input = paint[part];
    if (!input) continue;
    const filePath = resolveInputPath(input, baseDir);
    if (!fs.existsSync(filePath)) fail(`paint.${part} 不存在：${filePath}`);
    const info = pngInfo(filePath);
    if (info.bitDepth !== 8 || info.colorType !== 6) fail(`paint.${part} 必须是 8-bit RGBA PNG`);
    if (info.width !== expected[0] || info.height !== expected[1]) {
      fail(`paint.${part} 必须是 ${expected[0]}x${expected[1]}，当前 ${info.width}x${info.height}`);
    }
    files.push({ name: `paint/${part}.png`, data: fs.readFileSync(filePath) });
    includedPaint.push(part);
  }

  let output = outputArg
    ? path.resolve(outputArg)
    : path.join(baseDir, `${safeFileName(name)}.typincat`);
  if (!output.toLowerCase().endsWith('.typincat')) output += '.typincat';

  writeZip(files, output);
  console.log(JSON.stringify({
    output,
    name,
    files: files.map((f) => f.name),
    paint: includedPaint,
    look: {
      pattern: look.pattern,
      tail: look.tail,
      chin: look.chin,
      width: look.width,
      whiteMarkings: look.whiteMarkings,
      roundEars: look.roundEars,
    },
  }, null, 2));
}

try {
  main();
} catch (error) {
  console.error(`[TYPINCAT] ${error.message}`);
  process.exit(1);
}
