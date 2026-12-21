# 真实模型评估与盲评基线

> 目的：把“系统是否可靠”（回归测试 105 项 + Mock Agent 评测 26 项）和“真实模型写得好不好”（文学质量）分开衡量。
> Mock 评测只能证明流程、门禁、状态机与契约；**不能代表文笔与追读感**。本文件定义真实模型下如何做可复现的基线、盲评与决策，并把每次真实失败沉淀到 [`FAILURE_CASES.md`](./FAILURE_CASES.md)。

## 1. 评估分层

| 层 | 回答的问题 | 工具 | 通过口径 |
|---|---|---|---|
| L1 确定性回归 | 账本/门禁/状态机/恢复/接口有没有被改坏 | `node tests/regression.mjs`（105） | 全部通过，两仓一致 |
| L2 Agent 行为评测 | 开书→大纲→正文→审校→记忆→链条→导出全链路是否能自动跑通 | `node scripts/eval-agent.mjs`（26） | 26/26，critical 24/24 |
| L3 真实模型单章基线 | 同一本书、同模型、同参数写出什么数字（字数/评分/high/阻断/耗时/成本） | `node scripts/goldset.mjs` | 可跨次对比，记录进基线表 |
| L4 真实模型盲评 | 两版正文读者更喜欢哪版、硬伤是否可接受 | `node scripts/blind-review.mjs` + 人工评审 | 盲评偏好 + 无 blocking 硬伤 |

> 上线/合并提示词、上下文策略或模型切换前，**至少通过 L1 + L2**；涉及文笔/剧情质量的改动必须补 L4，不能只看 L3 的综合分或单次主观印象。

## 2. 固定金标（Gold Set）

- 固定设定在 `scripts/goldset.mjs` 的 `GOLDSET`：悬疑《GOLDSET_MEMORY_PAWN》（典当记忆当铺，每晚三笔，死当票写掌柜名字），6 章计划 × 1400 字，`autoLoop:false`、`autoRepair:false` 作为单轮可复现基线；加 `--autoloop` 才测完整闭环。
- **隔离环境**：真实模型评估不得命中主库 `4477` 的用户作品。起一个临时实例，把数据与密钥指到仓库之外的隔离目录（不要长期放在系统临时目录）：
  ```bash
  PORT=4486 NOVEL_DATA_DIR=/path/to/novel-forge-eval/data \
  NOVEL_SECRETS=/path/to/novel-forge-eval/secrets.json \
  node server/index.mjs
  ```
  评估完立即关掉临时实例；不要在用户主库上跑。
- 记录：模型 ID / 网关 / 温度 / 档位 / 日期 / 提示词版本（`git rev-parse --short HEAD`）必须与结果一起写进报告。

## 3. 基线运行命令

```bash
# 单轮 3 章（默认单轮审校，可重复对比）
node scripts/goldset.mjs --api http://127.0.0.1:4486/api --chapters 3 --label <model>-<yyyymmdd>
# 保留项目用于人工读稿（记录 projectId）
node scripts/goldset.mjs --api http://127.0.0.1:4486/api --chapters 3 --label <model>-<yyyymmdd>-keep --keep
# 完整自动闭环对照（成本更高，单独标记）
node scripts/goldset.mjs --api http://127.0.0.1:4486/api --chapters 3 --label <model>-loop --autoloop --keep
```

输出：`data/goldset-runs/<时间>-<label>.json`；指标含每章综合分 / high 数 / 规则阻断 / 字数 / 耗时 / tokens / cost，附均值。

## 4. 盲评流程（L4）

1. **生成两份候选**：同一 Gold Set、同一章号、两个候选配置（模型 A/B、提示词前后、上下文策略前后）。建议 `--keep` 保留两个项目；至少跑 2 章（优先第 1、2 章，覆盖黄金三章与跨章连续性）。
2. **匿名打包**：
   ```bash
   # 用项目章节
   node scripts/blind-review.mjs --api http://127.0.0.1:4486/api \
     --a-project p_xxx --b-project p_yyy --chapter 1 \
     --out eval/blind/2026-12-21-ch1 --title "第1章 A/B"
   # 或直接用文本文件
   node scripts/blind-review.mjs --a run/a-ch1.txt --b run/b-ch1.txt --out eval/blind/2026-12-21-ch1
   ```
   生成 `review.md`（只含随机顺序的作品甲/乙，无来源提示）与 `answer-key.json`（揭晓映射，**评分前不要打开**）。
3. **打分（每项 1–5，满分 30）**：
   - 追读感：开篇钩子 / 节奏 / 章末想不想看下一章
   - 连贯性：事件因果 / 时间地点 / 与本章大纲、规则账本、物证账本一致
   - 人物一致性与声线：动机行为一致、说话像同一个人、不串口癖
   - 文风与去 AI 腔：具体动作细节、不套话、不总结陈词、不念账本
   - 指令遵循：mustInclude / mustAvoid / mustRegex / 视角
   - 篇幅与节奏控制：贴近目标字数，无灌水/截断/重复段落
   - 另填：更想继续读哪篇（甲/乙/打平）+ 一句话理由 + 不能接受的问题
4. **揭晓与统计**：全部评完才看 `answer-key.json`；至少 2 位独立评审（或同一位在不知道顺序下做两轮），记录每维分差与偏好比例。
5. **注意**：不要把评分表或结果发成对作者/模型的暗示；固定评审前不要看 `answer-key.json`，不要用写手模型的“自评”当盲评。

## 5. 判定口径（建议）

- **升格/合并**：L1 105/105 + L2 26/26 不回退，且 L4 盲评满足其一：偏好率 ≥ 60%（有效对比 ≥ 6 次），或平均总分高 ≥ 0.5 且没有明显 worse 维度；同时 high 硬伤数不增加。
- **阻断项（一票否决）**：规则账本数字算错、物证凭空出现/锁起物被直接使用、知识边界越界、死人出场、mustAvoid 违反、视角违规——哪怕文采评分更高也不合并。
- **不采纳**：只凭“某一章自评更高”或“单次主观感觉”改默认模型/提示词；Mock 分数上升不等于真实质量提高。
- **成本约束**：同时报告每章 tokens / 耗时 / 成本；质量提升不足 0.5 分时，优先选更便宜更快的模型/配置。
- **变更后必做**：把结论写进 `docs/CHECKLIST.md` 对应验收记录；有失败就更新 `docs/FAILURE_CASES.md`；同批次更新 `HANDOFF.md` 的“当前状态”。

## 6. 现有真实模型证据（截至 2026-12-21）

| 日期 | 来源 | 观察 |
|---|---|---|
| 2026-12-13 | `docs/CHECKLIST.md` / 状态记忆 | `deepseek-v4.1-flash` goldset 单轮第 1 章 3.1/5 · 4 high · **2916 字（目标 1400，超 2 倍）** · 985s · 82.5k tokens；Pro vs Flash 对照显示“慢更贵分更低、篇幅更短”，默认选 Flash |
| 2026-12-14 | 真实 E2E 隔离实例（城市职场测试书，第 1 章） | 1357 字 / 78s / $0.0088；审校 **3.6/5 但遗留 3 条 high**（知情链跳步、签完显字无规则依据、口癖错位）——说明“分数过线≠无硬伤”（见 FC-003） |
| 2026-12-15 | 真实模型对话流式验证 | `/api/chat stream` 产出 `plan → progress → result`；规则检查发现第 2/3 章物证「工牌」连续性冲突 + 第 1 章 3 条 high；自由问答修正提示词后能按快照列出具体条目 |
| 2026-12-19 | `README_FULL` 4.43 / `docs/CHECKLIST.md` | 书稿助手长动作 Job 化、成本记账、诊断视野窗口后，隔离真实模型（DeepSeek 写/规划 + GLM 审校）**3 轮闭环实测**：第 2/3 章物证连续性冲突清零（error 归零）、第 1 章定点修复 Job 跑通、10 笔用量日志完整入账；M1–M6 真实大模型全链路实测通过 |
| 2026-12-21 | **L4 配对盲评（首轮 2 章）** · 同一 Gold Set 大纲快照克隆（`p_91aafc818057` → 单轮 `p_eb27b423ea5e` vs 自动闭环 `p_61f3685abfa5`），隔离 4486，`conn_default`（DeepSeek 写 + GLM 审） | **人类盲选：单轮基线 2/2 胜出**（「作品乙更好些，读起来的干净更有人感和隐隐入神」）。L3 对照——ch1：单轮 `2.8/7 high/ledger+contract/1356字/71s/38.0k tok` vs 闭环 `2.8/4 high/ledger/1331字/276s/113.6k tok`（paused 3 轮）；ch2：单轮 `3.4/5 high/ledger/1453字/94s/46.9k tok` vs 闭环 `2.8/4 high/0 阻断/1369字/264s/140.8k tok`（paused 回滚第 1 轮）。总耗：单轮 `92.1k tok / 165s` vs 闭环 `319.7k tok / 539s`（**3.47× Tokens / 3.27× 耗时**）。**核心发现**：闭环显著压低 `high` 与阻断（ch2 阻断清零），但反复修稿/补账本句带来“补丁味”反而损害干净感与人味（见 FC-008）；样本仅 2 章，需补足 ≥6 次对比再拍板默认策略 |

> 已有首轮 L4 配对盲评（2 章，单轮 vs 自动闭环）；按本文 §5 口径，仍需补充 **≥4 次独立对比（凑齐 ≥6 次）** 并覆盖多组提示词/模型候选，才能决定是否调整默认 `autoLoop` 或修复提示词。

## 7. 失败案例沉淀

真实跑测中出现的每一次失败（内容硬伤、格式/门禁误判、工具/流程异常、用户体验断层）都要记录到 [`FAILURE_CASES.md`](./FAILURE_CASES.md)，字段包括：日期、现象、证据、根因层（提示词 / 上下文 / 模型 / 程序 / 流程）、修法、回归与遗留。修完没有回写的案例视为未完成。
