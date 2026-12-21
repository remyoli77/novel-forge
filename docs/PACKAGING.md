# 墨炉打包与安装说明

零依赖是硬约束，所以发布形态分以下几种：

| 形态 | 产物 | 适用 | 需要工具链 |
|---|---|---|---|
| Windows 便携版 | `dist/墨炉-Windows-便携版-v1.0.0.zip` | 解压即用，U 盘/临时试用 | 无 |
| Windows 安装器 | `dist/墨炉-Windows-Setup-v1.0.0.cmd` | 双击安装到 `%LOCALAPPDATA%\Minglu` | 无 |
| macOS 安装包 | `dist/墨炉-macOS-v1.0.0.zip` | `.app` + 用户级安装命令 | 无（构建机可为 Windows） |
| macOS DMG | `dist/墨炉-macOS-v1.0.0.dmg` | 拖拽安装；需在 macOS 上构建 | macOS `hdiutil` |
| MSI | 未提供 | 企业批量部署 | 需 WiX Toolset |

> **关于文件名**：GitHub Release v1.0.0 上的资产为了跨平台 URL 兼容使用了 ASCII 名：`minglu-windows-setup-v1.0.0.cmd`、`minglu-windows-portable-v1.0.0.zip`、`minglu-macos-v1.0.0.zip`、`SHA256SUMS.txt`。它们与本地 `dist/` 下 `墨炉-*` 命名产物内容一致；本文档的构建命令生成的仍是 `墨炉-*` 本地文件名。

## 平台支持

核心是零依赖 Node.js 服务 + 浏览器界面，**Windows / macOS / Linux 都能跑**；差异只在桌面外壳。

| 能力 | Windows | macOS | Linux |
|---|---|---|---|
| 服务端 + Web 界面 | ✅ | ✅ | ✅ |
| 自动开浏览器窗口 | ✅ | ✅ `open` | ✅ `xdg-open` |
| 一键启动脚本 | `启动墨炉.vbs` | `启动墨炉.command` | `sh scripts/start.sh` |
| 托盘 / 开机自启 | ✅ PowerShell | ❌ 未提供 | ❌ 未提供 |
| 单文件安装器 | ✅ `.cmd` | ✅ ZIP 内含 `.app` + 安装命令 | ❌ 用 ZIP 或源码 |
| 截图 OCR | ✅ Windows.Media.Ocr | ❌ 手动粘贴 | ❌ 手动粘贴 |

要求 Node.js **24+**（`node:sqlite` 内置）。

### macOS

推荐直接下载 `dist/墨炉-macOS-v1.0.0.zip`：

1. 解压 ZIP。
2. 双击「安装到应用程序文件夹.command」→ 安装到 `~/Applications/墨炉.app` 并打开。
3. 若 macOS 提示无法打开：右键 `墨炉.app` → 打开；或到 系统设置 → 隐私与安全性 放行。
4. 也可以不安装，直接双击 ZIP 里的「启动墨炉.command」从当前文件夹运行。

数据目录：`~/Library/Application Support/Minglu`（升级/覆盖安装不删除）。

需要 `.dmg` 时，在 macOS 上运行：

```bash
npm run package:mac:dmg
# 等价于 sh scripts/package-macos-dmg.sh
```

从源码运行：

```bash
chmod +x 启动墨炉.command   # 只需一次
./启动墨炉.command          # 或双击
# 或
sh scripts/start.sh
```

### Linux

```bash
sh scripts/start.sh
# 或只起服务，自己开浏览器
node scripts/desktop.mjs --no-open
```

数据目录固定在项目下的 `data/`（`NOVEL_DB` 可覆盖），升级/换机器时整个目录拷走即可。

## 构建

```bash
npm run package:win        # Windows 便携版 ZIP
npm run installer          # Windows 单文件安装器（.cmd 自解压）
npm run package:mac        # macOS ZIP（.app + 安装命令）
npm run package:mac:dmg    # macOS DMG（只能在 macOS 上构建）
```

安装器原理：把便携包 ZIP 以 base64 追加到 `.cmd` 末尾，双击后由同一文件内的 PowerShell 段读出、解压到目标目录，再创建快捷方式。不需要联网，不需要管理员权限。

## 安装器行为

1. 检查 `node -v` 是否存在（要求 Node.js 24+），缺失则提示并退出
2. 解压到 `%LOCALAPPDATA%\Minglu`
3. 覆盖程序文件，**保留 `data` 目录**（升级不丢稿）
4. 创建桌面与开始菜单快捷方式（指向 `墨炉托盘.vbs`）
5. 询问是否立即启动

## 卸载

运行安装目录里的 `卸载墨炉.vbs`（或 `卸载墨炉.ps1`）：

- 删除桌面/开始菜单/启动菜单快捷方式
- 关闭开机自启
- 尝试停止后台服务
- **保留 `data` 目录**；需要彻底清理时手动删除安装目录

## 升级

直接运行新版安装器覆盖安装即可。程序文件被替换，`data` 与作品不受影响；数据库结构变更新增表时会在启动时自动建表（`CREATE TABLE IF NOT EXISTS`）。

## 为什么不做 MSI

MSI 需要 WiX Toolset（`candle`/`light`）或 Visual Studio 安装项目，与"零依赖、双击即用"的目标冲突。如果需要 MSI：

```bash
npm i -g wixtoolset  # 或安装 WiX 后
# 用 heat 收集文件、candle/light 编译，参考 WiX 官方 Harvest 流程
```

企业部署也可直接用便携 ZIP + 组策略脚本分发，效果等同。

## 验证清单

- [ ] `node scripts/build-installer.mjs` 输出载荷文件数
- [ ] 模拟解压：按**整行等于** `#__PAYLOAD__#` 定位载荷 → base64 解码 → ZIP magic 为 `PK`
- [ ] 解压后 `server/index.mjs`、`墨炉托盘.vbs` 存在
- [ ] 解压目录内 `node server/index.mjs` 能起服务、`/api/health` 通
- [ ] macOS ZIP 解压后 `墨炉.app/Contents/MacOS/novel-forge` 可执行、`Info.plist` 可解析
- [ ] macOS 安装后 `~/Applications/墨炉.app` 存在，数据写入 `~/Library/Application Support/Minglu`
- [ ] 安装后桌面与开始菜单出现「墨炉」
- [ ] 卸载后快捷方式消失、`data` 仍在
