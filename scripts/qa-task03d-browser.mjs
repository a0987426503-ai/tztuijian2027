import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const shotDir = path.join(rootDir, 'planning', 'task03d-screenshots');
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
  const cdpPort = 9733 + Math.floor(Math.random() * 400);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-chrome-03d-'));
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
    { name: 'desktop-1440x900', width: 1440, height: 900 },
    { name: 'tablet-768x1024', width: 768, height: 1024 },
    { name: 'mobile-390x844', width: 390, height: 844 },
    { name: 'mobile-360x800', width: 360, height: 800 }
  ];

  const routes = [
    { key: 'tj061-guangnianti-coupon', path: '/providers/guides/guangnianti-coupon-gnt80-risk-and-after-sales/', shot: false, expectProse: true },
    { key: 'tj062-kexin-review', path: '/providers/guides/kexin-rank17-review-and-pricing-audit/', shot: false, expectProse: true },
    { key: 'tj064-sujie-review', path: '/providers/guides/sujie-rank18-review-and-pricing-audit/', shot: true, expectProse: true },
    { key: 'tj066-bianyuan-review', path: '/providers/guides/bianyuan-rank19-review-and-pricing-audit/', shot: false, expectProse: true },
    { key: 'tj068-kuaili-review', path: '/providers/guides/kuaili-rank20-review-and-pricing-audit/', shot: false, expectProse: true },
    { key: 'tj070-yinxingren-payg', path: '/providers/guides/yinxingren-lifetime-payg-160g-229rmb-audit/', shot: false, expectProse: true },
    { key: 'tj072-lingdongyun-payg', path: '/providers/guides/lingdongyun-lifetime-payg-150g-199rmb-audit/', shot: true, expectProse: true },
    { key: 'tj073-tiziyun-payg', path: '/providers/guides/tiziyun-lifetime-payg-120g-169rmb-audit/', shot: false, expectProse: true },
    { key: 'tj075-langwang-payg', path: '/providers/guides/langwang-lifetime-payg-180g-239rmb-audit/', shot: false, expectProse: true },
    { key: 'tj076-dalaoyun-vs-yunjixiexian', path: '/providers/guides/dalaoyun-vs-yunjixiexian-head-to-head/', shot: true, expectProse: true },
    { key: 'tj079-jilian-vs-guangsuyun', path: '/providers/guides/jilian-99-vs-guangsuyun-18-comparison/', shot: false, expectProse: true },
    { key: 'tj081-skeleton-guard', path: '/providers/guides/yinxingren-vs-feiv-lifetime-payg-compare/', shot: false, expectProse: false }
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
        await new Promise((res) => setTimeout(res, 550));

        const evalRes = await cdp.send('Runtime.evaluate', {
          expression: `(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            h1Text: document.querySelector('h1')?.textContent?.trim() || '',
            proseCount: document.querySelectorAll('.tj-prose').length
          }))()`,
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
        const proseMatch = r.expectProse ? dom.proseCount > 0 : dom.proseCount === 0;
        const ok = !overflow && consoleErrors.length === 0 && failedRequests.length === 0 && dom.h1Text.length > 0 && proseMatch;

        let screenshotFile = null;
        if (r.shot && (vp.name === 'desktop-1440x900' || vp.name === 'mobile-390x844')) {
          const shotData = await cdp.send('Page.captureScreenshot', { format: 'png' });
          screenshotFile = `${r.key}-${vp.name}.png`;
          fs.writeFileSync(path.join(shotDir, screenshotFile), Buffer.from(shotData.data, 'base64'));
        }

        report.push({
          route: r.path,
          viewport: vp.name,
          scrollWidth: dom.scrollWidth,
          innerWidth: dom.innerWidth,
          overflow,
          consoleErrors: consoleErrors.length,
          failedRequests: failedRequests.length,
          h1Ok: dom.h1Text.length > 0,
          proseLoaded: dom.proseCount > 0,
          proseMatch,
          screenshotFile,
          pass: ok
        });
      }
    }

    const totalChecks = report.length;
    const passedChecks = report.filter((x) => x.pass).length;
    console.log('=== TASK 03-D CHROME 4-VIEWPORT ARTICLE QA ===');
    for (const item of report) {
      console.log(`[${item.pass ? 'PASS' : 'FAIL'}] ${item.viewport} | ${item.route} -> width=${item.scrollWidth}/${item.innerWidth}, err=${item.consoleErrors}, netErr=${item.failedRequests}, prose=${item.proseLoaded} (expected=${item.proseMatch})${item.screenshotFile ? `, shot=${item.screenshotFile}` : ''}`);
    }
    console.log(`Summary: ${passedChecks}/${totalChecks} article viewport checks passed.`);

    fs.writeFileSync(path.join(rootDir, 'planning', 'task03d-chrome-qa-report.json'), JSON.stringify({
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
