import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const shotDir = path.join(rootDir, 'planning', 'task04c1-screenshots');
fs.mkdirSync(shotDir, { recursive: true });

const providers = JSON.parse(fs.readFileSync(path.join(rootDir, 'src', 'data', 'core', 'providers.json'), 'utf8')).providers;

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
        const custom404 = path.join(distDir, '404.html');
        if (fs.existsSync(custom404)) {
          res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
          fs.createReadStream(custom404).pipe(res);
          return;
        }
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

const VIEWPORTS = [
  { name: 'mobile-390x844', width: 390, height: 844 },
  { name: 'mobile-360x800', width: 360, height: 800 },
  { name: 'tablet-768x1024', width: 768, height: 1024 },
  { name: 'desktop-1440x900', width: 1440, height: 900 }
];

async function run() {
  const chromeExe = resolveChromeExecutable();
  const { server, port } = await startStaticServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-chrome-04c1-'));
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

  const viewportResults = [];
  const brandCtaChecks = [];
  let searchFrom404Ok = false;

  try {
    // 1. Verify all 4 viewports on /calculator/ and /non-existent-url (custom 404.html)
    for (const vp of VIEWPORTS) {
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.width < 768
      });

      for (const route of ['/calculator/', '/this-page-does-not-exist-404/']) {
        client.events.length = 0;
        await client.send('Page.navigate', { url: `http://127.0.0.1:${port}${route}` });
        await new Promise((r) => setTimeout(r, 450));

        const evalRes = await client.send('Runtime.evaluate', {
          returnByValue: true,
          expression: `(() => {
            if (${JSON.stringify(route)} === '/calculator/') {
              const sel = document.getElementById('calc-preset');
              sel.selectedIndex = 1; // Huanqiuti
              sel.dispatchEvent(new Event('change'));
              const detailHref = document.getElementById('calc-brand-detail-link').getAttribute('href');
              const affHref = document.getElementById('calc-aff-link').getAttribute('href');
              const affRel = document.getElementById('calc-aff-link').getAttribute('rel') || '';
              return {
                overflow: document.documentElement.scrollWidth > window.innerWidth,
                h1Count: document.querySelectorAll('h1').length,
                detailHref,
                affHref,
                relOk: affRel.includes('nofollow') && affRel.includes('sponsored') && affRel.includes('noopener'),
                hasHeading: document.getElementById('calc-brand-heading').textContent
              };
            } else {
              const bodyText = document.body.innerText;
              const links = Array.from(document.querySelectorAll('main a')).map(a => a.getAttribute('href'));
              return {
                overflow: document.documentElement.scrollWidth > window.innerWidth,
                h1Count: document.querySelectorAll('h1').length,
                is404Page: bodyText.includes('404') && Boolean(document.getElementById('tj-404-search')),
                hasHome: links.includes('/'),
                hasRankings: links.includes('/rankings/'),
                hasProviders: links.includes('/providers/'),
                hasFaq: links.includes('/faq/')
              };
            }
          })()`
        });

        const m = evalRes.result.value;
        const consoleErrors = client.events.filter(
          (e) =>
            (e.method === 'Runtime.exceptionThrown') ||
            (e.method === 'Console.messageAdded' && e.params?.message?.level === 'error')
        ).length;
        const pass =
          !m.overflow &&
          m.h1Count === 1 &&
          consoleErrors === 0 &&
          (route === '/calculator/' ? m.detailHref === '/providers/huanqiuti/' && m.affHref === '/go/huanqiuti/' && m.relOk : m.is404Page && m.hasHome && m.hasRankings && m.hasProviders && m.hasFaq);

        let shotFile = null;
        if (vp.name === 'mobile-390x844' || vp.name === 'desktop-1440x900') {
          const shot = await client.send('Page.captureScreenshot', { format: 'png' });
          shotFile = `${route === '/calculator/' ? 'calculator-cta' : 'custom-404'}-${vp.name}.png`;
          fs.writeFileSync(path.join(shotDir, shotFile), Buffer.from(shot.data, 'base64'));
        }

        viewportResults.push({ route, viewport: vp.name, ...m, consoleErrors, screenshotFile: shotFile, pass });
        console.log(`[${pass ? 'PASS' : 'FAIL'}] ${vp.name} | ${route} -> ${JSON.stringify(m)}`);
      }
    }

    // 2. Verify all 20 brands sequentially on /calculator/ at desktop 1440x900
    await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await client.send('Page.navigate', { url: `http://127.0.0.1:${port}/calculator/` });
    await new Promise((r) => setTimeout(r, 450));

    for (const p of providers) {
      const res20 = await client.send('Runtime.evaluate', {
        returnByValue: true,
        expression: `(() => {
          const sel = document.getElementById('calc-preset');
          const optIdx = Array.from(sel.options).findIndex(o => {
            if (!o.value) return false;
            try { return JSON.parse(o.value).brandId === ${JSON.stringify(p.brandId)}; } catch { return false; }
          });
          sel.selectedIndex = optIdx;
          sel.dispatchEvent(new Event('change'));
          const detailHref = document.getElementById('calc-brand-detail-link').getAttribute('href');
          const affEl = document.getElementById('calc-aff-link');
          const affHref = affEl.getAttribute('href');
          const affClass = affEl.className;
          const badgeText = document.getElementById('calc-brand-badge').textContent.trim();
          const headingText = document.getElementById('calc-brand-heading').textContent.trim();
          const echoText = document.getElementById('calc-brand-result-echo').textContent.trim();
          return { optIdx, detailHref, affHref, affClass, badgeText, headingText, echoText };
        })()`
      });
      const r = res20.result.value;
      const featuredOk =
        p.brandId === 'huanqiuti'
          ? r.affClass.includes('tj-btn-featured') && r.badgeText.includes('唯一主推')
          : r.affClass.includes('tj-btn-primary') && !r.affClass.includes('tj-btn-featured') && !r.badgeText.includes('主推');
      const pass =
        r.optIdx > 0 &&
        r.detailHref === `/providers/${p.brandId}/` &&
        r.affHref === `/go/${p.brandId}/` &&
        r.headingText.includes(`#${p.rank} ${p.brandName}`) &&
        r.echoText.includes('有效真实') &&
        featuredOk;

      brandCtaChecks.push({ rank: p.rank, brandId: p.brandId, brandName: p.brandName, ...r, featuredOk, pass });
      if (p.brandId === 'shanyue') {
        const syShot = await client.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(shotDir, 'calculator-shanyue-rank7-1440x900.png'), Buffer.from(syShot.data, 'base64'));
      }
    }
    console.log(`Calculator 20-brand dynamic CTA check: ${brandCtaChecks.filter((x) => x.pass).length}/20 passed.`);

    // 3. Test submitting the search form on /404.html navigates cleanly to /search/?q=...
    await client.send('Page.navigate', { url: `http://127.0.0.1:${port}/404.html` });
    await new Promise((r) => setTimeout(r, 400));
    await client.send('Runtime.evaluate', {
      expression: `(() => {
        const inp = document.getElementById('tj-404-search');
        inp.value = '退款';
        inp.form.submit();
      })()`
    });
    await new Promise((r) => setTimeout(r, 700));
    const after404Search = await client.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `({ url: window.location.pathname + window.location.search, meta: document.getElementById('tj-search-meta')?.textContent || '' })`
    });
    const a4s = after404Search.result.value;
    searchFrom404Ok = a4s.url.startsWith('/search/') && a4s.meta.includes('67');
    console.log(`[${searchFrom404Ok ? 'PASS' : 'FAIL'}] 404-SEARCH-SUBMIT -> ${JSON.stringify(a4s)}`);
  } finally {
    client.close();
    chromeProc.kill();
    server.close();
    await new Promise((r) => setTimeout(r, 300));
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }

  const allPassed =
    viewportResults.every((r) => r.pass) &&
    brandCtaChecks.every((b) => b.pass) &&
    searchFrom404Ok;

  fs.writeFileSync(
    path.join(rootDir, 'planning', 'task04c1-chrome-audit.json'),
    JSON.stringify(
      {
        auditedAt: new Date().toISOString(),
        viewportChecksPassed: `${viewportResults.filter((r) => r.pass).length}/${viewportResults.length}`,
        brands20Passed: `${brandCtaChecks.filter((b) => b.pass).length}/20`,
        searchFrom404Ok,
        allPassed,
        viewportResults,
        brandCtaChecks
      },
      null,
      2
    ),
    'utf8'
  );
  if (!allPassed) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
