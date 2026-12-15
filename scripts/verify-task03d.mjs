import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publishedDir = path.join(rootDir, 'src', 'data', 'articles', 'published');
const registry = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'articles', 'planning-registry.json'), 'utf8'));
const lock03abc = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task03abc-articles-sha256-lock.json'), 'utf8'));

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

const expectedAll80 = Array.from({ length: 80 }, (_, i) => `TJ-${String(i + 1).padStart(3, '0')}.md`);
const exact80Only = files.length === 80 && files.every((f, idx) => f === expectedAll80[idx]);
check('T03D-01 本批范围严格限定 TJ-001 至 TJ-080 共 80 篇（禁止提前生产 TJ-081..200）', exact80Only, `files=${files.length} [${files[0]}..${files[files.length - 1]}]`);

// Lock verify TJ-001..TJ-060 SHA-256 unchanged
let intact03abc = 0;
const tampered = [];
for (const [id, expectedHash] of Object.entries(lock03abc.hashes)) {
  const fn = `${id}.md`;
  const fp = path.join(publishedDir, fn);
  if (!fs.existsSync(fp)) {
    tampered.push(`${fn}:missing`);
    continue;
  }
  const actualHash = crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
  if (actualHash === expectedHash) intact03abc++;
  else tampered.push(`${fn}:hash_changed`);
}
check('T03D-02 前序已验收 60 篇 (TJ-001..TJ-060) 正文 SHA-256 保护零修改', intact03abc === 60 && tampered.length === 0, `verified=${intact03abc}/60, tampered=[${tampered.join(',')}]`);

const planById = new Map(registry.map((r) => [r.articleId, r]));
const batchFiles = Array.from({ length: 20 }, (_, i) => `TJ-${String(i + 61).padStart(3, '0')}.md`);

let bindingOk = true;
let bodyDepthOk = true;
let commercialOk = true;
let texCleanOk = true;
let distBuiltOk = true;
const details = [];
const bindingFailures = [];
const bodyFailures = [];
const commercialFailures = [];
const texFailures = [];
const distFailures = [];
const batchTitles = [];
const batchFirstH2s = [];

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

  if (/\$\$/.test(body)) {
    texCleanOk = false;
    texFailures.push(`${meta.articleId}: contains TeX $$`);
  }

  batchTitles.push(meta.title);
  if (h2Matches[0]) batchFirstH2s.push(h2Matches[0]);

  if (/闪跃[^。？！\n]{0,20}(唯一主推|首页主推|第一推荐|特殊主推)/.test(fullText)) {
    commercialOk = false;
    commercialFailures.push(`${meta.articleId}: elevated shanyue`);
  }
  if ((meta.articleId === 'TJ-072' || meta.articleId === 'TJ-074') && !fullText.includes('annual_total')) {
    commercialOk = false;
    commercialFailures.push(`${meta.articleId}: missing explicit annual_total warning`);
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

const uniqTitles20 = new Set(batchTitles).size === 20;
const uniqFirstH2_20 = new Set(batchFirstH2s).size === 20;
const noClonePhrase20 = batchTitles.every(
  (t) =>
    !t.includes('综合评测与套餐精算') &&
    !t.includes('使用指引、购买风险自检') &&
    !t.includes('无优惠码标准定价购买渠道、风险与售后') &&
    !t.includes('核销说明、购买风险自检与售后退款政策')
);

let future120SkeletonOnly = true;
for (let idx = 80; idx < registry.length; idx++) {
  const plan = registry[idx];
  const cleanRel = plan.url.replace(/^\/|\/$/g, '');
  const htmlPath = path.join(rootDir, 'dist', cleanRel, 'index.html');
  if (fs.existsSync(htmlPath)) {
    const html = fs.readFileSync(htmlPath, 'utf8');
    if (html.includes('已上线正文')) {
      future120SkeletonOnly = false;
      break;
    }
  }
}

check(
  'T03D-03 主辅关键词、Slug、正文厚度、内链与参考资料核验 (TJ-061..TJ-080)',
  bindingOk && bodyDepthOk && texCleanOk,
  `bound=${bindingOk}, minChars=${Math.min(...details.map((d) => d.chars))}, maxChars=${Math.max(...details.map((d) => d.chars))}, texClean=${texCleanOk}${bindingFailures.length || bodyFailures.length || texFailures.length ? ' | ' + [...bindingFailures, ...bodyFailures, ...texFailures].join('; ') : ''}`
);
check(
  'T03D-04 TJ-061..TJ-080 全部去对称化独立骨架 + 商业规则/annual_total 合规',
  uniqTitles20 && uniqFirstH2_20 && noClonePhrase20 && commercialOk,
  `uniqTitles=${uniqTitles20}, uniqFirstH2=${uniqFirstH2_20}, noClonePhrase=${noClonePhrase20}, commercialOk=${commercialOk}${commercialFailures.length ? ' | ' + commercialFailures.join('; ') : ''}`
);
check(
  'T03D-05 编译产物验证（前 80 篇上线正文 + 后 120 篇保持骨架视图）',
  distBuiltOk && future120SkeletonOnly,
  `builtBatch20=${distBuiltOk}, future120SkeletonOnly=${future120SkeletonOnly}${distFailures.length ? ' | ' + distFailures.join('; ') : ''}`
);

fs.writeFileSync(
  path.join(rootDir, 'planning', 'task03d-articles-inventory.json'),
  JSON.stringify(
    {
      verifiedAt: new Date().toISOString(),
      count: details.length,
      items: details
    },
    null,
    2
  ),
  'utf8'
);

console.log(`verify-task03d: ${passed}/${total} passed.`);
if (passed !== total) process.exit(1);
