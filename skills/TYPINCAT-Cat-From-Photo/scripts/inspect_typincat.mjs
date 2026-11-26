#!/usr/bin/env node
import fs from 'node:fs';
import zlib from 'node:zlib';

const EXPECTED_PAINT = {
  'paint/head.png': [512, 512],
  'paint/body.png': [512, 512],
  'paint/armL.png': [128, 512],
  'paint/armR.png': [128, 512],
  'paint/tail.png': [128, 512],
};
const PATTERN_NAMES = ['None', 'Points', 'Tabby', 'Tuxedo', 'Cow', 'Calico', 'Mustache'];
const TAIL_NAMES = ['Long', 'Bob', 'Kirin'];

function fail(message) {
  throw new Error(message);
}

function findEocd(buf) {
  const min = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= min; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}

function pngInfo(buf) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(sig)) return null;
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bitDepth: buf[24],
    colorType: buf[25],
  };
}

function readEntries(buf) {
  const eocd = findEocd(buf);
  if (eocd < 0) fail('不是有效 ZIP / .typincat 文件');
  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let i = 0; i < count; i += 1) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) fail('中央目录损坏');
    const method = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const uncompressedSize = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen);

    if (buf.readUInt32LE(localOffset) !== 0x04034b50) fail(`本地文件头损坏：${name}`);
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compressed = buf.subarray(dataStart, dataStart + compressedSize);
    let data;
    if (method === 0) data = compressed;
    else if (method === 8) data = zlib.inflateRawSync(compressed);
    else fail(`不支持的 ZIP 压缩方式 ${method}：${name}`);
    if (data.length !== uncompressedSize) fail(`文件大小不匹配：${name}`);
    entries.set(name, data);
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function main() {
  const file = process.argv[2];
  if (!file) fail('用法：node inspect_typincat.mjs <file.typincat>');
  if (!fs.existsSync(file)) fail(`文件不存在：${file}`);
  const entries = readEntries(fs.readFileSync(file));
  const errors = [];
  const warnings = [];

  if (!entries.has('look.json')) errors.push('缺少 look.json');
  if (!entries.has('name.txt')) warnings.push('缺少 name.txt');
  if (!entries.has('thumb.png')) warnings.push('缺少 thumb.png');

  let look = null;
  if (entries.has('look.json')) {
    try {
      look = JSON.parse(entries.get('look.json').toString('utf8'));
    } catch (error) {
      errors.push(`look.json 解析失败：${error.message}`);
    }
  }

  let name = '';
  if (entries.has('name.txt')) name = entries.get('name.txt').toString('utf8').trim();

  const paint = [];
  for (const [entryName, expected] of Object.entries(EXPECTED_PAINT)) {
    if (!entries.has(entryName)) continue;
    const info = pngInfo(entries.get(entryName));
    if (!info) errors.push(`${entryName} 不是 PNG`);
    else if (info.bitDepth !== 8 || info.colorType !== 6) errors.push(`${entryName} 必须是 8-bit RGBA PNG`);
    else if (info.width !== expected[0] || info.height !== expected[1]) {
      errors.push(`${entryName} 必须是 ${expected[0]}x${expected[1]}，当前 ${info.width}x${info.height}`);
    } else {
      paint.push({ name: entryName, width: info.width, height: info.height });
    }
  }

  const summary = {
    valid: errors.length === 0,
    file,
    name,
    entries: [...entries.keys()].sort(),
    paint,
    warnings,
    errors,
  };
  if (look) {
    summary.look = {
      pattern: typeof look.pattern === 'number' ? PATTERN_NAMES[look.pattern] || String(look.pattern) : look.pattern,
      tail: typeof look.tail === 'number' ? TAIL_NAMES[look.tail] || String(look.tail) : look.tail,
      chin: look.chin,
      width: look.width,
      whiteMarkings: look.whiteMarkings,
      roundEars: look.roundEars,
    };
  }
  console.log(JSON.stringify(summary, null, 2));
  if (errors.length) process.exit(1);
}

try {
  main();
} catch (error) {
  console.error(`[TYPINCAT] ${error.message}`);
  process.exit(1);
}
