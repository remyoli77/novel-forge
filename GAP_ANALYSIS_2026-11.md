# 墨炉 · 开源社区差距分析与下一步优先级

> 调研日期：2026-11-22  
> 范围：GitHub 开源小说 Agent / 写作工作台 / 长篇一致性 / 拆书 / 评估。  
> 星数为调研时 GitHub API 实时值，只代表社区热度，不代表质量。

## 一、结论

墨炉已经不是“缺功能”的阶段。当前底座包含：

- L0 圣经 → 分卷 → 章节大纲 → 正文 → 审校/记忆的分层流水线
- SQLite、任务队列、暂停/恢复/取消、断点续写
- 数值规则账本、写前硬门禁、自动重建大纲
- 主题卡、声线卡、对话盲测、承诺/代价账本
- 参考拆书 2.0、证据核验、灵感卡去重
- 质量看板、版本 diff、版本盲评、旧章回填
- 跨章大纲预取、审校与下一章写作重叠
- 便携桌面版、托盘、开机自启、系统通知

开源头部项目现在主要在两个方向拉开差距：

1. **作者控制层**：写到第 300 章时，人物状态、关系、伏笔、定稿修改仍然可控。
2. **可验证的审校**：不是“模型说有问题”，而是引文能回查、规则能确定性复检、争议能投票定案。

我们下一批最值得补的，不是再加一个生成按钮，而是这两层。

---

## 二、头部项目速览

| 项目 | 星数（约） | 形态 | 最值得学的点 |
|---|---:|---|---|
| [Oh Story](https://github.com/zenstory-ai/oh-story-claudecode) | 8.8k | Agent Skill 包，14 skills | 文件系统当记忆；7 个专职角色；**作者真相 / 读者已知双时间线**；全局+本书作者偏好；扫榜、拆文、去 AI 味、封面 |
| [chinese-novelist-skill](https://github.com/PenglongHuang/chinese-novelist-skill) | 5.4k | Agent Skill | 三层递进问答；**跨会话偏好记忆**；中断续写；串行/子 Agent 并行/Agent Teams |
| [Pagekin 书童](https://github.com/EthanYoQ/Pagekin) | 2.8k | Windows/macOS 桌面 | **人物状态与关系按章时间线**；蓝图 AI 检查；伏笔到期任务（可延后）；批注统一修改；回收站；重新打开定稿影响预览 |
| [天命 Tianming](https://github.com/zy-zmc/tianming-novel-ai-writer) | 456 | Windows WPF 桌面 | **15 维事实快照 + 12 类变更声明 + 6 道生成门禁**；状态回写而非靠模型记忆；声称写到 3000 章仍连贯；本地 embedding |
| [马良 Maliang](https://github.com/Deng-m1/MaliangAINovalWriter) | 909 | Flutter Web + Spring Boot | 三级大纲；**知识图谱一致性**；多模型抽卡对比；拆书进知识库；管理后台/成本/模型池 |
| [Show Me The Story](https://github.com/Nigh/show-me-the-story) | 651 | 单个 <10MB Go 二进制 + Web UI | 本地优先；事实带来源；设定变更提案；逐章撤销；技能/对话助手；1–36 章批量大纲 |
| [Vela](https://github.com/heider-x/vela) | 593 | 桌面 IDE | 本地 RAG/向量；按任务路由模型；三阶段改写/润色/审校；MCP；多平台 |
| [NovelClaw](https://github.com/iLearn-Lab/NovelClaw) | 374 | Web 工作台 | 动态记忆优先；**可检查的运行产物**；可编辑 memory bank；storyboard/manuscript 同屏 |
| [千笔一文](https://github.com/GLFzr/QianBi-Novel) | 51（新项目） | Windows 桌面 | **条目化世界书（锚点激活/预算注入）**；**正则 must 契约 + 确定性复检**；**L0→6维LLM（引证验真+3票）→定向修复**；Agent 自然语言操作层；人工审校模式 |
| [MoShen 墨参](https://github.com/M1r0er/moshen) | 112 | Windows Electron | 定位“编辑，不代笔”；区分作者事实与 AI 推断；角色阶段图/关系图；保存即巡检 |
| [Knowrite](https://github.com/knoai/knowrite) | 17（功能密度高） | Node/Express 后端 | **Temporal Truth DB**（事件溯源+任意章节状态快照+资源账本）；5 层作者指纹；Plan 预演；Trace 调试台；流水线阶段开关/AutoSkip |
| [AI_NovelWriter](https://github.com/ATboy-web/AI_NovelWriter) | 15 | Windows EXE / Android / Web | 135 类题材；5 Agent；20 面板；世界线分支/世代传承；插件/MCP/SKILL 扩展 |
| [Re3](https://github.com/yangkevin2/emnlp22-re3-story-generation) | 257 | 研究代码 | 大纲→草稿→改写→编辑的分层生成范式 |
| [LongWriter](https://github.com/THUDM/LongWriter) | 1.9k | 模型/研究 | AgentWrite 长输出规划；10000+ 字生成训练 |
| [WritingBench](https://github.com/X-PLUG/WritingBench) | 207 | 评估基准 | 生成式写作的多维评估设计 |

补充高相关项目（同一轮 GitHub 调研）：

- [webnovel-writer](https://github.com/lingfengQAQ/webnovel-writer) ~8.0k：**accepted `CHAPTER_COMMIT` 是唯一真相，state/index/vector/summary 都是可重建投影**；六维审校；目标 200 万字连载。
- [AI_NovelGenerator](https://github.com/YILING0013/AI_NovelGenerator) ~6.5k：**workflow-as-data** 节点画布；人物事实可按故事位置查看；MongoDB 多记录事务保存。
- [AI-Novel-Writing-Assistant](https://github.com/ExplosiveCoderflome/AI-Novel-Writing-Assistant) ~3.5k：LangGraph 导演式流水线；逐角色/卷/章授权；**全书连续性检查带原文引证**；逐段接受。
- [autonovel](https://github.com/NousResearch/autonovel) ~1.7k：显式分数门禁、对抗编辑、读者面板、**平台期检测**；注意无许可证。
- [OpenFic](https://github.com/syrizelink/OpenFic) ~1.3k：Agentic RAG、多层上下文压缩、稳定缓存；把上下文成本当一等公民。
- [novel-studio](https://github.com/Xiaoyangy/novel-studio) ~165：**角色级 Agent + 私有观察/信息边界 + World Arbiter**；封存章节契约；SHA-256 绑定计划/候选/审校/发布；幂等长任务。

这些项目共同指向一个结论：**长篇一致性不是“上下文塞得更多”，而是“每章提交后状态可回写、可重建、可审计”。**

中文生态补充（2026-11-22）：

- [easy-writing 易创](https://github.com/yilujian/easy-writing) ~944：Tauri 桌面；素材库与编辑器共用数据源；关系画布/时间线；**80+ 来源榜单采集**；本地数据、CSV 导出。
- [character-arc 弧光](https://github.com/uu201/character-arc) ~606：按卷的创作记忆面板；知识中心；Cytoscape 关系图；双栏时间线；平台封面提示词；Skill 导入。
- [NovelForge](https://github.com/RhythmicWave/NovelForge) ~1.3k：schema 驱动的卡片；`@DSL` 精确引用项目数据；知识图谱；代码化工作流/可视化编辑；灵感工作台。
- [lieflat-less-ai-tone](https://github.com/larashero3-dotcom/lieflat-less-ai-tone) ~8.6k：基于 520 万字语料对比的去 AI 腔规则，强调“效果量”而非“AI 概率分”。
- [awesome-novel-agent](https://github.com/modoojunko/awesome-novel-agent) ~889：六步章节循环；读者审校 10 维/60+ 检查；风格蒸馏；动态作者偏好；伏笔陈旧度/集中度风险；节奏告警。
- [Long-Novel-GPT](https://github.com/MaoXiaoYuZ/Long-Novel-GPT) ~1.2k：导入原小说 → 拆书 → 检索相关正文/大纲 → 改写 → 同步大纲。

平台侧合规事实（会影响导出/发布包）：

- 番茄作家助手官方 2024-05-08 公告已上线 AI 写作工具（开书灵感、卡文锦囊、资料查询、AI 起名、扩写/改写、续写），部分能力仅限非保底作者。
- 阅文妙笔大模型 2023-07-19 发布，作家助手提供大纲设定、全文检索、精准纠错、资料查询等。
- 晋江 2025-02-17 试行公告只允许三类 AI 辅助：文字型校对、创意型要素、创意型粗纲；越界会被锁章/黄牌/禁榜，VIP 章需退回订阅收入并恢复 AI 前稿。
- 这说明“平台 AI 合规包”不是可选项：至少要有 AI 辅助声明、分级提示、敏感词/排版检查、可追溯的 AI 参与范围。

通用 Agent 记忆框架也验证了同一方向：

- [Graphiti](https://github.com/getzep/graphiti) ~33k：面向 Agent 的实时知识图谱，强调时间边与增量更新。
- [Mem0](https://github.com/mem0ai/mem0) ~69k：持久化记忆层，强调跨会话/跨应用记忆。
- [LightRAG](https://github.com/HKUDS/LightRAG) ~41k：轻量图 RAG，适合大规模语料检索。
- [Letta](https://github.com/letta-ai/letta) ~26k：有状态 Agent 与可编辑 memory blocks。

我们不需要现在引入这些框架（零依赖/本地优先是优势），但“事实 → 时间边 → 可查询状态”的设计方向与它们一致。

研究侧（2025–2026）也给出同样信号：

- **叙事学知识图谱**（NWM / NarraWorld）：不是通用 KG，而是 `Event / Belief / Relationship / Setup-Payoff` 类型化边；Belief 记录“谁在何时、从谁那里、以多大置信度知道什么”，支持 `as_of_chapter` 查询。NWM 在叙事多跳问答上明显优于 Graphiti/Zep/GraphRAG。
- **一致性错误分类**（ConStory-Bench）：5 类/19 子类；事实/时间错误占比最高，且集中在中段与高熵段落。说明“中段、引入新实体、POV 切换、规则变化”应加权检查。
- **审校预算**：确定性检查先跑，LLM 审校只花在高风险段落；把“错误密度”作为 KPI，而不是只看综合分。
- **评审偏差**（Silent Judge / Limits / LitBench）：LLM 评委有明显近因/来源偏好，且倾向偏爱 AI 文本；盲评要隐藏来源/版本/其他评委分数，用成对比较 + 本地校准，不能把 5 维绝对分当 oracle。
- **风格方差**（compressed variation / Catch Me / StoryReward）：AI 长篇的句法结构方差会收窄；应监控句长分布、模板重复、词汇多样性、跨稿风格距离，并用 diversity-aware best-of-N，而不是追检测器。

---

## 三、我们已具备、无需重复造的优势

- **数值规则账本**：把规则变成可计算状态、写前拦截、自动重建大纲；开源项目里少见。
- **主题/声线/承诺三层人物质量**：主题卡、声线卡、对话盲测、承诺账本组合完整。
- **拆书证据核验 + 质量门 + 卡片去重**：比只做摘要卡的项目更接近“可复用资产”。
- **质量看板 + 版本 diff + 版本盲评 + 成本/延迟**：已有闭环。
- **跨章预取 + 审校/写作重叠**：长篇速度层已有工程实现。
- **本地优先 + Web 工作台 + 平台发布包**：形态上比纯 Skill 包更适合完整创作。

所以下一批应优先补“控制层”，不是继续堆生成能力。

---

## 四、缺口与优先级

### P0：直接影响“写到 300 章不崩”

#### 0. 章节提交账本与可重建投影（一致性底座）

**现状**：我们有章节版本、审校、编年史和事实账本，但它们是多次独立写入。正文手改后如果没重跑编年史，摘要/事实/状态可能仍是旧账；没有“这一章已被接受”的单一不可变提交。

**对标**：
- webnovel-writer：accepted `CHAPTER_COMMIT` 是唯一真相，`state.json` / `index.db` / `vectors.db` / summaries 都是可重建投影。
- novel-studio：SHA-256 绑定计划/候选/审校/变更/发布，只有 accepted 结果进入 canon，长任务幂等恢复。
- lujih/webnovel-writer-opencode：append-only SSOT 事件日志 + 可重建 Markdown 投影。

**做法**：
- 每次定稿/接受生成一个不可变 `chapterCommit`：正文 hash、审校 hash、摘要、facts、状态 delta、规则账本、索引/检索条目。
- 正文或审校变化 → 标记下游投影 stale，并从提交图重建；不是“再调一次模型碰运气”。
- 每条 fact 记录来源：章节 + 段落/引文 offset + 提取者；变更时能列出受影响的章节/大纲/人物状态/伏笔。
- 影响面给出“保留原设定 / 采用新事实 / 以后再说”的作者决策，不静默覆盖。
- 所有“已定稿/已审校/记忆已登记”状态从 commit 推导，而不是多个字段各自维护。
- 回滚/版本恢复也走 commit，保证可审计。

**收益**：从结构上消灭“正文改了但记忆没改”“摘要是上一版”的长篇旧账问题；这是后面所有一致性功能的地基。

#### 1. 时序人物状态 / 关系时间线

**现状**：`memory.characters[].state` 只保留最新状态；写第 3 章会看到第 20 章之后的状态；重写前文会让角色提前知道未来。

**对标**：
- Pagekin：写第 N 章时，人物状态和关系按第 N 章时间线取。
- Knowrite：Temporal Truth DB，事件溯源 + 任意章节状态快照 + 资源账本。

**做法**：
- 用现有 `memory.facts` 的 `chapter / retiredChapter` 重建“第 N 章开始时”的人物状态；
- 位置/状态/持有/关系/知情分别映射；
- `characterCard`、审校人物块、紧凑记忆块都支持 `asOf: n`；
- 关系变化按章记录，不再只保留静态 `relationships` 字符串；
- 长期升级为叙事学图：`Belief(角色, 命题, 学会章, 来源, 置信度)`、`Relationship(valid_from, valid_to)`、`Setup/Payoff(promise_id, trigger, due, status)`，每个边保留来源片段；
- 先支持 5 个查询：第 N 章前谁知道 X？伏笔是否先埋后收？第 N 章时关系是什么？5 章内到期的承诺？角色 A 错误相信什么？

**收益**：修复前文、番外、倒叙、多时间线时不再串味；这是长篇一致性的地基。

#### 2. 写前连续性检查（蓝图检查）

**现状**：写前有规则账本门禁，但大纲里安排已死角色、关系颠倒、角色尚未获得某物品时，不会提前报。

**对标**：Pagekin「蓝图 AI 检查」；MoShen 保存即巡检；Knowrite 真相一致性。

**做法**：
- 大纲生成/保存后，按第 N 章时点检查：
  - 已死亡角色是否出现在 cast/POV；
  - 关系是否与第 N 章时点冲突；
  - 角色是否使用了尚未获得/已失去的物品；
  - 是否提前知道第 N 章之后才揭示的信息。
- 结果写入 `outline.continuityAudit`，大纲页展示；严重问题可触发规则同款自动重建。

**收益**：在写正文前拦住“死人出场/关系穿越/资源凭空出现”。

#### 3. 审校引文核验 + 争议仲裁

**现状**：审校会返回 `quote`，但没验证引文是否真的在正文里；低分修复会优先唯一引文，但仍可能拿到编造的引文。双审是平均分，不是投票。

**对标**：
- 千笔一文：L0 确定性预检 → 6 维 LLM 终审（引证验真 + 3 票投票）→ 定向修复。
- Knowrite：输出治理，L1 自动验证 + L2 LLM 验证。

**做法**：
- 审校返回后，对每条 issue 的 `quote` 做去空白/标点后的逐字回查；标记 `verified`，未命中不进入修复候选。
- 两条审校分数差 > 阈值或结论冲突时，自动加第三票（只对争议项），不增加常规成本。
- 评审看不到版本来源、模型名、其他评委分数；高争议章节用成对比较，减少绝对分偏差。
- 用 50–100 个人工标注章节对做本地校准，记录评委-人一致率与各维偏差；不把 5 维绝对分当 oracle。
- UI 显示「引文已核验 / 未核验」，未核验问题只提示、不自动修。

**收益**：减少“审校幻觉”和错误修复，提升低分修复的可信度。

#### 4. 全局作者偏好记忆

**现状**：每本书重新选题材/文风/视角/章长；没有跨项目作者画像。

**对标**：Oh Story 的全局 `AP` + 本书 `BP` 两级作者记忆；chinese-novelist 的偏好记忆。

**做法**：
- 全局 `authorProfile`：常用题材、文风、视角、章长、平台、禁忌、口癖偏好；
- 新项目创建/方向生成时自动带入，可一键关闭；
- 只记录作者明确选择，不从修改行为推断；
- 设置页可查看/编辑/清空。

**收益**：减少重复配置；多本书风格更稳定。

### P1：作者控制台与可操作性

#### 5. 内置网文技法库 + 按章注入

**现状**：我们有题材包、文风包、反 AI 腔清单和拆书灵感卡，但没有一套“可直接按章调用”的网文技法库。

**对标**：
- Oh Story 的 `references/`：章尾钩子 13 式、章首钩子 7 式、反转工具箱、情绪弧模板、对话潜台词、打脸/装逼公式、题材框架、去 AI 味范例库。
- Pagekin/QianBi 的题材预设与六阶段提示。

**做法**：
- 内置 30–50 条可组合技法卡：钩子、反转、情绪兑现、对话、悬念、打脸、群像、收束；
- 每章大纲生成时按 `hookType`、情绪、场景自动选 1–2 条注入；
- 不做“技法越多越好”，只保留能落到动作与节奏的条目；
- 允许作者禁用/替换，避免模板味。

**收益**：这是开源头部项目真正的护城河之一——不是模型更强，而是“告诉模型这一章该怎么写”的领域知识更细。

#### 6. 条目化世界书（锚点激活 + 预算注入）

**现状**：`memory.canon` 是列表，注入靠前 10 条或 BM25；500 章后容易截断或注入无关设定。

**对标**：千笔一文“条目化世界书：按条目登记、按锚点激活、按预算注入”。

**做法**：
- 每条设定加 `anchors`（角色/地点/组织/标签/章节范围）与 `priority`；
- 本章命中锚点才注入，按预算排序；
- 与现有 BM25 结合，而不是替代。

#### 7. 读者已知 / 作者真相双时间线

**现状**：有事实账本和角色 `knows`，但没有显式区分“作者知道的全貌”和“读者目前已知”。

**对标**：Oh Story 的 `时间线/作者真相.md + 读者已知.md`。

**做法**：
- 每个揭示事件记录 `authorTruth` 与 `readerKnownAt`；
- 写正文只注入读者已知，审校检查“提前泄底/重复揭示”；
- 适合悬疑、规则怪谈、反转密集题材。

#### 8. 章节回收站 + 定稿重开影响预览

- 删除章节进回收站，可恢复；中间章删除后全书仍可写。
- 已定稿章节重开时，先列出对后续章节/伏笔/事实的影响，再允许改。
- 对标 Pagekin 1.5。

#### 9. 批注统一修改

- 正文多处加批注 → 一次模型调用统一改 → 逐处接受/拒绝，红色删除/绿色新增。
- 我们现在只有“按审校问题修复”和选中改写，缺少作者主动批注工作流。
- 对标 Pagekin；这是高频作者操作。

#### 10. 自然语言操作层

- 在作品里说“回退到去味之前”“重写第 2 章，铺垫足一点”“关闭自动修复”；
- 解析成应用动作，破坏性操作先归档/确认；
- 对标千笔一文 Agent 操作层。
- 注意：先做白名单动作 + 二次确认，不做任意代码执行。

#### 11. 正则 must 契约

- 在现有规则卡之外，增加可编辑的文本契约：`pattern + block/warn + message`；
- 写前/写后确定性复检，block 级直接拦住定稿；
- 对标千笔一文 must 契约。
- 与现有 `mustInclude/mustAvoid` 的区别：正则可执行、可复检、可解释。

#### 12. 真·双模型 A/B 生成

- 一键用两个模型各写同一章 → 匿名盲评 → 选优入库；
- 现在只有“已有版本盲评”，需要先手动换模型重生成；
- 对标 chinese-novelist 的多模型对比建议、Knowrite 的 Agent 级模型配置。

#### 13. Trace 调试台

- 每章每次调用记录：角色/任务/模型/tokens/耗时/提示词规模/响应摘要；
- 能回答“为什么这章写得不好”：是上下文缺了、模型弱、还是审校误判；
- 对标 Knowrite Trace 调试台、NovelClaw 可检查运行产物。
- 注意隐私：本地保存，默认只存元数据与截断摘要，不存完整提示词。

#### 14. 计划级分支预演（Narrative Forecast）

- 在卷/章边界先生成 2–5 个短未来分支，按承诺兑现、钩子强度、伏笔使用、人物主动性、成本打分；选一个再写正文。
- 比“正文 best-of-N”便宜得多，因为大部分坏章在计划层已经坏了。
- 对标 lujih/webnovel-writer-opencode 的 Narrative Forecast、autonovel 的 keep/discard、Re3/DOC 的 plan-then-write。

#### 15. 长跑一致性基准与错误密度

- 建 100–300 章的可复现基准，主动注入漂移故障：死人回归、物品数量变化、时间线矛盾、关系颠倒、提前知情。
- 指标：一致性错误密度（原始/加权/阻断）、伏笔超期率、钩子密度、重复桥段率、AI 腔率、追读代理分。
- 对标 lujih 的 consistency error density、autonovel 的 numeric gates、我们的回归用例。
- 这是把“质量看板”从单章分数升级为“长篇可靠性证明”。

#### 16. 素材来源 / 授权 / 使用追踪

- 素材与灵感卡增加：来源 URL、作者/平台、授权或使用范围、相似度提醒、被哪几章引用。
- 拆书卡保留参考来源与证据；写作时只取 top 3，并在章节里记录“用过哪张卡”。
- 对标 easy-writing 的素材库、StoryMoss 的 corpus assets；也是洗稿/版权风险的防线。

#### 17. 平台 AI 合规包

- 平台规则之外，增加“AI 辅助声明 / 分级提示 / 敏感词 / 移动端排版 / 黄金三章 / 字数区间 / 简介标签”检查。
- 导出包记录 AI 参与范围（哪些章由 AI 起草、哪些人工改过），供作者按平台要求申报。
- 晋江只允许校对/要素/粗纲三类辅助，番茄部分能力限非保底作者；这些应作为平台 profile 的字段，而不是通用提示。
- 对标 Oh Story 的 `story-publish`；比单纯 TXT 导出更接近“能安全发”。

#### 18. 风格方差与多样性 best-of-N

- 监控句长分布、句法模板重复、词汇多样性（MATTR）、跨稿/跨章风格距离；不仅看“AI 腔词表”。
- best-of-N 增加多样性约束（MMR/风格距离），避免多稿越选越像；奖励模型只做 reranker，不把代理分当 oracle。
- 对标 compressed variation / Catch Me / StoryReward / LitBench；外部检测器只作参考，不做“绕过检测器”功能。

### P2：分发、市场与扩展

- **市场扫榜**：Oh Story 已有脚本+作者提供+内置知识三档。建议先做“粘贴/截图榜单 → 聚合报告”，不直接抓平台，降低反爬与合规风险。
- **封面生成**：Oh Story 有封面风格库；可作为可选图像 API 功能，不阻塞核心写作。
- **MSI/Electron/Tauri 安装包**：Pagekin/千笔一文已有桌面安装包；我们目前是便携目录 + 快捷方式。
- **单卷 500 章窗口化**：当前按卷折叠，单卷 500 章仍会一次渲染；需要窗口化/虚拟滚动。
- **Hybrid RAG / rerank**：Knowrite 用 RAG；我们 BM25 在 500 章内够用，超大规模再上向量/重排。
- **世界线分支 / 插件 MCP / Skill 扩展**：ATboy/Oh Story 的方向，适合作为生态能力，不是当前瓶颈。

---

## 五、建议的下一批：V3.6「一致性 2.0」

建议拆成两个小批次，避免一次改太大。

### V3.6a 一致性底座

1. **章节提交账本**
   - `chapterCommit`：正文 hash、审校 hash、摘要、facts、状态 delta、规则账本、索引条目；
   - 正文/审校变化只标记投影 stale，从 commit 重建；
   - 验收：手改正文后不重跑编年史，系统也能识别摘要/facts 已过期，不允许假装“已登记”。

2. **人物状态 as-of 第 N 章**
   - `facts` → `characterStateAt(name, n)`；
   - 写作/审校/紧凑记忆全部按章取状态；
   - 验收：第 10 章后再改第 3 章，第 3 章上下文不出现第 4 章后才发生的位置/关系/知情。

3. **大纲连续性检查**
   - `outline.continuityAudit`：死亡角色、关系时点、物品持有、提前知情；
   - 大纲页显示；严重问题可自动重建或阻断。
   - 验收：已死角色出现在第 N 章 cast，保存/生成时明确报出。

### V3.6b 可验证与作者偏好

4. **审校引文核验 + 争议第三票**
   - issue.quote 逐字回查，标 `verified`；
   - 修复只用 verified 引文；
   - 双审分歧大时只对争议项加第三票。
   - 验收：编造引文被标未核验，不触发自动修复；真实引文正常修复。

5. **全局作者偏好记忆**
   - `authorProfile` 全局存储；
   - 新项目自动带入，可关闭；
   - 设置页可编辑。
   - 验收：新建项目自动带上次题材/文风/视角/章长，且可一键改回默认。

**再往后**：V3.7 作者控制台（技法库/批注/回收站/Trace/正则契约），V4.1 分发与市场（安装包/扫榜/封面）。

**不建议本批做**：市场抓取、封面、安装包、世界线分支。它们价值有，但不解决“长篇一致性”这个核心瓶颈。

---

## 六、参考链接

- Oh Story：https://github.com/zenstory-ai/oh-story-claudecode  
  - 架构：https://github.com/zenstory-ai/oh-story-claudecode/blob/main/docs/architecture.md
- chinese-novelist-skill：https://github.com/PenglongHuang/chinese-novelist-skill
- Pagekin：https://github.com/EthanYoQ/Pagekin
- NovelClaw：https://github.com/iLearn-Lab/NovelClaw
- 千笔一文：https://github.com/GLFzr/QianBi-Novel
- MoShen：https://github.com/M1r0er/moshen
- Knowrite：https://github.com/knoai/knowrite
- AI_NovelWriter：https://github.com/ATboy-web/AI_NovelWriter
- 天命：https://github.com/zy-zmc/tianming-novel-ai-writer
- 马良：https://github.com/Deng-m1/MaliangAINovalWriter
- webnovel-writer：https://github.com/lingfengQAQ/webnovel-writer
- AI_NovelGenerator：https://github.com/YILING0013/AI_NovelGenerator
- AI-Novel-Writing-Assistant：https://github.com/ExplosiveCoderflome/AI-Novel-Writing-Assistant
- autonovel：https://github.com/NousResearch/autonovel
- OpenFic：https://github.com/syrizelink/OpenFic
- novel-studio：https://github.com/Xiaoyangy/novel-studio
- webnovel-writer-opencode：https://github.com/lujih/webnovel-writer-opencode
- Show Me The Story：https://github.com/Nigh/show-me-the-story
- easy-writing：https://github.com/yilujian/easy-writing
- character-arc：https://github.com/uu201/character-arc
- NovelForge：https://github.com/RhythmicWave/NovelForge
- lieflat-less-ai-tone：https://github.com/larashero3-dotcom/lieflat-less-ai-tone
- awesome-novel-agent：https://github.com/modoojunko/awesome-novel-agent
- Long-Novel-GPT：https://github.com/MaoXiaoYuZ/Long-Novel-GPT
- 番茄 AI 写作公告：https://fanqienovel.com/writer/zone/article/7327136545129906238
- 阅文作家助手：https://www.yuewen.com/app/?type=appzj
- 晋江 AI 辅助试行公告（转载）：https://www.chinaz.com/ainews/15508.shtml
- Re3：https://github.com/yangkevin2/emnlp22-re3-story-generation
- LongWriter：https://github.com/THUDM/LongWriter
- WritingBench：https://github.com/X-PLUG/WritingBench
