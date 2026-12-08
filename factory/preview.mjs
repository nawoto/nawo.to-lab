import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
const base = '/nawo.to-lab';
const root = resolve(process.argv[2] ?? 'dist');
const extensions = {
  html: 'text/html; charset=utf-8',
  css: 'text/css',
  js: 'application/javascript',
  xml: 'application/xml',
  png: 'image/png',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  json: 'application/json',
  woff2: 'font/woff2',
};
createServer((req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (!pathname.startsWith(base + '/')) throw new Error('outside lab base');
    let file = resolve(root, '.' + pathname.slice(base.length));
    if (file !== root && !file.startsWith(root + sep)) throw new Error('outside dist');
    if (statSync(file).isDirectory()) file = resolve(file, 'index.html');
    if (!statSync(file).isFile()) throw new Error('not a file');
    res.setHeader('Content-Type', extensions[file.split('.').at(-1)] ?? 'application/octet-stream');
    createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res);
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
}).listen(Number(process.env.PORT ?? 4321), '127.0.0.1');
