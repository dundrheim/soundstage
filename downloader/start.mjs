import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { mkdir, realpath, lstat, writeFile, unlink } from 'node:fs/promises';
import { join, dirname, basename, resolve } from 'node:path';
import { homedir } from 'node:os';
import { service, observe } from './service.mjs';
import { folder, limits } from './media.mjs';

process.umask(0o077);
const [directory,world,user] = process.argv.slice(2);
if (!process.getuid() || !directory || !/^[a-z0-9-]+$/.test(world ?? '') || !/^[a-zA-Z0-9]{16}$/.test(user ?? ''))
  throw Error('Use Data, ID do mundo e ID do GM. Não execute como root.');
const data = await realpath(directory);
if (basename(data) !== 'Data' || data !== resolve(directory) ||
    !(await lstat(join(data,'worlds',world,'world.json'))).isFile()) throw Error('Data ou mundo inválido');
const temp = join(dirname(data),'.soundstage-work');
const output = join(data,folder);
for (const path of [temp,output]) {
  await mkdir(path,{recursive:true,mode:0o700});
  const stat = await lstat(path);
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o077) ||
      stat.dev !== (await lstat(data)).dev) throw Error('Pasta insegura ou em outro volume');
}
for (const key of Object.keys(limits)) {
  const value = Number(process.env['SS_'+key.toUpperCase()] ?? limits[key]);
  if (!Number.isSafeInteger(value) || value < 1 || value > limits[key]) throw Error('Limite inválido');
  limits[key] = value;
}
const origin = process.env.SS_ORIGIN || 'http://localhost:30000';
if (!/^http:\/\/(localhost|127\.0\.0\.1):[0-9]{1,5}$/.test(origin)) throw Error('Origem local inválida');
const { chromium } = createRequire(import.meta.url)(process.env.SOUNDSTAGE_PLAYWRIGHT ||
  join(homedir(),'.local/share/soundstage-downloader/node_modules/playwright'));
const browser = await chromium.launch({headless:false,chromiumSandbox:true});
const page = await browser.newPage();
await page.goto(origin+'/join');
const token = randomBytes(32).toString('hex');
const key = join(temp,'key-' + process.pid);
const authorized = async () => {
  if (!page.url().startsWith(origin+'/')) return false;
  return Promise.race([page.evaluate(observe,{world,user}).catch(()=>false),
    new Promise(done => setTimeout(done,3000,false))]);
};
const server = service({world,user,token,origin,authorized,temp,output});
server.listen(31244,'127.0.0.1',async () => {
  await writeFile(key,token+'\n',{flag:'wx',mode:0o600});
  console.log('Entre como jogador observador. Chave temporária em',key);
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    server.shutdown();
    await unlink(key).catch(()=>{});
    await browser.close();
  };
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
  page.once('close',stop);
});
