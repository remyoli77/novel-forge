/**
 * 生成 macOS 便携安装包：自包含 墨炉.app + 用户级安装命令。
 * 产物：dist/墨炉-macOS-v{version}.zip
 *
 * 说明：构建机是 Windows 时不能生成/签名 .dmg；这个 ZIP 在 macOS 上解压后
 * 双击「安装到应用程序文件夹.command」即可安装到 ~/Applications，数据写到
 * ~/Library/Application Support/Minglu。需要 .dmg 时在 macOS 上运行
 * scripts/package-macos-dmg.sh。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeZip } from '../server/zip.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version || '1.0.0';
const APP_NAME = '墨炉.app';
const APP_ROOT = `${APP_NAME}/Contents`;
const RES = `${APP_ROOT}/Resources/app`;

const INCLUDE_DIRS = ['server', 'web', 'scripts', 'tests', 'docs/screenshots', 'demo'];
const INCLUDE_FILES = [
  'package.json', 'README.md', 'README_FULL.md', 'LICENSE', 'COMMERCIAL.md',
  'TRADEMARK.md', 'CONTRIBUTING.md', 'config.example.json', 'ARCHITECTURE.md', 'DESIGN.md', 'docs/index.html', 'docs/PACKAGING.md', 'docs/EVAL.md',
];
const SKIP = new Set(['data', 'dist', 'node_modules', '.git', '.local-secrets.json', '.secrets.json', '.env', '.env.local', 'export-open.mjs']);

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

const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>墨炉</string>
  <key>CFBundleDisplayName</key><string>墨炉</string>
  <key>CFBundleIdentifier</key><string>com.minglu.novelforge</string>
  <key>CFBundleVersion</key><string>${VERSION}</string>
  <key>CFBundleShortVersionString</key><string>${VERSION}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>novel-forge</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
`;

const appLauncher = `#!/bin/sh
set -eu
APP="$(cd "$(dirname "$0")/../Resources/app" && pwd)"
SUPPORT="$HOME/Library/Application Support/Minglu"
mkdir -p "$SUPPORT/backups"
export NOVEL_DATA_DIR="$SUPPORT"
export NOVEL_DB="$SUPPORT/novel-forge.db"
export NOVEL_SECRETS="$SUPPORT/.local-secrets.json"

if ! command -v node >/dev/null 2>&1; then
  osascript -e 'display dialog "墨炉需要 Node.js 24 或更高版本。\\n\\n请先从 nodejs.org 安装 Node.js 24，然后重新打开墨炉。" buttons {"打开 nodejs.org"} default button 1 with title "墨炉"' 2>/dev/null || true
  open "https://nodejs.org/" 2>/dev/null || true
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 24 ]; then
  osascript -e 'display dialog "当前 Node.js 版本过低。墨炉需要 Node.js 24 或更高版本。" buttons {"好"} default button 1 with title "墨炉"' 2>/dev/null || true
  open "https://nodejs.org/" 2>/dev/null || true
  exit 1
fi

cd "$APP"
exec /bin/sh scripts/start.sh
`;

const installer = `#!/bin/sh
set -eu
SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="$HOME/Applications"
mkdir -p "$DEST"
rm -rf "$DEST/墨炉.app"
cp -R "$SRC/墨炉.app" "$DEST/"
xattr -dr com.apple.quarantine "$DEST/墨炉.app" 2>/dev/null || true
open "$DEST/墨炉.app"
`;

const launcher = `#!/bin/sh
set -eu
DIR="$(cd "$(dirname "$0")" && pwd)"
open "$DIR/墨炉.app"
`;

const readme = `墨炉 · macOS 版 v${VERSION}

运行要求
- macOS 12 或更高版本
- Node.js 24 或更高版本（https://nodejs.org/）

安装
1. 双击「安装到应用程序文件夹.command」。
2. 应用会安装到 ~/Applications/墨炉.app，并自动打开。
3. 如果 macOS 提示“无法打开”，右键 墨炉.app → 打开；或在
   系统设置 → 隐私与安全性 中允许打开。
4. 也可以不安装，直接双击当前文件夹里的「启动墨炉.command」。

数据
- 作品、配置与模型密钥保存在：
  ~/Library/Application Support/Minglu
- 升级/覆盖安装不会删除这个目录；卸载时如要彻底清理，手动删除它。

卸载
- 删除 ~/Applications/墨炉.app。
- 如需彻底清理，再删除 ~/Library/Application Support/Minglu。

安全
- 服务只监听 127.0.0.1，不上传作品。
- 模型调用只发给你在设置里配置的接口。
`;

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

const files = [
  { name: `${APP_ROOT}/Info.plist`, data: plist },
  { name: `${APP_ROOT}/MacOS/novel-forge`, data: appLauncher, mode: 0o100755 },
  ...entries.map((e) => ({
    name: `${RES}/${e.name}`,
    data: fs.readFileSync(e.path),
    mode: e.name === 'scripts/start.sh' ? 0o100755 : 0o100644,
  })),
  { name: '安装到应用程序文件夹.command', data: installer, mode: 0o100755 },
  { name: '启动墨炉.command', data: launcher, mode: 0o100755 },
  { name: '首次使用.txt', data: readme },
];

const zip = makeZip(files);
const outFile = path.join(DIST, `墨炉-macOS-v${VERSION}.zip`);
fs.writeFileSync(outFile, zip);
console.log(`已生成 ${outFile}`);
console.log(`文件 ${files.length} 个 · ${(zip.length / 1024 / 1024).toFixed(2)} MB`);
console.log('macOS 安装：解压后双击「安装到应用程序文件夹.command」；数据在 ~/Library/Application Support/Minglu');
