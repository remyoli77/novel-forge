# 发布文案

开源上传时可以直接取用。三处常用：仓库简介（About）、首发介绍（Release / 社区帖子）、话题标签。

---

## 一、仓库 About（一句话，GitHub 限 350 字符内）

**中文（推荐）**

```
本地运行的长篇小说创作工作台：分层生成、规则账本、按章人物状态、审校引文核验、提交账本。零依赖 Node + 原生前端。
```

**English（国际项目可用）**

```
Local-first long-form novel writing workbench. Layered pipeline, numeric rule ledger, per-chapter character state, quote-verified review, immutable commit ledger. Zero-dependency Node + vanilla frontend.
```

**短版（限 80 字符时）**

```
把长篇小说拆成可审计、可回滚的工程流水线。零依赖，本地优先。
```

---

## 二、首发介绍（Release / v1.0）

### 标题

```
墨炉 Novel Forge v1.0 首发：把"写长篇"拆成可审计的流水线
```

### 正文

```markdown
## 这是什么

一个跑在本机的长篇小说创作工作台。不是"一键生成小说"，而是把几十万字的连载拆成
**全书构思 → 分卷规划 → 章节大纲 → 正文生成 → 审校修订 → 记忆登记** 六层流水线，
把最容易写崩的东西做成可校验的硬约束。

## 为什么做这个

用 AI 写一章不难，难的是写到 100 章还不崩。实际会遇到的崩法：

- 人物前后不像同一个人
- 世界规则自相矛盾（前一章说折寿一年，这一章变成三年）
- 情节换皮重复
- 伏笔埋了忘收
- 改了前文，后面全乱

这些问题的共同点是：**模型只看到最近几章，而系统没有账本**。

## 怎么解决

不是靠"更长的提示词"，是靠四道闸门：

1. **写前硬门禁**：规则系统数值化成账本（岁数/部位/数量），写之前先算一遍，
   对不上就不调模型，可以自动按账本重建大纲。
2. **写后确定性检查**：字数、AI 腔、句长分布、正则硬契约、死人出场、未登记角色
   —— 不花 token 就能发现的问题先拦掉。
3. **审校引文核验**：模型报告的问题必须能在正文里逐字找到，编造的引文不进自动修复。
4. **提交账本**：定稿后生成不可变 hash 快照（正文/审校/大纲/摘要/事实/规则状态），
   正文一改就标「偏离定稿提交」。

加上**按章时点重建人物状态**（写第 N 章只看到第 N 章之前的事实，不泄漏未来），
以及**上下文按预算拼装并完全透明**（能看到每块占多少 token、哪些被裁掉）。

## 主要能力

- **分层生成**：L0 圣经 → L1 分卷 → L2 beat sheet → L3 正文 → L4 审校
- **新建长篇**：先定题材/文风/视角/平台/章数，再抽 3 个主题候选，最后确认书名与设定；基础设定变更会标记候选过期
- **命名基因库**：一次 3 个候选，动态 500 条上限；从公开榜单提炼命名模式，不照抄源书名
- **模板搭配**：11 题材包 × 6 文风包 × 4 视角 × 5 平台腔调 × 8 角色原型，自由叠加
- **主题与人物**：主题卡（问题/谎言/真相/反题/代价/母题）、人物声线卡、对话盲测
- **写作**：流式生成、续写、局部重写、多稿选优、真双模型 A/B、批量连写
- **审校**：双审 + 分歧第三票、全量问题清单、一次性修复、带原问题复评、回滚门禁、读者视角模拟
- **记忆**：六类记忆、矛盾审计、承诺账本、长书压缩记忆
- **质量**：质量看板、版本 diff、盲评、黄金基线回归、Trace 调试面板
- **素材**：参考拆书 2.0（结构量化+证据锚点）、灵感卡库、引用追踪
- **交付**：六平台发布包、EPUB/DOCX、封面生成、平台合规体检
- **外观**：6 套主题（含 4 套古风）、自定义背景图

## 技术选择

- **零依赖**：只用 Node.js 内置模块（`node:http` / `node:sqlite` / `node:crypto`），
  不需要 `npm install`，不用打包工具
- **本地优先**：只监听 `127.0.0.1`，数据存本机 SQLite，不上传云端
- **无构建步骤**：前端是原生 ES Module，改完刷新就生效

**为什么不用框架**：这个项目的瓶颈在"上下文怎么拼、一致性怎么保"，不在 Web 框架。
零依赖让部署变成"有 Node 就能跑"。

## 快速开始

```bash
git clone <repo-url>
cd novel-forge
node server/index.mjs     # http://127.0.0.1:4477
```

需要 Node.js 24+。没有 API Key 也能跑（Mock 演练模式，正文是演示数据）。

## 已知限制（诚实说明）

- Mock 模式正文是句式拼接的演示数据，重复是预期的
- 系统能保证"账目清楚、引用可查、冲突可拦"，**不能保证每一章都好读**
- 平台规则会变，内置规则是快照
- 不自动上传平台（无官方 API，且涉及风控与条款风险）
- 单机单人，无多用户与协作
- Windows 优先（安装器/托盘是 Windows 脚本；服务本身跨平台）

## 许可

AGPL-3.0，永久开源、不闭源；个人免费，闭源/SaaS/嵌入商业产品需付费商业授权。
```

---

## 三、社区帖子（V2EX / 少数派 / 即刻 / Reddit）

> 帖子要比 Release 更口语、更短，先讲痛点再讲做法。

```markdown
用 AI 写小说，写一章很容易，写到 100 章基本必崩：人物变形、设定打架、情节换皮、伏笔忘收。

我做了个本地工作台叫墨炉，思路不是"把提示词写更长得"，而是给长篇创作加一套工程约束：

- 世界规则数值化成账本（岁数、部位、数量），写之前先算账，对不上直接拦，不让模型硬写
- 人物状态按章重建：写第 50 章时，模型只能看到第 50 章之前的位置/持有/关系/知情，不会提前知道后面的剧情
- 审校报告的问题必须能在正文里逐字找到，模型编的引文会被标"未核验"并且不进入自动修复
- 每章定稿生成不可变提交账本，改一个字就会标"偏离定稿提交"，提醒你重算记忆

另外还有：分层大纲、主题卡、人物声线盲测、多稿选优、双模型 A/B、质量看板、
版本 diff、六平台发布包、封面生成、平台合规体检，以及 6 套主题（含古风）。

技术上刻意反潮流：零依赖、无构建、原生 JS。只用 Node 内置模块，clone 下来 node server/index.mjs 就能跑。

AGPL-3.0，永久开源、不闭源；个人免费，闭源/SaaS/嵌入商业产品需付费商业授权。想听两类反馈：一是"你写长篇时最怕崩在哪里"，二是"哪条约束你觉得多余"——
我不想堆功能，只想把真正会崩的地方守住。
```

---

## 四、话题标签

```
#小说创作 #AI写作 #长篇小说 #写作工具 #开源 #Node.js #本地优先 #Agent
#novelwriting #AIwriting #opensource #local-first
```

---

## 五、一句话电梯陈述（备用）

- 给写作者：**它不替你写，它帮你记住你写过什么。**
- 给工程师：**把长篇创作里的状态管理、账本一致性和可审计性做成了产品。**
- 给怀疑者：**它不是 AI 检测器的对手，也不是替代作者的机器，是让 AI 输出可被追责的工作台。**

---

## 六、2026-12-21 更新：公开状态、演示素材与社区发布清单

**已上线入口（社区帖可直接引用）**

- GitHub：<https://github.com/remyoli77/novel-forge>（已公开，AGPL-3.0；欢迎 Issue / PR）
- 在线项目介绍页（交互式截图巡览）：<https://remyoli77.github.io/novel-forge/>
- Release v1.0.0（Windows 安装器 / 便携版 / macOS 包 / SHA256SUMS）：<https://github.com/remyoli77/novel-forge/releases/tag/v1.0.0>
- 20 秒演示 GIF（适合帖子/README 首图）：`docs/demo-walkthrough.gif`（8 张实机界面采样，约 4 MB）；10 张高清截图在 `docs/screenshots/`
- 真实模型评估方法：[`docs/REAL_MODEL_EVAL.md`](./REAL_MODEL_EVAL.md)；失败案例库：[`docs/FAILURE_CASES.md`](./FAILURE_CASES.md)

**社区发布清单（发布前逐项打勾）**

1. 在自己的社区账号首发（不要在未确认前让第三方代发）：建议顺序 V2EX「分享创造」→ 少数派 / 掘金 / 即刻 → GitHub README 已就绪 → 中文播客/微信群；国际社区可选 Reddit r/LocalLLaMA、Hacker News Show HN（用英文短版）。
2. 帖子配图顺序：20 秒 GIF > 07-studio 主图 > 03-write 三栏写作 > 10-themes 夜墨主题；图片直链用 GitHub raw 或 Pages 地址（Pages 稳定：`https://remyoli77.github.io/novel-forge/screenshots/07-studio.png`、`.../demo-walkthrough.gif`）。
3. 用“痛点→做法→证据→诚实边界→邀请反馈”的结构；不写“一键生成整本小说”“替代作者”等夸大表述；明确 **Mock 正文只用于流程演练**、**单机单人**、**真实模型需自备 Key**。
4. 首帖发布后 24–72 小时内集中回帖：把重复问题（安装失败/模型接入/Mock 与真实差异）沉淀进 README FAQ 或 Issue 模板；bug 进 Issue，失败案例进 `docs/FAILURE_CASES.md`。
5. 不建议刷榜/互 star；以真实使用反馈与可复现的对比数据为目标。

**英文短版（Reddit / HN Show HN）**

```text
Show HN: Novel Forge – a local-first long-form novel writing agent (zero deps, Node 24)

Writing one AI chapter is easy. Writing 100 coherent chapters is not: the model forgets
earlier setup, reuses locked items, resurrects dead characters, and rewrites often make
drafts worse.

Novel Forge is a local-first workbench that treats long-form fiction as an auditable
pipeline: layered outline -> chapter beats -> prose -> dual review -> memory ledger.
Deterministic checks (0-token rule/state/prop/fact ledgers, per-chapter character state,
quote-verified review, append-only version/commit ledger) gate the LLM instead of trusting
its memory. A project-aware writing assistant runs diagnostics, outlines, repairs and
job-queued long actions with visible progress and auto-continuation.

No npm dependencies, no build step, no cloud account; SQLite + vanilla JS + Node 24.
Zero-key trial example book included; AGPL-3.0 + commercial dual license.
Site: https://remyoli77.github.io/novel-forge/  Repo: https://github.com/remyoli77/novel-forge
Feedback welcome: what breaks first when you push it past chapter 30?
```

