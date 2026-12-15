import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publishedDir = path.join(rootDir, 'src', 'data', 'articles', 'published');
const registry = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'articles', 'planning-registry.json'), 'utf8'));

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

const expectedIds = Array.from({ length: 20 }, (_, i) => `TJ-${String(i + 1).padStart(3, '0')}`);
const expectedFiles = expectedIds.map((id) => `${id}.md`);
const exact20Only = files.length === 20 && files.every((f, idx) => f === expectedFiles[idx]);
check('T03A-01 本批生产范围严格限定 TJ-001 至 TJ-020 共 20 篇（禁止提前生产其他 180 篇）', exact20Only, `files=${files.length} [${files[0]}..${files[files.length - 1]}]`);

const planById = new Map(registry.map((r) => [r.articleId, r]));
let bindingOk = true;
let bodyDepthOk = true;
let commercialOk = true;
let distBuiltOk = true;
const details = [];
const bindingFailures = [];
const bodyFailures = [];
const commercialFailures = [];
const distFailures = [];

for (const fn of files) {
  const raw = fs.readFileSync(path.join(publishedDir, fn), 'utf8').replace(/\r\n/g, '\n');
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

  // Keyword & slug exact match
  if (meta.slug !== plan.slug || meta.primaryKeyword !== plan.primaryKeyword) {
    bindingOk = false;
    bindingFailures.push(`${meta.articleId}: slug/primaryKeyword mismatch`);
  }
  const secMatch = JSON.stringify(meta.secondaryKeywords) === JSON.stringify(plan.secondaryKeywords);
  if (!secMatch) {
    bindingOk = false;
    bindingFailures.push(`${meta.articleId}: secondaryKeywords mismatch`);
  }
  const fullText = `${meta.title}\n${meta.summary}\n${body}`;
  if (!fullText.includes(plan.primaryKeyword)) {
    bindingOk = false;
    bindingFailures.push(`${meta.articleId}: primaryKeyword missing in text`);
  }

  // Body depth: chars, H2 headings, internal links, references
  const strippedChars = body.replace(/\s+/g, '').length;
  const h2Count = (body.match(/^##\s+/gm) || []).length;
  const internalLinkCount = (body.match(/\]\(\/[^)]+\)/g) || []).length;
  const refsCount = Array.isArray(meta.references) ? meta.references.length : 0;

  if (strippedChars < 1800 || h2Count < 3 || internalLinkCount < 2 || refsCount < 2 || meta.summary.length < 40) {
    bodyDepthOk = false;
    bodyFailures.push(`${meta.articleId}: chars=${strippedChars}, h2=${h2Count}, links=${internalLinkCount}, refs=${refsCount}`);
  }

  // Commercial rules: shanyue never marked primary/special recommended, no fake latency ranking tables
  if (/闪跃[^。\n]{0,20}(唯一主推|首页主推|第一推荐|特殊主推)/.test(fullText)) {
    commercialOk = false;
    commercialFailures.push(`${meta.articleId}: elevated shanyue`);
  }
  if (meta.articleId === 'TJ-018' || meta.articleId === 'TJ-020') {
    if (!fullText.includes('pending_verification') && !fullText.includes('待核实')) {
      commercialOk = false;
      commercialFailures.push(`${meta.articleId}: missing pending_verification transparency`);
    }
  }

  // Built HTML check in dist/
  const cleanRel = plan.url.replace(/^\/|\/$/g, '');
  const htmlPath = path.join(rootDir, 'dist', cleanRel, 'index.html');
  if (!fs.existsSync(htmlPath)) {
    distBuiltOk = false;
    distFailures.push(`${meta.articleId}: missing dist html`);
  } else {
    const html = fs.readFileSync(htmlPath, 'utf8');
    if (!html.includes('已上线正文') || !html.includes(meta.primaryKeyword)) {
      distBuiltOk = false;
      distFailures.push(`${meta.articleId}: dist html missing published body marker or primaryKeyword`);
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
    internalLinkCount,
    refsCount
  });
}

// Verify TJ-021..TJ-200 remain skeleton state in dist/
let futureUntouched = true;
for (let idx = 20; idx < registry.length; idx++) {
  const plan = registry[idx];
  const cleanRel = plan.url.replace(/^\/|\/$/g, '');
  const htmlPath = path.join(rootDir, 'dist', cleanRel, 'index.html');
  if (fs.existsSync(htmlPath)) {
    const html = fs.readFileSync(htmlPath, 'utf8');
    if (html.includes('已上线正文')) {
      futureUntouched = false;
      break;
    }
  }
}

check('T03A-02 主辅关键词、Slug 与标题绑定核验 (TJ-001..TJ-020)', bindingOk, bindingFailures.length ? bindingFailures.join('; ') : '20/20 bound cleanly');
check('T03A-03 正文厚度、章节结构、内部链接与参考资料核验', bodyDepthOk, bodyFailures.length ? bodyFailures.join('; ') : `minChars=${Math.min(...details.map((d) => d.chars))}, maxChars=${Math.max(...details.map((d) => d.chars))}`);
check('T03A-04 商业规则、#7闪跃普通待遇及#1待核实透明度核验', commercialOk, commercialFailures.length ? commercialFailures.join('; ') : 'compliant=true');
check('T03A-05 编译产物渲染核验（20篇上线长文 + 后180篇保持骨架视图）', distBuiltOk && futureUntouched, `built20=${distBuiltOk} (${distFailures.join('; ')}), future180SkeletonOnly=${futureUntouched}`);

fs.writeFileSync(path.join(rootDir, 'planning', 'task03a-articles-inventory.json'), JSON.stringify({
  verifiedAt: new Date().toISOString(),
  count: details.length,
  items: details
}, null, 2), 'utf8');

console.log(`verify-task03a: ${passed}/${total} passed.`);
if (passed !== total) process.exit(1);
