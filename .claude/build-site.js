// Copies only the files the website needs into dist/ (Netlify publishes dist/).
// Backend sources, reports and tools stay out of the public site.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = path.join(root, 'dist');
const DIRS = ['css', 'js', 'lessons', 'server', 'assets'];
const ROOT_FILES = /\.(html|js|css|svg|ico|png|webmanifest)$/;
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
let n = 0;
for (const f of fs.readdirSync(root)) {
  const p = path.join(root, f);
  if (fs.statSync(p).isFile() && ROOT_FILES.test(f)) { fs.copyFileSync(p, path.join(out, f)); n++; }
}
for (const d of DIRS) {
  const p = path.join(root, d);
  if (!fs.existsSync(p)) continue;
  fs.cpSync(p, path.join(out, d), { recursive: true });
  n += fs.readdirSync(p, { recursive: true }).length;
}
// Python pages need these files; fail the deploy rather than publish a broken site
for (const need of ['index.html', 'login.html', 'config.js', 'worker.js', 'js/core.js', 'lessons/index.json']) {
  if (!fs.existsSync(path.join(out, need))) throw new Error('missing ' + need);
}
console.log(`dist/: ${n} files`);
