import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const parentWorkspace = path.resolve(rootDir, '..');
const publishedDir = path.join(rootDir, 'src', 'data', 'articles', 'published');
const manifestPath = path.join(rootDir, 'planning', 'task01a-protection-manifest.json');

function normalizeForShingle(text) {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/---json[\s\S]*?---/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*_>#|\-+=~(){}\[\]:;"'.,!?，。、；：！？（）【】《》“”‘’/\s]+/g, '')
    .toLowerCase();
}

function makeShingles(normText, k = 8) {
  const set = new Set();
  if (normText.length < k) return set;
  for (let i = 0; i <= normText.length - k; i++) {
    set.add(normText.slice(i, i + k));
  }
  return set;
}

function walkHistoricalContent(dir, projectName, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === 'dist' || ent.name === '.astro' || ent.name === '.vitepress' || ent.name === '.git') {
      continue;
    }
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkHistoricalContent(full, projectName, out);
    } else if (/\.(md|mdx|ts|json)$/i.test(ent.name) && (full.includes(`${path.sep}articles`) || full.includes(`${path.sep}docs`) || ent.name === 'posts.json' || ent.name === 'knowledge.json' || ent.name === 'reviews.json')) {
      out.push({ projectName, filePath: full, relPath: path.relative(path.join(parentWorkspace, projectName), full).replace(/\\/g, '/') });
    }
  }
  return out;
}

function extractDocsFromFile(projectName, filePath, relPath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const docs = [];
  if (relPath.endsWith('.md') || relPath.endsWith('.mdx')) {
    docs.push({ docId: `${projectName}:${relPath}`, projectName, raw });
    return docs;
  }
  if (relPath.endsWith('.json')) {
    try {
      const parsed = JSON.parse(raw);
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed.articles) ? parsed.articles : Array.isArray(parsed.posts) ? parsed.posts : [parsed];
      arr.forEach((item, idx) => {
        const id = item?.id || item?.slug || `${relPath}#${idx}`;
        docs.push({ docId: `${projectName}:${id}`, projectName, raw: JSON.stringify(item) });
      });
      return docs;
    } catch {
      docs.push({ docId: `${projectName}:${relPath}`, projectName, raw });
      return docs;
    }
  }
  // TypeScript exported article arrays: split cleanly on id: '...' or slug: '...'
  const chunks = raw.split(/(?=\{\s*(?:id|articleId|slug)\s*:)/g);
  if (chunks.length > 1) {
    chunks.forEach((c, idx) => {
      if (c.trim().length > 150) {
        docs.push({ docId: `${projectName}:${relPath}#${idx}`, projectName, raw: c });
      }
    });
  } else {
    docs.push({ docId: `${projectName}:${relPath}`, projectName, raw });
  }
  return docs;
}

function splitMarkdownFrontmatter(raw) {
  const norm = raw.replace(/\r\n/g, '\n').trimStart();
  const m = norm.match(/^---json\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error('Invalid frontmatter');
  return { meta: JSON.parse(m[1]), body: m[2].trim() };
}

function extractBodySectionsForFramework(body) {
  return [...body.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1].trim());
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const histProjects = (manifest.projects || []).map((p) => p.projectName);

const historicalDocs = [];
for (const projName of histProjects) {
  const projDir = path.join(parentWorkspace, projName);
  const files = walkHistoricalContent(projDir, projName);
  for (const f of files) {
    const extracted = extractDocsFromFile(projName, f.filePath, f.relPath);
    for (const d of extracted) {
      const norm = normalizeForShingle(d.raw);
      const shingles = makeShingles(norm, 8);
      if (shingles.size >= 40) {
        historicalDocs.push({ docId: d.docId, projectName: d.projectName, shingles });
      }
    }
  }
}

const mdFiles = fs.existsSync(publishedDir)
  ? fs.readdirSync(publishedDir).filter((f) => f.endsWith('.md')).sort()
  : [];

if (mdFiles.length === 0) {
  console.error('[FAIL] No published article Markdown files found in src/data/articles/published/');
  process.exit(1);
}

const newArticles = mdFiles.map((fn) => {
  const raw = fs.readFileSync(path.join(publishedDir, fn), 'utf8');
  const { meta, body } = splitMarkdownFrontmatter(raw);
  const norm = normalizeForShingle(body);
  const shingles = makeShingles(norm, 8);
  const headings = extractBodySectionsForFramework(body);
  return {
    articleId: meta.articleId,
    title: meta.title,
    slug: meta.slug,
    charCount: body.replace(/\s+/g, '').length,
    shingles,
    headings
  };
});

// Historical framework heading benchmark (aggregate common legacy section templates)
const legacyFrameworkPatterns = [
  '一、核心结论与适用边界',
  '梯子库建档准则',
  '知识馆书架',
  'Metro Line',
  '四分表模板',
  '免责声明与技术馆跋文'
];

const totalCount = newArticles.length;
const batchStartMap = { 20: 0, 40: 20, 60: 40, 80: 60, 130: 80, 180: 130, 200: 180 };
const batchTagMap = { 20: 'task03a', 40: 'task03b', 60: 'task03c', 80: 'task03d', 130: 'task03e', 180: 'task03f', 200: 'task03g' };
const batchStartIdx = batchStartMap[totalCount] ?? Math.max(0, totalCount - 20);
const batchTag = batchTagMap[totalCount] || `batch-${totalCount}`;

const results = [];
let allPassed = true;

for (let artIdx = 0; artIdx < newArticles.length; artIdx++) {
  const art = newArticles[artIdx];
  let maxHistOverlap = 0;
  let worstHistDoc = null;
  const projectMax = new Map();

  for (const hd of historicalDocs) {
    let hits = 0;
    for (const s of art.shingles) {
      if (hd.shingles.has(s)) hits++;
    }
    const overlapPct = art.shingles.size > 0 ? (hits / art.shingles.size) * 100 : 0;
    if (overlapPct > maxHistOverlap) {
      maxHistOverlap = overlapPct;
      worstHistDoc = hd.docId;
    }
    const prevProjMax = projectMax.get(hd.projectName) ?? 0;
    if (overlapPct > prevProjMax) projectMax.set(hd.projectName, overlapPct);
  }

  let maxSiblingOverlap = 0;
  let worstSiblingId = null;
  let maxIntraBatchOverlap = 0;
  let worstIntraBatchId = null;
  let maxPriorBatchesOverlap = 0;
  let worstPriorBatchId = null;
  const inCurrentBatch = artIdx >= batchStartIdx;

  for (let otherIdx = 0; otherIdx < newArticles.length; otherIdx++) {
    if (otherIdx === artIdx) continue;
    const other = newArticles[otherIdx];
    let hits = 0;
    for (const s of art.shingles) {
      if (other.shingles.has(s)) hits++;
    }
    const pct = art.shingles.size > 0 ? (hits / art.shingles.size) * 100 : 0;
    if (pct > maxSiblingOverlap) {
      maxSiblingOverlap = pct;
      worstSiblingId = other.articleId;
    }
    if (inCurrentBatch && otherIdx >= batchStartIdx) {
      if (pct > maxIntraBatchOverlap) {
        maxIntraBatchOverlap = pct;
        worstIntraBatchId = other.articleId;
      }
    }
    if (inCurrentBatch && otherIdx < batchStartIdx) {
      if (pct > maxPriorBatchesOverlap) {
        maxPriorBatchesOverlap = pct;
        worstPriorBatchId = other.articleId;
      }
    }
  }

  const matchedLegacyHeadings = art.headings.filter((h) =>
    legacyFrameworkPatterns.some((p) => h.includes(p))
  ).length;
  const frameworkOverlapPct = art.headings.length > 0 ? (matchedLegacyHeadings / art.headings.length) * 100 : 0;

  const passHist = maxHistOverlap <= 10.0;
  const passSibling = maxSiblingOverlap <= 10.0;
  const passFramework = frameworkOverlapPct <= 5.0;
  const pass = passHist && passSibling && passFramework;
  if (!pass) allPassed = false;

  results.push({
    articleId: art.articleId,
    title: art.title,
    charCount: art.charCount,
    shingleCount: art.shingles.size,
    headingCount: art.headings.length,
    frameworkOverlapPct: Number(frameworkOverlapPct.toFixed(2)),
    maxHistOverlapPct: Number(maxHistOverlap.toFixed(2)),
    worstHistDoc,
    maxSiblingOverlapPct: Number(maxSiblingOverlap.toFixed(2)),
    worstSiblingId,
    maxIntraBatchOverlapPct: inCurrentBatch ? Number(maxIntraBatchOverlap.toFixed(2)) : null,
    worstIntraBatchId: inCurrentBatch ? worstIntraBatchId : null,
    maxPriorBatchesOverlapPct: inCurrentBatch && batchStartIdx > 0 ? Number(maxPriorBatchesOverlap.toFixed(2)) : null,
    worstPriorBatchId: inCurrentBatch && batchStartIdx > 0 ? worstPriorBatchId : null,
    pass
  });

  const statusTag = pass ? '[PASS]' : '[FAIL]';
  const batchDetail = inCurrentBatch && batchStartIdx > 0
    ? ` | intraBatch=${maxIntraBatchOverlap.toFixed(2)}%(${worstIntraBatchId}) | vsPrior=${maxPriorBatchesOverlap.toFixed(2)}%(${worstPriorBatchId})`
    : '';
  console.log(
    `${statusTag} ${art.articleId} | chars=${art.charCount} | fw=${frameworkOverlapPct.toFixed(2)}% | maxHist=${maxHistOverlap.toFixed(2)}% (${worstHistDoc}) | maxSib=${maxSiblingOverlap.toFixed(2)}% (${worstSiblingId})${batchDetail}`
  );
}

const batchSlice = results.slice(batchStartIdx);

const reportJson = {
  auditedAt: new Date().toISOString(),
  batchTag: batchTag.toUpperCase(),
  historicalProjectsScanned: histProjects.length,
  historicalDocsCompared: historicalDocs.length,
  publishedArticlesChecked: results.length,
  currentBatchArticlesChecked: batchSlice.length,
  thresholds: {
    frameworkMaxPct: 5.0,
    historicalBodyMaxPct: 10.0,
    intraSiteSiblingMaxPct: 10.0,
    shingleSizeCjkNorm: 8
  },
  maxObservedHistOverlapPct: Math.max(...results.map((r) => r.maxHistOverlapPct)),
  maxObservedSiblingOverlapPct: Math.max(...results.map((r) => r.maxSiblingOverlapPct)),
  maxObservedFrameworkOverlapPct: Math.max(...results.map((r) => r.frameworkOverlapPct)),
  currentBatchMaxHistOverlapPct: Math.max(...batchSlice.map((r) => r.maxHistOverlapPct)),
  currentBatchMaxSiblingOverlapPct: Math.max(...batchSlice.map((r) => r.maxSiblingOverlapPct)),
  currentBatchMaxIntraOverlapPct: Math.max(...batchSlice.map((r) => r.maxIntraBatchOverlapPct ?? 0)),
  currentBatchMaxVsPriorOverlapPct: Math.max(...batchSlice.map((r) => r.maxPriorBatchesOverlapPct ?? 0)),
  currentBatchMaxFrameworkOverlapPct: Math.max(...batchSlice.map((r) => r.frameworkOverlapPct)),
  allPassed,
  results
};

fs.writeFileSync(
  path.join(rootDir, 'planning', `${batchTag}-originality-report.json`),
  JSON.stringify(reportJson, null, 2),
  'utf8'
);

const mdLines = [
  `# ${batchTag.toUpperCase()}：跨 30 站原创度与全站互重实测报告（共 ${results.length} 篇）`,
  '',
  `- **检测时间**：${reportJson.auditedAt}`,
  `- **比对基线**：历史 **${histProjects.length}** 个博客项目，共提取 **${historicalDocs.length}** 个历史正文切片文档（纯只读访问）`,
  `- **查重算法**：连续 8 字符规范化滑动窗口（剔除标签/URL/标点/代码块）单篇最高包含率（Containment Overlap）`,
  `- **门禁阈值**：模型框架重合度 \`<= 5.0%\`、跨 30 站最高正文重合度 \`<= 10.0%\`、站内互重（含同批内部及跨批） \`<= 10.0%\``,
  `- **全量结论 (${results.length} 篇)**：${allPassed ? `**${results.length}/${results.length} 全部通过**` : '**存在未通过项，须整改后重测**'}（全库跨30站最高 **${reportJson.maxObservedHistOverlapPct}%**、站内全量最高互重 **${reportJson.maxObservedSiblingOverlapPct}%**、框架 **${reportJson.maxObservedFrameworkOverlapPct}%**）`,
  `- **本批三维度统计 (${batchSlice[0]?.articleId}..${batchSlice[batchSlice.length - 1]?.articleId})**：① 本批内部互重最高 **${reportJson.currentBatchMaxIntraOverlapPct}%**；② 本批 vs 前序批次互重最高 **${reportJson.currentBatchMaxVsPriorOverlapPct}%**；③ 本批跨 30 站最高 **${reportJson.currentBatchMaxHistOverlapPct}%**；框架 **${reportJson.currentBatchMaxFrameworkOverlapPct}%**`,
  '',
  '| 编号 | 标题 | 字数 | 框架重合 | 跨30站最高重合 | 最高命中历史切片 | 本批内部最高互重 | 本批vs此前最高互重 | 全站最高互重 | 状态 |',
  '|---|---|---:|---:|---:|---|---:|---:|---:|---|'
];
for (const r of results) {
  const intra = r.maxIntraBatchOverlapPct !== null ? `${r.maxIntraBatchOverlapPct}% (${r.worstIntraBatchId})` : '-';
  const prior = r.maxPriorBatchesOverlapPct !== null ? `${r.maxPriorBatchesOverlapPct}% (${r.worstPriorBatchId})` : '-';
  mdLines.push(
    `| ${r.articleId} | ${r.title} | ${r.charCount} | ${r.frameworkOverlapPct}% | ${r.maxHistOverlapPct}% | \`${r.worstHistDoc}\` | ${intra} | ${prior} | ${r.maxSiblingOverlapPct}% (${r.worstSiblingId}) | ${r.pass ? 'PASS' : 'FAIL'} |`
  );
}
fs.writeFileSync(path.join(rootDir, 'planning', `${batchTag}-originality-report.md`), mdLines.join('\n'), 'utf8');

console.log(`verify-originality: ${results.filter((r) => r.pass).length}/${results.length} passed (historicalDocs=${historicalDocs.length}).`);
if (!allPassed) process.exit(1);
