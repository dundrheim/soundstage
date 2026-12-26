import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { mkdir, realpath, lstat, readFile, writeFile } from 'node:fs/promises';
import { join, dirname, basename, resolve } from 'node:path';
import { homedir } from 'node:os';
import { service, observe } from './service.mjs';
import { folder, limits, resolveTool } from './media.mjs';

process.umask(0o077);
if (!process.getuid()) throw Error('Não execute como root.');

const rawArgs = process.argv.slice(2);
const observerMode = rawArgs.includes('--observer') || process.env.SS_OBSERVER === '1';
const rotateKey = rawArgs.includes('--rotate-key');
const positional = rawArgs.filter(arg => !arg.startsWith('--'));

async function readOptionsJson(dataDir) {
  const candidates = [
    dataDir ? join(dirname(dataDir), 'Config', 'options.json') : null,
    join(homedir(), '.local/share/FoundryVTT/Config/options.json')
  ].filter(Boolean);
  for (const file of candidates) {
    try {
      return JSON.parse(await readFile(file, 'utf8'));
    } catch {}
  }
  return {};
}

const defaultOptions = await readOptionsJson(null);
const directory = positional[0] || (
  typeof defaultOptions.dataPath === 'string' && defaultOptions.dataPath
    ? join(defaultOptions.dataPath, 'Data')
    : join(homedir(), '.local/share/FoundryVTT/Data')
);
const world = positional[1] || null;
const user = positional[2] || null;

if (observerMode && (!/^[a-z0-9-]+$/.test(world ?? '') || !/^[a-zA-Z0-9]{16}$/.test(user ?? ''))) {
  throw Error('No modo --observer informe: [Data] <world> <gmUserId>.');
}
if (world && !/^[a-z0-9-]+$/.test(world)) throw Error('ID de mundo inválido.');
if (user && !/^[a-zA-Z0-9]{16}$/.test(user)) throw Error('ID de GM inválido (esperado 16 caracteres).');

const data = await realpath(directory);
if (basename(data) !== 'Data' || data !== resolve(directory)) throw Error('Pasta Data inválida.');
if (world && !(await lstat(join(data, 'worlds', world, 'world.json'))).isFile()) throw Error('Mundo inválido.');

const temp = join(dirname(data), '.soundstage-work');
const output = join(data, folder);
for (const path of [temp, output]) {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const stat = await lstat(path);
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o077) ||
      stat.dev !== (await lstat(data)).dev) throw Error('Pasta insegura ou em outro volume');
}
for (const key of Object.keys(limits)) {
  const value = Number(process.env['SS_' + key.toUpperCase()] ?? limits[key]);
  if (!Number.isSafeInteger(value) || value < 1 || value > limits[key]) throw Error('Limite inválido');
  limits[key] = value;
}

const ORIGIN_RE = /^(?:http:\/\/(?:localhost|127\.0\.0\.1):[0-9]{1,5}|https:\/\/[a-zA-Z0-9.-]+(?::[0-9]{1,5})?)$/;
const foundryOptions = await readOptionsJson(data);
const port = Number(foundryOptions.port) || 30000;
const origins = new Set([`http://localhost:${port}`, `http://127.0.0.1:${port}`]);
if (typeof foundryOptions.hostname === 'string' && /^[a-zA-Z0-9.-]+$/.test(foundryOptions.hostname)) {
  origins.add(`https://${foundryOptions.hostname}`);
  const proxyPort = Number(foundryOptions.proxyPort);
  if (Number.isInteger(proxyPort) && proxyPort > 0 && proxyPort !== 443) {
    origins.add(`https://${foundryOptions.hostname}:${proxyPort}`);
  }
}
if (process.env.SS_ORIGIN) {
  origins.clear();
  for (const part of process.env.SS_ORIGIN.split(',').map(s => s.trim()).filter(Boolean)) {
    if (!ORIGIN_RE.test(part)) throw Error(`Origem local inválida: ${part}`);
    origins.add(part);
  }
}

const tokenFile = join(temp, 'token');
let token = process.env.SS_TOKEN?.trim() || '';
if (!token && !rotateKey) {
  try {
    const existing = (await readFile(tokenFile, 'utf8')).trim();
    if (/^[a-f0-9]{64}$/.test(existing)) token = existing;
  } catch {}
}
if (!token) {
  token = randomBytes(32).toString('hex');
  await writeFile(tokenFile, token + '\n', { mode: 0o600 });
}

let browser = null;
let authorized = async () => true;
if (observerMode) {
  const localOrigin = [...origins].find(o => o.startsWith('http://localhost:') || o.startsWith('http://127.0.0.1:')) ?? `http://localhost:${port}`;
  const { chromium } = createRequire(import.meta.url)(process.env.SOUNDSTAGE_PLAYWRIGHT ||
    join(homedir(), '.local/share/soundstage-downloader/node_modules/playwright'));
  browser = await chromium.launch({ headless: false, chromiumSandbox: true });
  const page = await browser.newPage();
  await page.goto(localOrigin + '/join');
  authorized = async () => {
    if (!page.url().startsWith(localOrigin + '/')) return false;
    return Promise.race([
      page.evaluate(observe, { world, user }).catch(() => false),
      new Promise(done => setTimeout(done, 3000, false))
    ]);
  };
  page.once('close', () => process.emit('SIGTERM'));
}

const server = service({ world, user, token, origins, authorized, temp, output });
server.listen(31244, '127.0.0.1', () => {
  console.log('=== Soundstage Downloader ===');
  console.log('Modo:', observerMode ? 'observer (Chromium)' : 'direct GM');
  console.log('Data:', data);
  console.log('yt-dlp:', resolveTool('yt-dlp'));
  console.log('Origens permitidas:', [...origins].join(', '));
  console.log('Chave local (salva em ' + tokenFile + '):');
  console.log(token);
  if (observerMode) console.log('Entre na janela Chromium como jogador observador.');
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    server.shutdown();
    if (browser) await browser.close().catch(() => {});
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
});
