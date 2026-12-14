# 墨炉 Novel Forge · 功能设计交接卡片

> **一句话定位**：把"写一部长篇"拆成**可审计、可回滚、可干预**的工程流水线 —— 模型负责想象，系统负责不跑偏。
>
> 版本 v1.0 ｜ 形态：本地 Web 工作台（零依赖 Node + 原生前端）｜ 模型：任意 OpenAI 兼容接口 + 内置 Mock 演练模式
> 本卡片用途：交接 / 评审 / 岗位能力对照。**设计与实现状态分开标注**，未实现部分不得当作已交付。

---

## 一、一页速览

```
premise ──► Architect ──► Book Bible ══G1══► Architect ──► Volume Plan ══G2══►
                                    Outliner ──► Beat Sheet ──► Writer ──► Draft
                                                                          │
   ┌──────────────── 下一章 ◄── Chronicler ◄── 作者定稿 ══G3══ Reviser ◄── Critic
   │                              （摘要/状态/伏笔/时间线增量）        （主审+对抗审+裁决）
   └───────────────────────────────────────────────────────────────────────┘
```

| 维度 | 结论 |
|---|---|
| 编排形态 | **确定性工作流图**（节点/边写死）+ 类型化 Agent，不是自由对话式多 Agent |
| 生成分层 | L0 全书圣经 → L1 分卷规划 → L2 章节 beat → L3 正文 → L4 审校修订 |
| 一致性 | 四道闸门：设定库硬约束 / 在场人物状态卡 / 桥段指纹防重复 / 主线位移检测 |
| 记忆 | 六类记忆 + 预算内拼装（结构化 → BM25 → 近邻摘要）+ 上下文透视 |
| 人工干预 | 三个强制闸门 G1 圣经 / G2 分卷 / G3 每章定稿，外加暂停 / 取消 / 断点重试 |
| 成本 | 角色级模型分级 + 层间压缩视图 + 先跑确定性检查再调 LLM |

---

## 二、九项岗位要求 → 系统落点（完整性对照）

> 这一节是"功能完整性"的证明：JD 每一条都有落点、有实现位置、有状态。

| # | 要求 | 系统落点 | 代码 / 文档位置 | 状态 |
|---|---|---|---|---|
| 1 | 需求拆解为功能、交互、流程、数据结构、异常处理 | 七步主线（premise→方向卡→圣经→卷→beat→正文→审校）+ 七个工作区 Tab + Project/Chapter/Memory/Job 四类结构 + `failed` 态与 checkpoint | `store.mjs` 数据结构；DESIGN §2 / §9 | 数据层 ✅，交互层待建 |
| 2 | 判断何时用提示词 / 工具 / 检索 / 工作流 / 代码，避免过度设计 | 六条边界纪律（见 §四），每条都写明"为什么不用别的" | DESIGN §1 / §6 / §11 | ✅ 已定 |
| 3 | 任务拆解、工具设计、结构化输出、状态管理、失败恢复；模型 / 程序 / 人的职责划分 | 6 个类型化 Agent：输入受限上下文包 → 输出可校验 JSON；`chatJSON` 带"只输出 JSON"纠正重试；Job/Step 落盘状态机；三个 HITL 闸门 | `llm.mjs` ✅；`agents.mjs` 待建 | 网关 ✅，Agent 待建 |
| 4 | 长篇全流程 + 人物一致性、时间线、伏笔、剧情推进 | L0–L4 五层各自落盘、层间只传压缩视图；四道闸门；伏笔表 `planted/due/status`；时间线 `storyTime+cause+effect` | DESIGN §2 / §4；`mock.mjs` 已覆盖 8 类 JSON 产物 | 设计 ✅，实现待建 |
| 5 | 上下文与长期记忆；用户改前文对记忆与后续的影响 | 六类记忆 + 预算内拼装（总预算 = 上下文窗口 × 55%）+ **上下文透视**；改前文走**影响面分析** `mark / recompute / cascade` | `store.emptyMemory()` ✅；`memory.mjs` / `pipeline.mjs` 待建 | 骨架 ✅ |
| 6 | Token 与成本优化：裁剪、分层摘要、缓存、增量、模型分级 | 角色级模型路由（writer/outliner/critic/chronicler/utility 各自配模型）+ 圣经 1200 字 / 卷 400 字硬上限（因为每章注入）+ 章节摘要滚雪球 + 检索替代全量注入 + 成本账本 | `llm.mjs` role 路由 + `costOf` ✅ | 部分 ✅ |
| 7 | 接口、DB、异步任务、Web；进度展示、暂停取消、重试、断点恢复 | 零依赖 Node HTTP + SSE 流式；JSON 原子写（tmp + rename）；Job/Step 逐步落盘；流式 200 字 checkpoint；指数退避重试 2 次；成本按章汇总 | `store.mjs` 原子写 ✅；`index.mjs` / `pipeline.mjs` 待建 | 部分 ✅ |
| 8 | 效果评估与迭代：区分提示词 / 上下文 / 模型 / 程序问题 | 五维评分（LLM-as-judge）+ 6 项确定性检查（先跑、不花 token）+ 回归用例（章节 + 上下文快照 + 评分）+ 提示词 A/B + **失败归因表** | `eval.mjs` / `checks.mjs` 待建；评分阈值已在 `project.settings` | 待建 |
| 9 | 加分：AI 写作 / 长文本 / 已上线 Agent；懂网文结构 | 11 题材包 × 6 文风 × 视角/时态 × 4 平台腔调 × 角色原型，可叠加 mixin；每题材内置 `pillars / pitfalls / tropes / tempo` | `templates.mjs` ✅（16KB 模板库） | ✅ |

---

## 三、功能全景（10 个模块）

| 模块 | 职责 | 关键设计 | 状态 |
|---|---|---|---|
| M1 构思 Workbench | premise → 3 个方向卡（高概念/情绪/反套路）→ 圣经 | 方向卡先选后补，避免"一句话直接生成全书"的失控 | 设计定 |
| M2 全书圣经 | 卖点、题材契约、世界规则 5–12 条、核心冲突、主角欲望/缺陷/弧光、三幕、禁忌清单 | **≤1200 字硬上限**，因为它每章都注入 | 设计定 |
| M3 分卷规划 | 卷目标、冲突升级阶梯 3–5 级、卷末钩子、本卷伏笔、弧光进度 | 每卷 ≤400 字；卷内只注入当前卷 + 相邻卷摘要 | 设计定 |
| M4 章节 beat | 每章 3–6 张场景卡：`pov/place/time/goal/obstacle/turn/exit_hook` | beat 是"契约"，写作只做局部发挥；偏离需回报 | 设计定，mock 已产 |
| M5 正文生成 | 分段流式、按新鲜度注入、确定性自检 | 注入顺序 9 段固定；段落/对话比、人称、禁词即时校验 | Agent 待建 |
| M6 审校修订 | 主审 + 对抗审 + 裁决器 → issue 列表 | **定点改写**：返回 diff 片段逐条采纳，不整章重写 | 设计定，mock 已产 |
| M7 记忆与检索 | 六类记忆读写、预算内拼装、上下文透视 | 结构化必选 → BM25(2-gram) → 近邻摘要 → 按预算裁剪 | 结构 ✅，检索待建 |
| M8 伏笔 / 时间线 | 埋伏笔、到期待收提醒、时间线增量 | 每章前注入"due 在前 20 章内"的活跃伏笔 | 结构 ✅ |
| M9 任务编排 | Job/Step、暂停/取消/断点、成本账本 | 每步结束即落盘；取消保留已完成产物为草稿 | 待建 |
| M10 评估回归 | 五维评分、确定性告警、回归对比、A/B | 只有全维不降才允许采纳新 prompt/新模型 | 待建 |

---

## 四、六条设计纪律（选型依据，也是最能说明"为什么不复杂"的部分）

| # | 纪律 | 为什么不用另一种做法 |
|---|---|---|
| 1 | **工作流优先，多 Agent 为辅** | 自由对话式多 Agent：成本不可控、状态不可复现、失败不可定位。长篇 90% 的坑是上下文漂移与状态丢失，不是创意不足。只在**审校**一环允许对抗（主审 + 挑刺 + 裁决），因为那里对抗有收益。 |
| 2 | **记忆只在 `approved` 写入** | 草稿/被驳回版本若写入设定库，错误会被后面 20 章继承放大。这是"长篇不崩"的根本纪律，不是可选项。 |
| 3 | **确定性优先，LLM 兜底** | 人名未登记、禁词、字数偏差、n-gram 重复、伏笔超期、人称漂移 —— 这些用代码查得又快又准，用 LLM 查又贵又抖。LLM 只保留语义级判断。 |
| 4 | **定点改写，不整章重写** | 整章重生会引入新错误并丢掉作者已认可的段落。Reviser 只返回 issue 涉及段落的替换片段，作者逐条采纳/驳回。 |
| 5 | **改前文给选择权，不自动级联** | 自动重写后文会毁掉作者的既有判断。三档处置成本与破坏性递增：`mark`（只标 stale）< `recompute`（重算摘要/状态，不动正文）< `cascade`（从最早受影响章重写全部）。 |
| 6 | **暂不上向量库** | 中文长篇的检索瓶颈是"这一章该不该知道"，不是"像不像"。结构化必选 + BM25 已够；等语料 >200 万字、召回真的不够了再上混合向量。 |

---

## 五、关键细节（8 条，交接时最容易被问）

1. **预算怎么花**：`contextBudgetRatio = 0.55`，只占上下文窗口 55%，留 45% 给输出与波动。填充优先级：结构化必选 → 近邻摘要与上章结尾 → BM25 检索块。超预算时先压人物卡为"一句话版"，再砍检索块 —— 保证"人物不失真"优先于"考据丰富"。
2. **注入顺序按新鲜度递减**：`系统+文风契约 → 圣经(压缩) → 当前卷 → 本章 beat → 在场人物卡 → 相关设定/伏笔 → 近邻摘要与上章结尾 → 禁写清单 → 输出要求`。越靠后模型越容易遵守，所以"输出要求"压尾部。
3. **上下文透视**：每次生成把"实际注入了哪几块、各多少 token、来源是什么"落盘并在侧栏展示。这是回答"它为什么不知道 X"的唯一可靠手段，也是调 prompt 的前提。
4. **防重复靠指纹不靠记忆**：生成 beat 时注入最近 20 章的桥段指纹（桥段类型 + 关键词三元组）要求规避，落盘时新桥段入库。模型记不住 20 章，但能读一张黑名单。
5. **防主线偏移用打分**：每章生成后计算与"卷目标 + 主线"的语义贴合度（0–5），低于 3 分告警并要求补一句"本章如何服务主线"，把偏移变成可见指标。
6. **版本不可变**：每次写入生成 `v1..vN`（标注来源：初稿/续写/局部重写/审校修订/人工编辑），可 diff、可回滚。回滚会触发下游 stale 标记，不会静默破坏后续。
7. **流式也可恢复**：每 200 字落一次 checkpoint；暂停在当前 step 边界（流式中则下一个检查点）生效；刷新页面仍可从断点继续。
8. **层间只传压缩视图**：L0→L1→L2→L3 之间不传全文，传"压缩后的事实"。这是"数十万字还能生成"的物理前提，不是优化项。

---

## 六、数据模型（已落地的部分）

```js
// memory.json —— 六类记忆 + 依赖图
{ canon[        ],  // {id,kind,title,body,tags,anchors,status}  硬约束，冲突即错
  characters[   ],  // {id,name,desire,fear,secret,voice,relationships,arc,
                    //  state:{location,injury,items,knows}}     可变状态与不变设定分离
  locations[    ],  // {id,name,senses:{sound,smell,light},body} 常驻场景感官三件套
  timeline[     ],  // {id,storyTime,chapter,event,cause,effect}
  foreshadows[  ],  // {id,clue,plantedCh,dueCh,status,paidCh}
  summaries[    ],  // {n,summary,beatsDone[],cast[],stateDelta[],hook}
  dependencies{},   // chapterN -> [entityId]   ← 影响面分析的依据
  revisions[    ] }

// project.json —— 配置即数据
{ id, premise, genre, styles[], pov, tense, platform, archetypes[],
  lengthPlan:{targetChapters,wordsPerChapter,volumes},
  bible, volumes[], chapters[], status,
  stats:{words,cost,calls,chapters,approved},
  settings:{autoReview, reviewThreshold:3.6, lockOnApprove, streamCheckpointChars:200} }
```

**章节状态机**：`planned → drafting → drafted → reviewing → revising → approved → archived`，任一态可落 `failed`（保留 checkpoint，可从此处重试）。

---

## 七、成本与质量（可量化的部分）

| 角色 | 模型档 | 理由 |
|---|---|---|
| Writer | 强模型 | 只此一处直接决定成品质量 |
| Outliner / Critic | 中模型 | 结构化判断，能力够即可 |
| Chronicler | 便宜模型 | 摘要/状态提取是模板化任务 |
| Title / 标签 / 格式化 | 最便宜 | 失败代价极低 |

- 每次调用记 `model / promptTokens / completionTokens / 估算费用 / 耗时`，按章、按项目汇总（`stats.cost` / `stats.calls` 已落地）。
- **质量闭环**：确定性检查（0 token）→ 五维评分 → 回归用例对比 → 只有全维不降才采纳新 prompt / 新模型。

**失败归因表**（第 8 条要求的核心交付）：

| 现象 | 归因 | 对应改法 |
|---|---|---|
| 文风逐章漂移 | 提示词 | 固化文风契约、加示例句、注入顺序提前 |
| 忘了人物设定 | 上下文 / 检索 | 改必选注入项、加 BM25 召回、查上下文透视 |
| 长线逻辑崩 / 节奏散 | 模型能力 / 大纲 | 细化 beat、缩短单次生成长度、换强模型 |
| 摘要丢了关键状态 | 程序 | 改摘要 schema（强制 `stateDelta`） |
| 设定改了但后文没变 | 程序 | 补依赖图写入、跑影响面分析 |
| 重复桥段 | 程序 | 指纹库更新、扩大黑名单窗口 |

---

## 八、交接状态

### 已实现（可运行的基础层，约 1.1k 行）

| 文件 | 内容 |
|---|---|
| `server/util.mjs` | 中文 token 估算、字数统计、容错 JSON 提取（代码块/平衡括号/尾逗号）、2-gram 切分、SSE Hub |
| `server/store.mjs` | 配置、项目 CRUD、章节、六类记忆骨架、素材、Job、Eval；**原子写（tmp+rename）** |
| `server/llm.mjs` | 统一模型网关：角色级模型路由、Mock/OpenAI 兼容双通道、SSE 流解析、指数退避重试、JSON 纠错重试、成本计算、ping 自检 |
| `server/templates.mjs` | 11 题材包 × 6 文风 × 视角/时态 × 4 平台腔调 × 角色原型，每个题材带 `pillars/pitfalls/tropes/tempo` |
| `server/mock.mjs` | 确定性演练数据：正文 + `directions/bible/volumes/outline/review/chronicle/rewrite/title` 8 类 JSON |

### 待建（按建议顺序）

1. `index.mjs` 路由 + SSE 总线 + 配置接口
2. `prompts.mjs` 全部提示词（可版本化、可 A/B）
3. `agents.mjs` Architect → Outliner → Writer（先打通**单章闭环**）
4. `checks.mjs` 6 项确定性检查（此时单章质量才可判）
5. `memory.mjs` 检索拼装 + `Chronicler`（多章才需要）
6. `pipeline.mjs` Job/Step、暂停/取消/断点
7. `web/` 七个工作区
8. `eval.mjs` 评分 + 回归

### 主要风险

| 风险 | 说明 | 缓解 |
|---|---|---|
| 长线一致性衰减 | 20 章后摘要链信息损耗累积 | 卷级摘要二次压缩 + 定期"设定回溯检查" |
| BM25 召回质量 | 2-gram 对同义表述不敏感 | 关键实体走结构化必选，不依赖检索 |
| `cascade` 成本 | 重写半本书烧钱 | 默认 `mark`，`cascade` 需二次确认并预估成本 |
| 单机 JSON 存储 | 并发写与规模上限 | 当前单用户单进程可接受；多人协作前换 SQLite |
| 内容合规 | 分级/敏感题材 | 题材包带 `rating` 字段，生成前过滤 |

---

## 九、未决问题（留给评审）

1. 混合向量检索的引入阈值：200 万字是拍脑袋，需要真实召回失败率数据。
2. 多人协作与评论：会打破"单机 JSON + 原子写"的前提，需先定数据层。
3. 导出 EPUB / Word、章节朗读、多模型并行 PK：价值明确但优先级低于单章闭环。
4. 是否引入"读者视角"评估器（模拟目标读者打分），当前只有 5 维通用 rubric。

---

*本卡片与 `DESIGN.md` 一致：DESIGN 是实现规格，本卡片是对外交接视图。两者冲突时以 DESIGN 为准。*

---

## 十、实现状态更新（2026-11-16）

> 上文第二、三、八节中的"待建"已完成并跑通。以下为当前真实状态，供评审对照。

### 已完成（可直接运行验证）

| 模块 | 文件 | 验证方式 |
|---|---|---|
| HTTP 路由 + SSE + 静态服务 | `server/index.mjs` | `curl /api/health`、浏览器七个工作区 |
| 全部提示词与 JSON 契约 | `server/prompts.mjs` | 方向/圣经/卷/大纲/正文/审校/重写/编年史/漂移 |
| 六个 Agent | `server/agents.mjs` | `scripts/smoke.mjs` 全链路 |
| 上下文装配 + BM25 + 影响面 | `server/memory.mjs` | 上下文透视接口、影响面分析弹窗 |
| Job/Step、暂停/取消/恢复 | `server/pipeline.mjs` | 流式中暂停 → 断点续写（已实测） |
| 确定性检查 6 项 | `server/checks.mjs` | 审校侧栏"确定性检查" |
| 评分/回归/成本 | `server/eval.mjs` | 评估页 + 回归对比 |
| 七个工作区 UI | `web/js/views/*` | 浏览器实测截图 |
| 一键演示数据 | `scripts/seed-demo.mjs` | 一部 12 章规划、已写 6 章的作品 |
| 端到端自检 | `scripts/smoke.mjs` | 建项目→开书→写章→审校→记忆→暂停/恢复→回归→成本 |

### 与上文设计的偏差（需要知会）

1. **章节状态机简化**：实际使用 `planned → drafted → reviewed → approved`，未单列 `drafting / revising / archived`。当前界面与流水线不需要更细的状态。
2. **对抗审未拆成两个 Agent**：审校为单次调用，system 提示同时承担"主审 + 挑刺"两种视角；issue 数量限制为 5 条。理由：双调用在当前 mock/中小模型上收益不明显，先保留结构位置。
3. **回归重跑的是"评审"而非"重生成"**：对已存正文重跑审校评分，用于验证 judge/prompt 变更；写手 prompt 变更的对比需要另跑生成，当前未做。
4. **流式刷新不用 rAF**：后台标签页会暂停 `requestAnimationFrame`，改为 50ms 时间片节流，保证切到别的窗口也能持续出字。
5. **`cascade` 默认需二次确认**：已实现，未做成本预估。

### 仍未做（与上文一致）

- 混合向量检索、多人协作、EPUB/Word 导出、章节朗读、多模型并行 PK
- 并发写锁：单进程单用户可接受
- 真实模型的回归基线：需要至少一次真实 API 跑批


---

## 十一、第二轮补充（2026-11-17）

按评审反馈的五条逐项落地。

| # | 反馈 | 实现 | 验证 |
|---|---|---|---|
| 1 | 常用模型 + 自定义模型 | `server/models.mjs` 7 家预设（含参考价与模型清单）；设置面板一键套用；自定义模型 id 追加；六角色各自下拉选型 | `/api/models` 返回 7 预设 6 角色；浏览器实测套用 DeepSeek 后 baseUrl、价格、角色分配同步变化 |
| 2 | 一键/批量导入、方便迁移 | 正文导入（多文件、自动切章、自动人物卡/圣经/摘要）；项目包 `.novelforge.json`；`导出全部项目` 迁移包 + 批量导入 | 实测：3 章 txt → 项目 + 4 步后台任务 → 人物卡/圣经/3 条摘要；项目包往返导入成功 |
| 3 | 规模很大，需要换存储 | SQLite（node:sqlite，WAL，事务）；章节列表只读索引列；旧 JSON 自动迁移；压缩/备份 | 62 章数据迁移后项目/章节/记忆/任务完整；DB 约 4.7 MB；`/api/system/stats` 可查 |
| 4 | 双 Agent 审校，且每个可选模型 | `adversaryMessages` + `mergeReviews`：并行双审、逐维均值、issue 去重排序；`adversary` 独立角色模型；`dualReview` 开关 | 实测双审返回 `dual:true`、4 条合并 issue、`models` 字段记录两个模型 |
| 5 | 附件补充功能，能实现就实现、别繁杂 | 已做：章节朗读（浏览器 TTS）、EPUB/Word 导出；合并：双审由程序合并、导入记忆全自动 | EPUB/DOCX 通过 zip + XML 校验；朗读按钮在写作工具栏 |

### 附件清单中未实现（附原因）

| 项 | 结论 | 原因 |
|---|---|---|
| 混合向量检索 | 暂不做 | 需要 embedding 服务与真实召回失败数据；当前结构化 + BM25 在几十万字量级够用 |
| 多人协作 / 评论 | 不做 | 会打破单机单进程假设，需先定账号与冲突模型 |
| 多模型并行 PK（正文） | 不做 | 双审校已支持两个角色换模型；正文并行生成需要多 Key 路由，收益待真机验证 |
| 读者视角评估器 | 不做 | 会再增加一次调用；当前五维 rubric 已覆盖可读性，后续可作为可选维度 |
| 提示词 A/B | 部分 | 回归目前重跑“评审”；写手 prompt 的生成对比未做 |
| 卷级摘要二次压缩 | 不做 | 当前 3 章近邻 + 章节摘要已够；等超长连载再按卷触发 |

### 2026-11-17 追加修正

- **方向卡永远一样**的根因是 Mock 返回写死模板。已改为：读取 premise/题材，按所选方向类型生成，并用 `variation` 轮换人物处境、地点、代价与卡片名；新增 6 类方向（高概念/情绪向/反套路/群像/悬念/轻松）与「换一批」。
- **模型预设过时**：按官网刷新为 GPT-6.1 Sol / DeepSeek V4 Pro / Qwen4 Max / GLM-5.3 / Kimi K3.1 / 硅基 V4.1 / Ollama Qwen3.5；旧 4o、o3-mini、V3、K2、qwen2.5 等已移除；已保存配置里的旧 model id 读取时自动映射到新默认。

### 2026-11-17 第三轮修正

- **圣经只变卖点/主题**：确认是 Mock 模板问题（`bible` 分支里 worldRules/conflict/mainline/taboos 为常量，只把 `logline` 换成方向卡）。已改为按 `angle` 生成 6 套不同的主题/冲突/规则/主线/禁忌/结尾；实测 concept→emotion 四块全部变化。真实模型路径本来就整本重生成，无需改。
- **新增两家套餐中转**：CommandCode GOAT（`https://api.commandcode.ai/provider/v1`，10 个模型）与 OpenCode Go（`https://opencode.ai/zen/go/v1`，8 个模型）。均为 OpenAI 兼容 + Bearer Key，套餐按订阅计费，成本账本按 0 计。
- 设置面板只显示当前服务商的模型，避免"选 Qwen 却请求 OpenAI"；点预设会自动切到「真实接口」。

### 2026-11-17 第四轮修正：圣经→分卷→大纲断链

- **复现**：Mock 的 `volumes` 用固定"失去退路/借势/反噬"，`outline` 用通用桥段，只借用了角色名，完全没读圣经。真实模型链路本身有注入 `bibleBlock`，不是断的。
- **Mock 修复**：分卷目标直接取圣经四幕，keyEvents 引用核心冲突/欲望/缺陷/规则；大纲 purpose 引用卷目标+核心冲突，beats 的阻碍与转折来自世界规则和主角缺陷，mustInclude 强制列出规则与缺陷。
- **真实逻辑缺口**：改圣经后旧分卷不会失效。新增 `bibleHash / volumesBibleHash`：保存圣经即更新指纹，分卷生成时记录；不一致时构思页与大纲页显示「链条」提示，可一键重排分卷；「一键开书」检测到过期会自动重排。旧项目启动时回填指纹，避免误报。
- **提示词加固**：分卷要求对应主线幕、事件引用冲突/规则；章节大纲要求 purpose 点明与冲突/规则的关系，beat 至少一处来自规则或缺陷。

### 2026-11-17 第五轮：全链路流程审计

> 目标：先保证"能走下去、不写坏数据"，不追新功能。

| 流程错误 | 后果 | 修法 |
|---|---|---|
| 自动保存触发整页重渲染 | 输入时光标跳动、选区丢失 | 保存只更新本地 meta，不 emit chapter |
| 圣经改完直接点「查看分卷/一键开书」 | 修改丢失 | 记录 dirty，离开/规划前自动保存 |
| 已定稿正文被编辑仍显示已定稿 | 记忆与状态错位 | 正文变更即降级草稿并清空评分；审校不再把 approved 降级 |
| 编辑后定稿沿用旧摘要 | 记忆与正文不一致 | 定稿强制入队 chronicle（force），重登记覆盖本章自动时间线 |
| 回归对比读磁盘当前章节 | 比的是改后的章，还改写原章 review | 抽出纯 `reviewSnapshot`，只评用例文本，无副作用 |
| 重新生成大纲覆盖已写章节无提示 | 正文/分镜错位 | 单章与批量都先确认 |
| 自动连写从当前章开始覆盖已定稿 | 误覆盖 | 确认框列出已定稿章节 |
| 加章超出卷区间 | 大纲/写作落到卷外 | 自动延长末卷区间与总章数 |
| 导入 GBK 文本乱码 | 整本乱码 | UTF-8 失败自动回退 GB18030 |
| 导入 >200 章记忆只做前 200 章 | 后续章节无记忆 | 按 80 章拆多个后台任务排队 |
| 模型参数不兼容（max_tokens/temperature/response_format） | 真实接口 400 直接失败 | 400/422 自动降级参数重试 |
| 设置里测试连接测的是已保存配置 | 改了没存测不出 | 新增 POST /api/ping，用当前草稿配置测试 |
| 预设把模型塞进自定义列表 | 换服务商后模型混在一起 | 只显示当前服务商 + 真正自定义 |
| 重登记时间线只去重不替换 | 改稿后时间线越积越多 | 每次重登记先清本章自动条目，保留人工条目 |
| 续写不更新章节 meta/项目状态 | 状态灯与项目状态滞后 | 续写同步 meta；首次成稿项目转「连载中」 |
| 重新规划分卷把「连载中」改回「大纲就绪」 | 顶栏状态倒退 | 有正文时保留 writing |

验证：FLOW_TEST 全链路（写→审→定稿→改稿→再定稿→回归→再审校）、smoke 全绿、85 章导入拆 2 个记忆任务、GBK 解码回退。

已知未修（非阻塞）：回归使用当前记忆而非历史记忆快照；大纲重生成后正文与分镜可能不一致（已确认提示，不自动改写正文）；导入任务被取消后剩余章节需手动补记忆。

### 2026-11-17 第六轮：设定→圣经→大纲 断链

**现象**：改了一句话设定/题材/文风，构思里的圣经和分卷大纲仍是旧模板，一键开书也不变。

**两个根因**
1. 只跟踪了「圣经→分卷」，没跟踪「设定→圣经」。改 premise/题材/文风后，圣经不失效，一键开书继续用旧圣经推旧分卷。
2. 旧项目迁移时把 `volumesBibleHash` 回填成与 `bibleHash` 相等，导致旧模板产出的分卷永远被视为"同步"，不会触发重排。

**修法**
- 新增 `settingsFingerprint`（premise/genre/styles/pov/tense/platform/archetypes）与 `bibleSourceHash`；生成圣经时记录，之后设置变更即 `bibleStale=true`。
- 构思页显示「设定已修改，圣经还是旧版」并给「按当前设定重建圣经」；一键开书检测到不一致会先确认再重建圣经，然后重排分卷、重生成前 3 章大纲。
- 大纲页在 `bibleStale` 时提示去重建；在分卷过期时提供「重排分卷并重生成前 3 章」一步操作。
- Mock 圣经的冲突/主线/分卷目标/大纲 purpose 绑定 premise 关键词（如「机关枪」「典当记忆」），不再只换一句话。
- 旧项目没有 `bibleSourceHash`，会显示为旧版并提示重建（不会静默覆盖手改内容，需确认）。

**验证**：ONECLICK_TEST 把 premise 从「当铺」改为「战国机关枪」后，一键开书 → 确认 → 圣经、卷目标、章节 purpose 全部出现「机关枪」；smoke 全绿。

### 2026-11-17 第七轮：方向卡→圣经字段不跟随

**复现**：接口与界面实测选不同方向时，主题/冲突/规则/主线/禁忌/结尾/主角欲望与缺陷全部变化；问题不在当前逻辑。

**定位到的三类原因**
1. 页面未刷新，跑的是旧前端；旧批次方向卡没有 `angle` 字段，服务端推断时全落到 concept，导致只有卖点变化。
2. 旧 Mock 的 `inferAngle` 只认少数关键词，认不出「情绪向」「反套路」等旧命名。
3. 真实模型可能只改卖点/主题，冲突与规则仍写通用句，缺少校验。

**修法**
- 圣经头部显示「方向：XXX」，生成后 toast 报出方向名，作者能立刻确认用的是哪张卡。
- `inferAngle` 扩充关键词（情绪/反套路/群像/悬念/轻松），同一批方向强制去重，避免两张卡落到同一类型。
- 提示词增加"方向绑定"硬要求：冲突改写方向 hook、规则至少 3 条方向特有、四幕对应方向推进方式、主角欲望/缺陷由方向决定、至少一名配角是方向对手、结尾回应 hook。
- 真实模型生成后做字段差异校验：主题/冲突/规则/主线/禁忌/结尾/主角欲望/缺陷中 ≥3 项与上一版相同 → 带"未跟随方向"提示自动重试一次；仍相同则前端提示。
- 重试成本计入账本。

**验证**：DIR_UI_TEST 选「尾款」与「反派席位」两卡，方向 chip、主题、冲突、规则、主线、禁忌、结尾、主角全部不同；smoke 全绿。

### 2026-11-17 第八轮：主角/主要人物改名级联

**问题**：在圣经里改主角或配角名字后，冲突、规则、主线、结局、人物卡、大纲、正文仍用旧名，各层叫法不一致。

**修法**
- 新增 `server/rename.mjs`：按 protagonist + cast 的位置对比新旧圣经生成改名映射，先替换为占位符再落新名，避免 A→B、B→A 互换时踩踏。
- 保存圣经时自动级联：圣经所有文本字段、premise、分卷、记忆（角色卡/摘要/状态/时间线/伏笔/设定）、章节标题与大纲、审校 issue 引用、已写正文、回归用例。
- 正文改动生成 `source: rename` 新版本，可回滚；重新跑确定性检查。
- 记忆里新增但缺失的角色自动补人物卡。
- 改名后重算 bibleHash 并同步 volumesBibleHash，不误报「链条过期」。
- 切换方向若已有正文：先确认，不自动改正文名；手动改主角/配角名才触发全链改名（避免切换方向时静默重写全书人名）。
- 修复初版不触发的问题：`castNames` 缓存旧名导致映射被误判为"旧名仍存在"，已从判断集合移除。

**验证**：RENAME_UI 把林砚→顾川、沈渡→裴照，保存后冲突/人物卡/摘要/大纲/正文全部更新，toast 报「正文 1 章已生成新版本」，智能体数据清理；smoke 全绿。

### 2026-11-17 第九轮：章节标题重复 & 卷-章关系

**现象**：120 章作品里第 1/2 章都叫「旧账」，还有多组「违约/清算」；写作页平铺 120 章，看不出卷（幕）与章节的对应。

**原因**
1. Mock 标题池只有 10 个词，批量生成 50/120 章必然循环重复；生成时没有查重，也不参考场景。
2. 真实模型没有收到"已有标题"清单，也可能偶发同名。
3. 写作页只按章号平铺，未显示卷归属。

**修法**
- Mock 标题改为「场景·事件」：取首 beat 地点做前缀（当铺/旧宅/驿站/祠堂/河埠头…）+ 22 个事件词，生成前用全书已有标题做 used-set 查重，冲突则换词，穷尽后加序号。
- 大纲提示词加入已有标题清单与"标题全书唯一、与场景/转折有关"要求；服务端 `uniqueChapterTitle` 兜底，重复时加场景前缀或序号。
- 写作页章节列表按卷分组，显示卷名与章号区间；编辑器 meta 显示「第X卷 · 第N章」。
- 新增 `POST /projects/:id/titles/dedupe` 与大纲页「去重标题」按钮：按章序修复存量重复标题（只改标题，不动正文）。

**验证**：60 章批量生成标题 60 个全唯一；重复标题修复接口 3 章测试返回 changed=2，结果为「旧账 / 当铺·旧账 / 当铺·旧账（2）」；写作页按 4 卷分组显示 1–30/31–60/61–90/91–120；smoke 全绿。

### 2026-11-17 第十轮：正文重复原因确认

**结论**：当前 `provider=mock`、无 Key。Mock 的正文不是模型写的，而是固定句式 + 填充句拼接，所以"只改一部分、大量重复"是预期现象，不是模板/链路 bug。

**证据**：对同一项目 1–2 章做句级统计，6 条填充句分别重复 24–26 次；两章共享 36/47 句。

**修法**
- 写作页顶部与顶栏增加「Mock 演练」提示，明确"重复是演示数据的预期现象"。
- Mock 填充句从 6 条扩到 18 条，并按章节偏移轮换、限制填充次数：单章最高重复从 26 次降到 4 次（仍不具文学质量）。
- README / 本卡片写明：真实创作必须接真实接口；已写章节不会自动重写。

**下一步**：设置 → 真实接口 → 选服务商/填 Key → 测试连接 → 保存；之后重新生成或在下一章开始使用真实模型。

### 2026-11-18 第十一轮：OpenCode Go 测试连接失败

**报错**：`MissingSessionID: Request is missing x-opencode-session...`（OpenCode Go 网关强制要求该请求头）。

**验证**：用本机 ZCode 中两家套餐的配置直连测试——
- CommandCode GOAT：Bearer 即可，`/models` 与 `/chat/completions` 均 200。
- OpenCode Go：未带 `x-opencode-session` → 400 MissingSessionID；带上任意非空值 → 200。

**修法**
- 配置新增 `headers` 字段；模型网关发送 `Content-Type + 自定义请求头 + Authorization`。
- OpenCode Go 预设内置 `x-opencode-session: novel-forge`，选中即生效；设置页显示"额外请求头"并可一键清空。
- 测试连接（未保存草稿）也带上请求头。

**验证**：`POST /api/ping` 带 header → ok，sample=好；不带 → 400；CommandCode → ok。

### 2026-11-18 项目库删除按钮

- 项目库每行新增「删除」：二次确认（说明不可恢复），删除后自动刷新列表；删的是当前作品时自动切到下一部或空状态。
- 后端复用 `DELETE /api/projects/:id`（级联删除 chapters/memories/materials/jobs/evals）。
- 前端改动需硬刷新生效；浏览器自动化当时返回 `webview not ready`，未做界面截图验收，改用临时项目验证删除接口成功。

### 2026-11-18 第十二轮：推理档位、名字抽奖、真实模型结构校验

**1. 按角色选择推理档位**
- 配置新增 `tiers`：writer/outliner/critic/adversary/chronicler/utility。
- 设置页每个角色 = 模型下拉 + 档位下拉（自动/低/中/高/最高）。
- 请求以 `reasoning_effort` 发送；高档/最高档自动把输出 token 预算 ×1.4/×1.8，避免推理吃掉正文额度；不支持的服务商 400 时自动去掉该参数重试。
- 默认：writer high、outliner/critic medium、adversary high、chronicler/utility low。

**2. 主角/人物名字抽奖**
- 圣经主角行「抽名字」、主要人物行「全部重抽」，按题材选择古风/现代姓名字池，去重后填入。
- 仍可手改；新增「＋ 人物」可追加配角行，空名行保存时自动忽略。
- 保存后走改名级联，正文/大纲/记忆一起同步。

**3. 真实模型圣经结构损坏（重要）**
- 现象：OpenCode Go 某次把圣经输出成数组，`{...data}` 展开后 bible 变成 `{0:规则...}`，主角/人物为空。
- 修法：新增 `isBibleShape` 校验；不合格时带 schema 纠正提示重试一次，仍不合格直接报错，不再写入项目。从正文反推圣经同样校验。

**验证**：设置页 6 个档位下拉值正确；抽名字将沈砚/裴照/阿箬 抽成 江含章/江照/许箬 并触发 dirty；真实接口 ping 正常；smoke 全绿。

### 2026-11-18 第十三轮：真实模型大纲卡死与提速

**现象**：真实模型下「批量生成大纲 1–3」首章 130–205 秒无产出，token 0，任务一直 running。

**根因**：OpenCode Go 的 `deepseek-v4.1-flash` 在 `reasoning_effort=medium` 时把 2200 max_tokens 全花在推理上（实测 reasoning_tokens=2200，content 为空），JSON 解析失败→chatJSON 重试→pipeline 重试，越等越久。实测同一请求：
- 默认/medium：48s，2200 全推理，content 0
- `reasoning_effort:none`：26s，0 推理，content 1652（完整 JSON）

**修法**
- `jsonNoReasoning` 默认开启：所有结构化 JSON 任务发送 `reasoning_effort:none`；设置高级里可关。
- 单次调用 120s 超时（流式 300s），超时重试并明确报错，不再无限挂起。
- 批量大纲改为 3 章并行（`outline_batch`），按章序落盘并在批内查重标题。
- 章节标题兜底：模型漏 title 时用「场景·转折关键词」生成，不再退回第N章。
- 实测：3 章并发生成 **25.7 秒** 完成，标题「寒潭拾刃 / 锈骨鸣夜 / 雪夜叩刃」，tokens 4905。

**注意**：真实 provider 下不要跑 smoke（会消耗真实额度）；旧 job 的步骤是串行结构，继续用「恢复」不会获得并行收益，建议重新发起批量大纲。

### 2026-11-18 第十四轮：mustInclude 字符串导致大纲页报错

**报错**：`o.mustInclude.join is not a function`（真实模型把 mustInclude 返回成字符串，前端/上下文按数组调用 join）。

**修法**
- `util.normalizeOutline`：统一 beats/cast/mustInclude/mustAvoid/targetWords 等字段类型；字符串按分号/换行（cast 额外按逗号）拆成数组。
- `store.getChapter` 读取时归一化、`saveChapter` 写入前归一化；`agents.applyOutline` 生成后归一化。
- 前端大纲编辑器、`memory.outlineBlock`、上下文装配全部改为容错读取。
- 旧数据无需重存，读取时自动修复。

**验证**：`异界神女` 第1章 mustInclude 已从字符串变为数组，大纲页 3 个 beat、角色、必须包含均正常渲染；任务抽屉里的红色报错是历史失败记录，不是当前错误。

### 2026-11-18 第十五轮：黄金三章默认开启

- `project.settings.goldenThree` 默认 true（旧项目按“未显式关闭”处理）。
- 大纲提示词（第1–3章）强制：第1章 300 字内冲突+目标/缺陷+强钩子；第2章 首次选择+代价+升级；第3章 反转/爽点+主线方向；前三章禁大段设定说明。
- 正文提示词同步注入；审校增加“黄金三章检查”，违规按 instruction issue 报告。
- 构思页模板搭配底部新增开关；写作页前三章显示「黄金三章」标记。
- 只影响新生成/重新生成的前三章，旧正文不自动重写。
- 验证：三个 prompt 函数均检测到注入内容；服务已重启。

### 2026-11-18 第十六轮：V1 执行卡片落地

按 `EXECUTION.md` 完成 V1：

- **事实账本**：memory.facts；编年史输出 factsAdd/factsRetire；单值事实自动失效、改稿重算；上下文注入；设定页新增「事实账本」。
- **矛盾审计**：死亡角色出场、单值事实重复 → 确定性 flag。
- **Beat 覆盖**：编年史算 beatsMissing，postprocess 合并成 beat flag；审校提示词逐个 beat 检查。
- **黄金三章**：第1章前 300 字主角缺席、前三章超长段落 → flag；语义检查在审校提示词。
- **文风指纹**：style.mjs 统计 7 项指标；写作页「文风」侧栏；导入作品自动建立；上下文透视可见。
- **AI 腔/节奏**：中文套话黑名单 + 句长标准差/短句比例/逗号句号比 + 直接情绪词；提示词注入反 AI 腔要求。
- **并行后处理**：review + chronicle 合并为 postprocess，漂移检测后置。
- **批量预演**：batch-plan API + 预演卡；可关闭审校/记忆；缺大纲数按真实章节统计。
- **验证**：独立 Mock 库跑通全链路；事实审计、AI 腔、黄金三章、预演、导入文风均验证；未触碰真实作品。

### 2026-11-19 第十七轮：V2 执行卡片落地

按 `EXECUTION_V2.md` 完成：

- **best-of-N**：`writeChapterDrafts` 生成 N 稿，单次评审选优；失败按本地 AI 腔/文风偏差/告警数兜底；所有稿进 `draft-1..N`，选中稿为当前版本；批量预演卡可选每章稿数。
- **自动止损**：`stopOn {minScore,minDrift,maxCost}`；漂移步骤后检查评分/主线，费用按步累计检查；触发 `AutoStopError` → job paused 并保留原因。
- **全文重复**：`minhash` 5-gram 指纹存 memory.fingerprints；checks 与最近 40 章比对，阈值 20%；命中时跳过摘要重复，避免双报。
- **定点去 AI 化**：`findAiParagraphs` 定位套话/直接情绪/超长段；一次 JSON 调用只改这些段落；`deai` 版本、降草稿、清旧评分。
- **读者视角**：四维评分 + 跳读片段 + 改法；存入 `chapter.readerReview`；写作页「读者」侧栏。
- **外部检测器**：配置 `detector {enabled,url,apiKey,threshold}`；接口 POST `{text}`，解析 score/ai_score/probability；正文发送前确认，结果只作参考。
- 检测器 Key 已做掩码与保存合并，不会因为留空被清掉。

**验证**：独立 Mock 库跑通 2 稿选优、minScore 止损、84% 全文重复、去 AI 化、读者评分、假检测器 0.82。

补充（同日）：预演卡改为动态估算——切换每章稿数/审校/记忆开关时，调用数、tokens、费用、分钟数即时重算；自动止损增加显式开关，关闭后不发送 `stopOn`。服务端 `batch-plan` 返回 `unit/pricing` 供前端复算，避免预估与实际量级脱节。

### 2026-11-19 第十八轮：服务重启自动续跑

用户补充要求：电脑/软件重启后，自动检查未完成任务并继续，不依赖人工点「恢复」。

- **恢复规则（保守）**：服务启动时只把 `running/queued` 视为“被重启打断”，标为 `interrupted` 并加入 `recoveredJobs`；`paused/cancelled/done/failed` 不动。
- **自动续跑**：HTTP 服务开始监听后延迟 1.2 秒调用 `runner.autoResumeRecovered()`，让 SSE/页面先连上；逐任务走现有 `resume()`，从已完成步骤继续，运行中的步骤重置为 pending。
- **防崩溃循环**：job 增加 `autoResumeCount`，每次自动恢复 +1，最多 3 次；超过后保持 interrupted，提示手动恢复。
- **可观察**：写 job.logs「服务重启，自动续跑第 N 次」，并通过 SSE `auto_resume` 通知前端 toast + 刷新任务抽屉。
- **App 说明**：续跑责任在后端 JobRunner；未来 App 只要连同一后端即可。若 App 完全离线内置任务，需要把同一状态机移植到本地，不能只靠页面定时器。
- **验证**：独立 Mock 库（4488）把 bootstrap 任务改成 running 后重启，4 秒内自动完成，`autoResumeCount=1`，日志出现「已自动恢复 1 个未完成任务」；把 `autoResumeCount` 设为 3 再重启，任务保持 interrupted 并提示手动恢复。

补充（同日，用户澄清）：网页预览版**不需要**开机自启或自动拉起，按需手动启动即可；“关闭软件/电脑后重启继续未完成任务”是将来封装成正式软件时的需求。因此自动续跑逻辑保留在 JobRunner 供未来 App 使用，但网页版默认不调用，需显式设置 `NOVEL_AUTO_RESUME=1` 才启用；网页版仍保留原有手动「恢复」。

### 2026-11-19 第十九轮：A 批提速（大纲复用 + 多稿并行 + 写作档位）

用户同意“先做 A 批”后落地：

- **A1 批量写复用已有大纲**：`runStep('outline')` 先读当前章；有 outline 且 `meta.stale !== true` 时直接返回「已有大纲，复用」，只有缺大纲或前文改动 stale 才调模型。批量预演的 `missingOutlines` 与实际模型调用量终于一致，也不会再无条件覆盖手工大纲。
- **A2 多稿并行**：`writeChapterDrafts` 从串行 for 改为 `mapPool`，2–3 稿并发（上限 3），上下文相同、写库与评审仍串行。部分草稿失败时只对成功稿评审；选稿/兜底按 `draft.index` 查找，避免“第1稿失败、第2稿成功”时数组下标错位。暂停/取消通过同一 AbortSignal 取消全部在飞请求。
- **A3 写作档位**：预演卡「每章稿数」改为「快速 · 1 稿 / 标准 · 2 稿选优 / 精修 · 3 稿选优」；切换后调用数、tokens、费用、时长仍实时重算。
- **未默认做**：没有把草稿强制降为低档推理，避免未经真实文笔对比就先牺牲质量；需要时可作为独立档位/实验。
- **验收（独立 Mock 库 4488）**：已有大纲章节 step 输出「已有大纲，复用」；缺大纲章节正常补生成；2 稿/3 稿均产生 `draft-1..N` 版本并正确选中；大纲标题复用前后不变。未消耗真实模型额度。

### 2026-11-19 第二十轮：设定圣经规则系统 v1（系统层修复，不改正文）

用户明确：第5–7章是测试样本，正文和第5章大纲都不修；只修“为什么会产生错误”的系统层。

- **数据层**：`bible.rulebook = {principles, terms, state, turnRule, open}`；`normalizeRulebook` 在读写项目时归一化。`outline` 新增 `ruleOps / stateDelta / openQuestions` 并归一化。旧项目没有 rulebook 时保持原样。
- **生成层**：`bibleMessages` 新增 rulebook 输出；新增 `rulebookMessages` 与 `A.generateRulebook`，可从现有圣经反推规则卡（不落盘）。`bibleBlock` 注入规则系统，写作/大纲/审校都能看到。
- **校验层**：`server/rulebook.mjs` 检查公理数量、操作定义/代价、状态 key、转机、允许发散；大纲检查 `ruleOps` 是否引用合法操作、`stateDelta` 是否引用合法状态。新增 `POST /projects/:id/rulebook/generate` 与 `POST /projects/:id/rulebook/check`。
- **生成闸门**：规则系统存在且大纲有硬错误时，`runStep('write')` 在调用模型前抛错「大纲规则冲突：…请先修大纲」，避免把矛盾带进正文。`runChecks` 增加 `rule` 类型 flag。
- **UI**：构思页圣经卡片下新增「规则系统（操作层）」：公理、状态、操作、转机、允许发散可编辑；「从圣经生成规则卡」「校验规则」两个按钮；保存圣经时一起落盘。
- **不做的**：没有修改任何现有正文/大纲/事实；没有自动重写第5章；规则卡对旧项目默认不存在，需要用户手动生成/保存后才会启用闸门。
- **验收（独立 Mock 库 4488）**：Mock 圣经生成 rulebook；`/rulebook/check` 对完整规则卡返回 ok；把大纲改成 op=“凭空加一年”、state=ghost 后 check 返回错误；单章写作任务在写前被拦截并报「大纲规则冲突」。主服务已重启，现有项目仍可打开。

### 2026-11-19 第二十一轮：提示音

- **模块**：新增 `web/js/sound.js`，Web Audio 合成，无音频文件；支持 `error / chapter / complete / paused / cancelled / warning / success / info` 八种短音。
- **触发**：`toast(...,'err')` → 错误音；SSE `job_step_done` 且 step=write → 单章完成；`job` done 且 batch-write/bootstrap/outline-batch → 全部完成；paused/cancelled/failed → 不同音；`auto_resume` → 信息音。`job` / `job_step_done` 在项目过滤前先播音，切到别的页面也能听到。
- **去重**：同类提示音 700ms 内不重复，避免 toast + job 双触发；全局 120ms 最小间隔。
- **开关**：顶栏「提示音 / 静音」，localStorage `novel-forge-sound`；首次 pointerdown/keydown 解锁 AudioContext，开关本身也会解锁。
- **验收**：浏览器打开 4477，按钮在「提示音/静音」间切换，localStorage 写入 on，模块加载无报错；实际音色需用户首次点击后试听。

### 2026-11-19 第二十二轮：主题随机器 + 书名联动

- **主题池**：`web/js/themes.js` 内置 32 个主题（悬疑/都市/玄幻/科幻/历史/宫斗/种田/无限流等），每个带主题、建议书名、一句话设定、题材、平台、来源（原创/平台热题）、标签。
- **随机器**：`web/js/theme-picker.js`，构思页主题旁「随机器」打开；一次抽 3 个，按平台/题材优先；支持「换一批」「换个书名」、主题/书名直接编辑。
- **平台热题**：本地策展的趋势包（起点/番茄/知乎/出版），不实时抓取外部平台；UI 明确标注。
- **书名联动**：应用主题时 `PATCH /projects/:id` 同时更新 `title` 和 `bible.theme`；刷新后项目库/顶栏立即显示新书名。项目不自动改正文/章节标题。
- **新建长篇**：「随机主题」一键填书名 + 一句话设定（不覆盖已填设定）。
- **项目库改名**：每行「改名」按钮，弹窗只改项目名，`PATCH title`；不影响章节标题/正文。
- **验收**：独立 Mock 库创建项目→随机器抽中「疯子证词」→应用后顶栏/主题字段/项目库都变为「疯子证词」；主用户项目未做应用，避免改数据。

### 2026-11-19 第二十三轮：低分定点修复 + 自动复审

- **API**：`POST /projects/:id/chapters/:n/repair`，参数 `maxIssues`（1–5，默认 3）。只取 review 里带 quote 的 high/medium issue。
- **Agent**：`repairFromReview` 把问题（quote/why/fix）+ 圣经/人物/事实/文风发给模型，要求返回 `replacements:[{quote,replacement,note}]`；服务端逐条校验 quote 必须逐字存在且唯一，找不到/不唯一就跳过，不猜。
- **版本**：应用后写 `review-fix` 版本（保留原稿），清空旧 review、降为草稿；随后自动跑一次 `reviewChapter`，返回 before/after 综合分、applied/skipped。
- **UI**：写作页审校栏有「按问题修复」，二次确认后进度卡显示“按 quote 定点替换 → 自动复审”；完成后刷新审校栏。
- **Mock**：新增 `repair` 任务，返回第一条 issue 的定点替换。实测 3.7 → 修复 1 处 → review-fix 版本 → 复审 3.7；链路通。
- **未做**：没有自动在低分时触发修复（先手动按钮，避免无人看管时反复烧调用）；没有处理“需要移动段落/重排 beat”的结构性问题，这类仍应由大纲/规则闸门解决。

### 2026-11-19 第二十四轮：作品简介页

- **导航**：新增「简介」视图 `#intro`，位于构思与大纲之间；路由/VIEWS 同步。
- **数据**：`project.intro = { tags, synopsis, audience, blessing, warnings }`；`emptyProject` 默认空简介，`PATCH /projects/:id` 允许 `intro`，项目包导入/导出保留；`normalizeIntro` 在读写时归一化。
- **页面**：左侧编辑（标签、目标读者、全书大意、受众祝福、避雷提醒），右侧读者视角预览；支持「生成草稿」「复制简介」「保存简介」。
- **草稿生成**：从圣经/模板抽取题材、文风、原型、核心冲突、主角欲望/缺陷、四幕主线；按题材推断受众；按受众生成祝福；按题材/文风/POV 生成避雷建议。可手改后保存。
- **验收**：浏览器 `#intro` 页面渲染、生成草稿、预览正常；独立 Mock 库 `PATCH intro` 后重新读取字段完整。未保存到用户现有作品。

### 2026-11-19 第二十五轮：参考拆书（上网读取/粘贴正文 → 核心内容/观点/爆点）

- **服务端**：新增 `server/reference.mjs`。`fetchPublicText(url)` 只抓 http/https 公开页，校验本机/内网地址，25s 超时、3MB 上限、Content-Type 检查、GBK/UTF-8 识别、HTML 正文提取；正文 <300 字提示可能需登录/JS。
- **分析**：正文按 12k 字切块，按 2/4/6/8 段取样；`reference_chunk` 提取事件/人物/爆点/观点/结构/文风/标签，`reference_merge` 合并成 premise/core/themes/hooks/structure/characters/style/lessons/avoid/tags。只保存分析，不保存原文。
- **数据/API**：`project.references`；`GET /projects/:id/references`、`POST /references/analyze`、`DELETE /references/:id`；项目包导入/导出保留。
- **UI**：素材页新增「参考拆书」卡（URL/书名/粘贴正文/取样段数）+ 参考拆解列表，详情可展开；明示“仅限公开内容/请勿洗稿、不自动注入正文”。
- **安全**：拒绝 localhost/内网/IP 直连、带账号密码 URL；不登录、不绕付费墙、不反爬；超限失败可见。
- **验收**：Mock 库粘贴文本 → 1 段分析 → 3 个爆点 → 保存列表；浏览器素材页参考卡/详情正常；主服务已重启，现有项目未写入参考数据。

### 2026-11-19 第二十六轮：拆书结果转灵感卡 + 开源调研

- **灵感卡**：参考拆解输出新增 `abilities / narrative / narrativeFragments / viewpointFragments`，并自动转成五类卡：核心能力、叙事手法、叙事片段、观点片段、核心爆点。卡只存抽象模式/观点，不存原文句子。
- **素材库**：`project.craftCards`；素材页新增「灵感卡库」，可查看/删除；参考拆解详情同步展示五类内容。删除参考拆解会连带删除其卡片。
- **实时注入**：`assembleContext` 按本章大纲/beat 关键词 BM25 检索 top 3 卡，作为「参考技法卡（只借鉴结构，不可照搬原句）」注入写作上下文；`writeMessages` 增加反照搬纪律。`/search` 也能搜到 craft 卡。
- **安全**：URL 抓取增加重定向后公网地址复检，防止公开 URL 跳内网。
- **开源调研（2026-11）**：
  - `good-saltfish/novel-deconstruct`：确定性切章 + 句长/对话/段落/钩子节拍量化；引文带字符偏移 + content_hash；知识库硬排除原文，创作侧只消费结构数字。
  - `noddhogg/novel-workshop`：novel-deconstruction + quote-anchor-verification 两个 Skill；16 字段结构化资产、行号事实锚点、逐字引文核证、未知标 unknown。
  - `XIIIEMORAP/novel-deconstructor`：evidence-first，机器可读事件/人物/知识/伏笔/机制/叙事结构/DNA，配 validator + Gate。
  - `wj-stup/deconstruction-analyzer`：11 大类/33 小类/84 子类三级分类，按类型路由分析维度（悬疑重线索反转、无限流重规则节奏）。
  - `Ce-Legend/novel-analysis-agent`：章节级抽取 + 全书聚合 + 报告 AST + 质量检查 + 断点续跑。
  - `panlinzi07-bit/tomato-fiction-workbench`：本地拆书→逐章拆解→素材库沉淀，和我们的素材闭环最接近。
  - Pagekin（既有调研）：可导入参考小说提取文风/反推 blueprint。
- **结论**：开源社区已有成熟“拆书 Skill/CLI/工作台”，但没有官方平台发布 API；我们的 v1 已有“抓取/粘贴→结构卡→素材库→上下文注入”，下一版应补：确定性切章与结构量化、证据锚点/引文核验、类型路由、章节聚合质量门。

### 2026-11-19 第二十七轮：截图收录（本机 Windows OCR）

- **OCR**：`server/ocr.mjs` + `scripts/ocr.ps1`，使用 Windows.Media.Ocr（zh-Hans-CN），不调用外部服务；图片写本机 data/tmp，识别后删除；PNG/JPG、12MB 上限。
- **API**：`POST /projects/:id/ocr`，body `{image:dataURL}`，返回 `{text,chars}`；只识别，不落库。
- **UI**：素材页新增「截图收录」卡：上传 PNG/JPG、Ctrl+V 粘贴、拖拽、浏览器 `getDisplayMedia` 截屏；图片先用 canvas 压缩到最长边 1800px；识别后弹窗可编辑标题/正文/标签，保存进普通素材库（`api.addMaterial`）。
- **隐私**：本机 OCR，图片不上传云端；只保存识别文字，不保存原图。
- **验收**：中文测试图 OCR 输出「雨夜当铺第三 / 他把那枚旧钥匙放在柜台上。」；`/ocr` 返回 32 字；浏览器素材页截图入口/上传/截屏按钮正常。主服务已重启。

### 2026-11-19 第二十八轮：全篇精读 + 精读维度扩展

- **AI 规则**：拆书提示词改为“先认真通读提供的全部文本，再提炼可迁移写法”；禁止照抄句式/独特比喻/角色名/专有设定；引用≤12字；每条规则写“怎么做/何时用/为什么有效/何时失效”。
- **阅读范围**：UI 增加「全篇精读（≤120 段）」；后端 `maxChunks=0` 时全量切块，超过 120 段均匀取样并在 `coverage` 标注 `truncated`。长文按 8 段一组先合并，再做最终合并，避免单次 prompt 过大。
- **新维度**：`styleEssence / structureRules / characterRules / memeRules / hookRules / foreshadowRules`；chunk 层新增 `styleSignals / memeTiming / hookEntries / foreshadowSetups`。
- **灵感卡**：新增 style/structure/character/meme/hook/foreshadow 卡片类型，加上原 ability/narrative/fragment/viewpoint/hook 共十类；写作上下文 top3 注入仍按关键词检索。
- **UI**：参考详情展示样式精华、故事结构、人物塑造、用梗时机、爆点切入、埋点规则；参考卡显示全篇/取样覆盖率。
- **验收**：Mock 4 段全篇 → 15 张卡（10 类）；11 段长文触发 8 段分组合并，coverage readChunks=11/totalChunks=11；主服务已重启。

### 2026-11-19 第二十九轮：V3.0 平台发布包

- **规则库**：`server/platforms.mjs`，番茄/起点/七猫/晋江/知乎/出版/通用；每平台记录 titlePrefix、bodyFormat、建议字数、分卷、简介限制、封面、AI 声明、来源/检查日期/置信度。规则为本地整理，非官方接口。
- **检查**：`checkPlatformExport` 检查空章、字数越界、标题重复、章节号不连续、简介超长、标签过多；AI 声明与上传方式作为 info 提示。
- **导出**：`buildPlatformPackage` 生成 `book.json`、`intro.txt`、`chapters/*.txt`、番茄额外 `<p>` HTML、`platform.json`、`checklist.md`、`README.txt`；复用 zip.mjs。
- **API**：`GET /platforms`、`GET /projects/:id/platform/check`、`GET /projects/:id/platform/export`。
- **UI**：顶栏「导出」改为平台发布包弹窗：平台/章节范围/检查/下载 ZIP/一键复制书名·标签·简介·祝福·避雷说明；保留 EPUB/Word/MD/TXT。
- **验收**：Mock 库 1 章 1650 字；番茄检查通过、ZIP 含 txt+html；起点提示低于 2000 字；浏览器弹窗 7 个平台/5 个复制按钮正常。主服务已重启。

### 2026-11-19 第三十轮：V3.1 主题与人物质量

- **主题卡**：`bible.themeCard`（question/lie/truth/counter/cost/motifs）；圣经提示词直接生成，`POST /projects/:id/theme-card/generate` 可从旧圣经单独抽取；构思页可手改并保存。
- **卷级主题阶段**：分卷新增 `themeStage`（正题/反题/合题），随分卷生成，大纲页卷头显示并注入大纲/正文上下文。
- **章节主题动作**：大纲新增 `themeMove`（beliefTested/choice/cost/motif/question），每个 beat 新增 `valueBefore/valueAfter`；大纲编辑器可改，`outlineBlock` 在写正文时强制带上。
- **审校/读者**：review 增加 `theme` 评分维度与主题说教检查；`compositeScore` 有 theme 时按 6 维加权，旧审校仍按 5 维。读者视角新增 `themeRecall/themeQuestion`。
- **声线卡**：`protagonist/cast.voiceCard`（rhythm/lexicon/address/tics/taboo/subtext/sample）；圣经生成、构思页可编辑，`bibleBlock` 注入“对白必须能盲听分辨”。老项目可 `POST /projects/:id/voice-cards/generate` 从圣经+前3章对白补卡，已存在的卡不被空结果覆盖。
- **对话盲测**：`POST /projects/:id/voice-test`；优先从本章引号对白里取带说话人线索的句子，不足 4 句则按声线卡生成样本；第二次盲猜算可辨率，结果存 `project.voiceTest`；构思页「对话盲测」弹窗显示误判依据。
- **承诺/代价账本**：`memory.promises`；编年史新增 `open/pay/break` 抽取与去重，设定库新增「承诺账本」页可手动兑现/违背/增删；到期/超期承诺注入写作上下文，并在 `runChecks` 产生 `promise` 告警。
- **验收（独立 Mock 库 4488）**：主题卡生成/保存 → 分卷正题/反题 → 大纲 themeMove + 3 组价值转折 → 正文 1756 字 → 审校 theme 2.5 → 读者 themeRecall → 盲测 6/6 → 承诺 open；浏览器验证声线卡字段、盲测弹窗、大纲主题/价值字段保存、承诺账本兑现均正常。用户现有项目未写入。

### 2026-11-20 第三十一轮：V3.2 规则数值账本 + 低分自动修复

- **规则状态机**：`server/rulebook.mjs` 重写；`state.type/unit`、`term.effects` 进入规则卡；支持中文数字（四十七/两/半/万）与 年/岁、寸、道、阶等单位。
- **旧卡推断**：没有显式 effects 时，从 term.cost 主分支推断；按状态别名距离去重（避免“折寿”同时扣所有带寿字的资源）；`等额/翻倍/清零` 标为 dynamic，必须由 stateDelta 明确数量。
- **确定性校验**：`validateOutlineRuleMath` 对齐“规则效果 / stateDelta / 章首累计 / 章尾结果 / 下限”；`stateDelta.key` 支持 key 或中文 label；`47→46`、`四十七减一，余四十六年`、`3寸不变` 都能解析。
- **写前门禁**：pipeline `write` 步骤同时跑结构校验与数值校验，有 error 直接失败，不调用正文模型；`checks.runChecks`、`/rulebook/check`、大纲 `ruleAudit` 同步显示。
- **账本登记**：`memory.ruleStates` + `memory.ruleState`；编年史结束后 `commitRuleState` 按 outline.ruleOps 登记，写正文上下文注入“当前数值 + 本章预期”。
- **低分自动修复**：`postprocess` 先审校，低于 `autoRepairThreshold`（默认 3.2）时取正文中唯一的 high/medium 引文定点替换，复审一次；仍低分返回 `autoStop` 暂停任务；修复后重新编年史。`repairFromReview` 现在优先唯一引文，并返回 usage/cost。
- **UI**：构思页新增“低分自动修一轮”开关；大纲页新增“核对规则”和 `ruleAudit` 提示；时间线页新增“规则数值账本”；审校栏显示自动修复 before/after。
- **验收**：《神明收息》第5章实测 `47→46` 与账本 `43→42` 冲突，`/rulebook/check` 返回两条 error；Mock 端到端：错误大纲写前被拒、正确大纲通过、定稿后 years=19 入账、低分自动修 1 处并因仍低分暂停；`smoke` 全绿，上下文出现“规则数值账本”。

### 2026-11-20 第三十二轮：V3.3 长篇速度与上下文（第一批）

- **跨章预取**：`A.draftOutline` 只生成不落盘；批量 `write` 步骤写 N 时并行预取 N+1 大纲，正文完成后 `A.applyOutlineDraft` 应用并复用。预取用独立 project 快照，不并发写 project；失败只记 warn，不阻断正文。
- **流水线接线**：`buildBatchWriteSteps` 给非末章的 write 步骤注入 `lookaheadNext`；单章生成不预取。步骤输出与 job_log 显示「已预取第 N+1 章大纲」。
- **压缩记忆**：`compactMemoryBlock` 合并规则状态、近 3 章摘要、在场人物、事实、伏笔、承诺、关键设定、上章结尾；`assembleContext` 在 `compactContext` 或 ≥120 章时启用，替代逐块注入。早期实测 255 tok，随记忆增长受控。
- **模型兜底**：`config.fallbackModel`；`chat` 在超时/5xx 重试耗尽后切换备用模型一次；400/422 等 fatal 错误不切换。本地假接口验证 primary 500 → fallback 成功。
- **前缀缓存顺序**：大纲/正文提示词改为 圣经 → 题材文风 → 卷 → 分镜/上下文，稳定内容前置。
- **500+ 列表**：`>120` 章时只展开当前卷，其余卷折叠为「展开本卷 N 章」；大纲页 DOM 只渲染展开卷（130 章实测 40 行），写作侧栏同样折叠；章节行加 `content-visibility:auto`。
- **未做/边界**：审校/编年史 N 与写作 N+1 的后台重叠未做，仍以 chronicle N 为事实安全屏障；结构化批处理沿用已有大纲/多稿/双审并行。
- **验收**：Mock 批量 2 章步骤输出「已预取第2章大纲」，第2章大纲步骤复用；130 章作品默认 40 行、展开后 80 行；压缩上下文块出现；`smoke` 全绿。

### 2026-11-20 第三十三轮：V3.4 拆书 2.0 / 灵感库

- **确定性切章**：`splitReferenceChapters` 识别行首「第X章/回/节」；无标题按全文。`chapterMetrics` 统计字数、句长、段长、对话比、章末钩子（疑问/对白/反转/悬念/陈述）与最后一句。
- **结构量化**：`aggregateStructure` 汇总章节数、加权平均句长/段长/对话比、钩子分布、最长/最短章；存入 `reference.structure/chapters`，并在合并提示词里作为确定性结构摘要。
- **证据锚点**：chunk 提示词新增 `evidence[{claim,quote}]`；`verifyEvidence` 去空白/标点后逐字回查，记录 `verified/chunk/offset`；最终 `reference.evidence` 最多 80 条。
- **类型路由**：`routeGenre` 覆盖悬疑/言情/无限流/玄幻仙侠/历史/都市/科幻；素材页新增类型选择，默认跟随项目题材；chunk/merge 提示词都带分析重点。
- **质量门**：`referenceQuality` 计算证据核验率、覆盖率、新增/合并卡数；证据率<60%、卡<5、覆盖<50% 给出提示。
- **卡片去重/合并**：`dedupeCraftCards` 按同类型 + 标题包含 / 摘要 2-gram 相似度≥0.62 合并；新卡先内部去重再与已有卡合并；素材页新增「合并重复」、手动「新增卡」、按类型筛选。
- **API**：`POST /projects/:id/craft-cards` 手动补卡；`POST /projects/:id/craft-cards/dedupe` 合并已有卡。
- **未做**：截图原图保存（OCR 仍只存文字）；「未知标 unknown」未单独建字段，未核验证据用 verified=false 表达。
- **验收**：Mock 两章文本 → 2 章结构、钩子 2/2 悬念、证据 1/1 核验、14 张新卡+合并 1；手动补卡后 15 张，去重回 14；素材页结构/证据/质量/筛选/补卡全部可见；`smoke` 全绿。

### 2026-11-22 第三十四轮：V3.5 质量看板 + 版本 diff/盲评 + 回填

- **用量日志**：`chat` 返回 `task`；`account` 往 `project.usageLog` 追加最近 500 次调用的 model/task/tokens/cost/ms；旧项目无日志时看板按 0 处理。
- **质量看板**：`qualityReport` 汇总综合/主题/人物声线/场景质感趋势、承诺 open/overdue、章节成本、按模型/任务成本与平均延迟。场景分为确定性代理：感官词密度、对话比、段长、长段落惩罚；声线沿用审校人物分。
- **UI**：评估页新增主题/人物声线/场景/承诺/延迟卡片、SVG 趋势线、章节表三维列、按模型/任务成本表；旧章回填入口（from/to + 进度）。
- **版本 diff**：`GET /versions?v=` 取完整版本；前端按段落 LCS 对齐并排渲染，新增/删除高亮，统计约增删字数；CSS `.diff-grid/.diff-add/.diff-del`。
- **版本盲评 A/B**：`POST /chapters/:n/ab` + `abCompareMessages`；匿名两版按主题/声线/可读性打分，返回 winner/reason；写作页版本栏新增对比/盲评两个入口。
- **回填**：job type `backfill`，首步 `style_backfill` 用区间前 8 章重建文风指纹，随后逐章 `chronicle` 补 facts/摘要/状态；不改正文。
- **边界**：真正“一键双模型各写一版”未做；当前 A/B 针对已有版本，可换模型重生成后再盲评。
- **验收**：Mock 一章生成+手改 v1/v2 → 盲评 A 胜、双版三维分；`/eval` 返回趋势/主题3.5/人物3/场景3.7/承诺1/10次调用/按任务成本；backfill 完成文风指纹+摘要重算；版本对比弹窗与 A/B 弹窗浏览器可见；`smoke` 全绿。

### 2026-11-22 第三十五轮：V4.0 第一批（桌面启动器 + 系统通知）

- **桌面启动器**：`scripts/desktop.mjs`，零依赖；先探 `/api/health`，服务未起则用当前 node 拉起 `server/index.mjs`，注入 `NOVEL_AUTO_RESUME=1`，写 `data/server.pid`，20 秒健康等待；已运行则复用。
- **App 窗口**：优先 Edge/Chrome `--app=... --new-window --window-size=1440,960`；找不到浏览器退回 `cmd /c start`。
- **停止**：`--stop` 读取 PID 文件并结束由启动器拉起的服务；`npm run stop`。
- **入口**：根目录 `启动墨炉.vbs` / `停止墨炉.vbs`，VBS 以隐藏窗口运行 desktop.mjs；`package.json` 增加 `desktop`/`stop`。
- **系统通知**：`web/js/notify.js` + 顶栏 `#btn-notify`；任务 done/failed/paused/cancelled、单章 write 完成、auto_resume 均发 Notification；与提示音独立开关；IAB 拒绝权限时显示「通知关」。
- **边界**：不是 Electron/Tauri 安装包，无系统托盘/开机自启；番茄 sidecar 未做。
- **验收**：主服务已运行时 `--no-open` 输出“已在运行”；4491 临时库测试启动→健康→`--stop`→端口关闭、PID 文件删除；主服务 4477 未受影响；顶栏通知按钮存在，IAB permission=denied 显示「通知关」。

### 2026-11-22 第三十六轮：V3.3b 审校与下一章写作安全重叠

- **条件**：仅当 `autoRepair !== true` 且 `stopOn.minScore` 未开启时启用；有评分止损时自动退回同步审校，避免低分章已写下一章才暂停。
- **后台审校**：`JobRunner.deferReview` 用独立 `getProject` 快照调 `reviewChapter`，不碰主 project；编年史仍在 postprocess 内完成，写 N+1 前事实已安全。
- **回写**：下一章 postprocess 开头 `flushDeferred`；合并 review.scores/composite 到当前 project meta、成本/tokens 到 project.stats 与 usageLog（task=`review_deferred`）、job cost/tokens。暂停/取消/失败/完成/超预算都会 flush。
- **步骤标记**：`buildBatchWriteSteps` 给非末章 postprocess 设置 `deferReview`；末章保持同步，保证任务结尾有评分。
- **UI 提示**：批量预演弹窗说明“评分止损开启时同步；关闭评分止损时后台重叠”。
- **验收**：Mock 批量 2 章、关闭评分止损 → 第1章 postprocess「审校转入后台」，第2章写完后 ch1 review 3.5/主题 3.5 与 project meta 均回写，usageLog 出现 review_deferred；开启 minScore=1 → postprocess 恢复同步「审校 x/5」。`node --check` 通过。

### 2026-11-22 第三十七轮：V4.0 第二批（托盘/自启/便携包）

- **托盘**：`scripts/tray.ps1`（PowerShell WinForms NotifyIcon），`墨炉托盘.vbs` 隐藏启动；菜单：打开墨炉、浏览器打开、重启/停止服务、打开数据目录、开机自启、退出托盘/停止并退出。启动时若服务未起则 `desktop.mjs --no-open`，气球提示。单实例 Mutex。
- **开机自启**：`scripts/autostart.ps1 -Enable/-Disable/-Status`，在启动菜单创建/删除 `墨炉.lnk`，指向 `wscript.exe 墨炉托盘.vbs`。
- **安装/卸载**：`安装墨炉.ps1` 创建桌面+开始菜单快捷方式、启用自启、启动托盘；`卸载墨炉.ps1` 清理快捷方式与自启、尝试停服务、保留 data；均支持 `-DryRun`；双击 `安装墨炉.vbs` / `卸载墨炉.vbs` 可绕过执行策略。
- **便携包**：`scripts/package-portable.mjs`（npm run package）用 server/zip.mjs 打包 server/web/scripts + 入口脚本 + README/ROADMAP/HANDOFF，排除 data/dist/备份；生成 `dist/墨炉-便携版-v1.0.0.zip` 与 `首次使用.txt`。
- **编码**：所有 `.ps1` 已加 UTF-8 BOM（Windows PowerShell 5.1 中文不乱码）。
- **未做**：MSI/Electron/Tauri 安装包、番茄 sidecar；保持导出+手动上传。
- **验收**：`tray.ps1 -Test` 输出 icon-ok；托盘进程启动 4 秒未退出；`autostart -Status` 返回 disabled；安装/卸载 `-DryRun` 输出正确；ZIP 60 条目/0.32MB 且不含 data；解压到临时目录后 4492 健康启动并可 `--stop`。

### 2026-11-22 第三十八轮：规则冲突自动重建 + 一键重建大纲

- **自动重建**：`A.regenerateOutlineForRuleConflict`，按 `priorRuleState` 当前账本 + 冲突清单 + 原大纲 JSON 生成修复提示；最多 2 次；保留 title/beats/钩子，只修 ruleOps/stateDelta 与不合法动作。失败恢复原大纲，避免留下更差候选。
- **写前闸门**：pipeline `write` 检测到规则 error 时，默认先自动重建；成功继续写正文，失败才抛错。修复调用计入 project stats 与 job cost/tokens。可用 `settings.autoRebuildOutline=false` 关闭。
- **防钻空子**：如果原大纲有 ruleOps/stateDelta，重建结果删除它们会被判为 error，不能靠删除规避校验。
- **一键入口**：大纲页 `ruleAudit.ok=false` 时显示「一键按规则重建大纲」；`POST /chapters/:n/outline/repair`，最多 3 次；失败恢复原大纲并列出冲突。
- **提示词**：`outlineMessages` 新增 `ruleRepairBlock`，明确“保留剧情意图、只改规则字段、不得新增例外/重置累计”。
- **Mock**：`outline_rule_repair` 复用 outline 分支，避免修复调用落到空 `{ok:true}`。
- **验收**：错误 stateDelta 25→24 → write 自动重建成功，stateDelta 回到 20→19；一键修复 1 次成功；关闭自动重建后 write 以规则冲突失败。浏览器验证冲突块按钮、toast、audit 清除。

### 2026-11-22 第三十九轮：V3.6a 一致性底座（提交账本/按章状态/连续性）

- **章节提交账本**：新增 `chapter_commits` 表与 `addChapterCommit/listChapterCommits/latestChapterCommit/chapterSyncStatus`。定稿后编年史完成时生成不可变提交：正文/审校/大纲/摘要/facts/规则状态 hash，保存 facts 与 ruleState 快照；重复提交同 hash 复用。
- **过期检测**：`memory.summaries[n].textHash` 由 `applyChronicle` 写入；`chapterSyncStatus` 对比当前正文 hash → memoryStale/commitStale。章节 GET/PATCH 返回 commit 与 stale；写作页 chip 显示「已提交/记忆待重算/已偏离定稿提交」，版本栏「提交账本」可查。
- **按章人物状态**：`characterStateAt` 用 facts 的 chapter/retiredChapter 重建第 N 章开始时状态；`characterCard` 支持 memory/asOf。写作上下文、审校、修复、局部重写、去 AI、紧凑记忆、事实块都按 `asOf: n`；未来事实不再注入。factActiveAt 修正 activeFacts/compact facts 的时点过滤。
- **连续性审计**：新 `server/continuity.mjs`；检查已死角色、未登记角色、最早事实晚于本章。`outline.continuityAudit` 在生成/PATCH 时写入，大纲页与 `/rulebook/check` 展示；写前 job log 提示，暂不阻断。
- **验收**：定稿 → commit 存在；手改 → memoryStale/commitStale=true；重定稿 → 新 commit 且 false；as-of 2 不含第 3 章后的位置/知情；第 4 章 cast 含第 2 章死亡角色 → continuity error；浏览器「已提交」chip 与提交账本弹窗正常。

### 2026-11-23 第四十轮：V3.6b 引文核验 + 第三票 + 作者偏好

- **引文逐字核验**：`checks.mjs` 新增 `verifyQuote/verifyReviewQuotes`。先精确匹配，再容忍空白/换行差异；记录 `quoteVerified/quoteMatch/quoteOffset/quoteParagraph/quoteOccurrences/quoteUnique`。`reviewSnapshot` 合并后统一核验，产出 `review.quoteAudit`。
- **修复门禁**：`repairFromReview` 对旧审校记录重新核验，只接受已核验的 high/medium 引文；未核验引文只展示、不替换。写作页显示「引文已核验/未核验」「N 票」，未核验问题标注已排除自动修复。
- **第三票裁决**：`reviewDisagreement` 按维度分差（默认 ≥1）或综合分差（默认 ≥0.8）触发；`thirdVoteMessages` 只复核争议维度；`mergeReviews` 对争议维度取三审中位分，问题按票数合并；`review.thirdVote` 记录争议维度、裁决、模型与错误。设置页可关闭或改阈值。
- **作者偏好**：`config.authorProfile` 跨项目保存题材/文风/视角/时态/章长/平台/禁忌/备注；`authorProfileBlock` 注入圣经、大纲、正文上下文、审校、修复、重写、去 AI 提示。`createProject` 在未显式选择时套用视角/时态/平台/章长；`/author-profile/suggest` 聚合现有项目生成建议，只填表单，保存才生效。
- **UI**：设置页「作者偏好（跨项目）」+「从现有作品生成建议」；第三票开关与两个阈值；写作页三审裁决、引文核验统计、核验/未核验 chip。
- **验收**：隔离 Mock 库 4 条审校问题 3 条核验、1 条编造引文未核验且未进入修复；阈值 0 时第三票触发并记录争议维度；新项目带入作者视角/时态/平台/章长；上下文含作者偏好块；建议接口聚合 8 部作品给出中位章长 3000；设置面板与写作页浏览器验收通过。

### 2026-11-23 第四十一轮：多栏独立滚动

- **大纲页**：`.view.outline-view` 改为 flex 纵向布局，`overflow:hidden`；`.outline-wrap` `flex:1; min-height:0`；`#vol-list` 与 `#outline-editor` 各自 `overflow-y:auto`、`scrollbar-gutter:stable`。页面不再整体滚动，左右栏滚动互不影响。
- **其他多栏**：新增 `.scroll-panes` 工具类，子栏 `max-height:62vh; overflow-y:auto`；应用到构思页 `.bible-grid`、设定页 `.foreshadow-cols`、评估页两组 `.grid-2`、素材页检索/规则 `.grid-2`。
- **窄屏回退**：≤1180px 时大纲恢复整页滚动，圣经/伏笔恢复单栏；≤1180px 的评测/素材双栏仍保留独立滚动。
- **验收**：1280×720 大纲页 `#vol-list` 与 `#outline-editor` 均为 `overflow:auto` 且各自可滚；设置左栏 `scrollTop=180` 时右栏保持 0，右栏 `scrollTop=260` 时左栏保持 180；构思页两栏、伏笔三栏、评估/素材双栏均命中独立滚动样式；1000px 宽回退为 `.view` 整页滚动。

### 2026-11-23 第四十二轮：主题池（本地策展扩容 + 素材库种子 + AI 生成）

- **本地策展扩容**：`web/js/themes.js` 32 → 120 条，全部原创，覆盖 11 题材 × 4 平台 × 10+ 冲突轴；校验 120 条 id/theme 全部唯一、字段齐全。
- **全局主题池**：`store.mjs` 新增 `theme_pool` 表与 `listThemePool/themePoolCounts/addThemePoolItems/deleteThemePool`；来源 `curated/materials/llm/import`，归一化 + 语义键去重（去标点比对，换说法重复跳过）。
- **素材库种子**：新 `server/themePool.mjs` `synthesizeThemeSeeds`——从灵感卡 hook/viewpoint/meme/structure 确定性合成主题种子（hook×观点、观点代价追问、结构×用梗三类模板），premise 标注出处，可按 `refTitle` 只提炼某份参考。
- **AI 批量生成**：`P.themePoolMessages`（多样性硬约束 + 已有主题避重 + 禁真实作品名）、`A.generateThemePool`（utility 角色、题材/平台 id 校验、去重入池）、pipeline `theme_pool` 步骤、mock `theme_pool` 任务。
- **API**：`GET/DELETE /themes/pool`、`POST /themes/pool/materials`、`POST /themes/pool/generate`（后台 job）。
- **UI**：`theme-picker.js` 重写——来源筛选（全部/本地/素材库/AI）+ 平台筛选合并池抽取；「素材库补种子」同步提炼；「AI 补充」后台任务 + 轮询自动刷新计数；卡片显示来源、premise 与标签。素材页每份参考拆解新增「转主题种子」。
- **验收**：隔离 Mock 库——AI 生成 5 条入池（source=llm），重复生成全去重；两张灵感卡合成 2 条素材种子（premise 含出处）；来源筛选生效；整批删除 llm 后 counts 归零、materials 保留。浏览器验收：弹窗显示「本地策展 120 · 素材 2 · AI 0」，素材库筛选只出种子卡，AI 补充后计数自动变 20 且 AI 筛选出现 AI 卡。

### 2026-11-23 第四十三轮：随机器设定跟随（主题/设定/书名三联动）

- **问题**：随机器「应用」只写 `bible.theme` + 项目书名，`bible.logline`（一句话卖点）保持旧值——换主题后设定对不上。
- **修复**：随机器新增「一句话设定」编辑框，跟随所选主题卡填充（换一批/切卡都会联动），可手改；「应用」时 theme / logline / 书名三样一起写入（`concept.js` onApply 增加 `bible.logline = premise`）；设定为空时阻断应用并提示。换个书名只改书名，设定仍对应主题。
- **验收**：浏览器验证——初始卡片三项联动；点第二张卡 theme/premise/title 同步切换；「换个书名」后 premise 不变；取消关闭后用户项目 logline 未被改动。

### 2026-11-23 第四十四轮：V3.7 作者控制台（技法库/批注/回收站/重开/批量/正则/A-B/Trace）

- **内置技法库**：新 `server/techniques.mjs` 44 条原创卡（10 类 × 黄金三章/常用/卷末阶段），`pickTechniques` 按题材 + 章节位置 + hookType 确定性挑 4 条（同类型不重复），`techniqueBlock` 注入写作上下文（`assembleContext` 新块「本章技法提示」）与大纲提示词；项目开关 `settings.techniques`（构思页勾选）；`GET /techniques` + 素材页浏览卡（44 条、按类型筛选）。
- **章节批注**：章节 JSON `annotations`；API POST/PATCH/DELETE `/chapters/:n/annotations[/:id]`；`annotationsBlock` 注入写作/局部重写/大纲（仅未解决）；写作页新增「批注」侧栏（新增/解决/删除，选中正文一键带引文）。
- **章节回收站**：新 `chapter_trash` 表；`deleteChapter` 先快照再删；`listChapterTrash/restoreChapterTrash/purgeChapterTrash`；恢复校验原章节号占用；大纲页「回收站」弹窗（恢复/删除记录/清空）。
- **重开影响预览**：`reopenPreview` 统计下游已审章节/摘要/事实/伏笔/规则登记；写作页「重开」先确认再退回草稿（正文不动、清评分、标记 stale）。
- **批量操作**：`POST /projects/:id/jobs {type:batch_review|batch_chronicle, ns}` 生成多步任务；大纲页章节勾选 + 批量条（重审/重算记忆/取消）。
- **正则 must 契约**：`normalizeOutline` 新增 `mustRegex`；`runChecks` 写后逐条校验，未命中 high `must_regex` 告警，非法正则 low 提示；大纲编辑器新增 textarea；`outlineBlock` 把契约写进正文提示词。
- **真双模型 A/B**：`config.writerB`（设置页 B 组执笔模型）；`abWriteDraft` 用 B 模型另写一版存 `ab-draft` 版本（不改当前稿）；复用盲评 `/ab`；`recordAbFeedback` 记录人工校准（project.abCalibration，上限 200），评估页显示一致率。
- **Trace**：写作页「Trace」侧栏回放本章任务步骤（含输出/错误/tokens/成本）、最近 8 个版本、审校/引文核验/三审、生成开关与提交状态。
- **验收**：隔离 Mock 库全链路 PASS——技法 44 条与上下文块注入、批注注入/解决后不再注入、mustRegex 未命中 high/命中清除、批量重审 2 步完成、删除进回收站并恢复（正文与元数据完整）、重开预览与状态持久、B 组稿版本与盲评/校准一致率 100%、回收站清空。浏览器验收：写作页批注/Trace/重开/删除/双模型入口、大纲页 39 个勾选框与批量条、mustRegex 字段、素材页技法库 44 条、构思页技法开关。

### 2026-11-23 第四十五轮：人物卡删除

- **问题**：设定库人物卡只有编辑/影响，没有删除；新增人物后无法移除。
- **修复**：`canon.js` 人物卡头部增加「删除」按钮，复用 `data-del` 删除链路（kind=character）；确认文案区分人物卡——明确"状态/关系/声音档案一并移除，圣经与正文不改写，下次保存圣经可能按圣经补回"。
- **验收**：浏览器 4 张人物卡均有删除按钮；点击弹出「删除这张人物卡？」二次确认；取消后卡片数仍为 4，用户数据未动。

### 2026-11-23 第四十六轮：抽名字被模板变更覆盖

- **问题**：抽主角/主要人物名字只写 DOM 并标记 bibleDirty；模板区的题材/文风/角色原型/保存模板都会 PATCH 后 `refreshProject()` → 整页重渲染，未保存的名字被旧 `S.project.bible` 覆盖，看起来像"还原默认模板"。
- **修复**：四个模板入口统一「先保存圣经再改模板」——`bibleDirty` 时先 `saveBibleEdits()`（抽名字与手改一起落盘），再 PATCH 模板。保存模板改为先在重渲染前读取表单值，避免读到新 DOM 的默认值。
- **验收**：隔离库浏览器验证——主角抽到「江望舒」后切题材到仙侠，名字保留；主要人物抽到「晏长宁/宋无咎」后切文风、点保存模板，名字均保留。

### 2026-11-23 第四十七轮：V3.8 素材溯源 + 平台合规体检

- **引用追踪**：`buildDocs` 给素材块补 `materialId`；`assembleContext` 收集实际注入的 material/craft/technique 为 `sources`；`saveChapterText` 写入 `chapter.contextSources`（去重、上限 24）。新增 `GET /projects/:id/source-usage` 汇总每来源被哪些章引用。
- **UI**：素材页素材/灵感卡/技法库显示「被 N 章引用」，点开弹窗列出章节并可跳转；无引用不显示。
- **合规体检**：`platforms.mjs` 新增 `complianceReport`——复用导出检查（字数/标题/跳号/简介/标签），追加移动端段落长度（番茄/七猫）、简介为空、避雷说明为空、高风险词复核清单；`GET /projects/:id/compliance?platform=`；简介页新增体检卡（平台下拉 + 结果分级 + 免责声明），只提示不改正文。
- **验收**：隔离 Mock 库——写入后 `contextSources` 含 4 条技法 + 素材 + 灵感卡；`source-usage` 统计到第 1 章；番茄体检空简介 warning、补齐简介后消失；切换起点档生效；体检前后正文逐字一致。浏览器验收素材引用 chip/弹窗、简介页体检卡与分级结果。

### 2026-11-23 第四十八轮：P1 质量与发布增强

- **文风方差护栏**：`style.mjs` 新增 `styleSimilarity`（6 维归一化差异）与 `styleVarianceReport`（两两相似度、是否同质化、最不相似一对、建议文案）。`writeChapterDrafts` 在多稿后计算并写入 `chapter.styleVariance`；pipeline summary 与 public 同步；Trace 面板显示「文风方差」卡。
- **混合重排**：`memory.search` 在 BM25 后叠加 `coverage`（查询字面覆盖）与标题命中，按 `0.55/0.35/0.1` 融合为 `hybrid`；按来源（素材 id / 卡 id）做每源最多 2 条的多样性上限，不足再用纯 hybrid 回填。
- **AI 声明**：项目字段 `aiDisclosure {used, scope, statement, updatedAt}`；`GET/PUT /projects/:id/ai-disclosure`；合规体检在缺声明时给 warning；`buildPlatformPackage` 把声明写进 `book.json` 与 `checklist.md` 的「AI 声明」段。
- **自定义敏感词**：`config.sensitiveWords`（上限 300）+ `GET/PUT /sensitive-words`；`complianceReport` 接收 `customWords`，命中记为 `tag: 自定义`；简介页新增「AI 声明与自定义敏感词」折叠区。
- **长跑故障注入基准**：新 `scripts/longrun-bench.mjs`，16 项断言覆盖中断/暂停恢复/取消重写/低分止损/重复定稿幂等/重算记忆单值去重/上下文预算/并发写入/提交账本/stale/摘要覆盖。
- **隔离修复**：`migrateLegacyJSON` 在 `NOVEL_DB` 自定义库时跳过旧 JSON 迁移，避免测试库复制真实作品。
- **验收**：`p1_test.mjs` PASS（相似度与同质化判定、混合重排多样性、多稿写 `styleVariance`、自定义词命中、AI 声明清 warning、发布包导出）；长跑基准 6 章 16/16 PASS（含并发 2142/2119 字不串稿）。

### 2026-11-23 第四十九轮：P2 封面生成 + 市场扫榜

- **封面**：新 `server/cover.mjs` `buildCoverSvg`——1200×1600 SVG，5 套配色 + 按题材自动选色，书名按中文标点规则折行（最多 4 行）并用 `textLength` 限宽防溢出，副标题自定义，右下角印章取书名首字；`GET /projects/:id/cover?w=&palette=&title=&author=&tagline=`；简介页新增「封面生成」卡（配色下拉、副标题、实时预览、下载 SVG）。
- **扫榜**：新 `server/ranking.mjs` `parseRanking`/`summarizeRanking`——解析《书名》/序号/`|`Tab 分隔，过滤榜单标题行；题材关键词按"无限流→克苏鲁→宫斗→玄幻→仙侠→种田→科幻→言情→历史→都市→悬疑"顺序匹配避免误判；抽字数/评分、标签、平台；汇总题材分布与字数中位数。`rankings` 表存最近 30 份；API `POST /ranking/parse|save`、`GET /ranking`、`DELETE /ranking/:id`；素材页「市场扫榜」折叠区。
- **验证**：解析样例 5 条（平台识别 fanqie、题材正确、字数中位 86.5 万）；保存/列出/删除全通；封面返回 200 且 1200×1600、标题/副标题/印章文字正确；修正了首版标题右溢出与副标题压在渐变上的问题（移除 fade 层 + textLength 限宽）。

### 2026-11-24 第五十轮：P3 安装包 + P4 决策文档 + 全量回归

- **安装包**：新 `scripts/build-installer.mjs` + `npm run installer` → `dist/墨炉-Setup-v1.0.0.cmd`。单文件自解压：载荷 ZIP 以 base64 追加在 `#__PAYLOAD__#` 标记后，双击由同文件 PowerShell 段解析解压到 `%LOCALAPPDATA%\Minglu`，创建桌面/开始菜单快捷方式，检查 Node 24+，覆盖升级保留 `data`。零工具链，不需要管理员权限。
- **文档**：新 `docs/PACKAGING.md`（三种发布形态对比、构建命令、安装/卸载/升级行为、为什么不做 MSI、验证清单）；新 `docs/P4-DECISIONS.md`（番茄 sidecar 四方案、DESIGN §3 记忆写入时点、插件/MCP 开放，均给出建议与需拍板点）。两份文档都打进便携包与安装器。
- **回归**：新 `/c/tmp/p_all.mjs` 17 组断言（健康/模板/技法、作者偏好默认值、素材灵感卡、圣经分卷规则主题声线、大纲审计+mustRegex、写作+技法+溯源+告警、多稿文风方差、审校引文第三票修复、定稿提交账本 stale、批注注入、批量重审+回收站+重开、双模型 A/B、主题池、溯源+合规+AI 声明+自定义词、封面+扫榜、导出+成本+看板+系统、清理）→ **17/17 PASS**。
- **产物**：便携 ZIP 与安装器均 70 文件 / 0.40 MB，含 `cover.mjs`、`ranking.mjs`、`longrun-bench.mjs` 与两份新文档；主服务重启后健康、12 章数据未动、错误日志为空。

### 2026-11-24 第五十一轮：P4 决策落地（不做侧车 / 改文档 / 只读 MCP）

- **P4-1A 不做番茄 sidecar**：保持"导出发布包 + 手动上传"。在 `docs/P4-DECISIONS.md` 记录理由（无官方 API、页面改版即失效、Cookie 敏感），并写明将来若做只做"填表+人工点保存"的半自动草稿。
- **P4-2A 修文档**：`DESIGN.md` §3 原写"记忆只在 approved 时写入"，与实现（审校后预登记、定稿 force 重算）不符。改为三段式说明：审校后预登记供下一章续写 → 定稿覆盖重算并生成 `chapterCommit` → 草稿阶段不写记忆、改稿即 `memoryStale/commitStale`。"不污染设定库"约束仍成立。
- **P4-3B 只读 MCP**：新 `server/mcp.mjs`。
  - 端点 `POST /mcp`（JSON-RPC 2.0 over HTTP，协议 `2025-06-18`），`GET /mcp` 返回状态。
  - 8 个只读工具：`list_projects` / `get_project` / `get_chapter` / `get_memory` / `get_chapter_commits` / `search_memory` / `list_techniques` / `list_theme_pool`；无任何写入/生成/删除工具。
  - 安全：默认关闭（`config.mcpReadonly.enabled`）、仅本机、24 字节 Bearer token、轮换即失效、未知工具/方法拒绝、审计保留 200 条。
  - API：`GET /api/mcp/status|audit`、`POST /api/mcp/enable|reveal-token|rotate-token`；设置页新增「只读 MCP」卡片（开关、令牌显示/复制/轮换、工具清单、审计折叠）。
- **验收**：MCP 测试 11 项全 PASS——默认关闭、未开启 403、开启生成令牌、错令牌 401、initialize/tools/list（8 工具）、8 工具逐个调用、写类工具与未知方法拒绝、审计记录、轮换后旧令牌失效、关闭后立即 403、GET 状态。浏览器验收设置卡片：默认"未启用"、开启后变"已启用"、令牌默认掩码 11 字符、点「显示」得完整 48 字符、工具清单可见。

### 2026-11-24 第五十二轮：外观主题与自定义背景

- **CSS 变量化**：把 `app.css` 里 32 处硬编码色（`#fffdf8`/`#fbf8f1`/`#f7f2e8`/`#f4e9e2`/`#efe9dc` 等）抽成 `--surface/--surface-2a/--surface-2b/--surface-3/--surface-4/--hover/--selected/--band/--glow-1/--glow-2`；焦点框、hover 边框、选中态、hero 光晕、进度条、拖拽区全部改用 `var(--accent*)` 与 `var(--ink-4)`，不再残留朱砂色。
- **6 套主题**：`data-theme` 属性切换，每套只重定义变量。经典（纸墨/夜墨）+ 古风（青竹/天青/朱砂/月白）。深色主题单独修正按钮、输入框、弹窗、滚动条、选中态、`craft-card`、`rail`、`topbar`。
- **对比度**：脚本核对 6 套主题，正文/卡底 13.5–16.9、ink2 8.2–9.2、ink3 3.5–4.7、accent 4.0–7.1，全部达 WCAG AA。
- **自定义背景**：新 `web/js/appearance.js`（`applyTheme`/`applyBackground`/`readImageFile`：canvas 压到 2400px、超 3.2MB 降质、超 4.2MB 拒绝）；`body.has-bg` 铺图，`.view` 透明让图透出，卡片改 88% 半透明 + 毛玻璃；可切换 cover/contain 与加深蒙层；`color-mix` 都带纯色降级。
- **外观面板**：新 `web/js/appearance-panel.js` + 顶栏「外观」按钮；色卡分组展示（经典/古风）、即时预览、背景上传/拍照/移除/蒙层/裁切、保存到 localStorage。
- **验收**：浏览器逐套切换，`--accent/--paper/--ink` 6 套全部正确（纸墨 `#b0442c`、青竹 `#4a7c59`、天青 `#3f6f82`、朱砂 `#a63b28`、月白 `#4a5580`、夜墨 `#c9613f`）；程序生成水墨山峦注入 `minglu.bg` 后 `has-bg`/`bg-dim` 生效、`--custom-bg` 注入、卡片保持可读；夜墨+背景组合卡片深底 88%、文字浅色；测试数据已清空恢复默认。

### 2026-11-25 第五十三轮：动效系统 + 链条体检

- **动效**（性能优先，只动 transform/opacity）：
  - 导航指示器：`.nav-indicator` 绝对定位 + `translate3d` 滑动，`--ease-spring` 回弹；活动图标 `nav-icon-pop` 轻弹。
  - 任务徽标：数字变化才播 `badge-pop`（scale 1→1.35→1）+ `badge-ring` 光环扩散；用 `animationend` 清理 class 防重播。
  - 抽屉：`right` 定位改 `translate3d(100%)`→`0`，走 `--ease-ios`。
  - 任务卡片：`job.enter` 从右侧滑入，仅首次出现的任务播放（`renderJobs.seen` Set 记录）。
  - 进度面板：出现时上浮 `gp-panel-in`。
  - 全局 `prefers-reduced-motion` 降级为瞬时。
- **关键坑**：指示器最初用 `requestAnimationFrame` 定位，浏览器后台/无头环境会暂停 rAF 导致永不定位。改为同步 `place()` + 120ms 兜底定时器。
- **链条体检**：新 `server/chain.mjs`
  - `outlineFingerprint`（取影响正文的字段）+ `volumeFingerprint` + `bibleFingerprint`。
  - `auditChain(project, memory, chapters, {currentSettingsHash})` 检测五关：设定→圣经、圣经→分卷、分卷→大纲（`outline.volHash`）、大纲→正文（`outlineHashAtWrite`）、正文→记忆（`summary.textHash`）。
  - `applyOutline` 写入 `outline.volHash`；`saveChapterText` 写入 `outlineHashAtWrite`；`GET /projects/:id/chain`。
  - 前端：顶栏下方常驻 `#chain-bar`（独立于 `.view`，不随视图重建），断裂时显示 `链条断了 N 处` + 可点关卡按钮；点击跳转对应页并给目标加 `.field-alert`（闪红边 3 次）+ `.chain-tip` 气泡说明。
- **修复的误报**：
  - 摘要 `textHash` 用 `sha256`，体检里误用 `shortHash` → 3 章全量误报，已统一算法。
  - 连续性「提前登场」判定 `first >= n` 应为 `first > n`（本章就是首次出场是正常的）。
  - 临时路人（掌柜/伙计/律师/主持/场务/递信封的人…）不再要求登记人物卡；`normalizeCastName` 去掉名字括注（`沈砚秋（消息/隔空施压）`→`沈砚秋`）。
- **验收**：五关单测全部正确识别（正常/设定改/圣经改/卷改/大纲改后正文没跟）；真实数据从「3 章记忆过期」误报修正为「链条完整」；改卷目标后精准报「14 章大纲仍基于旧卷目标」（只报该卷，不误伤其他 46 章）；浏览器验证横幅、跳转、闪红边框、气泡提示；连续切 10 次导航 0 长任务。
