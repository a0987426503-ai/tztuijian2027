import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publishedDir = path.join(rootDir, 'src', 'data', 'articles', 'published');
const baselinePath = path.join(rootDir, 'planning', 'task04a1-postfix-articles-sha256-baseline.json');
const historicalLockPath = path.join(rootDir, 'planning', 'task03abcdef-articles-sha256-lock.json');

let passed = 0;
let total = 0;
function check(name, ok, detail) {
  total++;
  if (ok) {
    passed++;
    console.log(`[PASS] ${name} -> ${detail}`);
  } else {
    console.log(`[FAIL] ${name} -> ${detail}`);
  }
}

const files = fs.existsSync(publishedDir)
  ? fs.readdirSync(publishedDir).filter((f) => f.endsWith('.md')).sort()
  : [];
const expected200 = Array.from({ length: 200 }, (_, i) => `TJ-${String(i + 1).padStart(3, '0')}.md`);
const exact200 = files.length === 200 && files.every((f, idx) => f === expected200[idx]);
check('ARTBASE-01 全站 200 篇正式正文文件完整 (TJ-001..TJ-200)', exact200, `files=${files.length}`);

const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
const hashes = baseline.hashes || {};
let matched = 0;
const mismatched = [];

for (const fn of expected200) {
  const id = fn.replace(/\.md$/, '');
  const fp = path.join(publishedDir, fn);
  if (!fs.existsSync(fp)) {
    mismatched.push(`${fn}:missing`);
    continue;
  }
  const actual = crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
  if (actual === hashes[id]) {
    matched++;
  } else {
    mismatched.push(`${fn}:hash_changed`);
  }
}
check(
  'ARTBASE-02 200 篇正式正文与 TASK 04-A1 后生效 SHA-256 基线完全一致',
  matched === 200 && mismatched.length === 0,
  `verified=${matched}/200, mismatched=[${mismatched.join(',')}]`
);

const histExists = fs.existsSync(historicalLockPath);
const histCount = histExists ? Object.keys(JSON.parse(fs.readFileSync(historicalLockPath, 'utf8')).hashes || {}).length : 0;
check('ARTBASE-03 历史只读锁 task03abcdef-articles-sha256-lock.json 保留完整未篡改', histExists && histCount === 180, `preserved=${histExists}, entries=${histCount}`);

console.log(`verify-articles-baseline: ${passed}/${total} passed.`);
if (passed !== total) process.exit(1);
