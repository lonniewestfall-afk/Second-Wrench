'use strict';

const fs = require('fs');
const path = require('path');

const mobileRoot = path.resolve(__dirname, '..');
const files = [];

function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full);
    else if (/\.(ts|tsx|js|json)$/.test(ent.name)) files.push(full);
  }
}

walk(path.join(mobileRoot, 'src'));
files.push(path.join(mobileRoot, 'app.json'));
files.push(path.join(mobileRoot, 'eas.json'));
files.push(path.join(mobileRoot, 'README.md'));

const blocked = ['Lon' + 'nie', 'West' + 'fall', 'Don' + 'nie'];
let failed = 0;
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  if (blocked.some(name => text.includes(name))) {
    console.error('FAIL personal name in', path.relative(mobileRoot, file));
    failed += 1;
  }
}

const app = fs.readFileSync(path.join(mobileRoot, 'app.json'), 'utf8');
if (!app.includes('co.secondwrench.app') || !app.includes('Second Wrench LLC')) {
  console.error('FAIL store metadata');
  failed += 1;
}

if (failed) process.exit(1);
console.log('Mobile lint passed.');
