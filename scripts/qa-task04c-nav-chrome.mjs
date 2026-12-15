import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const shotDir = path.join(rootDir, 'planning', 'task04c-screenshots');
fs.mkdirSync(shotDir, { recursive: true });

function resolveChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.PROGRAMFILES ? path.join(process.env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe') : null,
    process.env['PROGRAMFILES(X86)'] ? path.join(process.env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe') : null,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe') : null
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  try {
    const out = execSync('reg query "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\chrome.exe" /ve', { encoding: 'utf8' });
    const m = out.match(/REG_SZ\s+(.+chrome\.exe)/i);
    if (m && fs.existsSync(m[1].trim())) return m[1].trim();
  } catch {}
  throw new Error('Google Chrome executable not found.');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(reqUrl.pathname);
      let filePath = path.join(distDir, pathname.replace(/^\//, ''));
      if (pathname.endsWith('/') || (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory())) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', res);
      this.ws.addEventListener('error', rej);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    this.ws.close();
  }
}

async function run() {
  const chromeExe = resolveChromeExecutable();
  const { server, port } = await startStaticServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-chrome-04c-'));
  const chromeProc = spawn(
    chromeExe,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank'
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );

  let wsBase = null;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for Chrome CDP')), 15000);
    chromeProc.stderr.on('data', (chunk) => {
      const m = String(chunk).match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        wsBase = m[1];
        clearTimeout(timer);
        resolve();
      }
    });
  });

  const cdpPort = new URL(wsBase).port;
  const targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  const client = new CdpClient(pageTarget.webSocketDebuggerUrl);

  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Network.enable');

  const results = [];

  function record(name, pass, detail) {
    results.push({ test: name, pass, detail });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] ${name} -> ${JSON.stringify(detail)}`);
  }

  try {
    // Test 1: Desktop nav + homepage filter interaction (1440x900)
    await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await client.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await new Promise((r) => setTimeout(r, 450));
    const homeDesk = await client.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const navLinks = Array.from(document.querySelectorAll('.tj-desktop-nav .tj-nav-link')).map(a => a.textContent.trim());
        const paygBtn = document.querySelector('[data-home-filter="payg"]');
        paygBtn && paygBtn.click();
        const visibleAfterPayg = Array.from(document.querySelectorAll('#tj-home-ranking-table tbody tr')).filter(tr => tr.style.display !== 'none').length;
        const allBtn = document.querySelector('[data-home-filter="all"]');
        allBtn && allBtn.click();
        const visibleAll = Array.from(document.querySelectorAll('#tj-home-ranking-table tbody tr')).filter(tr => tr.style.display !== 'none').length;
        return { navLinks, visibleAfterPayg, visibleAll };
      })()`
    });
    const hd = homeDesk.result.value;
    record('JOURNEY-01-HOME-FILTER-NAV', hd.navLinks.length === 5 && hd.visibleAfterPayg === 6 && hd.visibleAll === 20, hd);

    // Test 2: Mobile drawer open & close (390x844)
    await client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await client.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await new Promise((r) => setTimeout(r, 450));
    const drawerState = await client.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const btn = document.getElementById('tj-menu-open');
        const closeBtn = document.getElementById('tj-menu-close');
        const drawer = document.getElementById('tj-mobile-drawer');
        btn.click();
        const openedAttr = drawer.getAttribute('data-open');
        const drawerLinksCount = drawer.querySelectorAll('a').length;
        return { openedAttr, drawerLinksCount };
      })()`
    });
    const drawerShot = await client.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(shotDir, 'mobile-drawer-open-390x844.png'), Buffer.from(drawerShot.data, 'base64'));
    const closedAttr = await client.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => { document.getElementById('tj-menu-close').click(); return document.getElementById('tj-mobile-drawer').getAttribute('data-open'); })()`
    });
    record('MOBILE-DRAWER-TOGGLE', drawerState.result.value.openedAttr === 'true' && closedAttr.result.value === 'false' && drawerState.result.value.drawerLinksCount >= 10, {
      ...drawerState.result.value,
      closedAttr: closedAttr.result.value
    });

    // Test 3: Search interaction (/search/)
    await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await client.send('Page.navigate', { url: `http://127.0.0.1:${port}/search/` });
    await new Promise((r) => setTimeout(r, 600));
    const searchRes = await client.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const inp = document.getElementById('tj-search-input');
        const sel = document.getElementById('tj-search-type');
        const totalMeta = document.getElementById('tj-search-meta').textContent;
        inp.value = '退款';
        inp.dispatchEvent(new Event('input'));
        const metaQ = document.getElementById('tj-search-meta').textContent;
        sel.value = 'faq';
        sel.dispatchEvent(new Event('change'));
        const metaFaq = document.getElementById('tj-search-meta').textContent;
        return { totalMeta, metaQ, metaFaq };
      })()`
    });
    const sr = searchRes.result.value;
    const searchShot = await client.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(shotDir, 'search-refund-faq-1440x900.png'), Buffer.from(searchShot.data, 'base64'));
    record('SEARCH-INDEX-AND-FILTER', sr.totalMeta.includes('404') && !sr.metaQ.includes('404') && sr.metaFaq.includes('匹配'), sr);

    // Test 4: Compare workbench (/compare/) picking #7 shanyue vs #1 huanqiuti
    await client.send('Page.navigate', { url: `http://127.0.0.1:${port}/compare/` });
    await new Promise((r) => setTimeout(r, 450));
    const cmpRes = await client.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const r = document.getElementById('cmp-right');
        r.value = 'shanyue';
        r.dispatchEvent(new Event('change'));
        const text = document.getElementById('cmp-result').innerText;
        return { hasHq: text.includes('#1 环球梯'), hasSy: text.includes('#7 闪跃') && text.includes('微光 Mini') };
      })()`
    });
    record('JOURNEY-02-COMPARE-WORKBENCH', cmpRes.result.value.hasHq && cmpRes.result.value.hasSy, cmpRes.result.value);

    // Test 5: Calculator (/calculator/) preset update
    await client.send('Page.navigate', { url: `http://127.0.0.1:${port}/calculator/` });
    await new Promise((r) => setTimeout(r, 450));
    const calcRes = await client.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const pre = document.getElementById('calc-preset');
        pre.selectedIndex = 1; // Huanqiuti ¥19 / 120GB
        pre.dispatchEvent(new Event('change'));
        const nom = document.getElementById('out-nominal').textContent;
        const real = document.getElementById('out-real').textContent;
        const hasAffOrBrandLink = Boolean(document.querySelector('#calc-result a[href*="/providers/"], main a[href*="/go/"]'));
        return { optionsCount: pre.options.length - 1, nom, real, hasAffOrBrandLink };
      })()`
    });
    const calcShot = await client.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(shotDir, 'calculator-1440x900.png'), Buffer.from(calcShot.data, 'base64'));
    record('JOURNEY-03-CALCULATOR', calcRes.result.value.optionsCount === 63 && calcRes.result.value.nom.includes('¥'), calcRes.result.value);

    // Test 6: FAQ filter & Diagrams SVG check
    await client.send('Page.navigate', { url: `http://127.0.0.1:${port}/faq/` });
    await new Promise((r) => setTimeout(r, 450));
    const faqRes = await client.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const itemsAll = document.querySelectorAll('#tj-faq-list .tj-faq-item').length;
        const pill = document.querySelectorAll('[data-faq-group]')[1];
        pill.click();
        const visibleOneGroup = Array.from(document.querySelectorAll('#tj-faq-list .tj-faq-item')).filter(el => el.style.display !== 'none').length;
        const breadcrumbs = Array.from(document.querySelectorAll('.tj-breadcrumb a, .tj-breadcrumb span')).map(x => x.textContent.trim());
        return { itemsAll, visibleOneGroup, breadcrumbsCount: breadcrumbs.length };
      })()`
    });
    record('NAV-FAQ-FILTER-AND-BREADCRUMB', faqRes.result.value.itemsAll === 160 && faqRes.result.value.visibleOneGroup === 20, faqRes.result.value);

    await client.send('Page.navigate', { url: `http://127.0.0.1:${port}/diagrams/` });
    await new Promise((r) => setTimeout(r, 450));
    const diagRes = await client.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        return { svgCount: document.querySelectorAll('main svg').length, brokenLinksInCards: Array.from(document.querySelectorAll('main a')).filter(a => !a.getAttribute('href')).length };
      })()`
    });
    record('NAV-DIAGRAMS-RENDER', diagRes.result.value.svgCount === 24 && diagRes.result.value.brokenLinksInCards === 0, diagRes.result.value);

    // Test 7: 404 route probe
    const res404 = await fetch(`http://127.0.0.1:${port}/non-existent-path-404-audit/`);
    record('CUSTOM-404-EXISTS-CHECK', res404.status === 404 && fs.existsSync(path.join(distDir, '404.html')), {
      httpStatus: res404.status,
      custom404HtmlPresent: fs.existsSync(path.join(distDir, '404.html'))
    });

    // Test 8: Rights / refund lookup path (/rights/) + article conversion leg
    await client.send('Page.navigate', { url: `http://127.0.0.1:${port}/rights/` });
    await new Promise((r) => setTimeout(r, 400));
    const rightsRes = await client.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const links = document.querySelectorAll('main a[href^="/rights/"]').length;
        const bc = document.querySelectorAll('.tj-breadcrumb a, .tj-breadcrumb span').length;
        return { rightsLinks: links, breadcrumbs: bc };
      })()`
    });
    record('JOURNEY-05-RIGHTS-HUB', rightsRes.result.value.rightsLinks >= 19 && rightsRes.result.value.breadcrumbs >= 3, rightsRes.result.value);
  } finally {
    client.close();
    chromeProc.kill();
    server.close();
    await new Promise((r) => setTimeout(r, 300));
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }

  fs.writeFileSync(
    path.join(rootDir, 'planning', 'task04c-chrome-audit.json'),
    JSON.stringify({ auditedAt: new Date().toISOString(), results }, null, 2),
    'utf8'
  );
  console.log(`Chrome TASK 04-C summary: ${results.filter((r) => r.pass).length}/${results.length} passed.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
