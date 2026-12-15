import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const pubDir = path.join(rootDir, 'src', 'data', 'articles', 'published');
const distDir = path.join(rootDir, 'dist');

const registry = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'articles', 'planning-registry.json'), 'utf8'));
const kwBundle = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'keywords', 'mapping-651.json'), 'utf8'));
const baseline = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task04a-articles-sha256-baseline.json'), 'utf8'));
const providersData = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'core', 'providers.json'), 'utf8'));
const providers = providersData.providers;
const hqPlansData = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'core', 'huanqiuti-12-plans.json'), 'utf8'));
const hqPlans = hqPlansData.tiers;
const syPlansData = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'core', 'shanyue-6-plans.json'), 'utf8'));
const syPlans = syPlansData.plans;
const origReport = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task03g-originality-report.json'), 'utf8'));

function stripMarkdownToPlainText(md) {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\|.*\|$/gm, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s*(\[![A-Z]+\]\s*)?/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const absPathRegex = /(?:(?<![a-zA-Z])[A-Za-z]:\\Users\\|(?<![a-zA-Z])[A-Za-z]:\/Users\/|(?<![a-zA-Z])[A-Za-z]:\\[^"'\s]+|(?<![a-zA-Z])[A-Za-z]:\/(?:Users|公司赞助|Windows|Program)[^"'\s]*|\/Users\/)/;

function walkHtml(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkHtml(full, out);
    else if (ent.name.endsWith('.html')) out.push(full);
  }
  return out;
}

function distTargetExists(urlPath) {
  if (!urlPath || !urlPath.startsWith('/')) return true;
  const clean = urlPath.split('#')[0].split('?')[0];
  if (clean === '/') return fs.existsSync(path.join(distDir, 'index.html'));
  const rel = clean.replace(/^\/|\/$/g, '');
  return fs.existsSync(path.join(distDir, rel, 'index.html')) || fs.existsSync(path.join(distDir, rel));
}

const blockers = [];
const generalIssues = [];
const optimizations = [];

// 1. Check SHA-256 zero modification across TJ-001..200
let shaIntact = 0;
const shaMismatches = [];
for (let i = 1; i <= 200; i++) {
  const id = `TJ-${String(i).padStart(3, '0')}`;
  const fp = path.join(pubDir, `${id}.md`);
  if (!fs.existsSync(fp)) {
    blockers.push({ id, code: 'MISSING_FILE', detail: `${id}.md 不存在` });
    continue;
  }
  const actual = crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
  if (actual === baseline.hashes[id]) shaIntact++;
  else {
    shaMismatches.push(id);
    blockers.push({ id, code: 'MODIFIED_ARTICLE', detail: `${id}.md 哈希变化` });
  }
}

// 2. Per-article content, metadata, structure & markdown audit across all 200 articles
const regMap = new Map(registry.map((r) => [r.articleId, r]));
const urlToId = new Map(registry.map((r) => [r.url, r.articleId]));
const titlesSeen = new Map();
const summariesSeen = new Map();
const slugsSeen = new Map();
const urlsSeen = new Map();
const primKwSeen = new Map();

const expectedPrefixByCat = {
  'CAT-01': '/decisions',
  'CAT-02': '/huanqiuti',
  'CAT-03': '/providers/guides',
  'CAT-04': '/clients',
  'CAT-05': '/diagnostics',
  'CAT-06': '/audits',
  'CAT-07': '/rights',
  'CAT-08': '/scenarios'
};

const articleAuditRows = [];
const bodyOutLinks = new Map(); // id -> Set(targetUrls)
const bodyInLinks = new Map();  // url -> Set(sourceIds)
for (const r of registry) {
  bodyOutLinks.set(r.articleId, new Set());
  bodyInLinks.set(r.url, new Set());
}

for (let i = 1; i <= 200; i++) {
  const id = `TJ-${String(i).padStart(3, '0')}`;
  const fp = path.join(pubDir, `${id}.md`);
  const plan = regMap.get(id);
  if (!fs.existsSync(fp) || !plan) continue;

  const raw = fs.readFileSync(fp, 'utf8');
  const norm = raw.replace(/\r\n/g, '\n');
  const m = norm.match(/^---json\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) {
    blockers.push({ id, code: 'BAD_FRONTMATTER', detail: '缺少规范 ---json ... --- 前置块' });
    continue;
  }
  let meta;
  try {
    meta = JSON.parse(m[1]);
  } catch (e) {
    blockers.push({ id, code: 'INVALID_JSON_META', detail: e.message });
    continue;
  }
  const body = m[2];
  const strippedChars = body.replace(/\s+/g, '').length;
  const plainChars = stripMarkdownToPlainText(body).length;

  // Duplicate checks
  if (titlesSeen.has(meta.title)) blockers.push({ id, code: 'DUP_TITLE', detail: `与 ${titlesSeen.get(meta.title)} 标题重复` });
  titlesSeen.set(meta.title, id);

  if (summariesSeen.has(meta.summary)) generalIssues.push({ id, code: 'DUP_SUMMARY', detail: `与 ${summariesSeen.get(meta.summary)} 摘要重复` });
  summariesSeen.set(meta.summary, id);

  if (slugsSeen.has(plan.slug)) blockers.push({ id, code: 'DUP_SLUG', detail: `Slug 与 ${slugsSeen.get(plan.slug)} 重复` });
  slugsSeen.set(plan.slug, id);

  if (urlsSeen.has(plan.url)) blockers.push({ id, code: 'DUP_URL', detail: `URL 与 ${urlsSeen.get(plan.url)} 重复` });
  urlsSeen.set(plan.url, id);

  if (primKwSeen.has(plan.primaryKeyword)) blockers.push({ id, code: 'DUP_PRIM_KW', detail: `主关键词与 ${primKwSeen.get(plan.primaryKeyword)} 重复` });
  primKwSeen.set(plan.primaryKeyword, id);

  // Category & prefix check
  if (expectedPrefixByCat[plan.categoryId] !== plan.routePrefix || !plan.url.startsWith(`${plan.routePrefix}/`)) {
    blockers.push({ id, code: 'ROUTE_CATEGORY_MISMATCH', detail: `categoryId=${plan.categoryId}, prefix=${plan.routePrefix}, url=${plan.url}` });
  }

  // Planning consistency checks
  if (meta.articleId !== plan.articleId || meta.slug !== plan.slug || meta.primaryKeyword !== plan.primaryKeyword) {
    blockers.push({ id, code: 'PLAN_BINDING_MISMATCH', detail: 'articleId / slug / primaryKeyword 与 planning-registry.json 不一致' });
  }
  if (JSON.stringify(meta.secondaryKeywords || []) !== JSON.stringify(plan.secondaryKeywords || [])) {
    blockers.push({ id, code: 'SEC_KW_MISMATCH', detail: 'secondaryKeywords 与 planning-registry.json 不一致' });
  }
  if (meta.title !== plan.title) {
    // Note: in TASK 03-A..G titles were evolved for uniqueness/anti-cloning per D6-D/01-E rules; record if differs from planning-registry
    optimizations.push({ id, code: 'TITLE_EVOLVED_FROM_REGISTRY', detail: `正文采用差异化标题「${meta.title}」（原规划名「${plan.title}」）` });
  }

  // Empty, truncated, anomalous chars, residual templates
  if (strippedChars < 1800 || plainChars < 1000) {
    blockers.push({ id, code: 'THIN_CONTENT', detail: `strippedChars=${strippedChars}, plainChars=${plainChars}` });
  }
  if (/\uFFFD|[\u200B-\u200F\uFEFF]/.test(norm)) {
    generalIssues.push({ id, code: 'ANOMALOUS_CHAR', detail: '存在替换符 U+FFFD 或零宽/BOM字符' });
  }
  if (/规划骨架|planned_architecture_ready_for_task03|TASK 03 后正式上线|TODO|TBD|Lorem ipsum/i.test(norm)) {
    blockers.push({ id, code: 'RESIDUAL_TEMPLATE', detail: '正文存在残留规划模板字样' });
  }
  if (/\$\$/.test(body) || absPathRegex.test(norm)) {
    blockers.push({ id, code: 'TEX_OR_PATH_LEAK', detail: '存在 $$ 或本机盘符绝对路径' });
  }

  // Markdown structure: H2/H3, code fence parity, tables, headings with unstripped bold
  const h2List = [...body.matchAll(/^##\s+(.+)$/gm)].map((x) => x[1].trim());
  const h3List = [...body.matchAll(/^###\s+(.+)$/gm)].map((x) => x[1].trim());
  if (h2List.length < 3) {
    generalIssues.push({ id, code: 'FEW_H2', detail: `仅含 ${h2List.length} 个 H2 标题` });
  }
  for (const h of [...h2List, ...h3List]) {
    if (/\*\*|`[^`]+`|\[[^\]]+\]\(/.test(h)) {
      generalIssues.push({ id, code: 'RAW_MD_IN_HEADING', detail: `标题含原始 Markdown 符号会在目录纯文本直出: "${h}"` });
    }
  }

  const fenceMatches = body.match(/^```/gm) || [];
  if (fenceMatches.length % 2 !== 0) {
    blockers.push({ id, code: 'UNCLOSED_CODE_FENCE', detail: `代码块围栏数量为奇数 (${fenceMatches.length})` });
  }
  const codeBlockCount = Math.floor(fenceMatches.length / 2);

  // Table check (outside code blocks)
  const bodyNoCode = body.replace(/```[\s\S]*?```/g, '');
  const lines = bodyNoCode.split('\n');
  let tableCount = 0;
  let inTable = false;
  let expectedCols = 0;
  for (let li = 0; li < lines.length; li++) {
    const l = lines[li].trim();
    if (/^\|.*\|$/.test(l)) {
      const cols = l.slice(1, -1).split('|').length;
      if (!inTable) {
        inTable = true;
        tableCount++;
        expectedCols = cols;
      } else if (cols !== expectedCols) {
        generalIssues.push({ id, code: 'TABLE_COL_MISMATCH', detail: `第 ${li + 1} 行表格列数为 ${cols}，表头为 ${expectedCols}` });
      }
      if (/<br/i.test(l)) {
        generalIssues.push({ id, code: 'BR_IN_TABLE', detail: `表格单元格内出现 <br>（渲染器已转义会显示源码字符）` });
      }
    } else {
      inTable = false;
      expectedCols = 0;
    }
  }

  // Inline links & references validation
  const inlineUrls = [...body.matchAll(/\[[^\]]+\]\((\/[^)\s#]+)/g)].map((x) => x[1]);
  const refUrls = (meta.references || []).map((r) => r.url).filter(Boolean);
  const allLocalUrls = [...inlineUrls, ...refUrls.filter((u) => u.startsWith('/'))];

  if (inlineUrls.length < 2) {
    generalIssues.push({ id, code: 'FEW_INLINE_LINKS', detail: `正文中内链仅 ${inlineUrls.length} 条 (<2)` });
  }
  if ((meta.references || []).length < 2) {
    generalIssues.push({ id, code: 'FEW_REFERENCES', detail: `参考资料仅 ${(meta.references || []).length} 条 (<2)` });
  }

  for (const u of allLocalUrls) {
    const cleanU = u.endsWith('/') || /\.[a-z0-9]+$/i.test(u) ? u : `${u}/`;
    if (!distTargetExists(cleanU)) {
      blockers.push({ id, code: 'BROKEN_ARTICLE_LINK', detail: `引用不存在内部地址: ${u}` });
    }
    if (urlToId.has(cleanU) && cleanU !== plan.url) {
      bodyOutLinks.get(id).add(cleanU);
      bodyInLinks.get(cleanU).add(id);
    }
  }

  // Dist HTML check for article
  const htmlPath = path.join(distDir, plan.url.replace(/^\/|\/$/g, ''), 'index.html');
  let htmlOk = false;
  if (!fs.existsSync(htmlPath)) {
    blockers.push({ id, code: 'MISSING_DIST_HTML', detail: `缺失编译文件 ${htmlPath}` });
  } else {
    const html = fs.readFileSync(htmlPath, 'utf8');
    if (!html.includes('已上线正文') || html.includes('规划骨架')) {
      blockers.push({ id, code: 'DIST_STILL_SKELETON', detail: `${plan.url} 仍为规划骨架或未上线正文` });
    } else if (!html.includes(`https://tizituijian2027.mom${plan.url}`)) {
      blockers.push({ id, code: 'CANONICAL_MISMATCH', detail: `Canonical 不匹配 ${plan.url}` });
    } else {
      htmlOk = true;
    }
  }

  articleAuditRows.push({
    articleId: id,
    batch: meta.batch,
    categoryId: plan.categoryId,
    url: plan.url,
    slug: plan.slug,
    title: meta.title,
    summaryLen: meta.summary?.length || 0,
    strippedChars,
    plainChars,
    h2Count: h2List.length,
    h3Count: h3List.length,
    tableCount,
    codeBlockCount,
    inlineLinkCount: inlineUrls.length,
    refCount: (meta.references || []).length,
    bodyOutArticleCount: bodyOutLinks.get(id).size,
    htmlOk
  });
}

// 3. Full dist/ HTML sitewide link graph & orphan check
const allHtmlFiles = walkHtml(distDir);
const siteInLinks = new Map();
for (const r of registry) siteInLinks.set(r.url, new Set());
const distBrokenLinks = [];

for (const hf of allHtmlFiles) {
  const rel = '/' + path.relative(distDir, hf).replace(/\\/g, '/').replace(/index\.html$/, '');
  const html = fs.readFileSync(hf, 'utf8');
  const hrefRegex = /href="(\/[^"#?]*)(?:[?#][^"]*)?"/g;
  let hm;
  while ((hm = hrefRegex.exec(html)) !== null) {
    const p = hm[1];
    if (!distTargetExists(p)) {
      distBrokenLinks.push(`${rel} -> ${p}`);
    }
    const cleanP = p.endsWith('/') || /\.[a-z0-9]+$/i.test(p) ? p : `${p}/`;
    if (siteInLinks.has(cleanP) && cleanP !== rel) {
      siteInLinks.get(cleanP).add(rel);
    }
  }
}

const siteOrphans = [];
const bodyOrphans = [];
for (const r of registry) {
  const sIn = siteInLinks.get(r.url)?.size || 0;
  const bIn = bodyInLinks.get(r.url)?.size || 0;
  if (sIn === 0) siteOrphans.push(r.articleId);
  if (bIn === 0) bodyOrphans.push({ articleId: r.articleId, url: r.url, title: r.title, siteInLinks: sIn });
}

if (distBrokenLinks.length > 0) {
  blockers.push({ id: 'SITE', code: 'DIST_BROKEN_LINKS', detail: distBrokenLinks.slice(0, 10).join('; ') });
}
if (siteOrphans.length > 0) {
  blockers.push({ id: 'SITE', code: 'SITE_ORPHANS', detail: `存在全站零入链页面: ${siteOrphans.join(',')}` });
}
for (const bo of bodyOrphans) {
  optimizations.push({
    id: bo.articleId,
    code: 'ZERO_BODY_INLINKS',
    detail: `${bo.articleId} (${bo.url}) 虽已被栏目目录与侧边栏链入 (siteInLinks=${bo.siteInLinks})，但尚无其他文章在正文/参考资料中主动引向该篇`
  });
}

// 4. Commercial rules & keyword checks
const hq = providers.find((p) => p.brandId === 'huanqiuti');
const sy = providers.find((p) => p.brandId === 'shanyue');
const other18 = providers.filter((p) => p.brandId !== 'huanqiuti' && p.brandId !== 'shanyue');
const commercialOk =
  providers.length === 20 &&
  providers.every((p, idx) => p.rank === idx + 1) &&
  hq?.rank === 1 &&
  hq?.isSpecialFeatured === true &&
  hqPlans.length === 12 &&
  sy?.rank === 7 &&
  sy?.isSpecialFeatured === false &&
  sy?.treatmentTier === 'standard' &&
  syPlans.length === 6 &&
  other18.length === 18 &&
  other18.every((p) => p.isSpecialFeatured === false && p.treatmentTier === 'standard');

if (!commercialOk) {
  blockers.push({ id: 'COMMERCIAL', code: 'COMMERCIAL_RULE_BREACH', detail: '20家机场排名或环球梯/闪跃待遇配置异常' });
}

// Re-check search-index.json matches 200 articles
const searchIdx = JSON.parse(fs.readFileSync(path.join(distDir, 'search-index.json'), 'utf8'));
const articleEntriesInSearch = (searchIdx.items || []).filter((x) => x.type === 'article');
if (articleEntriesInSearch.length !== 200) {
  generalIssues.push({ id: 'SEARCH_INDEX', code: 'SEARCH_INDEX_COUNT', detail: `search-index.json 文章数=${articleEntriesInSearch.length}` });
}

// Update bodyInLinks into rows & aggregate stats
const categoryCounts = {};
const routePrefixCounts = {};
let totalInlineLinks = 0;
let totalRefs = 0;
let totalBodyOutEdges = 0;
let totalPlainChars = 0;
let totalStrippedChars = 0;
let minPlainChars = Infinity;
let maxPlainChars = 0;
let minStrippedChars = Infinity;
let maxStrippedChars = 0;

for (const row of articleAuditRows) {
  row.bodyInArticleCount = bodyInLinks.get(row.url)?.size || 0;
  row.siteInPageCount = siteInLinks.get(row.url)?.size || 0;
  categoryCounts[row.categoryId] = (categoryCounts[row.categoryId] || 0) + 1;
  totalInlineLinks += row.inlineLinkCount;
  totalRefs += row.refCount;
  totalBodyOutEdges += row.bodyOutArticleCount;
  totalPlainChars += row.plainChars;
  totalStrippedChars += row.strippedChars;
  if (row.plainChars < minPlainChars) minPlainChars = row.plainChars;
  if (row.plainChars > maxPlainChars) maxPlainChars = row.plainChars;
  if (row.strippedChars < minStrippedChars) minStrippedChars = row.strippedChars;
  if (row.strippedChars > maxStrippedChars) maxStrippedChars = row.strippedChars;
}

for (const hf of allHtmlFiles) {
  const rel = '/' + path.relative(distDir, hf).replace(/\\/g, '/').replace(/index\.html$/, '');
  const seg = rel === '/' ? '/' : `/${rel.split('/').filter(Boolean)[0]}/`;
  routePrefixCounts[seg] = (routePrefixCounts[seg] || 0) + 1;
}

const homeHtml = fs.existsSync(path.join(distDir, 'index.html'))
  ? fs.readFileSync(path.join(distDir, 'index.html'), 'utf8')
  : '';
const headerMatch = homeHtml.match(/<header[\s\S]*?<\/header>/i);
const navHasForbiddenC1C6 = headerMatch ? /\bC[1-6]\b|\/category\//.test(headerMatch[0]) : false;

const summary = {
  auditedAt: new Date().toISOString(),
  totalArticles: articleAuditRows.length,
  sha256IntactCount: shaIntact,
  shaMismatches,
  distHtmlPageCount: allHtmlFiles.length,
  routePrefixCounts,
  categoryCounts,
  navHasForbiddenC1C6,
  distBrokenLinksCount: distBrokenLinks.length,
  siteOrphansCount: siteOrphans.length,
  bodyOrphansCount: bodyOrphans.length,
  bodyOrphans,
  linkGraphStats: {
    totalInlineLinks,
    totalRefs,
    totalBodyOutArticleEdges: totalBodyOutEdges,
    avgBodyOutPerArticle: Number((totalBodyOutEdges / articleAuditRows.length).toFixed(2)),
    maxBodyOutArticle: Math.max(...articleAuditRows.map((r) => r.bodyOutArticleCount)),
    maxBodyInArticle: Math.max(...articleAuditRows.map((r) => r.bodyInArticleCount))
  },
  charStats: {
    totalStrippedChars,
    avgStrippedChars: Math.round(totalStrippedChars / articleAuditRows.length),
    minStrippedChars,
    maxStrippedChars,
    avgPlainChars: Math.round(totalPlainChars / articleAuditRows.length),
    minPlainChars,
    maxPlainChars
  },
  keywordsTotal: kwBundle.keywords651.length,
  commercialOk,
  originalityAllPassed: origReport.allPassed,
  originality200Stats: {
    maxHistOverlapPct: origReport.maxObservedHistOverlapPct,
    maxSiblingOverlapPct: origReport.maxObservedSiblingOverlapPct,
    maxFrameworkOverlapPct: origReport.maxObservedFrameworkOverlapPct
  },
  counts: {
    blockers: blockers.length,
    generalIssues: generalIssues.length,
    optimizations: optimizations.length
  },
  blockers,
  generalIssues,
  optimizations
};

fs.writeFileSync(
  path.join(rootDir, 'planning', 'task04a-content-defects.json'),
  JSON.stringify({ summary, articles: articleAuditRows }, null, 2),
  'utf8'
);

console.log(JSON.stringify({
  totalArticles: summary.totalArticles,
  sha256IntactCount: summary.sha256IntactCount,
  distHtmlPageCount: summary.distHtmlPageCount,
  distBrokenLinksCount: summary.distBrokenLinksCount,
  siteOrphansCount: summary.siteOrphansCount,
  bodyOrphansCount: summary.bodyOrphansCount,
  commercialOk: summary.commercialOk,
  originalityAllPassed: summary.originalityAllPassed,
  counts: summary.counts,
  blockers,
  generalIssues
}, null, 2));
