#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { execSync } from 'node:child_process';

const PAINT = {
  head: [512, 512],
  body: [512, 512],
  armL: [128, 512],
  armR: [128, 512],
  tail: [128, 512],
};

function fail(message) {
  throw new Error(message);
}

function defaultDataDir() {
  if (process.platform === 'win32') {
    return path.join(os.homedir(), 'AppData', 'LocalLow', 'TypingWithLove', 'TypingWithLove');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'TypingWithLove', 'TypingWithLove');
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'unity3d', 'TypingWithLove', 'TypingWithLove');
}

function findEocd(buf) {
  const min = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= min; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}

function readEntries(buf) {
  const eocd = findEocd(buf);
  if (eocd < 0) fail('不是有效 ZIP / .typincat 文件');
  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let i = 0; i < count; i += 1) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) fail('ZIP 中央目录损坏');
    const method = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const uncompressedSize = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen);

    if (buf.readUInt32LE(localOffset) !== 0x04034b50) fail(`ZIP 本地文件头损坏：${name}`);
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compressed = buf.subarray(dataStart, dataStart + compressedSize);
    let data;
    if (method === 0) data = compressed;
    else if (method === 8) data = zlib.inflateRawSync(compressed);
    else fail(`不支持的 ZIP 压缩方式 ${method}：${name}`);
    if (data.length !== uncompressedSize) fail(`ZIP 文件大小不匹配：${name}`);
    entries.set(name, data);
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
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

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function transparentPng(width, height) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function parseArgs(args) {
  const positional = [];
  let dir = null;
  let slot = null;
  let dryRun = false;
  let force = false;
  let restoreLatest = false;
  let noPreserve = false;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--dir') dir = args[++i];
    else if (arg === '--slot') slot = Number(args[++i]);
    else if (arg === '--dry-run') dryRun = true;
    else if (arg === '--force') force = true;
    else if (arg === '--restore-latest') restoreLatest = true;
    else if (arg === '--no-preserve') noPreserve = true;
    else positional.push(arg);
  }
  if (!restoreLatest && !positional[0]) {
    fail('用法：node install_typincat.mjs <file.typincat> [--dir <persistentDataPath>] [--slot 1-5] [--dry-run] [--force] [--no-preserve] | --restore-latest');
  }
  if (slot !== null && (!Number.isInteger(slot) || slot < 1 || slot > 5)) fail('--slot 必须是 1..5');
  return { file: positional[0], dir, slot, dryRun, force, restoreLatest, noPreserve };
}

function assertAppClosed(force) {
  if (force || process.platform !== 'win32') return;
  try {
    const out = execSync('tasklist /FI "IMAGENAME eq TypingWithLove.exe"', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    if (/TypingWithLove\.exe/i.test(out)) {
      fail('检测到 TYPINCAT 正在运行。请先退出托盘小猫，再执行安装；确认已退出可加 --force。');
    }
  } catch {
    // tasklist unavailable: continue
  }
}

function writeFile(target, data, dryRun, written) {
  if (!dryRun) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
  written.push(target);
}

function copyIfExists(source, target, dryRun, written) {
  if (!fs.existsSync(source)) return false;
  if (!dryRun) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source, target);
  }
  written.push(target);
  return true;
}

function latestBackupDir(target) {
  if (!fs.existsSync(target)) return null;
  const dirs = fs.readdirSync(target, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^typincat-backup-\d+$/.test(entry.name))
    .map((entry) => ({ name: entry.name, time: fs.statSync(path.join(target, entry.name)).mtimeMs }))
    .sort((a, b) => b.time - a.time);
  return dirs.length ? path.join(target, dirs[0].name) : null;
}

function preserveCurrentCat(dataDir, target, dryRun, written, warnings) {
  if (!fs.existsSync(path.join(target, 'look.json'))) return null;

  let slotDir = null;
  for (let i = 1; i <= 5; i += 1) {
    const candidate = path.join(dataDir, 'cats', `slot${i}`);
    if (!fs.existsSync(path.join(candidate, 'look.json'))) {
      slotDir = candidate;
      break;
    }
  }
  if (!slotDir) {
    warnings.push('5 个槽位都已占用，未自动保存原猫；旧文件仍保留在 typincat-backup 目录。');
    return null;
  }

  copyIfExists(path.join(target, 'look.json'), path.join(slotDir, 'look.json'), dryRun, written);
  writeFile(path.join(slotDir, 'name.txt'), Buffer.from('原版小猫\n', 'utf8'), dryRun, written);
  copyIfExists(path.join(target, 'thumb.png'), path.join(slotDir, 'thumb.png'), dryRun, written);
  for (const part of Object.keys(PAINT)) {
    const source = path.join(target, 'paint', `${part}.png`);
    const dest = path.join(slotDir, 'paint', `${part}.png`);
    if (!copyIfExists(source, dest, dryRun, written)) {
      const [width, height] = PAINT[part];
      writeFile(dest, transparentPng(width, height), dryRun, written);
    }
  }
  return slotDir;
}

function restoreLatestBackup(target, dryRun, written) {
  const backupDir = latestBackupDir(target);
  if (!backupDir) fail(`没有找到可恢复的备份：${target}`);
  const look = path.join(backupDir, 'look.json');
  if (!fs.existsSync(look)) fail(`备份缺少 look.json：${backupDir}`);
  copyIfExists(look, path.join(target, 'look.json'), dryRun, written);
  copyIfExists(path.join(backupDir, 'name.txt'), path.join(target, 'name.txt'), dryRun, written);
  copyIfExists(path.join(backupDir, 'thumb.png'), path.join(target, 'thumb.png'), dryRun, written);
  for (const part of Object.keys(PAINT)) {
    const source = path.join(backupDir, 'paint', `${part}.png`);
    const dest = path.join(target, 'paint', `${part}.png`);
    if (!copyIfExists(source, dest, dryRun, written)) {
      const [width, height] = PAINT[part];
      writeFile(dest, transparentPng(width, height), dryRun, written);
    }
  }
  return backupDir;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const dataDir = args.dir ? path.resolve(args.dir) : defaultDataDir();
  const target = args.slot ? path.join(dataDir, 'cats', `slot${args.slot}`) : dataDir;
  assertAppClosed(args.force);

  const written = [];
  if (args.restoreLatest) {
    const restoredFrom = restoreLatestBackup(target, args.dryRun, written);
    console.log(JSON.stringify({
      ok: true,
      dryRun: args.dryRun,
      mode: 'restore-latest',
      dataDir,
      target,
      restoredFrom,
      written,
      restartRequired: true,
      note: '已从最近备份恢复。请重新启动 TYPINCAT 后生效。',
    }, null, 2));
    return;
  }

  if (!fs.existsSync(args.file)) fail(`文件不存在：${args.file}`);
  const entries = readEntries(fs.readFileSync(args.file));
  if (!entries.has('look.json')) fail('.typincat 缺少 look.json');
  try {
    JSON.parse(entries.get('look.json').toString('utf8'));
  } catch (error) {
    fail(`look.json 解析失败：${error.message}`);
  }

  const backupDir = path.join(target, `typincat-backup-${Date.now()}`);
  const backedUp = [];
  const warnings = [];
  for (const name of ['look.json', 'name.txt', 'thumb.png', ...Object.keys(PAINT).map((p) => `paint/${p}.png`)]) {
    const source = path.join(target, name);
    if (!fs.existsSync(source)) continue;
    backedUp.push(source);
    if (!args.dryRun) {
      const dest = path.join(backupDir, name);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(source, dest);
    }
  }

  const preservedTo = !args.slot && !args.noPreserve
    ? preserveCurrentCat(dataDir, target, args.dryRun, written, warnings)
    : null;

  writeFile(path.join(target, 'look.json'), entries.get('look.json'), args.dryRun, written);

  if (args.slot) {
    writeFile(
      path.join(target, 'name.txt'),
      entries.has('name.txt') ? entries.get('name.txt') : Buffer.from('Imported TYPINCAT Cat\n', 'utf8'),
      args.dryRun,
      written,
    );
    if (entries.has('thumb.png')) {
      writeFile(path.join(target, 'thumb.png'), entries.get('thumb.png'), args.dryRun, written);
    }
  }

  for (const [part, [width, height]] of Object.entries(PAINT)) {
    const entryName = `paint/${part}.png`;
    const data = entries.has(entryName) ? entries.get(entryName) : transparentPng(width, height);
    writeFile(path.join(target, 'paint', `${part}.png`), data, args.dryRun, written);
  }

  console.log(JSON.stringify({
    ok: true,
    dryRun: args.dryRun,
    mode: args.slot ? `slot${args.slot}` : 'current-cat',
    dataDir,
    target,
    written,
    backedUp,
    preservedTo,
    warnings,
    restartRequired: true,
    note: args.slot
      ? '存档已写入。启动 TYPINCAT 后还需要在调整小猫界面点「使用」该槽位。'
      : preservedTo
        ? `当前猫已替换，原猫已保存到 ${preservedTo}。请重新启动 TYPINCAT 后生效。`
        : '当前猫已替换。请重新启动 TYPINCAT 后生效。',
  }, null, 2));
}

try {
  main();
} catch (error) {
  console.error(`[TYPINCAT] ${error.message}`);
  process.exit(1);
}
