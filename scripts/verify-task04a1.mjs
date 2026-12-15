import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const preSnap = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task04a1-pre-fix-sha256.json'), 'utf8'));
const registry = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'articles', 'planning-registry.json'), 'utf8'));
const histManifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task01a-protection-manifest.json'), 'utf8'));

function sha256(fp) {
  return crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
}

function walkSrc(dir, out = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const fp = path.join(dir, e.name);
    if (e.isDirectory()) walkSrc(fp, out);
    else {
      const rel = path.relative(rootDir, fp).replace(/\\/g, '/');
      out[rel] = sha256(fp);
    }
  }
  return out;
}

const currentHashes = walkSrc(path.join(rootDir, 'src'));
const preHashes = {};
for (const [k, v] of Object.entries(preSnap.hashes)) {
  preHashes[k.replace(/\\/g, '/')] = v;
}

const changedFiles = [];
const addedFiles = [];
const removedFiles = [];
let unchangedCount = 0;

for (const [rel, oldHash] of Object.entries(preHashes)) {
  if (!(rel in currentHashes)) removedFiles.push(rel);
  else if (currentHashes[rel] !== oldHash) {
    changedFiles.push({ path: rel, beforeSha256: oldHash, afterSha256: currentHashes[rel] });
  } else {
    unchangedCount++;
  }
}
for (const rel of Object.keys(currentHashes)) {
  if (!(rel in preHashes)) addedFiles.push(rel);
}

const allowedChanged = new Set(['src/lib/markdown.ts', 'src/data/articles/published/TJ-008.md']);
const exactOnlyTargetModified =
  changedFiles.length === 2 &&
  changedFiles.every((c) => allowedChanged.has(c.path)) &&
  addedFiles.length === 0 &&
  removedFiles.length === 0;

// Verify 423 historical protected files
let histIntact = 0;
let histViolations = [];
const projects = histManifest.projects || [];
for (const proj of projects) {
  for (const entry of proj.files || []) {
    const fp = entry.absolutePath || (proj.directory && entry.path ? path.join(proj.directory, entry.path) : null);
    if (!fp || !fs.existsSync(fp)) {
      histViolations.push({ path: fp, reason: 'missing' });
      continue;
    }
    if (sha256(fp) === entry.sha256) histIntact++;
    else histViolations.push({ path: fp, reason: 'sha256_mismatch' });
  }
}

// Check TJ-008 source & built HTML
const tj008Src = fs.readFileSync(path.join(rootDir, 'src', 'data', 'articles', 'published', 'TJ-008.md'), 'utf8');
const tj008HasBrSrc = /<br\s*\/?>/i.test(tj008Src);
const tj008HtmlPath = path.join(rootDir, 'dist', 'decisions', 'real-cost-per-gb-calculation-formula-2027', 'index.html');
const tj008Html = fs.readFileSync(tj008HtmlPath, 'utf8');
const tj008HasEscapedBrHtml = /&lt;br\s*\/?&gt;/i.test(tj008Html);
const tj008ScenarioTokensOk =
  tj008Html.includes('场景 A：追大水桶月付却重度闲置') &&
  tj008Html.includes('场景 B：精准匹配轻入门月付') &&
  tj008Html.includes('场景 C：主力首选 + 倍率重度使用') &&
  tj008Html.includes('场景 D：主力轻年付 + 备用按量组合') &&
  tj008Html.includes('¥0.629') &&
  tj008Html.includes('¥0.283') &&
  tj008Html.includes('¥0.200') &&
  tj008Html.includes('¥0.296');

// Check all 200 built HTML articles' rendered TOC blocks
const tocLeakFailures = [];
let tocCountChecked = 0;
for (const art of registry) {
  const htmlPath = path.join(rootDir, 'dist', art.url.replace(/^\/|\/$/g, ''), 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const tocMatches = [...html.matchAll(/<ol class="tj-toc-list"[\s\S]*?<\/ol>/g)];
  for (const m of tocMatches) {
    tocCountChecked++;
    const blockText = m[0].replace(/<[^>]+>/g, '');
    if (/\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)/.test(blockText)) {
      tocLeakFailures.push({ id: art.articleId, excerpt: blockText.trim().slice(0, 120) });
    }
  }
}

// Verify 22 previously affected heading articles remain hash-unchanged
const toc22Ids = [
  'TJ-006', 'TJ-014', 'TJ-016', 'TJ-020', 'TJ-025', 'TJ-031', 'TJ-033', 'TJ-035', 'TJ-036', 'TJ-040',
  'TJ-046', 'TJ-048', 'TJ-106', 'TJ-107', 'TJ-110', 'TJ-111', 'TJ-120', 'TJ-124', 'TJ-126', 'TJ-133',
  'TJ-149', 'TJ-193'
];
const toc22Unchanged = toc22Ids.every(
  (id) => currentHashes[`src/data/articles/published/${id}.md`] === preHashes[`src/data/articles/published/${id}.md`]
);

const checks = [
  { name: 'A1-01 SHA-256 精确限定仅修改 markdown.ts 与 TJ-008.md', ok: exactOnlyTargetModified, detail: `unchanged=${unchangedCount}/${Object.keys(preHashes).length}, changed=${changedFiles.map((c) => c.path).join(',')}` },
  { name: 'A1-02 其余199篇正式文章与22篇TOC相关原文零修改', ok: toc22Unchanged && changedFiles.filter((c) => c.path.startsWith('src/data/articles/published/')).length === 1, detail: `toc22Unchanged=${toc22Unchanged}, articleModifiedCount=1(TJ-008.md)` },
  { name: 'A1-03 TJ-008 第63-66行表格零 <br> 且编译 HTML 零 &lt;br&gt;', ok: !tj008HasBrSrc && !tj008HasEscapedBrHtml && tj008ScenarioTokensOk, detail: `srcBr=${tj008HasBrSrc}, htmlEscapedBr=${tj008HasEscapedBrHtml}, scenariosIntact=${tj008ScenarioTokensOk}` },
  { name: 'A1-04 全站200篇编译 HTML 目录列表零原始 Markdown 标记泄漏', ok: tocLeakFailures.length === 0 && tocCountChecked === 400, detail: `tocBlocksChecked=${tocCountChecked}, leaks=${tocLeakFailures.length}` },
  { name: 'A1-05 历史30站423文件 SHA-256 只读保护与禁止初始化Git', ok: histIntact === 423 && histViolations.length === 0 && !fs.existsSync(path.join(rootDir, '.git')), detail: `histVerified=${histIntact}/423, gitExists=${fs.existsSync(path.join(rootDir, '.git'))}` }
];

const diffPayload = {
  verifiedAt: new Date().toISOString(),
  preFixFileCount: Object.keys(preHashes).length,
  postFixFileCount: Object.keys(currentHashes).length,
  unchangedCount,
  changedCount: changedFiles.length,
  addedFiles,
  removedFiles,
  changedFiles,
  historicalProtectedVerified: `${histIntact}/423`,
  checks,
  tocLeakFailures
};

fs.writeFileSync(path.join(rootDir, 'planning', 'task04a1-sha256-diff.json'), JSON.stringify(diffPayload, null, 2), 'utf8');

for (const c of checks) {
  console.log(`[${c.ok ? 'PASS' : 'FAIL'}] ${c.name} -> ${c.detail}`);
}
const passed = checks.filter((c) => c.ok).length;
console.log(`verify-task04a1: ${passed}/${checks.length} passed.`);
if (passed !== checks.length) process.exit(1);
