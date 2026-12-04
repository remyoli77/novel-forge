/**
 * 墨炉桌面启动器（零依赖，便携版）
 * - 本地服务未启动时拉起 server/index.mjs，并开启自动续跑
 * - 自动打开 Edge/Chrome 的 App 窗口；没有则退回默认浏览器
 * - `--stop` 停止由本启动器拉起的服务；`--no-open` 只启动服务
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA = process.env.NOVEL_DATA_DIR || path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 4477);
const URL = `http://127.0.0.1:${PORT}/`;
const PID_FILE = path.join(DATA, 'server.pid');
const LOG_FILE = path.join(DATA, 'desktop.log');
const PLATFORM = process.platform;
const IS_WIN = PLATFORM === 'win32';
const IS_MAC = PLATFORM === 'darwin';

fs.mkdirSync(DATA, { recursive: true });

async function healthy(timeout = 2000) {
  try {
    const res = await fetch(`${URL}api/health`, { signal: AbortSignal.timeout(timeout) });
    return res.ok;
  } catch { return false; }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function portOpen(port, timeout = 600) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      try { socket.destroy(); } catch {}
      resolve(v);
    };
    socket.setTimeout(timeout);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

function stop() {
  let pid = 0;
  try { pid = Number(fs.readFileSync(PID_FILE, 'utf8').trim()); } catch {}
  if (!pid) {
    console.log('没有记录到由启动器拉起的服务进程。');
    return;
  }
  try {
    process.kill(pid);
    console.log(`已停止墨炉服务（PID ${pid}）。`);
  } catch (e) {
    console.log(`停止失败：${e.message}`);
  }
  try { fs.unlinkSync(PID_FILE); } catch {}
}

function fromPath(names) {
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const name of names) {
    for (const dir of dirs) {
      const p = path.join(dir, name);
      try { if (fs.existsSync(p)) return p; } catch {}
    }
  }
  return '';
}

function findBrowser() {
  const candidates = [];
  if (IS_WIN) {
    candidates.push(
      process.env['ProgramFiles'] && path.join(process.env['ProgramFiles'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      process.env['ProgramFiles'] && path.join(process.env['ProgramFiles'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
      process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
      process.env['LOCALAPPDATA'] && path.join(process.env['LOCALAPPDATA'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
    );
  } else if (IS_MAC) {
    const home = process.env.HOME || '';
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      home && path.join(home, 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
      home && path.join(home, 'Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'),
    );
  } else {
    candidates.push(
      fromPath(['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable', 'brave-browser']),
      '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium', '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable',
      '/snap/bin/chromium',
    );
  }
  return candidates.filter(Boolean).find((p) => { try { return fs.existsSync(p); } catch { return false; } }) || '';
}

function openWindow() {
  const browser = findBrowser();
  if (browser) {
    try {
      const child = spawn(browser, [`--app=${URL}`, '--new-window', '--window-size=1440,960'], {
        detached: true, stdio: 'ignore', windowsHide: false,
      });
      child.unref();
      console.log(`已在 ${path.basename(browser)} 中打开墨炉。`);
      return;
    } catch {}
  }
  try {
    // Windows / macOS / Linux 各自的“用默认浏览器打开”命令
    const cmd = IS_WIN ? 'cmd' : IS_MAC ? 'open' : 'xdg-open';
    const args = IS_WIN ? ['/c', 'start', '', URL] : [URL];
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
    console.log(`已用默认浏览器打开墨炉：${URL}`);
  } catch (e) {
    console.log(`打开浏览器失败：${e.message}\n请手动访问 ${URL}`);
  }
}

async function startServer() {
  const fd = fs.openSync(LOG_FILE, 'a');
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs')], {
    cwd: ROOT,
    detached: true,
    windowsHide: IS_WIN,
    stdio: ['ignore', fd, fd],
    env: { ...process.env, NOVEL_AUTO_RESUME: '1' },
  });
  child.unref();
  fs.writeFileSync(PID_FILE, String(child.pid));
  console.log(`墨炉服务启动中（${PLATFORM}，PID ${child.pid}）…`);
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (await healthy()) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log(`服务未在 20 秒内就绪，请查看 ${LOG_FILE}`);
  return false;
}

const args = new Set(process.argv.slice(2));
if (args.has('--stop')) {
  stop();
  process.exit(0);
}

if (await healthy()) {
  console.log('墨炉服务已在运行。');
} else if (await portOpen(PORT)) {
  // 端口已被占用：可能是正在启动的服务，先等它就绪，避免重复拉起
  console.log(`端口 ${PORT} 已被占用，等待服务就绪…`);
  const deadline = Date.now() + 15000;
  let ok = false;
  while (Date.now() < deadline) {
    if (await healthy()) { ok = true; break; }
    await sleep(500);
  }
  if (!ok) {
    console.log(`端口 ${PORT} 被占用，但不是可用的墨炉服务；请先释放端口，或用 PORT=其他端口 启动。`);
    process.exit(1);
  }
  console.log('墨炉服务已就绪。');
} else {
  const ok = await startServer();
  if (!ok) process.exit(1);
}

if (!args.has('--no-open')) openWindow();
