#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const REPO = 'FEFKNCQ/TYPINGCAT';
const UPSTREAM = 'alienbai1107-art/TYPINCAT';
const PATTERN = 'TYPINCAT_portable_*.zip';

function fail(message) {
  throw new Error(message);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = `${result.stdout || ''}${result.stderr || ''}`.trim();
    fail(`${command} ${args.join(' ')} 失败：${detail || `exit ${result.status}`}`);
  }
  return result.stdout.trim();
}

function parseArgs(argv) {
  let dir = 'D:\\TYPINGCAT';
  let start = false;
  let checkOnly = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dir') dir = path.resolve(argv[++i]);
    else if (arg === '--start') start = true;
    else if (arg === '--check-only') checkOnly = true;
  }
  return { dir, start, checkOnly };
}

function gh(args) {
  return run('gh', args, { shell: process.platform === 'win32' });
}

function findExe(root) {
  const stack = [root];
  while (stack.length) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.name.toLowerCase() === 'typingwithlove.exe') return full;
    }
  }
  return null;
}

function checkRelease() {
  const json = gh(['release', 'view', '--repo', REPO, '--json', 'tagName,assets']);
  const info = JSON.parse(json);
  const installers = (info.assets || []).filter((a) => /TYPINCAT_portable_.*\.zip$/i.test(a.name));
  console.log(JSON.stringify({
    ok: installers.length > 0,
    repo: REPO,
    tag: info.tagName,
    installers: installers.map((a) => ({ name: a.name, size: a.size })),
  }, null, 2));
  if (!installers.length) process.exit(1);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.checkOnly) {
    checkRelease();
    return;
  }

  fs.mkdirSync(args.dir, { recursive: true });
  let exe = findExe(args.dir);
  let downloaded = null;
  if (!exe) {
    try {
      gh(['release', 'download', '--repo', REPO, '--pattern', PATTERN, '--dir', args.dir, '--clobber']);
    } catch (forkError) {
      gh(['release', 'download', '--repo', UPSTREAM, '--pattern', PATTERN, '--dir', args.dir, '--clobber']);
    }
    const zips = fs.readdirSync(args.dir).filter((name) => /^TYPINCAT_portable_.*\.zip$/i.test(name));
    if (!zips.length) fail('没有找到 TYPINCAT_portable_*.zip');
    downloaded = path.join(args.dir, zips[0]);
    run('tar', ['-xf', downloaded, '-C', args.dir]);
    exe = findExe(args.dir);
  }
  if (!exe) fail('解包后没有找到 TypingWithLove.exe');

  if (args.start && process.platform === 'win32') {
    const child = spawn('cmd', ['/c', 'start', '""', exe], { detached: true, stdio: 'ignore' });
    child.unref();
  }

  console.log(JSON.stringify({
    ok: true,
    installedDir: args.dir,
    exe,
    downloaded,
    started: Boolean(args.start && process.platform === 'win32'),
    note: args.start
      ? '已启动 TYPINCAT。替换存档前请先退出。'
      : '未启动。需要启动时加 --start。',
  }, null, 2));
}

try {
  main();
} catch (error) {
  console.error(`[My-CAT] ${error.message}`);
  process.exit(1);
}
