# 更新日志（Changelog）

本文件记录墨炉 Novel Forge 的重要变更，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。

## [Unreleased]

### Added
- FC-008 提示词与自检加固：`repairMessages` 新增「最小侵入、严禁补丁味」硬规则、`writeMessages` 规则 8 补充「去补丁味」（禁说明书旁白）、`outlineMessages` 新增 `stateDelta ↔ ruleOps` 反向联动自检；`assistant.mjs` `applyProjectPatch` 补齐 `autoLoopPreferPolish` 开关白名单。
- 真实模型评估与盲评体系：`docs/REAL_MODEL_EVAL.md`（L1–L4 分层、Gold Set 隔离流程、6 维盲评 rubric）、`docs/FAILURE_CASES.md`（FC-001–FC-008 案例库）与 `scripts/blind-review.mjs` 匿名盲评打包器（`npm run eval:blind`）。
- 20 秒实机操作演示动图 `docs/demo-walkthrough.gif`，嵌入 `README.md` 与 `docs/index.html`。
- 项目级开关 `autoRepairOnHigh`（默认开启）：在关闭 `autoLoop`、仅启用 `autoRepair` 时，即使综合分 ≥ 阈值、只要存在已核验且唯一定位的 `high` 或阻断规则 `blocking` 也触发定点修复（编造/非唯一引文绝不误触发）；同步接入 `assistant.mjs` `applyProjectPatch` 与构思页复选框 `#tp-autorepair-high`。
- `.github/ISSUE_TEMPLATE/`（Bug 反馈、功能建议表单与配置）及本 `CHANGELOG.md`。
- 自动化回归测试扩展至 108 项（新增 `must_avoid` verdict 单测、`autoRepairOnHigh` 门禁/接线测试及 FC-008 提示词与白名单测试）。

### Fixed
- 修正盲评量表满分算术错误：`scripts/blind-review.mjs` 与 `docs/REAL_MODEL_EVAL.md` 的 6 维评分表满分由 `25` 改为 `30`。
- 修复 FC-003 缺口：`server/verdict.mjs` `fixableFlags` 补入 `must_avoid`，与 `server/agents.mjs:repairFromReview` 对齐；`server/pipeline.mjs` `postprocess` 区分低分修复与高危/阻断修复日志并保留 `reverted` / `effectiveApplied` 统计，且在开启 `autoRepairOnHigh` 与 `autoRepairPause !== false` 时若修复后仍残留已核验 `high` 或阻断项同样暂停并列出剩余数量。
- 修复回归测试污染仓库 `data/`：`tests/regression.mjs` 补齐 `process.env.NOVEL_DATA_DIR = TMP`；`server/index.mjs` 将 `DATA_BACKUP` 改为基于 `DATA`（跟随 `NOVEL_DATA_DIR`）而非硬编码 `ROOT/data/backups`。
- 对齐多稿选优（`writeMultipleDrafts`）与真双模型 A/B（`abWriteDraft`）的 `maxTokens` 预算为 `proseMaxTokens(targetWords)`（`Math.max(2000, Math.round(targetWords * 3.2))`），避免推理型网关截断正文。
- 为离线展示页 `docs/index.html` 的演示 GIF 增加 `onerror` 平滑降级，未随包分发 4MB 动图时自动回退至静态主界面截图并显示提示。
- `README.md` 与 `docs/index.html` 的 Release v1.0.0 下载链接对齐 ASCII 资产名 `minglu-*`。

## [1.0.0] - 2026-12-19

### Added
- **零依赖本地架构**：Node.js 24+ 内置 `node:sqlite`（WAL 模式），原生前端 ES Modules，无构建步骤，密钥物理隔离于 `data/.local-secrets.json`。
- **11 个完整工作区**：对话开书与书稿助手（`#studio`）、作品库（`#library`）、构思与规则卡（`#concept`）、简介与 SVG 封面（`#intro`）、分卷与分镜大纲（`#outline`）、三栏流式写作与双审校（`#write`）、设定与物证账本（`#canon`）、时间线（`#timeline`）、素材拆书 2.0 与本机 OCR（`#materials`）、评估与成本看板（`#eval`）、审校规范（`#reviewrules`）。
- **书稿助手 Job 化与成本记账**：白名单动作路由、NDJSON 流式进度卡与 15s 心跳保活、长动作持久入队、诊断视野窗口（问题优先采样）、重复动作/指纹熔断、`assistant_plan` 成本入账。
- **起名卡池自进化**：书名可读性硬门禁与抓耳度评分、「跳过旧池现想」、一键淘汰降权与采纳正反馈回流。
- **墨韵流光 UI 与多主题**：6 套 WCAG AA 东方主题、自定义毛玻璃壁纸、`web/js/fx.js` 零依赖 GPU 交互特效。
- **零 Key 试用与三端安装包**：随包内置静态示例书 `demo/seed-bundle.json`；发布 Windows 安装器/便携版、macOS 安装包及 `SHA256SUMS.txt`；GitHub Pages 在线项目展示页与 10 张高清截图上线。
- **开源与商业双授权**：以 AGPL-3.0-only 公开源码，附 `COMMERCIAL.md`、`TRADEMARK.md`、`CONTRIBUTING.md`。
