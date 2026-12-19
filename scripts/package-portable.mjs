/**
 * 生成便携版 ZIP：只打包程序与文档，不打包 data/备份/测试产物。
 * 需要目标机器已有 Node.js 24+。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeZip } from '../server/zip.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

const INCLUDE_DIRS = ['server', 'web', 'scripts', 'tests', 'docs/screenshots', 'demo'];
const INCLUDE_FILES = [
  'package.json', 'README.md', 'README_FULL.md', 'LICENSE', 'COMMERCIAL.md', 'TRADEMARK.md',
  'CONTRIBUTING.md', 'config.example.json', 'ROADMAP_V3.md', 'ARCHITECTURE.md', 'DESIGN.md', 'docs/index.html', 'docs/PACKAGING.md', 'docs/P4-DECISIONS.md', 'docs/EVAL.md',
  '启动墨炉.vbs', '停止墨炉.vbs', '墨炉托盘.vbs', '安装墨炉.ps1', '卸载墨炉.ps1', '安装墨炉.vbs', '卸载墨炉.vbs',
];
const SKIP = new Set(['data', 'dist', 'node_modules', '.git', 'data.backup-20261117', '.local-secrets.json', '.secrets.json', '.env', '.env.local', 'export-open.mjs']);

function walk(dir, base = '') {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    const rel = base ? `${base}/${ent.name}` : ent.name;
    if (ent.isDirectory()) out.push(...walk(full, rel));
    else out.push({ name: rel, path: full });
  }
  return out;
}

fs.mkdirSync(DIST, { recursive: true });
const entries = [];
for (const d of INCLUDE_DIRS) {
  const full = path.join(ROOT, d);
  if (fs.existsSync(full)) entries.push(...walk(full, d));
}
for (const f of INCLUDE_FILES) {
  const full = path.join(ROOT, f);
  if (fs.existsSync(full)) entries.push({ name: f, path: full });
}

const readme = `墨炉 · 便携版 v${pkg.version}

1. 目标电脑需要安装 Node.js 24 或更高版本（https://nodejs.org/）。
2. 双击「启动墨炉.vbs」：会启动本地服务并打开 Edge/Chrome 应用窗口。
3. 需要托盘、桌面快捷方式和开机自启：右键「安装墨炉.ps1」→ 使用 PowerShell 运行。
4. 卸载：右键「卸载墨炉.ps1」→ 使用 PowerShell 运行；不会删除 data 文件夹。
5. 作品与配置保存在 data 文件夹；升级版本时请保留 data。

安全说明：本程序只监听 127.0.0.1，不上传作品；模型调用只发给你配置的接口。
`;

const files = [
  { name: '首次使用.txt', data: readme },
  ...entries.map((e) => ({ name: `墨炉-便携版/${e.name}`, data: fs.readFileSync(e.path) })),
];
const zip = makeZip(files);
const outFile = path.join(DIST, `墨炉-Windows-便携版-v${pkg.version}.zip`);
fs.writeFileSync(outFile, zip);
console.log(`已生成 ${outFile}`);
console.log(`文件 ${entries.length} 个 · ${(zip.length / 1024 / 1024).toFixed(2)} MB`);
