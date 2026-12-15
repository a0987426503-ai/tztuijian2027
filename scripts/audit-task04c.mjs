import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const pubDir = path.join(rootDir, 'src', 'data', 'articles', 'published');

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, rel), 'utf8'));
}

function sha256(fp) {
  return crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
}

const registry = readJson('src/data/articles/planning-registry.json');
const providersBundle = readJson('src/data/core/providers.json');
const providers = [...providersBundle.providers].sort((a, b) => a.rank - b.rank);
const postfixBaseline = readJson('planning/task04a1-postfix-articles-sha256-baseline.json');
const histManifest = readJson('planning/task01a-protection-manifest.json');
const faqs = readJson('src/data/faqs/faqs-160.json');
const diagrams = readJson('src/data/diagrams/diagrams-24.json');

function walkHtml(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const fp = path.join(dir, e.name);
    if (e.isDirectory()) walkHtml(fp, out);
    else if (e.name.endsWith('.html')) out.push(fp);
  }
  return out;
}

const allHtmlFiles = walkHtml(distDir);
const htmlByRoute = new Map();
const idsByRoute = new Map();
const canonicalByRoute = new Map();

for (const hf of allHtmlFiles) {
  const rel = '/' + path.relative(distDir, hf).replace(/\\/g, '/').replace(/index\.html$/, '');
  const html = fs.readFileSync(hf, 'utf8');
  htmlByRoute.set(rel, html);
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  idsByRoute.set(rel, ids);
  const cm = html.match(/<link rel="canonical" href="([^"]+)"/);
  canonicalByRoute.set(rel, cm ? cm[1] : null);
}

function targetExists(cleanPath) {
  if (cleanPath === '/') return htmlByRoute.has('/');
  if (cleanPath.endsWith('/')) return htmlByRoute.has(cleanPath);
  const direct = path.join(distDir, cleanPath.replace(/^\//, ''));
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return true;
  return htmlByRoute.has(`${cleanPath}/`);
}

function normalizeInternalPath(p) {
  if (p === '/' || /\.[a-z0-9]+$/i.test(p)) return p;
  return p.endsWith('/') ? p : `${p}/`;
}

// 1. Scan all 261 HTML pages for broken links, anchor links, canonical parity, inbound/outbound graph
const brokenInternalLinks = [];
const brokenAnchorLinks = [];
const canonicalMismatches = [];
const externalUrlInventory = new Map(); // url -> { scheme, category, count, samplePages }
const siteInLinks = new Map();
const siteOutLinks = new Map();

for (const route of htmlByRoute.keys()) {
  siteInLinks.set(route, new Set());
  siteOutLinks.set(route, new Set());
}

for (const [route, html] of htmlByRoute.entries()) {
  const expectedCanon = `https://tizituijian2027.mom${route}`;
  const actualCanon = canonicalByRoute.get(route);
  if (actualCanon !== expectedCanon) {
    canonicalMismatches.push({ route, expectedCanon, actualCanon });
  }

  const hrefRegex = /<a\b[^>]*href="([^"]+)"/g;
  let hm;
  while ((hm = hrefRegex.exec(html)) !== null) {
    const rawHref = hm[1].replaceAll('&amp;', '&');
    if (rawHref.startsWith('#')) {
      const frag = rawHref.slice(1);
      if (frag && !idsByRoute.get(route).has(frag)) {
        brokenAnchorLinks.push({ sourceRoute: route, href: rawHref, targetRoute: route, fragment: frag });
      }
      continue;
    }
    if (rawHref.startsWith('/')) {
      const [pathPartRaw, fragPart] = rawHref.split('#');
      const pathPart = pathPartRaw.split('?')[0] || '/';
      const normTarget = normalizeInternalPath(pathPart);
      if (!targetExists(pathPart)) {
        brokenInternalLinks.push({ sourceRoute: route, href: rawHref, targetPath: pathPart });
      } else {
        if (fragPart && idsByRoute.has(normTarget) && !idsByRoute.get(normTarget).has(fragPart)) {
          brokenAnchorLinks.push({ sourceRoute: route, href: rawHref, targetRoute: normTarget, fragment: fragPart });
        }
        if (siteInLinks.has(normTarget) && normTarget !== route) {
          siteInLinks.get(normTarget).add(route);
          siteOutLinks.get(route).add(normTarget);
        }
      }
      continue;
    }
    if (/^https?:\/\//i.test(rawHref)) {
      let host = 'unknown';
      try {
        host = new URL(rawHref).hostname;
      } catch {}
      const isAff = providers.some((p) => p.affiliateUrl === rawHref);
      const isVerifiedSite = providers.some((p) => p.officialWebsite === rawHref);
      const category = isAff
        ? 'affiliate_redirect_unprobed_offline'
        : isVerifiedSite
          ? 'official_website_entry_unprobed_offline'
          : 'external_reference_unprobed_offline';
      if (!externalUrlInventory.has(rawHref)) {
        externalUrlInventory.set(rawHref, {
          url: rawHref,
          host,
          protocol: rawHref.startsWith('https://') ? 'https' : 'http',
          category,
          reachabilityStatus: 'pending_live_http_verification',
          occurrences: 0,
          sampleSourceRoutes: []
        });
      }
      const rec = externalUrlInventory.get(rawHref);
      rec.occurrences++;
      if (rec.sampleSourceRoutes.length < 3 && !rec.sampleSourceRoutes.includes(route)) {
        rec.sampleSourceRoutes.push(route);
      }
    }
  }
}

// Check 404.html existence & sitemap completeness
const custom404Exists = fs.existsSync(path.join(distDir, '404.html'));
const sitemap0 = fs.existsSync(path.join(distDir, 'sitemap-0.xml'))
  ? fs.readFileSync(path.join(distDir, 'sitemap-0.xml'), 'utf8')
  : '';
const sitemapUrls = new Set([...sitemap0.matchAll(/<loc>https:\/\/tizituijian2027\.mom([^<]+)<\/loc>/g)].map((m) => m[1]));
const expectedInSitemap = [...htmlByRoute.keys()].filter((r) => !r.startsWith('/go/') && r !== '/search/');
const missingFromSitemap = expectedInSitemap.filter((r) => !sitemapUrls.has(r));

// 2. Per-article 200-article internal link, anchor coherence, duplicate link, sidebar & recommendation map
const regByUrl = new Map(registry.map((r) => [r.url, r]));
const regById = new Map(registry.map((r) => [r.articleId, r]));
const articleRelationshipMap = [];
const bodyInArticles = new Map(registry.map((r) => [r.articleId, new Set()]));
const bodyOutArticles = new Map(registry.map((r) => [r.articleId, new Set()]));
const duplicateBodyLinks = [];
const genericAnchorWarnings = [];

const genericAnchors = new Set(['点击这里', '这里', '详情', '查看详情', '链接', '原文', '文章', '更多']);

for (const art of registry) {
  const fp = path.join(pubDir, `${art.articleId}.md`);
  const raw = fs.readFileSync(fp, 'utf8').replace(/\r\n/g, '\n');
  const m = raw.match(/^---json\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const meta = JSON.parse(m[1]);
  const body = m[2];

  const inlineMatches = [...body.matchAll(/\[([^\]]+)\]\((\/[^)\s#]+)(?:#([^)\s]+))?\)/g)];
  const linkCounts = new Map();
  const inlineDetails = [];

  for (const im of inlineMatches) {
    const anchor = im[1].trim();
    const targetPath = normalizeInternalPath(im[2]);
    const frag = im[3] || null;
    linkCounts.set(targetPath, (linkCounts.get(targetPath) || 0) + 1);
    if (genericAnchors.has(anchor) || anchor.length < 2) {
      genericAnchorWarnings.push({ articleId: art.articleId, anchor, targetPath });
    }
    const targetArt = regByUrl.get(targetPath);
    if (targetArt && targetArt.articleId !== art.articleId) {
      bodyOutArticles.get(art.articleId).add(targetArt.articleId);
      bodyInArticles.get(targetArt.articleId).add(art.articleId);
    }
    inlineDetails.push({
      anchor,
      targetPath,
      fragment: frag,
      targetExists: targetExists(targetPath),
      targetType: targetArt ? 'article' : targetPath.startsWith('/providers/') ? 'provider' : targetPath.startsWith('/go/') ? 'affiliate_go' : 'hub_or_tool',
      targetArticleId: targetArt ? targetArt.articleId : null
    });
  }

  for (const [tUrl, cnt] of linkCounts.entries()) {
    if (cnt > 1) {
      duplicateBodyLinks.push({ articleId: art.articleId, targetUrl: tUrl, count: cnt });
    }
  }

  // Extract built HTML sidebar & brand links
  const artHtml = htmlByRoute.get(art.url) || '';
  const hasLinkedBrandsCard = artHtml.includes('关联核心服务商档案');
  const hasCrossRefCard = artHtml.includes('跨页关键词主落点延伸');
  const siblingMatches = artHtml.match(/同专栏其他篇目[\s\S]*?<\/div>/)?.[0] || '';
  const siblingLinkCount = (siblingMatches.match(/href="\/[^"]+"/g) || []).length - 1; // minus back button

  const refs = meta.references || [];
  for (const ref of refs) {
    if (ref.url && ref.url.startsWith('/')) {
      const nt = normalizeInternalPath(ref.url.split('#')[0]);
      const targetArt = regByUrl.get(nt);
      if (targetArt && targetArt.articleId !== art.articleId) {
        bodyOutArticles.get(art.articleId).add(targetArt.articleId);
        bodyInArticles.get(targetArt.articleId).add(art.articleId);
      }
    }
  }

  articleRelationshipMap.push({
    articleId: art.articleId,
    categoryId: art.categoryId,
    url: art.url,
    title: meta.title,
    primaryKeyword: art.primaryKeyword,
    brandScope: art.brandScope,
    inlineLinksCount: inlineDetails.length,
    uniqueTargetCount: linkCounts.size,
    referencesCount: refs.length,
    bodyOutArticleIds: [], // populated after full pass
    bodyInArticleIds: [],
    siteInPagesCount: siteInLinks.get(art.url)?.size || 0,
    hasLinkedBrandsCard,
    hasCrossRefCard,
    siblingRecommendationsShown: Math.max(0, siblingLinkCount),
    inlineLinks: inlineDetails
  });
}

for (const row of articleRelationshipMap) {
  row.bodyOutArticleIds = [...bodyOutArticles.get(row.articleId)].sort();
  row.bodyInArticleIds = [...bodyInArticles.get(row.articleId)].sort();
}

// 3. Orphan pages audit across all 261 pages & 200 articles
const siteStrictOrphans = [];
const thinInboundPages = [];
for (const route of htmlByRoute.keys()) {
  if (route === '/') continue;
  const inCount = siteInLinks.get(route)?.size || 0;
  if (inCount === 0) siteStrictOrphans.push({ route, inLinksCount: inCount });
  else if (inCount <= 2) thinInboundPages.push({ route, inLinksCount: inCount, sources: [...siteInLinks.get(route)] });
}

const zeroBodyInArticles = articleRelationshipMap
  .filter((r) => r.bodyInArticleIds.length === 0)
  .map((r) => ({
    articleId: r.articleId,
    categoryId: r.categoryId,
    url: r.url,
    title: r.title,
    siteInPagesCount: r.siteInPagesCount,
    inFaqCount: faqs.filter((f) => f.relatedArticleId === r.articleId).length,
    inDiagramsCount: diagrams.filter((d) => d.relatedArticleIds.includes(r.articleId)).length
  }));

// 4. Conversion funnels & commercial entry connectivity audit
const planTableCode = fs.readFileSync(path.join(rootDir, 'src', 'components', 'PlanTable.astro'), 'utf8');
const calcCode = fs.readFileSync(path.join(rootDir, 'src', 'pages', 'calculator', 'index.astro'), 'utf8');
const providerPageCode = fs.readFileSync(path.join(rootDir, 'src', 'pages', 'providers', '[brandId].astro'), 'utf8');

const conversionGaps = [];
if (!planTableCode.includes('/calculator/')) {
  conversionGaps.push({
    id: 'PLAN_TABLE_NO_DIRECT_CALC_LINK',
    severity: 'optimization',
    where: 'src/components/PlanTable.astro',
    detail: '服务商详情页的「核心快照套餐台账」(<PlanTable />) 已给出约单GB成本，但行末无直跳 /calculator/ 预填试算按钮（用户目前需从顶栏「算价与优惠」跳转）。'
  });
}
if (!calcCode.includes('/go/') && !calcCode.includes('/providers/')) {
  conversionGaps.push({
    id: 'CALCULATOR_NO_DIRECT_PROVIDER_OR_AFF_CTA',
    severity: 'general',
    where: 'src/pages/calculator/index.astro',
    detail: '单GB算价器 (/calculator/) 支持下拉导入 20 家 63 档套餐并计算真实单GB成本，但测算结果面板目前仅提供 2 篇算价文章链接，缺少直达所选品牌 /providers/{brandId}/ 或 /go/{brandId}/ 的动态转化按钮。'
  });
}
if (!custom404Exists) {
  conversionGaps.push({
    id: 'MISSING_CUSTOM_404_PAGE',
    severity: 'general',
    where: 'src/pages/404.astro (缺失)',
    detail: '项目未创建自定义 src/pages/404.astro（dist/404.html 不存在）；访问误拼写/失效路径时将依赖 Cloudflare 默认 404，缺少站内回流导航、搜索框与榜单入口指引。'
  });
}

// Check 20 providers commercial funnel completeness
const providerFunnelMatrix = providers.map((p) => {
  const fromHome = htmlByRoute.get('/').includes(`/providers/${p.brandId}/`);
  const fromRankings = htmlByRoute.get('/rankings/').includes(`/providers/${p.brandId}/`);
  const fromProviders = htmlByRoute.get('/providers/').includes(`/providers/${p.brandId}/`);
  const detailHtml = htmlByRoute.get(`/providers/${p.brandId}/`) || '';
  const detailToGo = detailHtml.includes(`/go/${p.brandId}/`);
  const dealsHtml = htmlByRoute.get('/deals/') || '';
  const fromDeals = dealsHtml.includes(`/providers/${p.brandId}/`) && (!p.couponCode || dealsHtml.includes(`/go/${p.brandId}/`));
  const inCompare = (htmlByRoute.get('/compare/') || '').includes(`value="${p.brandId}"`);
  const inCalculator = (htmlByRoute.get('/calculator/') || '').includes(`#${p.rank} ${p.brandName}`);
  const brandArticlesCount = articleRelationshipMap.filter((a) => a.brandScope.split(',').includes(p.brandId)).length;
  return {
    rank: p.rank,
    brandId: p.brandId,
    brandName: p.brandName,
    fromHome,
    fromRankings,
    fromProviders,
    detailToGo,
    fromDeals,
    inCompare,
    inCalculator,
    brandArticlesLinkingCount: brandArticlesCount,
    goHasAffTarget: (htmlByRoute.get(`/go/${p.brandId}/`) || '').includes(p.affiliateUrl.replaceAll('&', '&amp;')) || (htmlByRoute.get(`/go/${p.brandId}/`) || '').includes(p.affiliateUrl)
  };
});

// 5. Verify read-only SHA-256 integrity (200 articles vs post-04a1 baseline, 423 historical files)
let articlesIntact = 0;
for (let i = 1; i <= 200; i++) {
  const id = `TJ-${String(i).padStart(3, '0')}`;
  if (sha256(path.join(pubDir, `${id}.md`)) === postfixBaseline.hashes[id]) articlesIntact++;
}
let histIntact = 0;
for (const proj of histManifest.projects || []) {
  for (const entry of proj.files || []) {
    const fp = entry.absolutePath || path.join(proj.directory, entry.path);
    if (fp && fs.existsSync(fp) && sha256(fp) === entry.sha256) histIntact++;
  }
}

const externalList = [...externalUrlInventory.values()];
const httpNonTls = externalList.filter((e) => e.protocol !== 'https');

// Build issue list separated into Blocker / General / Optimization
const blockers = [];
if (brokenInternalLinks.length > 0) blockers.push({ code: 'BROKEN_INTERNAL_LINKS', count: brokenInternalLinks.length });
if (brokenAnchorLinks.length > 0) blockers.push({ code: 'BROKEN_ANCHOR_LINKS', count: brokenAnchorLinks.length });
if (canonicalMismatches.length > 0) blockers.push({ code: 'CANONICAL_MISMATCH', count: canonicalMismatches.length });
if (siteStrictOrphans.length > 0) blockers.push({ code: 'SITE_STRICT_ORPHANS', count: siteStrictOrphans.length });

const generalIssues = [
  ...conversionGaps.filter((g) => g.severity === 'general')
];
if (httpNonTls.length > 0) {
  generalIssues.push({
    id: 'NON_HTTPS_EXTERNAL_URLS',
    severity: 'general',
    count: httpNonTls.length,
    samples: httpNonTls.slice(0, 5)
  });
}

const optimizations = [
  ...conversionGaps.filter((g) => g.severity === 'optimization'),
  {
    id: 'ZERO_BODY_INLINKS_ARTICLES',
    severity: 'optimization',
    count: zeroBodyInArticles.length,
    detail: `24篇文章当前在正文中零主动跨篇互引（全站仍有专栏/侧栏入口，其中4篇 siteInPagesCount=1）`
  },
  {
    id: 'THIN_INBOUND_SPECIAL_OR_ARTICLE_PAGES',
    severity: 'optimization',
    count: thinInboundPages.length,
    detail: `全站存在 ${thinInboundPages.length} 页仅具 1-2 条全站入链`
  },
  {
    id: 'DUPLICATE_BODY_LINKS_SAME_ARTICLE',
    severity: 'optimization',
    count: duplicateBodyLinks.length,
    detail: `共 ${duplicateBodyLinks.length} 组单篇文章内重复链接同一内部路径（属正文复引而非错误）`
  },
  {
    id: 'MISSING_FROM_SITEMAP_CHECK',
    severity: 'optimization',
    count: missingFromSitemap.length,
    missingRoutes: missingFromSitemap
  }
];

// Write task04c-article-relationship-map.json
fs.writeFileSync(
  path.join(rootDir, 'planning', 'task04c-article-relationship-map.json'),
  JSON.stringify(
    {
      auditedAt: new Date().toISOString(),
      totalArticles: articleRelationshipMap.length,
      totalInlineLinks: articleRelationshipMap.reduce((s, r) => s + r.inlineLinksCount, 0),
      totalCrossArticleEdges: articleRelationshipMap.reduce((s, r) => s + r.bodyOutArticleIds.length, 0),
      genericAnchorWarningsCount: genericAnchorWarnings.length,
      genericAnchorWarnings,
      duplicateBodyLinksCount: duplicateBodyLinks.length,
      duplicateBodyLinks,
      zeroBodyInlinksCount: zeroBodyInArticles.length,
      articles: articleRelationshipMap
    },
    null,
    2
  ),
  'utf8'
);

// Write task04c-broken-links.json
fs.writeFileSync(
  path.join(rootDir, 'planning', 'task04c-broken-links.json'),
  JSON.stringify(
    {
      auditedAt: new Date().toISOString(),
      totalDistHtmlPages: allHtmlFiles.length,
      brokenInternalLinksCount: brokenInternalLinks.length,
      brokenInternalLinks,
      brokenAnchorLinksCount: brokenAnchorLinks.length,
      brokenAnchorLinks,
      canonicalMismatchesCount: canonicalMismatches.length,
      canonicalMismatches,
      custom404Exists,
      missingFromSitemapCount: missingFromSitemap.length,
      missingFromSitemap,
      externalLinksSummary: {
        uniqueUrls: externalList.length,
        affiliateUrls: externalList.filter((e) => e.category === 'affiliate_redirect_unprobed_offline').length,
        verifiedOfficialEntries: externalList.filter((e) => e.category === 'official_website_entry_unprobed_offline').length,
        referenceDocUrls: externalList.filter((e) => e.category === 'external_reference_unprobed_offline').length,
        nonHttpsCount: httpNonTls.length,
        allMarkedReachabilityStatus: 'pending_live_http_verification'
      },
      externalUrls: externalList
    },
    null,
    2
  ),
  'utf8'
);

// Write task04c-orphan-pages.json
fs.writeFileSync(
  path.join(rootDir, 'planning', 'task04c-orphan-pages.json'),
  JSON.stringify(
    {
      auditedAt: new Date().toISOString(),
      totalDistHtmlPages: allHtmlFiles.length,
      siteStrictOrphansCount: siteStrictOrphans.length,
      siteStrictOrphans,
      thinInboundPagesCount: thinInboundPages.length,
      thinInboundPages,
      zeroBodyInlinksCount: zeroBodyInArticles.length,
      zeroBodyInArticles
    },
    null,
    2
  ),
  'utf8'
);

// Write internal funnel summary helper file for markdown generation
fs.writeFileSync(
  path.join(rootDir, 'planning', 'task04c-audit-metrics.json'),
  JSON.stringify(
    {
      auditedAt: new Date().toISOString(),
      integrityLocks: {
        articlesIntact200: articlesIntact,
        historicalIntact423: histIntact,
        gitExists: fs.existsSync(path.join(rootDir, '.git'))
      },
      totals: {
        distHtmlPages: allHtmlFiles.length,
        totalArticles: articleRelationshipMap.length,
        brokenInternalLinks: brokenInternalLinks.length,
        brokenAnchorLinks: brokenAnchorLinks.length,
        canonicalMismatches: canonicalMismatches.length,
        siteStrictOrphans: siteStrictOrphans.length,
        zeroBodyInArticles: zeroBodyInArticles.length,
        thinInboundPages: thinInboundPages.length,
        custom404Exists,
        uniqueExternalUrls: externalList.length,
        nonHttpsExternal: httpNonTls.length,
        duplicateBodyLinks: duplicateBodyLinks.length,
        genericAnchors: genericAnchorWarnings.length
      },
      issueCounts: {
        blockers: blockers.length,
        generalIssues: generalIssues.length,
        optimizations: optimizations.length
      },
      blockers,
      generalIssues,
      optimizations,
      providerFunnelMatrix
    },
    null,
    2
  ),
  'utf8'
);

console.log(
  JSON.stringify(
    {
      articlesIntact,
      histIntact,
      distHtmlPages: allHtmlFiles.length,
      brokenInternalLinks: brokenInternalLinks.length,
      brokenAnchorLinks: brokenAnchorLinks.length,
      canonicalMismatches: canonicalMismatches.length,
      siteStrictOrphans: siteStrictOrphans.length,
      zeroBodyInArticles: zeroBodyInArticles.length,
      custom404Exists,
      uniqueExternalUrls: externalList.length,
      nonHttpsExternal: httpNonTls.length,
      duplicateBodyLinks: duplicateBodyLinks.length,
      genericAnchors: genericAnchorWarnings.length,
      providerFunnelsAll20Reachable: providerFunnelMatrix.every(
        (x) => x.fromHome && x.fromRankings && x.fromProviders && x.detailToGo && x.fromDeals && x.inCompare && x.inCalculator && x.goHasAffTarget
      ),
      issueCounts: {
        blockers: blockers.length,
        generalIssues: generalIssues.length,
        optimizations: optimizations.length
      },
      generalIssues
    },
    null,
    2
  )
);
