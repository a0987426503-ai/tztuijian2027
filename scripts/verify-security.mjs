import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function walkFiles(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(full, exts, out);
    else if (exts.some((e) => ent.name.endsWith(e))) out.push(full);
  }
  return out;
}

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

const gitExists = fs.existsSync(path.join(rootDir, '.git'));
check('SEC-01 禁止初始化Git (.git不存在)', !gitExists, `gitExists=${gitExists}`);

const scanTargets = [
  ...walkFiles(path.join(rootDir, 'src'), ['.ts', '.astro', '.json', '.css', '.md']),
  ...walkFiles(path.join(rootDir, 'scripts'), ['.mjs']),
  ...walkFiles(path.join(rootDir, 'dist'), ['.html', '.json', '.xml'])
];

const absLeakMatches = [];
const absRegex = /(?:(?<![a-zA-Z])[A-Za-z]:\\Users\\|(?<![a-zA-Z])[A-Za-z]:\/Users\/|(?<![a-zA-Z])[A-Za-z]:\\[^"'\s]+|(?<![a-zA-Z])[A-Za-z]:\/(?:Users|公司赞助|Windows|Program)[^"'\s]*|\/Users\/)/;
for (const fp of scanTargets) {
  const txt = fs.readFileSync(fp, 'utf8');
  if (absRegex.test(txt)) {
    absLeakMatches.push(path.relative(rootDir, fp));
  }
}
check('SEC-02 源码/脚本/构建产物零本机绝对路径泄漏', absLeakMatches.length === 0, `leaks=${absLeakMatches.length} [${absLeakMatches.join(',')}]`);

const headersTxt = fs.readFileSync(path.join(rootDir, 'public', '_headers'), 'utf8');
const hasHeaders = /X-Frame-Options:\s*DENY/.test(headersTxt) && /X-Content-Type-Options:\s*nosniff/.test(headersTxt) && /Content-Security-Policy:/.test(headersTxt);
check('SEC-03 Cloudflare Pages _headers 安全响应头就绪', hasHeaders, `headersValid=${hasHeaders}`);

const distGo = walkFiles(path.join(rootDir, 'dist', 'go'), ['.html']);
const badRel = distGo.filter((f) => {
  const html = fs.readFileSync(f, 'utf8');
  if (html.includes('data-aff-paused="true"')) {
    return /target="_blank"[^>]*href="https?:\/\/|href="https?:\/\/[^"]*"[^>]*target="_blank"/i.test(html);
  }
  return !/rel="nofollow sponsored noopener noreferrer"/.test(html);
});
const pausedGoCount = distGo.filter((f) => fs.readFileSync(f, 'utf8').includes('data-aff-paused="true"')).length;
check('SEC-04 全站20家推广跳转页符合外链rel披露或暂停隔离规则', distGo.length === 20 && badRel.length === 0, `goPages=${distGo.length}, paused=${pausedGoCount}, violations=${badRel.length}`);

console.log(`verify-security: ${passed}/${total} passed.`);
if (passed !== total) process.exit(1);
