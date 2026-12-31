import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

const artifactDir =
  process.env.SCREENSHOT_DIR ||
  'C:\\Users\\hocsinh\\.gemini\\antigravity-cli\\brain\\9d928405-09ab-4110-a5df-b4e1121b7078\\scratch';

fs.mkdirSync(artifactDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
};

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const safePath = urlPath === '/' ? '/index.html' : urlPath;
      const fullPath = path.join(distDir, path.normalize(safePath));
      if (!fullPath.startsWith(distDir) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

function findBrowser() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Could not find Edge or Chrome executable for E2E verification.');
}

async function waitForJson(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.errors = [];
  }

  async open() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.errors.push(`PAGE_ERROR: ${msg.params.exceptionDetails?.text || 'unknown'}`);
      } else if (msg.method === 'Log.entryAdded' && msg.params.entry?.level === 'error') {
        const txt = msg.params.entry.text || '';
        // Ignore offline Google Fonts error in sandboxed browser run
        if (!/fonts\.googleapis\.com|fonts\.gstatic\.com|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED/i.test(txt)) {
          this.errors.push(`CONSOLE_ERROR: ${txt}`);
        }
      }
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expr) {
    const res = await this.send('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval exception: ${res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }

  async screenshot(filePath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
  }

  close() {
    this.ws.close();
  }
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('dist/index.html missing — run npm run build first.');
  }

  const { server, port } = await startStaticServer();
  const baseUrl = `http://127.0.0.1:${port}/`;
  const browserBin = findBrowser();
  const debugPort = 9222 + Math.floor(Math.random() * 500);
  const userDataDir = path.join(artifactDir, `cdp-profile-${debugPort}`);
  fs.mkdirSync(userDataDir, { recursive: true });

  const proc = spawn(
    browserBin,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu-sandbox',
      '--disable-dev-shm-usage',
      '--no-sandbox',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  proc.stderr?.on('data', (chunk) => {
    const s = chunk.toString().trim();
    if (s) console.log('[browser]', s.slice(0, 200));
  });
  console.log(`[verify-e2e] Launched ${browserBin} on CDP port ${debugPort}, serving ${baseUrl}`);

  let client = null;
  try {
    const targets = await waitForJson(`http://127.0.0.1:${debugPort}/json/list`);
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error('No debuggable browser page target found.');
    }

    client = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await client.open();
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Log.enable');

    // 1. Desktop 1440x900
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await client.send('Page.navigate', { url: baseUrl });
    await sleep(1200);

    const welcomeTitle = await client.eval(`document.getElementById('welcome-title')?.textContent?.trim()`);
    const welcomeYear = await client.eval(`document.getElementById('welcome-year')?.textContent?.trim()`);
    if (!welcomeTitle || !welcomeTitle.includes('Chúc Mừng Năm Mới') || welcomeYear !== '2027') {
      throw new Error(`Unexpected welcome title/year: ${welcomeTitle} / ${welcomeYear}`);
    }
    await client.screenshot(path.join(artifactDir, 'e2e-desktop-welcome.png'));

    // Enter Demo Mode
    await client.eval(`document.getElementById('btn-start-demo')?.click()`);
    await sleep(600);

    // Verify strict sequential order: step 5 must start disabled/locked while on step 1
    const step5LockedInitially = await client.eval(
      `document.querySelector('[data-demo-gesture="iloveyou"]')?.disabled === true`,
    );
    if (!step5LockedInitially) {
      throw new Error('Expected step 5 (iloveyou) to be locked before completing steps 1-4.');
    }

    // Trigger steps 1 -> 2 in strict order
    await client.eval(`document.querySelector('[data-demo-gesture="open_palm"]')?.click()`);
    await sleep(220);
    await client.eval(`document.querySelector('[data-demo-gesture="peace"]')?.click()`);
    await sleep(320);

    // Step 3a: Heart draw outline visible, step 4 still locked
    await client.screenshot(path.join(artifactDir, 'e2e-step3-heart-draw.png'));
    const step4LockedBeforeDraw = await client.eval(
      `document.querySelector('[data-demo-gesture="pinch_heart"]')?.disabled === true`,
    );
    if (!step4LockedBeforeDraw) {
      throw new Error('Expected step 4 (pinch_heart) to be locked before drawing the heart.');
    }

    // Complete heart outline (1st click on step 3 -> transitions to center target phase)
    await client.eval(`document.querySelector('[data-demo-gesture="index_point"]')?.click()`);
    await sleep(350);
    await client.screenshot(path.join(artifactDir, 'e2e-step3-heart-center.png'));

    const step4StillLockedBeforeCenter = await client.eval(
      `document.querySelector('[data-demo-gesture="pinch_heart"]')?.disabled === true`,
    );
    if (!step4StillLockedBeforeCenter) {
      throw new Error('Expected step 4 (pinch_heart) to stay locked until hand enters center of heart.');
    }

    // Complete center hold (2nd click on step 3 -> unlocks step 4 AND keeps heart visible!)
    await client.eval(`document.querySelector('[data-demo-gesture="index_point"]')?.click()`);
    await sleep(320);
    await client.screenshot(path.join(artifactDir, 'e2e-step4-ready-pinch.png'));
    await client.eval(`document.querySelector('[data-demo-gesture="pinch_heart"]')?.click()`);
    await sleep(320);

    const progressAfter = await client.eval(`document.getElementById('progress-text')?.textContent?.trim()`);
    if (progressAfter !== '4/7') {
      throw new Error(`Expected sequential progress 4/7 after steps 1-4, got ${progressAfter}`);
    }

    await client.screenshot(path.join(artifactDir, 'e2e-desktop-demo.png'));

    // Open Guide drawer screenshot check
    await client.eval(`document.getElementById('btn-guide')?.click()`);
    await sleep(300);
    await client.screenshot(path.join(artifactDir, 'e2e-desktop-guide.png'));
    await client.eval(`document.getElementById('guide-close')?.click()`);

    // Complete steps 5 -> 6 -> 7 in order to unlock and open Love Letter
    await client.eval(`document.querySelector('[data-demo-gesture="iloveyou"]')?.click()`);
    await sleep(220);
    await client.eval(`document.querySelector('[data-demo-gesture="fist_charge"]')?.click()`);
    await sleep(220);
    await client.eval(`document.querySelector('[data-demo-gesture="two_hand_heart"]')?.click()`);
    await sleep(880);
    await client.screenshot(path.join(artifactDir, 'e2e-letter-explosion.png'));
    await sleep(750);
    const letterVisible = await client.eval(
      `document.querySelector('.letter-backdrop')?.classList.contains('is-visible')`,
    );
    if (!letterVisible) {
      throw new Error('Love letter modal did not open after triggering two_hand_heart.');
    }
    await client.screenshot(path.join(artifactDir, 'e2e-desktop-letter.png'));
    await client.eval(`document.getElementById('letter-close')?.click()`);
    await sleep(350);

    // Open Share Studio, customize names, generate URL & verify QR canvas non-empty
    await client.eval(`document.getElementById('btn-share-top')?.click()`);
    await sleep(400);
    await client.eval(`
      const to = document.getElementById('gift-to');
      const from = document.getElementById('gift-from');
      const date = document.getElementById('gift-date');
      to.value = 'Khánh Quỳnh yêu dấu';
      from.value = 'Anh yêu';
      date.value = '2025-02-14';
      to.dispatchEvent(new Event('input', { bubbles: true }));
      from.dispatchEvent(new Event('input', { bubbles: true }));
      date.dispatchEvent(new Event('input', { bubbles: true }));
    `);
    await sleep(350);
    const shareUrl = await client.eval(`document.getElementById('studio-url-out')?.value`);
    if (!shareUrl || !shareUrl.includes('#gift=')) {
      throw new Error(`Expected share URL with #gift= hash, got: ${shareUrl}`);
    }
    const qrHasPixels = await client.eval(`(() => {
      const c = document.getElementById('studio-qr-canvas');
      if (!c) return false;
      const ctx = c.getContext('2d');
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] < 100) dark++;
      return dark > 200;
    })()`);
    if (!qrHasPixels) {
      throw new Error('QR code canvas appears empty.');
    }
    await client.screenshot(path.join(artifactDir, 'e2e-desktop-studio.png'));

    // 2. Navigate directly to personalized #gift= link on Mobile 390x844
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await client.send('Page.navigate', { url: 'about:blank' });
    await sleep(250);
    await client.send('Page.navigate', { url: shareUrl });
    await sleep(1000);

    const welcomeToText = await client.eval(`document.getElementById('welcome-to')?.textContent?.trim()`);
    if (!welcomeToText?.includes('Khánh Quỳnh yêu dấu') || !welcomeToText?.includes('Anh yêu')) {
      throw new Error(`Personalized recipient greeting mismatch: ${welcomeToText}`);
    }
    await client.screenshot(path.join(artifactDir, 'e2e-mobile-welcome.png'));

    // Mobile Demo Mode (start with Step 1: open_palm)
    await client.eval(`document.getElementById('btn-start-demo')?.click()`);
    await sleep(400);
    await client.eval(`document.querySelector('[data-demo-gesture="open_palm"]')?.click()`);
    await sleep(550);
    await client.screenshot(path.join(artifactDir, 'e2e-mobile-demo.png'));

    // Check overflow on mobile
    const overflowX = await client.eval(`document.documentElement.scrollWidth > window.innerWidth + 2`);
    if (overflowX) {
      throw new Error('Detected horizontal overflow on mobile 390px viewport.');
    }

    if (client.errors.length > 0) {
      throw new Error(`Browser errors detected:\n${client.errors.join('\n')}`);
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          progressAfter,
          welcomeToText,
          shareUrlLength: shareUrl.length,
          screenshotsDir: artifactDir,
        },
        null,
        2,
      ),
    );
  } finally {
    client?.close();
    proc.kill();
    server.close();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[verify-e2e] FAILED:', err.message);
    process.exit(1);
  });
