// Builds apps-script/Code.gs (the file teachers paste into Apps Script) from js/core.js + apps-script/adapter.js.
// Run: node .claude/build-gs.js
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const core = fs.readFileSync(path.join(root, 'js/core.js'), 'utf8');
const adapter = fs.readFileSync(path.join(root, 'apps-script/adapter.js'), 'utf8');
const banner = '// PyClass — Google Apps Script backend (สร้างอัตโนมัติจาก js/core.js + apps-script/adapter.js)\n'
  + '// คัดลอกทั้งไฟล์นี้ไปวางใน Apps Script แทนโค้ดเดิม\n\n';
fs.writeFileSync(path.join(root, 'apps-script/Code.gs'), banner + core + '\n' + adapter);
console.log('wrote apps-script/Code.gs');
