import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publishedDir = path.join(rootDir, 'src', 'data', 'articles', 'published');
const registry = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'articles', 'planning-registry.json'), 'utf8'));
const lock03a = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task03a-articles-sha256-lock.json'), 'utf8'));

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

const files = fs.existsSync(publishedDir)
  ? fs.readdirSync(publishedDir).filter((f) => f.endsWith('.md')).sort()
  : [];

const expectedAll40 = Array.from({ length: 40 }, (_, i) => `TJ-${String(i + 1).padStart(3, '0')}.md`);
const exact40Only = files.length === 40 && files.every((f, idx) => f === expectedAll40[idx]);
check('T03B-01 本批范围严格限定 TJ-001 至 TJ-040 共 40 篇（禁止提前生产 TJ-041..200）', exact40Only, `files=${files.length} [${files[0]}..${files[files.length - 1]}]`);

// Lock verify TJ-001..TJ-020 SHA-256 unchanged
let intact03a = 0;
const tampered03a = [];
for (const [fn, expectedHash] of Object.entries(lock03a.files)) {
  const fp = path.join(publishedDir, fn);
  if (!fs.existsSync(fp)) {
    tampered03a.push(`${fn}:missing`);
    continue;
  }
  const actualHash = crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
  if (actualHash === expectedHash) intact03a++;
  else tampered03a.push(`${fn}:hash_changed`);
}
check('T03B-02 TASK 03-A 已验收 TJ-001..TJ-020 正文 SHA-256 保护零修改', intact03a === 20 && tampered03a.length === 0, `verified=${intact03a}/20, tampered=[${tampered03a.join(',')}]`);

const planById = new Map(registry.map((r) => [r.articleId, r]));
const batchFiles = Array.from({ length: 20 }, (_, i) => `TJ-${String(i + 21).padStart(3, '0')}.md`);

let bindingOk = true;
let bodyDepthOk = true;
let commercialOk = true;
let distBuiltOk = true;
const details = [];
const bindingFailures = [];
const bodyFailures = [];
const commercialFailures = [];
const distFailures = [];
const symHeadings034_040 = [];
const symTitles034_040 = [];

for (const fn of batchFiles) {
  const fp = path.join(publishedDir, fn);
  if (!fs.existsSync(fp)) {
    bindingOk = false;
    bindingFailures.push(`${fn}: missing`);
    continue;
  }
  const raw = fs.readFileSync(fp, 'utf8').replace(/\r\n/g, '\n');
  const m = raw.match(/^---json\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) {
    bindingOk = false;
    bindingFailures.push(`${fn}: missing frontmatter`);
    continue;
  }
  const meta = JSON.parse(m[1]);
  const body = m[2].trim();
  const plan = planById.get(meta.articleId);
  if (!plan) {
    bindingOk = false;
    bindingFailures.push(`${meta.articleId}: missing in registry`);
    continue;
  }

  if (meta.slug !== plan.slug || meta.primaryKeyword !== plan.primaryKeyword) {
    bindingOk = false;
    bindingFailures.push(`${meta.articleId}: slug/primaryKeyword mismatch`);
  }
  if (JSON.stringify(meta.secondaryKeywords) !== JSON.stringify(plan.secondaryKeywords)) {
    bindingOk = false;
    bindingFailures.push(`${meta.articleId}: secondaryKeywords mismatch`);
  }
  const fullText = `${meta.title}\n${meta.summary}\n${body}`;
  if (!fullText.includes(plan.primaryKeyword)) {
    bindingOk = false;
    bindingFailures.push(`${meta.articleId}: primaryKeyword missing in text`);
  }

  const strippedChars = body.replace(/\s+/g, '').length;
  const h2Matches = [...body.matchAll(/^##\s+(.+)$/gm)].map((x) => x[1].trim());
  const h2Count = h2Matches.length;
  const internalLinkCount = (body.match(/\]\(\/[^)]+\)/g) || []).length;
  const refsCount = Array.isArray(meta.references) ? meta.references.length : 0;

  if (strippedChars < 1800 || h2Count < 3 || internalLinkCount < 2 || refsCount < 2 || meta.summary.length < 40) {
    bodyDepthOk = false;
    bodyFailures.push(`${meta.articleId}: chars=${strippedChars}, h2=${h2Count}, links=${internalLinkCount}, refs=${refsCount}`);
  }

  if (Number(meta.articleId.slice(3)) >= 34) {
    symTitles034_040.push(meta.title);
    if (h2Matches[0]) symHeadings034_040.push(h2Matches[0]);
  }

  if (/闪跃[^。？！\n]{0,20}(唯一主推|首页主推|第一推荐|特殊主推)/.test(fullText)) {
    commercialOk = false;
    commercialFailures.push(`${meta.articleId}: elevated shanyue`);
  }
  if ((meta.articleId === 'TJ-021' || meta.articleId === 'TJ-022' || meta.articleId === 'TJ-023' || meta.articleId === 'TJ-024') && !fullText.includes('pending_verification') && !fullText.includes('待核实')) {
    commercialOk = false;
    commercialFailures.push(`${meta.articleId}: missing pending_verification transparency`);
  }

  const cleanRel = plan.url.replace(/^\/|\/$/g, '');
  const htmlPath = path.join(rootDir, 'dist', cleanRel, 'index.html');
  if (!fs.existsSync(htmlPath)) {
    distBuiltOk = false;
    distFailures.push(`${meta.articleId}: missing dist html`);
  } else {
    const html = fs.readFileSync(htmlPath, 'utf8');
    if (!html.includes('已上线正文') || !html.includes(meta.primaryKeyword)) {
      distBuiltOk = false;
      distFailures.push(`${meta.articleId}: dist html missing published marker or primaryKeyword`);
    }
  }

  details.push({
    articleId: meta.articleId,
    url: plan.url,
    title: meta.title,
    primaryKeyword: meta.primaryKeyword,
    secondaryKeywordsCount: meta.secondaryKeywords.length,
    chars: strippedChars,
    h2Count,
    firstH2: h2Matches[0] || '',
    internalLinkCount,
    refsCount
  });
}

// Check TJ-034..040 anti-symmetric differentiation
const uniqTitles034_040 = new Set(symTitles034_040).size === 7;
const uniqFirstH2 = new Set(symHeadings034_040).size === 7;
const noLegacyClonePhrase = symTitles034_040.every(
  (t) => !t.includes('综合评测与套餐精算') && !t.includes('使用指引、购买风险自检')
);

// Check TJ-041..200 strictly stay skeleton
let future160SkeletonOnly = true;
for (let idx = 40; idx < registry.length; idx++) {
  const plan = registry[idx];
  const cleanRel = plan.url.replace(/^\/|\/$/g, '');
  const htmlPath = path.join(rootDir, 'dist', cleanRel, 'index.html');
  if (fs.existsSync(htmlPath)) {
    const html = fs.readFileSync(htmlPath, 'utf8');
    if (html.includes('已上线正文')) {
      future160SkeletonOnly = false;
      break;
    }
  }
}

check('T03B-03 主辅关键词、Slug、正文厚度、内链与参考资料核验 (TJ-021..TJ-040)', bindingOk && bodyDepthOk, `bound=${bindingOk}, minChars=${Math.min(...details.map((d) => d.chars))}, maxChars=${Math.max(...details.map((d) => d.chars))}${bindingFailures.length || bodyFailures.length ? ' | ' + [...bindingFailures, ...bodyFailures].join('; ') : ''}`);
check('T03B-04 TJ-034..TJ-040 重点去对称整改 + #1/#7 商业真实规则合规', uniqTitles034_040 && uniqFirstH2 && noLegacyClonePhrase && commercialOk, `uniqTitles=${uniqTitles034_040}, uniqFirstH2=${uniqFirstH2}, noClonePhrase=${noLegacyClonePhrase}, commercialOk=${commercialOk}`);
check('T03B-05 编译产物验证（TJ-021..040 上线正文 + 后 160 篇保持骨架视图）', distBuiltOk && future160SkeletonOnly, `builtBatch20=${distBuiltOk}, future160SkeletonOnly=${future160SkeletonOnly}`);

fs.writeFileSync(path.join(rootDir, 'planning', 'task03b-articles-inventory.json'), JSON.stringify({
  verifiedAt: new Date().toISOString(),
  count: details.length,
  items: details
}, null, 2), 'utf8');

console.log(`verify-task03b: ${passed}/${total} passed.`);
if (passed !== total) process.exit(1);
