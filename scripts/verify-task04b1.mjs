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

const preSnap = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task04b1-pre-fix-sha256.json'), 'utf8'));
const postfixArt = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task04a1-postfix-articles-sha256-baseline.json'), 'utf8'));
const histManifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task01a-protection-manifest.json'), 'utf8'));
const hq12 = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'core', 'huanqiuti-12-plans.json'), 'utf8'));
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

const allowedChanged = new Set([
  'src/lib/schemas.ts',
  'src/pages/providers/[brandId].astro',
  'src/components/HeroFeaturedProviderCard.astro'
]);
const onlyAllowedChanged =
  changedFiles.length === 3 &&
  changedFiles.every((c) => allowedChanged.has(c.path)) &&
  addedFiles.length === 0 &&
  removedFiles.length === 0;

// 200 published articles intact
let articles200Intact = 0;
for (let i = 1; i <= 200; i++) {
  const id = `TJ-${String(i).padStart(3, '0')}`;
  if (curHashes[`src/data/articles/published/${id}.md`] === postfixArt.hashes[id]) articles200Intact++;
}

// 423 historical files intact
let histIntact = 0;
for (const proj of histManifest.projects || []) {
  for (const entry of proj.files || []) {
    const fp = entry.absolutePath || path.join(proj.directory, entry.path);
    if (fp && fs.existsSync(fp) && sha256(fp) === entry.sha256) histIntact++;
  }
}

// Compiled Huanqiuti 12-tier checks
const hqHtml = fs.readFileSync(path.join(distDir, 'providers', 'huanqiuti', 'index.html'), 'utf8');
const hqTableBlock = hqHtml.match(/环球梯官网 12 档动态价位专项审计表[\s\S]*?<\/table>/)?.[0] || '';
const fallbackLeft = hqTableBlock.includes('参考历史与截图记录');
const all12ConflictsRendered = hq12.tiers.every((t) => hqTableBlock.includes(t.conflictsAndPending));
const has99vs86 = hqTableBlock.includes('¥99') && hqTableBlock.includes('¥86') && hqTableBlock.includes('随行包');
const has120vs110 = hqTableBlock.includes('120GB') && hqTableBlock.includes('110GB');
const hasPendingToken = hqTableBlock.includes('pending_verification');

// Six no-coupon brands check
const sixNoCouponIds = ['yinxingren', 'feiv', 'lingdongyun', 'tiziyun', 'muguangjiasu', 'langwang'];
const sixNoCouponOk = sixNoCouponIds.every((id) => {
  const html = fs.readFileSync(path.join(distDir, 'providers', id, 'index.html'), 'utf8');
  return html.includes('无 · 直接定价') && !html.includes('无 · 快照已录');
});

// Hero card conflict phrase check on /, /rankings/, /providers/
const expectedPhrase = '120GB 历史快照，另有110GB旧记录，待核实';
const heroPhrasePagesOk = [
  path.join(distDir, 'index.html'),
  path.join(distDir, 'rankings', 'index.html'),
  path.join(distDir, 'providers', 'index.html')
].every((fp) => fs.readFileSync(fp, 'utf8').includes(expectedPhrase));

// Shanyue remains standard #7 & Huanqiuti unique #1
const homeHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
const syHtml = fs.readFileSync(path.join(distDir, 'providers', 'shanyue', 'index.html'), 'utf8');
const coreProtectedOk =
  !changedFiles.some((c) => c.path.startsWith('src/data/core/')) &&
  providers.length === 20 &&
  (homeHtml.match(/data-featured="unique-rank1"/g) || []).length === 1 &&
  syHtml.includes('第 7 名 · 标准陈列档案') &&
  !syHtml.includes('tj-hero-featured');

const checks = [
  { name: 'B1-01 SHA-256 严格限定仅改 schemas.ts、[brandId].astro 与 HeroFeaturedProviderCard.astro', ok: onlyAllowedChanged, detail: `unchanged=${unchangedCount}/${Object.keys(preHashes).length}, changed=${changedFiles.map((c) => c.path).join(',')}` },
  { name: 'B1-02 200 篇正文、核心 20 家/63 套餐 JSON 与历史 423 文件零篡改', ok: articles200Intact === 200 && histIntact === 423 && !fs.existsSync(path.join(rootDir, '.git')), detail: `articles=${articles200Intact}/200, hist=${histIntact}/423, gitExists=${fs.existsSync(path.join(rootDir, '.git'))}` },
  { name: 'B1-03 环球梯 12 档表逐行渲染真实 conflictsAndPending、¥99/¥86 冲突、120GB/110GB 冲突与 pending_verification', ok: !fallbackLeft && all12ConflictsRendered && has99vs86 && has120vs110 && hasPendingToken, detail: `fallbackLeft=${fallbackLeft}, all12Rendered=${all12ConflictsRendered}, has99vs86=${has99vs86}, has120vs110=${has120vs110}, hasPending=${hasPendingToken}` },
  { name: 'B1-04 #10-#15 六家无优惠码品牌全部显示「无 · 直接定价」', ok: sixNoCouponOk, detail: `sixNoCouponOk=${sixNoCouponOk}` },
  { name: 'B1-05 环球梯 Hero 卡清晰提示「120GB 历史快照，另有110GB旧记录，待核实」且闪跃 #7/20 家顺位不变', ok: heroPhrasePagesOk && coreProtectedOk, detail: `heroPhrasePagesOk=${heroPhrasePagesOk}, coreProtectedOk=${coreProtectedOk}` }
];

fs.writeFileSync(
  path.join(rootDir, 'planning', 'task04b1-sha256-diff.json'),
  JSON.stringify({
    verifiedAt: new Date().toISOString(),
    preFixFileCount: Object.keys(preHashes).length,
    postFixFileCount: Object.keys(curHashes).length,
    unchangedCount,
    changedCount: changedFiles.length,
    addedFiles,
    removedFiles,
    changedFiles,
    articles200VsPostfix04a1: `${articles200Intact}/200`,
    historicalProtectedVerified: `${histIntact}/423`,
    checks
  }, null, 2),
  'utf8'
);

for (const c of checks) {
  console.log(`[${c.ok ? 'PASS' : 'FAIL'}] ${c.name} -> ${c.detail}`);
}
const passed = checks.filter((c) => c.ok).length;
console.log(`verify-task04b1: ${passed}/${checks.length} passed.`);
if (passed !== checks.length) process.exit(1);
