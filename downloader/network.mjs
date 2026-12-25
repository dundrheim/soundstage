import { createServer } from 'node:http';
import { connect, BlockList, isIPv4 } from 'node:net';
import { resolve4 } from 'node:dns/promises';

export function videoId(input) {
  if (typeof input !== 'string' || input.length > 512 || /[\\\s#]/.test(input)) return null;
  const match = /^https:\/\/(?:(?:www\.|music\.|m\.)?youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([\w-]{11})(?:[?&](?:si|t|start|feature)=[\w-]+)*$/.exec(input);
  return match?.[1] ?? null;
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
    if (!allowedTarget(url)) return client.destroy();
    try {
      const addresses = await resolve4(url.split(':')[0]);
      if (client.destroyed || !addresses.length || !addresses.every(publicAddress)) return client.destroy();
      const peer = connect(443, addresses[0], () => {
        client.write('HTTP/1.1 200 OK\r\n\r\n');
        if (head.length) peer.write(head);
        peer.pipe(client).pipe(peer);
      });
      peer.on('error', () => client.destroy());
      peer.on('close', () => client.destroy());
      client.on('close', () => peer.destroy());
    } catch { client.destroy(); }
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  try { return await run('http://127.0.0.1:' + server.address().port); }
  finally {
    server.close();
    for (const socket of sockets) socket.destroy();
  }
}
