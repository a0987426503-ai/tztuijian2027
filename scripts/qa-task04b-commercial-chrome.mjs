import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const shotDir = path.join(rootDir, 'planning', 'task04b-screenshots');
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

const ROUTES = [
  { path: '/', tag: 'home-commercial', expectHeroCount: 1, expectCardsMin: 0 },
  { path: '/rankings/', tag: 'rankings', expectHeroCount: 1, expectCardsMin: 19 },
  { path: '/providers/', tag: 'providers-index', expectHeroCount: 1, expectCardsMin: 19 },
  { path: '/providers/huanqiuti/', tag: 'provider-huanqiuti', expectHeroCount: 1, expectCardsMin: 0 },
  { path: '/providers/shanyue/', tag: 'provider-shanyue', expectHeroCount: 0, expectCardsMin: 0 },
  { path: '/compare/', tag: 'compare', expectHeroCount: 0, expectCardsMin: 0 },
  { path: '/deals/', tag: 'deals', expectHeroCount: 0, expectCardsMin: 0 },
  { path: '/go/huanqiuti/', tag: 'go-huanqiuti', expectHeroCount: 0, expectCardsMin: 0 },
  { path: '/go/shanyue/', tag: 'go-shanyue', expectHeroCount: 0, expectCardsMin: 0 }
];

const VIEWPORTS = [
  { name: 'mobile-390x844', width: 390, height: 844 },
  { name: 'mobile-360x800', width: 360, height: 800 },
  { name: 'tablet-768x1024', width: 768, height: 1024 },
  { name: 'desktop-1440x900', width: 1440, height: 900 }
];

async function run() {
  const chromeExe = resolveChromeExecutable();
  const { server, port } = await startStaticServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-chrome-04b-'));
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
  let passed = 0;

  try {
    for (const vp of VIEWPORTS) {
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.width < 768
      });

      for (const rt of ROUTES) {
        client.events.length = 0;
        await client.send('Page.navigate', { url: `http://127.0.0.1:${port}${rt.path}` });
        await new Promise((r) => setTimeout(r, 450));

        const evalRes = await client.send('Runtime.evaluate', {
          returnByValue: true,
          expression: `(() => {
            const heroCount = document.querySelectorAll('.tj-hero-featured, .tj-featured-tag').length > 0
              ? document.querySelectorAll('.tj-featured-tag').length
              : 0;
            const stdCardsCount = document.querySelectorAll('[data-brand-card]').length;
            const overflow = document.documentElement.scrollWidth > window.innerWidth;
            const uncontainedTables = Array.from(document.querySelectorAll('table')).filter((t) => !t.closest('.tj-table-wrap')).length;
            const footerDisclosureOk = (document.querySelector('.tj-footer')?.innerText || '').includes('合作关系不影响既定第 1 名主推规则');
            const goExtLink = document.querySelector('a[target="_blank"]');
            const goRel = goExtLink ? (goExtLink.getAttribute('rel') || '') : null;
            return {
              scrollWidth: document.documentElement.scrollWidth,
              innerWidth: window.innerWidth,
              overflow,
              heroTagsCount: heroCount,
              stdCardsCount,
              uncontainedTables,
              footerDisclosureOk,
              goRel
            };
          })()`
        });

        const metrics = evalRes.result.value;
        const consoleErrors = client.events.filter(
          (e) =>
            (e.method === 'Runtime.exceptionThrown') ||
            (e.method === 'Console.messageAdded' && e.params?.message?.level === 'error')
        ).length;
        const failedRequests = client.events.filter(
          (e) => e.method === 'Network.loadingFailed' && e.params?.errorText !== 'net::ERR_ABORTED'
        ).length;

        let shotFile = null;
        if (
          (vp.name === 'mobile-390x844' || vp.name === 'desktop-1440x900') &&
          ['home-commercial', 'rankings', 'provider-huanqiuti', 'provider-shanyue', 'deals', 'go-shanyue'].includes(rt.tag)
        ) {
          const shot = await client.send('Page.captureScreenshot', { format: 'png' });
          shotFile = `${rt.tag}-${vp.name}.png`;
          fs.writeFileSync(path.join(shotDir, shotFile), Buffer.from(shot.data, 'base64'));
        }

        const heroOk = metrics.heroTagsCount === rt.expectHeroCount;
        const cardsOk = metrics.stdCardsCount >= rt.expectCardsMin;
        const goOk = rt.path.startsWith('/go/')
          ? metrics.goRel !== null && ['nofollow', 'sponsored', 'noopener', 'noreferrer'].every((k) => metrics.goRel.includes(k))
          : true;

        const pass =
          !metrics.overflow &&
          metrics.uncontainedTables === 0 &&
          metrics.footerDisclosureOk &&
          heroOk &&
          cardsOk &&
          goOk &&
          consoleErrors === 0 &&
          failedRequests === 0;
        if (pass) passed++;

        const row = { route: rt.path, viewport: vp.name, ...metrics, heroOk, cardsOk, goOk, consoleErrors, failedRequests, screenshotFile: shotFile, pass };
        results.push(row);
        console.log(`[${pass ? 'PASS' : 'FAIL'}] ${vp.name} | ${rt.path} -> hero=${metrics.heroTagsCount}(exp=${rt.expectHeroCount}), cards=${metrics.stdCardsCount}, overflow=${metrics.overflow}, err=${consoleErrors}`);
      }
    }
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
    path.join(rootDir, 'planning', 'task04b-chrome-audit.json'),
    JSON.stringify({ auditedAt: new Date().toISOString(), totalChecks: results.length, passedChecks: passed, results }, null, 2),
    'utf8'
  );
  console.log(`Chrome TASK 04-B commercial QA: ${passed}/${results.length} passed.`);
  if (passed !== results.length) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
