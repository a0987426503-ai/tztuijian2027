import fs from 'node:fs';
import path from 'node:path';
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

const articles = loadJson('src/data/articles/planning-registry.json');
const kwBundle = loadJson('src/data/keywords/mapping-651.json');

const ids = new Set(articles.map((a) => a.articleId));
const slugs = new Set(articles.map((a) => a.slug));
const prims = new Set(articles.map((a) => a.primaryKeywordId));
check('ART-01 200篇文章规划ID、Slug与主关键词全局唯一', articles.length === 200 && ids.size === 200 && slugs.size === 200 && prims.size === 200, `count=${articles.length}, uniqPrim=${prims.size}`);

const assigned = kwBundle.keywords651.filter((k) => k.mappingStatus === 'assigned');
const unassigned = kwBundle.keywords651.filter((k) => k.mappingStatus === 'unassigned');
const noFakeSvKd = kwBundle.keywords651.every((k) => k.estimatedSearchVolume === null && k.keywordDifficulty === null);
check('ART-02 651条关键词守恒(648已映射+3未分配)且无虚构SV/KD', kwBundle.keywords651.length === 651 && assigned.length === 648 && unassigned.length === 3 && noFakeSvKd, `total=${kwBundle.keywords651.length}, assigned=${assigned.length}, unassigned=${unassigned.length}`);

const distDir = path.join(rootDir, 'dist');
if (fs.existsSync(distDir)) {
  const builtArticles = articles.filter((a) => {
    const cleanRel = a.url.replace(/^\/|\/$/g, '');
    return fs.existsSync(path.join(distDir, cleanRel, 'index.html'));
  });
  check('ART-03 全站200篇独立路由均已编译生成HTML', builtArticles.length === 200, `built=${builtArticles.length}/200`);
}

console.log(`verify-articles-keywords: ${passed}/${total} passed.`);
if (passed !== total) process.exit(1);
