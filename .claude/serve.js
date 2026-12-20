// Local static server for testing. Sends the same COOP/COEP headers as netlify.toml
// so input() and the Stop button work like they do on Netlify.
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.resolve(process.argv[3] || path.join(__dirname, '..'));
const port = Number(process.argv[2]) || 8000;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.md': 'text/plain; charset=utf-8', '.json': 'application/json',
};

http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || f.includes(`${path.sep}.claude${path.sep}`)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(f, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end('not found');
    }
    const headers = { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' };
    if (!f.endsWith('login.html')) {
      headers['Cross-Origin-Opener-Policy'] = 'same-origin';
      headers['Cross-Origin-Embedder-Policy'] = 'require-corp';
    }
    res.writeHead(200, headers);
    res.end(data);
  });
}).listen(port, () => console.log(`listening on http://localhost:${port}`));
