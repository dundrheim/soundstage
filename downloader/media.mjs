import { spawn } from 'node:child_process';
import { lstat, link, mkdtemp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { withProxy } from './network.mjs';

export const limits = { bytes: 300_000_000, seconds: 7200, timeout: 2400000, quota: 10_000_000_000, jobs: 5 };
export const folder = 'soundstage-downloads';

function run(cwd, signal, tool, args) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn('/usr/bin/prlimit', ['--fsize=' + limits.bytes, '--', tool, ...args], {
      cwd, detached: true, stdio: ['ignore','pipe','ignore'],
      env: { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: cwd, TMPDIR: cwd, LANG: 'C.UTF-8' }
    });
    let output = '';
    const kill = () => {
      if (child.pid) try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    };
    signal.addEventListener('abort', kill, {once:true});
    child.stdout.setEncoding('utf8').on('data', part => {
      output += part;
      if (output.length > 16384) kill();
    });
    child.on('error', reject);
    child.on('close', code => {
      signal.removeEventListener('abort', kill);
      if (code || code === null || signal.aborted) reject(new Error(tool));
      else resolve(output);
    });
  });
}

async function probe(dir, signal, filename) {
  const stat = await lstat(join(dir,filename));
  if (!stat.isFile() || !stat.size || stat.size > limits.bytes) throw Error('size');
  const data = JSON.parse(await run(dir, signal, 'ffprobe', ['-v','error','-protocol_whitelist','file',
    '-format_whitelist','matroska,webm,mov,mp4,m4a,3gp,3g2,mj2,mp3','-show_entries',
    'format=duration,format_name:stream=codec_type','-of','json',filename]));
  const duration = Number(data.format.duration);
  if (!(duration > 0 && duration <= limits.seconds) || data.streams.length !== 1 ||
      data.streams[0].codec_type !== 'audio') throw Error('audio');
  return {duration, size:stat.size, type:data.format.format_name};
}

export async function convert(dir, signal, expected) {
  const input = await probe(dir,signal,'input');
  const args = ['-nostdin','-v','error','-xerror','-protocol_whitelist','file','-i'];
  const file = input.type === 'mp3' ? 'input' : 'audio.mp3';
  if (file !== 'input') await run(dir,signal,'ffmpeg',[...args,'input','-map_metadata','-1','-c:a','libmp3lame','-b:a','192k',file]);
  const {duration,size} = await probe(dir,signal,file);
  if (Math.abs(duration - expected) > 2) throw Error('duration');
  await run(dir,signal,'ffmpeg',[...args,file,'-f','null','-']);
  return {file,duration,size};
}

async function extractAudio(dir,signal,source) {
  const raw = await withProxy(proxy => run(dir,signal,'yt-dlp',[
    '--ignore-config','--no-cache-dir','--no-playlist','--proxy',proxy,
    '--no-progress','--no-simulate','--no-part','--fixup','never','--no-mtime',
    '--max-filesize',String(limits.bytes),'--match-filter','!is_live & duration <= ' + limits.seconds,
    '-f','bestaudio[protocol=https]','--print','before_dl:%(.{id,title,duration})j','-o','input','--',source
  ]));
  return JSON.parse(raw);
}

export async function download({id, temp, output, signal, authorized}, extract = extractAudio) {
  const dir = await mkdtemp(join(temp,'job-'));
  const source = 'https://www.youtube.com/watch?v=' + id;
  try {
    const info = await extract(dir,signal,source);
    if (info.id !== id || typeof info.title !== 'string' || !(info.duration > 0 && info.duration <= limits.seconds)) throw Error('metadata');
    const {file,duration,size} = await convert(dir,signal,info.duration);
    if (!await authorized()) throw Error('forbidden');
    signal.throwIfAborted();
    const name = id + '-' + randomUUID() + '.mp3';
    await link(join(dir,file),join(output,name));
    return {path:folder+'/'+name, title:info.title.slice(0,512), videoId:id, source, format:'mp3',duration,size};
  } finally { await rm(dir,{recursive:true,force:true}); }
}
