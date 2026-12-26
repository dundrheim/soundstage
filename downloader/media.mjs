import { spawn } from 'node:child_process';
import { accessSync, constants as fsConstants } from 'node:fs';
import { lstat, link, mkdtemp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { withProxy } from './network.mjs';

export const limits = { bytes: 300_000_000, seconds: 7200, timeout: 2400000, quota: 10_000_000_000, jobs: 5 };
export const folder = 'soundstage-downloads';

function isExecutable(filePath) {
  if (!filePath) return false;
  try {
    accessSync(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function resolveTool(name) {
  if (name === 'yt-dlp') {
    const candidates = [
      process.env.SS_YTDLP,
      join(homedir(), '.local/share/soundstage-downloader/venv/bin/yt-dlp'),
      join(homedir(), '.local/share/soundstage-downloader/bin/yt-dlp'),
      join(homedir(), '.local/bin/yt-dlp'),
      '/usr/local/bin/yt-dlp',
      '/usr/bin/yt-dlp'
    ];
    return candidates.find(isExecutable) ?? name;
  }
  if (name === 'ffmpeg' || name === 'ffprobe') {
    const candidates = [`/usr/local/bin/${name}`, `/usr/bin/${name}`];
    return candidates.find(isExecutable) ?? name;
  }
  return name;
}

function run(cwd, signal, tool, args) {
  signal.throwIfAborted();
  const executable = resolveTool(tool);
  const pathEnv = [dirname(process.execPath), '/usr/local/bin', '/usr/bin', '/bin'].join(':');
  return new Promise((resolve, reject) => {
    const child = spawn('/usr/bin/prlimit', ['--fsize=' + limits.bytes, '--', executable, ...args], {
      cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { PATH: pathEnv, HOME: cwd, TMPDIR: cwd, LANG: 'C.UTF-8' }
    });
    let output = '';
    let stderr = '';
    const kill = () => {
      if (child.pid) try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    };
    signal.addEventListener('abort', kill, {once:true});
    child.stdout.setEncoding('utf8').on('data', part => {
      output += part;
      if (output.length > 65536) kill();
    });
    child.stderr.setEncoding('utf8').on('data', part => {
      if (stderr.length < 4096) stderr += part.slice(0, 4096 - stderr.length);
    });
    child.on('error', reject);
    child.on('close', code => {
      signal.removeEventListener('abort', kill);
      if (code || code === null || signal.aborted) {
        const err = new Error(tool);
        const detail = stderr.trim().split('\n').slice(-2).join(' | ').slice(0, 240);
        if (detail) err.detail = detail;
        reject(err);
      } else {
        resolve(output);
      }
    });
  });
}

async function probe(dir, signal, filename, { requireSingleAudio = false } = {}) {
  const stat = await lstat(join(dir, filename));
  if (!stat.isFile() || !stat.size || stat.size > limits.bytes) throw Error('size');
  const data = JSON.parse(await run(dir, signal, 'ffprobe', [
    '-v', 'error', '-protocol_whitelist', 'file',
    '-format_whitelist', 'matroska,webm,mov,mp4,m4a,3gp,3g2,mj2,mp3,ogg,flac,wav',
    '-show_entries', 'format=duration,format_name:stream=codec_type',
    '-of', 'json', filename
  ]));
  const duration = Number(data.format?.duration);
  const streams = Array.isArray(data.streams) ? data.streams : [];
  const audioStreams = streams.filter(s => s.codec_type === 'audio');
  if (!(duration > 0 && duration <= limits.seconds) || audioStreams.length < 1) throw Error('audio');
  if (requireSingleAudio && (streams.length !== 1 || streams[0].codec_type !== 'audio')) throw Error('audio');
  return { duration, size: stat.size, type: data.format.format_name, streamCount: streams.length };
}

export async function convert(dir, signal, expected) {
  const input = await probe(dir, signal, 'input', { requireSingleAudio: false });
  const args = ['-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file', '-i'];
  const file = input.type === 'mp3' && input.streamCount === 1 ? 'input' : 'audio.mp3';
  if (file !== 'input') {
    await run(dir, signal, 'ffmpeg', [
      ...args, 'input', '-vn', '-map', '0:a:0', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '192k', file
    ]);
  }
  const { duration, size } = await probe(dir, signal, file, { requireSingleAudio: true });
  const tolerance = Math.max(5, expected * 0.02);
  if (Math.abs(duration - expected) > tolerance) throw Error('duration');
  await run(dir, signal, 'ffmpeg', [...args, file, '-f', 'null', '-']);
  return { file, duration, size };
}

async function extractAudio(dir, signal, source) {
  const raw = await withProxy(proxy => run(dir, signal, 'yt-dlp', [
    '--ignore-config', '--no-cache-dir', '--no-playlist', '--proxy', proxy,
    '--js-runtimes', 'node:' + process.execPath,
    '--quiet', '--no-warnings', '--no-progress', '--no-simulate', '--no-part', '--fixup', 'never', '--no-mtime',
    '--max-filesize', String(limits.bytes), '--match-filter', '!is_live & duration <= ' + limits.seconds,
    '-f', 'bestaudio[protocol=https]/bestaudio[protocol!=m3u8_native][protocol!=m3u8]/bestaudio',
    '--print', 'before_dl:%(.{id,title,duration})j', '-o', 'input', '--', source
  ]));
  const jsonLine = raw.split('\n').map(line => line.trim()).filter(line => line.startsWith('{')).at(-1);
  if (!jsonLine) throw new Error('metadata');
  return JSON.parse(jsonLine);
}

export async function download({ id, temp, output, signal, authorized }, extract = extractAudio) {
  const dir = await mkdtemp(join(temp, 'job-'));
  const source = 'https://www.youtube.com/watch?v=' + id;
  try {
    const info = await extract(dir, signal, source);
    if (info.id !== id || typeof info.title !== 'string' || !(info.duration > 0 && info.duration <= limits.seconds)) throw Error('metadata');
    const { file, duration, size } = await convert(dir, signal, info.duration);
    if (!await authorized()) throw Error('forbidden');
    signal.throwIfAborted();
    const name = id + '-' + randomUUID() + '.mp3';
    await link(join(dir, file), join(output, name));
    return { path: folder + '/' + name, title: info.title.slice(0, 512), videoId: id, source, format: 'mp3', duration, size };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
