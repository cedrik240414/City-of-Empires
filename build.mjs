// Bündelt das Spiel in eine einzige, eigenständige HTML-Datei (dist/index.html)
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const serve = process.argv.includes('--serve');
async function build() {
  const res = await esbuild.build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', target: 'es2020', write: false, legalComments: 'none' });
  const js = res.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
  const html = fs.readFileSync('index.html', 'utf8').replace('<script type="module" src="./src/main.js"></script>', () => `<script type="module">${js}</script>`);
  fs.mkdirSync('dist', { recursive: true });
  fs.writeFileSync('dist/index.html', html);
  console.log(`dist/index.html geschrieben (${(html.length / 1024).toFixed(0)} KB)`);
}
await build();
if (serve) {
  const port = 8080;
  http.createServer((req, res) => {
    const f = path.join('dist', req.url === '/' ? 'index.html' : req.url);
    fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(d); });
  }).listen(port, () => console.log(`http://localhost:${port}`));
}
