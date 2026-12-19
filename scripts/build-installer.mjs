/**
 * 生成 Windows 单文件安装器（零工具链）。
 *
 * 产物：dist/墨炉-Windows-Setup-v{version}.cmd —— 双击即装，自带载荷（base64 ZIP）。
 * 安装位置：%LOCALAPPDATA%\Minglu；创建桌面/开始菜单快捷方式；卸载用程序目录里的「卸载墨炉.vbs」。
 *
 * 为什么不是 MSI：MSI 需要 WiX/VS 工具链。零依赖是这个项目的硬约束，
 * 所以用 .cmd 自解压引导 + PowerShell 解压实现同等体验。若要 MSI，见 docs/PACKAGING.md。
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

const INCLUDE_DIRS = ['server', 'web', 'scripts', 'tests', 'docs/screenshots', 'demo'];
const INCLUDE_FILES = [
  'package.json', 'README.md', 'README_FULL.md', 'LICENSE', 'COMMERCIAL.md', 'TRADEMARK.md',
  'CONTRIBUTING.md', 'config.example.json', 'ROADMAP_V3.md', 'ARCHITECTURE.md', 'DESIGN.md', 'docs/index.html', 'docs/PACKAGING.md', 'docs/P4-DECISIONS.md', 'docs/EVAL.md',
  '启动墨炉.vbs', '停止墨炉.vbs', '墨炉托盘.vbs', '安装墨炉.ps1', '卸载墨炉.ps1', '安装墨炉.vbs', '卸载墨炉.vbs',
];
const SKIP = new Set(['data', 'dist', 'node_modules', '.git', '.local-secrets.json', '.secrets.json', '.env', '.env.local', 'export-open.mjs']);

function walk(dir, base = '') {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    const rel = base ? `${base}/${ent.name}` : ent.name;
    if (ent.isDirectory()) out.push(...walk(full, rel));
    else out.push({ name: rel, data: fs.readFileSync(full) });
  }
  return out;
}

const entries = [];
for (const d of INCLUDE_DIRS) {
  const full = path.join(ROOT, d);
  if (fs.existsSync(full)) entries.push(...walk(full, d));
}
for (const f of INCLUDE_FILES) {
  const full = path.join(ROOT, f);
  if (fs.existsSync(full)) entries.push({ name: f, data: fs.readFileSync(full) });
}

const payload = makeZip(entries);
const b64 = Buffer.from(payload).toString('base64');
const b64Lines = b64.match(/.{1,120}/g) || [];

const header = `@echo off
setlocal EnableExtensions
chcp 65001 >nul
title 墨炉安装程序 v${VERSION}
set "SELF=%~f0"
set "SELF_INSTALLER=%~f0"
set "TARGET=%LOCALAPPDATA%\\Minglu"
set "TARGET_DIR=%TARGET%"

echo.
echo   墨炉 Novel Forge  安装程序 v${VERSION}
echo   ------------------------------------
echo   安装到：%TARGET%
echo   数据目录：安装目录下的 data（卸载不删除）
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [!] 未检测到 Node.js 24+。
  echo     请先安装 Node.js：https://nodejs.org/
  echo.
  pause
  exit /b 1
)
for /f "tokens=*" %%v in ('node -v') do echo   Node 版本：%%v

if exist "%TARGET%\\server\\index.mjs" (
  echo   检测到已安装版本：将覆盖程序文件，保留 data 目录。
)

echo.
echo   正在解压（首次约需 10 秒）...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$lines=[IO.File]::ReadAllLines($env:SELF_INSTALLER);" ^
  "$i=[Array]::IndexOf($lines,'#__PAYLOAD__#');" ^
  "if($i -lt 0){Write-Error '安装包损坏：找不到载荷标记';exit 1};" ^
  "$b64=($lines[($i+1)..($lines.Length-1)] -join '');" ^
  "$bytes=[Convert]::FromBase64String($b64);" ^
  "$tmp=Join-Path $env:TEMP ('minglu_'+[Guid]::NewGuid().ToString('N')+'.zip');" ^
  "[IO.File]::WriteAllBytes($tmp,$bytes);" ^
  "if(-not (Test-Path $env:TARGET_DIR)){New-Item -ItemType Directory -Path $env:TARGET_DIR -Force|Out-Null};" ^
  "Expand-Archive -Path $tmp -DestinationPath $env:TARGET_DIR -Force;" ^
  "Remove-Item $tmp -Force"

if errorlevel 1 (
  echo [!] 解压失败。可改用便携版 ZIP 手动解压。
  pause
  exit /b 1
)

echo   正在创建快捷方式...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws=New-Object -ComObject WScript.Shell;" ^
  "$t=$env:TARGET_DIR;" ^
  "$desk=[Environment]::GetFolderPath('Desktop');" ^
  "$menu=[Environment]::GetFolderPath('Programs');" ^
  "foreach($p in @((Join-Path $desk '墨炉.lnk'),(Join-Path $menu '墨炉.lnk'))){" ^
  " $sc=$ws.CreateShortcut($p);" ^
  " $sc.TargetPath='wscript.exe';" ^
  " $sc.Arguments='\"'+$t+'\\墨炉托盘.vbs\"';" ^
  " $sc.WorkingDirectory=$t;" ^
  " $sc.Description='墨炉 · 长篇小说创作工作台';" ^
  " $sc.Save() }"

echo.
echo   安装完成。
echo     - 桌面 / 开始菜单：墨炉
echo     - 程序目录：%TARGET%
echo     - 卸载：%TARGET%\\卸载墨炉.vbs
echo.
set /p LAUNCH=现在启动墨炉？(Y/N):
if /i "%LAUNCH%"=="Y" start "" wscript.exe "%TARGET%\\启动墨炉.vbs"
echo   按任意键关闭。
pause >nul
exit /b 0

#__PAYLOAD__#
`;

fs.mkdirSync(DIST, { recursive: true });
const outFile = path.join(DIST, `墨炉-Windows-Setup-v${VERSION}.cmd`);
const body = header + b64Lines.join('\r\n') + '\r\n';
fs.writeFileSync(outFile, '\ufeff' + body.replace(/\r?\n/g, '\r\n'), 'utf8');

const sizeMb = (Buffer.byteLength(body, 'utf8') / 1024 / 1024).toFixed(2);
console.log(`已生成 ${outFile}`);
console.log(`包内文件 ${entries.length} 个 · 载荷 ${(payload.length / 1024 / 1024).toFixed(2)} MB · 安装器 ${sizeMb} MB`);
console.log('安装器需要 env SELF_INSTALLER / TARGET_DIR 由自身设置；如手动调试请勿直接改。');
