import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publishedDir = path.join(rootDir, 'src', 'data', 'articles', 'published');
const registry = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'articles', 'planning-registry.json'), 'utf8'));
const lock03abcdef = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task03abcdef-articles-sha256-lock.json'), 'utf8'));

function stripMarkdownToPlainText(md) {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]+`/g, ' ')
    .replace(/^\|.*\|$/gm, ' ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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

const files = fs.existsSync(publishedDir)
  ? fs.readdirSync(publishedDir).filter((f) => f.endsWith('.md')).sort()
  : [];

const expectedAll200 = Array.from({ length: 200 }, (_, i) => `TJ-${String(i + 1).padStart(3, '0')}.md`);
const exact200Only = files.length === 200 && files.every((f, idx) => f === expectedAll200[idx]);
check('T03G-01 全站 200 篇原创正式长文文件齐备 (TJ-001..TJ-200)', exact200Only, `files=${files.length} [${files[0]}..${files[files.length - 1]}]`);

let intact180 = 0;
const tampered = [];
for (const [id, expectedHash] of Object.entries(lock03abcdef.hashes)) {
  const fn = `${id}.md`;
  const fp = path.join(publishedDir, fn);
  if (!fs.existsSync(fp)) {
    tampered.push(`${fn}:missing`);
    continue;
  }
  const actualHash = crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
  if (actualHash === expectedHash) intact180++;
  else tampered.push(`${fn}:hash_changed`);
}
check('T03G-02 前序已验收 180 篇 (TJ-001..TJ-180) 正文 SHA-256 保护零修改', intact180 === 180 && tampered.length === 0, `verified=${intact180}/180, tampered=[${tampered.join(',')}]`);

const planById = new Map(registry.map((r) => [r.articleId, r]));
const batchFiles = Array.from({ length: 20 }, (_, i) => `TJ-${String(i + 181).padStart(3, '0')}.md`);

let bindingOk = true;
let bodyDepthOk = true;
let commercialOk = true;
let texCleanOk = true;
const details = [];
const bindingFailures = [];
const bodyFailures = [];
const commercialFailures = [];
const texFailures = [];
const batchTitles = [];
const batchFirstH2s = [];

const allTitles = new Set();
const allFirstH2s = new Set();
for (let i = 1; i <= 180; i++) {
  const fp = path.join(publishedDir, `TJ-${String(i).padStart(3, '0')}.md`);
  if (!fs.existsSync(fp)) continue;
  const raw = fs.readFileSync(fp, 'utf8').replace(/\r\n/g, '\n');
  const m = raw.match(/^---json\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) continue;
  const meta = JSON.parse(m[1]);
  allTitles.add(meta.title);
  const h2M = [...m[2].matchAll(/^##\s+(.+)$/gm)].map((x) => x[1].trim());
  if (h2M[0]) allFirstH2s.add(h2M[0]);
}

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

  if (allTitles.has(meta.title)) {
    commercialOk = false;
    commercialFailures.push(`${meta.articleId}: title collides with TJ-001..180`);
  }
  const h2Matches = [...body.matchAll(/^##\s+(.+)$/gm)].map((x) => x[1].trim());
  if (h2Matches[0] && allFirstH2s.has(h2Matches[0])) {
    commercialOk = false;
    commercialFailures.push(`${meta.articleId}: firstH2 collides with TJ-001..180`);
  }

  const plainChars = stripMarkdownToPlainText(body).length;
  const strippedChars = body.replace(/\s+/g, '').length;
  const h2Count = h2Matches.length;
  const internalLinkCount = (body.match(/\]\(\/[^)]+\)/g) || []).length;
  const refsCount = Array.isArray(meta.references) ? meta.references.length : 0;

  if (plainChars < 1000 || strippedChars < 1800 || h2Count < 3 || internalLinkCount < 2 || refsCount < 2 || meta.summary.length < 40) {
    bodyDepthOk = false;
    bodyFailures.push(`${meta.articleId}: plain=${plainChars}, chars=${strippedChars}, h2=${h2Count}, links=${internalLinkCount}, refs=${refsCount}`);
  }

  if (/\$\$/.test(body) || /\|.*<br/i.test(body)) {
    texCleanOk = false;
    texFailures.push(`${meta.articleId}: contains TeX $$ or table <br>`);
  }

  batchTitles.push(meta.title);
  if (h2Matches[0]) batchFirstH2s.push(h2Matches[0]);

  if (/闪跃[^。？！\n]{0,20}(唯一主推|首页主推|第一推荐|特殊主推)/.test(fullText)) {
    commercialOk = false;
    commercialFailures.push(`${meta.articleId}: elevated shanyue`);
  }

  details.push({
    articleId: meta.articleId,
    url: plan.url,
    title: meta.title,
    primaryKeyword: meta.primaryKeyword,
    secondaryKeywordsCount: meta.secondaryKeywords.length,
    plainChars,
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
    !t.includes('无优惠码标准定价购买渠道、风险与售后')
);

let all200Built = true;
let skeletonRemaining = 0;
const distFailures = [];
for (let idx = 0; idx < registry.length; idx++) {
  const plan = registry[idx];
  const cleanRel = plan.url.replace(/^\/|\/$/g, '');
  const htmlPath = path.join(rootDir, 'dist', cleanRel, 'index.html');
  if (!fs.existsSync(htmlPath)) {
    all200Built = false;
    distFailures.push(`${plan.articleId}: missing dist html`);
  } else {
    const html = fs.readFileSync(htmlPath, 'utf8');
    if (!html.includes('已上线正文') || !html.includes(plan.primaryKeyword)) {
      all200Built = false;
      skeletonRemaining++;
      distFailures.push(`${plan.articleId}: skeleton or missing primaryKeyword`);
    }
  }
}

check(
  'T03G-03 主辅关键词、Slug、正文厚度（非表纯文>=1000 & 总>=1800）、内链与参考资料核验 (TJ-181..TJ-200 共20篇)',
  bindingOk && bodyDepthOk && texCleanOk,
  `bound=${bindingOk}, minPlain=${Math.min(...details.map((d) => d.plainChars))}, minChars=${Math.min(...details.map((d) => d.chars))}, maxChars=${Math.max(...details.map((d) => d.chars))}, texClean=${texCleanOk}${bindingFailures.length || bodyFailures.length || texFailures.length ? ' | ' + [...bindingFailures, ...bodyFailures, ...texFailures].join('; ') : ''}`
);
check(
  'T03G-04 20 篇全站200篇唯一标题/独立首章骨架 + 商业规则与待核实合规',
  uniqTitles20 && uniqFirstH2_20 && noClonePhrase20 && commercialOk,
  `uniqTitles=${uniqTitles20}, uniqFirstH2=${uniqFirstH2_20}, noClonePhrase=${noClonePhrase20}, commercialOk=${commercialOk}${commercialFailures.length ? ' | ' + commercialFailures.join('; ') : ''}`
);
check(
  'T03G-05 编译产物全站闭环验收（200/200 全部上线正文，0 篇残留骨架）',
  all200Built && skeletonRemaining === 0,
  `builtAll200=${all200Built}, skeletonRemaining=${skeletonRemaining}${distFailures.length ? ' | ' + distFailures.join('; ') : ''}`
);

fs.writeFileSync(
  path.join(rootDir, 'planning', 'task03g-articles-inventory.json'),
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

console.log(`verify-task03g: ${passed}/${total} passed.`);
if (passed !== total) process.exit(1);
