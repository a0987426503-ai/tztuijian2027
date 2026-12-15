import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, rel), 'utf8'));
}

function sha256(fp) {
  return crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
}

const providersBundle = readJson('src/data/core/providers.json');
const providers = [...providersBundle.providers].sort((a, b) => a.rank - b.rank);
const hq12 = readJson('src/data/core/huanqiuti-12-plans.json');
const sy6 = readJson('src/data/core/shanyue-6-plans.json');
const postfixBaseline = readJson('planning/task04a1-postfix-articles-sha256-baseline.json');
const histManifest = readJson('planning/task01a-protection-manifest.json');
const registry = readJson('src/data/articles/planning-registry.json');

// 1. Read built commercial HTML pages
const homeHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
const rankingsHtml = fs.readFileSync(path.join(distDir, 'rankings', 'index.html'), 'utf8');
const providersIndexHtml = fs.readFileSync(path.join(distDir, 'providers', 'index.html'), 'utf8');
const compareHtml = fs.readFileSync(path.join(distDir, 'compare', 'index.html'), 'utf8');
const calculatorHtml = fs.readFileSync(path.join(distDir, 'calculator', 'index.html'), 'utf8');
const dealsHtml = fs.readFileSync(path.join(distDir, 'deals', 'index.html'), 'utf8');
const disclaimerHtml = fs.readFileSync(path.join(distDir, 'disclaimer', 'index.html'), 'utf8');
const methodologyHtml = fs.readFileSync(path.join(distDir, 'methodology', 'index.html'), 'utf8');

// Extract homepage table rows
const homeTableMatch = homeHtml.match(/<table class="tj-table" id="tj-home-ranking-table">([\s\S]*?)<\/table>/);
const homeRows = homeTableMatch
  ? [...homeTableMatch[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].slice(1).map((m) => m[1])
  : [];

// Extract /compare/ embedded JSON
const cmpJsonMatch = compareHtml.match(/<script id="tj-compare-data" type="application\/json">([\s\S]*?)<\/script>/);
const cmpProviders = cmpJsonMatch ? JSON.parse(cmpJsonMatch[1]) : [];

// Extract /calculator/ option count
const calcOptions = [...calculatorHtml.matchAll(/<option value="(\{[^"]+\})">/g)].map((m) =>
  JSON.parse(m[1].replaceAll('&quot;', '"').replaceAll('&#34;', '"'))
);

const issues = {
  blockers: [],
  generalIssues: [],
  optimizations: []
};

// 2. Check Huanqiuti 12-tier HTML vs JSON field parity
const hqDetailHtml = fs.readFileSync(path.join(distDir, 'providers', 'huanqiuti', 'index.html'), 'utf8');
const hqFallbackAuditNoteMatches = [...hqDetailHtml.matchAll(/参考历史与截图记录/g)].length;
const hqHas99ConflictNoteInTable = /随行包\s*¥?86|¥86/.test(
  hqDetailHtml.match(/环球梯官网 12 档动态价位专项审计表[\s\S]*?<\/table>/)?.[0] || ''
);
const hqHas110ConflictInTable = /110\s*GB/i.test(
  hqDetailHtml.match(/环球梯官网 12 档动态价位专项审计表[\s\S]*?<\/table>/)?.[0] || ''
);

if (hqFallbackAuditNoteMatches === 12 && !hqHas99ConflictNoteInTable) {
  issues.generalIssues.push({
    id: 'HQ12_AUDIT_NOTE_FIELD_MISMATCH',
    severity: 'general',
    where: 'src/lib/schemas.ts & src/pages/providers/[brandId].astro#L119 vs src/data/core/huanqiuti-12-plans.json',
    detail:
      'huanqiuti-12-plans.json 各档位使用 conflictsAndPending、quotaDisplay 与 billingCycleDisplay 字段存储 ¥99 vs ¥86、¥19 120GB vs 110GB 等详核说明；但 HuanqiutiTierSchema 仅定义 auditNote?: string 而未保留 conflictsAndPending，且 [brandId].astro 读取 t.auditNote，导致 /providers/huanqiuti/ 12档表的「审计与核实说明」列全部12行均回退为通用文案「参考历史与截图记录」（注：下方未核实条目块仍显示了部分说明）。'
  });
}

// 3. Check 20 providers across all commercial pages
const crossPageMatrix = [];
const couponsWithCode = providers.filter((p) => Boolean(p.couponCode));
const couponsWithoutCode = providers.filter((p) => !p.couponCode);

for (let idx = 0; idx < providers.length; idx++) {
  const p = providers[idx];
  const detailPath = path.join(distDir, 'providers', p.brandId, 'index.html');
  const goPath = path.join(distDir, 'go', p.brandId, 'index.html');
  const detailExists = fs.existsSync(detailPath);
  const goExists = fs.existsSync(goPath);
  const detailHtml = detailExists ? fs.readFileSync(detailPath, 'utf8') : '';
  const goHtml = goExists ? fs.readFileSync(goPath, 'utf8') : '';

  // Homepage check
  const homeRowHtml = homeRows[idx] || '';
  const homeRankOk = homeRowHtml.includes(`>#${p.rank}<`);
  const homeBrandOk = homeRowHtml.includes(`/providers/${p.brandId}/`) && homeRowHtml.includes(p.brandName);
  const homePriceOk = homeRowHtml.includes(`¥${p.minMonthlyPrice}`);
  const homePlanCountOk = homeRowHtml.includes(`${p.plansCountInCoreSnapshot} 档快照`);
  const homeCouponOk = homeRowHtml.includes(p.couponCode ? p.couponCode : '无码直购');

  // Rankings & /providers/ cards check
  const hasHeroInRankings = rankingsHtml.includes(`data-brand="${p.brandId}" data-featured="unique-rank1"`);
  const hasStdCardInRankings = rankingsHtml.includes(`data-brand-card="${p.brandId}" data-rank="${p.rank}"`);
  const hasHeroInProvidersIdx = providersIndexHtml.includes(`data-brand="${p.brandId}" data-featured="unique-rank1"`);
  const hasStdCardInProvidersIdx = providersIndexHtml.includes(`data-brand-card="${p.brandId}" data-rank="${p.rank}"`);

  // Detail page checks
  const detailHeroBanner = detailHtml.includes('tj-featured-tag">第 1 名 · 全站唯一首席主推');
  const detailStdBanner = detailHtml.includes(`第 ${p.rank} 名 · 标准陈列档案`);
  const detailPriceOk = detailHtml.includes(`¥${p.minMonthlyPrice}`);
  const detailPlanCountMatch = detailHtml.includes(`核心快照套餐台账（${p.plans.length} 档）`);
  const detailAllPlanNamesPresent = p.plans.every((pl) => detailHtml.includes(pl.planName));
  const detailAllPlanPricesPresent = p.plans.every((pl) => detailHtml.includes(`¥${pl.price}`));
  const statusCellMatch = detailHtml.match(/优惠码与状态<\/div>\s*<div[^>]*>([^<]+)<\/div>/);
  const detailCouponStatusText = statusCellMatch ? statusCellMatch[1].trim() : '';
  const detailCouponOk = p.couponCode
    ? detailHtml.includes(`码：${p.couponCode}`) && detailHtml.includes(`${p.couponCode} ·`)
    : detailHtml.includes('无优惠码') && detailCouponStatusText.startsWith('无 ·');
  const detailCouponLabelExactOk = p.couponCode
    ? true
    : detailCouponStatusText === '无 · 直接定价';
  if (!detailCouponLabelExactOk) {
    issues.generalIssues.push({
      id: `NO_COUPON_STATUS_LABEL_MISMATCH_${p.brandId}`,
      severity: 'general',
      brandId: p.brandId,
      rank: p.rank,
      where: `src/pages/providers/[brandId].astro#L71 -> /providers/${p.brandId}/`,
      detail: `providers.json 中 ${p.brandName}(#${p.rank}) couponVerificationStatus 为 "no_coupon"，但 [brandId].astro 第71行判断 === "none"，导致详情页状态栏显示「${detailCouponStatusText}」而非预期「无 · 直接定价」（/deals/ 与首页显示正常）。`
    });
  }
  const detailHasUnverifiedSection = detailHtml.includes('待人工核实与透明提示字段') && p.unverifiedInfo.length > 0;

  // Go page checks
  const goNoindexOk = goHtml.includes('<meta name="robots" content="noindex, nofollow"');
  const goRankOk = goHtml.includes(`站内排名：第 ${p.rank} 名`);
  const goAffTargetMatch = goHtml.match(/href="(https?:\/\/[^"]+)"[^>]*rel="([^"]+)"/);
  const normalizedAffiliate = p.affiliateUrl.replaceAll('&', '&amp;');
  const goAffUrlExactMatch =
    Boolean(goAffTargetMatch) && (goAffTargetMatch[1] === p.affiliateUrl || goAffTargetMatch[1] === normalizedAffiliate);
  const goAffRelOk =
    Boolean(goAffTargetMatch) &&
    ['nofollow', 'sponsored', 'noopener', 'noreferrer'].every((tok) => goAffTargetMatch[2].includes(tok));
  const goCouponOk = p.couponCode ? goHtml.includes(p.couponCode) : true;

  // Deals page check
  const dealsHasBrand = dealsHtml.includes(`/providers/${p.brandId}/`) && dealsHtml.includes(`#${p.rank}`);
  const dealsCouponOk = p.couponCode
    ? dealsHtml.includes(`>${p.couponCode}</code>`) && dealsHtml.includes(`/go/${p.brandId}/`)
    : dealsHtml.includes('无优惠码 · 直接定价') && dealsHtml.includes(`/providers/${p.brandId}/`);

  // Compare JSON check
  const cmpItem = cmpProviders.find((c) => c.brandId === p.brandId);
  const cmpOk =
    Boolean(cmpItem) &&
    cmpItem.rank === p.rank &&
    cmpItem.minMonthlyPrice === p.minMonthlyPrice &&
    cmpItem.couponCode === p.couponCode &&
    cmpItem.plans.length === p.plans.length;

  // Commercial rule check per brand
  const featuredRuleOk =
    p.brandId === 'huanqiuti'
      ? p.rank === 1 && p.isSpecialFeatured === true && p.treatmentTier === 'primary_featured' && hasHeroInRankings && hasHeroInProvidersIdx && detailHeroBanner && !hasStdCardInRankings
      : p.isSpecialFeatured === false &&
        p.treatmentTier === 'standard' &&
        !hasHeroInRankings &&
        !hasHeroInProvidersIdx &&
        !detailHeroBanner &&
        hasStdCardInRankings &&
        hasStdCardInProvidersIdx &&
        detailStdBanner;

  const allChecksPassed =
    detailExists &&
    goExists &&
    homeRankOk &&
    homeBrandOk &&
    homePriceOk &&
    homePlanCountOk &&
    homeCouponOk &&
    detailPriceOk &&
    detailPlanCountMatch &&
    detailAllPlanNamesPresent &&
    detailAllPlanPricesPresent &&
    detailCouponOk &&
    detailHasUnverifiedSection &&
    goNoindexOk &&
    goRankOk &&
    goAffUrlExactMatch &&
    goAffRelOk &&
    goCouponOk &&
    dealsHasBrand &&
    dealsCouponOk &&
    cmpOk &&
    featuredRuleOk;

  if (!allChecksPassed) {
    issues.blockers.push({
      id: `CROSS_PAGE_MISMATCH_${p.brandId}`,
      brandId: p.brandId,
      rank: p.rank,
      detail: '跨页数据或商业陈列规则存在不一致'
    });
  }

  crossPageMatrix.push({
    rank: p.rank,
    brandId: p.brandId,
    brandName: p.brandName,
    englishName: p.englishName,
    treatmentTier: p.treatmentTier,
    isSpecialFeatured: p.isSpecialFeatured,
    minMonthlyPrice: p.minMonthlyPrice,
    corePlansCount: p.plans.length,
    couponCode: p.couponCode,
    couponVerificationStatus: p.couponVerificationStatus,
    affiliateUrl: p.affiliateUrl,
    officialWebsite: p.officialWebsite,
    officialWebsiteStatus: p.officialWebsiteStatus,
    checks: {
      homeTable: { homeRankOk, homeBrandOk, homePriceOk, homePlanCountOk, homeCouponOk },
      rankingsAndProvidersIndex: { hasHeroInRankings, hasStdCardInRankings, hasHeroInProvidersIdx, hasStdCardInProvidersIdx },
      providerDetailPage: {
        detailExists,
        detailHeroBanner,
        detailStdBanner,
        detailPriceOk,
        detailPlanCountMatch,
        detailAllPlanNamesPresent,
        detailAllPlanPricesPresent,
        detailCouponOk,
        detailCouponStatusText,
        detailCouponLabelExactOk,
        detailHasUnverifiedSection
      },
      goRedirectPage: { goExists, goNoindexOk, goRankOk, goAffUrlExactMatch, goAffRelOk, goCouponOk },
      dealsPage: { dealsHasBrand, dealsCouponOk },
      compareData: { cmpOk },
      commercialTreatmentOk: featuredRuleOk
    },
    allConsistent: allChecksPassed
  });
}

// 4. Shanyue 6-plan deep parity check between shanyue-6-plans.json and providers.json and rendered HTML
const syProvider = providers.find((p) => p.brandId === 'shanyue');
const syDetailHtml = fs.readFileSync(path.join(distDir, 'providers', 'shanyue', 'index.html'), 'utf8');
const syPlanParity = sy6.plans.map((sp) => {
  const coreMatch = syProvider.plans.find(
    (cp) => cp.planName === sp.planName && cp.price === sp.price && cp.dataGb === sp.dataGb && cp.dataPeriod === sp.dataPeriod && cp.billingCycle === sp.period
  );
  const renderedInHtml = syDetailHtml.includes(sp.planName) && syDetailHtml.includes(`¥${sp.price}`);
  return {
    planName: sp.planName,
    price: sp.price,
    dataGb: sp.dataGb,
    period: sp.period,
    dataPeriod: sp.dataPeriod,
    matchesProvidersJson: Boolean(coreMatch),
    renderedInHtml
  };
});

// Check PlanTable dataGb * 12 note for Shanyue / annual_total
const syAnnualPlanRenderedOk = syDetailHtml.includes('闪跃年付版') && syDetailHtml.includes('60 GB') && syDetailHtml.includes('跃迁 Warp') && syDetailHtml.includes('1 TB (1024 GB)');
if (!syPlanParity.every((x) => x.matchesProvidersJson && x.renderedInHtml) || !syAnnualPlanRenderedOk) {
  issues.blockers.push({ id: 'SHANYUE_PLAN_MISMATCH', detail: '闪跃6档套餐跨源或渲染不一致' });
}

// 5. Check 63 core plans & calculator options count & missing GB
const allCorePlans = providers.flatMap((p) =>
  p.plans.map((pl) => ({ brandId: p.brandId, rank: p.rank, ...pl }))
);
const nullDataGbInCore63 = allCorePlans.filter((pl) => pl.dataGb === null);
if (allCorePlans.length !== 63 || calcOptions.length !== 63) {
  issues.blockers.push({ id: 'CORE_PLANS_COUNT_MISMATCH', detail: `core=${allCorePlans.length}, calc=${calcOptions.length}` });
}

// Check HeroFeaturedProviderCard KPI detail note
const hqHeroKpiShows120Only = homeHtml.includes('>¥19 / 120GB<');
if (hqHeroKpiShows120Only) {
  issues.optimizations.push({
    id: 'HERO_CARD_KPI_19_CONFLICT_LABEL',
    severity: 'optimization',
    where: 'src/components/HeroFeaturedProviderCard.astro#L34',
    detail: '首页与榜单页环球梯主推卡第1个指标格写为 "¥19 / 120GB"，虽同卡上方第28行正文已注明 "(120GB 快照 / 110GB 旧口待核)"，建议未来可考虑在指标格旁加注 "(待复核)" 保持极简一致性。'
  });
}

// Check pending_verification register across core files
const hq12PendingTiers = hq12.tiers.map((t) => ({
  tierIndex: t.tierIndex,
  price: t.price,
  planName: t.planName,
  planNameStatus: t.planNameStatus,
  dataGb: t.dataGb,
  quotaDisplay: t.quotaDisplay,
  quotaStatus: t.quotaStatus,
  billingCycle: t.billingCycle,
  billingCycleStatus: t.billingCycleStatus,
  conflictsAndPending: t.conflictsAndPending,
  evidenceSources: t.evidenceSources
}));

const pendingProvidersMeta = providers.map((p) => ({
  rank: p.rank,
  brandId: p.brandId,
  brandName: p.brandName,
  englishName: p.englishName,
  englishNameStatus: p.englishNameStatus,
  officialWebsite: p.officialWebsite,
  officialWebsiteStatus: p.officialWebsiteStatus,
  couponCode: p.couponCode,
  couponVerificationStatus: p.couponVerificationStatus,
  affiliateStatus: p.affiliateStatus,
  unverifiedInfo: p.unverifiedInfo,
  conflicts: p.conflicts || []
}));

// Verify 200 published articles SHA-256 unchanged vs post-04a1 baseline & 423 historical files unchanged
let articlesIntact = 0;
for (let i = 1; i <= 200; i++) {
  const id = `TJ-${String(i).padStart(3, '0')}`;
  const fp = path.join(rootDir, 'src', 'data', 'articles', 'published', `${id}.md`);
  if (sha256(fp) === postfixBaseline.hashes[id]) articlesIntact++;
}
let histIntact = 0;
for (const proj of histManifest.projects || []) {
  for (const entry of proj.files || []) {
    const fp = entry.absolutePath || path.join(proj.directory, entry.path);
    if (fp && fs.existsSync(fp) && sha256(fp) === entry.sha256) histIntact++;
  }
}

// Check 261 HTML pages footer commercial disclosure
function walkHtml(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const fp = path.join(dir, e.name);
    if (e.isDirectory()) walkHtml(fp, out);
    else if (e.name.endsWith('.html')) out.push(fp);
  }
  return out;
}
const allHtml = walkHtml(distDir);
const missingFooterDisclosure = allHtml.filter((f) => !fs.readFileSync(f, 'utf8').includes('合作关系不影响既定第 1 名主推规则与第 7 名及其余品牌顺位')).length;

// Write pending-verification-register.json
const pendingRegister = {
  auditedAt: new Date().toISOString(),
  summary: {
    huanqiutiTotalTiers: hq12.tiers.length,
    huanqiutiPendingOrConflictedTiers: hq12.tiers.filter(
      (t) => t.dataGb === null || t.planNameStatus === 'pending_verification' || t.quotaStatus === 'conflicting' || t.planNameStatus === 'historical_record_dual_naming'
    ).length,
    huanqiutiMissingGbTiersCount: hq12.tiers.filter((t) => t.dataGb === null).length,
    huanqiutiNamedMissingGbCount: hq12.tiers.filter((t) => t.dataGb === null && t.planName !== null).length,
    huanqiutiUnmatchedScreenshotPrices: hq12.auditSummary.unmatchedPriceTiers,
    providersMissingOfficialWebsiteCount: providers.filter((p) => !p.officialWebsite).length,
    providersWithSnapshotCouponCount: couponsWithCode.length,
    providersWithNoCouponCount: couponsWithoutCode.length,
    core63PlansMissingGbCount: nullDataGbInCore63.length,
    historicalConflictNoteForHuanqiuti99vs86: '用户截图含 ¥99 价位；全部历史 30 个项目均无环球梯 ¥99 记录，但 5 个 VitePress 历史档案在 ¥39 备用包与 ¥299 灵活包之间记录「随行包 ¥86.00」。严守不猜测规则标为待核实与冲突。',
    historicalConflictNoteForHuanqiuti19_120vs110: 'Astro 7 核心 JSON（2027jichangku.homes 等）锁为 ¥19 / 120GB；2027tiziku.blog 文章 TK-002 正文口头提及「轻享 ¥19 / 110GB」。需以官网实盘为准。'
  },
  huanqiuti12TiersAudit: hq12PendingTiers,
  providersVerificationMetadata: pendingProvidersMeta
};

fs.writeFileSync(path.join(rootDir, 'planning', 'task04b-pending-verification-register.json'), JSON.stringify(pendingRegister, null, 2), 'utf8');

// Write cross-page-consistency.json
const consistencyReport = {
  auditedAt: new Date().toISOString(),
  integrityLocks: {
    articlesSha256VsPostfix04a1: `${articlesIntact}/200`,
    historicalSha256: `${histIntact}/423`,
    gitExists: fs.existsSync(path.join(rootDir, '.git'))
  },
  totals: {
    providers: providers.length,
    corePlans: allCorePlans.length,
    calculatorPresetOptions: calcOptions.length,
    withCouponCount: couponsWithCode.length,
    noCouponCount: couponsWithoutCode.length,
    huanqiutiTiers: hq12.tiers.length,
    shanyueSpecialPlans: sy6.plans.length,
    totalDistHtmlPages: allHtml.length,
    missingFooterDisclosurePages: missingFooterDisclosure,
    all20ConsistentAcrossPages: crossPageMatrix.filter((x) => x.allConsistent).length
  },
  huanqiutiPageDetailCheck: {
    tierRowsInJson: hq12.tiers.length,
    fallbackAuditNoteOccurrencesInHtml: hqFallbackAuditNoteMatches,
    has99vs86ConflictTextIn12TierTable: hqHas99ConflictNoteInTable,
    has110GbConflictTextIn12TierTable: hqHas110ConflictInTable
  },
  shanyue6PlanParityCheck: syPlanParity,
  issues,
  providersCrossPageMatrix: crossPageMatrix
};

fs.writeFileSync(path.join(rootDir, 'planning', 'task04b-cross-page-consistency.json'), JSON.stringify(consistencyReport, null, 2), 'utf8');

console.log(JSON.stringify({
  articlesIntact,
  histIntact,
  gitExists: consistencyReport.integrityLocks.gitExists,
  all20ConsistentAcrossPages: consistencyReport.totals.all20ConsistentAcrossPages,
  corePlans: allCorePlans.length,
  calcOptions: calcOptions.length,
  missingFooterDisclosure,
  hqFallbackAuditNoteMatches,
  hqHas99ConflictNoteInTable,
  sy6AllMatched: syPlanParity.every((x) => x.matchesProvidersJson && x.renderedInHtml),
  counts: {
    blockers: issues.blockers.length,
    generalIssues: issues.generalIssues.length,
    optimizations: issues.optimizations.length
  },
  issues
}, null, 2));
