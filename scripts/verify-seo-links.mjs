import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

function walkHtml(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkHtml(full, out);
    else if (ent.name.endsWith('.html')) out.push(full);
  }
  return out;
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

const requiredEndpoints = ['sitemap-index.xml', 'sitemap-0.xml', 'rss.xml', 'robots.txt', 'llms.txt', 'search-index.json', '_headers', '_redirects'];
const missingEndpoints = requiredEndpoints.filter((f) => !fs.existsSync(path.join(distDir, f)));
check('SEO-01 协议与静态配置产物齐全', missingEndpoints.length === 0, `missing=[${missingEndpoints.join(',')}]`);

const htmlFiles = walkHtml(distDir);
let brokenLinks = [];
let seoIssues = [];
let footerProtocolLeak = 0;

for (const file of htmlFiles) {
  const rel = path.relative(distDir, file).replace(/\\/g, '/');
  const html = fs.readFileSync(file, 'utf8');

  if (!/<title>[^<]+<\/title>/.test(html)) seoIssues.push(`${rel}: missing title`);
  if (!/<link rel="canonical" href="https:\/\/tizituijian2027\.mom\/[^"]*"/.test(html)) seoIssues.push(`${rel}: bad canonical`);
  if (!/<meta name="description" content="[^"]+"/.test(html)) seoIssues.push(`${rel}: missing description`);
  const h1Count = (html.match(/<h1\b/g) || []).length;
  if (h1Count !== 1) seoIssues.push(`${rel}: h1 count=${h1Count}`);

  if (rel.startsWith('go/') || rel === 'search/index.html') {
    if (!/content="noindex, nofollow"/.test(html)) seoIssues.push(`${rel}: missing noindex`);
  }

  const footerMatch = html.match(/<footer[\s\S]*?<\/footer>/);
  if (footerMatch && /(sitemap|rss\.xml|llms\.txt)/i.test(footerMatch[0])) {
    footerProtocolLeak++;
  }

  const hrefRegex = /href="(\/[^"#?]*)(?:[?#][^"]*)?"/g;
  let m;
  while ((m = hrefRegex.exec(html)) !== null) {
    const p = m[1];
    if (p.startsWith('/assets/') || p === '/search-index.json' || p === '/rss.xml') {
      const target = path.join(distDir, p.slice(1));
      if (!fs.existsSync(target)) brokenLinks.push(`${rel} -> ${p}`);
    } else if (p === '/') {
      if (!fs.existsSync(path.join(distDir, 'index.html'))) brokenLinks.push(`${rel} -> /`);
    } else {
      const stripped = p.replace(/^\/|\/$/g, '');
      const asDir = path.join(distDir, stripped, 'index.html');
      const asFile = path.join(distDir, stripped);
      if (!fs.existsSync(asDir) && !fs.existsSync(asFile)) brokenLinks.push(`${rel} -> ${p}`);
    }
  }
}

check('SEO-02 全站HTML页面Title/Canonical/H1/Description与Noindex合规', seoIssues.length === 0, `pages=${htmlFiles.length}, issues=${seoIssues.slice(0, 5).join(' | ')}`);
check('SEO-03 页脚禁挂Sitemap/RSS/llms协议标签', footerProtocolLeak === 0, `leaks=${footerProtocolLeak}`);
check('SEO-04 全站内部链接零断链', brokenLinks.length === 0, `broken=${brokenLinks.length} ${brokenLinks.slice(0, 5).join(', ')}`);

console.log(`verify-seo-links: ${passed}/${total} passed.`);
if (passed !== total) process.exit(1);
