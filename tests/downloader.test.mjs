import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { allowedTarget, publicAddress, videoId } from '../downloader/network.mjs';
import { convert } from '../downloader/media.mjs';
import { hasSpace, observe, service } from '../downloader/service.mjs';

const id = 'sample_1234';
const url = 'https://youtu.be/' + id;
const user = 'gm', world = 'echoes-test';
const origin = 'http://localhost:30000';
const tailscaleOrigin = 'https://pop-os.tailb99c77.ts.net';

async function directory(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ss-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('single video extraction supports real YouTube URLs, strict hosts and public IPv4', () => {
  const validUrls = [
    url + '?si=ok',
    'https://www.youtube.com/watch?v=' + id,
    'https://www.youtube.com/watch?v=' + id + '&pp=ygUIdGVzdA%3D%3D&ab_channel=Test',
    'https://www.youtube.com/watch?v=' + id + '&list=RD123&index=2',
    'https://www.youtube.com/watch?t=30&v=' + id,
    'https://music.youtube.com/watch?v=' + id,
    'https://m.youtube.com/shorts/' + id,
    'https://www.youtube.com/live/' + id,
    'https://www.youtube.com/embed/' + id
  ];
  for (const valid of validUrls) assert.equal(videoId(valid), id, `should accept: ${valid}`);

  const invalidUrls = [
    'https://www.youtube.com/playlist?list=123',
    url + '/../x',
    url + ';id',
    'http://127.0.0.1',
    'https://youtube.com@localhost/watch?v=' + id,
    'http://youtu.be/' + id,
    'https://www.youtube.com:8443/watch?v=' + id,
    null,
    {}
  ];
  for (const invalid of invalidUrls) assert.equal(videoId(invalid), null, `should reject: ${invalid}`);

  for (const target of ['127.0.0.1:443', 'youtube.com.example.org:443', 'youtube.com:80', '[::1]:443']) {
    assert.ok(!allowedTarget(target));
  }
  assert.ok(allowedTarget('a.googlevideo.com:443'));
  for (const ip of ['127.0.0.1', '::1', '192.168.1.2', '10.10.10.10', '169.254.169.254', '100.64.0.1', '224.0.0.1']) {
    assert.ok(!publicAddress(ip));
  }
  assert.ok(publicAddress('8.8.8.8'));
});

test('reserves space for all jobs and unpublished files', () => {
  assert.ok(hasSpace(5, 8500000000, 3000000000 + 2 ** 30));
  assert.ok(!hasSpace(5, 8500000001, 5000000000));
  assert.ok(!hasSpace(5, 0, 3000000000));
});

test('observer requires connected non-GM and active full GM in correct world', t => {
  const gm = { role: 4, active: true };
  globalThis.CONST = { USER_ROLES: { GAMEMASTER: 4 } };
  globalThis.game = {
    ready: true, socket: { connected: true }, world: { id: world },
    user: { active: true, isGM: false }, users: new Map([[user, gm]])
  };
  t.after(() => { delete globalThis.game; delete globalThis.CONST; });
  assert.ok(observe({ world, user }));
  assert.ok(!observe({ world: 'other', user }));
  gm.role = 3;
  assert.ok(!observe({ world, user }));
  gm.role = 4;
  gm.active = false;
  assert.ok(!observe({ world, user }));
  gm.active = true;
  game.socket.connected = false;
  assert.ok(!observe({ world, user }));
});

test('loopback HTTP checks token, origin, role, world, URL and capacity', async t => {
  let allowed = false;
  const pending = [];
  const server = service({
    origin, world, user, token: 'test', output: await directory(t),
    authorized: async () => allowed,
    processMedia: async ({ id }) => new Promise(done => pending.push(() => done({ id })))
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const send = async (body = {}, headers = {}) => (await fetch('http://127.0.0.1:' + server.address().port + '/import', {
    method: 'POST',
    headers: { origin, authorization: 'Bearer test', 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ url, world, user, ...body })
  })).status;
  assert.equal(await send({}, { authorization: 'bad' }), 401);
  assert.equal(await send({}, { origin: 'https://example.org' }), 403);
  assert.equal(await send({ world: 'other' }), 403);
  assert.equal(await send({ url: 'file:///etc/passwd' }), 400);
  assert.equal(await send({ args: [] }), 400);
  assert.equal(await send(), 403);
  allowed = true;
  const jobs = Array.from({ length: 5 }, () => send());
  for (let i = 0; i < 100 && pending.length < 5; i++) await new Promise(done => setTimeout(done, 10));
  assert.equal(pending.length, 5);
  assert.equal(await send(), 429);
  pending.forEach(f => f());
  assert.deepEqual(await Promise.all(jobs), [200, 200, 200, 200, 200]);
});

test('multi-origin service allows Tailscale HTTPS with PNA header and unpinned direct GM mode', async t => {
  const server = service({
    origins: [origin, tailscaleOrigin],
    token: 'test-token',
    output: await directory(t),
    authorized: async () => true,
    processMedia: async ({ id }) => ({ id, ok: true })
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;

  const preflight = await fetch(base + '/import', { method: 'OPTIONS', headers: { origin: tailscaleOrigin } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), tailscaleOrigin);
  assert.equal(preflight.headers.get('access-control-allow-private-network'), 'true');

  const ok = await fetch(base + '/import', {
    method: 'POST',
    headers: { origin: tailscaleOrigin, authorization: 'Bearer test-token', 'content-type': 'application/json' },
    body: JSON.stringify({ url, world: 'echoes-test', user: 'AbCdEfGh12345678' })
  });
  assert.equal(ok.status, 200);

  const badUser = await fetch(base + '/import', {
    method: 'POST',
    headers: { origin: tailscaleOrigin, authorization: 'Bearer test-token', 'content-type': 'application/json' },
    body: JSON.stringify({ url, world: 'echoes-test', user: 'short' })
  });
  assert.equal(badUser.status, 403);

  const badOrigin = await fetch(base + '/import', {
    method: 'POST',
    headers: { origin: 'https://evil.example', authorization: 'Bearer test-token', 'content-type': 'application/json' },
    body: JSON.stringify({ url, world: 'echoes-test', user: 'AbCdEfGh12345678' })
  });
  assert.equal(badOrigin.status, 403);
});

test('FFmpeg validates duration and strips video streams to single-stream MP3', async t => {
  const dir = await directory(t);
  const signal = AbortSignal.timeout(10000);
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anullsrc', '-t', '1', '-c:a', 'libopus', '-f', 'webm', 'input'], { cwd: dir });
  const result = await convert(dir, signal, 1);
  assert.ok(Math.abs(result.duration - 1) < 0.1);
  assert.ok(result.size > 0);

  execFileSync('ffmpeg', [
    '-v', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=black:s=16x16:d=1',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
    '-shortest', '-c:v', 'libx264', '-c:a', 'aac', '-f', 'mp4', 'input'
  ], { cwd: dir });
  const stripped = await convert(dir, signal, 1);
  assert.equal(stripped.file, 'audio.mp3');
  assert.ok(Math.abs(stripped.duration - 1) < 0.2);
  assert.ok(stripped.size > 0);

  await writeFile(join(dir, 'input'), 'invalid');
  await assert.rejects(convert(dir, signal, 1));
});

test('publication rechecks authorization, cleans up and preserves existing media', async t => {
  const { download } = await import('../downloader/media.mjs');
  const { readdir, stat } = await import('node:fs/promises');
  const output = await directory(t);
  const temp = await directory(t);
  const args = { id, output, temp, signal: AbortSignal.timeout(10000), authorized: async () => false };
  const silence = async dir => {
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anullsrc', '-t', '1', '-f', 'mp3', 'input'], { cwd: dir });
    return { id, title: 'Silence', duration: 1 };
  };
  await writeFile(join(output, 'existing.mp3'), 'untouched');
  await assert.rejects(download(args, silence), /forbidden/);
  assert.deepEqual(await readdir(output), ['existing.mp3']);
  assert.deepEqual(await readdir(temp), []);
  const result = await download({ ...args, authorized: async () => true }, silence);
  assert.equal(result.title, 'Silence');
  assert.equal(result.size, (await stat(join(output, result.path.split('/')[1]))).size);
  assert.deepEqual(await readdir(temp), []);
});

test('ConsoleUI routes YouTube URLs through _youtubeImport, handles disabled state, Tailscale origin, and session key cache', async t => {
  const prevGame = globalThis.game;
  const prevConst = globalThis.CONST;
  const prevLocation = globalThis.location;
  const prevStorage = globalThis.sessionStorage;
  const prevFetch = globalThis.fetch;
  const prevFoundry = globalThis.foundry;
  const store = new Map();
  let youtubeEnabled = false;
  let importUrlCalls = 0;
  const notifications = [];
  const promptCalls = [];

  globalThis.CONST = { USER_ROLES: { GAMEMASTER: 4 } };
  globalThis.game = {
    user: { id: 'AbCdEfGh12345678', isGM: true, role: 4 },
    world: { id: 'echoes-test' },
    settings: { get: (mod, key) => (mod === 'soundstage' && key === 'youtubeEnabled' ? youtubeEnabled : null) },
    i18n: { localize: k => k }
  };
  Object.defineProperty(globalThis, 'location', {
    configurable: true, value: { hostname: 'pop-os.tailb99c77.ts.net', protocol: 'https:' }
  });
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    }
  });
  globalThis.foundry = {
    utils: { escapeHTML: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;') },
    applications: {
      api: {
        ApplicationV2: class {},
        HandlebarsApplicationMixin: Base => Base,
        DialogV2: {
          prompt: async opts => {
            promptCalls.push(opts);
            return { url: 'https://www.youtube.com/watch?v=' + id + '&ab_channel=Test', key: 'secret-key' };
          }
        }
      }
    }
  };
  t.after(() => {
    globalThis.game = prevGame;
    globalThis.CONST = prevConst;
    Object.defineProperty(globalThis, 'location', { configurable: true, value: prevLocation });
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: prevStorage });
    globalThis.fetch = prevFetch;
    globalThis.foundry = prevFoundry;
  });

  const { ConsoleUI, extractYoutubeVideoId } = await import('../src/ui/console.mjs');
  assert.equal(extractYoutubeVideoId('https://www.youtube.com/watch?v=' + id + '&list=PL123'), id);
  assert.equal(extractYoutubeVideoId('https://example.invalid/song.mp3'), null);

  const app = new ConsoleUI({
    importManager: { importUrl: async () => { importUrlCalls++; return { status: 'registered' }; } },
    worldStore: { getCatalog: () => ({ playlists: {}, soundboards: {}, ambientMixes: {} }) }
  });
  app._activeTab = 'music';
  app._activeMusicPlaylistId = () => null;
  app._currentBoardId = () => 'b1';
  app._currentSession = () => null;
  app._canEdit = () => true;
  app._notify = (level, key, detail) => notifications.push({ level, key, detail });
  app._channelImport = async () => [{ status: 'registered', assetId: 'a1' }];

  const urlInput = { value: 'https://www.youtube.com/watch?v=' + id + '&pp=abc' };
  app.element = { querySelector: sel => (sel === '[data-ss-import-url]' ? urlInput : null) };

  const disabled = await app._onImportUrl();
  assert.equal(disabled.status, 'failed');
  assert.equal(importUrlCalls, 0);
  assert.equal(notifications.at(-1).key, 'SOUNDSTAGE.YTDisabled');

  youtubeEnabled = true;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      path: 'soundstage-downloads/' + id + '-12345678-1234-1234-1234-123456789abc.mp3',
      source: 'https://www.youtube.com/watch?v=' + id,
      videoId: id, title: 'Rain', duration: 12.5, size: 25000, format: 'mp3'
    })
  });
  const ok = await app._onImportUrl();
  assert.equal(ok.status, 'registered');
  assert.equal(importUrlCalls, 0);
  assert.equal(urlInput.value, '');
  assert.equal(store.get('soundstage.youtubeKey'), 'secret-key');
  assert.ok(promptCalls[0].content.includes('value="https://www.youtube.com/watch?v=' + id + '&amp;pp=abc"'));

  globalThis.fetch = async () => ({
    ok: false, status: 401, json: async () => ({ error: 'denied' })
  });
  const denied = await app._youtubeImport();
  assert.equal(denied.status, 'failed');
  assert.equal(store.has('soundstage.youtubeKey'), false);
});
