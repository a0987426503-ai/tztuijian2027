import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const shotDir = path.join(rootDir, 'planning', 'task04a-screenshots');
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

async function waitForPort(port, retries = 40) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) return await res.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Chrome CDP port did not start in time.');
}

async function main() {
  const { server, port } = await startStaticServer();
  const baseUrl = `http://127.0.0.1:${port}`;
  const cdpPort = 9833 + Math.floor(Math.random() * 400);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-chrome-04a-'));
  const chromeExe = resolveChromeExecutable();

  const chrome = spawn(chromeExe, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank'
  ], { stdio: 'ignore' });

  const viewports = [
    { name: 'mobile-390x844', width: 390, height: 844 },
    { name: 'mobile-360x800', width: 360, height: 800 },
    { name: 'tablet-768x1024', width: 768, height: 1024 },
    { name: 'desktop-1440x900', width: 1440, height: 900 }
  ];

  // Sample across ALL 8 categories + hub/brand/tool pages, focusing on tables, code blocks, long headlines
  const routes = [
    { key: 'cat01-tj001', path: '/decisions/tizituijian-2027-ranking-methodology/', shot: false },
    { key: 'cat02-tj018', path: '/huanqiuti/huanqiuti-12-plans-full-audit-and-pending-fields/', shot: true },
    { key: 'cat03-tj029', path: '/providers/guides/shanyue-rank7-standard-overview-and-iplc/', shot: false },
    { key: 'cat04-tj107', path: '/clients/singbox-111-rule-actions-json-guide/', shot: true },
    { key: 'cat05-tj133', path: '/diagnostics/fix-yaml-parse-error-and-old-core-vless-error/', shot: false },
    { key: 'cat06-tj142', path: '/audits/desktop-traffic-audit-windows-macos-steal-fix/', shot: true },
    { key: 'cat07-tj160', path: '/rights/20-providers-after-sales-and-refund-comparison/', shot: false },
    { key: 'cat08-tj182', path: '/scenarios/campus-8021x-web-auth-disconnect-and-whitelist/', shot: false },
    { key: 'cat08-tj189', path: '/scenarios/developer-github-docker-and-cli-ai-split-rules/', shot: false },
    { key: 'topics-hub', path: '/topics/', shot: true }
  ];

  const report = [];
  let cdp;

  try {
    const targets = await waitForPort(cdpPort);
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');

    for (const vp of viewports) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.width < 768
      });

      for (const r of routes) {
        cdp.events.length = 0;
        await cdp.send('Page.navigate', { url: `${baseUrl}${r.path}` });
        await new Promise((res) => setTimeout(res, 450));

        const evalRes = await cdp.send('Runtime.evaluate', {
          expression: `(() => {
            const p = document.querySelector('.tj-prose p') || document.querySelector('main p');
            const cs = p ? getComputedStyle(p) : null;
            const fontSize = cs ? parseFloat(cs.fontSize) : 0;
            const lineHeight = cs ? parseFloat(cs.lineHeight) : 0;
            const tables = [...document.querySelectorAll('table')];
            const uncontainedTables = tables.filter(t => t.getBoundingClientRect().right > window.innerWidth + 1 && getComputedStyle(t.parentElement).overflowX !== 'auto').length;
            const pres = [...document.querySelectorAll('pre')];
            const overflowPres = pres.filter(pr => pr.getBoundingClientRect().width > window.innerWidth + 1).length;
            const navLinksWrapOk = !document.querySelector('.tj-site-header') || document.querySelector('.tj-site-header').getBoundingClientRect().height < 120;
            return {
              scrollWidth: document.documentElement.scrollWidth,
              innerWidth: window.innerWidth,
              h1Count: document.querySelectorAll('h1').length,
              fontSize: Math.round(fontSize * 10) / 10,
              lineHeightRatio: fontSize > 0 ? Math.round((lineHeight / fontSize) * 100) / 100 : 0,
              tableCount: tables.length,
              uncontainedTables,
              preCount: pres.length,
              overflowPres,
              navLinksWrapOk
            };
          })()`,
          returnByValue: true
        });
        const dom = evalRes.result.value;

        const consoleErrors = cdp.events.filter(
          (e) => (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') ||
                 e.method === 'Runtime.exceptionThrown'
        );
        const failedRequests = cdp.events.filter(
          (e) => e.method === 'Network.responseReceived' && e.params.response.status >= 400
        );

        const overflow = dom.scrollWidth > vp.width || dom.innerWidth > vp.width;
        const ok =
          !overflow &&
          consoleErrors.length === 0 &&
          failedRequests.length === 0 &&
          dom.h1Count === 1 &&
          dom.fontSize >= 14 &&
          dom.lineHeightRatio >= 1.5 &&
          dom.uncontainedTables === 0 &&
          dom.overflowPres === 0 &&
          dom.navLinksWrapOk;

        let screenshotFile = null;
        if (r.shot && (vp.name === 'mobile-390x844' || vp.name === 'desktop-1440x900')) {
          const shotData = await cdp.send('Page.captureScreenshot', { format: 'png' });
          screenshotFile = `${r.key}-${vp.name}.png`;
          fs.writeFileSync(path.join(shotDir, screenshotFile), Buffer.from(shotData.data, 'base64'));
        }

        report.push({
          route: r.path,
          viewport: vp.name,
          ...dom,
          overflow,
          consoleErrors: consoleErrors.length,
          failedRequests: failedRequests.length,
          screenshotFile,
          pass: ok
        });
      }
    }

    const totalChecks = report.length;
    const passedChecks = report.filter((x) => x.pass).length;
    console.log('=== TASK 04-A CHROME READING & MOBILE AUDIT ===');
    for (const item of report) {
      console.log(`[${item.pass ? 'PASS' : 'FAIL'}] ${item.viewport} | ${item.route} -> w=${item.scrollWidth}/${item.innerWidth}, font=${item.fontSize}px (${item.lineHeightRatio}x), tables=${item.tableCount}(bad=${item.uncontainedTables}), pres=${item.preCount}(bad=${item.overflowPres}), err=${item.consoleErrors}, netErr=${item.failedRequests}`);
    }
    console.log(`Summary: ${passedChecks}/${totalChecks} checks passed.`);

    fs.writeFileSync(path.join(rootDir, 'planning', 'task04a-chrome-audit.json'), JSON.stringify({
      auditedAt: new Date().toISOString(),
      viewports,
      totalChecks,
      passedChecks,
      results: report
    }, null, 2), 'utf8');

    if (passedChecks !== totalChecks) process.exitCode = 1;
  } finally {
    try { cdp?.close(); } catch {}
    try { chrome.kill('SIGKILL'); } catch {}
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main();
