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

const homeHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
const rankHtml = fs.readFileSync(path.join(distDir, 'rankings', 'index.html'), 'utf8');
const hqHtml = fs.readFileSync(path.join(distDir, 'providers', 'huanqiuti', 'index.html'), 'utf8');
const syHtml = fs.readFileSync(path.join(distDir, 'providers', 'shanyue', 'index.html'), 'utf8');

const headerSection = homeHtml.match(/<header[\s\S]*?<\/header>/)?.[0] || '';
const noC1C6Nav = !/\bC[1-6]\b/.test(headerSection) && !/\bC[1-6]\b/.test(homeHtml.match(/<footer[\s\S]*?<\/footer>/)?.[0] || '');
check('RULE-01 导航与页脚禁止出现 C1-C6 数字分类编码', noC1C6Nav, `cleanNav=${noC1C6Nav}`);

const hqUniqueHero = (homeHtml.match(/data-featured="unique-rank1"/g) || []).length === 1 &&
  (rankHtml.match(/data-featured="unique-rank1"/g) || []).length === 1 &&
  /data-brand="huanqiuti"/.test(homeHtml);
const syStandardOnly = !/shanyue[^<]*主推/.test(homeHtml) &&
  !/shanyue[^<]*featured/i.test(rankHtml) &&
  /第 7 名 · 标准陈列档案/.test(syHtml) &&
  /微光 Mini/.test(syHtml) && /跃迁 Warp/.test(syHtml);
check('RULE-02 环球梯(#1)唯一特殊主推且闪跃(#7)严格普通机场待遇', hqUniqueHero && syStandardOnly, `hqUniqueHero=${hqUniqueHero}, syStandardOnly=${syStandardOnly}`);

const pendingTransparent = /待核实/.test(hqHtml) && /¥15/.test(hqHtml) && /¥99/.test(hqHtml) && /¥688/.test(hqHtml);
check('RULE-03 环球梯12档展示且保留未核实透明度标记', pendingTransparent, `pendingVisible=${pendingTransparent}`);

const hasDisclosure = /商业披露/.test(homeHtml) && /Affiliate/.test(fs.readFileSync(path.join(distDir, 'go', 'huanqiuti', 'index.html'), 'utf8'));
check('RULE-04 商业推广披露声明完整存在', hasDisclosure, `disclosurePresent=${hasDisclosure}`);

console.log(`verify-disclosure-and-rules: ${passed}/${total} passed.`);
if (passed !== total) process.exit(1);
