import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const wasmSrcDir = path.join(rootDir, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const wasmDestDir = path.join(rootDir, 'public', 'wasm');
const modelsDir = path.join(rootDir, 'public', 'models');
const modelDestPath = path.join(modelsDir, 'hand_landmarker.task');

const MODEL_URLS = [
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task',
];

function copyWasmFiles() {
  if (!fs.existsSync(wasmSrcDir)) {
    console.warn(`[setup-assets] Warning: ${wasmSrcDir} not found. Run npm install first.`);
    return false;
  }
  fs.mkdirSync(wasmDestDir, { recursive: true });
  const entries = fs.readdirSync(wasmSrcDir);
  let count = 0;
  for (const entry of entries) {
    const src = path.join(wasmSrcDir, entry);
    const dest = path.join(wasmDestDir, entry);
    if (fs.statSync(src).isFile()) {
      fs.copyFileSync(src, dest);
      count++;
    }
  }
  console.log(`[setup-assets] Copied ${count} MediaPipe WASM runtime files to public/wasm/.`);
  return true;
}

function downloadFile(url, destPath, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) {
      reject(new Error('Too many redirects'));
      return;
    }
    const req = https.get(url, { timeout: 30000 }, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        downloadFile(res.headers.location, destPath, redirects + 1).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        return;
      }
      const tmpPath = `${destPath}.tmp`;
      const file = fs.createWriteStream(tmpPath);
      res.pipe(file);
      file.on('finish', () => {
        file.close(() => {
          fs.renameSync(tmpPath, destPath);
          resolve();
        });
      });
      file.on('error', (err) => {
        file.close(() => {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
          reject(err);
        });
      });
    });
    req.on('timeout', () => {
      req.destroy(new Error(`Timeout downloading ${url}`));
    });
    req.on('error', reject);
  });
}

async function ensureModel() {
  fs.mkdirSync(modelsDir, { recursive: true });
  if (fs.existsSync(modelDestPath)) {
    const size = fs.statSync(modelDestPath).size;
    if (size > 500_000) {
      console.log(`[setup-assets] hand_landmarker.task already present (${(size / 1024 / 1024).toFixed(2)} MB).`);
      return;
    }
  }

  let lastErr = null;
  for (const url of MODEL_URLS) {
    try {
      console.log(`[setup-assets] Downloading hand_landmarker.task from ${url} ...`);
      await downloadFile(url, modelDestPath);
      const size = fs.statSync(modelDestPath).size;
      if (size < 500_000) {
        fs.unlinkSync(modelDestPath);
        throw new Error(`Downloaded model too small (${size} bytes)`);
      }
      console.log(`[setup-assets] Saved public/models/hand_landmarker.task (${(size / 1024 / 1024).toFixed(2)} MB).`);
      return;
    } catch (err) {
      lastErr = err;
      console.warn(`[setup-assets] Failed from ${url}: ${err.message}`);
    }
  }
  throw lastErr ?? new Error('Unable to download hand_landmarker.task');
}

async function main() {
  const copied = copyWasmFiles();
  await ensureModel();
  if (!copied) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[setup-assets] Error:', err.message);
  process.exit(1);
});
