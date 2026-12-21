<div align="center">

<h1>墨炉 · Novel Forge</h1>

<p><strong>本地优先 · 零依赖 · 可审计、可回滚、可干预的 AI 长篇小说创作工作台</strong></p>

<p>把「写一部几十万字的长篇」拆成结构化工程流水线：<strong>模型负责想象力，系统负责不跑偏。</strong></p>

<p><em>该项目旨在创造更多优秀的小说作品，故项目本身保留了许多人工干预场景，只为帮助作者更好地让 AI 辅助写作与激发灵感创作，而不是替代作者。</em></p>

<p>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-24%2B-4e6b47?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 24+"></a>
  <img src="https://img.shields.io/badge/Dependencies-0%20npm%20packages-b0442c?style=flat-square" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/Storage-node%3Asqlite%20(WAL)-3c5a66?style=flat-square" alt="node:sqlite">
  <img src="https://img.shields.io/badge/Regression-107%20Passed-4e6b47?style=flat-square" alt="107 Regression Tests">
  <img src="https://img.shields.io/badge/Trial-No%20API%20Key%20Required-a8762c?style=flat-square" alt="Zero-Key Trial">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-1d1b18?style=flat-square" alt="AGPL-3.0"></a>
</p>

<p>
  <a href="#-30-秒零门槛试用无需-api-key">快速试用</a> ·
  <a href="#-界面预览">界面预览</a> ·
  <a href="#-核心能力全景">核心能力</a> ·
  <a href="#-架构设计与实现原理">实现原理</a> ·
  <a href="#-模型接入与角色路由">模型接入</a> ·
  <a href="#-质量保障与测试体系">测试体系</a> ·
  <a href="./docs/index.html">项目介绍页 (HTML)</a> ·
  <a href="./README_FULL.md">完整功能手册</a>
</p>

<br />

<img src="./docs/screenshots/07-studio.png" alt="墨炉 Novel Forge · 对话开书与书稿助手" width="96%" />

<p><sub>墨炉「对话开书 & 书稿助手」主工作区 · 纸墨主题（截图来自随包内置零 Key 示例书《示例长篇》）</sub></p>

</div>

---

## 目录

- [为什么做「墨炉」？](#-为什么做墨炉)
- [20 秒看懂墨炉（演示 GIF）](#-20-秒看懂墨炉)
- [30 秒零门槛试用（无需 API Key）](#-30-秒零门槛试用无需-api-key)
- [界面预览](#-界面预览)
- [核心能力全景](#-核心能力全景)
- [架构设计与实现原理](#-架构设计与实现原理)
  - [一、分层架构与主链路](#一分层架构与主链路)
  - [二、六条工程不变量（承重墙）](#二六条工程不变量承重墙)
  - [三、八大核心子系统实现详解](#三八大核心子系统实现详解)
- [模型接入与角色路由](#-模型接入与角色路由)
- [目录结构与模块索引](#-目录结构与模块索引)
- [核心 API 速查](#-核心-api-速查)
- [质量保障与测试体系](#-质量保障与测试体系)
- [桌面启动器、打包与平台支持](#-桌面启动器打包与平台支持)
- [数据安全、隐私与已知边界](#-数据安全隐私与已知边界)
- [参与贡献与开源协议](#-参与贡献与开源协议)

---

## 🧭 为什么做「墨炉」？

直接用通用聊天窗口写长篇，通常在第 10–20 章就会崩：前文埋的伏笔忘了、已经锁起的道具凭空掏出来用、刚死的角色又走出来说话、改了一版把原本写得好的段落改毁、断网断电重跑白烧钱。

**墨炉不是「套壳提示词工具」，而是一套面向长篇连续性的本地创作工程系统：**

| 传统聊天窗口写长篇 | 墨炉 Novel Forge 的工程解法 |
| :--- | :--- |
| 上下文越堆越长，设定逐渐遗忘或超窗截断 | **上下文硬预算编排**：严格控制在 `contextWindow × 55%` 内，按优先级分级注入（圣经 → 规则账本 → 按章状态快照 → 近邻正文 → BM25 混合检索） |
| 数值、修为、道具、生死全靠模型“自觉记住” | **确定性规则账本 + 物证账本 + 事实账本**：0 token 程序校验，算错数字、错用锁起物件、死人复生在**写前/写后**直接拦截 |
| 角色经常“提前知道后面才发生的事” | **按章时点快照 `characterStateAt(name, n)` + 知识边界隔离**：写第 N 章只注入截至第 N 章已发生的事实与知情人列表 |
| AI 自己说“写得很好”，改稿越改越差 | **主审 + 对抗审 + 第三票裁决 + 引文逐字核验 + 自动闭环回滚**：代码掌握通过/定点修/重写判定权，回滚保留最好版本且版本链 append-only |
| 批量连写中途断网/重启前功尽弃 | **Step 落盘先行 + 每 200 字流式 Checkpoint + 暂停/取消/断点续跑**：任务状态持久化在 SQLite，服务重启后支持无缝恢复 |
| 数据和 API Key 托管在第三方云端 | **100% 本地优先 + 零依赖**：仅监听 `127.0.0.1`，SQLite（`node:sqlite` WAL）本地存储，密钥物理隔离在 `.local-secrets.json` |

---

## 🎬 20 秒看懂墨炉

<img src="./docs/demo-walkthrough.gif" alt="墨炉 20 秒界面演示：零 Key 试用 → 书稿助手诊断 → 写下一章任务进度 → 作品库与阅读器" width="96%" />

<p><sub>实机操作采样（8 张 1440×960 实机界面）：一键载入试用示例 → 书稿助手绑定当前作品并诊断 → 说「写下一章」看任务进度 → 自动落盘作品库 → 内置阅读器。不想装环境可直接看 <a href="https://remyoli77.github.io/novel-forge/">在线项目介绍页（交互式截图巡览）</a>。</sub></p>

- 想直接试：下载 [Release v1.0.0](https://github.com/remyoli77/novel-forge/releases/tag/v1.0.0)，或 `git clone` 后 `node server/index.mjs`（默认打开 `http://127.0.0.1:4477`，内置零 Key 试用示例）。
- 真实模型下的创作质量评估方法见 [`docs/REAL_MODEL_EVAL.md`](./docs/REAL_MODEL_EVAL.md)，已知失败案例与修复记录见 [`docs/FAILURE_CASES.md`](./docs/FAILURE_CASES.md)。

---

## 🚀 两种使用方式，任选其一（均支持零 Key 试用）

> **环境要求**：仅需 [Node.js 24+](https://nodejs.org/)。**无需 `npm install`，零第三方依赖**，不管选哪种方式都能开箱即用。

### 方式一：零依赖 · 源码直接运行（适合喜欢轻量 / 想看代码或二开）

```bash
# 1. 克隆仓库
git clone https://github.com/remyoli77/novel-forge.git
cd novel-forge

# 2. 直接启动（默认监听 http://127.0.0.1:4477）
node server/index.mjs
```

### 方式二：下载现成安装包 / 便携包（适合开箱即用）

如果你不想拉仓库、想双击直接安装或解压就跑，可从 [Release v1.0.0](https://github.com/remyoli77/novel-forge/releases/tag/v1.0.0)（或本地运行 `npm run package:win` / `npm run installer` / `npm run package:mac` 构建到 `dist/`）获取以下安装包：

| 平台与形态 | Release 资产（可直接下载） | 特点与安装方式 |
| :--- | :--- | :--- |
| **Windows 安装器** | [`minglu-windows-setup-v1.0.0.cmd`](https://github.com/remyoli77/novel-forge/releases/download/v1.0.0/minglu-windows-setup-v1.0.0.cmd) | 双击自解压安装到 `%LOCALAPPDATA%\Minglu`，自动创建桌面/开始菜单快捷方式；**升级覆盖不丢 `data/`**，无需管理员权限 |
| **Windows 便携版** | [`minglu-windows-portable-v1.0.0.zip`](https://github.com/remyoli77/novel-forge/releases/download/v1.0.0/minglu-windows-portable-v1.0.0.zip) | 解压即用（U 盘 / 临时试用），双击 `启动墨炉.vbs` 启动独立应用窗口 |
| **macOS 安装包** | [`minglu-macos-v1.0.0.zip`](https://github.com/remyoli77/novel-forge/releases/download/v1.0.0/minglu-macos-v1.0.0.zip) | 解压后双击「安装到应用程序文件夹.command」安装到 `~/Applications/墨炉.app`，数据保存在 `~/Library/Application Support/Minglu` |
| **校验和** | [`SHA256SUMS.txt`](https://github.com/remyoli77/novel-forge/releases/download/v1.0.0/SHA256SUMS.txt) | 用于核对安装包完整性；所有安装包均已排除 `data/`、密钥与本机私人文件 |

> GitHub Release 上的资产使用 ASCII 兼容文件名 `minglu-*`（便于跨平台链接）；本地构建在 `dist/` 下生成的产物名为 `墨炉-*`，两者内容一致。

> **如何自己重新打包**：运行 `npm run package:win`、`npm run installer` 或 `npm run package:mac`（零外部打包工具链；macOS `.dmg` 需在 macOS 上运行 `npm run package:mac:dmg`）。详见 [`docs/PACKAGING.md`](./docs/PACKAGING.md)。

### 一键体验「零 Key 试用示例」

首次启动默认处于 **Mock 演练模式**，**不需要配置任何 API Key，不产生任何模型费用**：

1. 浏览器打开 [`http://127.0.0.1:4477`](http://127.0.0.1:4477)；
2. 点击页面上的 **「试用示例」**（首次弹窗、空状态、对话页横幅、作品库均有入口）；
3. 系统会秒级载入随包静态示例书 **`demo/seed-bundle.json`（《示例长篇》）**，内置完整全书圣经、规则卡、分卷、前 3 章大纲、2 章正文、双审校报告、人物/物证/伏笔记忆、素材、评估基线，并自动落盘到作品库；
4. 你可以零成本点击体验全部 **11 个工作区**、**6 套东方主题**、**上下文透视**、**版本 Diff**、**四格式导出** 与 **书稿助手流程**。

> **切换到真实创作**：点击左下角齿轮（模型设置）→ 选择你的服务商预设（OpenAI / DeepSeek / 通义千问 / 智谱 GLM / Kimi / 硅基流动 / OpenCode Go / CommandCode GOAT / Ollama 本地）并填入 API Key，即可开始真实长篇创作。

<details>
<summary><strong>更多启动方式（换端口 / 桌面独立窗口 / 跨平台脚本）</strong></summary>

- **指定端口**：`PORT=8080 node server/index.mjs`
- **Windows 桌面 App 窗口（无黑框 + 自动续跑）**：双击根目录 `启动墨炉.vbs` 或运行 `npm run desktop`
- **Windows 系统托盘 / 开机自启**：双击 `墨炉托盘.vbs` / `安装墨炉.vbs`
- **macOS**：`chmod +x 启动墨炉.command` 后双击
- **Linux**：`sh scripts/start.sh`
- **静态项目介绍页**：直接用浏览器打开 [`docs/index.html`](./docs/index.html)

</details>

---

## 🖼️ 界面预览

所有截图均由最新界面采集自随包零 Key 示例书《示例长篇》（1440×900 HiDPI），完整展示 **纸墨默认主题** 与 **夜墨深色主题**：

| 🗣️ 对话开书 & 书稿助手 | 📚 作品库（自动落盘与管理） |
| :---: | :---: |
| ![对话开书与书稿助手](./docs/screenshots/07-studio.png) | ![作品库](./docs/screenshots/08-library.png) |
| *一句话生成设定卡、实时流式进度卡、右侧全书诊断与冲突处置* | *写完自动落盘 Markdown + JSON，支持网盘同步目录与安全删除* |

| 📖 作品库内置阅读器 | 💡 构思 · 方向与全书圣经 |
| :---: | :---: |
| ![作品库阅读器](./docs/screenshots/09-reader.png) | ![构思与圣经](./docs/screenshots/01-concept.png) |
| *双栏分章目录 + 仿宣纸精排阅读视窗* | *一句话 → 3 方向 → 圣经 / 规则卡 / 主题卡 / 声线卡* |

| 🗂️ 分卷与章节分镜大纲 | ✍️ 三栏写作与双审校透视 |
| :---: | :---: |
| ![分卷与大纲](./docs/screenshots/02-outline.png) | ![写作与双审校](./docs/screenshots/03-write.png) |
| *双栏独立滚动、节拍卡编辑、批量重审与规则冲突一键重建* | *SSE 流式正文、局部重写、双审评分、审校规范与上下文透视* |

| 🧱 设定库（人物 / 物证 / 伏笔 / 承诺） | 📎 素材库、拆书与灵感卡 |
| :---: | :---: |
| ![设定库](./docs/screenshots/04-canon.png) | ![素材与拆书](./docs/screenshots/05-materials.png) |
| *按章人物状态卡、物证账本、关系网、伏笔三栏看板与影响面分析* | *参考拆书 2.0、灵感卡自动沉淀、44 条技法库、本机截图 OCR* |

| 📊 质量评估看板与成本账本 | 🌙 夜墨深色主题 & 6 套东方外观 |
| :---: | :---: |
| ![评估与成本](./docs/screenshots/06-eval.png) | ![夜墨主题与外观面板](./docs/screenshots/10-themes.png) |
| *五维评分趋势、版本 A/B 盲评校准、Token 与单章延迟/成本明细* | *纸墨 / 夜墨 / 青竹 / 天青 / 朱砂 / 月白 6 套主题 + 自定义毛玻璃壁纸* |

---

## ✨ 核心能力全景

墨炉围绕长篇小说完整生命周期设计了 **11 个工作区**，完整细节请参阅 [README_FULL.md](./README_FULL.md)：

### 1. 对话开书 & 书稿助手（`#studio`）
- **一句话开书**：输入“谁 + 处境 + 代价”，AI 直接给出可编辑设定卡（书名 / 一句话 / 题材 / 文风 / 视角 / 平台 / 篇幅 + 2–3 张方向卡），内置**防连环反问**机制，点「按这个设定开始生成」即进入流水线。
- **起名基因库 & 卡池自进化**：内置书名可读性硬门禁（拦截憋气长句、虚词堆砌与套路模板）与抓耳度评分，支持「跳过旧池现想」、「一键淘汰移出」与「采纳好书名正反馈回流」，越用越顺口。
- **书稿助手（绑定当前书）**：在当前作品上下文里说人话即可体检诊断、改设定/圣经、列大纲、写下一章、修低分章或自动处理暂停冲突；通过 **NDJSON 流式协议**实时推送 `plan → progress → ping → result`，长耗时动作自动 Job 化入队执行，且绝不绕过任何门禁。

### 2. 构思、规则系统与链条体检（`#concept` `#intro` `#outline`）
- **11 类题材包 × 6 种可叠加文风 × 8 种原型锚点 × 黄金三章护栏**。
- **规则卡（Rulebook）**：把世界观硬规则抽象为「公理 + 操作（含代价与 `effects`）+ 数值/文本状态 + 转机边界」，自动做孤儿状态与缺操作审计。
- **五道链条体检**：实时比对 `设定 → 圣经 → 分卷 → 大纲 → 正文 → 记忆` 的指纹 hash，上游一改立刻定位下游受影响区块，绝不静默覆盖正文。
- **简介与封面**：独立「简介」页生成全书大意、读者祝福、避雷说明、AI 使用声明，内置 **1200×1600 东方印章风 SVG 封面生成器**与 7 大平台合规体检。

### 3. 流式写作、双审校与自动闭环（`#write` `#reviewrules`）
- **三栏写作工作台**：SSE 流式出字、续写、划词局部重写、浏览器 TTS 零成本朗读、章节批注、版本历史与段落级并排 Diff、真双模型 A/B 盲评。
- **可配置审校规范（默认 16 条）**：10 条 0-token 确定性规则 + 6 条语义规则，支持开关与自定义规则。
- **双审校 + 第三票 + 引文核验**：主审与对抗审并行评审，维度分差 ≥ 1 或总分差 ≥ 0.8 自动触发第三票裁决；所有 issue 引文先逐字回查正文，未核验引文绝不进入自动修稿。
- **自动闭环（写 → 审 → 定点修/重写 → 再审）**：代码掌握 `accept / polish / rewrite` 判定权，复用复审省去重复双审，每轮保存最优快照，若改差则自动回滚至最佳版本并将差稿保留在版本历史中。

### 4. 长期记忆、拆书素材与多格式发布（`#canon` `#timeline` `#materials` `#eval` `#library`）
- **六维记忆账本**：人物卡（含声线卡与按章状态）、世界设定、地点卡、物证账本、人物关系、时间线、伏笔看板、承诺/代价账本。
- **拆书 2.0 & 灵感卡库**：支持公开 URL 或粘贴正文分块拆解（只存方法论分析、不存原文），自动沉淀 10 类灵感卡；写作时按关键词召回 Top 3，并记录「素材溯源」。
- **Windows 本机 OCR 截图收录**：Ctrl+V 粘贴或屏幕截取，调用本机 Windows OCR 识别文字入库，图片不离开本机。
- **多格式导出 & 作品库**：支持 **TXT / Markdown / DOCX / EPUB** 与 7 大平台发布 ZIP 包；写完自动落盘到可配置作品库目录（指向 OneDrive / 坚果云 / iCloud 即实现私有云同步）。
- **外观与墨韵流光特效**：6 套 WCAG AA 达标东方主题（纸墨 / 夜墨 / 青竹 / 天青 / 朱砂 / 月白）+ 自定义毛玻璃壁纸 + 零依赖 GPU 交互特效（水墨涟漪、纸面追光、朱印扫光、流光进度条）。

---

## 🏗️ 架构设计与实现原理

> 更深入的接口契约与数据表字段定义见 [`ARCHITECTURE.md`](./ARCHITECTURE.md) 与单页可视化结构图 [`architecture.html`](./architecture.html)。

### 一、分层架构与主链路

墨炉遵循严格的单向分层依赖：**上层可调用下层，下层绝不反向依赖上层**（`agents` 不感知 HTTP，`index` 不写提示词，`store` 不含业务逻辑）。

```mermaid
flowchart TB
    subgraph UI["交互层 · web/ (原生 ESM, 零构建)"]
        V["11 个工作区视图<br/>对话 · 作品库 · 构思 · 简介 · 大纲 · 写作 · 设定 · 时间线 · 素材 · 评估 · 审校规范"]
        FX["appearance.js (6 主题/壁纸) · fx.js (GPU 涟漪/追光) · progress.js"]
    end

    subgraph API["接口层 · server/index.mjs"]
        HTTP["手写轻量 REST 路由 · 仅绑定 127.0.0.1"]
        STREAM["SSE 事件总线 (/api/events) + NDJSON 书稿助手流 (/api/chat)"]
        MCP["只读 MCP 网关 (/mcp · Bearer Token · 审计日志)"]
    end

    subgraph ORCH["编排层 · server/pipeline.mjs & assistant.mjs"]
        AST["Assistant 白名单动作规划器<br/>诊断 · 参数修改 · 冲突自愈 · 长动作 Job 化"]
        JOB["JobRunner 单活动队列<br/>Step 落盘先行 · 200字 Checkpoint · 跨章预取 · 后台并发审校"]
    end

    subgraph CORE["决策与校验层 · server/agents.mjs 等"]
        AG["多角色 Agent 协作<br/>Architect · Outliner · Writer · Critic · Adversary · Chronicler"]
        GATE["0-Token 确定性门禁<br/>rulebook(规则账本) · checks(mustAvoid/AI腔/重复) · continuity(物证/知情) · verdict(裁决)"]
        MEM["记忆与检索层 · server/memory.mjs<br/>assembleContext 硬预算拼装 · characterStateAt 时点快照 · 混合 BM25 检索"]
    end

    subgraph DATA["能力与存储层"]
        LLM["llm.mjs + platforms-llm.mjs<br/>多服务商兼容路由 · 流式看门狗 · 指数退避重试 · Token/成本记账"]
        DB["store.mjs → node:sqlite (WAL)<br/>projects · chapters · chapter_commits · memories · jobs · naming_themes"]
        FS["本地文件系统<br/>.local-secrets.json (物理隔离密钥) · library/ (自动落盘) · export (DOCX/EPUB)"]
    end

    V & FX -->|fetch / EventSource / NDJSON| HTTP & STREAM
    HTTP & STREAM --> AST & JOB
    AST --> JOB & AG
    JOB --> AG & GATE
    AG --> MEM & GATE & LLM
    MEM & GATE & JOB --> DB
    LLM & DB --> FS
```

#### 单章端到端生产与质量闭环流程

```mermaid
flowchart LR
    A["章节大纲<br/>(beats / ruleOps / stateDelta)"] --> B{"写前硬门禁<br/>规则账本 + 物证 + 逻辑"}
    B -->|不通过| B1["按账本自动重建大纲<br/>(最多2次, 仍失败则暂停)"]
    B1 --> B
    B -->|通过| C["assembleContext<br/>55% 硬预算拼装"]
    C --> D["Writer SSE 流式写正文<br/>(每200字落盘 Checkpoint)"]
    D --> E["0-Token 确定性检查<br/>(mustAvoid/规则/AI腔/MinHash)"]
    E --> F["主审 + 对抗审并行<br/>(分歧≥阈值触发第三票)"]
    F --> G["引文逐字核验<br/>+ 16条审校规范汇总"]
    G --> H{"verdict 代码裁决"}
    H -->|accept| K["Chronicler 编年史抽取<br/>更新事实/物证/伏笔/承诺"]
    H -->|polish| I["repairFromReview 定点修稿<br/>(回归门禁 + 复用复审)"]
    H -->|rewrite| J["rewriteChapterFromScratch<br/>整章重写 (保留原稿版本)"]
    I --> H
    J --> E
    H -->|达上限/停滞| L["自动回滚至历史最佳快照<br/>暂停等待人工介入"]
    K --> M["chapter_commits 提交账本<br/>+ 作品库自动落盘"]
```

---

### 二、六条工程不变量（承重墙）

这是墨炉保证「长篇写到几十上百章不崩」的六条硬约束（详见 [`ARCHITECTURE.md`](./ARCHITECTURE.md)）：

| 编号 | 工程不变量 | 代码落地位置 | 解决什么问题 |
| :---: | :--- | :--- | :--- |
| **INV-1** | **记忆唯一写入口**：只有 `applyChronicle()` 允许写入人物状态、事实、时间线、伏笔与摘要 | `server/memory.mjs` ← `agents.chronicleChapter` | 杜绝未定稿草稿或中途编辑污染长期记忆 |
| **INV-2** | **落盘先行**：每个 Job Step 结束立即写库，流式正文每 200 字落一次 Checkpoint | `server/pipeline.mjs` | 断电、关窗、网络中断均可断点续跑，不白烧 Token |
| **INV-3** | **上下文硬预算**：组装上下文严格 ≤ `contextWindow × 0.55`，超限时按优先级裁剪模块而非粗暴截断文本 | `server/memory.mjs:assembleContext` | 防止提示词溢出挤占正文输出或造成费用失控 |
| **INV-4** | **已定稿不静默覆盖**：修改已定稿章节必须显式确认并留版本；回滚后自动标红下游 `stale` | `server/index.mjs` + `server/chain.mjs` | 保护作者人工编辑心血，防止上下游脱节 |
| **INV-5** | **版本链 Append-Only**：`chapter.versions` 只追加不删除，回滚 = 追加一条指向旧正文的新版本 | `server/agents.mjs:addVersion` | 任何一次生成、修复、重写、回滚都可随时 Diff 与恢复 |
| **INV-6** | **Mock 与真实接口同契约**：`mock.mjs` 返回与 `prompts.mjs` 完全一致的 JSON 结构 | `server/mock.mjs` ↔ `server/prompts.mjs` | 无 Key 即可全流程演练并运行 107 项自动化回归 |

---

### 三、八大核心子系统实现详解

<details open>
<summary><strong>1. 零依赖本地技术栈（Node 24 + 原生 ESM + 纯 GPU 动效）</strong></summary>

- **零第三方 npm 包**：直接利用 Node.js 24 内置的 `node:sqlite` (`DatabaseSync`)、`node:http`、`node:crypto`、`node:zlib` 实现完整后端，包括手写的最小 ZIP 打包器（`server/zip.mjs`）来直接生成标准的 `.docx` 与 `.epub` 二进制包。
- **SQLite WAL 模式 + 索引列冗余**（`server/store.mjs`）：核心表包含 `projects`、`chapters`、`chapter_commits`、`chapter_trash`、`memories`、`materials`、`jobs`、`evals`、`theme_pool`、`naming_themes` 等。列表查询只扫描轻量索引列，避免大文本反序列化拖慢 500+ 章列表。
- **原生前端零构建**（`web/`）：浏览器直接加载 ES Modules，CSS 全部由 CSS Custom Properties + `color-mix()` 驱动实现 6 套主题无缝切换；`web/js/fx.js` 使用单事件委托 + `requestAnimationFrame` 节流实现点击涟漪与卡片追光，只修改 `transform`/`opacity` 以确保 0 长任务卡顿。

</details>

<details open>
<summary><strong>2. 上下文预算编排与按章时点快照（<code>server/memory.mjs</code>）</strong></summary>

- **分级硬预算装配（`assembleContext`）**：按优先级顺序装填「① 全书圣经与题材文风（稳定前缀利于命中 LLM Prompt Cache）→ ② 规则卡与当前数值账本 → ③ 人物状态卡与知识边界 → ④ 本章大纲、未解决批注与承诺账本 → ⑤ 近邻章节摘要与上章结尾 800 字 → ⑥ 混合 BM25 召回素材/灵感卡/技法卡」。前端写作页「上下文透视」可实时查看每块占用多少 Token、哪些块被预算裁掉。
- **按章时点状态重建（`characterStateAt(name, n)`）**：基于事实账本的 `chapter` 与 `retiredChapter` 字段，动态回放截至第 N 章开篇时该人物的位置、持有物、生死与知情集合。重写第 3 章时，系统绝不会把第 10 章才揭晓的秘密泄漏进去。
- **混合重排检索**：在中文 2-gram BM25 得分基础上叠加查询词字面覆盖率与标题加权，并对同一素材来源设置多样性上限（单素材最多占 2 条），防止单一长素材霸占全部召回名额。
- **长书压缩记忆**：目标章数 ≥ 120 时，可将人物/事实/伏笔/承诺压缩合并为一个约 800–1200 token 的紧凑状态块。

</details>

<details open>
<summary><strong>3. 确定性规则账本与写前/写后双门禁（<code>rulebook.mjs</code> / <code>checks.mjs</code> / <code>continuity.mjs</code>）</strong></summary>

- **规则账本校验（`server/rulebook.mjs`）**：
  - 建卡期严格审计：检查是否缺少公理、操作是否缺失代价、是否存在没有任何操作能修改的“孤儿数值状态”、公理提到的核心动词是否有对应操作定义。
  - 写前数值推演：自动解析中文数字与 `47→46` 等变化表达，核对每章大纲的 `ruleOps` 与 `stateDelta` 是否满足前文结余与 `min/max` 边界（正确区分 `min: null` 与 `min: 0`）。冲突时默认最多自动按账本重建大纲 2 次，仍失败才阻断写作。
- **物证账本与连续性（`server/continuity.mjs`）**：编年史追踪每件关键道具的 `held / locked / lost / destroyed / taken` 状态及知情者；大纲或正文若直接使用已锁起/遗失物件而未写明取回过程，直接报 `high` 级阻断。
- **0-Token 正文确定性检查（`server/checks.mjs`）**：
  - `mustAvoid` 精准匹配：检查引号禁句原句 + 点名人物与动作词全文多处共现（规避单字词干误伤「开门/当铺」等词，同时兼容「把死当票递上来」等动宾分离写法）。
  - 文本健康指标：AI 套话命中统计、句长标准差与短句比、MinHash 指纹与近 40 章去重检测、黄金三章主角在场检测（区分第一人称「我」与第三人称姓名）。

</details>

<details open>
<summary><strong>4. 多 Agent 写审修闭环与防震荡回滚（<code>server/agents.mjs</code> / <code>server/verdict.mjs</code>）</strong></summary>

- **双盲审校 + 第三票裁决**：主审（`critic`）偏重结构、节奏与主题落地，对抗审（`adversary`）专挑逻辑硬伤、设定违背与 AI 味。两者在任意维度分差 ≥ 1 或总分差 ≥ 0.8 时，仅对争议维度触发第三票，取中位分并按票数合并问题清单。
- **引文逐字核验（`verifyReviewQuotes`）**：大模型审校经常编造或记错原文引文。程序会逐条回查正文，标注 `quoteVerified` 与是否唯一；未通过核验的 `high` 仅作人工提示，绝不传入自动修稿，彻底防止模型“对着不存在的句子乱改”。
- **自动闭环优化（`autoLoopChapter`）**：
  - 代码根据规则阻断项、核验后 `high` 数与综合分裁定 `accept / polish / rewrite`；
  - `repairFromReview` 按 `high > medium` 严格优先级分批定点替换，修完即做回归门禁（若告警增多、高危增多或无有效修复且降分则自动回滚）；
  - 闭环下一轮直接**复用 `repairFromReview` 刚返回的复审结果与 `flags`**，避免对同一稿件重复调用双审；若定点修无有效改动则果断升级一次重写或停手，不空转烧钱；
  - 全程维护「最优版本快照」，闭环未通过时自动将正文切回最优版本，并把差稿保留在版本历史里便于对比。

</details>

<details open>
<summary><strong>5. 任务流水线、流式看门狗与并发调度（<code>server/pipeline.mjs</code> / <code>server/llm.mjs</code>）</strong></summary>

- **持久化任务状态机**：`queued → running → done / paused / failed / interrupted / cancelled`。每个步骤完成立刻写库，服务重启后自动识别未完任务（桌面端 `NOVEL_AUTO_RESUME=1` 自动续跑，网页端标记 `interrupted` 等人工确认恢复）。
- **两项长篇提速流水线技术**：
  - **跨章大纲预取（`lookaheadNext`）**：批量连写时，写第 N 章正文的同时并行生成第 N+1 章大纲，待正文落盘后再安全合并，零并发写冲突。
  - **后台审校重叠（`deferReview`）**：在不开启评分止损/自动修时，第 N 章编年史同步完成后，审校放入后台与第 N+1 章正文并行；每个后台审校绑定独立 `AbortController`，暂停、取消或删项目时立即中止，绝不挂起阻塞。
- **多平台兼容网关与看门狗（`server/llm.mjs` / `server/platforms-llm.mjs`）**：按 `baseUrl` 自动识别 OpenAI / DeepSeek / 智谱 / Kimi / 通义 / 硅基 / OpenCode / CommandCode / Ollama / Anthropic 代理，自动适配 `reasoning_effort`、JSON 模式与预算上限；流式响应配备 150s 无数据看门狗，防止慢接口无限卡死。

</details>

<details open>
<summary><strong>6. 书稿助手 NDJSON 流式协议与 Job 化（<code>server/assistant.mjs</code> / <code>server/studio.mjs</code>）</strong></summary>

- **白名单动作路由**：助手模型只能从 20 余个白名单动作（`diagnose` / `patch_project` / `update_bible` / `outline_repair` / `write_chapter` / `repair_chapter` / `resolve_conflict` 等）中选择执行，所有参数经 `normalizeAction` 严格校验与钳制，**严禁绕过规则卡或大纲门禁**。
- **NDJSON 流式反馈 + 15s 心跳**：`/api/chat` 设置 `requestTimeout = 0` 并每 15 秒发送 `{"type":"ping"}` 保活，依次流式推送 `plan → progress → result`，彻底避免长任务 HTTP 超时断流。
- **耗时动作 Job 化与防空转熔断**：圣经/分卷/规则卡/大纲修复/修章/审校全部支持入队为后台 Job，前端实时展示步骤进度；多轮自动处理内置 `stagnantRounds >= 2` 熔断器与手动停止按钮，连续两轮无进展自动停手。

</details>

<details open>
<summary><strong>7. 起名基因库与卡池自进化（<code>server/naming.mjs</code> / <code>server/themePool.mjs</code>）</strong></summary>

- **双层质检**：`titleReadable()` 拦截 14 字以上无停顿憋气句、虚词堆砌与陈词套壳；`titleCatchinessScore()` 按短剧/网文/古典等风格对「身份反差 + 强动词目标 + 清晰钩子」综合打分并排序展示。
- **自进化闭环**：支持 `skipPool: true` 跳过旧池现想；用户点击「淘汰」会移出主题卡并降低对应基因权重，点击「采纳/开书」会将高分书名结构回流到正反馈提示；`trimThemePool()` 自动定期清理低分或不顺口的旧卡。

</details>

<details open>
<summary><strong>8. 密钥物理隔离、只读 MCP 与零依赖文档打包（<code>store.mjs</code> / <code>mcp.mjs</code> / <code>export.mjs</code>）</strong></summary>

- **密钥物理隔离**：所有模型 API Key 仅存储在 `data/.local-secrets.json`（不写入 SQLite `config` 表，也不随项目包、迁移包或数据库备份导出），前端读取 `/api/config` 一律返回脱敏掩码。
- **安全边界**：HTTP 服务硬编码仅监听 `127.0.0.1`；数据库备份严格校验文件名防止路径穿越；DOCX/EPUB 导出自动清洗 XML 1.0 非法控制字符并补全 `word/_rels/document.xml.rels`。
- **只读 MCP 服务（默认关闭）**：开启后暴露 `POST /mcp`（协议 `2025-06-18`），提供 8 个只读查询工具（`list_projects` / `get_project` / `get_chapter` / `get_memory` / `get_chapter_commits` / `search_memory` / `list_techniques` / `list_theme_pool`），24 字节随机 Bearer Token 鉴权（支持轮换）+ 最近 200 条调用审计日志。

</details>

---

## 🤖 模型接入与角色路由

墨炉支持 **6 个写作角色独立选模型 + 独立配置推理档位（`reasoning_effort`）**，并支持跨服务商混搭（例如：执笔用强文笔模型、主审/对抗审用强逻辑模型、记忆抽取与工具用高性价比小模型）：

| 角色 | 职责 | 默认推理档位 | 选型建议 |
| :--- | :--- | :---: | :--- |
| **执笔 (`writer`)** | 正文生成、续写、局部重写、去 AI 化 | 高 (`high`) | 优先选中文文笔自然、长输出稳定的主力模型 |
| **架构 (`outliner`)** | 方向、全书圣经、分卷、章节大纲、书稿助手规划 | 中 (`medium`) | 优先选结构化 JSON 遵循度高的模型 |
| **主审 (`critic`)** | 五维打分、主题与声线评审、第三票裁决 | 中 (`medium`) | 建议与执笔不同家族，减少“自己夸自己” |
| **对抗审 (`adversary`)** | 专挑逻辑硬伤、设定漏洞、AI 味与拖沓 | 高 (`high`) | 强推理/严苛模型效果最佳（可关闭双审省一半成本） |
| **记忆抽取 (`chronicler`)** | 定稿后抽取摘要、事实、物证、关系与时间线 | 低 (`low`) | 速度快、JSON 稳的轻量模型即可 |
| **工具 (`utility` / `theme`)** | 起名抽题材、拆书灵感卡、简介草稿 | 低 (`low`) | 便宜快速的轻量模型 |

**内置预设服务商**：OpenAI · DeepSeek · 通义千问 · 智谱 GLM · Kimi · 硅基流动 · OpenCode Go · CommandCode GOAT · Ollama 本地 · 任意 OpenAI 兼容 / Anthropic 兼容代理（含自动拉取模型列表与免费模型标记）。

---

## 📁 目录结构与模块索引

```text
novel-forge/
├── server/                       # 零依赖 Node 24 后端（39 个 ESM 模块）
│   ├── index.mjs                 #   HTTP 路由、SSE 总线、NDJSON 流式接口、静态资源
│   ├── store.mjs                 #   node:sqlite (WAL) 持久化、迁移、密钥物理隔离
│   ├── pipeline.mjs              #   JobRunner 任务队列、断点续跑、预取、后台审校
│   ├── agents.mjs                #   多 Agent 创作引擎（圣经/大纲/正文/双审/闭环/编年史）
│   ├── assistant.mjs             #   书稿助手白名单规划、全书诊断、冲突自动修复
│   ├── studio.mjs                #   一句话对话开书（防连环反问、设定卡整理）
│   ├── memory.mjs                #   55% 上下文硬预算装配、按章快照、混合 BM25 检索
│   ├── rulebook.mjs              #   规则卡结构校验、数值账本推演、按账本重建大纲
│   ├── checks.mjs / rules.mjs    #   16 条审校规范、mustAvoid、AI 腔、MinHash 去重
│   ├── continuity.mjs / verdict.mjs # 物证账本与知情边界检查、闭环代码裁决器
│   ├── naming.mjs / themePool.mjs#   起名基因库、可读性/抓耳度评分、卡池自进化
│   ├── llm.mjs / platforms-llm.mjs#  多服务商路由适配、流式看门狗、重试与计费
│   ├── export.mjs / zip.mjs      #   TXT / Markdown / DOCX / EPUB 与平台发布包
│   ├── importer.mjs / reference.mjs# 正文切章导入、拆书 2.0 与灵感卡沉淀
│   ├── library.mjs / cover.mjs   #   作品库自动落盘、1200×1600 SVG 封面生成
│   ├── mcp.mjs / ocr.mjs         #   只读 MCP 服务（8 工具）、Windows 本机 OCR
│   ├── prompts.mjs / templates.mjs / techniques.mjs / mock.mjs ...
├── web/                          # 零构建原生 ESM 前端（23 个 JS 模块）
│   ├── index.html                #   应用壳层（侧栏 / 顶栏 / 链条横幅 / 任务抽屉）
│   ├── css/app.css               #   纸墨视觉系统、6 套东方主题、墨韵流光动效层
│   └── js/
│       ├── app.js / store.js / api.js / ui.js / progress.js
│       ├── appearance.js / appearance-panel.js / fx.js / sound.js / notify.js
│       └── views/                #   11 个工作区：studio / library / concept / intro /
│                                 #   outline / write / canon / timeline / materials /
│                                 #   eval / reviewrules
├── docs/
│   ├── index.html                #   独立精美项目介绍页（可直接在浏览器或 GitHub Pages 打开）
│   ├── screenshots/              #   10 张脱敏 HiDPI 实机界面截图
│   └── CHECKLIST.md / PACKAGING.md / EVAL.md / LICENSING.md ...
├── demo/seed-bundle.json         # 零 Key 试用示例书《示例长篇》静态数据包
├── tests/regression.mjs          # 107 项端到端与核心逻辑自动化回归测试
├── scripts/                      # 烟雾测试、30 章长跑故障注入、桌面启动与打包脚本
├── ARCHITECTURE.md / DESIGN.md   # 系统架构契约与产品设计文档
└── README_FULL.md                # 完整功能演进与细节使用手册
```

---

## 🔌 核心 API 速查

<details>
<summary><strong>展开查看常用 REST / SSE / NDJSON / MCP 接口列表</strong></summary>

| 分类 | 方法 | 路径 | 说明 |
| :--- | :---: | :--- | :--- |
| **健康与事件** | `GET` | `/api/health` · `/api/events` | 服务健康状态 · SSE 实时事件流 |
| **对话与试用** | `POST` | `/api/chat` | 对话开书 / 书稿助手（支持 `stream: true` NDJSON） |
| | `POST` | `/api/trial/seed` | 一键载入内置零 Key 示例书 |
| **作品与设定** | `GET / POST` | `/api/projects` | 作品列表 / 新建作品 |
| | `POST` | `/api/projects/:id/directions` · `/bible` · `/volumes` | 方向卡 / 全书圣经 / 分卷规划 |
| | `POST` | `/api/projects/:id/rulebook/generate` · `/check` | 规则卡生成与严格结构校验 |
| | `GET` | `/api/projects/:id/chain` · `/diagnose` | 五道链条体检 · 书稿只读诊断 |
| **大纲与写作** | `POST` | `/api/projects/:id/chapters/:n/outline` · `/write` | 单章大纲 / 正文生成 |
| | `POST` | `/api/projects/:id/chapters/:n/review` · `/repair` · `/approve` | 双审校 / 定点修复 / 定稿并登记记忆 |
| | `GET` | `/api/projects/:id/context?n=` | 上下文预算透视（各块 Token 与裁剪详情） |
| **任务队列** | `POST` | `/api/projects/:id/jobs` | 创建后台任务（`bootstrap` / `batch-write` / `outline-batch` / `batch_review` 等） |
| | `POST` | `/api/jobs/:id/pause` · `/resume` · `/cancel` | 暂停 / 断点恢复 / 取消任务 |
| **起名与素材** | `POST` | `/api/naming/instant` · `/theme-feedback` · `/adopt` | 现想抽题材、淘汰降权、采纳回流 |
| | `POST` | `/api/projects/:id/references/analyze` · `/ocr` | 参考拆书 2.0 · Windows 本机截图 OCR |
| **作品库与导出** | `GET / DELETE` | `/api/library` · `/api/library/:pid` | 作品库列表 / 阅读 / 安全删除 |
| | `GET` | `/api/projects/:id/export?format=epub\|docx\|md\|txt` | 四格式成品导出 |
| | `GET` | `/api/projects/:id/platform/check` · `/export` | 7 平台合规体检与发布 ZIP 包 |
| **系统与 MCP** | `POST` | `/api/system/backup` · `/vacuum` | SQLite WAL 安全备份 / 压缩 |
| | `POST` | `/mcp` | 只读 MCP（需设置页手动启用 + Bearer Token） |

</details>

---

## 🧪 质量保障与测试体系

所有核心测试均可脱离真实 API Key 在隔离临时库中独立运行，绝不污染用户本地 `data/`：

```bash
# 1. 全量 107 项自动化回归测试（规则账本、大纲、一致性、密钥隔离、修稿回滚、书稿助手、起名卡池、HTTP 链路）
npm test

# 2. 快速健康自检
npm run ci:health

# 3. 端到端烟雾测试（自动建项并在结束时清理）
npm run smoke

# 4. 30 章长跑故障注入基准（中断/暂停恢复/取消/止损/幂等/并发写入/提交账本 16 项断言）
npm run bench:longrun -- --chapters 30

# 5. Agent 规划与动作路由评测
npm run eval:agent

# 6. 真实模型盲评：把两次生成匿名成「作品甲 / 作品乙」，先盲评再揭晓
node scripts/blind-review.mjs --a path/to/a.txt --b path/to/b.txt --out eval/blind/run-01
```

> 真实模型基线、盲评评分表与失败案例库：[`docs/REAL_MODEL_EVAL.md`](./docs/REAL_MODEL_EVAL.md) · [`docs/FAILURE_CASES.md`](./docs/FAILURE_CASES.md)

---

## 🖥️ 桌面启动器、打包与平台支持

| 平台 | 运行方式 | 支持范围 |
| :--- | :--- | :--- |
| **Windows** | 双击 `启动墨炉.vbs` 或 `npm run desktop` | 全功能：独立 App 窗口、系统托盘、`NOVEL_AUTO_RESUME=1` 断电续跑、本机截图 OCR、单文件安装器（`npm run installer`）、便携包（`npm run package`） |
| **macOS** | `chmod +x 启动墨炉.command` 后双击 | 核心创作全功能 + 便携打包（`npm run package:mac` / `package:mac:dmg`） |
| **Linux** | `sh scripts/start.sh` 或 `node server/index.mjs` | 核心创作全功能 |

> 打包细节与架构权衡参见 [`docs/PACKAGING.md`](./docs/PACKAGING.md)。

---

## 🔒 数据安全、隐私与已知边界

### 数据与隐私承诺
- **纯本地存储**：全部作品数据位于本地 `data/novel-forge.db`（WAL 模式）与 `data/library/`，程序无任何遥测、无账号登录、不上传云端。
- **密钥物理隔离**：API Key 仅保存在 `data/.local-secrets.json`，不会写入 SQLite、导出包或迁移包。
- **仅监听本机回环**：HTTP 与只读 MCP 仅绑定 `127.0.0.1`。
- **不触碰外部平台风控**：拆书仅解析公开页面或手动粘贴文本，市场扫榜仅做本地文本解析，发布包仅生成本地 ZIP，绝不自动登录或提交第三方平台。

### 诚实的已知边界
- 定位为**个人单机工作台**（单进程、单用户），不做多人实时协同编辑或账号权限系统。
- **Mock 模式仅用于零成本演练流程**：内置模板正文会有明显重复，真实创作请配置真实大模型 API Key。
- **单章精磨耗时与成本**：同时开启「自动闭环 + 双审 + 第三票」时，单章高质量打磨需多次模型推理（通常 1–3 分钟）；可在设置中按需关闭双审或调低闭环轮数以换取更快的初稿速度。

---

## 🤝 参与贡献与开源协议

欢迎提交 Issue 与 Pull Request！贡献前请先阅读 [`CONTRIBUTING.md`](./CONTRIBUTING.md)，遵守 **零第三方依赖**、**不静默改稿**、**不破坏六条不变量** 等核心约束。

### 开源与商业授权（AGPL-3.0 + 商业双授权）

墨炉 Novel Forge **永久开源，不闭源**，源代码以 **GNU AGPL-3.0 ([`LICENSE`](./LICENSE))** 发布；同时提供商业授权通道：

| 使用场景 | 费用 | 条件说明 |
| :--- | :---: | :--- |
| 个人、研究、教育使用 | **免费** | 遵守 AGPL-3.0 |
| 商业使用，且完全履行 AGPL-3.0 义务 | **免费** | 修改、分发或对外提供网络服务（SaaS）时必须按 AGPL-3.0 开源全部修改，并保留版权与许可声明 |
| 闭源集成、不公开源码的 SaaS、嵌入商业产品、改名换标售卖 | **付费商业授权** | 须单独签署书面商业许可合同 |
| 企业希望免除 AGPL-3.0 源码开放义务 | **付费商业授权** | 须单独签署书面商业许可合同 |

> **品牌与商标**：「墨炉」「Novel Forge」名称与 Logo 不在 AGPL-3.0 代码授权范围内，详见 [`TRADEMARK.md`](./TRADEMARK.md)。商业授权详情与联系方式见 [`COMMERCIAL.md`](./COMMERCIAL.md) 与 [`docs/LICENSING.md`](./docs/LICENSING.md)。

- **延伸文档**：[项目可视化介绍页 (`docs/index.html`)](./docs/index.html) · [更新日志 (`CHANGELOG.md`)](./CHANGELOG.md) · [系统架构契约 (`ARCHITECTURE.md`)](./ARCHITECTURE.md) · [产品设计 (`DESIGN.md`)](./DESIGN.md) · [打包说明 (`docs/PACKAGING.md`)](./docs/PACKAGING.md) · [完整功能手册 (`README_FULL.md`)](./README_FULL.md)
