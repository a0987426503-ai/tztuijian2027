import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

function sha256(fp) {
  return crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
}

function walkSrc(dir, out = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const fp = path.join(dir, e.name);
    if (e.isDirectory()) walkSrc(fp, out);
    else {
      const rel = path.relative(rootDir, fp).split(path.sep).join('/');
      out[rel] = sha256(fp);
    }
  }
  return out;
}

const preSnap = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task04c1-pre-fix-sha256.json'), 'utf8'));
const postfixArt = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task04a1-postfix-articles-sha256-baseline.json'), 'utf8'));
const histManifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task01a-protection-manifest.json'), 'utf8'));
const providers = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'core', 'providers.json'), 'utf8')).providers;

const curHashes = walkSrc(path.join(rootDir, 'src'));
const preHashes = preSnap.hashes;

const changedFiles = [];
const addedFiles = [];
const removedFiles = [];
let unchangedCount = 0;

for (const [rel, oldHash] of Object.entries(preHashes)) {
  if (!(rel in curHashes)) removedFiles.push(rel);
  else if (curHashes[rel] !== oldHash) changedFiles.push({ path: rel, beforeSha256: oldHash, afterSha256: curHashes[rel] });
  else unchangedCount++;
}
for (const rel of Object.keys(curHashes)) {
  if (!(rel in preHashes)) addedFiles.push(rel);
}

const strictScopeOk =
  changedFiles.length === 1 &&
  changedFiles[0].path === 'src/pages/calculator/index.astro' &&
  addedFiles.length === 1 &&
  addedFiles[0] === 'src/pages/404.astro' &&
  removedFiles.length === 0;

let articles200Intact = 0;
for (let i = 1; i <= 200; i++) {
  const id = `TJ-${String(i).padStart(3, '0')}`;
  if (curHashes[`src/data/articles/published/${id}.md`] === postfixArt.hashes[id]) articles200Intact++;
}

let histIntact = 0;
for (const proj of histManifest.projects || []) {
  for (const entry of proj.files || []) {
    const fp = entry.absolutePath || path.join(proj.directory, entry.path);
    if (fp && fs.existsSync(fp) && sha256(fp) === entry.sha256) histIntact++;
  }
}

// Compiled /calculator/ checks across all 20 brands / 63 plans
const calcHtml = fs.readFileSync(path.join(distDir, 'calculator', 'index.html'), 'utf8');
const calcOptions = [...calcHtml.matchAll(/<option value="(\{[^"]+\})">/g)].map((m) =>
  JSON.parse(m[1].replaceAll('&quot;', '"').replaceAll('&#34;', '"'))
);
const calcBrandsCovered = new Set(calcOptions.map((o) => o.brandId));
const hqOptFeaturedOk = calcOptions.filter((o) => o.brandId === 'huanqiuti').every((o) => o.isSpecialFeatured === true && o.rank === 1);
const syOptStandardOk = calcOptions.filter((o) => o.brandId === 'shanyue').every((o) => o.isSpecialFeatured === false && o.rank === 7);
const calcHasDisclosureAndRel =
  calcHtml.includes('id="calc-brand-detail-link"') &&
  calcHtml.includes('id="calc-aff-link"') &&
  calcHtml.includes('rel="nofollow sponsored noopener"') &&
  calcHtml.includes('商业合作披露') &&
  calcHtml.includes('以官网结算页实时显示为准');

// Compiled dist/404.html checks
const custom404Path = path.join(distDir, '404.html');
const custom404Exists = fs.existsSync(custom404Path);
const custom404Html = custom404Exists ? fs.readFileSync(custom404Path, 'utf8') : '';
const custom404Ok =
  custom404Exists &&
  custom404Html.includes('content="noindex, nofollow"') &&
  custom404Html.includes('action="/search/"') &&
  custom404Html.includes('href="/"') &&
  custom404Html.includes('href="/rankings/"') &&
  custom404Html.includes('href="/providers/"') &&
  custom404Html.includes('href="/faq/"');

const checks = [
  { name: 'C1-01 SHA-256 严格限定仅改 calculator/index.astro 并新增 src/pages/404.astro', ok: strictScopeOk, detail: `unchanged=${unchangedCount}/${Object.keys(preHashes).length}, changed=${changedFiles.map((c) => c.path).join(',')}, added=${addedFiles.join(',')}` },
  { name: 'C1-02 200篇正文、20家/63套餐/环球梯12档/闪跃6档 JSON 与历史423文件零改动', ok: articles200Intact === 200 && histIntact === 423 && !fs.existsSync(path.join(rootDir, '.git')), detail: `articles=${articles200Intact}/200, hist=${histIntact}/423, gitExists=${fs.existsSync(path.join(rootDir, '.git'))}` },
  { name: 'C1-03 算价器完整覆盖 20 家 63 档动态 CTA、AFF 披露与第1/第7名规则', ok: calcOptions.length === 63 && calcBrandsCovered.size === 20 && hqOptFeaturedOk && syOptStandardOk && calcHasDisclosureAndRel, detail: `options=${calcOptions.length}, brands=${calcBrandsCovered.size}/20, hqFeatured=${hqOptFeaturedOk}, syStd=${syOptStandardOk}, disclosure=${calcHasDisclosureAndRel}` },
  { name: 'C1-04 自定义 404.html 成功生成且含首页/搜索/排行/服务商/FAQ 完整入口', ok: custom404Ok, detail: `custom404Exists=${custom404Exists}, custom404Ok=${custom404Ok}` }
];

fs.writeFileSync(
  path.join(rootDir, 'planning', 'task04c1-sha256-diff.json'),
  JSON.stringify(
    {
      verifiedAt: new Date().toISOString(),
      preFixFileCount: Object.keys(preHashes).length,
      postFixFileCount: Object.keys(curHashes).length,
      unchangedCount,
      changedCount: changedFiles.length,
      addedCount: addedFiles.length,
      removedCount: removedFiles.length,
      changedFiles,
      addedFiles: addedFiles.map((p) => ({ path: p, sha256: curHashes[p] })),
      articles200VsPostfix04a1: `${articles200Intact}/200`,
      historicalProtectedVerified: `${histIntact}/423`,
      checks
    },
    null,
    2
  ),
  'utf8'
);

for (const c of checks) {
  console.log(`[${c.ok ? 'PASS' : 'FAIL'}] ${c.name} -> ${c.detail}`);
}
const passed = checks.filter((c) => c.ok).length;
console.log(`verify-task04c1: ${passed}/${checks.length} passed.`);
if (passed !== checks.length) process.exit(1);
