# 墨炉 Novel Forge · 交接卡片（2026-12-21）

> 给接手继续优化的 Agent，**也可能是给未来的同一会话新窗口用**。先读本卡，再按需查：
> - `README.md`（当前门面、界面预览、下载、已知边界）
> - `README_FULL.md` 4.37–4.43（对话/作品库 → 试用 → 质量修复 → 书稿助手 → 进度可见 → 自动闭环 → 可靠性加固/Job 化/成本记账）
> - `docs/CHECKLIST.md` 顶部验收记录（最新：2026-12-15 书稿助手加固与全栈体检、2026-12-19 视觉/起名/打包等）
> - `docs/REAL_MODEL_EVAL.md`（真实模型评测分层、盲评 rubric、判定口径）与 `docs/FAILURE_CASES.md`（真实失败案例库）
> - `docs/LAUNCH.md`（对外发布文案、社区发布清单）
> - 旧设计卡（截至 2026-11-25）已归档到 `docs/HANDOFF_2026-11-25.md`；`ARCHITECTURE.md` / `DESIGN.md` 是早期设计文档，**与运行代码不一致时以本卡和代码为准**。

## 0. 新会话开场提示（可直接粘贴）

> 接手墨炉 Novel Forge（`C:\Users\User\ZCodeProject\novel-forge`）。先读根目录 `HANDOFF.md`、`AGENTS.md`，再读 `README_FULL.md` 4.37–4.43、`docs/CHECKLIST.md` 顶部记录、`docs/REAL_MODEL_EVAL.md` 与 `docs/FAILURE_CASES.md`。当前远端 `main` 以 `git log origin/main -3` 为准（2026-12-21 交接时 = `12c3d73` + 本次文档/评估增强），`node tests/regression.mjs` 应为 **105/105**。先只读检查再按我指定的方向优化；不要动 `data/`、`.local-secrets.json` 和 4477 里我自己的作品；4477 正在给我实测，先别重启。

## 1. 事实基线（先读，不要猜）

| 项 | 值 |
|---|---|
| 开发仓（有真实数据与密钥） | `C:\Users\User\ZCodeProject\novel-forge` |
| 开源镜像（对外发布树，无 data/密钥） | `C:\Users\User\ZCodeProject\novel-forge-open`（共享文件与主仓一致：`server/web/tests/scripts/demo/docs`、`README_FULL`、`docs/CHECKLIST`、`config.example` 等；`HANDOFF.md` 只在主仓，不进镜像） |
| GitHub 仓库 | https://github.com/remyoli77/novel-forge — **已 PUBLIC**（AGPL-3.0-only + 商业双授权；private=false）；GitHub Pages：https://remyoli77.github.io/novel-forge/（`docs/index.html`，source `/docs`，built） |
| Release | `v1.0.0` **已发布**（非 draft）：`minglu-windows-setup-v1.0.0.cmd`、`minglu-windows-portable-v1.0.0.zip`、`minglu-macos-v1.0.0.zip`、`SHA256SUMS.txt`（Release 资产用 ASCII `minglu-*`；本地 `dist/` 构建产物仍为 `墨炉-*`，内容一致；README/展示页链接已对齐） |
| 技术栈 | Node 24+（零第三方依赖，`node:sqlite` WAL），原生前端 ES Modules，无构建步骤 |
| 入口 / 端口 | `node server/index.mjs` 默认 `127.0.0.1:4477`；桌面启动 `node scripts/desktop.mjs`（`--no-open` 不开窗，`--stop` 停；PID 写 `data/server.pid`） |
| **运行实例约定** | **只保留 4477 主实例**；用户明确要求 **不要 4485**；4485/4497 已关闭。2026-12-21 交接时 4477 正运行供用户实测（health: provider=openai），**不要贸然重启**；做演示/真实模型测试可临时起其他端口（`NOVEL_DATA_DIR` + `NOVEL_SECRETS` 指到 `~/.novel-forge-test/`），**用完必须关掉** |
| 主库 / 用户数据 | `data/novel-forge.db`（SQLite WAL）；主库里有用户真实项目 `p_4206759c9ebe`《穿书当账房，我靠平账保命》（12 章大纲、前 2 章正文等），**不要删除/重写/拿它做破坏性测试**；`data/library/` 是落盘作品 |
| 主密钥 | `data/.local-secrets.json`（**永不删除/覆盖/提交**；设置页保存 Key 也不要传短占位串）；隔离测试密钥在 `C:\Users\User\.novel-forge-test\secrets.json` |
| 隔离测试数据/脚本 | `C:\Users\User\.novel-forge-test\{data,shots,secrets.json}`；脚本 `...\scripts\`（`nf-push-all.mjs`、`nf-studio-e2e.mjs`、`nf-studio-smoke.mjs`）。**不要放 `C:/tmp`（会被系统清理）** |
| 回归 | `node tests/regression.mjs` → **107 通过 / 0 失败**（2026-12-21 实跑；测试用临时 DB/`NOVEL_DATA_DIR`/临时端口，不碰主库与仓库 `data/`；两仓均通过） |
| Agent 评测 | `node scripts/eval-agent.mjs` → **24/24 关键项**（2026-12-21 实跑：26/26 score 100；后续一次 25/26 score 96.2 属 Mock 随机构造波动；不代表真实文笔） |
| CI 自检 | `node scripts/ci-health.mjs` → `health ok`（本机 Git Bash 的 PATH 里 **没有 npm**，用 node 直接执行脚本；`npm run ...` 是给有 npm 的用户环境） |
| 真实模型评估 | `node scripts/goldset.mjs --api <实例子>/api --chapters 3 --label ...`（基线）；`node scripts/blind-review.mjs --a a.txt --b b.txt --out eval/blind/<run>`（盲评匿名打包）；评测口径/现有证据见 `docs/REAL_MODEL_EVAL.md` |
| 其它基准 | `node scripts/smoke.mjs`（**默认打 4477 且会清理测试项目，别对用户主库跑**）；`node scripts/longrun-bench.mjs`（16 项）；`node scripts/goldset.mjs`（真实模型） |
| Git / 推送 | Git 直连 443 时好时坏；推 GitHub 用 `node C:/Users/User/.novel-forge-test/scripts/nf-push-all.mjs --dry` 核对 → 不带 `--dry` 推送。脚本走 REST API，以**远端 tree 为底**只覆盖本地差异文件，**永不删除远端独有文件**。推后 `git fetch origin main` 再 `git update-ref refs/heads/main origin/main` 对齐。注意：2026-12-19 接手批次后本地历史曾重写/对齐，**内容与远端 tree 一致但 commit sha 可能不同（先 `git diff <HEAD> origin/main` 确认再动）** |
| CI | GitHub Actions（windows/ubuntu 必过，macOS 允许排队/取消）；另含 Pages `deploy`/`build` workflow；当前最新均为 success |
| Project Hub | `http://127.0.0.1:4517`（没起时在 `C:\Users\User\ZCodeProject\project-hub` 跑 `node scripts/launch.mjs`）；写入 `node scripts/pm.mjs entry create --file <json>`；回执 `POST /api/projects/novel-forge/verify-sync {"entry_id":"…"}`；最近条目 `entry_fad359d08bfc21d9`（2026-12-15 交接卡片）及本批新条目 |
| 未跟踪文件 | 根目录 `scripts/export-open.mjs` 是外部出现、未提交的文件（主仓/镜像各一份）；不要随手 `git add -A` 带进提交，除非用户确认 |

## 2. 已完成的批次（含 2026-12-15 之后）

| 批次 | 提交（远端） | 内容 |
|---|---|---|
| 对话开书 + 作品库 | `b4fed7e` | 侧栏「对话」一句话→可编辑设定卡→复用 `bootstrap`/`batch-write`；「作品库」自动落盘到可配置根目录（`book.json`/`book.md`/chapters），阅读器、打开目录；云端 v1 = 指向网盘同步夹 |
| 试用 + 质量修复 + 截图 | `7f97fc9` | `demo/seed-bundle.json` 零 Key 示例书（`POST /api/trial/seed`）；第一人称黄金三章把「我」算主角在场；`outlineBlock` 注入 `logicAudit` medium 提醒；全 0 `stateDelta` 不再报缺 `ruleOps`；9 张截图 |
| 书稿助手 | `2781961` + `47af4c3` | 对话绑定当前 `projectId`、按项目存历史、可切「＋ 新开一本」；`assistant.mjs` 白名单动作 + `GET /projects/:id/diagnose`；只有明确新开才 `contextSwitch:'new'` |
| 进度可见 | `8f54a02` | `POST /api/chat stream:true` NDJSON（`plan/progress/result/error`）；对话内实时进度卡、任务进度卡；`none` 不承诺“我来处理” |
| 自动闭环 | `87b5da3` | `autoContinue` 多轮循环（隐藏「（自动继续）」，最多 12 轮）；`runJob` 遇暂停自动 `resolve_conflict` 后 resume（最多 2 次） |
| 可靠性加固 + Job 化 + 成本记账 + 起名/全栈/视觉（2026-12-19 接手批次） | `8eda668`（本地树 = 远端 `dad07de`，内容相同 hash 可能不同） | 书稿助手长动作全部走 JobRunner（`rulebook`/`outline_repair`/`repair_chapter` 新步骤，`generate_bible`/`generate_volumes`/`generate_rulebook`/`outline_repair`/`repair_chapter`/`review_chapter`）；`agents.account()` 导出，`assistant_plan` 记入 `usageLog`；闭环诊断指纹/无进展熔断/停止自动继续按钮；`server.requestTimeout=0` + 15s NDJSON 心跳；`repairOutlineComprehensive`；诊断视野窗口（问题章+最近已写+尾部待写）；作品库删除、`DELETE /api/library/:pid`；起名卡池自进化/标题评分/防连环反问；全部主题视觉升级 + `web/js/fx.js` 墨韵流光；全栈体检修复 21 文件；回归 **105/105** |
| 文档/展示/发布（2026-12-19~21 接手批次） | `1a38e7a`/`feb9d26`、`0e9ab82`/`0d81d5d`、`e2ba460`/`12c3d73`（本地/远端对应提交） | README 按开源社区标准重排 + 独立展示页 `docs/index.html` + 10 张新版高清截图 + 实现原理详解；三端打包清单 + 双使用方式 + AGPL 商业授权说明；**仓库公开 + Release v1.0.0 发布 + Pages 上线** |
| 文档/评估/演示增强（2026-12-21） | `3851e8c` | README 修复 Release 资产名与直链（`minglu-*`）+ 嵌入 `docs/demo-walkthrough.gif`（20 秒实机操作采样）；展示页补演示/下载按钮与资产链接；新增 `docs/REAL_MODEL_EVAL.md`、`docs/FAILURE_CASES.md`、`scripts/blind-review.mjs`（`npm run eval:blind`）；`docs/LAUNCH.md` 补发布清单/英文帖；`docs/PACKAGING.md` 注明 Release ASCII 资产名；本交接卡片刷新 |
| V4.5 P0 修复 + 社区规范 + 测试隔离（2026-12-21） | `59594b8` | 盲评满分 25→30；FC-003 补齐（`verdict.mjs` `must_avoid`、`autoRepairOnHigh` 触发与残留暂停 `evalAutoRepairTrigger`/`evalAutoRepairStop`、构思页复选框）；多稿与 A/B `proseMaxTokens` 对齐；`docs/index.html` 离线 GIF `onerror` 降级；新增 `.github/ISSUE_TEMPLATE/` 与 `CHANGELOG.md`；根治回归污染 `data/`（`NOVEL_DATA_DIR=TMP` + `DATA_BACKUP` 改走 `DATA`）；README/展示页同步 `107`；双仓回归 **107/107**、CI 6/6 全绿 |
| 首轮 L4 配对盲评 + FC-008 沉淀（2026-12-21，本批） | 见 `git log -1` | 隔离 4486 同大纲快照克隆对比「单轮 vs 3 轮自动闭环」2 章：人类盲选 **单轮 2/2 胜出**（「干净、更有人感和隐隐入神」），闭环阻断清零（ch2 `0` 阻断、`high` 均下降）但耗 **3.47× Tokens / 3.27× 耗时** 且出现补丁味；写入 `REAL_MODEL_EVAL.md` §6 与 `FAILURE_CASES.md` **FC-008** |

## 3. 不变量（不能破）

| ID | 规则 | 落地位置 | 违反后果 |
|---|---|---|---|
| INV-1 | **门禁不绕过**：规则卡 strict、大纲规则/叙事/连续性/逻辑审校、写作前逻辑闸门、审校/自动闭环阈值全部照旧；助手只调度现有 `agents` / `pipeline` | `pipeline.mjs`（`HumanNeededError` → paused）、`rulebook.mjs`、`agents.mjs` `generateBible` 硬门禁 | 用户信任崩坏；历史多次出现“带病开书/改坏大纲”，不可回退 |
| INV-2 | **需要人工的冲突 → 暂停，不标失败也不跳过**；手动暂停（`error` 以“已暂停”开头）不能被自动恢复 | `pipeline.mjs` `HumanNeededError` / `finish(paused)`；`studio.js` `runJob` 的 `userPaused` 判断 | 用户看不到现场、自动误继续消耗费用 |
| INV-3 | **书稿助手动作必须服务端归一 + 白名单**：`normalizeAction` 校验类型/章号/字段范围；`applyProjectPatch` 浮点参数不取整；`update_bible` 只允许文本/列表/主角字段（配角卡编辑会抛错让去设定页）；主角改名走 `buildRenameMap`+`applyCharacterRename` 级联 | `assistant.mjs` `ACTION_TYPES`、`normalizeAction`、`applyProjectPatch`、`applyBiblePatch` | 让模型直接改整份 bible/rulebook 会破坏结构；客户端传 `action` 也仍走归一化，不可信任原始参数 |
| INV-4 | **新书/当前书严格分离**：无 `projectId` 的 `/api/chat` = `chatBookTurn` 开书策划；有 `projectId` = 书稿助手；`new_book` 只有明确指令才返回；项目模式不建新项目 | `server/index.mjs` chat 路由、`assistant.mjs` `assistantTurn`、`studio.js` `send()` | 用户投诉过“对话只能开书、续聊又开一本”——别回退 |
| INV-5 | **本机密钥永不删改**；隔离密钥/数据放 `~/.novel-forge-test/`，不放 `C:/tmp` | `store.mjs` secrets 读写 | 真实模型全部 401，用户明确要求 |
| INV-6 | **GitHub 推送不删远端独有文件**：用 `nf-push-all.mjs`（远端树为底）；开源镜像只是仓库子集 | `.novel-forge-test/scripts/nf-push-all.mjs` | 2026-12-14 曾误删 10 个 hermes 文档（`e19e8a6` 恢复），不可重演 |
| INV-7 | **Mock 与真实接口同契约**：所有任务/路由/JSON 契约在 Mock 下可跑通并可回归；Mock 文笔不代表真实质量 | `server/mock.mjs`、回归套件 | 无 Key 测试/CI 失效 |
| INV-8 | **版本 append-only / 定稿锁定**：改正文追加版本，不静默覆盖；已定稿后被改动会 stale/降级，需重审/重定稿 | `store.mjs`、`agents.mjs`、`pipeline.mjs` | 无法回滚/对账，长篇记忆污染 |
| INV-9 | **文档同步要两仓验证**：主仓改完 `cp` 到 `novel-forge-open` 并 `diff -q` 核对；`HANDOFF.md` 只在主仓；镜像 README 不链接 HANDOFF | 手动同步流程 | 曾出现主仓/镜像/远端不一致 |
| INV-10 | **不伪造质量结论**：L1（105 回归）/L2（eval-agent 26）只证明系统行为，不代表文学质量；真实模型改动按 `docs/REAL_MODEL_EVAL.md` 做基线/盲评；真实失败写入 `docs/FAILURE_CASES.md`；对外文案不写“一键生成整本小说/替代作者” | `docs/REAL_MODEL_EVAL.md`、`docs/FAILURE_CASES.md`、`docs/LAUNCH.md` | 误导用户、回归老问题、损害开源信誉 |
| INV-11 | **不擅动公开状态/价格/品牌/设计/密钥**：发新版、改仓库 visibility、改品牌/配色/定价、删除主库数据，都要用户明确同意；安装包重建等用户拍板 | 用户既有约定 | 越权/事故 |

## 4. 架构与主链路

**分层（依赖方向：上层调下层，下层不反向依赖）**

```
web/ (index.html, css/app.css, js/app.js + store.js + api.js + views/* + fx.js + progress.js)
   │  fetch / SSE / NDJSON
server/index.mjs            路由、静态资源、SSE hub、JobRunner 单例、requestTimeout=0、NDJSON 15s 心跳
   ├─ assistant.mjs        书稿助手：diagnose / snapshot / plan / execute / assistantActionTurn / autoResolveJob
   ├─ studio.mjs           开书策划 chatBookTurn（brief 归一）
   ├─ trial.mjs / library.mjs  试用静态示例书 / 作品库落盘、阅读、删除
   ├─ pipeline.mjs         JobRunner、step 执行、暂停/恢复、自动闭环/自动修复；步骤含 rulebook/outline_repair/repair_chapter/generate_volumes 等
   ├─ agents.mjs           圣经/规则卡/卷/大纲/正文/审校/修复/编年史（主要 LLM 调用；export account）
   ├─ rulebook.mjs / checks.mjs / continuity.mjs / rename.mjs / chain.mjs / naming.mjs  确定性校验与起名
   ├─ memory.mjs           上下文装配、memory 写、影响面、outlineBlock
   ├─ prompts.mjs         全部提示词与 JSON 契约（chatBookMessages / assistantMessages）
   ├─ llm.mjs + mock.mjs + platforms-llm.mjs   网关 / Mock / 平台适配
   ├─ store.mjs            SQLite + JSON 迁移 + 项目包 + config/secrets
   └─ export / eval / cover / ranking / mcp / ocr / zip / reference / ...
```

**主链路 A：新书对话**
`studio.js`（mode new）→ `api.chatTurn({messages})` → `Studio.chatBookTurn` → `POST /api/projects` → `bootstrap` job（bible → volumes → outline_batch）→ 视档位 `batch-write` job（outline? → write → postprocess → drift）→ 完成后自动进作品库（`Library.autoWriteWork`）。

**主链路 B：当前书对话 / 书稿助手（2026-12-19 后）**
1. `studio.js` `send()`：用户消息写入 `state.messages` → `startLive()` → `api.chatTurnStream({projectId, messages}, onEvent)`。
2. 服务端 `assistantTurn`：`diagnoseProject`（问题优先视野窗口）+ `projectSnapshot` → `chatJSON(task:'assistant_plan')`（计入 `usageLog.task='assistant_plan'`）→ `normalizeAction` → 流式 `plan` → `executeAction`（同步动作发 `progress`；长动作走 `JobRunner` 返回 job）→ `result`（含 `action/result/job/autoContinue`）。
3. 前端：`updateLive` 显示阶段/秒表/进度条；`job` 则 `setLiveJob` + `await runJob(pid, job.id)`；`runJob` 轮询 jobs 更新任务进度卡/右侧面板；终态清理 live 并写结果消息；暂停且非手动时自动调 `POST /api/chat {projectId, action:{type:'resolve_conflict', jobId}, stream:true}`（`assistantActionTurn`，无 LLM 规划）→ 成功后继续轮询同一 job（≤2 次）。
4. `autoContinue`：`autoContinue:true && action!=='none' && job ok` 时发隐藏「（自动继续）…」进入下一轮（最多 12 轮）；有诊断指纹/重复动作无进展熔断与「停止自动继续」按钮；直到助手返回 `none` 总结或需要人工。
5. 成本：`agents.account()` 导出让 `assistantTurn`/`generate*` 调用记入 `project.usageLog`（`assistant_plan` 等）与 `stats`；养料/素材/评估导出等可观测。

**任务与状态机**

- Job：`queued → running → done | paused | failed | cancelled | interrupted`；`runner.resume(jobId)` 把 failed/running step 重置 pending 并重新入队；`HumanNeededError` → step failed + job paused（`error` 为原因）；服务重启把 running/queued 标 interrupted（`NOVEL_AUTO_RESUME=1` 时最多自动续跑 3 次）。
- Step ids：`bible / volumes / outline / outline_batch / write / continue / postprocess / review / chronicle / drift / rulebook / outline_repair / repair_chapter / generate_volumes / import_characters / import_bible / style_backfill / mark_stale / export`。
- Chapter：`planned → drafted → reviewed → approved`（可 reopen/stale；改正文降级 drafted 并清 review）；`chapter.versions[]` append-only，`currentVersion` 指向当前；`chapter_commits` 定稿账本。
- 关键数据：project JSON + 表——`bible`（logline/theme/conflict/worldRules/taboos/endingImage/protagonist/cast/mainline/rulebook/rulebookAudit）、`volumes[]`、`chapters[]`（outline + logicAudit/ruleAudit/continuityAudit/ruleOps/stateDelta）、`memory`（facts/props/promises/summaries/ruleStates/characters/timeline/foreshadows）、`settings`（autoLoop/autoReview/reviewThreshold/autoRepair/autoRepairThreshold/outlineLogicGate/compressOverlong…）、`source`（trial-demo）、`usageLog`、`stats`。

## 5. 接口速查（有副作用标 ⚠️）

| 接口 | 说明 |
|---|---|
| `POST /api/chat` | 无 `projectId`：开书策划（brief）；有 `projectId`：`assistantTurn`；有 `projectId`+`action`：直接动作 `assistantActionTurn`；`stream:true` 返回 `application/x-ndjson`（`plan/progress/ping/result/error`；每 15s ping 保活） |
| `GET /api/projects/:id/diagnose` | 只读体检：规则卡严格校验 / 大纲规则+叙事+连续性+逻辑审校 / 缺大纲 / 低分+遗留 high / 暂停与失败任务（按问题章+近章+尾章窗口采样） |
| `POST /api/projects/:id/jobs` | ⚠️ 创建任务：`bootstrap` / `batch-write` / `outline-batch` / `chapter` / `batch_review` / `batch_chronicle` / `recompute` / `backfill` / `cascade`；助手长动作会创建含 `rulebook`/`outline_repair`/`repair_chapter`/`generate_volumes` step 的 job |
| `GET /api/projects/:id/jobs` / `POST /api/jobs/:id/{pause,resume,cancel}` | 任务查询与控制；resume 对 paused/failed/interrupted 可用（重置 failed/running step 后续跑） |
| `POST /api/projects/:id/chapters/:n/{write,continue,repair,outline/repair,review,rewrite,chronicle,approve,reopen}` | ⚠️ 章节操作；`approve` 触发记忆重算与作品库自动落盘 |
| `POST /api/projects/:id/rulebook/{generate,relabel,check,recompute}` | ⚠️ 规则卡生成/整理/检查/重算账本 |
| `POST /api/projects/:id/bible` / `volumes` / `directions` / `outline` / `outline/repair` | ⚠️ 生成/重建类（有 LLM 成本） |
| `POST /api/trial/seed`、`GET /api/trial` | 试用示例书载入（静态 `demo/seed-bundle.json`，不调模型）/状态 |
| `GET /api/library`、`POST /api/library/:pid/write`、`GET /api/library/:pid`、`DELETE /api/library/:pid`、`POST /api/library/:pid/open`、`POST /api/library/check`、`POST /api/library/open-root` | 作品库列表/落盘/读取/删除（仅删落盘目录，不动主库）/打开目录/目录检查 |
| `GET/PUT /api/config` | ⚠️ 配置读写（Key 只显示掩码/留空不改）；`library.root`、`provider` 等 |
| `POST /api/import/*`、`GET /api/export/*` | 导入导出（项目包等） |

## 6. 书稿助手动作表（`server/assistant.mjs`）

`none / diagnose / new_book / patch_project / update_bible / generate_directions / generate_bible / generate_volumes / generate_rulebook / relabel_rulebook / check_rules / outline_one / outline_batch / outline_repair / write_chapter / next_chapter / batch_write / repair_chapter / review_chapter / resume_job / resolve_conflict / cancel_job`

- 短同步动作（HTTP 内完成，流式 `progress` 更新）：`diagnose`、`patch_project`、`update_bible`、`generate_directions`、`relabel_rulebook`、`check_rules`、`cancel_job`、`resume_job`。
- 长动作（2026-12-19 起走 `JobRunner` 持久队列；无 runner 环境回落同步）：`generate_bible`、`generate_volumes`、`generate_rulebook`、`outline_repair`、`repair_chapter`、`review_chapter`、`resolve_conflict`（自愈流程内）。
- 任务动作：`outline_one`、`outline_batch`、`write_chapter`、`next_chapter`、`batch_write`（chapter / batch-write / 长动作 job）。
- `resolve_conflict`（`autoResolveJob`）：按暂停错误文本/失败步骤章节号修复——规则卡不可执行→`generateRulebook`；缺大纲→`generateOutline`；规则错→`regenerateOutlineForRuleConflict`；叙事错→`repairOutlineNarrative`；逻辑硬伤→`repairOutlineLogic`；低分/闭环未通过→`repairFromReview`；`repairOutlineComprehensive` 统一综合修复；统计 `repairedCount`，**修不通且非临时错不盲目 `runner.resume`**；用户手动暂停/临时网络错→直接 resume；无修复项→说明需人工。
- 闭环上限：前端 `MAX_ROUNDS = 12` + 诊断指纹/重复动作无进展熔断 + 可手动停止；`runJob` 自愈上限 2 次/任务。
- 成本：`assistantTurn` 规划调用已通过导出 `agents.account()` 记入 `project.usageLog`（`assistant_plan`）；动作里的 LLM 调用各自 `account`。

## 7. 扩展点（想加 X 改哪几个文件）

| 想加的东西 | 改动位置 |
|---|---|
| 新书稿助手动作 | `assistant.mjs`（`ACTION_TYPES`/`ACTION_LABELS`/`normalizeAction`/`executeAction`）→ `prompts.mjs` `assistantMessages` 动作清单与规则 → `mock.mjs` `assistant_plan` 关键词路由 → `studio.js` `ACTION_LABELS` → `tests/regression.mjs` |
| 新任务步骤（Job 内） | `pipeline.mjs` `runStep` switch + `build*Steps`；`index.mjs` 创建任务；前端进度/任务 UI 自动按 steps 显示 |
| 新前端页面 | `web/index.html`（nav 项）→ `web/js/app.js` `VIEWS` / `NO_PROJECT_VIEWS` → `web/js/store.js` `views` 白名单 → `web/js/api.js` → `web/js/views/<name>.js` → `web/css/app.css` → 回归里的注册断言 |
| 新模型/平台适配 | `server/models.mjs`（预设/模型列表）、`platforms-llm.mjs`（参数计划）、`llm.mjs` |
| 新作品库存后端（WebDAV/S3） | `server/library.mjs`（`libraryRoot/writeWork/listWorks/readWork/deleteWork`）+ `store.mjs` config schema + 设置页 `app.js` 作品库卡片；当前设计“目录 + 网盘同步夹” |
| 新审校规则/确定性检查 | `rules.mjs`（默认规则）、`checks.mjs`（flags/跑分）、`verdict.mjs`（accept/polish/rewrite） |
| 新提示词/输出字段 | 集中改 `prompts.mjs`，同步改 `mock.mjs` 与回归断言（Mock 与真实同契约） |
| 真实模型评估/盲评 | `docs/REAL_MODEL_EVAL.md` 口径；`scripts/goldset.mjs` 基线；`scripts/blind-review.mjs` 匿名打包；失败写 `docs/FAILURE_CASES.md` |
| 展示页/发布文案 | `docs/index.html`（Pages 源）；`README.md`；`docs/LAUNCH.md`；截图 `docs/screenshots/`；演示 GIF `docs/demo-walkthrough.gif` |
| 新书籍数据/备份字段 | `store.mjs`（迁移/保存/导出）+ `export.mjs`（项目包） |

## 8. 失败模式速查（现象 → 先查哪里 → 常见根因）

| 现象 | 先查 | 根因/修法 |
|---|---|---|
| 对话“回复后停了/只做一个动作” | `studio.js` `send()` `autoContinue` 循环/熔断、`assistant.mjs` `wantsAll` 正则、`prompts` 规则 7；`8eda668` 的重复动作/诊断指纹熔断 | 自动闭环已实现：用户消息命中“全部处理/处理完/所有问题/剩余问题/闭环/自动处理/（自动继续）”；长任务暂停走 Job + self-heal；若仍停，看是否触发熔断/需要人工/上限 12 轮 |
| 看不到进度/以为没在处理 | `api.chatTurnStream` 是否带 `stream:true`；`startLive/updateLive/liveHtml`；`assistant.mjs` `onEvent`；`index.mjs` NDJSON+15s ping | 流式顺序应为 `plan → progress → ping… → result`；任务走 job 进度卡；长动作已 Job 化（`8eda668`） |
| 任务暂停后不会自己继续 | `runJob` `paused` 分支/`userPaused`；`resolve_conflict`；`autoResolveJob` `repairedCount` | 手动暂停（error 以“已暂停”开头）故意不自愈；冲突暂停自愈≤2 次；修不通且非临时错不 resume，保留人工提示 |
| 助手又把当前书当新书 | `/api/chat` 是否带 `projectId`；`studio.js` `contextSwitch`；当前是否 `mode='new'` | 只有无 `projectId` 才是开书策划；`new_book` 仅明确“新开一本”触发；历史按项目存 `localStorage.histories` |
| 助手 `none` 却答应“我来处理” | `prompts.mjs` 规则 6 / `assistantMessages` | 已明确禁止；真实模型偶尔不遵循时看 plan 输出；必要时补动作闭环测试 |
| 流式请求中文乱码 | 用 UTF-8 请求体（`curl --data-binary @utf8.json`），不要 Windows Git Bash 内联中文 `-d` | 回归/自动化用 Node fetch/rawRequest 没此问题 |
| 真实模型长任务超时/断线 | `server.requestTimeout`（已设 0）、NDJSON 15s ping、`api.js` 心跳忽略/flush、`JobRunner` 持久队列 | 2026-12-19 已修；若自定义网关/代理仍超时，查平台 `platforms-llm` 与 `llm` 预算 |
| 403/401/UNAUTHORIZED 测试异常 | 随机端口撞别的服务（Project Hub health 也回 200） | `tests/regression.mjs` `startTestServer` 认墨炉 health 形状并换端口重试 |
| `git push` 443 连不上 | 用 REST 脚本 `nf-push-all.mjs`；重启网络 | git 直连时好时坏；API 通常稳定；`pm_verify_sync` 的 `unreachable` 是网络问题 |
| 本地与远端 commit SHA 不同但内容一致 | `git fetch origin main` → `git diff HEAD origin/main` | 接手批次曾重写/对齐本地历史；以 tree 一致性为准，推后 `git update-ref` |
| 推送误删远端文档 | 只用 `nf-push-all.mjs`（无删除逻辑）；不要全量 tree 覆盖 | 历史事故已恢复（`e19e8a6`） |
| README 下载链接 404 / 文件名对不上 | Release 资产实际为 `minglu-*` ASCII 名；README/docs/index/PACKAGING 已对齐（2026-12-21） | 本地 `dist/` 构建为 `墨炉-*`；以后发新 Release 继续用 ASCII 名或同步改文档直链 |
| 旧文档说“待建/未实现” | 旧 `docs/HANDOFF_2026-11-25.md` 是设计卡；以 `README_FULL` 4.37–4.43 + 代码为准；本卡 2026-12-21 | 文档漂移：每次发版/大批次顺手更新本卡与 CHECKLIST |
| 试用书诊断第一条“规则卡不可执行：转” | `demo/seed-bundle.json` 是否被重生成；`validateRulebook(project,{strict:true})` | 示例包是静态快照，改规则/世界规则要跑严格校验 |
| 650 行 `HANDOFF.md` 认知负担/找不到当前状态 | 本卡已收敛；需要时把最新 commit/测试写进 §1 | 别让交接卡退化成流水账 |

## 9. 已验证项（可复跑）

- `node tests/regression.mjs` → **107/107**（2026-12-21 实跑；两仓均通过，且 `novel-forge-open/data/` 未再生成）
- `node scripts/eval-agent.mjs` → **26/26**（critical 24/24，score 100；`eval/reports/latest.json`）
- `node scripts/ci-health.mjs` → `health ok`
- `node scripts/blind-review.mjs --a a.txt --b b.txt --out <dir>` → 生成 `review.md` + `answer-key.json`（已用最小示例手工验证）
- 真实模型证据（历史记录，见 `docs/CHECKLIST.md` / `README_FULL` 4.43）：2026-12-15 流式助手实测；2026-12-19 书稿助手长动作 Job 化 + 成本记账 + 隔离真实模型（DeepSeek 写/规划 + GLM 审校）3 轮闭环实测（第 2/3 章物证连续性冲突清零、第 1 章定点修复 Job 跑通、10 笔用量日志入账）、M1–M6 全链路实测通过；本轮未重新烧真实模型
- 浏览器（Mock，2026-12-21）：临时 4486 实例录制 8 张实机界面（试用弹窗 → 示例书写作 → 书稿助手诊断 → 写下一章任务进度 → 任务完成 → 作品库 → 阅读器），合成 `docs/demo-walkthrough.gif`；已停 4486
- 2026-12-21 当前主实例 4477 正在运行供用户实测；GitHub 最新提交 CI 全绿（此前 `12c3d73` 对应 Pages deploy 成功）；Pages 页面 200 可访问

## 10. 已知限制与下一步建议

**边界**
- 定位是**个人单机工作台**（单进程、单用户、本地优先）；不做账号/多人实时协作、不托管云数据、不自动登录或上传第三方平台。
- 仓库已公开（AGPL-3.0 + 商业双授权）；**发新版 Release/改品牌/改定价/大规模推广前仍与用户确认**；macOS 包未签名公证。
- 本机 **4477 是唯一保留实例**；测试用临时端口/隔离数据，**用完关闭**。
- API Key 永不删改；不要用主库/主密钥做测试；`scripts/export-open.mjs` 未跟踪不要顺手提交。
- 真实模型质量仍受模型本身限制：系统能保证“账目清楚、引用可查、冲突可拦”，**不能保证每一章都好读**（README 已写明）。
- 当前未做：WebDAV/S3 直连、语音输入、服务端对话历史、多会话/多项目并行、Anthropic native Messages、移动端 App、多读者协同。

**建议下一步顺序（少手动、先证据后机制）**
1. **完成 L4 真实模型盲评基线**（本批已备好 `docs/REAL_MODEL_EVAL.md` + `scripts/blind-review.mjs`）：固定 2–3 个候选模型/提示词版本，在 Gold Set 上各跑 2 章，按 rubric 做 ≥6 次盲评，把偏好率/维度分差/成本写入 `REAL_MODEL_EVAL.md` §6。注意别用 Mock 评分或写手自评当质量依据。
2. **处理“综合分过线但 high 残留”**（FC-003；2026-12-14 真实 ch1 3.6/5 仍 3 high）：考虑把“存在已验证 high → 即使分数过阈值也触发一轮定点修复（并复检）”做成默认策略/可配置项，并用 L4 + 回归验证不误伤。
3. **社区发布与反馈闭环**：按 `docs/LAUNCH.md` §六清单在用户账号首发（不代发）；把首批 Issue/常见问题沉淀为 README FAQ / ISSUE_TEMPLATES；持续把真实失败写进 `docs/FAILURE_CASES.md`。
4. **文档漂移控制**：发版/大批次时更新本卡 §1 状态、`README_FULL` 新章节、`docs/CHECKLIST`；可考虑 CHANGELOG 或自动把最近 commit 摘要补进本卡；保持 `README` ↔ `docs/index.html` ↔ `PACKAGING.md` 资产名/链接一致。
5. **余下产品边界**：WebDAV/S3、语音、服务端对话历史/多端同步等按用户是否要做再启动；不要为了加功能破坏本地优先/零依赖/门禁不绕过的六条承重墙。

## 11. 快速命令

```bash
# 主实例（只保留 4477；用户实测期间别重启）
cd C:/Users/User/ZCodeProject/novel-forge
node scripts/desktop.mjs --no-open   # 启动
node scripts/desktop.mjs --stop      # 停止

# 隔离测试实例（示例；用完必须停掉，不要留 4485）
PORT=4486 NOVEL_DATA_DIR=C:/Users/User/.novel-forge-test/tmpdata \
NOVEL_SECRETS=C:/Users/User/.novel-forge-test/secrets.json node server/index.mjs

# 测试 / 评测
node tests/regression.mjs            # 105/105
node scripts/eval-agent.mjs          # 26/26
node scripts/ci-health.mjs           # health ok
node --check server/assistant.mjs    # 改动后语法检查

# 真实模型基线 + 盲评（先在隔离实例上）
node scripts/goldset.mjs --api http://127.0.0.1:4486/api --chapters 3 --label <model>-<date> --keep
node scripts/blind-review.mjs --api http://127.0.0.1:4486/api --a-project <pidA> --b-project <pidB> --chapter 1 --out eval/blind/<run>

# 推送（REST API；Git 直连不稳；先 dry）
node C:/Users/User/.novel-forge-test/scripts/nf-push-all.mjs --dry --message "…"
node C:/Users/User/.novel-forge-test/scripts/nf-push-all.mjs --message "…"
git fetch origin main && git update-ref refs/heads/main origin/main
gh api repos/remyoli77/novel-forge/commits/<sha>/check-runs --jq '.check_runs[]|.name+" "+.status+" "+(.conclusion//"-")'

# 开源镜像同步（手动 diff 核对；HANDOFF 只在主仓）
# 改动文件 cp 到 C:/Users/User/ZCodeProject/novel-forge-open，再 diff -rq server web tests scripts demo docs/screenshots 与 README*.md/docs/CHECKLIST.md/config.example.json

# Project Hub
cd C:/Users/User/ZCodeProject/project-hub
node scripts/launch.mjs              # 若 4517 没起
node scripts/pm.mjs entry create --file <entry.json>
# 回执：POST http://127.0.0.1:4517/api/projects/novel-forge/verify-sync {"entry_id":"…"}
```
