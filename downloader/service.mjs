import { createServer } from 'node:http';
import { lstat, readdir, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { download, limits } from './media.mjs';
import { videoId } from './network.mjs';

export function hasSpace(count, used, free) {
  return count * limits.bytes + used <= limits.quota && free >= 2 * count * limits.bytes + 2 ** 30;
}

export function observe({world,user}) {
  if (!globalThis.game?.ready || !game.socket?.connected || game.world.id !== world ||
      !game.user?.active || game.user.isGM) return false;
  const gm = game.users.get(user);
  return gm?.active === true && gm.role === CONST.USER_ROLES.GAMEMASTER;
}

export function service({world,user,token,origin,authorized,temp,output,processMedia=download}) {
  let active = 0;
  const shutdown = new AbortController();
  let attempts = [];
  const server = createServer(async (req,res) => {
    const send = (status,data={}) => res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(data));
    if (req.headers.host !== '127.0.0.1:' + server.address().port || req.headers.origin !== origin) return send(403);
    res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods','POST');
    if (req.url !== '/import') return send(404);
    if (req.method === 'OPTIONS') return send(204);
    if (req.method !== 'POST' || req.headers.authorization !== 'Bearer ' + token) return send(401);
    if (req.headers['content-type'] !== 'application/json') return send(415);
    let body = '';
    try {
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 2048) return send(413);
      }
      body = JSON.parse(body);
    } catch { return send(400); }
    if (body?.world !== world || body?.user !== user) return send(403);
    const id = videoId(body.url);
    if (!id || Object.keys(body).length !== 3) return send(400);
    attempts = attempts.filter(t => Date.now() - t < 60000);
    if (active >= limits.jobs || attempts.length >= 10) return send(429);
    active++;
    attempts.push(Date.now());
    const signal = AbortSignal.any([shutdown.signal, AbortSignal.timeout(limits.timeout)]);
    try {
      if (!await authorized()) return send(403);
      // Keep reservations even if a parallel publication completes during the scan.
      const reserved = active;
      let used = 0;
      const root = await lstat(output);
      if (!root.isDirectory() || root.uid !== process.getuid() || root.mode & 0o022) return send(503);
      for (const file of await readdir(output)) {
        const stat = await lstat(join(output,file));
        if (!stat.isFile()) return send(503);
        used += stat.size;
      }
      const {bavail,bsize} = await statfs(output);
      if (!hasSpace(reserved,used,bavail*bsize)) return send(507);
      const result = await processMedia({id,output,temp,authorized,signal});
      send(200,result);
    } catch (error) {
      send(signal.aborted ? 504 : error.message === 'forbidden' ? 403 : 502);
    } finally { active--; }
  });
  server.shutdown = () => {
    shutdown.abort();
    server.close();
    server.closeAllConnections();
  };
  server.requestTimeout = 15000;
  return server;
}
