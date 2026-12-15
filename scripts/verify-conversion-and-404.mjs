import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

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

// 1. Calculator 20 brands / 63 plans CTA & ranking rules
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

check(
  'CONV-01 算价器完整覆盖 20 家 63 档动态 CTA、AFF 披露与第1/第7名规则',
  calcOptions.length === 63 && calcBrandsCovered.size === 20 && hqOptFeaturedOk && syOptStandardOk && calcHasDisclosureAndRel,
  `options=${calcOptions.length}, brands=${calcBrandsCovered.size}/20, hqFeatured=${hqOptFeaturedOk}, syStd=${syOptStandardOk}, disclosure=${calcHasDisclosureAndRel}`
);

// 2. Custom 404.html checks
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

check('CONV-02 自定义 404.html 成功生成且含首页/搜索/排行/服务商/FAQ 完整入口', custom404Ok, `custom404Exists=${custom404Exists}, custom404Ok=${custom404Ok}`);

// 3. #15 langwang safe-pause isolation & exact notice check across go / detail / rankings / providers / deals / calculator / compare
const requiredNotice = '推广入口暂时暂停，官方链接安全性及推广归因仍待核实。';
const lwGoHtml = fs.readFileSync(path.join(distDir, 'go', 'langwang', 'index.html'), 'utf8');
const lwPrvHtml = fs.readFileSync(path.join(distDir, 'providers', 'langwang', 'index.html'), 'utf8');
const rankingsHtml = fs.readFileSync(path.join(distDir, 'rankings', 'index.html'), 'utf8');
const providersListHtml = fs.readFileSync(path.join(distDir, 'providers', 'index.html'), 'utf8');
const dealsHtml = fs.readFileSync(path.join(distDir, 'deals', 'index.html'), 'utf8');
const compareHtml = fs.readFileSync(path.join(distDir, 'compare', 'index.html'), 'utf8');
const homeHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');

const lwNoticesPresent =
  lwGoHtml.includes(requiredNotice) &&
  lwPrvHtml.includes(requiredNotice) &&
  rankingsHtml.includes(requiredNotice) &&
  providersListHtml.includes(requiredNotice) &&
  dealsHtml.includes(requiredNotice) &&
  compareHtml.includes(requiredNotice) &&
  homeHtml.includes(requiredNotice) &&
  calcHtml.includes(requiredNotice);

const lwNoClickableAff =
  lwGoHtml.includes('data-aff-paused="true"') &&
  lwGoHtml.includes('disabled') &&
  !/target="_blank"/i.test(lwGoHtml) &&
  !/href="https?:\/\/[^"]*wavenet/i.test(lwGoHtml) &&
  !lwPrvHtml.includes('href="/go/langwang/"') &&
  !rankingsHtml.includes('href="/go/langwang/"') &&
  !providersListHtml.includes('href="/go/langwang/"') &&
  !dealsHtml.includes('href="/go/langwang/"') &&
  !homeHtml.includes('href="/go/langwang/"');

const providers = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'core', 'providers.json'), 'utf8')).providers;
const other19ActiveOk = providers
  .filter((p) => p.brandId !== 'langwang')
  .every((p) => {
    const html = fs.readFileSync(path.join(distDir, 'go', p.brandId, 'index.html'), 'utf8');
    return html.includes(p.affiliateUrl) && !html.includes('data-aff-paused="true"');
  });

check(
  'CONV-03 #15 浪网外链出口安全暂停、全渠道提示完整且其余 19 家 AFF 正常有效',
  lwNoticesPresent && lwNoClickableAff && other19ActiveOk,
  `noticesPresent=${lwNoticesPresent}, noClickableAff=${lwNoClickableAff}, other19Active=${other19ActiveOk}`
);

console.log(`verify-conversion-and-404: ${passed}/${total} passed.`);
if (passed !== total) process.exit(1);
