# 墨炉 Novel Forge · 系统设计稿（Agent 交接版）

> **读者**：接手的 AI Agent / 开发者。本文只回答四件事：**它是什么、数据怎么流、改哪里、不能破什么**。
> 产品叙事与取舍理由在 `DESIGN.md`；本文是**契约层**，冲突时以代码为准（已知偏差见 §12）。
>
> 当前版本：v1.2 ｜ 代码量：`server/` 14 个模块 ≈ 200KB ｜ 形态：本地 Web 工作台 ｜ 存储：SQLite（`node:sqlite`）

---

## 0. 事实基线（先对齐，别猜）

| 项 | 值 |
|---|---|
| 入口 | `node server/index.mjs` → `http://127.0.0.1:4477` |
| 数据库 | `data/novel-forge.db`（WAL 模式，可用 `NOVEL_DB` 覆盖） |
| 默认模型 | `provider: "mock"` —— **无需 Key 即可跑通全链路**，mock 与真实接口共用同一输出契约 |
| 前端 | `web/` 原生 ES 模块，无构建步骤；七个工作区视图 |
| 自检 | `node scripts/smoke.mjs`（端到端，结束自动清理）｜ `node scripts/seed-demo.mjs`（演示数据） |
| 依赖 | 0 个 npm 包（仅 Node 内置模块） |

---

## 1. 六条不变量（改任何代码前先读）

违反任意一条，长篇就会在第 20 章之后崩。这不是风格建议，是系统设计的承重墙。

| ID | 不变量 | 落地位置 | 违反后果 |
|---|---|---|---|
| **INV-1** | **记忆只有一条写入路径**：`applyChronicle(memory, data, chapter)`。任何正文编辑、重写、回滚都**不得**直接改 `memory.canon/characters/timeline/foreshadows/summaries`。 | `memory.mjs:applyChronicle`，唯一调用方 `agents.chronicleChapter` | 草稿污染设定库 → 错误被后续所有章节继承 |
| **INV-2** | **落盘先行**：每个 Job Step 结束先写库，再推进下一步；流式生成每 `streamCheckpointChars`（默认 200）字落一次 checkpoint。 | `pipeline.mjs:JobRunner` | 断电/刷新后无法断点续写，重跑烧钱 |
| **INV-3** | **上下文有硬预算**：`assembleContext` 输出 token ≤ `contextWindow × contextBudgetRatio`（默认 64000×0.55）。超出时按优先级裁，不是截断字符串。 | `memory.mjs:assembleContext` | 提示词溢出、正文预算被挤占、成本失控 |
| **INV-4** | **已定稿不静默重写**：`approved` 章节的任何重写必须显式确认并生成新版本；`restoreVersion` 后必须标记下游 `stale`。 | `index.mjs` 写接口 / `agents.restoreVersion` | 作者劳动被覆盖 |
| **INV-5** | **版本 append-only**：`chapter.versions` 只追加，`v` 单调递增，含 `source`（`draft/continue/manual/review/approved/import`）。回滚 = 新增版本指向旧文本，不是删除。 | `agents.addVersion` | 丢失历史、diff 失真 |
| **INV-6** | **Mock 与真实接口同契约**：`mockJSON(task, ctx)` 的每个 task 必须返回与 `prompts.mjs` 声明一致的字段。 | `mock.mjs` ↔ `prompts.mjs` | 无 Key 演示跑不通，或掩盖真实字段缺失 |

---

## 2. 分层全景

```
┌──────────────────────────────────────────────────────────────────────┐
│ 交互层  web/  (构思 · 大纲 · 写作 · 设定库 · 时间线 · 素材 · 评估)        │
│         七个工作区 + 右侧上下文透视线索 + 任务抽屉                      │
└───────────────────────────┬──────────────────────────────────────────┘
                            │ fetch / SSE(/api/events)
┌───────────────────────────▼──────────────────────────────────────────┐
│ 接口层  server/index.mjs                                             │
│         手写路由（路径段 a/b/c/d/e 匹配）+ SSE Hub + 静态资源          │
└───────────────────────────┬──────────────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────────────┐
│ 编排层  server/pipeline.mjs                                          │
│         JobRunner：单活动任务队列 / Step 落盘 / 暂停·取消·恢复          │
│         step 类型：bible · volumes · outline · write · review ·       │
│                    chronicle · drift · custom                        │
└──────┬─────────────────────────────┬──────────────────────────────────┘
       │                             │
┌──────▼──────────────┐   ┌──────────▼─────────────────────────────────┐
│ 决策层 server/agents │   │ 记忆层 server/memory.mjs                   │
│ Architect / Outliner │   │ assembleContext：预算内拼装（结构化→近邻→检索）│
│ Writer / Critic      │   │ applyChronicle：唯一写入                  │
│ Adversary / Reviser  │   │ impactAnalysis：改前文的影响面             │
│ Chronicler           │   │ search：中文 2-gram BM25                   │
└──────┬───────────────┘   └──────────┬─────────────────────────────────┘
       │                              │
┌──────▼──────────────────────────────▼─────────────────────────────────┐
│ 能力层  llm.mjs(角色路由/流式/重试/计费) · prompts.mjs(提示词契约)      │
│         templates.mjs(题材×文风×视角×平台×原型) · models.mjs(预设)     │
│         checks.mjs(确定性检查) · eval.mjs(评分/回归/成本)              │
│         importer.mjs(切章) · export.mjs+zip.mjs(EPUB/DOCX)            │
└───────────────────────────┬──────────────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────────────┐
│ 数据层  server/store.mjs → SQLite（WAL，事务写，索引列冗余）           │
│         meta · config · projects · chapters · memories · materials     │
│         · jobs · evals                                                │
└──────────────────────────────────────────────────────────────────────┘
```

**分层纪律**：上层可以调用下层，**下层不得反向依赖**。`agents` 不认识 HTTP，`index` 不写提示词，`store` 不含业务判断。

---

## 3. 端到端主链路（谁在什么时候落盘）

```mermaid
flowchart TD
  A[premise 一句话] --> B[directions 方向卡 ×3]
  B -->|用户选定| C[bible 全书圣经]
  C -->|G1 人工确认| D[volumes 分卷规划]
  D -->|G2 人工确认| E[outline 章节分镜]
  E --> F[write 正文 · SSE 流式]
  F --> G[review 双审校]
  G -->|autoReview| H{综合分 ≥ 阈值?}
  H -->|否| I[rewrite 局部重写 / 人工修改]
  H -->|是| J{作者定稿?}
  I --> G
  J -->|G3 定稿| K[approve → 强制 chronicle]
  J -->|不定稿| F
  K --> L[chronicle 摘要/状态/时间线/伏笔]
  L --> M[drift 主线贴合检测]
  M --> N[下一章 outline]
  N --> E
```

| 步骤 | 产物 | 状态迁移 | 备注 |
|---|---|---|---|
| `directions` | 3 张方向卡（6 类可选） | project: `new` | 换一批会换处境/地点/代价/钩子，不只换措辞 |
| `bible` | `project.bible` + `bibleHash` | `new → bible` | **换方向 = 重写整本圣经** |
| `volumes` | `project.volumes[]` + `volumesBibleHash` | `bible → outlined` | 记下当时的 `bibleHash`，便于判过期 |
| `outline` | `chapter.outline`（3–6 beat） | `planned` | 注入近 20 章桥段指纹作黑名单 |
| `write` | `chapter.text` + 新版本 | `planned → drafting → drafted` | 流式；每 200 字 checkpoint |
| `review` | `chapter.review{scores,issues,verdict}` | `drafted → reviewing → drafted` | 主审 + 对抗审并行，程序合并 |
| `rewrite` | 选段替换 | `drafted` | 只改 issue 涉及的段落 |
| `approve` | 新版本 `source: approved` | `drafted → approved` | **强制重算本章记忆** |
| `chronicle` | `memory` 六类增量 | — | 唯一记忆写入口 |
| `drift` | 主线贴合分 0–5 | — | <3 告警 |

---

## 4. 模块契约（13 个文件，改代码先看这张表）

| 文件 | 职责 | 关键导出 | 依赖 | **不得** |
|---|---|---|---|---|
| `util.mjs` | 基础工具 | `estimateTokens` `countWords` `extractJSON` `grams` `truncate` `hash` `SSEHub` | 无 | 引入业务概念 |
| `store.mjs` | SQLite 持久化 + 迁移 + 项目包 | `getProject/saveProject` `getChapter/saveChapter` `getMemory/saveMemory` `getJobs/saveJobs` `exportBundle/importBundle` `dbStats/vacuum/backupTo` `settingsFingerprint` `bibleSettingsStale` | `node:sqlite` | 写业务规则、调 LLM |
| `models.mjs` | 服务商预设 + 角色定义 | `PROVIDER_PRESETS` `ROLE_LIST` `presetModels` `allKnownModels` | 无 | 硬编码 Key |
| `llm.mjs` | 模型网关 | `chat` `chatJSON` `ping` `addUsage` | `store.getConfig` `mock` | 业务逻辑、提示词 |
| `prompts.mjs` | **全部提示词与输出契约** | `directionsMessages` `bibleMessages` `volumesMessages` `outlineMessages` `writeMessages` `continueMessages` `reviewMessages` `rewriteMessages` `chronicleMessages` `driftMessages` `adversaryMessages` `characterExtractMessages` `bibleFromTextMessages` | 无 | 读库、发请求 |
| `templates.mjs` | 模板包与冲突解析 | `GENRES` `STYLES` `POVS` `TENSES` `PLATFORMS` `ARCHETYPES` `composeTemplate` | 无 | 按项目分支 |
| `agents.mjs` | 七类 Agent（纯函数式） | `generateDirections/Bible/Volumes/Outline` `writeChapter` `continueChapter` `reviewChapter` `rewriteSelection` `chronicleChapter` `extractCharacters` `driftCheck` `addVersion/restoreVersion/ensureChapterMeta` | `llm` `prompts` `memory` `store` | 直接处理 HTTP |
| `memory.mjs` | 记忆与检索 | `assembleContext` `applyChronicle` `impactAnalysis` `search` `bibleBlock` `volumeBlock` `outlineBlock` `characterCard` | `store` `templates` `util` | 调 LLM（纯组装） |
| `pipeline.mjs` | 任务编排 | `JobRunner`（`create/pause/resume/cancel/list`）`buildBootstrapSteps` `buildOutlineSteps` `buildChapterSteps` `buildBatchWriteSteps` | `agents` `store` | 直接操作 DOM/HTTP |
| `checks.mjs` | 确定性检查 | `runChecks` `textMetrics` `compositeScore` | `util` | 调 LLM |
| `eval.mjs` | 评估与回归 | `evaluateLocally` `addCase` `listCases` `removeCase` `runRegression` `costReport` | `agents` `checks` `store` | — |
| `importer.mjs` | 导入切章 | `normalizeText` `splitChapters` `guessTitle` `guessPremise` `mergeCharacters` `guessNames` | `util` | 写正文内容 |
| `export.mjs` + `zip.mjs` | 导出 | `buildEpub` `buildDocx` `buildMarkdown` `buildPlain` `bookStats` / `makeZip` | `util` | 改项目状态 |
| `mock.mjs` | 无 Key 演练 | `mockProse` `mockJSON` `streamText` | `util` | 变成"假数据兜底"掩盖真实失败 |
| `index.mjs` | 路由 + SSE + 静态 | `handle(req,res,url)` | 以上全部 | 内嵌业务算法 |

---

## 5. 数据模型

### 5.1 SQLite 表（7 张 + meta）

```sql
meta(key PK, value)
config(id=1 PK, data JSON)

projects(
  id PK, title, genre, status,
  words, chapter_count, approved_count,          -- 冗余：列表页不解析正文
  created_at, updated_at,
  data JSON                                       -- 完整项目对象
)

chapters(
  project_id, n,                                  -- 复合主键
  title, status, word_count,
  version_count, flag_count, purpose, has_outline, -- 冗余索引列
  updated_at,
  data JSON                                       -- 正文 + versions + outline + review
)

memories(project_id PK, data JSON)
materials(project_id, id, created_at, data JSON)
jobs(project_id, id, status, created_at, updated_at, data JSON)
evals(project_id PK, data JSON)
```

> **设计要点**：所有业务对象以 JSON blob 存储，但把**列表页需要的字段冗余成索引列**。新增字段只改 blob，不改表结构；只有"要按它查询/排序"才加列。

### 5.2 项目对象（`projects.data`）

```js
{
  id, title, premise, source,               // source: original | import
  genre, styles[], pov, tense, platform, archetypes[],
  lengthPlan: { targetChapters, wordsPerChapter, volumes },
  bible, bibleHash, bibleUpdatedAt,         // hash 用于判断下游是否过期
  volumes[], volumesBibleHash,
  chapters[],                               // 章节元数据（正文在 chapters 表）
  status,                                   // new | bible | outlined | writing | done
  stats: { words, cost, calls, chapters, approved },
  settings: { autoReview, reviewThreshold, lockOnApprove, streamCheckpointChars },
  materialTags[]
}
```

### 5.3 章节对象（`chapters.data`）

```js
{
  n, title, text, wordCount,
  outline: { title, purpose, cast[], mustInclude[], mustAvoid[],
             beats: [{ pov, place, time, goal, obstacle, turn, exitHook }] },
  status,                                   // planned…archived | failed
  versions: [{ v, at, source, note, text, words, scores?, issues? }],
  currentVersion,
  review: { scores{5维}, issues[], verdict, verdicts[] },
  flags: [],                                // 确定性检查告警
  fingerprint: [],                          // 桥段指纹（防重复）
  stale, staleReason, scores
}
```

### 5.4 记忆对象（`memories.data`）

```js
{
  canon:      [{ id, kind, title, body, tags[], anchors[], status }],
  characters: [{ id, name, role, desire, fear, secret, voice, traits[],
                relationships[], arc, state{ location, injury, items[], knows[] } }],
  locations:  [{ id, name, body, senses{ sound, smell, light } }],
  timeline:   [{ id, storyTime, chapter, event, cause, effect }],
  foreshadows:[{ id, clue, plantedCh, dueCh, status, paidCh }],
  summaries:  [{ n, summary, beatsDone[], cast[], stateDelta[], hook, words }],
  dependencies: { "12": ["char_xxx", "canon_yyy"] },   // 影响面分析依据
  revisions: []
}
```

**状态 vs 设定分离**：`characters[].state` 是可变状态（由 Chronicler 更新），其余字段是不变设定（人工维护为主）。这是"人物不失真"的结构保证。

---

## 6. HTTP 接口

> 手写路由：`/api/` 之后按 `/` 切段，依次匹配 `a/b/c/d/e`。统一返回 `{ ok: true, ... }` 或 `{ ok:false, error }`。

| 方法 | 路径 | 作用 | 关键副作用 |
|---|---|---|---|
| GET | `/api/health` `/api/ping` | 健康/连通性 | — |
| GET/PUT | `/api/config` | 读/写模型配置 | `apiKey` 脱敏为 `••••xxxx` |
| GET | `/api/models` | 预设/角色/模型清单 | — |
| GET | `/api/templates` | 模板包 + 方向角度 | — |
| GET/POST | `/api/projects` | 列表/新建 | 建 memories/jobs/evals 行 |
| GET/PATCH/DELETE | `/api/projects/:id` | 详情/改/删 | — |
| GET/POST | `/api/projects/:id/chapters` | 章节列表/新建 | — |
| GET/PATCH/DELETE | `/api/projects/:id/chapters/:n` | 读/改/删 | **正文变更 → 降级草稿 + 清评分** |
| POST | `.../chapters/:n/outline` | 生成分镜 | Job |
| POST | `.../chapters/:n/write` | 生成正文 | Job，SSE 推送 |
| POST | `.../chapters/:n/continue` | 续写 | Job |
| POST | `.../chapters/:n/review` | 双审校 | 写 `chapter.review` |
| POST | `.../chapters/:n/rewrite` | 局部重写 | 追加版本 |
| POST | `.../chapters/:n/chronicle` | 登记记忆 | **唯一记忆写入口之一** |
| POST | `.../chapters/:n/approve` | 定稿 | 新版本 + 强制 chronicle |
| GET/POST | `.../chapters/:n/versions` | 版本列表/回滚 | 追加新版本 + 下游 stale |
| POST | `.../directions` | 一句话 → 方向卡 | — |
| POST | `.../bible` / `.../bible/from-text` | 生成/反推圣经 | 写 hash |
| POST | `.../volumes` | 分卷 | 写 `volumesBibleHash` |
| GET/POST | `.../memory` | 读写记忆 | POST 为人工增删改 |
| POST | `.../impact` `.../impact/apply` | 影响面分析 / 处置 | `mark/recompute/cascade` |
| GET | `.../context?n=` | **上下文透视** | 返回 blocks + dropped + tokens |
| GET/POST/DELETE | `.../materials` | 素材库 | — |
| GET | `.../search?q=` | BM25 检索 | — |
| GET/POST | `.../jobs` | 任务列表/创建 | — |
| POST | `/api/jobs/:id/pause\|resume\|cancel` | 任务控制 | 落盘状态 |
| GET/POST/DELETE | `.../eval` `.../eval/cases` | 评估与用例 | — |
| POST | `.../eval/regression` | 回归 | 逐维对比 |
| GET | `.../cost` | 成本报表 | — |
| GET | `.../export?format=` | EPUB/DOCX/MD/TXT | 只读 |
| POST | `/api/import/preview\|text\|bundle\|archive` | 导入 | 章节标记 approved |
| GET | `/api/export/bundle/:id` `/api/export/all` | 项目包/迁移包 | 只读 |
| GET | `/api/events` | SSE（hello/ping/job/progress…） | — |

---

## 7. 上下文装配算法（最需要精确理解的一段）

`assembleContext({ project, memory, chapter, materials, config, extraInstruction })`

```
budget = contextWindow × contextBudgetRatio          // 64000 × 0.55 ≈ 35200
blocks = []

1. 文风与题材契约      priority 100   ← composeTemplate(project)
2. 全书圣经            priority  95   ← truncate(bible, 1400)
3. 当前卷              priority  90
4. 本章分镜            priority 100
5. 本章特别要求(user)  priority 100
6. 在场人物卡          priority  92   ← 大纲 cast + beat.pov 命中
7. 场景设定(感官三件套) priority  85   ← beat.place 命中
8. 活跃伏笔            priority  80   ← status=open 且 dueCh ∈ [n-2, n+20]
9. 关键设定            priority  75   ← canon 前 10 条
10. 前情摘要           priority  88   ← 最近 3 章
11. 相关素材/考据      priority  70   ← BM25 top-4（仅 material/canon）
12. 上一章结尾原文     priority  86   ← 末尾 700 字

裁剪：按 priority 降序装入，超预算时
  · priority ≥ 90 → 压缩到剩余空间（最低保留 20%）
  · 其余 → dropped[]（会暴露给作者）
注入：按「新鲜度递减」重排（不是按 priority）
输出：{ blocks[], dropped[], totalTokens, budget, text, template }
```

**三条隐含规则**：
1. **不是向量检索**：结构化必选 + 2-gram BM25 兜底。理由是长篇要的是"该不该知道"，不是"像不像"。
2. **人物卡可压缩不可丢弃**：priority ≥ 90 的块即使超预算也会被按比例压缩（最低 20%），因为人物失真比考据不足更致命。
3. **dropped 必须可见**：`/api/projects/:id/context?n=` 会把"这次没喂什么"一起返回，这是排障的唯一可靠入口。

---

## 8. 三个状态机

### 8.1 章节

```
planned ──write──► drafting ──done──► drafted ──review──► reviewing ──► drafted
   │                  │                  │                              │
   │                  └──cancel──► drafted（保留已写部分）                │
   │                                                                     │
   └────────────────────────── approve ◄──────────── 综合分 ≥ 阈值 ──────┘
                                  │
                                  ▼
                              approved ──改正文──► drafted（降级 + 清评分）
                                  │
                              archived
任意状态 ──error──► failed（保留 checkpoint，可从此处重试）
```

### 8.2 作业（JobRunner）

```
queued ──► running ──► done
   │          │ ├──► paused ──resume──► running
   │          │ ├──► cancelled（保留已完成 step 产物）
   │          │ └──► failed（指数退避重试 2 次后）
   └── 服务重启 ──► interrupted（可 resume，跳过已完成 step）
```

- **单活动任务**：全局只有一个 `activeJobId`，其余排队。
- **Step 级幂等**：`attempt` 用落盘值，不用内存值；重试从失败 step 开始。
- **预算**：所有 LLM 调用经 `account()` 累加 `job.tokens / job.cost`。

### 8.3 版本

```
v1(draft) → v2(continue) → v3(manual) → v4(approved)
回滚 = append v5 { source:'restore', text: v2.text }
```

---

## 9. 扩展点（加功能改哪里）

| 想加什么 | 改哪里 | 注意 |
|---|---|---|
| 新 Agent 角色 | `prompts.mjs` 加 `xxxMessages()` → `agents.mjs` 加函数 → `pipeline.mjs` 加 step case → `models.mjs` 加 role | 输出必须是 `chatJSON` 可解析的对象；`mock.mjs` 同步加 task |
| 新题材/文风 | 只改 `templates.mjs` | 必须填 `pillars/pitfalls/tropes/tempo`，否则生成会退化 |
| 新确定性检查 | `checks.mjs:runChecks` 加一条 → 返回 `{type,severity,message}` | 不得调 LLM（成本） |
| 新导出格式 | `export.mjs` 加 `buildXxx` → `index.mjs` 路由分流 | 用 `zip.mjs`，保持零依赖 |
| 新评估维度 | `prompts.reviewMessages` 的 scores 结构 + `checks.compositeScore` 权重 | 前后端与回归用例三处同步 |
| 换存储 | 只动 `store.mjs` 导出签名 | 上层只认函数，不认 SQL |

---

## 10. 失败模式速查

| 现象 | 先查 | 常见根因 | 修法 |
|---|---|---|---|
| 正文流式不刷新 | 浏览器控制台 / SSE 日志 | 用 `requestAnimationFrame` 节流（后台标签页被暂停） | 改时间片节流直接推送 |
| 生成中"它不知道 X" | `GET /context?n=` | block 被 dropped / 人物不在 cast | 调 priority 或补大纲 cast |
| 人物前后不一致 | `memory.characters[].state` | Chronicler 未更新状态 | 检查 `applyChronicle` 是否命中 |
| 情节重复 | `chapter.fingerprint` | 指纹黑名单窗口太小 | 扩大近 N 章窗口 |
| 任务卡 running | `jobs` 表 `currentStep` | 服务重启未 boot-scan | `resumeInterrupted()` 已处理；手动 resume |
| JSON 解析失败 | `llm.chatJSON` 返回 raw | 模型输出了解释文字 | 已有"只输出 JSON"纠正重试；仍失败则降级模板 |
| 定稿后记忆没变 | `memory.summaries[n]` | 走了 `force=false` 且已有摘要 | approve 必须 `force=true` |
| 成本异常 | `cost` 报表 | 上下文预算过大 / 双审校未关 | 降 `contextBudgetRatio` 或关 `dualReview` |

---

## 11. 验收清单（接手后先跑这些）

```bash
node server/index.mjs                 # 起服务
node scripts/smoke.mjs                # 端到端：建项目→方向→圣经→分卷→大纲→写→审→定稿→记忆
node scripts/seed-demo.mjs            # 造演示数据，肉眼验收七个工作区
```

断言要点：

- [ ] 全链路在 `provider: "mock"` 下跑通，不需要 Key
- [ ] `GET /context?n=1` 返回 12 个块中的多数，且 `dropped` 有解释
- [ ] 改正文后 `status` 由 `approved → drafted`，`review` 清空
- [ ] 暂停后刷新页面，任务仍在，可 resume
- [ ] 导出的 EPUB/DOCX 能被阅读器打开（`zip.mjs` 的 CRC/deflate 正确）
- [ ] `dbStats()` 的章数/字数与文件一致

---

## 12. 已知限制与文档偏差

**文档与实现不一致（以代码为准）**：

1. `DESIGN.md §3` 写"记忆只在 approved 时写入"。**实现**：`chronicleChapter` 是唯一写入口，但批量生成流程会在 `review` 之后直接调 `chronicle`（未定稿也入记忆）。定稿时用 `force=true` 重算。**若要让旧规则成立**，需在 `pipeline.buildChapterSteps` 里把 `chronicle` 移到 approve 之后。

**已知限制（不是 bug，是边界）**：

- 单进程、单用户；无并发写锁、无账号体系
- Mock 正文是模板拼接，只验证流程，不代表文笔
- 未做混合向量检索（结构化 + BM25 覆盖当前量级）
- 未做多模型并行 PK（双审校可给两个角色配不同模型，但正文不并行对比）
- 未做卷级摘要二次压缩（长线信息损耗的主要来源）
- 导出为自写最小 ZIP，未处理字体嵌入/复杂排版

---

*本文与 `DESIGN.md`（产品与取舍）、`HANDOFF.md`（对外交接）、`README.md`（使用）构成四件套。改动系统后请同步更新 §4 模块契约与 §12 偏差。*
