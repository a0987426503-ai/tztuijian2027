import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publishedDir = path.join(rootDir, 'src', 'data', 'articles', 'published');
const registry = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'articles', 'planning-registry.json'), 'utf8'));
const lock03abcde = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task03abcde-articles-sha256-lock.json'), 'utf8'));
const providersData = JSON.parse(fs.readFileSync(path.join(rootDir, 'planning', 'task01b-provider-ranking.json'), 'utf8'));
const provList = Array.isArray(providersData) ? providersData : (providersData.providers || providersData.ranking || []);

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

const expectedAll180 = Array.from({ length: 180 }, (_, i) => `TJ-${String(i + 1).padStart(3, '0')}.md`);
const exact180Only = files.length === 180 && files.every((f, idx) => f === expectedAll180[idx]);
check('T03F-01 本批范围严格限定 TJ-001 至 TJ-180 共 180 篇（禁止提前生产 TJ-181..200）', exact180Only, `files=${files.length} [${files[0]}..${files[files.length - 1]}]`);

// Lock verify TJ-001..TJ-130 SHA-256 unchanged
let intact03abcde = 0;
const tampered = [];
for (const [id, expectedHash] of Object.entries(lock03abcde.hashes)) {
  const fn = `${id}.md`;
  const fp = path.join(publishedDir, fn);
  if (!fs.existsSync(fp)) {
    tampered.push(`${fn}:missing`);
    continue;
  }
  const actualHash = crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
  if (actualHash === expectedHash) intact03abcde++;
  else tampered.push(`${fn}:hash_changed`);
}
check('T03F-02 前序已验收 130 篇 (TJ-001..TJ-130) 正文 SHA-256 保护零修改', intact03abcde === 130 && tampered.length === 0, `verified=${intact03abcde}/130, tampered=[${tampered.join(',')}]`);

const planById = new Map(registry.map((r) => [r.articleId, r]));
const batchFiles = Array.from({ length: 50 }, (_, i) => `TJ-${String(i + 131).padStart(3, '0')}.md`);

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

const allTitles = new Set();
const allFirstH2s = new Set();
for (let i = 1; i <= 130; i++) {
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

const brandNames = provList.map((p) => p.name || p.brandName).filter(Boolean);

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
    commercialFailures.push(`${meta.articleId}: title collides with TJ-001..130`);
  }
  const h2Matches = [...body.matchAll(/^##\s+(.+)$/gm)].map((x) => x[1].trim());
  if (h2Matches[0] && allFirstH2s.has(h2Matches[0])) {
    commercialOk = false;
    commercialFailures.push(`${meta.articleId}: firstH2 collides with TJ-001..130`);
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
  if (['TJ-164', 'TJ-165', 'TJ-166'].includes(meta.articleId)) {
    for (const bn of brandNames) {
      if (fullText.includes(bn)) {
        commercialOk = false;
        commercialFailures.push(`${meta.articleId}: non-brand risk checklist named ${bn}`);
      }
    }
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
    plainChars,
    chars: strippedChars,
    h2Count,
    firstH2: h2Matches[0] || '',
    internalLinkCount,
    refsCount
  });
}

const uniqTitles50 = new Set(batchTitles).size === 50;
const uniqFirstH2_50 = new Set(batchFirstH2s).size === 50;
const noClonePhrase50 = batchTitles.every(
  (t) =>
    !t.includes('综合评测与套餐精算') &&
    !t.includes('使用指引、购买风险自检') &&
    !t.includes('无优惠码标准定价购买渠道、风险与售后')
);

let future20SkeletonOnly = true;
for (let idx = 180; idx < registry.length; idx++) {
  const plan = registry[idx];
  const cleanRel = plan.url.replace(/^\/|\/$/g, '');
  const htmlPath = path.join(rootDir, 'dist', cleanRel, 'index.html');
  if (fs.existsSync(htmlPath)) {
    const html = fs.readFileSync(htmlPath, 'utf8');
    if (html.includes('已上线正文')) {
      future20SkeletonOnly = false;
      break;
    }
  }
}

check(
  'T03F-03 主辅关键词、Slug、正文厚度（非表纯文>=1000 & 总>=1800）、内链与参考资料核验 (TJ-131..TJ-180 共50篇)',
  bindingOk && bodyDepthOk && texCleanOk,
  `bound=${bindingOk}, minPlain=${Math.min(...details.map((d) => d.plainChars))}, minChars=${Math.min(...details.map((d) => d.chars))}, maxChars=${Math.max(...details.map((d) => d.chars))}, texClean=${texCleanOk}${bindingFailures.length || bodyFailures.length || texFailures.length ? ' | ' + [...bindingFailures, ...bodyFailures, ...texFailures].join('; ') : ''}`
);
check(
  'T03F-04 50 篇全站唯一标题/独立首章骨架 + 商业规则与非特定品牌风控中立性合规',
  uniqTitles50 && uniqFirstH2_50 && noClonePhrase50 && commercialOk,
  `uniqTitles=${uniqTitles50}, uniqFirstH2=${uniqFirstH2_50}, noClonePhrase=${noClonePhrase50}, commercialOk=${commercialOk}${commercialFailures.length ? ' | ' + commercialFailures.join('; ') : ''}`
);
check(
  'T03F-05 编译产物验证（前 180 篇上线正文 + 后 20 篇保持骨架视图）',
  distBuiltOk && future20SkeletonOnly,
  `builtBatch50=${distBuiltOk}, future20SkeletonOnly=${future20SkeletonOnly}${distFailures.length ? ' | ' + distFailures.join('; ') : ''}`
);

fs.writeFileSync(
  path.join(rootDir, 'planning', 'task03f-articles-inventory.json'),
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

console.log(`verify-task03f: ${passed}/${total} passed.`);
if (passed !== total) process.exit(1);
