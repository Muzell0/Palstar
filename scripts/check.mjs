// Syntax-checks every JS file and parses every data file. Fast; no Electron needed.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? (e.name === 'node_modules' || e.name === 'fixtures' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]);

let bad = 0;
const files = ['src', 'scripts', 'test'].flatMap((d) => walk(path.join(root, d)));
for (const f of files.filter((f) => /\.(m|c)?js$/.test(f))) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
  catch (e) { bad++; console.error(`✗ ${path.relative(root, f)}\n${e.stderr}`); }
}
for (const f of [...walk(path.join(root, 'data')), path.join(root, 'mod', 'PalstarBridge', 'Info.json')].filter((f) => f.endsWith('.json'))) {
  try { JSON.parse(fs.readFileSync(f, 'utf8')); }
  catch (e) { bad++; console.error(`✗ ${path.relative(root, f)}: ${e.message}`); }
}
// every file the windows load must be on the protocol allow-list
for (const html of files.filter((f) => f.endsWith('.html'))) {
  const text = fs.readFileSync(html, 'utf8');
  for (const [, ref] of text.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (/^(https?:|palstar:|#|data:)/.test(ref)) continue;
    const target = path.resolve(path.dirname(html), ref);
    if (!fs.existsSync(target)) { bad++; console.error(`✗ ${path.relative(root, html)} links to missing ${ref}`); }
  }
}
console.log(bad ? `${bad} problem(s)` : `check ok (${files.length} files)`);
process.exit(bad ? 1 : 0);
