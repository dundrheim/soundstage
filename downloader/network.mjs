import { createServer } from 'node:http';
import { connect, BlockList, isIPv4 } from 'node:net';
import { resolve4 } from 'node:dns/promises';

const VIDEO_ID_RE = /^[\w-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com'
]);
const PATH_ID_RE = /^\/(?:shorts|live|embed)\/([\w-]{11})\/?$/;
const SHORT_ID_RE = /^\/([\w-]{11})\/?$/;

export function videoId(input) {
  if (typeof input !== 'string' || input.length > 1024 || /[\s\\\u0000-\u001f]/.test(input)) return null;
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return null;
  const host = parsed.hostname.toLowerCase();
  if (host === 'youtu.be') {
    return SHORT_ID_RE.exec(parsed.pathname)?.[1] ?? null;
  }
  if (!YOUTUBE_HOSTS.has(host)) return null;
  if (parsed.pathname === '/watch') {
    const v = parsed.searchParams.get('v');
    return VIDEO_ID_RE.test(v ?? '') ? v : null;
  }
  return PATH_ID_RE.exec(parsed.pathname)?.[1] ?? null;
}

const blocked = new BlockList();
for (const cidr of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8',
  '169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24',
  '192.168.0.0/16','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']) {
  const [address, bits] = cidr.split('/');
  blocked.addSubnet(address, Number(bits));
}
export const publicAddress = ip => isIPv4(ip) && !blocked.check(ip);
export const allowedTarget = target => /^(?:[a-z0-9-]+\.)*(?:youtube\.com|googlevideo\.com|ytimg\.com):443$/.test(target)
  || target === 'youtubei.googleapis.com:443';

// Check each CONNECT, including redirects, and connect to the checked IP only.
export async function withProxy(run) {
  const sockets = new Set();
  const server = createServer((req, res) => res.writeHead(403).end());
  server.on('connection', socket => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => socket.destroy());
  });
  server.on('connect', async ({url}, client, head) => {
    if (!allowedTarget(url)) {
      console.warn('Soundstage Downloader | blocked proxy target:', url);
      return client.destroy();
    }
    try {
      const addresses = await resolve4(url.split(':')[0]);
      if (client.destroyed || !addresses.length || !addresses.every(publicAddress)) {
        console.warn('Soundstage Downloader | blocked proxy address for:', url);
        return client.destroy();
      }
      const connectTo = index => {
        if (client.destroyed) return;
        const peer = connect(443, addresses[index], () => {
          client.write('HTTP/1.1 200 OK\r\n\r\n');
          if (head.length) peer.write(head);
          peer.pipe(client).pipe(peer);
        });
        let connected = false;
        peer.once('connect', () => { connected = true; });
        peer.on('error', () => {
          if (!connected && index + 1 < addresses.length && !client.destroyed) {
            return connectTo(index + 1);
          }
          client.destroy();
        });
        peer.on('close', () => { if (connected) client.destroy(); });
        client.on('close', () => peer.destroy());
      };
      connectTo(0);
    } catch { client.destroy(); }
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  try { return await run('http://127.0.0.1:' + server.address().port); }
  finally {
    server.close();
    for (const socket of sockets) socket.destroy();
  }
}
