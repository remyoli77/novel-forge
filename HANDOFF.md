# 墨炉 Novel Forge · 交接卡片（2026-12-15）

> 给接手继续优化的 Agent。**先读本卡**，再按需查 `README_FULL.md` 第 4.37–4.42 节与 `docs/CHECKLIST.md` 顶部最新验收记录。
> 旧的《功能设计交接卡片》（截至 2026-11-25）已归档到 `docs/HANDOFF_2026-11-25.md`；`ARCHITECTURE.md` / `DESIGN.md` 是早期设计文档，**与运行代码不一致时以本卡和代码为准**。

## 0. 新会话开场提示（可直接粘贴）

> 接手墨炉 Novel Forge（`C:\Users\User\ZCodeProject\novel-forge`）。先读根目录 `HANDOFF.md` 与 `AGENTS.md`，再读 `README_FULL.md` 4.37–4.42 和 `docs/CHECKLIST.md` 顶部验收记录。当前 `main` = `87b5da3`，回归 `node tests/regression.mjs` 应为 102/102。先只读检查，再按我指定的方向优化；不要动 `data/`、`.local-secrets.json`，不要改 4477 主实例里我自己的作品。

## 1. 事实基线（先读，不要猜）

| 项 | 值 |
|---|---|
| 开发仓（有真实数据与密钥） | `C:\Users\User\ZCodeProject\novel-forge` |
| 开源镜像（对外发布树，无 data/密钥） | `C:\Users\User\ZCodeProject\novel-forge-open` |
| 技术栈 | Node 24+（零依赖，`node:sqlite`），原生前端 ES Modules，无构建步骤 |
| 入口 / 端口 | `node server/index.mjs`，默认 `127.0.0.1:4477`；桌面启动 `node scripts/desktop.mjs`（`--no-open` 不开窗，`--stop` 停） |
| **当前运行实例约定** | **只保留 4477 主实例**；用户明确要求 **不要 4485**；4485/4497 均已关闭。做演示/真实模型测试可临时起其他端口（用 `NOVEL_DATA_DIR` + `NOVEL_SECRETS` 指到 `~/.novel-forge-test/`），**用完必须关掉** |
| 主库 / 用户数据 | `data/novel-forge.db`（SQLite WAL）；主库里有用户正在写的真实项目 `p_4206759c9ebe`《穿书当账房，我靠平账保命》，**不要删除/重写/拿它做破坏性测试** |
| 主密钥 | `data/.local-secrets.json`（**永不删除/覆盖/提交**；设置页保存 Key 时也不要传短占位串） |
| 隔离测试数据/密钥/脚本 | `C:\Users\User\.novel-forge-test\{data,shots,secrets.json}`；脚本在 `...\scripts\`（`nf-push-all.mjs`、`nf-studio-e2e.mjs`、`nf-studio-smoke.mjs`）。**不要放 `C:/tmp`（会被系统清理）** |
| 主实例模型 | provider=`openai`（用户真实接口，Key 在 `.local-secrets.json`）；测试默认用 Mock |
| 回归 | `node tests/regression.mjs` → 当前 **102 通过 / 0 失败**（两个仓都应通过；测试用临时 DB、临时端口，不碰主库） |
| Agent 评测 | `node scripts/eval-agent.mjs` → 当前 **26/26**（Mock 隔离环境，报告写 `eval/reports/latest.json`；不代表真实文笔） |
| CI 自检 | `node scripts/ci-health.mjs` → `health ok`（README/开发记忆里旧的 `npm test` 对应 `node tests/regression.mjs`；本机 Git Bash 的 PATH 没有 npm，直接用 node） |
| 其它基准 | `node scripts/smoke.mjs`（**默认打 4477 且会清理测试项目，别对用户主库跑**）；`node scripts/longrun-bench.mjs`（16 项）；`node scripts/goldset.mjs`（真实模型基线，按需） |
| Git | `main` = `87b5da3`；远端 `origin/main` = `87b5da3`；工作树除未跟踪的 `scripts/export-open.mjs` 外干净 |
| GitHub 可见性 | `remyoli77/novel-forge` 目前 **PRIVATE**，Release `v1.0.0` 仍 **draft**（资产仍是 2026-12-10 构建，**安装包重建被用户推迟到优化全部完成后**）。**改 public / 发 Release 必须先征得用户明确同意** |
| 推送方式 | Git 直连 443 时好时坏；用 `node C:/Users/User/.novel-forge-test/scripts/nf-push-all.mjs --dry` 核对 → 不带 `--dry` 推送。脚本走 REST API，以**远端 tree 为底**只覆盖本地差异文件，**永不删除远端独有文件**。推后 `git fetch origin main` 再 `git update-ref refs/heads/main origin/main` 对齐 |
| 开源镜像同步 | 没脚本（旧的丢了）：改完主仓后把变化文件 `cp` 到 `novel-forge-open`，再 `diff -rq` 核对 `server web tests demo docs/screenshots` 与 `README*.md / docs/CHECKLIST.md / config.example.json`；镜像里没有 `HANDOFF.md`（本卡是内部交接，不进镜像） |
| Project Hub | `http://127.0.0.1:4517`（没起时在 `C:\Users\User\ZCodeProject\project-hub` 跑 `node scripts/launch.mjs`）；写入 `node scripts/pm.mjs entry create --file <json>`；回执走 `POST /api/projects/novel-forge/verify-sync {"entry_id":"…"}`；最新条目 `entry_08dd6021579f1025` |
| 文档索引 | `README.md`（功能地图 + 界面预览）、`README_FULL.md`（4.37 对话/作品库 → 4.38 试用 → 4.39 质量修复 → 4.40 书稿助手 → 4.41 进度可见 → 4.42 自动闭环）、`docs/CHECKLIST.md`（最新验收在最上面）、`docs/screenshots/01–09` |

## 2. 本轮（2026-12-15）已完成什么

| 批次 | 提交 | 内容 / 关键行为 |
|---|---|---|
| 对话开书 + 作品库 | `b4fed7e` | 侧栏「对话」一句话→可编辑设定卡→复用 `bootstrap`/`batch-write`（只到骨架/+第1章/+前3章）；侧栏「作品库」把正文落盘到可配置根目录（`book.json`/`book.md`/`chapters/`），阅读器、打开目录；云端 v1 = 指向网盘同步夹 |
| 试用模式 + 质量修复 + 截图 | `7f97fc9` | 免 Key 示例书 `demo/seed-bundle.json`（`POST /api/trial/seed`，入口在首启项目库弹窗/空状态/对话页/作品库）；首启 Mock 横幅；第一人称黄金三章把「我」算主角在场；`outlineBlock` 注入 `logicAudit` medium「写前审校提醒」；全 0 `stateDelta` 不再报缺 `ruleOps`；9 张截图重拍 |
| 书稿助手（当前作品对话） | `2781961` + `47af4c3` | 对话页「处理对象」默认绑定当前 `S.project`，按项目保存对话（localStorage `histories`），可切「＋ 新开一本」；`POST /api/chat` 带 `projectId` → `server/assistant.mjs`；动作白名单：诊断/改设定/改圣经/换方向/生成规则卡/整理规则卡/检查规则/生成大纲/批量大纲/重建大纲/写章/写下一章/批量写/修章/审校/继续任务/自动处理冲突(`resolve_conflict`)/取消任务；`GET /projects/:id/diagnose` 只读体检；只有明确说“新开一本”才 `contextSwitch:'new'` |
| 处理进度可见 | `8f54a02` | `POST /api/chat` 支持 `stream:true` NDJSON：`plan` → `progress`（含子步骤）→ `result`/`error`；对话尾部实时进度卡（阶段+秒表+进度条；任务类展示步骤清单/总步数/当前步/错误）；刷新后自动接管 active 任务；提示词禁止 `none` 时承诺“我来处理” |
| 自动闭环 | `87b5da3` | 意图/计划 `autoContinue`：用户要求「把问题都处理完/全部处理/所有问题/剩余问题/闭环/自动处理」时前端自动多轮循环（隐藏「（自动继续）…」消息，每轮重新诊断→选下一动作→等任务/流结束，最多 **12 轮**）；`runJob` 遇非用户手动暂停自动调用 `assistantActionTurn({action:{type:'resolve_conflict',jobId}})` 修复并 `runner.resume`（同任务最多 2 次，修不了才停）；`POST /api/chat` 带 `action` 可直接执行（仍经 `normalizeAction` 白名单校验） |

## 3. 不变量（不能破）

| ID | 规则 | 落地位置 | 违反后果 |
|---|---|---|---|
| INV-1 | **门禁不绕过**：规则卡 strict、大纲规则/叙事/连续性/逻辑审校、写作前逻辑闸门、审校/自动闭环阈值全部照旧；助手只调度现有 `agents` / `pipeline` | `pipeline.mjs`（`HumanNeededError` → paused）、`rulebook.mjs`、`agents.mjs` `generateBible` 硬门禁 | 用户信任崩坏；已多次出现“带病开书/改坏大纲”事故，不可回退 |
| INV-2 | **需要人工的冲突 → 暂停，不标失败也不跳过**；手动暂停（`error` 以“已暂停”开头）不能被自动恢复 | `pipeline.mjs` `HumanNeededError` / `finish(paused)`；`studio.js` `runJob` 的 `userPaused` 判断 | 用户看不到现场、自动误继续消耗费用 |
| INV-3 | **书稿助手动作必须服务端归一 + 白名单**：`normalizeAction` 校验类型/章号/字段范围；`update_bible` 只允许文本/列表/主角字段（配角卡编辑会抛错让去设定页）；主角改名走 `buildRenameMap`+`applyCharacterRename` 级联 | `assistant.mjs` `ACTION_TYPES`、`normalizeAction`、`applyProjectPatch`、`applyBiblePatch` | 让模型直接改整份 bible/rulebook 会破坏结构；客户端传 `action` 也仍走归一化，不可信任原始参数 |
| INV-4 | **新书/当前书严格分离**：无 `projectId` 的 `/api/chat` = `chatBookTurn` 开书策划；有 `projectId` = 书稿助手；`new_book` 只有明确指令才返回；不要在项目模式改 brief/建项目 | `server/index.mjs` chat 路由、`assistant.mjs` `assistantTurn`、`studio.js` `send()` | 用户投诉过“对话只能开书、续聊又开一本”——别回退 |
| INV-5 | **本机密钥永不删改**；隔离密钥/数据放 `~/.novel-forge-test/`，不放 `C:/tmp` | `store.mjs` secrets 读写；`C:/Users/User/.novel-forge-test/secrets.json` | 真实模型全部 401，且是用户明确要求 |
| INV-6 | **GitHub 推送不删远端独有文件**：用 `nf-push-all.mjs`（以远端树为底），本地开源镜像只是仓库子集 | `.novel-forge-test/scripts/nf-push-all.mjs` | 2026-12-14 曾误删 10 个 hermes 文档，后重建恢复（`e19e8a6`） |
| INV-7 | **Mock 与真实接口同契约**：所有任务/路由/JSON 契约在 Mock 下可跑通并可回归；Mock 数据用于测试流程，不代表文笔 | `server/mock.mjs`、回归套件 | 无 Key 测试/CI 失效 |
| INV-8 | **版本 append-only / 定稿锁定**：改正文追加版本，不静默覆盖；已定稿后被改动会 stale/降级，需重审/重定稿 | `store.mjs`、`agents.mjs`、`pipeline.mjs` | 无法回滚/对账，长篇记忆污染 |
| INV-9 | **文档同步要两仓验证**：主仓改完 `cp` 到 `novel-forge-open` 并 `diff -q` 确认；镜像 `README_FULL`/`CHECKLIST` 与主仓保持一致 | 手动同步流程 | 本轮曾出现镜像比主仓新/旧不一致 |
| INV-10 | **不擅自改公开状态/价格/品牌/设计**：仓库 PRIVATE、Release draft、安装包重建、公开仓库都等用户明确同意；品牌视觉归用户 | 用户既有约定 | 越权/事故 |

## 4. 架构与主链路

**分层（依赖方向：上层调下层，下层不反向依赖）**

```
web/ (index.html, css/app.css, js/app.js + store.js + api.js + views/*)
   │  fetch / SSE / NDJSON
server/index.mjs            路由、静态资源、SSE hub、JobRunner 单例
   ├─ assistant.mjs        书稿助手：diagnose / snapshot / plan / execute / direct action
   ├─ studio.mjs           开书策划 chatBookTurn（brief 归一）
   ├─ trial.mjs / library.mjs  试用静态示例书 / 作品库落盘
   ├─ pipeline.mjs         JobRunner、step 执行、暂停/恢复、自动闭环/自动修复
   ├─ agents.mjs           圣经/规则卡/卷/大纲/正文/审校/修复/编年史（主要 LLM 调用）
   ├─ rulebook.mjs/checks.mjs/continuity.mjs/rename.mjs/chain.mjs   确定性校验
   ├─ memory.mjs           上下文装配、memory 写、影响面、outlineBlock
   ├─ prompts.mjs         全部提示词与 JSON 契约（含 chatBookMessages / assistantMessages）
   ├─ llm.mjs + mock.mjs + platforms-llm.mjs   网关/Mock/平台适配
   ├─ store.mjs            SQLite + JSON 迁移 + 项目包 + config/secrets
   └─ export/eval/naming/cover/ranking/mcp/ocr/... 其它能力
```

**主链路 A：新书对话**
`studio.js`（mode new）→ `api.chatTurn({messages})` → `Studio.chatBookTurn` → `POST /api/projects` → `bootstrap` job（bible → volumes → outline_batch）→ 视档位 `batch-write` job（chapter: outline? → write → postprocess(autoLoop/autoRepair) → drift）→ 完成后自动进作品库（`Library.autoWriteWork`）。

**主链路 B：当前书对话 / 书稿助手**
1. `studio.js` `send()`：用户消息写入 `state.messages` → `startLive()` → `api.chatTurnStream({projectId, messages}, onEvent)`。
2. 服务端 `assistantTurn`：`diagnoseProject` + `projectSnapshot` → `chatJSON(task:'assistant_plan')` → `normalizeAction` → 流式 `plan` 事件 → `executeAction`（同步动作内部发 `progress`；长任务交 `runner.create` 返回 job）→ `result` 事件（含 `action/result/job/autoContinue`）。
3. 前端：`updateLive` 显示阶段；`job` 存在则 `setLiveJob` + `await runJob(pid, job.id)`；`runJob` 轮询 `GET /projects/:id/jobs` 更新任务进度卡/右侧面板；终态清理 live 并写结果消息；任务暂停且非手动时自动调 `POST /api/chat {projectId, action:{type:'resolve_conflict', jobId}, stream:true}`（`assistantActionTurn`，无 LLM 规划）→ 成功后继续轮询同一 job（≤2 次）。
4. `autoContinue`：若结果带 `autoContinue:true` 且 `action.type!=='none'` 且 job 正常 done，`send()` 自动追加隐藏用户消息「（自动继续）…」进入下一轮（最多 12 轮），直到助手返回 `none` 总结或需要人工。
5. 完成/暂停/失败消息与诊断面板刷新：`loadProject(pid)` + `loadBookPanel(pid)`（`GET /projects/:id/diagnose`）。

**任务与状态机**

- Job：`queued → running → done | paused | failed | cancelled | interrupted`；`runner.resume(jobId)` 把 failed/running step 重置 pending 并重新入队；`HumanNeededError` → step failed + job paused（`error` 为原因）；服务重启把 running/queued 标成 interrupted（`NOVEL_AUTO_RESUME=1` 时最多自动续跑 3 次）。
- Step ids：`bible / volumes / outline / outline_batch / write / continue / postprocess / review / chronicle / drift / import_characters / import_bible / style_backfill / mark_stale / export`。
- Chapter：`planned → drafted → reviewed → approved`（可 reopen/stale；改正文降级 drafted 并清 review），版本在 `chapter.versions[]`（append-only，`currentVersion` 指向当前）。
- 关键数据（都在 project JSON + 表）：`bible`（logline/theme/conflict/worldRules/taboos/endingImage/protagonist/cast/mainline/rulebook/rulebookAudit）、`volumes[]`、`chapters[]`（outline + logicAudit/ruleAudit/continuityAudit/ruleOps/stateDelta）、`memory`（facts/props/promises/summaries/ruleStates/characters/timeline/foreshadows）、`settings`（autoLoop/autoReview/reviewThreshold/autoRepair/autoRepairThreshold/outlineLogicGate/compressOverlong…）、`source`（trial-demo 用于试用书）。

## 5. 接口速查（有副作用标 ⚠️）

| 接口 | 说明 |
|---|---|
| `POST /api/chat` | 无 `projectId`：开书策划（brief）；有 `projectId`：`assistantTurn`；有 `projectId`+`action`：直接执行动作 `assistantActionTurn`；带 `stream:true` 时返回 `application/x-ndjson`（`plan` / `progress` / `result` / `error`） |
| `GET /api/projects/:id/diagnose` | 只读体检：规则卡严格校验 / 大纲规则+叙事+连续性+逻辑审校 / 缺大纲 / 低分+遗留 high / 暂停与失败任务 |
| `POST /api/projects/:id/jobs` | ⚠️ 创建任务：`bootstrap` / `batch-write` / `outline-batch` / `chapter`（章节内部） / `batch_review` / `batch_chronicle` / `recompute` / `backfill` / `cascade` |
| `GET /api/projects/:id/jobs` / `POST /api/jobs/:id/{pause,resume,cancel}` | 任务查询与控制；resume 对 paused/failed/interrupted 都可用（会重置 failed/running step） |
| `POST /api/projects/:id/chapters/:n/{write,continue,repair,outline/repair,review,rewrite,chronicle,approve,reopen}` | ⚠️ 章节级操作；`approve` 触发记忆重算与自动落库 |
| `POST /api/projects/:id/rulebook/{generate,relabel,check,recompute}` | ⚠️ 规则卡生成/整理/检查/重算账本 |
| `POST /api/projects/:id/bible` / `volumes` / `directions` / `outline` | ⚠️ 生成/重建类（有 LLM 成本） |
| `POST /api/trial/seed`、`GET /api/trial` | 试用示例书载入（静态 `demo/seed-bundle.json`，不调模型）/状态 |
| `GET /api/library`、`POST /api/library/:pid/write`、`GET /api/library/:pid`、`POST /api/library/:pid/open`、`POST /api/library/check`、`POST /api/library/open-root` | 作品库列表/落盘/读取/打开目录/目录检查 |
| `GET/PUT /api/config` | ⚠️ 配置读写（Key 只显示掩码/留空不改）；`library.root`、`provider` 等 |
| `POST /api/import/*`、`GET /api/export/*` | 导入导出（项目包等） |

## 6. 书稿助手动作表（`server/assistant.mjs`）

`none / diagnose / new_book / patch_project / update_bible / generate_directions / generate_bible / generate_rulebook / relabel_rulebook / check_rules / outline_one / outline_batch / outline_repair / write_chapter / next_chapter / batch_write / repair_chapter / review_chapter / resume_job / resolve_conflict / cancel_job`

- 同步动作（在 HTTP 请求内执行，流式 `progress` 事件持续更新）：`diagnose`、`patch_project`、`update_bible`、`generate_directions`、`generate_bible`、`generate_rulebook`、`relabel_rulebook`、`check_rules`、`outline_repair`、`repair_chapter`、`review_chapter`、`resolve_conflict`。
- 任务动作（返回 job，前端轮询）：`outline_one`（单章 outline job，`force`）、`outline_batch`、`write_chapter`、`next_chapter`、`batch_write`（chapter / batch-write）。
- `resolve_conflict`（`autoResolveJob`）：按暂停错误文本/失败步骤章节号修复——规则卡不可执行→`generateRulebook`；缺大纲→`generateOutline`；规则错→`regenerateOutlineForRuleConflict`；叙事错→`repairOutlineNarrative`；逻辑硬伤→`repairOutlineLogic`；低分/闭环未通过→`repairFromReview`；用户手动暂停或临时网络错→直接 resume；无修复项且非临时错误→不 resume 并说明原因。
- 自动闭环上限：前端 `MAX_ROUNDS = 12`；`runJob` 自愈上限 2 次/任务；`runJob` 自愈走直接动作入口不额外消耗规划 LLM。
- 注意：`assistantTurn` 目前**没有把规划用的 LLM 调用记入 project.usageLog/cost**（只把 usage/cost 放在响应里）；如果需要完整成本账本，应在 `assistantTurn`/`assistantActionTurn` 里补记账（类似 `agents.mjs` 的 `account()`）。

## 7. 扩展点（想加 X 改哪几个文件）

| 想加的东西 | 改动位置 |
|---|---|
| 新书稿助手动作 | `assistant.mjs`（`ACTION_TYPES`/`ACTION_LABELS`/`normalizeAction`/`executeAction`）→ `prompts.mjs` `assistantMessages` 动作清单与规则 → `mock.mjs` `assistant_plan` 关键词路由 → `studio.js` `ACTION_LABELS` → `tests/regression.mjs` |
| 新任务步骤（Job 内） | `pipeline.mjs` `runStep` switch + `build*Steps`；`index.mjs` 创建任务；前端 `progress`/任务 UI 自动按 steps 显示 |
| 新前端页面 | `web/index.html`（nav 项）→ `web/js/app.js` `VIEWS` / `NO_PROJECT_VIEWS` → `web/js/store.js` `views` 白名单 → `web/js/api.js` → `web/js/views/<name>.js` → `web/css/app.css` → 回归里的注册断言 |
| 新模型/平台适配 | `server/models.mjs`（预设/模型列表）、`platforms-llm.mjs`（chat 兼容参数计划）、`llm.mjs` |
| 作品库新存储后端（WebDAV/S3） | `server/library.mjs`（`libraryRoot/writeWork/listWorks/readWork`）+ `store.mjs` config schema + 设置页 `app.js` 图书馆卡片；当前设计是“目录 + 网盘同步夹” |
| 新审校规则/确定性检查 | `rules.mjs`（默认规则）、`checks.mjs`（flags/跑分）、`verdict.mjs`（accept/polish/rewrite） |
| 新提示词/输出字段 | 集中改 `prompts.mjs`，并同步改 `mock.mjs` 与回归断言（Mock 与真实同契约） |
| 新书籍数据/备份字段 | `store.mjs`（迁移/保存/导出）+ `export.mjs`（项目包） |

## 8. 失败模式速查（现象 → 先查哪里 → 常见根因）

| 现象 | 先查 | 根因/修法 |
|---|---|---|
| 对话“回复后停了/只做一个动作” | `studio.js` `send()` 的 `autoContinue` 循环、`assistant.mjs` `wantsAll` 正则、`prompt` 规则 7 | 自动闭环已实现（`87b5da3`）：先确认用户消息命中“全部处理/处理完/所有问题/剩余问题/闭环/自动处理/（自动继续）”；任务暂停自动 `resolve_conflict`。刷新页面加载最新 JS |
| 看不到进度/以为没在处理 | `api.chatTurnStream` 是否在请求体带 `stream:true`；`studio.js` `startLive/updateLive/liveHtml/poll`；`assistant.mjs` `onEvent` emits；`index.mjs` NDJSON 路由 | 流式事件顺序应为 `plan → progress → result`；任务走 `job` + `poll` 的任务进度卡；同步动作要有 `progress`；不要回到单次 JSON |
| 任务暂停后不会自己继续 | `runJob` 的 `paused` 分支 / `userPaused` 判断 / `resolve_conflict` | 手动暂停（`error` 以“已暂停”开头）故意不自愈；冲突暂停走自愈≤2 次；`resolve_conflict` 修不了会返回 ok:false 并保留人工提示 |
| 助手又把当前书当新书 | `/api/chat` 请求是否带 `projectId`；`studio.js` `contextSwitch` 分支；`studio.js` 是否在 `new` 模式 | 只有无 `projectId` 才是开书策划；`new_book` 仅明确“新开一本”触发；历史按项目存在 `localStorage.histories` |
| 对话里 `none` 却答应“我来处理” | `prompts.mjs` 规则 6 / `assistantMessages` | 已明确禁止；真实模型偶尔不遵循时，用户看到空动作应刷新/重试或检查 plan 输出 |
| 流式请求返回奇怪乱码 | 用 UTF-8 请求体（`curl --data-binary @file.json`），不要 Windows Git Bash 内联中文 `-d` | 回归用 Node fetch/rawRequest 没此问题 |
| 任务显示 running 但页面不动 | `GET /projects/:id/jobs` 的 steps/params；`pipeline` 是否在等 LLM；`usageLog` 最新 `at/ms` | 真实模型单步可能 20–120s；看 `usageLog` 判断是否在调模型；检查是否 paused（`error`） |
| 403/401/UNAUTHORIZED 测试异常 | 随机端口是否撞上别的服务（如 Project Hub 也回 health 200） | `tests/regression.mjs` 的 `startTestServer` 已认墨炉 health 形状并换端口重试 |
| `git push` 443 连不上 | 重启网络/改用 REST API 脚本 `nf-push-all.mjs` | 本机 git 直连 GitHub 时好时坏；API 通常稳定；`pm_verify_sync` 的 `unreachable` 是网络不可达而非未备份 |
| 推送误删远端文档 | 使用 `nf-push-all.mjs`（不删除远端独有）；不要用全量 tree 覆盖 | 历史事故已恢复，脚本默认无删除逻辑 |
| 改了主仓文档但镜像没变 | 手动 `cp` 后用 `diff -q` 两仓核对；`README/README_FULL/docs/CHECKLIST/config.example` 都要过 | 旧同步脚本丢了；新文档务必主仓先改、再同步镜像 |
| 旧文档说“待建/未实现” | 看 `docs/HANDOFF_2026-11-25.md` 是历史设计；以 `README_FULL` 4.37–4.42 + 代码为准 | `readme`/`DESIGN` 部分仍停留在早期版本 |
| 试用书诊断第一条“规则卡不可执行：转” | `demo/seed-bundle.json` 是否被重生成；`validateRulebook(project,{strict:true})` | 示例包是静态快照，改了规则卡/世界规则要跑严格校验（旧包“转移给”已改“由…接手”） |

## 9. 本轮已验证项（可复跑）

- `node tests/regression.mjs` → **102 passed / 0 failed**（main 与 open 镜像均需通过）
- `node scripts/eval-agent.mjs` → **26/26**（`eval/reports/latest.json`；Mock 隔离）
- `node scripts/ci-health.mjs` → `health ok`
- 浏览器（Mock）已验证：绑定当前书 → 诊断 → 改设定/圣经 → 生成大纲 → 写下一章 → 新开一本切换/切回历史保留 → 暂停自愈恢复 → 「把这些问题都处理完」连续自动补第4–9章大纲 6 轮（测试上限，现 12）；慢速流三阶段与任务进度卡
- 真实模型（4497 隔离实例，已按用户要求关闭）：`/api/chat stream` 收到 `plan:check_rules → progress(检查规则卡与账本) → result`；流式诊断能列出 ch2/3 工牌物证冲突、9 章缺大纲、ch1 三条 high
- 2026-12-15 主实例（4477）用户项目事实：14:01 发起 `outline-batch 4–12`，14:07 完成，12 章大纲齐全；当时剩余问题为第 1/2 章 high 问题（之后再未在用户项目上做自动修复测试）

## 10. 已知限制与建议的下一步

**必须记住的边界**
- 仓库仍 **PRIVATE**、Release `v1.0.0` **draft**；安装包（Windows 便携/安装器、macOS）**尚未重建**（用户要求“等完整优化好再做”）；公开仓库/发版/改品牌都要问用户。
- 主实例 **只保留 4477**；不要把 4485/4497 长期留着（用户明确说过“4485 不要”）。
- 本机 Key 永不删改；不要用未清洗的主库/密钥做测试；真实模型测试用 `~/.novel-forge-test/` 独立数据 + secrets。
- 根目录 `scripts/export-open.mjs` 是外部出现、未跟踪的文件（主仓和镜像各有一份），本轮未提交；不要顺手 `git add -A` 把它带进提交，除非用户确认。

**建议下一批优化顺序（按用户偏好：少手动、自动闭环、先证据后机制）**
1. **真实模型闭环验收**：在隔离实例上用用户的新书（复制项目或副本）跑一次「把这些问题都处理完」，验证：real LLM 每轮选动作→修复→重新诊断→最终归零/需要人工；针对 `repairFromReview` 后 high 仍残留、重复同一动作无进展时记录并提前停止（目前只靠 12 轮上限/模型自觉）；把参数量/成本/耗时写进答复。
2. **成本账本补齐**：`assistantTurn`/`assistantActionTurn` 的规划与动作 LLM 调用目前没计入 `project.usageLog`/cost（响应里只带单次 cost），补一个类似 `account()` 的记账并让评估页可见。
3. **把长同步动作任务化**：`generate_bible/rulebook/outline_repair/repair_chapter/review_chapter/resolve_conflict` 仍在单次请求里跑（只靠实时进度卡），如果超时/断线会丢现场；可增加 pipeline step 类型（如 `rulebook`/`outline_repair`/`repair`），让它们也走 Job 状态机与恢复。
4. **质量面**：真实模型 high 未清（综合分 ≥3.6 仍可能有 3 条 high）、篇幅控制、跨章场景同构、账本落地服从度；用 `scripts/goldset.mjs` / 隔离 E2E 做前后对比，不要用 Mock 文笔当质量依据。
5. **对话能力扩展**：配角卡对话编辑（目前拒绝并指向设定页影响面分析）、正文逐句/段落修改（目前整章修复/重写）、服务端对话历史、多会话/多项目并行、语音输入。
6. **其它路线图**：WebDAV/S3 直连云存储、发布包/渠道、安装包重建（等用户拍板公开/发版时一起做）、移动端/桌面壳、公开仓库前的文档去隐私检查（不要带 `C:\Users\...`、密钥、真实作品名）。

**文档/实现偏差**
- `HANDOFF.md` 已由本卡替换；旧设计卡在 `docs/HANDOFF_2026-11-25.md`（很多“待建”早已实现，别当现状）。
- `README.md` 链接 `HANDOFF.md`；`README_FULL.md` 4.37–4.42 是当前新功能的权威说明；`docs/CHECKLIST.md` 顶部是 2026-12-15 最新验收。
- 开源镜像 `novel-forge-open` 当前与主仓共享文件一致（2026-12-15 87b5da3 同步后）；镜像不含本 HANDOFF 卡。
- 本卡若与代码不一致：以代码 + 回归为准，修完顺手更新本卡。

## 11. 快速命令

```bash
# 主实例（只在需要时；用户要求保留 4477）
cd C:/Users/User/ZCodeProject/novel-forge
node scripts/desktop.mjs --no-open   # 启动（PID 写 data/server.pid）
node scripts/desktop.mjs --stop      # 停止

# 隔离测试实例（示例）
PORT=4486 NOVEL_DATA_DIR=C:/Users/User/.novel-forge-test/tmpdata ^
NOVEL_SECRETS=C:/Users/User/.novel-forge-test/secrets.json node server/index.mjs
# 用完务必停掉；不要留 4485

# 测试
node tests/regression.mjs            # 102/102
node scripts/eval-agent.mjs          # 26/26
node scripts/ci-health.mjs           # health ok
node --check server/assistant.mjs    # 改动后语法检查（同理各文件）

# 推送（Git 直连不稳时用 REST 脚本；先 dry 再实际）
node C:/Users/User/.novel-forge-test/scripts/nf-push-all.mjs --dry --message "…"
node C:/Users/User/.novel-forge-test/scripts/nf-push-all.mjs --message "…"
# 推后确认远端与本地一致
git fetch origin main && git update-ref refs/heads/main origin/main
gh api repos/remyoli77/novel-forge/commits/<sha>/check-runs --jq '.check_runs[]|.name+" "+.status+" "+(.conclusion//"-")'

# Project Hub
cd C:/Users/User/ZCodeProject/project-hub
node scripts/launch.mjs              # 若 4517 没起
node scripts/pm.mjs entry create --file <entry.json>
# 回执：POST http://127.0.0.1:4517/api/projects/novel-forge/verify-sync {"entry_id":"…"}
```
