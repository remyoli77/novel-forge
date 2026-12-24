# 上传前检查清单

上传到 GitHub / Gitee 之前，逐项确认。全部打勾再推。

> **验收记录（2026-12-24 V4.7 · FC-008 去补丁味与反向联动自检 + `autoLoopPreferPolish` 白名单补齐）**：① **`server/prompts.mjs`**：`repairMessages` 新增「最小侵入、严禁补丁味」硬规则（只改最小必要字句、禁叙述者旁白解释句与缝补句、保持原句式节奏）；`writeMessages` 规则 8 补充「去补丁味」（数值融入动作/道具/短对白，禁说明书旁白）；`outlineMessages` 新增「反向联动自检」（非 0 `stateDelta` 必有 `ruleOps` 来源、固定效果扣除项非例外不得写 `0`）。② **`server/assistant.mjs`**：`applyProjectPatch` 的布尔白名单补齐 `autoLoopPreferPolish`。③ **测试与文档**：`tests/regression.mjs` 新增 FC-008 提示词与白名单断言（107→108）；`README.md` / `docs/index.html` 回归数同步为 `108`；更新 `docs/FAILURE_CASES.md` FC-008 与 `CHANGELOG.md`。④ **验证**：主仓与 `novel-forge-open` 双仓回归均 **108/108**（`novel-forge-open/data/` 未产生）；`eval-agent.mjs` 通过；`ci-health.mjs` `health ok`；`export-open.mjs --check-only` 133 文件 0 泄露。

> **验收记录（2026-12-21 首轮 L4 真实模型配对盲评与 FC-008 沉淀）**：隔离 `4486`（`conn_default`，DeepSeek 写 + GLM 审；`4477` 全程未重启，评完即停 `4486` 并清理临时库）完成两次实测：① 独立双跑首次发现开书波动（A 组 `p_7adb6010b16d` 第 1 章撞 `ruleOps`/`stateDelta` 规则冲突暂停，B 组 `p_7e79f3062691` 开书 70s、第 1 章 1294 字 / 3.4 / high 2 / 0 阻断 / 165s 后暂停）；② **同大纲快照配对盲评**（`p_91aafc818057` 克隆 → A 单轮 `p_eb27b423ea5e` vs B 自动闭环 `p_61f3685abfa5`，ch1/ch2 共 2 对）：人工盲评 **2/2 偏好单轮基线（作品乙）**（「读起来的干净更有人感和隐隐入神」）。L3 统计：单轮 `92.1k tok / 165s`（ch1 `2.8/7h/ledger+contract/1356字`、ch2 `3.4/5h/ledger/1453字`）vs 闭环 `319.7k tok / 539s`（3.47× Tokens / 3.27× 耗时；ch1 `2.8/4h/ledger/1331字 paused`、ch2 `2.8/4h/0阻断/1369字 paused 回滚第1轮`）。结论已写入 `docs/REAL_MODEL_EVAL.md` §6 与 `docs/FAILURE_CASES.md` **FC-008**（仅文档沉淀，未改代码、暂不改默认 `autoLoop`）。

> **验收记录（2026-12-21 V4.5 · FC-003 高危自动修复与暂停 + 盲评满分修正 + 多稿预算对齐 + 离线 GIF 兜底 + 社区模板 + 回归数据隔离）**：① **盲评量表修正**：`scripts/blind-review.mjs` 与 `docs/REAL_MODEL_EVAL.md` 的 6 维盲评满分从 `25` 改为 `30`；样例运行验证 `review.md` 含 `满分 30`。② **FC-003 缺口与暂停闭环**：`server/verdict.mjs` `fixableFlags` 补入 `must_avoid`；`server/store.mjs` `settings` 新增 `autoRepairOnHigh: true`（同步接入 `server/assistant.mjs` 白名单与 `web/js/views/concept.js` `#tp-autorepair-high`）；`server/pipeline.mjs` 抽取 `evalAutoRepairTrigger` 与 `evalAutoRepairStop`——在 `autoLoop: false, autoRepair: true` 下即使综合分 ≥ 阈值、存在已核验且唯一定位的 `high` 或阻断规则 `blocking` 也触发定点修复（编造/非唯一引文不误触发），保留 `reverted` / `effectiveApplied` 统计，且修复后若仍残留已核验 `high`/阻断且 `autoRepairPause !== false` 同样暂停并列明剩余数量；同步更新 `docs/FAILURE_CASES.md` FC-003。③ **预算与离线兜底**：`server/agents.mjs` 抽取 `proseMaxTokens(targetWords)`（`Math.max(2000, Math.round(targetWords * 3.2))`）复用至 `writeChapter`（含长度重试）、`writeMultipleDrafts` 与 `abWriteDraft`；`docs/index.html` 演示 GIF 增加 `onerror` 回退至 `./screenshots/07-studio.png` 并显示离线提示（Chrome 无头实测通过）。④ **开源规范与测试隔离根治**：新增 `.github/ISSUE_TEMPLATE/{bug_report.yml,feature_request.yml,config.yml}`、`CHANGELOG.md` 与 `README.md` 链接；清理 `novel-forge-open/data/` 测试残留，在 `tests/regression.mjs` 顶部补 `process.env.NOVEL_DATA_DIR = TMP` 并将 `server/index.mjs` `DATA_BACKUP` 改为 `path.join(DATA, 'backups')`；`README.md` 与 `docs/index.html` 回归数同步为 `107`。⑤ **验证**：主仓与 `novel-forge-open` 双仓回归均 **107/107**（且 `novel-forge-open/data/` 未再产生）；`eval-agent.mjs` 关键项 **24/24**（首轮 26/26 · 100 分，二次 Mock 随机波动 25/26 · 96.2 分）；`ci-health.mjs` `health ok`；`export-open.mjs --check-only` 133 文件 0 泄露；4477 主实例全程未重启。

> **验收记录（2026-12-21 真实模型评估体系 + 发布链接修复 + 演示素材 + 交接卡片刷新）**：① **发布链接修复**：README 与 `docs/index.html` 的下载区对齐 Release v1.0.0 实际资产名 `minglu-windows-setup-v1.0.0.cmd` / `minglu-windows-portable-v1.0.0.zip` / `minglu-macos-v1.0.0.zip` / `SHA256SUMS.txt`，补 Release 页与直链；`docs/PACKAGING.md` 注明 GitHub 用 ASCII 名、本地 `dist/` 产 `墨炉-*` 内容一致。② **真实模型评估体系**：新增 `docs/REAL_MODEL_EVAL.md`（L1/L2/L3/L4 分层、Gold Set 隔离流程、6 维盲评 rubric、升格/阻断口径、现有真实模型证据表）与 `docs/FAILURE_CASES.md`（7 条真实失败/修复案例 FC-001~007 + 模板）；新增 `scripts/blind-review.mjs`（两份文本或两个项目同章章节 → 随机「作品甲/乙」`review.md` + `answer-key.json`，支持本地文件/API，`npm run eval:blind`）；用最小样例手工验证通过。③ **可见度素材**：临时 Mock 实例（4486，已关闭）实机采样 8 帧，生成 `docs/demo-walkthrough.gif`（约 4MB / 20 秒，带中文字幕），嵌入 README「20 秒看懂墨炉」与展示页 `#demo`；展示页 hero 新增 Release 下载与演示按钮、`docs/LAUNCH.md` 补发布清单/英文帖模板；`package.json` homepage 指 Pages、新增 `eval:blind`。④ **交接卡片**：`HANDOFF.md` 刷新到 2026-12-21（公开仓库/Release v1.0.0/Pages/105 测试/4.43 Job 化与成本记账/本批新增评估与文档/下一步），仍只保留 4477 主实例供用户实测。⑤ **回归**：主仓 `node tests/regression.mjs` 105/105（仅文档/脚本改动，未触碰运行时）；4477 保持运行未重启。

> **验收记录（2026-12-15 全栈深度体检修复 21 个文件）**：① **后端 P0/P1 修复**：`store.deleteProject` 补删 `chapter_commits` / `chapter_trash`，`DELETE /api/projects/:id` 先调 `runner.cancelProject(id)` 并在 `pipeline` 落盘前检查项目存在防插回僵尸项目；`POST /api/system/backup` 限制仅允许 `DATA_BACKUP` 内合法文件名防路径穿越；`rulebook.mjs`/`util.mjs` 修复 `Number(null)===0` 将无下限状态静默改为 `min:0`、修复单单位余量正则 `remRe` 漏 `[]` 并改为比对写后 `next`；`pipeline` 重写中途暂停不再把新残稿拼到旧整章末尾致内容翻倍，大纲重建后补 `saveProject`；`repairMessages` 注入大纲与知识边界、`applyRepairPayload` 复用 `verifyQuote` 定位、`repairFromReview` 保留全部 high 且 `reverted` 时归零 `applied`、落盘重读 `getChapter` 不覆写 `reviewed` 状态；`autoLoopChapter` 修复 `finalAccepted` 恒假与 `polish→rewrite` 升级被误早停；超长压缩 `guardFailed` 保持原稿重试；`export.mjs` 清洗 XML 1.0 非法控制字符并补 DOCX `word/_rels/document.xml.rels`；`importer.mjs` 支持单章标题与单换行长文本切分。② **前端 P0/P1 修复**：`ui.js` 将 `confirmDialog` 改为独立顶层 `#confirm-mask` 彻底根治弹窗内二次确认销毁父弹窗崩溃；`write.js` 删除未定义 `toastAsync` 并补 `job-done` 切页守卫；`library.js` 补齐阅读器目录 `id="wr-toc"` 与并发加载 Promise 复用；`canon.js` 编辑人物卡保留已累计 `state`、隐藏 `facts`/`relations` 误触新增、影响面 0 章隐藏按钮防 `Infinity`；`progress.js` 修复双任务并发进度条不显示；`store.js`/`app.js` 删末项清空残余状态并隐藏 `#chain-bar`、保存配置刷新顶栏 Mock 标；`materials`/`eval`/`reviewrules` 补异步切页竞态守卫，`reviewrules` 同步未保存开关；`timeline.js` 补删除按钮；`canon`/`timeline`/`outline` 3 处补 `esc()` 转义。③ **开书对话防连环反问 + 抽题材书名升级**：`studio.mjs`/`prompts.mjs` 在助手已追问过 1 轮或用户说“换个主题/换个设定/题材一起换/你来想一个新的”时启用 `forceReady`/`discardOld` 强制直接出设定卡（模型仍反问时自动严约束重试一次）；`prompts.mjs` + `naming.mjs` 重构起名标准为「朗朗上口 + 目标明确 + 松绑三卡硬拼」，升级 `titleReadable`（拦截 14+ 字无停顿憋气句与虚词堆砌）、新增 `titleCatchinessScore` 择优排序与 `titleVersion:2` 旧池自动降权，并在 `/api/naming/instant` 与新建长篇 UI 新增「跳过旧池现想（`skipPool`）」入口；同时打通一句话开书对话（`studio.mjs` 对齐新书名公式 + 注入 `topNamingHints` + 设定卡新增「换个顺口书名」按钮）与卡池自进化闭环（`trimThemePool` 自动清洗不顺口旧卡并按顺口度优先淘汰、新增 `POST /api/naming/theme-feedback` 与 `POST /api/naming/adopt` 实现候选卡一键「× 不合适」淘汰/换一批微降权/开书采纳正反馈沉淀）。④ **测试**：两仓回归 **105/105**、`eval-agent` 通过、`ci-health` OK、`export-open --check-only` 通过。

> **验收记录（2026-12-15 书稿助手可靠性加固 + 长动作 Job 化 + 成本记账 + 真实模型闭环实测）**：① **代码审计修 6 项确定性缺陷**：`applyProjectPatch` 浮点阈值/费用不再 `Math.round`；`prompts.mjs` 规则 8 `autoContinue` 示例层级修正且服务端兼容 `plan.action?.autoContinue`；`autoResolveJob` 区分真实修复数 `repairedCount`，修不通且非临时错不再盲目 `runner.resume`；`repairOutlineComprehensive` 统一覆盖规则/连续性/叙事/逻辑硬伤；`server/index.mjs` 设 `server.requestTimeout = 0` + 15s NDJSON `ping` 保活，`api.js` 忽略心跳并 flush 尾部缓冲；`studio.js` 新增诊断指纹/重复动作**无进展熔断**、「停止自动继续」按钮、`pushMessage(pid, ...)` 防切书串消息。② **长动作 Job 化 + 长书视野 + 成本记账**：导出 `agents.account()`，将 `assistantTurn` 规划调用记入 `project.usageLog`（`assistant_plan`）；`pipeline.mjs` 新增 `rulebook` / `outline_repair` / `repair_chapter` 步骤，`generate_bible` / `generate_volumes`（新增）/ `generate_rulebook` / `outline_repair` / `repair_chapter` / `review_chapter` 全部走 `JobRunner` 持久队列；`diagnoseProject`（40 章）与 `projectSnapshot`（20 章）改用「有问题章 + 最近已写 + 待写」优先窗口。③ **真实模型隔离闭环实测抓真 Bug 并复验通过**：首次实测触发连续无进展熔断（45s 省下后续空转），暴露出 `regenerateOutlineForRuleConflict` 内部 `collectIssues()` 遗漏 `validateOutlineContinuity`；补齐后复测（DeepSeek 规划/修复 + GLM 主审/对抗审/第三票，3 轮总耗 2m10s / $0.0151）：第 2 章与第 3 章物证连续性冲突全部一次/二次清零（error 归零），第 1 章定点修复走 Job 完成（3.6→3.6，应用 3 处），10 笔用量日志完整入账（含 3 笔 `assistant_plan`）。④ **作品库删除 + 修复高危优先**：新增 `DELETE /api/library/:pid`（`Library.deleteWork` 路径越界与 `book.json` 校验，只删落盘目录不动主库），作品库列表与阅读器新增「删除」按钮与二次确认；`repairFromReview` 改为严格 `high > medium` + 唯一引文优先排序并过滤 `status==='fixed'`。⑤ **测试**：两仓回归 **104/104**（覆盖作品库单测/HTTP 删除、安全与主库保留断言、`repairFromReview` 高危排序断言）、`eval-agent` 通过、`ci-health` OK；`scripts/export-open.mjs` 移除 `dist` 白名单并新增 `--check-only` 与个人本机路径隐私扫描（扫描通过）。

> **验收记录（2026-12-15 书稿助手自动闭环）**：用户反馈“还是没有完成就回复或者回复后就停止处理，正常应该回复需要处理并继续执行处理，把我的问题处理完才是闭环”。查 4477 项目 `p_4206759c9ebe`：14:01 助手发起 `outline-batch 4–12`，14:07 完成（9 章全出）；助手一次只做一个动作且任务结束后不再继续，多问题请求只处理一项。修法：① 服务端 `assistantTurn` 增加 `autoContinue`（规划字段或意图正则：全部处理/都处理/处理完/所有问题/这些问题/剩余问题/闭环/自动处理/直到完成）；新增 `assistantActionTurn` 与 `POST /api/chat` 带 `action` 的直接执行入口（仍走 `normalizeAction` 白名单 + 流式 NDJSON）。② 前端 `send()` 自动继续循环：`autoContinue && action!==none && job done` 时发隐藏「（自动继续）…」进入下一轮（最多 12 轮，达上限给出提示）；每轮仍显示进度卡与结果消息。③ `runJob` 任务暂停自动修复：非用户手动暂停（错误不以“已暂停”开头）时自动调 `resolve_conflict` 直接动作（重生成规则卡/补大纲/重建规则大纲/校正叙事/修逻辑/定点修复 → `runner.resume`），同一任务最多 2 次；修不了才停并提示人工；手动暂停不自动恢复。④ 提示词规则 7：自动循环优先 error 再 warn，每次一个动作，无剩余选 none 并总结。⑤ 测试：两仓回归 **102/102**（新增直接动作流式/落盘、autoContinue 断言、前端源码断言）；浏览器实测：「把这些问题都处理完」自动连续 6 轮补第4–9章大纲并正确在测试上限停下（现上限12）；此前暂停任务经自动处理恢复第5–6章已通过。

> **验收记录（2026-12-15 书稿助手处理进度可见）**：用户反馈“对方回复没问题也说处理，但没有进度条/进度，无法判断是否正在处理”。根因：长动作（如 `outline_repair` 12.8s）在单次 HTTP 内同步执行，前端只有底部全局“理解意图并执行”和一个泛化的“正在想”，看不到阶段；任务类动作的进度只在右侧面板，对话里没有。修法：① `POST /api/chat` 支持 `stream:true` NDJSON：先推 `plan`（动作+回复），再推 `progress`（动作中文名+阶段说明，`executeAction`/`autoResolveJob` 内部按子步骤继续推），最后 `result`/`error`；非流式兼容。② 对话里新增实时处理卡：发送即显示「正在理解你的请求… + 秒表 + 进度条」，plan 后变「已理解指令 · 准备「…」」，progress 后变「正在…」+ 具体说明；任务类动作变任务进度卡（进度条 + 步骤清单 + 当前步 + 错误），完成/暂停/失败替换为结果消息；刷新后自动接管 active 任务并恢复进度卡。③ 提示词补规则：选 none 时不得承诺“我来处理”。④ 测试：两仓回归 **102/102**（新增流式 NDJSON 顺序/落盘断言、前端进度卡源码断言）；浏览器慢速流实测三阶段依次显示并收尾；写下一章任务流实测进度卡 0/3→完成消息。⑤ 修复后已重启 4477/4485/4497。

> **验收记录（2026-12-15 书稿助手：对话挂在当前作品上）**：① **问题**：对话页只做开书设定卡；开书后再聊会被当成新书重做设定卡。② **后端**：新增 `server/assistant.mjs`——`diagnoseProject`（规则卡严格校验/大纲规则+叙事+连续性+逻辑审校/低分与遗留 high/暂停与失败任务）、`projectSnapshot`、`assistantTurn`（`POST /api/chat` 带 `projectId`）；`GET /projects/:id/diagnose` 只读体检；`prompts.assistantMessages` + `mock.assistant_plan` 关键词路由。动作白名单：diagnose / patch_project / update_bible / generate_directions / generate_bible / generate_rulebook / relabel_rulebook / check_rules / outline_one / outline_batch / outline_repair / write_chapter / next_chapter / batch_write / repair_chapter / review_chapter / resume_job / resolve_conflict / cancel_job / new_book（仅明确要求新开一本时由 `contextSwitch:'new'` 转交开书策划）。③ **前端**：对话页 `#studio` 改为「处理对象」上下文（默认绑定当前 `S.project`，按项目保存对话历史，可选「＋ 新开一本」）；当前书模式显示「当前作品」面板（统计/需要处理/快捷 chips）与任务进度，任务完成/暂停/失败写入对话并刷新面板；暂停卡片提供「让助手处理并继续」；修掉切页异步回写与上下文历史残留。④ **验收**：两仓回归 **101/101**（新增助手 Mock 全链路、前端/路由/提示词断言、HTTP 隔离实例诊断→写下一章→新开一本切换原书不丢）；浏览器实测：示例书诊断→改每章字数 1500→生成第4章大纲（任务完成回报）→写下一章（第3章 1558 字）→新开一本切新书上下文→切回原书历史保留→暂停任务经「让助手处理并继续」恢复完成（第5–6章落盘）→「修一下第5章」3.4→3.4 应用 1 处；重拍 `07-studio.png`；`demo/seed-bundle.json` 修掉严格校验「转」误报。⑤ 仓库仍 PRIVATE、Release draft。

> **验收记录（2026-12-15 试用模式 + 下一轮质量修复 + 截图）**：① **试用模式**：新增 `server/trial.mjs`、`GET /api/trial`、`POST /api/trial/seed`，载入随包静态示例书 `demo/seed-bundle.json`（《示例长篇》：圣经/3 卷/3 章大纲/2 章正文/审校/记忆/素材/评估，~94KB）并自动写入作品库；`source='trial-demo'`，重复调用不复制。前端在首次启动「项目库」弹窗、空状态、对话页 Mock 提示条、作品库四处提供「试用示例」；对话页 Mock 模式显示「试用模式」横幅（不调用真实 API）。修复两处浏览器实测问题：`S.config.config.provider` 读取路径写错导致横幅不显示；`library.render` 异步返回后覆盖已切走的页面（加 `S.view` 守卫）。② **质量修复（依据 12-14 真实端到端第 1 章证据）**：`checks.mjs` 黄金三章在第一人称项目把「我」算主角在场（消除真实误报）；`memory.outlineBlock` 将 `outline.logicAudit` medium 问题以「写前审校提醒」注入写手；`validateOutlineRules` 全 0 `stateDelta` 不再提示缺 `ruleOps`。**用真实第 1 章数据复验**：pov=first 主角缺席误报消失、缺 ruleOps 告警消失、大纲块已注入「苏小姐知情链」提醒。③ **测试**：回归 **98/98**（新增试用直调/HTTP、第一人称黄金三章、零变化账本、写前审校注入、打包 demo 断言）；浏览器实测：首启弹窗试用→载入示例→跳写作页（modal 关闭、无竞态）→作品库 1 部→阅读器→对话页发一句出设定卡+试用横幅。④ **截图**：`docs/screenshots/01–09` 全部按当前 UI 重拍（含 07-studio、08-library、09-reader），README 增加「界面预览」并引用 6 张主图。⑤ **开源同步**：demo/新增文件与截图同步镜像；仓库仍 PRIVATE、Release draft。

> **验收记录（2026-12-11 命名抽卡题材闸门）**：用户反馈「玄幻题材抽出末世/宫斗卡」。查库确认三张截图卡都是 `genre=xuanhuan`，但生成时的基因种子混入了仙侠/宫斗/无限流，其中「当铺不收活人，收影子」的设定与标签直接写「末世」——旧逻辑只保证 1 张同题材种子，且生成后无条件把请求题材盖到卡上，导致跨题材卡永久归档成玄幻。修法：① `sampleNamingCards` 改为**同题材基因够用就全部从同题材抽**，不够才跨题材补位（玄幻基因库 32 条，远够 5 张）；② 新增 `genreConflict` 强标记闸门（末世/星际/克苏鲁/无限流/宫斗/内库/圣旨等），生成后的候选命中即丢弃，不写进主题池；③ `pickThemeCards` 读取旧池时同样过滤，存量污染卡不再被抽出（实测玄幻池 39 张拦下 8 张，截图里的「末世当铺」「内库账本」均被拦，「三更账本」保留）；④ 提示词把题材写成中文标签并加硬约束「种子跨题材只能借结构，世界观必须改写」；⑤ 候选卡新增题材徽标，tags 不再被误读成题材。回归 **66/66**；主服务已重启加载新逻辑，池抽验证返回「我不许愿，我只替人抄签 / 说书人每撒一次谎… / 剑鞘夹层里的旧恩账」三张玄幻卡。

> **验收记录（2026-12-11 四章真实模型跨章验证）**：goldset 项目 `p_6ece3c81b6cc`（6 章大纲 / 4 章正文）。模型选择：`deepseek-v4.1-flash` 单章 >7 分钟被网关 `terminated`，fast 变体同样超时；Claude 在 CommandCode 必须走 Anthropic Messages，墨炉只实现 chat/completions，直接 400；最终用 `glm-5.3-flash` 跑完 4 章（每章 373–662s）。结果：**3.2 / 2.8 / 3.2 / 3.8，均值 3.25**，high 合计 25，字数 860/1046/1231/1021（目标 1400），四章均被 ledger 阻断，POV 四章全中（项目契约第三人称限知、正文第一人称），第 2 章另有 narrative/outline_logic/forbidden。**跨章记忆通过**：`ruleStates` 逐章 夜配额 3→2→1→0、空洞 1→2→2→3、副本 2→2→1→1；facts 24/28 active、props 10、promises 3、summaries 4；无重复句/固定句式。**大纲闸门抓到 3 个真问题**：① 「三笔。第四笔，票不认」与当晚只成交一笔矛盾且违反 mustAvoid；② `holeCount` 标「主角空洞数」但规则「典」对客人典当也 +1，语义冲突；③ 临场新增「头痛不算供词」规则。结论：记忆链路成立，质量瓶颈在模型服从度（POV/篇幅/账本）与规则卡语义，需先定 `holeCount` 口径再调提示词。

> **验收记录（2026-12-11 模型 A/B + POV/漂移稳定性）**：① 主库切 OpenCode（`conn_default`，`x-opencode-session`），最终 **writer/outliner/chronicler/utility/theme = `deepseek-v4.1-flash`，critic/adversary = `glm-5.3-flash`**；CommandCode 只关自动续费、可用到 25 号，保留作后备。② 同章第 4 章同大纲 A/B：GLM 文本 **3.8/5 · high4 · 1021 字 · 373s**；DeepSeek 文本自审 3.0/5，换同一 GLM 审校 **3.6/5 · high6 · 1232 字 · 107s**，分差 0.2、快约 3.5×，采用 DeepSeek 写 + GLM 审。③ MiniMax M4 同章 **3.3/5 · high7 · 1768 字 · 86s**（GLM 审），最快但分最低、硬伤最多，不采用；M3.1 Flash 未测。④ POV 硬约束写进 `writeMessages`/`continueMessages`：第三人称限知明确禁止「我/我们」作叙述者；⑤ `drift` 主线贴合检测遇到 `fetch failed/terminated/timeout` 等网络抖动改为告警跳过，不再把已写完、已审校的整章判失败；⑥ 按用户确认修正两处口径：`holeCount` 标签改「账面空洞总数」（规则数字不变），第 1 章拒收台词改「三笔之内，只认排队的人。这票，不认。」并同步 `themeMove.choice/mustInclude/mustRegex` 与正文版本；大纲提示词新增「只有第三笔已办完、第四张票起才能引用第四笔规则，第二张票不得写成第四笔」。回归 **66/66**；主库 4477 与隔离库 4497 已重启加载。

> **验收记录（2026-12-11 书名结构对齐用户榜单 + 可读性门禁）**：用户提供 671 条榜单书名（桌面 xlsx，第二列），**最长 16 字、平均 13.1 字**；主流结构 `被X后，我Y` / `重生穿越到X，我Y` / `题材：我在X干Y` / `开局X，我Y` / `说好X，结果Y` / `让你X，你Y`，标点以单逗号、冒号为主，问号/感叹号用于反差。已把 hybrid 长名收紧到 **10–16 字**、短名 4–9 字，shortdrama 10–16 字；新增 `titleReadable`（>16 字、两个以上逗号/分号/冒号、嵌套时间从句「他恨你那年」直接拒绝）用于生成和旧池抽取；提示词加结构模板、好坏例子，`premise` 20–50 字且只保留一个核心规则+一个代价；书名只取一个钩子，不把三张种子卡的设定全塞进去。实测新批次「说好夺舍，结果我俩轮流当自己」「我不赌天骄输，我赌谁替他去死」「我不是来还债的」分别 14/14/8 字；旧池仍有 16 字但语义堆叠的卡，需自然轮换。顺手修中文数字「两」识别（两处/两笔此前被误报 `state_number_missing`）。回归 **68/68**。

> **验收记录（2026-12-10 第二轮：正文超长压缩 + 账本数字同句 + 命名库质量闭环）**：① **正文超长压缩**：`writeChapter` 在正文超过目标 1.3 倍时最多压两轮（模型一次常压不到位：实测 809 字稿要求 690 仍给 800+，第二轮带“删描写不删事实”警告），每轮必须同时满足「字数落 0.75–1.15 倍」「硬伤坏度不升」「mustRegex 仍命中」才采纳，否则保留原稿；`compressOverlong` 默认开，`compress` 归入 `PROSE_TASKS`。**真实模型实测：809 字稿 → 593 字（−27%，落在目标 450–690 区间），`length` 告警消失、硬伤坏度持平（6→6），采纳判定 true**。② **账本数字同句检查** `state_number_missing`：`stateDelta` 有变化且 `ruleAudit.next` 可算时，正文必须有一句同时写出「状态名 + 变化后数值」（阿拉伯/中文数字都认）；只写“又少了一截”报 high，完全没提状态仍只报 `state_not_shown`。Mock 压测真实命中。③ **大纲字数锚定项目计划**：模型会写 3200（计划 1400），偏差 >25% 自动纠正并记 `wordPlanAudit`；大纲提示词注入计划字数、禁止自行改数，并要求规则卡存在时每章必须声明 `ruleOps`/`stateDelta`（不动账也要显式写 0，不能留空）。④ **正文提示词硬约束**：超过 1.3 倍会被系统压缩；账本变化必须写「状态名 + 数值」。⑤ **命名库 P3 质量闭环**：`POST /naming/feedback`（good +0.06 / bad −0.12，夹紧 0–1），采样按分数加权、差基因自然沉底并被 `trimNamingPool` 淘汰；素材页搜索结果加「合适/不合适」并即时重排。⑥ 压缩判定改用**硬伤专用坏度**（账本/契约/设定/事实/beat/长度），不再被 cast/rhythm/pov 文风噪声误拒——此前 653 字版本只因多一条“疑似未登记人名”就被判改坏，压缩永远无法落地。回归 **64/64**、Agent 评测 24/24；私有仓库 `ae7b2f9` + `667444d`；三包重建并重传 Release 资产。
>
> **验收记录（2026-12-10 收尾五件：Release 资产 / 书名指纹 / 命名搜索 / 长书分批 / gold set + 30 章长跑）**：① Release `v1.0.0` 三个包与 `SHA256SUMS.txt` 已用当日构建重传（旧资产是 12-08 的，缺后续修复），SHA 与 `dist/SHA256SUMS.txt` 一致。② 书名进 `settingsFingerprint`——改书名会让圣经/分卷/大纲标过期；新增 `legacySettingsFingerprint` 平滑升级存量项目（否则一加字段会把所有项目判过期），回归断言覆盖“改书名必过期 + 旧指纹不误报”。③ 命名库实时搜索 `searchNamingCards`（书名权重 5 > 设定/主题 3 > 骨架/冲突/意象/标签 2 > 语气 1，字面不中给 `similarity` 兜底；结果带 `match` 说明命中字段），新增 `GET /naming/search`，素材页新增「命名库搜索」卡片（题材过滤、相关度、命中字段）。④ 长书列表分批渲染：写作侧栏每卷 80 章一批 +「显示更多」，当前章保证落在首批；大纲页每卷 160 章一批且渲染到当前章；两处都有源码级回归断言。⑤ 新增 `scripts/goldset.mjs` 真实模型基线（固定设定跑 N 章：综合分/high/规则阻断/字数/耗时/tokens，落 `data/goldset-runs/`；默认单轮审校保证可复现，`--autoloop` 才跑闭环）。**实跑基线（CommandCode / deepseek-v4.1-flash）**：单轮 1 章 **3.1/5 · 4 high · 2916 字（目标 1400，超 2 倍）· 985s · 82.5k tokens · 0 阻断**；闭环模式 1 章 2.6/5 · 13 high · 3266 字，因推理吃光输出额度导致重写空稿而暂停——两个数字都说明「模型会无视目标字数」，后续应加超长告警/压缩。同时修 `emptyProject` 不合并入参 `settings` 的问题（goldset 传 `autoLoop:false` 被静默忽略，实际跑了闭环）。⑥ 30 章长跑故障注入 **16/16 全过**（含 30/30 大纲覆盖、取消/暂停/恢复、低分止损、并发不串稿、上下文预算）。回归 **60/60**、Agent 评测 24/24。
>
> **验收记录（2026-12-10 闭环判定五修 + 定点修复分批化）**：起因是“重写后反而更差”。逐项查证后用真实 DeepSeek v4.1-flash 连做 5 轮对照，定位并修复：① `decideVerdict` 加可修复性 `canPolishFirst`——第 1 轮且每条 high 都能唯一定位就先定点修（`autoLoopPreferPolish` / `autoLoopPolishTryHighCount=5`）；② `locatableHighs()`——引文核验不过的 high 是审校编造（实测 5 条 high 里 2 条原文搜不到），既不修也不触发重写；③ 低分重写留 `autoLoopRewriteMargin=0.2` 容差（2.7 vs 2.8 是 0–5 整数量化噪声）；④ `rewriteChapterFromScratch` 的新大纲必须过 `outlineRuleErrors`，不过就退回原大纲只重写正文（否则新大纲自带 ledger+contract 违规，第 2 轮阻断项会多出 contract）；⑤ 回滚改为追加 `source:'rollback'` 版本而非替换 `versions` 数组（此前把 2424 字差稿整段抹掉，无法对比）。**再进一步**：`repairFromReview` 改为**分批替换**——一次性让模型改 11 条会把 3.5 分改成 3.0，改成分批（默认每批 4 条，`repairBatchSize`）后同一章 **3.0 → 4.8、high 清零**；每批替换后立刻 `runChecks` 算坏度（high×3 + medium×1，`must_regex/state_not_shown/fact/must_avoid` 再 +2），坏度上升就整批回退；版本与 `review.repairAudit.batches` 记录每批应用/回退明细。另补闭环复审兜底：`fetch failed` 时若已有“晚于当前版本”的审校结果就直接复用，不再把好稿判 unknown。回归 56/56（新增可修复性 6 项、回滚保留历史、大纲门禁、分批审计、复审兜底）、Agent 评测 24/24。
>
> **验收记录（2026-12-09 真实模型验证生成期门禁 + 三处超时/账本修复）**：用 DeepSeek v4.1-flash 真实跑第 1 章，四道生成期门禁全部生效：圣经严格校验 `rulebookAudit.ok`（0 error）；大纲四项确定性校验通过；写前逻辑审校抓出 4 条物证/知情硬伤，自动修 4 轮后 `logicAudit.ok=true`；正文 1928 字 / 162 秒生成，物证账本累积 4 件（含「三枚铜牌已摆回门口」的位置状态）。审校 2.8–3.4 分 → verdict 判整章重写。真实跑测暴露并修复三处缺陷：① **正文与结构化任务共用 360 秒预算**，重写中途被掐断 → `llm.mjs` 拆 `PROSE_TASKS` / `NO_REASONING_TASKS`，正文单次 `proseRequestTimeoutMs`（420 秒）、正文总预算 `proseTotalTimeoutMs`（900 秒）；② **超时分支漏 `throw`**，中文提示被 `lastErr = e` 覆盖成 `The operation was aborted due to timeout` → 分支内直接抛中文错误；③ **大纲类 JSON 调用只有 120 秒**（真实模型要 2–3 分钟，闭环“重写前先修大纲”必挂）→ 新增 `LONG_STRUCTURED_TASKS` + `longRequestTimeoutMs`（240 秒，总预算取 2 倍）；另修 ④ **物证名近重复**（「试笔废票」/「试笔废票（“砚”字）」并存）→ `propKey()` 归一化合并，旧数据读取时也去重。`store.mjs` 加三项默认值；设置页「高级参数」新增三项预算输入。回归 53/53（含正文/长结构化预算分档与超时抛错结构断言）、Agent 评测 24/24。
>
> **验收记录（2026-12-09 生成期门禁 + 物证账本）**：把校验从“写正文前”前移到“生成时”。① 圣经生成后立刻跑严格模式 `validateRulebook({strict:true})`：孤儿状态（没有操作能改）与公理提到的关键动词缺操作升为 error，真实模型自动补两轮（`rulebook_repair`），Mock 只自检不调模型；结果写 `bible.rulebookAudit`，构思页显示「规则卡待修」提示条。② 单章/批量大纲生成后统一跑「账本 + 叙事数字 + 连续性」四项（`outlineRuleErrors`），不合格按账本重建，仍不合格标失败。③ 新增物证账本 `memory.props`：编年史 `propsAdd` 按章累积（held/locked/lost/destroyed/taken + holder/place/knownBy/history），写前注入 `knowledgeBoundaryBlock`，连续性检查新增「锁起/遗失/已毁/被夺的物件不能直接使用」硬错误（写明取回过程可放行），设定库新增「物证账本」页签。④ `mustAvoid` 确定性检查：引号原句 + 人名与动作词同段命中报 high。回归 52/52、Agent 评测 24/24。
>
> **验收记录（2026-12-08 真实 CommandCode 闭环 + 单次总预算）**：用 CommandCode 真实跑完第 1 章闭环：R1 2.8 分 / 8 条 high / 2212 字 → 判定整章重写 → R2 3.2 分 / 7 条 high / 1676 字 → 再次重写时超时中断，闭环按设计暂停并等待人工。全程 38 分钟。审校抓出的问题是真实硬伤：账本漏登两笔、赎当未收款、当价数目算错、大纲 beat 被替写、mustAvoid 被违反。期间修复：`llm.mjs` 新增单次调用总预算 `callTotalTimeoutMs`（默认 360 秒），超预算直接停，不再 3 次 × 5 分钟空转；超时错误统一为中文提示（兼容 `TimeoutError` / `AbortError` / `fetch failed` 三种形状）；`store.mjs` 加 `streamIdleTimeoutMs` / `callTotalTimeoutMs` 默认值。回归 47/47。
>
> **验收记录（2026-12-08 平台兼容路由 + 闭环保护）**：真实 CommandCode 实测暴露三类平台差异：拒绝 `reasoning_effort`（400）、推理内容占用 `max_tokens` 导致 JSON 为空、流式连接可能长时间无数据。新增 `server/platforms-llm.mjs` 平台能力表（OpenCode / CommandCode / DeepSeek / 智谱 / Kimi / 硅基 / 通义 / Ollama / Anthropic 代理 / 未知网关），按接口地址自动决定是否传 `reasoning_effort`、是否用 JSON 模式（不支持则改提示词）、结构化任务预算倍率；未知网关按最保守策略。`llm.mjs` 接入计划、补流式空闲看门狗（150 秒无数据中止）、`ping` 预算提到 256；`/api/models` 返回每个接入的 `compat/platform`，设置页显示能力摘要。大纲生成预算提到 12000 并在单章生成后立即跑规则闸门。闭环新增「最好版本」保护：真实模型曾把 3.6 分 / 1864 字整章重写成 2.2 分 / 881 字，现在结束时自动回滚到更好版本并记录 `restored/bestRound`。回归 45/45。
>
> **验收记录（2026-12-14 对话开书 + 作品库）**：① **对话开书**：新增侧栏「对话」页，说一句想法 → Agent 回可编辑设定卡（书名/一句话/题材/文风/视角/平台/章数/字数 + 2–3 方向卡）；`POST /api/chat` 无项目、无状态，Mock 一轮出卡；设定卡归一化兜底（未知题材/书名不合规/数值越界/方向缺失都给 warnings）。② **生成不改门禁**：点「开始生成」用设定卡建项目并调用现有 `bootstrap`/`batch-write`；暂停时展示原因 + 继续/去处理入口，不跳过任何校验；产出档位可切只到骨架/+第1章/+前3章。③ **作品库**：新增侧栏「作品库」与 `server/library.mjs`——`<根目录>/<书名>__<pid后6位>/{book.json,book.md,chapters/NNNN-标题.md}`；写章/定稿自动落盘（可关）；`GET /api/library`、`POST /api/library/:pid/write`、`GET /api/library/:pid`（章节目录+正文）、`POST /api/library/:pid/open`（系统文件管理器）；根目录可在设置配置，指到网盘同步夹即“云端”，路径安全拒绝相对路径/磁盘根/源码目录。④ **测试**：回归 **93/93**（新增设定卡归一、HTTP 对话→建项→开书→第1章→自动落库、作品库写入/读取/404/路径穿越、导航注册与钩子断言）；浏览器实测：空状态→对话→设定卡→生成进度→自动闭环暂停→继续→完成→作品库列表→阅读器→设置卡片，旧页面（构思/大纲/写作）无回归。
>
> **验收记录（2026-12-14 大纲闸门口径修复 + 规则卡硬门禁）**：① **闸门误读修复**：写前逻辑审校现在拿到同一份【本章写前账本】（prior 当前值 + “stateDelta 是净变化、initial 不是累计”），并明确“账本证据只认 stateDelta，ruleOps.state 只是说明”“不得引用 ruleAudit/日志”“假设性判断不得判 high”；新增确定性收口 `sanitizeLogicIssues`：引文必须能在本章大纲（或所引 stateDelta/ruleOps 字段）里逐字找到，`where=ruleAudit…` 的问题归为规则卡问题不阻断。**真实复测**：此前两次被拦的第 1 章（夜钱 0.5 / 第七响）重审均为 `ok=true`，只剩真实 medium；误报不再触发暂停。② **规则卡硬门禁**：`generateBible` 的 strict 审计在修复 2 轮后仍失败 → 保存现场并暂停（`humanNeeded`），不再带病开书；恢复时 bible 步骤只复核规则卡、复用现有圣经继续，不重生成整本；写章闸门也会按最新规则卡重算 strict 审计（Mock 不参与）。③ **规则卡语义提示**：`exception` 出现「减半/折十五年/半声/翻倍」等数值分支而 effects 无法表达时给 warning，提示改成可计算效果或写明“按作者裁定”。④ **提示词分支纪律**：purpose/newEvent 必须与 beats、stateDelta 同支；部分例外按 effects 记其余项、被例外改变项记 0；禁止在 ruleOps.state 写 effects 外的数字。回归 **89/89**（两仓）。
>
> **验收记录（2026-12-13 第三批优化）**：① **规则卡整理入口**：`POST /projects/:id/rulebook/relabel` + 构思页「整理标签/表现词」——用工具模型把状态标签压成 2–5 字、程度类状态补 `cues`；key/初始值/下限/操作原样保留，校验不过或标签撞车放弃本次整理，有运行中任务时返回 409。Mock 同步实现，回归覆盖「可数状态 cues 必须为空、程度类保留、initial/min/key 不变」。② **场景同构检测**：写前大纲逻辑审校新增第 6 项——本章 beat 链与最近 3 章场景骨架对比，同构报 `formula`（medium，不阻断），给出「换事件类型/冲突轴/代价呈现」的修法；大纲修复提示词同步给出路；审校结果（含 medium）落盘 `outline.logicAudit` 并在大纲页展示。真实第 3 章实测抓出与第 2 章五步链同构（押品→当铺→街头遇遗忘痕迹→灯下记名），并顺带抓出「抄名本子」凭空出现。③ **例外数值**：规则卡提示词禁止 exception 写「减半/加倍/抹零」等不可计算数值；大纲与修复提示词要求 stateDelta 不得自造 0.5 之类小数（真实 flash 第 1 章即因 0.5 与 effects +1 冲突被拦）。④ **测试基建**：随机端口曾撞上本机 Project Hub，导致导入误报 UNAUTHORIZED——就绪判断改为认墨炉自己的 health 形状（ok+provider），撞端口自动换端口重试。回归 **85/85**（两仓）。
>
> **验收记录（2026-12-13 第二批优化）**：① **超长压缩第二轮**：真实第 2 章 1995 字（目标 1400）第一轮只压到 1907 字，旧逻辑按「没缩到 95% 以下就停手」直接放弃；改为只要确实变短就带着「还差 N 字、必须整段删场景」再压一轮（仍最多两轮，压后字数/坏度/mustRegex 三重校验不变）。② **大纲逻辑修复给出路**：按问题类型给合法修法（beat 自相矛盾只改时序措辞、知识边界补信息来源或改成试探、账目与叙事不符改数字或 stateDelta、物证链断换等价物证、无法解决的写 openQuestions 待作者确认）；真实实测：先前连续两次暂停的批量写章任务，恢复后第 1 章通过闸门并写完（1175 字），第 2 章也完成，任务 done。③ **批量预演按实测耗时**：`/batch-plan` 从本项目 `usageLog` 取最近调用中位耗时，正文/审校/编年史/大纲分别统计，缺大纲时间计入；双审校并行、墙钟按一次审校算（调用数与费用仍按两次），样本不足才退回常数；前端同步口径并标注「按本项目实测耗时」。④ **规则卡 label 去账本腔**：提示词要求 label 2–5 字、正文会自然出现的说法（记忆段数/炉响/余寿），不要「剩余记忆段数/丹炉累计响数」。回归 **83/83**（两仓）。
>
> **验收记录（2026-12-13 第二轮全流程体检）**：① 服务端 P0：`GET //` 不再打死进程（URL 解析包 try → 400，回归用 http.request 直发）；请求体改为 `Buffer.concat` 整体 UTF-8 解码，跨 64KB 边界的汉字不再出现 U+FFFD（363KB 中文导入 + 项目包往返 0 乱码）。② 规则账本：状态新增 `cues` 表现词（只允许程度类状态，unit 档/级/层/度…；可数状态归一化时丢弃 cues，仍要求「状态名 + 数字」同句落地），修复抽象状态在正文里无法用账本术语落地导致自动闭环每轮被误拦；悬空 `effects` 改查原始 effects（此前被 buildRuleModel 静默丢弃、永远发现不了）；`state_number_missing` 补进规则映射（此前 high 却不阻断）。③ 大纲：修复例外分支/未知操作无处登记的死结（`voidOpReason`：不在规则卡、写明无效、固定效果全被写成不变 → 重建时允许删；正常生效的操作仍禁止删除规避）；需人工的大纲冲突转「暂停（等待人工处理）」而非失败，恢复时按 `skipValid` 只补未通过章节。④ 审校：引文核验容忍引号样式（“”↔「」）与省略号长度，真实第 2/3 章多对上 3 条；未核验 high 不再阻断规则；未登记人名不再把「他没/她不答/想了想/轻轻」当人名（名字+又/再 归一）；大纲脚手架「留问：…」被判硬契约违规，生成/修复落库前整行删除。⑤ 起名：`rejectSummary` 淘汰审计（候选不足时说明被哪条规则筛掉）+ Mock 11 题材生成式起名。⑥ 真实模型端到端（隔离 4497）：起名三档 → 一键开书（第 1 次 2/3 大纲通过，第 3 章规则冲突 → 暂停；点继续只重做未通过章，53 秒完成，复用 2 章）→ 批量写章第 1 章被大纲逻辑闸门拦下并按设计暂停（题面自相矛盾：第七响/夺身尚未发生/刚被焚去）。另一项目 3 章跑通：POV 叙述者「我」=0、记忆逐章累积（facts 36 / props 20 / summaries 3 / promises 5）、定稿+导出通过。⑦ 测试：回归 **81/81**（新增 7 条）、Mock 全接口扫测 **85/85**、30 章长跑故障注入 **16/16**、`ci:health` OK、开源镜像回归 81/81。⑧ 浏览器巡检：首页/项目库/新建长篇（三步、抽题、旧设定标记）/构思/简介/设定/时间线/素材/评估/审校规范/大纲/写作页 7 个侧栏 Tab/导出弹窗（发布包检查+复制）/外观面板；模型设置与任务抽屉未点。
>
> **验收记录（2026-12-08 审校 verdict + 自动闭环）**：新增 `server/verdict.mjs`：`decideVerdict` 按规则阻断项、high 数、综合分判定 `accept / polish / rewrite`；结构性规则（物证知情/主线偏移/设定/连贯）未过或综合分低于重写线即整章重写。新增 `autoLoopChapter`：写完自动「审→修/重写→再审」，最多 3 轮；停止条件为通过、连续两轮无改善、轮次上限、成本上限；闭环结束统一登记记忆。`rewriteChapterFromScratch` 支持按结论重写正文，结构性问题可连大纲一起重写。闭环内不暂停，闭环失败才以 paused 收尾。Mock 隔离库实测：第 1 章 2 轮均为“定点修复、综合 3、high 2”，连续无改善按设计暂停，写作页显示轮次卡片。回归 41/41、Agent 评测 24/24。
>
> **验收记录（2026-12-08 审校规范 + 文体统计）**：新增 `server/rules.mjs`（默认 16 条规范：10 条确定性 + 6 条语义；项目级覆盖/删除/新增，只存与默认的差异）与 `server/stylestat.mjs`（固定句式 8 类、3–6 字高频短语、跨章逐字重复句、章末短句占比、开篇时间词率、标题格式混用；少于 5 章返回空）。审校链路：规则结论进 `review.ruleAudit`，主审/对抗审提示词带规则清单并要求 issue 标规则 id；文体统计注入审校提示词与单章偏离检查。前端新增「审校规范」页（规则列表/开关/编辑/新增 + 文体统计面板），写作页审校卡新增逐条通过/未通过与阻断标记。隔离库验收：16 条规则加载、关闭 `title_format` 保存后仅 9 条确定性规则参与判定、Mock 章节审校输出 `叙事数字(high, blocking)`；回归 39/39、Agent 评测 24/24。
>
> **验收记录（2026-12-08 写前大纲逻辑审校）**：新增 `reviewOutlineLogic` / `repairOutlineLogic`，写正文前检查物证持有与缺失、角色知情边界、在场感知、时间与因果；high 问题先修大纲，修不好就停在正文之前，避免把硬伤写进正文。真实第 2 章大纲实测：审校抓出 7 条（残根既缺失又被使用、缺失编号残根与上一章签名矛盾、周巡越界知道内部“第四笔”、空白当票凭空出现等）；两轮修复改掉了“印模/字迹”矛盾，但“残根离匣”结构矛盾仍在，闸门按设计阻断。Mock 回归新增「写前大纲逻辑审校不阻断」，35/35。
>
> **验收记录（2026-12-08 真实两章对照）**：同一项目第 2 章，`deepseek-v4.1-flash` 综合 2.8 / 17 条问题 / 2174 字，`deepseek-v4-pro` 综合 3.0 / 15 条 / 1711 字；两版规则 audit 均通过，账本链稳定。剩余 high 主要是大纲自身的物证矛盾（写“缺号残根不存在”，又让角色拿残根比对暗花）、角色说出不该知道的内部规则，以及声线偏差；不是账本计算错误。结论：规则闸门可硬拦，下一层缺口是「大纲物证/知情边界审校」；30 章长跑暂缓，先补这一层。
>
> **验收记录（2026-12-07 真实模型质量闸门）**：2 章真实模型基线首跑第 1 章失败：大纲 beat 写“不付记忆年数”但 stateDelta 扣 -1，且叙事把“灯剩一格”误算到记忆年数。已修：叙事数字只在自己的小句内匹配，避免跨小句误报；新增“beat 写不付/不扣但账本变化”“ruleOps 文案写不变/不付但 effects 有扣减”“mustAvoid 写仍为 X 但账本变化”三类语义冲突检查；规则卡提示要求可计数状态必须 number；大纲提示要求 stateDelta/ruleOps/mustAvoid 与 effects 对齐。重建大纲后第 1 章 1959 字、综合 3.6（修复前 2.6），规则 audit 通过、状态代价已落地；剩余 2 条 high 为人物声线与线索反应，不再是规则账本冲突。回归 34/34。
>
> **验收记录（2026-12-07 跨接入角色分配）**：模型设置新增「跨接入分配」，仅在 2 个接入时显示；每个角色可选「跟随当前接入」或指定另一平台的具体模型，保存为 `connId::model` 的 `modelRefs`，优先于当前接入角色下拉。后端回归新增「跨接入角色 refs：保存后按接入解析」；隔离库双 Mock 接入实测：执笔预填平台 B/n2、主审改为平台 B/n2 后保存，`/api/config` 回显 `critic: conn_b::n2`，`resolved` 显示主审来自平台 B；清空执笔跨接入后回落到当前接入 m1。回归 30/30。
>
> **验收记录（2026-12-07 起名超时修复）**：定位 6000 与 2200 的差异——6000 是 `agents.mjs` 中圣经生成的专项最低预算，起名走的是通用 `maxTokens=2200`，不是回退。起名改为独立预算 3600、请求候选从 8–10 降到 5–6、单次调用 55 秒、总预算 90 秒；`chatJSON` 新增 deadline，预算用尽不再做 JSON 重试；前端抽题按钮显示已等待秒数，100 秒自动停止等待并提示。真实模型实测：同一请求由 32–71 秒降到 24 秒（completion 1474，不再贴近 2200 上限）；UI 显示「AI 抽题中… 1s」并在约 23 秒返回 3 张卡。回归 29/29。
>
> **验收记录（2026-12-06 免费模型标记）**：`GET /models` 解析平台价格（OpenCode `cost.text`、OpenRouter 每 token 价格换算、`:free`/`-free` 名称、显式 free 标志）；模型目录持久化 `pricing/free/freeSource`；模型勾选列表显示绿色「免费」与每百万 token 参考价，支持「只看免费」筛选，角色下拉与已选清单带「（免费）」；内置 GLM-4.7-Flash 与 Ollama 预设标记免费。隔离库实测 OpenCode 38 个 / 免费 3（iceman-contributor-free、beam-contributor、subq-savant-1.4-free）、CommandCode 112 个 / 免费 4（4 个 `:free`）；UI 显示「免费 3」、只看免费筛出 3 行、角色下拉 3 个免费项；保存后重新读取目录免费/价格字段不丢。回归 29/29（新增价格解析与持久化 2 项）。
>
> **验收记录（2026-12-05）**：`node --check` 全部通过；隔离库启动 + `/api/health` OK；`smoke.mjs` 全链路通过；`longrun-bench --chapters 6` 16/16；封面 / 导出 / 6 套主题通过；回归 27/27；命名基因库 3 候选 / 趋势入库 / 中文页面验收通过；主题池（碎片组合→入库→随机抽、跨批不重复、无 Key 明确报错）验收通过；模型继承（默认模型、角色跟随、备用/B组四选一、生效模型显示）验收通过；多接入（最多 2 套、独立 Key、切换接入、角色分配）验收通过；模型拉取与勾选（OpenCode 38（实时为准）、CommandCode 112、失败回退内置清单）验收通过；三层知识边界与关系图谱（作者真相/读者已知/角色已知、按章关系、未卜先知审校）验收通过；命名风格档（古典/混合/短剧）提示词、Mock 候选长度与混合搭配验收通过；新建长篇顺序与“旧设定”标记验收通过；审校全量修复 / 复评状态 / 回滚门禁验收通过；大纲规则门禁前移（批量/单章生成即校验并重建，非法大纲不再记完成）验收通过；Agent 评测 24/24（含修复后重算记忆、链条恢复）；弹框关闭策略（新建长篇点遮罩/Esc 不关闭，必须取消/创建；其他弹框点遮罩不关闭且有显式关闭入口）验收通过；读者 Tab 空状态修复并验收；Windows 便携版启动 OK；Windows 安装器载荷 PK；macOS `.app`/plist/755 权限通过；包内无 data/密钥；SHA256 见 `dist/SHA256SUMS.txt`；CI 三平台矩阵已配置。
> 剩余：CI 的 macOS/Linux 实跑待 GitHub Actions；macOS 包未签名/未公证，首次打开需右键放行；是否转公开待确认。
>
> 私有仓库已首推：`3d6efc036870df2ea70e971ce347f8f34c618c63`；Release 草稿 `v1.0.0` 已上传 3 个资产（仓库仍为 PRIVATE）。

---

## 一、隐私与安全（最重要）

- [x] **没有真实作品名**：开发时的私人作品名已替换为示例名
      验证：搜一下你开发期用过的作品名，应无输出（本文不列举具体名字）
      备注：扫描仅命中 1 条内置主题池示例主题（与已删除的测试项目同名），属策展主题、不是正文/私人数据，保留
- [x] **没有 API Key**：`grep -rn "sk-[A-Za-z0-9]\{20,\}" .` 应无输出
- [x] **没有个人路径**：`grep -rn "C:\\\\Users\\\\" --include=*.mjs --include=*.js --include=*.md .` 应无输出
- [x] **没有 data 目录**：`ls data` 应报不存在（含作品正文、记忆、配置）
- [x] **没有 dist 目录**：安装包与 ZIP 不放仓库（走 Release 附件）
- [x] **没有备份目录**：`data.backup-*` 不入库
- [x] 检查 `data/config.json` 若曾存在，确认 `apiKey` 为空

## 二、代码可运行

- [x] `node --check` 全部 `.mjs` 与 `.js` 通过（60 个文件）
- [x] 干净目录下 `node server/index.mjs` 能启动，`/api/health` 返回 ok
- [x] 首页返回 200，`/css/app.css`、`/js/appearance.js` 可访问
- [x] 建项目 → 圣经 → 分卷 → 大纲 → 写正文 → 审校 → 定稿 全链路走通
- [x] `node scripts/smoke.mjs` 通过（低分暂停会自动续跑一次）
- [x] `npm run bench:longrun -- --chapters 6` 16 项通过
- [x] 封面接口返回 SVG（1200×1600）
- [x] 平台发布包能导出 ZIP
- [x] 6 套主题切换正常，自定义背景图正常

## 三、文档完整

- [x] `README.md`：项目介绍、快速开始、核心设计、架构、功能表、限制、许可
- [x] `README_FULL.md`：完整功能清单（指向自 README）
- [x] `DESIGN.md`：产品定位与取舍
- [x] `ARCHITECTURE.md`：契约、不变量、模块边界、数据模型
- [x] `ROADMAP_V3.md`：版本演进与验收标准
- [x] `CONTRIBUTING.md`：贡献方式、硬性约束、提交规范
- [x] `LICENSE`：GNU AGPL-3.0（已替换全文）
- [x] `COMMERCIAL.md`：个人免费 / 商业闭源付费授权边界与联系方式（邮箱已填）
- [x] `TRADEMARK.md`：名称/Logo 使用条款
- [x] `CONTRIBUTING.md`：AGPL + CLA/DCO
- [x] `docs/LICENSING.md`：许可证方案与开放前清单
- [x] `docs/PACKAGING.md`：打包与安装
- [x] `docs/P4-DECISIONS.md`：关键决策（含"不做什么"）
- [x] `docs/LAUNCH.md`：发布文案（About / Release / 社区帖）
- [x] 文档间链接没有指向不存在文件（尤其别留 `HANDOFF.md` 死链）

## 四、仓库配置

- [x] `.gitignore` 覆盖 `data/`、`dist/`、`node_modules/`、`*.db`、`*.log`
- [x] `package.json`：`"private": true` 已改为按需（开源可保留 private 防止误发 npm；当前保留）
- [x] `package.json` 的 `repository`、`homepage`、`bugs` 字段填上真实地址
- [x] `package.json` 版本号与 Release tag 一致（当前 `1.0.0`；草稿 tag `v1.0.0` 已建）
- [x] `config.example.json` 中 `apiKey` 为空、`mcpReadonly.token` 为空
- [x] CI：Ubuntu / macOS / Windows 三平台回归 + 启动/health 自检（`.github/workflows/test.yml`）

## 五、首次提交建议

```bash
cd novel-forge-open
git init
git add .
git status                 # 逐项检查，确认没有 data/ dist/
git commit -m "feat: 墨炉 Novel Forge v1.0 首发

本地优先的长篇小说创作工作台：
- 分层生成 L0-L4，分层产物可独立编辑
- 规则数值账本 + 写前硬门禁
- 按章时点重建人物状态
- 审校引文逐字核验 + 分歧第三票
- 不可变章节提交账本
- 零依赖 Node + 原生前端"
git branch -M main
git remote add origin <repo-url>
git push -u origin main
```

## 六、Issue 模板建议（可选但推荐）

建三个标签：`bug`、`feature`、`consistency`（一致性相关单独标，这是项目核心）。

**Bug 模板要点**：期望行为 / 实际行为 / 复现步骤 / Node 版本 / 是否 Mock 模式

**一致性反馈模板要点**：哪一章 / 哪里崩了（人物/规则/伏笔/主线）/ 你期望系统怎么拦

## 七、Release 附件

上传前先构建：

```bash
npm run package:win   # dist/墨炉-Windows-便携版-v1.0.0.zip
npm run installer     # dist/墨炉-Windows-Setup-v1.0.0.cmd
npm run package:mac   # dist/墨炉-macOS-v1.0.0.zip（.app + 安装命令）
npm run package:mac:dmg  # 在 macOS 上生成 .dmg
```

在 Release 页面附上这三个文件（GitHub 资产名使用 ASCII，避免中文下载名乱码）：

- `dist/墨炉-Windows-便携版-v1.0.0.zip` → `minglu-windows-portable-v1.0.0.zip`
- `dist/墨炉-Windows-Setup-v1.0.0.cmd` → `minglu-windows-setup-v1.0.0.cmd`
- `dist/墨炉-macOS-v1.0.0.zip` → `minglu-macos-v1.0.0.zip`（`.app` + 安装命令；需 Node.js 24+）
- 校验和：`SHA256SUMS.txt`（已随 Release 草稿上传）

> 当前 Release `v1.0.0` 是 **draft**，仓库 `PRIVATE`；确认后再发布/转公开。
>
> **资产重建时点（2026-12-13 用户决定）**：Release 草稿里的三个包仍是 12-10 构建，不含 12-11/12-13 的修复；**等优化全部完成后再统一重建安装包**，在那之前不要用草稿资产做公开/分发。

正文用 `docs/LAUNCH.md` 的「首发介绍」。如果有 macOS 构建机，再附 `dist/墨炉-macOS-v1.0.0.dmg`。
校验和见 `dist/SHA256SUMS.txt`。macOS 包未签名/未公证，首次打开需右键 → 打开放行。

## 八、上传后建议补充

- [ ] 仓库 About 填一句话（见 `docs/LAUNCH.md`）
- [ ] Topics 加：`novel` `writing` `ai` `nodejs` `sqlite` `local-first` `chinese`
- [ ] 开 Discussions（如果愿意接受使用讨论）
- [ ] 首帖里明确"欢迎哪类反馈"，避免变成泛泛的功能许愿池
