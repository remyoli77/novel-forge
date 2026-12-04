/**
 * CI 启动自检：在随机空闲端口、临时数据库上拉起服务，确认 /api/health 可用。
 * 三平台通用（Windows / macOS / Linux），退出码 0 = 通过。
 *
 * 运行：npm run ci:health
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-forge-ci-'));
const dbFile = path.join(temp, 'ci.db');
const secretsFile = path.join(temp, 'secrets.json');

async function freePort() {
  const srv = net.createServer();
  await new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', resolve);
  });
  const port = srv.address().port;
  await new Promise((resolve) => srv.close(resolve));
  return port;
}

const port = await freePort();
const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs')], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(port), NOVEL_DB: dbFile, NOVEL_SECRETS: secretsFile },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});
let stdout = '';
let stderr = '';
child.stdout.on('data', (d) => { stdout += d; });
child.stderr.on('data', (d) => { stderr += d; });

let health = null;
const deadline = Date.now() + 20000;
while (Date.now() < deadline) {
  if (child.exitCode != null) break;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    if (res.ok) {
      health = await res.json();
      break;
    }
  } catch {}
  await new Promise((r) => setTimeout(r, 250));
}

if (health?.ok) {
  console.log(`health ok · provider=${health.provider || 'unknown'} · port=${port}`);
} else {
  console.error('health check failed');
  console.error(stderr || stdout || 'no server output');
}

if (child.exitCode == null) {
  child.kill();
  await Promise.race([once(child, 'exit'), new Promise((r) => setTimeout(r, 4000))]);
}
if (child.exitCode == null) {
  child.kill('SIGKILL');
  await Promise.race([once(child, 'exit'), new Promise((r) => setTimeout(r, 2000))]);
}
try {
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
} catch {}

process.exit(health?.ok ? 0 : 1);
