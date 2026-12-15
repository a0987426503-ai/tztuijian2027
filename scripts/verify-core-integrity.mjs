import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function loadJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, relPath), 'utf8'));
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

const providersData = loadJson('src/data/core/providers.json');
const hq12 = loadJson('src/data/core/huanqiuti-12-plans.json');
const sy6 = loadJson('src/data/core/shanyue-6-plans.json');
const faqs = loadJson('src/data/faqs/faqs-160.json');
const diagrams = loadJson('src/data/diagrams/diagrams-24.json');
const manifest = loadJson('planning/task01a-protection-manifest.json');

const ranks = providersData.providers.map((p) => p.rank);
const rankContinuous = ranks.length === 20 && ranks.every((r, i) => r === i + 1);
const corePlansCount = providersData.providers.reduce((s, p) => s + p.plans.length, 0);
check('CORE-01 核心20家机场与连续1-20排名及63款核心套餐', rankContinuous && corePlansCount === 63, `providers=${ranks.length}, corePlans=${corePlansCount}`);

const hq = providersData.providers[0];
const sy = providersData.providers[6];
const featuredOnlyHq = providersData.providers.filter((p) => p.isSpecialFeatured).length === 1 && hq.brandId === 'huanqiuti';
const syStandard = sy.brandId === 'shanyue' && sy.rank === 7 && sy.treatmentTier === 'standard' && !sy.isSpecialFeatured;
check('CORE-02 环球梯(#1唯一主推)与闪跃(#7普通待遇)规则', featuredOnlyHq && syStandard, `hq=${hq.brandId}(featured=${hq.isSpecialFeatured}), sy=${sy.brandId}(tier=${sy.treatmentTier})`);

const hqPendingOk = hq12.tiers.length === 12 &&
  hq12.tiers.some((t) => t.price === 15 && t.planName === null && t.dataGb === null) &&
  hq12.tiers.some((t) => t.price === 99 && t.planName === null && t.dataGb === null);
const sy6Ok = sy6.plans.length === 6 && sy6.couponCode === 'shanyue' && sy6.affiliateUrl === 'https://pps123.flashleapaff.com/#/?code=bXTk7wDp';
check('CORE-03 环球梯12档(含待核实保留)与闪跃6档完整接入', hqPendingOk && sy6Ok, `hqTiers=${hq12.tiers.length}, syPlans=${sy6.plans.length}`);

check('CORE-04 独立160问FAQ与24张原理图解数据完整', faqs.length === 160 && diagrams.length === 24, `faqs=${faqs.length}, diagrams=${diagrams.length}`);

// Historical SHA-256 using relative sibling traversal from rootDir
const parentWorkspace = path.resolve(rootDir, '..');
let verified = 0;
let violations = 0;
for (const proj of manifest.projects || []) {
  for (const item of proj.files || []) {
    const relTarget = path.join(parentWorkspace, proj.projectName, item.path);
    if (!fs.existsSync(relTarget)) {
      violations++;
      continue;
    }
    const actual = crypto.createHash('sha256').update(fs.readFileSync(relTarget)).digest('hex');
    if (actual === item.sha256) verified++;
    else violations++;
  }
}
check('CORE-05 历史30项目423文件SHA-256只读保护零变更', verified === 423 && violations === 0, `verified=${verified}/423, violations=${violations}`);

console.log(`verify-core-integrity: ${passed}/${total} passed.`);
if (passed !== total) process.exit(1);
