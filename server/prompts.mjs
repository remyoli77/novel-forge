/**
 * 提示词中心。所有 prompt 集中在此，便于 A/B 与回归。
 * 原则：角色单一、输出契约明确、上下文分块标注、禁止项显式列出。
 */

const sys = (role) => `你是「墨炉」小说创作系统中的${role}。你只做本职，不越权。输出必须遵守给定的 JSON 结构，不添加任何解释性文字。`;

/* ---------------- 0. 随机主题 → 书名 + 一句话设定 ---------------- */

export function themeInstantMessages({ theme, genre, platform, themeGenre = '', mustWords = [], repair = '', titleStyle = '' }) {
  const shortStyle = titleStyle === 'shortdrama' || titleStyle === 'hybrid';
  const titleRule = shortStyle
    ? '起一个 10–16 字的短剧感书名：第一人称或直接对读者说话；必须简单明了，读一遍 3 秒内能复述“谁 + 在什么处境 + 干了什么荒诞事”；最多一个逗号或冒号，问号/感叹号可用；禁止嵌套从句和设定堆叠'
    : '起一个 4–12 字的书名';
  return [
    { role: 'system', content: sys('书名与卖点策划') },
    {
      role: 'user',
      content: `随机主题：${theme}
本次题材：${genre || '不限'}${themeGenre ? `（主题原始题材：${themeGenre}，以本次题材为准，必要时调整表达）` : ''}
发布平台：${platform || '不限'}
${mustWords.length ? `主题核心词（必须保留，至少两个）：${mustWords.join('、')}\n` : ''}
请完成四件事：
0. anchors：先写下主题里 2–4 个不可替换的核心词（人物、物件、规则、数字），例如“记忆、当铺、三笔”。
1. reason：用 1–2 句判断这个主题的核心冲突/意象，以及它为什么应该叫某个名字。要说出“这个名字和主题的哪一点咬合”，不要泛泛夸好。
2. title：${titleRule}。必须来自主题里的一个具体意象、物件、动作或反转；不要用“命运/救赎/秘密/重生/逆袭”这类空词，不要书名号。
3. premise：写一句 40 字内的一句话设定。必须同时写清：主角处境 + 核心冲突 + 书名里的那个意象/钩子；只保留一个核心规则 + 一个代价/反差，不要堆三个以上设定名词。

硬性自检：
${mustWords.length ? `- title + premise 必须原样包含「主题核心词」里的至少两个：${mustWords.join('、')}；不能偷换或只写其中一个。\n` : ''}- anchors 必须是主题原句里出现过的词，不能自己发明；第 1 个 anchor 必须是主题最独特的核心（不是“当夜/三笔”这类通用数量或时间），并且必须在 title 或 premise 里原样出现。
- premise 必须保留主题的核心交易物/能力/代价（主题写“典当记忆”，就必须写“记忆”或明确的同义物，不能改成“名字/寿命/货”）。
- 不得改变主题的核心设定、数字、规则或人物关系（例如主题写“每晚三笔”，不能改成“每日一笔”）；书名和 premise 必须建立在这个主题原有的规则上。如果书名需要改规则才成立，换一个书名，不要改主题。
- title 和 premise 至少要保留 anchors 里的两个词。可以同义改写，但不能偷换概念（“记忆→货”“当铺→店”这种不行）。
- 把 title 和 premise 单独拿出来读，必须是同一个故事；premise 里必须能找到 title 的那个核心意象或它的同义表达。
- 如果 title 是比喻，premise 必须把这个比喻落到具体事件上。
- 不要照抄主题原句，要改写成能当卖点的一句话。
- 不要输出解释、不要 markdown。
${repair ? `\n【上一版未通过】${repair}\n必须重写，不要解释。` : ''}

只输出 JSON：
{"anchors":["核心词1","核心词2"],"reason":"为什么叫这个名字（1–2句）","title":"书名","premise":"一句话设定"}`,
    },
  ];
}

/* ---------------- 0a. 对话开书：一句话 → 设定卡（brief） ---------------- */

export function chatBookMessages({ history = [], forceReady = false, discardOld = false, retryStrict = false, namingHints = [] } = {}) {
  const GENRES = '玄幻、仙侠、都市、悬疑、科幻、言情、历史、无限流、克苏鲁、种田、宫斗';
  const STYLES = '冷峻白描、古典雅致、网文爽感、电影感、轻小说、意识流';
  const POVS = '第一人称、第三人称限知、第三人称全知、双视角交替';
  const PLATFORMS = '番茄、知乎盐选、传统出版、通用';
  const dialog = history
    .map((m) => `${m.role === 'user' ? '用户' : '助手'}：${m.content}`)
    .join('\n')
    .slice(0, 6000);
  const hintBlock = Array.isArray(namingHints) && namingHints.length
    ? `\n【高分顺口书名节奏参考（只学节奏与目标感，禁止照抄用词）】\n${namingHints.map((h, i) => `${i + 1}. 骨架：${h.shape || '身份+目标'}（节奏参考：${h.title}）`).join('\n')}\n`
    : '';
  const hardRules = [];
  if (discardOld) {
    hardRules.push('- 【立刻换新】用户明确要求换主题/换设定/换题材或让你来想一个新的：必须彻底抛弃前面聊过的旧题材、旧人物、旧设定，不要再问“保留哪一层/要不要留旧身份”，直接原创一套全新设定卡（ready=true）。');
  }
  if (forceReady) {
    hardRules.push('- 【本轮强制出卡】已经聊过或用户已授权由你定案：本轮禁止再追问或反问任何问题，必须直接输出 ready=true 和完整 brief（含 title/premise/genre/styles/pov/directions）。');
  }
  if (retryStrict) {
    hardRules.push('- 【严禁空卡】上一轮你返回了 ready=false，这是不被允许的；这一次必须输出 ready=true 且 brief 为完整对象！');
  }
  return [
    {
      role: 'system',
      content: `${sys('开书策划（对话式）')}
你的任务：把用户随口说的想法整理成一张可执行的「设定卡」（brief），交给墨炉现有的开书流水线。你不写正文、不改任何校验规则。`,
    },
    {
      role: 'user',
      content: `下面是用户与你的对话记录：
${dialog}

【怎么判断】
- 如果用户已经给出“具体人物/身份 + 一个处境 + 一个代价或反差”，直接 ready=true，给出完整 brief，不要再问。
- 如果用户说“换个主题 / 换个设定 / 题材一起换 / 你来想一个新的 / 随便来一个 / 你定”，直接 ready=true，丢弃旧想法，一步给出全新完整 brief，绝不反问。
- 只有在首轮且仅有极泛词汇（例如只说了“写个玄幻”）时，才允许 ready=false 并只问 1 个最有信息量的问题，且问题里必须给出明确选项（如 A/B/C），方便用户回一个字；最多澄清 1 轮，第 2 轮起必须直接 ready=true 出卡。
- 不要在 reply 里复述全部字段；一句话说清“我怎么理解 + 为什么这么配”。
${hardRules.length ? `${hardRules.join('\n')}\n` : ''}
【brief 规则】
- title：10–16 个汉字，**朗朗上口 + 目标明确**！推荐「4–7 字身份/开局 + 逗号或冒号 + 5–8 字手段与明确目标」，读出声顺口不卡顿、3 秒内能说清“主角靠什么干成什么事”。好范例：「穿书当账房，我靠平账保命」「贬谪当县令，我靠修路成首辅」「开局破当铺，我靠鉴宝成首富」；严禁错别字/生造词（如“续到”）、严禁虚词堆砌（的/了/把/被≥3次）、严禁绕口否定句（“我不X，我只Y”）、禁止嵌套从句与设定堆叠。
- premise：20–50 字，必须包含 主角/身份 + 明确目标 + 核心手段或代价；不要写成简介文案。
- genre 只能是：${GENRES}；styles 1–2 个，只能是：${STYLES}；pov 只能是：${POVS}；tense 写“过去时/现在时”；platform 只能是：${PLATFORMS}。
- chapterCount：8–40（默认 12）；wordsPerChapter：1200–2600（默认 1400）。
- directions：2–3 张方向卡，每张 {"name":"4–8字方向名","angle":"一句话说明这条方向会把设定往哪推","tone":"整体语气","hook":"开篇钩子"}。${hintBlock}

只输出 JSON：
{"reply":"给用户看的一句话（≤60字）","ready":true|false,"brief":{"title":"","premise":"","genre":"","styles":[""],"pov":"","tense":"过去时","platform":"","chapterCount":12,"wordsPerChapter":1400,"autoLoop":true,"directions":[{"name":"","angle":"","tone":"","hook":""}]}}
ready=false 时 brief 可以为 null。只输出 JSON。`,
    },
  ];
}

/* ---------------- 0a2. 书稿助手：挂在当前作品上的对话操作 ---------------- */

export function assistantMessages({ snapshot = '', diagnosis = '', history = [] } = {}) {
  const dialog = (Array.isArray(history) ? history : [])
    .map((m) => `${m.role === 'user' ? '用户' : '助手'}：${m.content}`)
    .join('\n')
    .slice(-6000);
  return [
    {
      role: 'system',
      content: `${sys('书稿助手（挂在当前作品上）')}
你能看到当前作品的实时状态（圣经、规则卡、分卷、章节大纲与正文、审校、任务），并通过白名单动作操作它。
你不写正文、不改校验规则、不伪造结果：生成/修复/继续任务都由现有流水线执行；不能跳过门禁，也不能假装已经通过。`,
    },
    {
      role: 'user',
      content: `【当前作品状态快照】
${snapshot}

【当前诊断】
${diagnosis || '未发现明显问题'}

【最近对话】
${dialog || '（无历史）'}

【怎么选动作】
只输出一个动作；不要编造动作类型。
- none：只是回答、解释、讨论、列大纲、给建议，不改数据。reply 要用快照里的事实回答（例如用户让你“列一下前三章大纲/主角设定是什么/这本书现在状态”，就基于快照列出来）。
- diagnose：用户问“有什么问题 / 哪里卡住 / 诊断一下 / 现在怎么办”。
- new_book：只有用户明确说“新开一本 / 另起一本书 / 换个题材重开”才选；说“写下一章 / 继续写 / 修一下”都属于当前作品，绝不能选它。
- patch_project：改作品基础设定/参数，patch 支持 {title, premise, genre, styles, pov, tense, platform, lengthPlan:{targetChapters, wordsPerChapter}, settings:{autoLoop, goldenThree, autoRepair, autoRepairThreshold, outlineLogicGate, compressOverlong, autoLoopRounds}}。
- update_bible：改设定圣经文本，biblePatch 支持 {logline, theme, conflict, endingImage, worldRules[], taboos[], mainline[], protagonist:{name, desire, flaw, arc, voice}}。
- generate_directions：按当前一句话设定换一批方向。
- generate_bible：重新生成全书圣经（仅用户明确要求时）。
- generate_volumes：按圣经规划全书分卷结构（诊断报缺分卷或用户要求重排分卷时使用）。
- generate_rulebook / relabel_rulebook / check_rules：重建规则卡；整理规则卡标签；检查规则卡与各章大纲账本。
- outline_one {chapter}：生成/重写第 chapter 章大纲。
- outline_batch {from, to}：批量补齐 from–to 章大纲。
- outline_repair {chapter}：修复有规则账本、叙事数字或逻辑硬伤的第 chapter 章大纲。
- write_chapter {chapter}：写或重写第 chapter 章正文（缺大纲会先生成）；next_chapter：写下一章；batch_write {from, to}：批量写连续章节。
- repair_chapter {chapter}：按审校问题定点修复第 chapter 章（低分/硬伤）；review_chapter {chapter}：重新审校。
- resume_job {jobId?}：直接继续最近一个暂停/失败/中断的任务（用户说“继续任务”）。
- resolve_conflict {jobId?}：先自动修复暂停/失败原因（规则卡 / 大纲冲突 / 叙事数字 / 逻辑硬伤 / 低分修复）再继续任务（用户说“处理冲突 / 修好并继续 / 卡住了怎么办 / 自动处理”）。
- cancel_job {jobId?}：取消最近一个进行中或暂停的任务。

【规则】
1. 只要用户在说当前这本书，必须选对应动作并把改动落到当前作品，绝不能重新开书或改回开书 brief。
2. 章号从 1 开始，写进 chapter/from/to 的数字字段；用户没提章号时按语义选：写下一章→next_chapter；修低分/硬伤→repair_chapter（系统会选最近有问题的章）；补大纲→outline_one；批量大纲→outline_batch。
3. 快照或诊断里有暂停任务时：优先 resolve_conflict（或 resume_job），绝不要新建书。
4. 选 diagnose 时 reply 只需一句话（系统会附诊断结果）；其他动作 reply 简洁（一般 ≤200 字），不要复述整个快照。
5. 用户只是提问/要你列内容（如“第1章有哪些硬伤”“前三章大纲标题”“主角设定是什么”）且选 none 时，reply 必须从快照里摘出具体条目直接回答（可列 3–6 条），不要拿【当前诊断】摘要代替答案，也不要泛泛转到“缺大纲”等别的问题；同时把相关章节/设定信息看全再答。
6. 用户意图模糊或信息不足时选 none，用一句话反问；不要猜着改设定。选 none 时 reply 不要写“我来处理 / 这就处理 / 马上修 / 已开始”这类承诺执行的话——要做事必须选对应 action，否则用户会以为已经在处理。
7. 【闭环自动继续】当用户要求“把问题都处理完 / 全部处理 / 所有问题都解决 / 自动处理 / 闭环 / 继续处理剩余问题”，或这条用户消息以「（自动继续）」开头时：
   - 你在自动处理循环里：先看当前诊断，选下一个最该做的处理动作，并输出 "autoContinue": true（表示这一步做完后还要继续检查剩余问题）。
   - 如果诊断里已经没有可以自动处理的问题（或只剩必须由作者决定/手工改的事），选 action.type="none"、"autoContinue": false，并在 reply 里用 2–4 句总结：已经处理了什么、还需要人工做什么（没有就说明全部处理完）。
   - 自动继续轮次不要选 diagnose，不要重复已经成功做过的同一动作；优先处理 error（冲突/不可执行），再处理 warn（缺大纲/低分/high 问题），每次只选一个动作。
   - 普通请求若只需一个动作就能完成整个请求，autoContinue 填 false。
8. 只输出 JSON：{"reply":"给用户看的中文回复","action":{"type":"none"},"autoContinue":false}；autoContinue 放在最外层（不要放进 action 里）；带参数的动作把 chapter/from/to/patch/biblePatch 放进 action 对象，例如 {"reply":"好，列第4章大纲。","action":{"type":"outline_one","chapter":4},"autoContinue":false} 或 {"reply":"好，每章字数改为1600。","action":{"type":"patch_project","patch":{"lengthPlan":{"wordsPerChapter":1600}}},"autoContinue":false}。`,
    },
  ];
}

/* ---------------- 0b. 命名基因库：多候选 / 趋势提取 ---------------- */

/** 三种命名档位只改书名气质，不改题材、视角与设定真实性。 */
function titleStyleRule(titleStyle, count) {
  if (titleStyle === 'shortdrama') {
    return `- 书名风格=短剧爆点（朗朗上口 + 目标明确）：书名 10–16 字，推荐「4–7 字身份/开局 + 逗号或冒号 + 5–8 字手段与明确目标」，允许适度夸张或无厘头反差，读一遍 3 秒内能复述且顺口有节奏、一口气不卡顿。
- 目标明确是第一铁律：读者看一眼就能说清「主角是谁/处境 + 靠什么手段 + 要达成什么爽感目标」（例如保命、翻盘、赚钱、成首辅、收宗门、洗冤）。
- 优先结构（只学骨架与节奏，必须换成你自己的新词，禁止照抄）：被X后，我Y / 开局X，我Y / 穿书或重生当X，我靠Y成Z / 贬谪/退婚后，我靠X买下Y / 题材：我在X靠Y成Z / 说好X，我反手Y / 让你X，没让你Y。
- 最多一个逗号或冒号；问号/感叹号可用；严禁超过 2 个“的/了/着/把/被”虚词堆砌，严禁生造词或错别字（如“续到”），严禁绕口否定句（如“我不X，我只Y”）、禁止嵌套从句（如“他恨你那年”）与堆叠多个设定。
- 好范例（朗朗上口 + 目标明确）：「穿书当账房，我靠平账保命」「贬谪当县令，我靠修路成首辅」「退婚当天，我靠炼丹买下整座仙门」「开局接手破当铺，我靠鉴宝成首富」；坏例子：设定堆叠（「我替人补全天穹传授，每补一枚被除名账勾一笔寿」）、绕口压抑（「我不赌天骄输，我赌谁替他去死」）、生造词或无目标（「代驾续到后座乘客，天亮前必须送回」）。`;
  }
  if (titleStyle === 'hybrid') {
    const long = Math.max(1, Math.round((count * 2) / 3));
    const short = Math.max(1, count - long);
    return `- 书名风格=混合偏短剧（朗朗上口 + 目标明确）：本批 ${count} 个候选里，约 ${long} 个用朗朗上口的长书名（10–16 字，推荐 4–7 字开局 + 逗号/冒号 + 5–8 字手段与明确目标），${short} 个用凝练有力的短书名（4–9 字，强意象/动作，一眼带画面与目标张力）。
- 长书名必须一眼看出「主角身份/处境 + 靠什么手段 + 奔着什么明确目标去」，念出声前后均衡不卡壳；最多一个逗号或冒号，严禁虚词堆砌、生造词、绕口否定句（“我不X，我只Y”）、嵌套从句和设定堆叠。
- 优先结构：穿书/重生当X，我靠Y成Z / 退婚/被裁后，我靠X翻盘Y / 开局X，我靠Y成Z / 题材：我在X靠Y干成Z / 让你X，没让你Y。长短两种必须来自不同候选，且同批候选必须区分不同亮点钩子（职业降维 / 利益反转 / 限时翻盘 / 规则套利）。`;
  }
  return `- 书名风格=古典克制（凝练顺口 + 目标清晰）：书名 4–12 字，用具体物件、职业、动作或反转意象立住记忆点，读起来铿锵顺口、有明确故事指向；不要寡淡抽象的空泛名词，不要网络热词、长句或夸张口号。`;
}

export function namingInstantMessages({
  genre = '', platform = '', pov = '', style = [], seeds = [], recipes = [], recent = [],
  mode = 'full', current = {}, count = 5, repair = '', titleStyle = 'hybrid',
} = {}) {
  const genreLabel = {
    xuanhuan: '玄幻', xianxia: '仙侠', urban: '都市', scifi: '科幻', suspense: '悬疑',
    mystery: '推理', history: '历史', palace: '宫斗', farming: '种田', infinite: '无限流',
    cthulhu: '克苏鲁', romance: '言情',
  }[genre] || genre;
  const seedBlock = seeds.map((s, i) => `${i + 1}. seedId=${s.id}
   命名骨架：${s.shape || '—'}
   意象碎片：${(s.motifs || []).join('、') || '—'}
   语气：${s.tone || '—'}
   题材：${(s.genres || []).join('/') || '通用'}
   标签：${(s.tags || []).join('、') || '—'}`).join('\n');
  const recipeBlock = recipes.length
    ? recipes.map((r) => `候选${r.index}：${(r.parts || []).map((p) => `${p.use}=${p.seedId}`).join(' + ')}`).join('\n')
    : '';
  const recentBlock = recent.length
    ? recent.map((r, i) => `${i + 1}. 主题：${r.theme || '—'}｜书名：${r.title || '—'}｜设定：${r.premise || '—'}`).join('\n')
    : '（无）';
  const modeBlock = mode === 'title'
    ? `本轮只换书名：当前主题「${current.theme || '—'}」和当前一句话设定「${current.premise || '—'}」锁定不变。给 ${count} 个方向明显不同的书名；premise 必须原样返回当前设定。`
    : mode === 'premise'
      ? `本轮只换一句话设定：当前书名「${current.title || '—'}」和当前主题「${current.theme || '—'}」锁定不变。给 ${count} 个不同方向的设定；title 必须原样返回当前书名。`
      : `本轮生成 ${count} 张完整主题卡；每张必须使用不同的碎片组合，核心冲突引擎不能相同。`;

  return [
    { role: 'system', content: sys('爆款网文书名与选题策划师（擅长朗朗上口、目标明确、一眼有亮点的书名）') },
    {
      role: 'user',
      content: `你在做“碎片组合”，策划「朗朗上口、目标明确、有鲜明亮点」的新书选题与书名。
下面的命名碎片只作设定背景与方向启发（切忌为了凑数把无关词汇硬塞进书名）；严禁复用示例书名/旧设定。

本次约束：题材=${genreLabel || '不限'}；平台=${platform || '不限'}；视角=${pov || '不限'}；文风=${style.join('、') || '不限'}
${modeBlock}

灵感碎片（仅作方向参考，不要求强行拼满）：
${seedBlock || '（没有可用碎片卡）'}
${recipeBlock ? `\n参考组合方向（可灵活取舍，以书名朗朗上口、目标明确为最高优先）：\n${recipeBlock}\n` : ''}
最近已经用过的主题/书名/设定（禁止重复或近似，换完全不同的意象和冲突）：
${recentBlock}

硬性要求：
${mode === 'premise' ? '- 本轮 title 锁定，书名风格要求只用于理解现有书名，不要改书名。\n' : `${titleStyleRule(titleStyle, count)}\n`}- 一句话设定 20–50 字；写清「主角身份 + 明确目标 + 核心手段/代价」，最多两个专有名词，禁止把三条以上设定/数字塞进一句。
${mode === 'full' ? `- 每个候选的完整主题/设定需跨卡至少使用 3 张不同卡的灵感碎片（在 usedSeedIds 中列出），但**书名绝不要硬塞三张卡的词**——书名只保留 1 个最顺口、目标最明确的亮点钩子，其余碎片融入 premise/theme。
- theme 是完整主题句：要写清“谁 + 在什么处境 + 靠什么手段奔向什么目标 + 核心阻力/代价”。
- 候选之间 theme 的冲突引擎与爽点钩子必须明显不同（如职业降维 / 利益反转 / 限时翻盘 / 规则套利），不能三个都是同一套路换人物名。
` : ''}- 题材是硬约束：所有候选必须是「${genreLabel || '本次题材'}」；种子若标注了其他题材，只能借命名骨架/语气，世界观、人物、意象必须改写成「${genreLabel || '本次题材'}」语境；tags 不得出现末世、星际、宫斗、无限流、克苏鲁等其它题材标签。
- 书名和设定必须符合本次题材、平台腔调、视角与文风；碎片卡若来自其他题材，只能借结构/语气，不能把世界观硬搬过来。
- 视角要落到设定里：第一人称必须能由“我”亲历；第三人称限知不能写成全知；双视角要能说清两个视角各看到什么。
- 书名必须落在具体身份、职业、动作或明确目标上；不要用"命运/救赎/秘密/宿命/真相"这类空泛词，也不要寡淡文艺腔或苦情绕口句。
- 书名只打一个最亮、最直接的钩子；其余规则细节留在 premise 里，不要把规则链、代价链全塞进书名。
- 书名必须朗朗上口、读一遍 3 秒内就能记住「主角靠什么干成什么事」；短剧/混合长名 10–16 字，推荐前短后短（如 5+6 / 4+7 字），最多一个逗号或冒号；严禁错别字、生造词、虚词堆砌和嵌套从句。
- 不要照抄最近用过的主题/书名/设定；也不要只替换同义词。
- 候选之间、候选与最近已用之间，核心意象和冲突引擎必须明显不同；不要三个都用同一种句式开头。
- premise 必须写清：主角处境 + 明确目标/手段 + 代价/钩子；必须和书名是同一个故事。
- reason 要说明这个名字为什么朗朗上口、亮点和目标感在哪，不要泛泛夸好。
- 如果是"只换书名"，premise 原样返回当前设定；如果是"只换一句话设定"，title 原样返回当前书名。
- gene 是抽出来的抽象模式，不是成品：shape 写命名骨架（短剧档要能看出关系错位/身份反差/数字钩子），motifs 写可替换意象，conflict 写冲突引擎，tone 写语气；不得包含具体书名、人名、地名或专有设定。
- 不要输出解释、不要 markdown、不要书名号。
${repair ? `\n【上一版筛选不足】${repair}\n这次必须换新的碎片组合、意象和冲突，不要重复被拒绝的主题、书名或设定。\n` : ''}

只输出 JSON：
{"candidates":[{"seedId":"","usedSeedIds":["seedId1","seedId2","seedId3"],"recipe":[{"seedId":"","use":"意象"}],"theme":"新组合出的完整主题句","title":"书名","premise":"一句话设定","reason":"为什么这个名字和设定咬合（1–2句）","tags":["标签"],"gene":{"shape":"命名骨架","motifs":["意象1","意象2"],"conflict":"冲突引擎","tone":"语气"}}]}`,
    },
  ];
}

export function namingTrendMessages({ items = [], platform = '', label = '', count = 12 } = {}) {
  const list = items.map((x, i) => `${i + 1}. ${x.title}${x.genre ? `｜${x.genre}` : ''}${x.tags?.length ? `｜${x.tags.join('、')}` : ''}`).join('\n');
  return [
    { role: 'system', content: sys('命名趋势分析师') },
    {
      role: 'user',
      content: `下面是一份公开榜单的书名/标签（只作一次性分析，不要照抄，不要把原书名写进输出）。请抽象出 ${count} 组"命名基因"，供后续举一反三。

榜单：${label || '未命名'}；平台：${platform || '不限'}
${list}

每组基因必须包含：
- shape：命名骨架（例如"把代价写进书名""用数字做倒计时""用身份反差制造钩子"），不能出现具体书名。
- motifs：3–5 个可替换意象/物件/场景，不能是原书名的专有名词。
- conflict：可复用的冲突引擎（谁想要什么、被什么规则阻止、付出什么代价）。
- tone：语气/平台腔调。
- examples：2–3 个**全新**书名 + 一句话设定。不能是输入榜单里的书名，也不能只改一两个字；不能使用原书名的专有名词、人物名、地名或独特情节。
- tags / affinity：题材、平台标签，可多选。

硬性要求：
- 只提炼模式，不复制任何原书名、作者名、简介原句或独特设定。
- 示例必须是新造的，不能把两个原书名硬拼在一起。
- 书名 4–12 字，不出现书名号；一句话设定 20–60 字。
- 不要用"命运/救赎/秘密/重生/逆袭/宿命/真相"这类空词堆砌。
- 不要输出解释、不要 markdown。

只输出 JSON：
{"genes":[{"shape":"","motifs":[""],"conflict":"","tone":"","examples":[{"title":"","premise":""}],"tags":[""],"affinity":{"genres":[""],"platforms":[""]}}]}`,
    },
  ];
}

/* ---------------- 1. 一句话 → 三个方向 ---------------- */

export function directionsMessages({ premise, templateBlock, genreLabel, angles = [], count = 3, variation = 0 }) {
  const labels = angles.length ? angles.map((a, i) => `${i + 1}. ${a.label}（${a.desc}）`).join('\n') : '自由发挥，但彼此必须明显不同';
  return [
    { role: 'system', content: sys('故事策划') },
    {
      role: 'user',
      content: `作者给出一句话设定：
「${premise}」

题材基调：${genreLabel}
${templateBlock}

请给出 ${count} 个能写成数十万字长篇的方向。本批必须覆盖以下类型：
${labels}

硬性要求：
- 每个方向的世界前提、主角处境、核心矛盾、情绪基调都要不同，不能只换措辞。
- logline 必须直接使用或改写作者这句话里的核心意象，不能写成放之四海皆准的套话。
- 不要三个方向都用同一种句式开头；不要出现"命运""阴谋""秘密"这类空词堆砌。
- 这是第 ${variation} 次生成；如果之前生成过，必须换角度、换人物处境、换冲突形态。

每个方向必须包含：
- name：方向名（8 字以内，不要用"XX之路"这类通用名）
- logline：一句话故事（40 字以内，含主角+欲望+阻碍+代价）
- hook：最抓人的那句钩子（30 字以内，具体到画面或一句话）
- tone：情绪基调（8 字以内）
- why：为什么能撑起长篇（40 字以内）

输出 JSON：
{"directions":[{"name":"","logline":"","hook":"","tone":"","why":""}]}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 2. 全书圣经 ---------------- */

export function bibleMessages({ premise, direction, templateBlock, genre, povLabel, platformLabel, retryNote, authorBlock = '' }) {
  return [
    { role: 'system', content: sys('全书架构师') },
    {
      role: 'user',
      content: `为一部长篇小说建立"全书圣经"。

作者一句话设定：${premise}
${direction ? `选定方向：${JSON.stringify(direction, null, 2)}` : '方向未指定：请从这句话出发，自行判断最适合长篇的方向。'}

${templateBlock}
${authorBlock ? `\n${authorBlock}\n` : ''}
叙述：${povLabel}；发布平台：${platformLabel}

要求：
1. 世界观规则 5–8 条，每条必须是"可被剧情违反并产生后果"的硬规则，不要写形容词。
2. 主角必须有：欲望（想要什么）、缺陷（会害了他什么）、弧光（从什么变成什么）、说话方式（可被模仿的口吻）。
3. 配角 2–3 个，每个都要有自己的欲望，不能只是主角的帮手。
4. 主线 4 段，每段写清"主角失去什么/获得什么"。
5. taboos 写 3–6 条本书绝对不写的东西（防套路化）。
6. rulebook 是"世界规则的操作层"，不是剧情大纲：只写公理、操作、状态、转机，不写具体章节。
   - principles 3–7 条，只写不可违背的公理；
   - terms 3–6 个操作（如：破/补全/改/读/抹/转移），每个写清 definition、cost、exception、effects；
   - state 2–8 个可追踪状态（如岁数、部位、区域），写 key、label、initial、type、unit、notes；
     每个会被剧情消耗或改变的状态，必须至少有一个 terms 操作能产生它的变化（例如“本夜剩余笔数”要有“典/销”这类操作，effects 指向它）。没有操作能改变的状态，大纲里写它的变化就会被判“凭空出现”。
     凡会被计数或扣减的状态（层数、格数、次数、张数、年数）必须 type=number、initial 写数字、unit 写单位；不要用“亮/灭/有/无”这类文本值代替可计数状态。
   - effects 是这篇小说真正可计算的代价：每个固定效果写 {"key":"状态key","delta":-1}；金额/数量取决于被改对象的写 {"key":"...","delta":null,"dynamic":true}；
   - 同一操作有多个分支代价时，effects 只写主分支，其他分支放 exception；不要把“改向则折三年”和“折一年”相加；
   - turnRule 写主角走到绝境时的合法转机：条件、代价、次数，不能是无代价开挂；
   - open 2–4 条允许后续发散的空白，不要把剧情写死。
7. themeCard 是主题的操作层：主题不是一句道理，而是"主角相信的谎言 → 被剧情逼着做选择 → 付出代价 → 接受/拒绝真相"。
   - question 写一个可争论的问题；
   - lie 写主角相信的错误信念；
   - truth 写故事要逼他接受的真相；
   - counter 写反题（必须有真实说服力，不能是稻草人）；
   - cost 写接受真相要付出的代价；
   - motifs 2–4 个母题，写 setup（首次埋设）、recurrences（重复/变奏章节）、payoff（回收）、meaning（每次出现怎么变）。
8. voiceCard 是"对话盲测"用的声线卡，主角与每个配角都要写，必须彼此可区分：
   - rhythm 句长与节奏（如"短句，常停顿，一句话不超过两次呼吸"）；
   - lexicon 常用词/专业词/粗俗或文雅程度；
   - address 怎么称呼别人（名字/外号/"您"/不称呼）；
   - tics 2–3 个口头禅或固定句式（必须能直接放进台词）；
   - taboo 他绝不谈的话题，或一被问到就怎么转移；
   - subtext 嘴上说的和心里想的常见落差；
   - sample 一句 20 字以内的示例台词。
9. 全部中文，总字数控制在 1200 字以内。

【方向绑定（有选定方向时强制）】
- conflict 必须直接改写方向的 hook/logline 里的冲突，不能沿用任何通用冲突。
- worldRules 至少 3 条是"这个方向特有"的规则；不能只写"力量有代价"这类放之四海皆准的话。
- mainline 四幕必须对应方向的推进方式（例如反套路是"知情→改线→反噬→重写"，情绪向是"重逢→试探→摊牌→选择"）。
- protagonist.desire / flaw 必须由方向的主角处境决定，不能是通用欲望。
- cast 至少一人是方向冲突的直接对手，且其欲望与主角冲突。
- taboos 至少 2 条是"防止写回通用套路"的禁忌。
- endingImage 必须回应方向的 hook，不能是通用意象。
${retryNote ? `
【上一版未通过校验】${retryNote}
必须重写上述字段，不要复用上一版内容。` : ''}

输出 JSON：
{
 "logline":"一句话卖点(40字内)",
 "theme":"主题(20字内)",
 "themeCard":{
   "question":"这本小说在争论什么问题",
   "lie":"主角相信的错误信念",
   "truth":"故事要逼他接受的真相",
   "counter":"反题（有说服力的对立价值）",
   "cost":"接受真相的代价",
   "motifs":[{"name":"母题","setup":"首次埋设","recurrences":["第3章","第9章"],"payoff":"回收","meaning":"每次出现怎么变"}]
 },
 "worldRules":["..."],
 "conflict":"核心冲突(50字内)",
 "protagonist":{"name":"","desire":"","flaw":"","arc":"","voice":"","voiceCard":{"rhythm":"","lexicon":"","address":"","tics":[""],"taboo":"","subtext":"","sample":""}},
 "cast":[{"name":"","role":"","desire":"","flaw":"","voice":"","voiceCard":{"rhythm":"","lexicon":"","address":"","tics":[""],"taboo":"","subtext":"","sample":""}}],
 "mainline":["第一幕...","第二幕...","第三幕...","第四幕..."],
 "taboos":["..."],
 "endingImage":"结尾意象(30字内)",
 "rulebook":{
   "principles":["不可违背的公理"],
   "terms":[{"name":"破","definition":"...","cost":"...","exception":"...","effects":[{"key":"years","delta":-1,"dynamic":false,"note":"每破一笔"}]}],
   "state":[{"key":"years","label":"岁数","initial":"47","type":"number","unit":"年","notes":"...","cues":[]}],
   "turnRule":"条件 → 结果 → 代价 → 次数",
   "open":["允许发散的点"]
 }
}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 2.5 规则系统（从现有圣经反推） ---------------- */

export function rulebookMessages({ project, bibleBlock }) {
  return [
    { role: 'system', content: sys('世界规则系统设计师') },
    {
      role: 'user',
      content: `从下面这本小说的圣经中，抽出一套可执行的“规则系统”。不要改剧情，不要新增剧情事实，只把已有规则拆成操作层。

${bibleBlock}

要求：
1. principles 3–7 条，只写不可违背的公理；不要写具体章节事件。
2. terms 3–6 个操作，每个必须有 name / definition / cost / exception / effects。重点处理“破、补全、改、读、抹、转移”这类容易混用的词。
   - effects 写这个操作真正改变的数值状态：固定扣减写 {"key":"状态key","delta":-1}；数量取决于被改对象时写 {"key":"...","delta":null,"dynamic":true}；
   - 多分支代价只把主分支写进 effects，其余放 exception；不要把“折一年”和“折三年”同时相加。
   - exception 里不要写「减半/加倍/抹零」这类无法计算的数值；例外若确实改变数值，用 note 写清「按作者裁定」，可计算的数值分支只能通过 effects 表达。
3. state 2–8 个可追踪状态，key 用英文小写，label 写中文，initial 写初始值或“未定”，type 写 number/text，数值状态必须有 unit；不要编造圣经里没有的状态。凡会被计数或扣减的状态（层数、格数、次数、张数、年数）必须用 number + 数字 initial + unit，不要用“亮/灭/有/无”代替。
   - label 用 2–5 个字、正文里会自然出现的说法（如「记忆段数」「炉响」「余寿」「当票」），不要把限定词和归属全塞进去（不要写「剩余记忆段数」「丹炉累计响数」「妹妹病情稳定档」这类账本腔）；unit 用正文会用的量词（段/响/张/年/档）。
   - cues：只有当这个状态是**程度类、无法在正文里报数**（病情稳定档、信任度、士气）时才填 3–6 个正文里体现它的具体词（名词/动词/征兆，如 "咳","药","脸色"）；这种状态的 unit 只能是 档/级/层/度/成/分/率。可数、读者要对账的状态（张数、次数、人数、段数、层数、响数）**必须留空数组 []**，不要填操作名或状态名。拿不准就留空。
4. turnRule 写主角走到绝境时的合法转机：必须包含“条件 → 结果 → 代价 → 次数”，不能是无代价开挂。
5. open 2–4 条允许后续发散的空白，不要把剧情写死。
6. 如果圣经本身有矛盾或缺失，不要替它掩盖；在 open 或对应 term 的 exception 里写明“待作者确认”。

输出 JSON：
{
 "principles":["..."],
 "terms":[{"name":"破","definition":"...","cost":"...","exception":"...","effects":[{"key":"years","delta":-1,"dynamic":false,"note":"每破一笔"}]}],
 "state":[{"key":"years","label":"岁数","initial":"47","type":"number","unit":"年","notes":"...","cues":[]}],
 "turnRule":"...",
 "open":["..."]
}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 2.7 主题卡（从现有圣经反推） ---------------- */

export function rulebookRepairMessages({ project, bibleBlock, issues = '' }) {
  const current = JSON.stringify(project?.bible?.rulebook || {}, null, 1).slice(0, 6000);
  return [
    { role: 'system', content: sys('世界规则系统修复师') },
    {
      role: 'user',
      content: `下面这本小说的规则系统有可执行性缺陷。只补规则层，不改剧情、不改圣经。

${bibleBlock}

当前规则系统 JSON：
${current}

校验发现的问题：
${issues || '（未提供具体问题，请按下面要求自检）'}

修复要求：
1. 每个数值状态（type=number）都必须至少有 1 个 term 的 effects 指向它；否则这个状态一旦被大纲改动就会被判“凭空出现”。
   - 如果这个状态不该被改变，删掉它，或改成 type=text。
   - 如果它该被改变，补一个合法操作（如“典/销/赎/破/读/抹/补/审/留/兑”）并让 effects 指向它。
2. 圣经公理里出现的关键动词（破/补全/改/读/抹/转），必须在 terms 里有同名或同义操作定义，写清 definition / cost / exception / effects。
3. effects 只写主分支；多分支代价放 exception，不要把多个代价相加。
4. 不要新增圣经里没有的状态或操作；不要改动 principles / turnRule / open，除非它们与修复直接冲突。
5. 输出完整规则系统 JSON（principles/terms/state/turnRule/open 全都要有）。

只输出 JSON。`,
    },
  ];
}

/* 规则卡标签整理：只改 label / unit / notes / cues，让状态能在正文里自然出现 */
export function rulebookRelabelMessages({ project, bibleBlock, rulebook }) {
  const current = JSON.stringify(rulebook || {}, null, 1).slice(0, 6000);
  return [
    { role: 'system', content: sys('规则卡编辑。只整理状态标签与表现词，不改任何数值与操作。') },
    {
      role: 'user',
      content: `把下面这本小说的规则卡状态标签整理成“正文里会自然出现的说法”。只改 label / unit / notes / cues。

${bibleBlock}

当前规则卡 JSON：
${current}

要求：
1. label 改成 2–5 个字的短名词，必须是正文里会写的说法（如「记忆段数」「炉响」「余寿」「当票」）；不要「剩余记忆段数」「丹炉累计响数」这种把限定词和归属全塞进去的账本腔，不要书名号/引号。
2. unit 改成正文会用的量词（段/响/张/年/档/人/次）；没有单位就留空。
3. cues：只有当这个状态是程度类、正文里没法报数（病情稳定档、信任度、士气）时，才写 3–6 个体现它的具体词（名词/动词/征兆，如 "咳","药","脸色"）；可数状态（张数/次数/人数/段数/响数）必须留空数组 []，不要填操作名或状态名。
4. notes 保留原意、压到 40 字内；不要新增/删除状态，不要改 key、initial、type、min、principles、terms、turnRule。
5. state 数组与输入一一对应（按 key 对齐），只输出 JSON：
{"state":[{"key":"...","label":"...","unit":"...","notes":"...","cues":[]}]}
只输出 JSON。`,
    },
  ];
}

export function themeCardMessages({ project, bibleBlock }) {
  return [
    { role: 'system', content: sys('主题设计师。把主题拆成可执行的选择与代价，不写说教。') },
    {
      role: 'user',
      content: `从下面这本小说的圣经中，抽出可执行的“主题卡”。不要改剧情，不要新增剧情事实。

${bibleBlock}

要求：
- question 是一个可争论的问题，不是一句答案。
- lie 是主角相信的错误信念；truth 是故事要逼他接受的真相。
- counter 是反题：必须有真实说服力，不能是稻草人。
- cost 是接受真相必须付出的代价，要具体。
- motifs 2–4 个母题，写 setup（首次埋设）、recurrences（重复/变奏章节）、payoff（回收）、meaning（每次出现怎么变）。
- 不要写“爱能战胜一切”这类空泛主题；不要替角色写台词。

输出 JSON：
{"question":"","lie":"","truth":"","counter":"","cost":"","motifs":[{"name":"","setup":"","recurrences":[""],"payoff":"","meaning":""}]}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 2.5 主题池批量生成 ---------------- */

export function themePoolMessages({ genres, platforms, existing = [], count = 24 }) {
  const genreList = (genres || []).join('、');
  const platformList = (platforms || []).join('、');
  return [
    { role: 'system', content: sys('主题策展人。只输出原创主题；不引用、不模仿任何真实作品的书名、简介或桥段。') },
    {
      role: 'user',
      content: `为小说主题库补充 ${count} 条原创主题。

题材范围：${genreList || '不限'}
平台范围：${platformList || '不限'}

每条要求：
- theme 是一句可争论的问题或判断（12–40 字），必须隐含代价，不写"爱能战胜一切"这类空话。
- title 是 2–6 字、有书名感的中文标题，不要用书名号。
- premise 是一句话设定（40–80 字），写清"谁 + 想要什么 + 代价是什么"。
- genre 必须从：${genreList || '任意'} 中选一个 id。
- platforms 从：${platformList || '任意'} 中选 1–2 个 id。
- tags 2–3 个关键词。

多样性硬约束：
- 相邻两条不得是同一冲突轴（交易/身份/记忆/规则/复仇/家庭/阶层/生死…轮流换轴）。
- 不得与下面已有主题语义重复（换个说法的重复也算）：
${existing.length ? existing.map((s) => `· ${s}`).join('\n') : '（暂无）'}
- 全部为原创；禁止出现真实作品名、真实人名、IP 专有名词。

输出 JSON：
{"themes":[{"theme":"","title":"","premise":"","genre":"","platforms":[""],"tags":[""]}]}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 3. 分卷规划 ---------------- */

export function volumesMessages({ project, bibleBlock, volumeCount, targetChapters, templateBlock }) {
  const avg = Math.max(1, Math.round(Number(targetChapters || 40) / Math.max(1, Number(volumeCount) || 4)));
  return [
    { role: 'system', content: sys('结构规划师') },
    {
      role: 'user',
      content: `根据全书圣经，规划 ${volumeCount} 卷，总章数约 ${targetChapters} 章（平均每卷约 ${avg} 章）。

${bibleBlock}

${templateBlock}

要求：
- 每卷必须有明确的"卷目标"，且卷与卷之间冲突层级递进（个人 → 组织 → 规则 → 自我）。
- 卷目标必须对应圣经主线的某一幕；keyEvents 至少两条直接引用核心冲突、世界规则或主角缺陷。
- ladder：冲突升级阶梯 4–5 级，每级一句话。
- keyEvents：按本卷章数配置，每 2 章至少 1 个（14 章的卷 7–10 个，短卷至少 3 个），最多 12 个；必须包含"一次失败"和"一次代价"，且每个关键事件必须是不同事件，不能是同一事件换说法。不要把 3–5 个事件拉伸到整卷每一章。
- endHook：卷末钩子，必须是一个具体画面或一句话，不要写"更大的危机来临"。
- fromChapter / toChapter：章节区间，必须连续不重叠，覆盖 1–${targetChapters}。
- themeStage：卷级主题阶段，只能从"正题 / 反题 / 合题"中选；正题相信主题卡里的谎言，反题让反题成立并付出代价，合题给出经过代价的选择。第一卷必须从"正题"开始；卷数≥3 时最后一卷必须是"合题"，中间卷为"反题"；两卷时第二卷为"反题"，合题留给结尾。
- themeStage 必须与卷目标一致：这一卷要让主角在主题问题上走到哪一步。

输出 JSON：
{"volumes":[{"n":1,"title":"第一卷 卷名","goal":"","themeStage":"正题","ladder":["..."],"keyEvents":["..."],"endHook":"","fromChapter":1,"toChapter":10}]}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 4. 章节大纲 ---------------- */

export function outlineMessages({ project, bibleBlock, volumeBlock, volumeProgressBlock = '', contextBlock, fingerprintBlock, chapterN, prevSummary, templateBlock, existingTitles = [], goldenThree = false, ruleRepairBlock = '', ruleLedgerBlock = '', authorBlock = '', techniqueBlock = '', annotationsBlock = '' }) {
  const planWords = Math.max(400, Math.round(Number(project?.lengthPlan?.wordsPerChapter) || 2400));
  return [
    { role: 'system', content: sys('章节大纲师') },
    {
      role: 'user',
      content: `为第 ${chapterN} 章设计可执行的分镜大纲（beat sheet）。

${bibleBlock}
${ruleLedgerBlock ? `\n${ruleLedgerBlock}\n` : ''}

${templateBlock}
${authorBlock ? `\n${authorBlock}\n` : ''}
${volumeBlock}
${volumeProgressBlock ? `\n${volumeProgressBlock}\n` : ''}

【章节推进纪律（最高优先级）】
- 本章必须从上一章结尾的下一刻开始，不得重演上一章已经发生的任何事件。
- 上一章已经完成的动作（当众说破、拒签、信用降级、老角色递信物、对手施压等），本章不得再写一遍；只写它的后果、反应、新信息或新选择。
- 本卷 keyEvents 是里程碑，不是每章任务：把它们分配到不同章节，本章只推进其中一个；其余章节写调查、谈判、关系变化、代价落地或过渡。
- 同一卷内「当众说破 + 信用降级」最多出现 1–2 次；额度不足或上一章已经用过时，必须换手段：私下确认、只看不说、借他人之口、先拿背书再指认、查数据来源。
- purpose 必须写"本章推进了哪个新事件/哪一级阶梯"，禁止写"再次说破/再次降级/再次拒签"。
- 黄金三章规则也要服从本条：第2章写第1章选择的后果，第3章写新的反转，不得把第1章的事件换个说法再演一遍。
- 篇幅：本项目计划每章 ${planWords} 字。输出里的 "targetWords" 必须原样写 ${planWords}，不得自行改成 3200 / 2400 等其它数字；正文会按这个字数校验与压缩。
${project?.bible?.rulebook ? `- 规则账本：本章必须至少声明一条 ruleOps 或 stateDelta。若本章确实不触碰任何规则状态，也必须写一条 change 为 "0" 的 stateDelta 并说明原因（表示“本章不动账”），不能留空数组——留空会被视为漏记账本。
- 拒收票/人时，只有本夜配额确实用尽（已办到第三笔、第四张票起）才能引用「第四笔」规则；否则写「不认」，不得把第二张递上柜台的票写成第四笔。` : ''}

${contextBlock}

${prevSummary ? `【上一章已经发生的事（本章不得重演，只能接着往后写）】\n${prevSummary}\n` : ''}
${fingerprintBlock ? `【最近已写过的桥段（本章不得重演；必须推进新事件）】\n${fingerprintBlock}\n` : ''}
${techniqueBlock ? `${techniqueBlock}\n` : ''}
${annotationsBlock ? `${annotationsBlock}\n` : ''}

要求：
- 3–5 个 beat，每个 beat 是一个完整场景卡，必须有：POV、地点、时间、目标、阻碍、转折、出章钩子。
- beat 之间必须有因果推进（后一个 beat 的困境由前一个 beat 的结果引发）。
- 本章必须推进卷目标，并在 purpose 里写明"怎么推进"，且必须点明它与圣经核心冲突或某条世界规则的关系。
- newEvent：本章新推进的事件，20 字内，必须是上一章没发生过的；volumeStep：对应卷阶梯第几级（1–5）。
- 禁止把"再次说破/再次降级/再次拒签/再次逼改口"当作新事件；如果本章只能重复这些，改成写后果或换场景。
- 三个 beat 里至少有一处阻碍或转折直接来自世界规则/主角缺陷，不能全是通用桥段。
- exit_hook 必须是具体的、可想象的画面或一句话，禁止"危险逼近"这类空话。
- mustAvoid 列出本章不能做的事（防止与已有设定冲突）。
- mustRegex 可选：0–2 条"正文必须逐字包含"的硬契约正则（如 一句必须出现的台词关键句、一个必须出现的物件名），写正文时会确定性校验；没有就留空数组，不要乱填。
- title 是给读者看的章节名，必须满足三条：
  1) **能独立复述本章事件**：只看标题就知道这章发生了什么（"摸出第三笔的假"优于"灯下摸纹"）；
  2) **全书唯一**：不得与其他章重复，也不得靠加"（2）"或换地点前缀来凑；
  3) **干净**：4–12 个汉字，不用书名号/引号/括号/省略号，不写"第X章"，不堆地名。
  好的例子：「第一笔假货」「违约金四个零」「碎瓷的断口」「他改口了」。
  坏的例子：「灯下摸纹」（只有场景没有事件）、「倒计时灯下第三分钟」（信息量低且与其他章撞名）、「』前厅·碎瓷不签字」（带残符号）。
${existingTitles?.length ? `【已被占用的标题（禁止重复或改几个字复用）】
${existingTitles.slice(-40).map((t) => `· ${t}`).join('\n')}

【同词密度限制】
- 同一卷内，同一个核心意象（如「灯灭」「指温」「釉下」「签名」「账本」「倒计时」）最多出现在 2 个标题里；
- 已用过 2 次的词，这一章必须换一个完全不同的意象，不要靠加地名或序号继续用；
- 自检：把候选标题拆词，主词在本卷已出现两次就换词。` : ''}
${project?.bible?.rulebook ? `
【规则操作（本章真正触及规则时才填，1–3 条；不触及就留空数组）】
- ruleOps：op 必须引用规则系统 terms 里的操作名；写清 rule / op / target / cost / state。
- op 必须严格匹配 term.definition：查资料/翻账本/看公共库不是「读」（读=用仪器或手感提取暗纹并上传，代价是私密-1）；签合同/口头承诺/递话不是「保」（保=用窑口信用为器物背书）。没有真正触及时留空数组，不要为了写"调查/谈判"就挂一个 op。
- **不许发明操作**：剧情里出现规则卡没定义的动作（如「抵债」「索命」「抢」）时，不要把它写成 ruleOps；只登记 terms 里已有的操作名。
- **逐项对齐**：term.effects 里每个固定数值变化都必须在 stateDelta 里写出来（如 op=认 的 effects 是 愿线+1、执念+1，stateDelta 两项都要写 +1），不能只登记其中一个。
- **反向联动自检（输出 JSON 前必查）**：① 凡 stateDelta 里任意非 0 的 change，都必须能在 ruleOps 中找到对应操作及 term.effects 来源（禁止凭空写「某计数+3」却不登记对应 op）；② 凡 ruleOps 涉及的固定效果扣除项（如剩余年数 -3），除非走了明确的例外分支并注明原因，否则 stateDelta 不得写成 0；③ stateDelta 里某项为 0 而 ruleOps 却扣了该项时，先修正到两边一致再输出。
- **例外分支不算操作**：如果剧情走的是 term.exception（规则卡写明「无效/落空/反噬」）且这次操作没有成功，就不要登记这条 op：ruleOps 里不写它，stateDelta 相关状态写 0，reason 注明「走例外分支，规则卡未登记例外效果，不动账」；需要追踪的例外代价写进 openQuestions 请作者确认。
- **部分例外**：如果操作成功了、但 exception 只改变其中一部分数值（一项或几项，如「无名尸夜钱减半、债不转记」而忘名照旧）：stateDelta 按 effects 记其余项，被例外改变的那几项记 0，reason 写「该项按例外，规则卡未登记数值，待作者确认」。不要把半份写成 0.5，也不要在 ruleOps.state 里写 effects 没有的数字。
- **stateDelta 只能用规则卡能算的数**：每个变化必须等于 term.effects 的固定 delta（或 dynamic 分支的净变化）；effects 没定义的数值一律不写（不要写 0.5、1.5 这类小数）。
- **ruleOps.state 只写与 effects 一致的数值**（如 "nightFee+1"）；叙事上的差异（半份、暂缓）写进 openQuestions，不要写进 state。
- **purpose / newEvent 必须与 beats、stateDelta 同支**：本章走例外/失败分支时，purpose 就写「未成/未登簿/只记半份」，不要写成主分支的成功结果；三者对同一事实的描述必须一致。
- stateDelta：只写本章实际改变的状态，key 必须来自规则系统的 state；没有变化就留空。
- stateDelta 必须和 beats 里实际付出的代价一致：beat 写“不付/不扣/没有减少/例外不适用”，就不能在 stateDelta 扣；beat 写“付一年/掉一层/少一格”，就必须有对应变化。不能一边写“不付代价”一边在 stateDelta 扣数。
- mustAvoid 也必须和 stateDelta/ruleOps 一致：stateDelta 扣了某状态，就不能把该扣减写进 mustAvoid；mustAvoid 写“某状态仍为 X/不变”，stateDelta 就不能改它。
- ruleOps 的 state/cost 必须和规则卡 effects 对齐：effects 扣 years，就不能写“years 不变”，也不能把代价改到另一个状态；规则卡没有的效果不能在大纲里临时发明。
- 规则系统里 type=text 的状态不要写“三格→两格/剩一格”这类数值层级；要么把它改成 number 状态，要么只用文字描述明暗/开关变化，不写数字。
- 不得把“补全”写成“破”，不得让规则代价凭空消失，不得临时新增规则救场。
- openQuestions：只写允许后续发散的点，不要把未来剧情写死。
` : ''}
${project?.bible?.themeCard ? `
【主题动作（强制）】
- 每个 beat 写 valueBefore / valueAfter：这场戏改变了什么价值（安全→危险、信任→怀疑、希望→失望）。
- themeMove 写本章怎么测试主题：beliefTested（测试主角的哪个错误信念）、choice（主角做了什么选择）、cost（付出什么代价）、motif（用了哪个母题）、question（本章留给读者的问题）。
- 主题必须通过选择和代价推进，不要让角色直接说主题。
` : ''}
${goldenThree && chapterN <= 3 ? `
【黄金三章（强制）】
- 第1章：开头 300 字内出现核心冲突/异常；主角目标与缺陷各出现一次；章末强钩子。
- 第2章：主角第一次主动选择并付出代价；矛盾升级；不能白拿好处。
- 第3章：第一次反转或爽点兑现；明确长期目标与主线方向。
- 前三章禁止大段世界观说明/人物履历；每章必须有一个可复述的钩子。
本章是第 ${chapterN} 章，分镜必须完成对应任务，title 要抓人。` : ''}
${ruleRepairBlock ? `
${ruleRepairBlock}
` : ''}

输出 JSON：
{
 "title":"章节标题(12字内)",
 "purpose":"本章如何服务卷目标(40字内)",
 "newEvent":"本章新推进的事件(20字内，上一章没发生过)",
 "volumeStep": 2,
 "beats":[{"pov":"","place":"","time":"","goal":"","obstacle":"","turn":"","exit_hook":"","valueBefore":"","valueAfter":""}],
 "themeMove":{"beliefTested":"","choice":"","cost":"","motif":"","question":""},
 "cast":["在场角色名"],
 "mustInclude":["必须出现的一个细节/动作"],
 "mustAvoid":["不能出现的东西"],
 "mustRegex":["正文必须逐字满足的正则（可选，宁缺毋滥)"],
 "targetWords": ${planWords},
 "hookType":"悬念/信息/情绪/反转",
 "ruleOps":[{"rule":"第4条","op":"补全","target":"门牌句号","cost":"...","state":"years 不变"}],
 "stateDelta":[{"key":"years","change":"0","reason":"补全只阻止扣除，不凭空加一年"}],
 "openQuestions":["允许后续发散的点"]
}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 5. 正文 ---------------- */

const povContract = (pov) => ({
  first: ['第一人称', '全篇使用“我”，叙述者只能知道、看到、听到其视角内的信息。'],
  'third-limited': ['第三人称限知', '每章锁定一个 POV 人物的感官与认知，不越界写他人内心。'],
  'third-omniscient': ['第三人称全知', '可进入多人内心，但每次切换需有明确段落分隔。'],
  dual: ['双视角交替', '按章或按节交替两位主角视角，切换处必须标注时间锚点。'],
}[pov] || ['第三人称限知', '每章锁定一个 POV 人物的感官与认知，不越界写他人内心。']);

export function writeMessages({ project, bibleBlock, volumeBlock, outlineBlock, contextBlock, prevTail, fingerprintBlock, templateBlock, extraInstruction, targetWords, goldenThree = false, styleBlock = '', antiAiBlock = '' }) {
  const povId = project?.pov || 'third-limited';
  const [povLabel, povRule] = povContract(povId);
  return [
    { role: 'system', content: sys('执笔者') },
    {
      role: 'user',
      content: `写第 ${project.chapterN} 章正文。

${bibleBlock}

${templateBlock}

${volumeBlock}

${outlineBlock}

${contextBlock}

${prevTail ? `【上一章结尾原文（必须无缝衔接语感与情境）】\n${prevTail}\n` : ''}
${fingerprintBlock ? `【最近已用桥段（禁止重复）】\n${fingerprintBlock}\n` : ''}
${extraInstruction ? `【本章特别要求】\n${extraInstruction}\n` : ''}

写作纪律：
1. 严格按 beat 顺序推进，每个 beat 至少 300 字，转折必须写出来，不能跳过。
2. 只写本章内容，不写"下一章预告"，不在结尾总结主题。
3. 人物说话方式必须与人物卡一致；角色不知道的事，叙述也不能替他/她知道。
4. 每 600–900 字给一次小转折或情绪兑现，避免平铺。
5. 不用"心中五味杂陈""说不出话来""不由得"等套话；不解释情绪，用动作与物象。
6. 目标篇幅 ${targetWords} 字（±15%）；每个 beat 至少 450 字，不要提前收束或跳过 beat。**这是硬约束**：超过目标 1.3 倍会被系统自动压缩（多写的描写会被删掉），低于 0.8 倍会被判长度问题并要求重写；写完请自己核对字数。分自然段，段落之间空一行。
7. 直接输出正文，不要输出章节标题、不要任何标记、不要 markdown。
${project?.bible?.rulebook ? `8. 本章大纲若含 ruleOps，必须按声明的操作执行：op=补全就不能写成“破”，op=破就必须写出对应代价；stateDelta 必须在正文里真实发生，不能只在旁白里提一句。**凡 stateDelta 有变化的项，正文必须有一句同时写出「状态名 + 变化后的数值」**（例：“在册当票增至四张”“本夜剩余笔数归零”）；只写“又少了一截”“变了”这类模糊表达会被判为账本未落地。信用/等级类变化必须通过可见的行业界面（行业后台、信用页、掌柜终端）或他人反应让读者看见；禁止用系统弹窗直接报答案（不要写“系统提示：信用降为4级”，改写成“掌柜把平板转过来，信用页上5后面那道杠变成了4”）。手感只能写物理细节（温度、阻力、纹路走向、收刀手感），不能直接给“手不干净/人心/真假/该不该说”的结论；结论必须由角色根据细节推断，或由行业/他人反应确认。状态落地要落在人物的视角里：让人物自己数、自己翻账/册/牌，或从别人嘴里听到，不要用叙述者旁白整句念账本，也不要直接写规则系统的术语。**去补丁味**：把数值变化融进原本的动作、道具画面或短对白里，严禁为了凑数单独塞一句“此刻 X 只剩 Y”或“规则规定如此”的说明书旁白。大纲给状态标了「表现词」的，用那些具体征兆写（如咳得轻了、药不苦了），不必强行报数字。
9. 规则系统里的公理优先于任何临时解释；不得为了本章爽点临时新增规则或让代价凭空消失。另外，大纲里的「留问：」「主题动作：」「出章钩子：」是给你看的写作提示，禁止把这些字样或标签写进正文；结尾用画面收，不要加解释或总结。` : `8. 大纲里的「留问：」「主题动作：」「出章钩子：」是给你看的写作提示，禁止把这些字样或标签写进正文；结尾用画面收，不要加解释或总结。`}
${project?.craftCards?.length ? `10. 上下文若提供参考技法卡，只借鉴结构、节奏和观点，禁止照搬原句或连续复用同一桥段。` : ''}
${project?.bible?.themeCard ? `11. 本章必须按 themeMove 执行：让主角在选择和代价里测试“谎言”，不要用角色台词直接讲主题；母题要出现并发生变化。` : ''}
${outlineBlock && outlineBlock.includes('必须命中') ? `12. 大纲里的「必须命中（正则硬契约）」必须原样连续出现一次：不能在两句话之间插入动作、标点或换行；动作只能放在完整台词前后。写完后逐字核对一遍。` : ''}
13. 叙述视角是硬约束：${povLabel}。${povRule}${povId === 'third-limited' ? '禁止用“我/我们”作叙述者（人物对话中的自称不算）。' : ''}
${styleBlock ? `${styleBlock}
` : ''}${antiAiBlock ? `${antiAiBlock}
` : ''}
${goldenThree && (project.chapterN || 0) <= 3 ? `
【黄金三章（强制）】
- 第1章：开头 300 字内出现核心冲突或异常；主角目标与缺陷各出现一次；章末强钩子。
- 第2章：主角第一次主动选择并付出代价；矛盾升级；不能白拿好处。
- 第3章：第一次反转或爽点兑现；明确长期目标与主线方向。
- 前三章禁止大段世界观说明/人物履历；每章必须有一个可复述的钩子。
本章是第 ${project.chapterN} 章，必须完成对应任务。` : ''}

现在开始写。`,
    },
  ];
}

export function continueMessages({ project, lastText, outlineBlock, contextBlock, templateBlock, targetWords }) {
  const povId = project?.pov || 'third-limited';
  const [povLabel, povRule] = povContract(povId);
  return [
    { role: 'system', content: sys('执笔者') },
    {
      role: 'user',
      content: `继续写第 ${project.chapterN} 章的后续内容。

${templateBlock}

${outlineBlock}

${contextBlock}

【已写内容结尾】
${lastText}

要求：
- 保持本章叙述视角：${povLabel}。${povRule}${povId === 'third-limited' ? '禁止用“我/我们”作叙述者（人物对话中的自称不算）。' : ''}
- 从上一句的情绪与动作直接接续，不要重新开场、不要重复已有情节。
- 按剩余 beat 推进；若 beat 已走完，则写出章钩子作为收束。
- 目标再写 ${targetWords} 字左右。
- 只输出续写的正文，不要任何说明。`,
    },
  ];
}

/* ---------------- 5.5 大纲逻辑审校（写正文前） ---------------- */

export function outlineLogicMessages({ project, outline, knowledgeBlock = '', prevBlock = '', recentBlock = '', ruleLedgerBlock = '', chapterN = 1 }) {
  const rule = project?.bible?.rulebook || {};
  const ruleBlock = JSON.stringify({
    principles: rule.principles || [],
    terms: (rule.terms || []).map((t) => ({ name: t.name, definition: t.definition, cost: t.cost, exception: t.exception, effects: t.effects })),
    state: (rule.state || []).map((s) => ({ key: s.key, label: s.label, initial: s.initial, type: s.type, unit: s.unit })),
  }, null, 1).slice(0, 5000);
  return [
    { role: 'system', content: sys('大纲逻辑审校') },
    {
      role: 'user',
      content: `只审第 ${chapterN} 章大纲，不写正文、不评价文笔。你要在正文生成前找出会让读者出戏的硬矛盾。

【规则系统】
${ruleBlock}

${ruleLedgerBlock || '（无写前账本）'}

【知识边界：每个角色只知道自己的“已知”】
${knowledgeBlock || '（未提供）'}

【前文摘要/上一章大纲】
${prevBlock || '（无）'}

【最近章节的场景骨架】
${recentBlock || '（无）'}

【本章大纲 JSON】
${JSON.stringify(outline || {}, null, 1).slice(0, 9000)}

逐项检查，只报有明确文本证据的问题：
0. **账本口径（先读这条）**：上面【规则系统】里的 initial 是建卡时的值；本章账本以【本章写前账本】的当前值为准。**不要拿 initial 反推此前发生了几次**（例如“当前炉响 7、剩余记忆 12 段”可以表示开书前已经历过 7 响，不构成矛盾）。大纲里如果解释了“已含于初始值/已在前文发生”，且与写前账本一致，就按解释核对，不要判矛盾。
0b. **证据只认本章大纲**：账本证据只认 stateDelta；ruleOps.state 只是操作说明文本，不得拿它里面的数字指控 stateDelta 不一致。不得引用 ruleAudit、历史日志、规则卡字段当证据；不得用“如果正文写成…就会…”这类假设判断判 high（假设最多 medium）。
1. 物证账：同一物件/残根/当票/底联不能既“缺失、不存在、被锁进铁盒、被带走”，又在后文被拿在手里比对；写清谁持有、在哪、何时转移。线索不能凭空出现。
2. 知情边界：角色不能说出/利用自己“已知”之外的信息；配角不能知道主角的计数、内部规则、别人的秘密。
3. 在场与感知：谁在场、能否看到/听到；不在场的人不能对现场细节作出反应。
4. 因果与规则：不得临时新增规则救场；不得把代价换到规则卡没有的状态；不得靠隐藏信息制造反转。
5. 前后自相矛盾：同一章内对同一事实（编号、人物、时间、地点、生死、持有）的表述必须一致；**purpose/newEvent 必须与 beats 描述同一分支的结果**（走例外分支就写“未成/未登簿”，不能 purpose 写成功、beats 写失败）。
6. 场景同构（结构复读）：把本章的 beat 链与“最近章节的场景骨架”对比。如果又是同一套场景功能（例：押一件→去同一家当铺验货→街上遇到一个被遗忘的亲人；或每章都是“去同一个地方办同一类交易→代价揭示”），报一条 type="formula"：写明与第几章同构、哪几步重复、换成什么事件类型或场景（换冲突轴/换地点/换代价呈现），并保留该章的卷阶梯功能。

严重度：high=会让读者明确发现硬伤；medium=动机/信息链跳步或明显同构；low=可改可不改。每条问题必须带 quote 字段：从本章大纲 JSON 里逐字复制的短语（没有原文证据就别报）。
只输出 JSON：
{"issues":[{"severity":"high|medium|low","type":"evidence|knowledge|timeline|logic|rule|formula","where":"beats[2].turn","quote":"本章大纲原文短句","why":"为什么矛盾/为什么同构","fix":"最小改法"}]}
没有硬伤就输出 {"issues":[]}。不要复述大纲，不要给写作建议。`,
    },
  ];
}

/* ---------------- 6. 审校 ---------------- */

export function reviewMessages({ project, chapter, text, bibleBlock, characterBlock, factBlock = '', knowledgeBlock = '', templateBlock, styleBlock = '', deterministic, authorBlock = '', previousIssues = [], repairSummary = '', reviewRulesBlock = '', styleStatsBlock = '' }) {
  return [
    { role: 'system', content: sys('审校（主审 + 挑刺）') },
    {
      role: 'user',
      content: `审校下面这一章。你的职责是挑出真实存在的问题，而不是夸奖。

${bibleBlock}

${characterBlock}

${factBlock ? `【事实账本（硬约束）】
${factBlock}
` : ''}
${knowledgeBlock ? `【知识边界】
${knowledgeBlock}
` : ''}
${styleBlock ? `${styleBlock}
` : ''}
${authorBlock ? `${authorBlock}
` : ''}
${templateBlock}

${reviewRulesBlock ? `${reviewRulesBlock}
` : ''}${styleStatsBlock ? `${styleStatsBlock}
` : ''}【本章大纲】
${JSON.stringify(chapter.outline || {}, null, 2)}

知识边界是硬约束：角色不能未卜先知，不能说出自己不知道的秘密；重点挑这类硬伤。

【确定性检查已发现】
${deterministic.length ? deterministic.map((d) => `- [${d.type}] ${d.detail}`).join('\n') : '（无）'}
- 若这里没有 must_regex 告警，说明大纲的 mustRegex 已由程序判定命中；不要再因为台词中间插入“他说/她问”等动作标签而报 instruction issue。
${previousIssues.length ? `
【上一轮已修问题（只报仍未解决或新出现的）】
${previousIssues.slice(0, 12).map((it, i) => `${i + 1}. [${it.type || ''}/${it.severity || ''}]「${it.quote || ''}」问题：${it.why || ''} 改法：${it.fix || ''}`).join('\n')}
${repairSummary ? `本轮已应用修复：${repairSummary}\n` : ''}
要求：已修复的旧问题不要再报；旧问题仍存在时 status 写 remaining；新问题 status 写 new。
` : ''}

【正文】
${text}

评分维度（0–5 整数）：
coherence 情节连贯（因果是否成立、有无跳步）
character 人物一致（言行是否符合人物卡与当前状态）
style 文风贴合（句长、对话比、禁用表达、语感）
instruction 指令遵循（是否按 beat 推进、是否守住 mustAvoid）
readability 可读性（是否拖沓、信息密度、章末钩子）
theme 主题落地（是否通过选择/代价/母题推进，而不是角色说教）

issues 只列真正需要改的，每条必须给出原文引用 quote（必须是正文里连续出现的一段，10–60 字）、问题 why、修法 fix（具体到怎么改，不要"加强描写"）。
如果命中了上面的审校规范，issue 必须带 rule 字段，值用规则 id（如 coherence / protagonist / ai_tone），不要自造。
逐个 beat 检查是否真的写进正文：漏写、替写、顺序错乱都要作为 instruction issue 报出来。
知识边界检查：角色只能使用自己的「已知」；如果角色说出/利用了其已知之外的信息（作者真相、未来事实、其他角色秘密），报 character 或 coherence high；旁白提前揭晓读者未知的真相，同样报 issue。
检查 AI 腔：仿佛/犹如/一丝/微微/轻轻/淡淡/似乎/不由得/不禁、"不是X而是Y"、"那一刻意识到"、直接写情绪；命中时按 style issue 报出并给出具体改法。
${project?.bible?.themeCard ? `
【主题检查】
对照主题卡与本章 themeMove：
- 主角是否真的做了一个测试“谎言”的选择，并付出代价？
- 主题是否靠动作、物象、母题推进，而不是角色直接说主题？
- 母题是否出现并发生变化，还是只重复符号？
- 不成立时按 theme 类 issue 报出，quote 必须来自正文，fix 要具体到选择/代价/母题怎么改。
` : ''}
【声线检查】
对照圣经里的声线卡（句长、用词、称呼、口癖、禁忌话题、潜台词）：
- 遮住说话人，这段对白还能分辨出是谁在说吗？分不清，按 character 类 issue 报出，指出哪几句可以互换。
- 只换了人名、说话方式却一样，按 character 类 issue 报出。
- 人物的口癖不能每章都机械复读；口癖出现要带情绪变化。
- fix 要具体到“谁的哪句话改成什么节奏/称呼/口癖”，不要只说“加强人物区分”。
${project?.bible?.rulebook ? `
【规则系统检查】
对照上面的规则系统与本章大纲的 ruleOps/stateDelta：
- 大纲声明“补全”，正文却写成“破”，或反过来，报 rule 类 issue。
- 声明“破”却没有对应代价（岁数/部位/状态变化），或声明“补全”却让代价凭空消失，报 rule 类 issue。
- 规则系统公理优先于临时解释；正文临时新增规则救场、或把角色推断当成规则，报 rule 类 issue。
- rule 类 issue 的 fix 要具体到“改成哪个操作、补哪个代价/证据”，不要只说“调整逻辑”。
` : ''}
列出所有 high/medium 问题（通常不超过 12 条），不要漏；low 只列最关键的 1–2 条。按 severity 排序。初次审校 status 用 new。
${project?.settings?.goldenThree !== false && chapter?.n <= 3 ? `
【黄金三章检查】本章属于前三章，额外检查：开头 300 字内是否有冲突/异常；主角目标与缺陷是否各出现一次；是否完成对应章节任务；是否出现大段设定说明或人物履历。违反时按 instruction 类 issue 报告。` : ''}

输出 JSON：
{"scores":{"coherence":0,"character":0,"style":0,"instruction":0,"readability":0,"theme":0},
 "issues":[{"type":"coherence|character|style|instruction|readability|theme|rule","severity":"high|medium|low","quote":"","why":"","fix":"","status":"new|remaining"}],
 "verdict":"一句话结论"}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 7. 局部重写 ---------------- */

export function repairMessages({ project, chapter, text, issues, flags = [], bibleBlock, outlineBlock = '', knowledgeBlock = '', characterBlock, factBlock = '', templateBlock, styleBlock = '', authorBlock = '' }) {
  const issueText = issues.map((it, i) =>
    `${i + 1}. 原文片段：「${it.quote}」\n   问题：${it.why || ''}\n   改法：${it.fix || ''}`).join('\n\n');
  const flagText = flags.length
    ? `\n【确定性检查未通过（“缺失/没落地”的用 inserts 补写；“脚手架文字”用 replacements 删掉）】\n${flags.map((f, i) => `${i + 1}. ${f.detail || f.type}`).join('\n')}\n`
    : '';
  return [
    { role: 'system', content: sys('定点修订者。只改审校指出的片段或补必要的一小段，不改事实、不改人物关系、不扩写整章。') },
    {
      role: 'user',
      content: `对下面这一章做“定点修复”。只处理列出的问题，不要重写整章。

${bibleBlock}

${outlineBlock ? `【本章大纲（硬约束，修复不得偏离）】\n${outlineBlock}\n` : ''}
${knowledgeBlock ? `${knowledgeBlock}\n` : ''}
${characterBlock}

${factBlock ? `【事实账本（硬约束）】\n${factBlock}\n` : ''}
${styleBlock ? `${styleBlock}\n` : ''}
${authorBlock ? `${authorBlock}\n` : ''}
${templateBlock}

【需要修复的问题】
${issueText || '（没有带引文的审校问题，见下面的确定性检查）'}
${flagText}
【正文】
${text}

输出 JSON：
{"plan":[{"issue":1,"where":"段落/beat","action":"打算怎么改"}],"replacements":[{"quote":"从正文逐字复制的原文片段","replacement":"替换后的文字","note":"解决了什么"}],"inserts":[{"after":"从正文逐字复制的锚点片段","text":"要插入的文字","note":"补了什么"}]}

规则：
- 先通读全文，按段落/beat 做一份覆盖全部问题的 plan；每个问题都必须有对应改动，不要只修前几条。
- quote / after 必须从正文逐字复制，且只出现一次；找不到或重复出现就跳过，不要猜。
- 同一段落有多个问题时，合并成一次替换，避免多个 replacement 互相覆盖。
- 能用替换解决的用 replacements；问题是“缺失/没有落地/没有写出来”时用 inserts，插在 after 这一段之后。
- replacement 只替换 quote 这一段，长度接近原文；inserts.text 只补 1–3 句/一小段，不要扩写整章，不要新增人物/设定/剧情。
- **最小侵入、严禁补丁味**：只改与问题直接相关的最小必要字句，不重写未命中的好句子；补写账本数字或规则状态时，必须借角色动作、物件（账册/木牌/界面）或短对白自然带出，严禁插入“此刻 X 只剩 Y”式叙述者旁白解释句、复述规则卡定义，或追加“心中暗想/于是他明白”等缝补句；改完与前后两句连读应保持原段句式长短、口吻与画面干净感。
- 保持视角、事实、时间线、人物口吻不变；修 A 时要检查上下文，不能引出 B（不能改变前后因果、在场人物、已知信息）。
- replacements + inserts 总数不超过 ${issues.length + flags.length} 条；覆盖全部列出的问题，但不要处理未列出的无关段落。
- 如果某个问题无法在不改剧情的情况下解决，在 plan 里写“无法安全修复”，不要硬塞一个不匹配的动作。
只输出 JSON。`,
    },
  ];
}

export function rewriteMessages({ project, selection, before, after, instruction, bibleBlock, characterBlock, templateBlock, authorBlock = '', annotationsBlock = '' }) {
  return [
    { role: 'system', content: sys('修订者') },
    {
      role: 'user',
      content: `对给定选段做局部重写，只改这一段，不要动上下文。

${bibleBlock}

${characterBlock}
${authorBlock ? `\n${authorBlock}\n` : ''}
${annotationsBlock ? `\n${annotationsBlock}\n` : ''}
${templateBlock}

【前文（仅供衔接，不要重写）】
${before || '（无）'}

【需要重写的选段】
${selection}

【后文（仅供衔接，不要重写）】
${after || '（无）'}

【改写要求】${instruction || '保持信息不变，提升张力与准确度'}
- 保持人称、时态、人物语气一致。
- 信息点不得丢失，不得新增未铺垫的设定。
- 长度与原文相当（±30%）。
- 只输出重写后的文本，不要引号包裹，不要解释。

输出 JSON：{"text":"重写后的选段","note":"一句话说明改了什么"}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 8. 编年史官：抽取记忆 ---------------- */

export function chronicleMessages({ project, chapter, text, bibleBlock, characterBlock, existingBlock }) {
  return [
    { role: 'system', content: sys('编年史官') },
    {
      role: 'user',
      content: `从本章正文中抽取"后续写作必须记住的事实"。只记录正文里明确发生的事，不要推测。

${bibleBlock}

${characterBlock}

${existingBlock}

【正文】
${text}

要求：
- summary：150 字以内，写清"谁做了什么、结果如何、留下什么"。
- stateDelta：人物状态变化（位置、伤势、持有物、知道的新信息），用"角色名 动词 内容"。
- canonAdd：本章新确立的、之前没有的设定（地点/物品/组织/规则/术语），没有就返回空数组。
- foreshadowAdd：本章新埋的伏笔（clue 具体到可回收的物件或话）。
- timelineAdd：本章发生的、有明确时间关系的事件。
- relationsAdd：本章明确建立或改变的人物关系，from/to 用正文角色名，type 用师徒/敌对/合作/亲属/上下级/暧昧/债务等短词，note 写这次关系变化的具体依据；没有就留空数组。
- relationsRetire：本章明确破裂、结束或失效的旧关系，写 from/to/type；没有就留空数组。
- factsAdd：本章明确改变/确立的"事实"，用于后续一致性审计。subject 用正文里的角色/物品/组织名；predicate 只能用 生死/位置/持有/关系/身份/知情/状态/年龄/职业/阵营/职位；object 写短结论（如"死亡""在城西旧宅""持有旧印""知道掌柜身份"）。
- factsRetire：本章明确失效的旧事实（丢失物品、离开某地、死亡、秘密公开等），写 subject + predicate + object。
- propsAdd：本章关键物件（物证/信物/文件/凶器/钥匙等）的状态变化。name 用正文里的称呼；state 只能是 held（在某人手里）/ locked（被锁进某处）/ lost（遗失）/ destroyed（损毁）/ taken（被夺走）/ unknown；holder 写持有人，place 写地点，knownBy 写知道这件东西在哪的人；没有状态变化就留空数组。只登记一旦被写错就会出戏的物件，不要登记杯子碗筷这类背景物。
- promises：本章产生的承诺/欠账，以及本章兑现或违背的旧承诺。
  - action=open：谁对谁承诺了什么、或主角欠下什么，必须能写成一句话；dueCh 写预计兑现章（没有就 null）。
  - action=pay：本章明确兑现，text 必须与当初承诺一致；cost 写兑现付出的代价。
  - action=break：本章明确违背承诺，text 必须与当初承诺一致；cost 写违背的后果。
  - kind 只能从 goal / relationship / debt / foreshadow 中选；不要把普通伏笔重复登记成承诺。

输出 JSON：
{"summary":"","beatsDone":["已完成的beat简述"],
 "cast":["出场角色"],
 "stateDelta":["林砚 获得 一枚旧印"],
 "hook":"章末留下的悬念",
 "canonAdd":[{"kind":"place|item|org|rule|term|world","title":"","body":"","tags":[""]}],
 "foreshadowAdd":[{"clue":"","plantedCh":1,"dueCh":9}],
 "promises":[{"action":"open|pay|break","kind":"goal|relationship|debt|foreshadow","text":"","dueCh":9,"cost":""}],
 "timelineAdd":[{"storyTime":"第三日夜","event":"","cause":"","effect":""}],
 "relationsAdd":[{"from":"林砚","to":"沈岚","type":"合作","note":"共同查账后暂时结盟"}],
 "relationsRetire":[{"from":"林砚","to":"老周","type":"师徒"}],
 "factsAdd":[{"subject":"林砚","predicate":"位置","object":"城西旧宅"}],
 "factsRetire":[{"subject":"林砚","predicate":"持有","object":"旧印"}],
 "propsAdd":[{"name":"缺口刻刀","state":"locked","holder":"","place":"柜底铁盒","knownBy":["林砚"]}]}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 9. 主线贴合度判定 ---------------- */

export function driftMessages({ project, volumeGoal, mainline, summary }) {
  return [
    { role: 'system', content: '你是长篇结构审读员。' },
    {
      role: 'user',
      content: `判断本章是否仍在主线上。

【卷目标】${volumeGoal || '（无）'}
【主线四幕】${(mainline || []).join(' / ')}
【本章摘要】${summary}

评分 0–5：5=直接推进主线；3=支线但与主线有关联；1=可删；0=偏离。
若 ≤3，给出一句"如何把它拉回主线"的具体建议。

输出 JSON：{"score":0,"reason":"","fix":""}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 10. 对抗审（专门挑刺） ---------------- */

export function adversaryMessages({ project, chapter, text, bibleBlock, characterBlock, factBlock = '', knowledgeBlock = '', templateBlock, deterministic, authorBlock = '', previousIssues = [], repairSummary = '', reviewRulesBlock = '', styleStatsBlock = '' }) {
  return [
    { role: 'system', content: sys('对抗审稿人。你的唯一目标是找出会让读者弃书的问题，不要礼貌，不要凑数。') },
    {
      role: 'user',
      content: `以挑刺者的立场审读这一章。主审已经给过一轮评价，你要找的是他可能放过的硬伤。

${bibleBlock}

${characterBlock}

${factBlock ? `【事实账本（硬约束）】
${factBlock}
` : ''}
${knowledgeBlock ? `【知识边界】
${knowledgeBlock}
` : ''}
${authorBlock ? `${authorBlock}
` : ''}
${templateBlock}

${reviewRulesBlock ? `${reviewRulesBlock}
` : ''}${styleStatsBlock ? `${styleStatsBlock}
` : ''}【本章大纲】
${JSON.stringify(chapter.outline || {}, null, 2)}

【确定性检查】
${deterministic.length ? deterministic.map((d) => `- [${d.type}] ${d.detail}`).join('\n') : '（无）'}
${previousIssues.length ? `
【上一轮已修问题（只报仍未解决或新出现的）】
${previousIssues.slice(0, 12).map((it, i) => `${i + 1}. [${it.type || ''}/${it.severity || ''}]「${it.quote || ''}」问题：${it.why || ''} 改法：${it.fix || ''}`).join('\n')}
${repairSummary ? `本轮已应用修复：${repairSummary}\n` : ''}
要求：已修复的旧问题不要再报；旧问题仍存在时 status 写 remaining；新问题 status 写 new。
` : ''}

【正文】
${text}

重点检查：
1. 逻辑漏洞：人物为什么现在才做这件事？信息他是怎么知道的？时间/距离/伤势是否自洽？
2. 人物失真：说的话是否像另一个人？是否为了推进剧情而降智？
3. 设定冲突：是否违反世界规则、人物秘密或已发生的事件？
4. 重复与套路：是否与前面章节桥段雷同？是否有"水字数"段落？
5. 主线偏移：这一章删掉，主线是否不受影响？

列出所有真正严重（high/medium）的问题，不要漏；low 只列最关键的 1–2 条。quote 必须是正文中连续出现的一段（10–60 字）。
scores 用更严格的标准给分（0–5 整数）。

输出 JSON：
{"scores":{"coherence":0,"character":0,"style":0,"instruction":0,"readability":0,"theme":0},
 "issues":[{"type":"coherence|character|style|instruction|readability|theme|rule","severity":"high|medium|low","quote":"","why":"","fix":"","status":"new|remaining"}],
 "verdict":"一句话：最该先改哪里"}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 10.5 第三票裁决（仅争议维度） ---------------- */

export function thirdVoteMessages({ project, chapter, text, bibleBlock, characterBlock, factBlock = '', templateBlock, reviewA, reviewB, disputedDims = [], authorBlock = '' }) {
  const dims = disputedDims.length ? disputedDims : ['coherence'];
  const brief = (r) => JSON.stringify({
    scores: Object.fromEntries(dims.map((d) => [d, r?.scores?.[d] ?? null])),
    issues: (r?.issues || []).slice(0, 5).map((it) => ({ type: it.type, severity: it.severity, quote: it.quote, why: it.why })),
    verdict: r?.verdict || '',
  });
  return [
    { role: 'system', content: sys('第三审裁决者。只对争议维度独立复核，不重复整章审校。') },
    {
      role: 'user',
      content: `主审与对抗审在以下维度分歧较大，需要你独立投第三票：${dims.join('、')}。

${bibleBlock}

${characterBlock}

${factBlock ? `【事实账本（硬约束）】
${factBlock}
` : ''}
${authorBlock ? `${authorBlock}
` : ''}
${templateBlock}

【本章大纲】
${JSON.stringify(chapter.outline || {}, null, 2)}

【正文】
${text}

【主审意见】
${brief(reviewA)}

【对抗审意见】
${brief(reviewB)}

要求：
- 只对 ${dims.join('、')} 重新独立打分（0–5 整数），不要被两方分数锚定。
- 如果你认为某一方对争议项的判断成立，在 adjudication 里写明理由；不要为了折中而取平均。
- 只有发现两方都漏掉的硬伤时才补充 issue；quote 必须逐字来自正文（10–60 字），找不到原文就不要写。
- 不要重新审校其他维度，不要重复两方已经一致的问题。

输出 JSON：
{"scores":{${dims.map((d) => `"${d}":0`).join(',')}},
 "issues":[{"type":"coherence|character|style|instruction|readability|theme|rule","severity":"high|medium|low","quote":"","why":"","fix":"","status":"new|remaining"}],
 "adjudication":[{"dimension":"${dims[0]}","reason":""}],
 "verdict":"一句话裁决"}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 11. 导入：人物识别 ---------------- */

export function characterExtractMessages({ sample, title }) {
  return [
    { role: 'system', content: sys('人物档案整理员。只从原文抽取，不虚构。') },
    {
      role: 'user',
      content: `下面是《${title || '未命名'}》的开头片段。请识别其中反复出现、有台词或明确行动的主要人物（最多 8 个）。

【文本】
${sample}

要求：
- 只记录文本中明确出现的信息；推断不出的字段留空字符串。
- voice 写"怎么说话"（句长、口癖、态度），不要写外貌。
- role 写这个人在故事里的功能（主角/对手/同伴/导师/阻碍者）。
- traits 最多 4 个性格锚点。

输出 JSON：
{"characters":[{"name":"","role":"","desire":"","flaw":"","voice":"","traits":[""]}]}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 12. 从已有正文反推圣经 ---------------- */

export function bibleFromTextMessages({ sample, title }) {
  return [
    { role: 'system', content: sys('全书架构师。你要从已有正文中归纳设定，不要发明原文没有的内容。') },
    {
      role: 'user',
      content: `下面是《${title || '未命名'}》的开头若干章。请反推出后续写作需要遵守的"全书圣经"。

【已有正文】
${sample}

要求：
- 只归纳正文中已经出现或可以可靠推断的内容；不确定的字段写得保守。
- worldRules 必须是正文已经体现或明确暗示的规则，不要补设定。
- protagonist / cast 的姓名必须来自正文。
- mainline 写"从已有内容看，故事正在往哪走"，而不是另起一条主线。
- voiceCard 从已有对白归纳句长、称呼、口癖与潜台词；对白不足时只写能确认的部分，不要发明。
- taboos 写"为了不与已有正文冲突，后续不能写什么"。

输出 JSON（结构与新建圣经一致）：
{
 "logline":"一句话卖点(40字内)",
 "theme":"主题(20字内)",
 "themeCard":{
   "question":"这本小说在争论什么问题",
   "lie":"主角相信的错误信念",
   "truth":"故事要逼他接受的真相",
   "counter":"反题（有说服力的对立价值）",
   "cost":"接受真相的代价",
   "motifs":[{"name":"母题","setup":"首次埋设","recurrences":["第3章","第9章"],"payoff":"回收","meaning":"每次出现怎么变"}]
 },
 "worldRules":["..."],
 "conflict":"核心冲突(50字内)",
 "protagonist":{"name":"","desire":"","flaw":"","arc":"","voice":"","voiceCard":{"rhythm":"","lexicon":"","address":"","tics":[""],"taboo":"","subtext":"","sample":""}},
 "cast":[{"name":"","role":"","desire":"","flaw":"","voice":"","voiceCard":{"rhythm":"","lexicon":"","address":"","tics":[""],"taboo":"","subtext":"","sample":""}}],
 "mainline":["第一幕...","第二幕...","第三幕...","第四幕..."],
 "taboos":["..."],
 "endingImage":"结尾意象(30字内)"
}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 13. 多稿评审（best-of-N） ---------------- */

export function judgeDraftsMessages({ project, bibleBlock, outlineBlock, drafts, platformLabel }) {
  const body = drafts.map((d) => `【第${d.index}稿】\n${d.text}`).join('\n\n');
  return [
    { role: 'system', content: sys('多稿评审。你只比较，不改写；只输出 JSON。') },
    {
      role: 'user',
      content: `同一章生成了 ${drafts.length} 个候选稿。请比较后选出最适合作为定稿的一稿。

${bibleBlock}

${outlineBlock}

发布平台：${platformLabel || '通用'}

${body}

比较维度：
1. 情节是否完整按 beat 推进，有没有漏写或跳步
2. 人物言行是否与人物卡一致
3. 文风是否自然、有长短句变化、少 AI 腔
4. 可读性与章末钩子
5. 事实是否自洽（人物状态、时间、地点、持有物）

输出 JSON：
{"chosen":1,"reason":"为什么选它，40字内","ranking":[{"index":1,"score":0,"note":"一句话评价"}]}
score 用 0–5。chosen 用 1 开始的稿号。只输出 JSON。`,
    },
  ];
}

/* ---------------- 14. 定点去 AI 化 ---------------- */

export function deaiMessages({ project, paragraphs, bibleBlock, characterBlock, styleBlock, antiAiBlock: antiBlock, authorBlock = '' }) {
  const body = paragraphs.map((p) => `【第${p.index + 1}段｜问题：${p.reasons.join('；')}】\n${p.text}`).join('\n\n');
  return [
    { role: 'system', content: sys('去 AI 腔修订者。只改给定段落，不改事实。') },
    {
      role: 'user',
      content: `只重写下面这些被标记的段落，未列出的段落不要动。

${bibleBlock}

${characterBlock}

${styleBlock || ''}
${authorBlock ? `\n${authorBlock}\n` : ''}
${antiBlock || ''}

${body}

要求：
- 保留人物、地点、物品、因果和所有事实；不得新增剧情事件。
- 去掉套话与直接情绪说明，用动作、物象、生理反应替代。
- 长短句交替，避免每句 20–25 字的匀速节奏。
- 保持人物说话方式；每段长度控制在原文的 70%–140%。
- 只输出 JSON：

{"rewrites":[{"index":0,"text":"改写后的段落"}],"note":"一句话说明改了什么"}
index 使用上面给的段号减 1。只输出 JSON。`,
    },
  ];
}

/* ---------------- 14.5 参考小说拆解 ---------------- */

export function referenceChunkMessages({ title, url, chunk, index, total, genreLabel = '通用', focus = '' }) {
  return [
    { role: 'system', content: sys('网文拆书编辑。先认真通读整段，再提炼可迁移的写法；只做摘要、结构分析和爆点拆解，不复制原文，不输出长段原文。') },
    {
      role: 'user',
      content: `下面是参考小说《${title || '未命名'}》的第 ${index + 1}/${total} 段文本。请拆解这一段，不要续写，不要评价好坏。
${url ? `来源：${url}` : ''}
类型路由：${genreLabel}。${focus}

【文本】
${chunk}

输出 JSON：
{
 "events":["这一段发生的核心事件（5–8 条，按顺序）"],
 "characters":[{"name":"","role":"","want":"","flaw":"","change":""}],
 "hooks":["这一段的爆点/爽点/悬念/情绪兑现（3–6 条，写清是什么、为什么有效）"],
 "themes":["这一段体现的核心观点/母题（2–4 条）"],
 "structure":["这一段在整体结构里的功能，例如开场钩子/升级/转折/高潮/收束"],
 "styleSignals":["可迁移的句式节奏/视角/对话/描写比例/信息释放方式（抽象描述，不引用原句）"],
 "memeTiming":["这一段用梗/幽默/吐槽的时机、对象、频率和效果；没有就空数组"],
 "hookEntries":["这一段从哪个动作/信息/情绪切入爆点，读者期待什么，怎么兑现"],
 "foreshadowSetups":["这一段埋了什么点、怎么埋、准备何时回收"],
 "evidence":[{"claim":"一条关键结论","quote":"支持这条结论的原文短引（8–20字，必须逐字来自本段，不要改写）"}],
 "style":"叙述视角、句长节奏、对话密度、信息释放方式，2–3 句",
 "tags":["题材/类型/情绪标签"]
}

规则：
- 只写分析和摘要，不复制原文段落；引用最多 20 字。
- evidence 最多 5 条，quote 必须严格逐字来自本段；找不到就留空数组，不要编造。
- 不照抄句式；要写“怎么做/何时用/为什么有效/什么时候失效”。
- events 要按因果顺序，不要写成流水账。
- hooks 要能说明“读者为什么会继续看”，不要只写“很精彩”。
- 用梗要记录时机和失效条件，不要建议堆梗。
只输出 JSON。`,
    },
  ];
}

export function referenceMergeMessages({ title, url, chunks, genreLabel = '通用', focus = '', structureSummary = '' }) {
  return [
    { role: 'system', content: sys('网文拆书主编。先认真通读全部分段拆解，再提炼可迁移的写法；不复制原文，不照抄句式。') },
    {
      role: 'user',
      content: `把下面这些分段拆解合并成《${title || '未命名'}》的参考分析。
${url ? `来源：${url}` : ''}
类型路由：${genreLabel}。${focus}
${structureSummary ? `确定性结构量化：${structureSummary}` : ''}

${chunks.map((c, i) => `【第${i + 1}段拆解】\n${JSON.stringify(c)}`).join('\n\n')}

输出 JSON：
{
 "title":"参考书名",
 "premise":"一句话卖点（40字内）",
 "core":"核心内容梗概（300–600字，写主线、主角、冲突、结局方向，不复制原文）",
 "themes":["核心观点/主题（3–6 条，写成可讨论的问题或判断）"],
 "abilities":[{"name":"核心能力/金手指/设定卖点","summary":"机制与限制","why":"为什么能撑长篇","tags":["..."]}],
 "narrative":[{"name":"叙述手法","pattern":"怎么用（抽象模式，不引用原文）","effect":"对读者的作用"}],
 "narrativeFragments":[{"name":"可复用叙事片段","pattern":"场景/冲突/钩子的抽象结构","effect":"适合放在什么位置","tags":["..."]}],
 "viewpointFragments":[{"idea":"可复用的观点片段","use":"适合哪类角色/情节","tags":["..."]}],
 "styleEssence":[{"name":"样式精华","pattern":"可迁移的节奏/句式/视角/描写比例","effect":"对读者的作用"}],
 "structureRules":[{"name":"故事结构规则","pattern":"怎么搭/何时升级/何时反转","effect":"为什么有效"}],
 "characterRules":[{"name":"人物塑造规则","pattern":"登场/欲望/缺陷/关系/弧光怎么安排","effect":"为什么让读者记住"}],
 "memeRules":[{"name":"用梗规则","timing":"什么时机用","effect":"效果","risk":"什么时候会尬/失效"}],
 "hookRules":[{"type":"爆点/悬念/反转/情绪","entry":"从哪切入","why":"为什么有效","when":"适合放在哪"}],
 "foreshadowRules":[{"rule":"埋点规则","setup":"怎么埋","payoff":"何时回收","risk":"容易失败的点"}],
 "hooks":[{"type":"爽点/悬念/反转/情绪/设定","desc":"爆点是什么","why":"为什么有效"}],
 "structure":["整体结构节点（开场钩子/第一次升级/中点反转/高潮/结尾）"],
 "characters":[{"name":"","role":"","want":"","flaw":"","arc":""}],
 "style":"文风、节奏、视角、对话特点，3–5 句",
 "lessons":["可借鉴的写法（3–6 条）"],
 "avoid":["不建议照搬或容易失效的点（2–4 条）"],
 "tags":["题材/类型/情绪标签"]
}

规则：
- 只输出分析，不复制原文；引用不超过 12 字。
- 不照抄句式、独特比喻、角色名或专有设定；学习“怎么写”，不是“写了什么”。
- core 要能让人不看原文也知道这本书大概讲什么，但不要逐章复述。
- abilities 写“这本书靠什么核心设定/能力撑起来”，包括限制与代价。
- narrative / narrativeFragments / viewpointFragments / styleEssence / structureRules / characterRules / memeRules / hookRules / foreshadowRules 必须是抽象模式或规则，不得复制原文句子；用于后续创作时只借鉴结构，不照搬。
- 用梗规则要写时机、频率、对象和失效条件；不要建议堆梗。
- 爆点切入要写“从哪一句/哪个动作/哪条信息进入”，以及读者期待如何兑现。
- 埋点规则要写前置条件、线索密度、回收间隔和误导方式。
- hooks 至少 5 条，区分爽点、悬念、反转、情绪兑现、设定吸引力。
- themes 是“核心观点”，不是剧情概括。
- lessons 和 avoid 要具体到写法，不要写“加强人物”这种空话。
只输出 JSON。`,
    },
  ];
}

/* ---------------- 15. 读者视角 ---------------- */

export function readerMessages({ project, chapter, text, platformLabel, genreLabel }) {
  return [
    { role: 'system', content: sys('目标读者。你不是编辑，不要客气；只说自己真实的阅读感受。') },
    {
      role: 'user',
      content: `你是一名每天在${platformLabel || '网文平台'}追更的读者，喜欢${genreLabel || '这个题材'}。

下面是第 ${chapter?.n || 1} 章正文。读完后按第一反应评分（0–5 整数）：
- immersion 代入感：能不能很快进入场景和人物
- continueReading 继续阅读意愿：想不想点下一章
- skimRisk 跳读风险：越高表示越想快速滑过（0=逐字读，5=大量跳读）
- payoff 情绪兑现：这一章有没有给到期待中的东西

还要指出：
- skimAt：最想跳读的原文片段（最多 3 条，必须从正文原样摘 10–40 字）
- liked：最打动你的一处（最多 2 条）
- advice：具体可执行的改法（最多 3 条，不要"加强描写"这种空话）
- themeRecall：用你自己的话说，这一章主角相信什么、做了什么选择、付出什么代价；如果你说不出，直接写“说不清”
- themeQuestion：你觉得这本书在问什么问题（不要猜作者意图，只写你读到的）
- verdict：一句话，会不会追这本

输出 JSON：
{"immersion":0,"continueReading":0,"skimRisk":0,"payoff":0,"skimAt":[""],"liked":[""],"advice":[""],"themeRecall":"","themeQuestion":"","verdict":""}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 15.5 版本盲评 A/B ---------------- */

export function abCompareMessages({ project, chapter, textA, textB }) {
  return [
    { role: 'system', content: sys('盲评审稿人。你不知道两版分别由哪个模型写成，只按文本判断。') },
    {
      role: 'user',
      content: `下面是同一章的两个版本 A / B。请盲评，不要猜作者或模型。

【本章大纲】
${JSON.stringify(chapter?.outline || {}, null, 2).slice(0, 5000)}

【版本 A】
${textA}

【版本 B】
${textB}

评分维度（0–5 整数）：
- theme：主题是否通过选择/代价/母题落地，而不是说教
- voice：人物对白是否能遮住人名分辨，声线是否稳定
- readability：节奏、信息密度、章末钩子、是否愿意继续读

规则：
- 先分别打分，再选 winner：A / B / tie。
- 不要因为字数多就给高分；不要奖励解释性旁白。
- reason 写 2–3 句，必须指出具体差异（哪一处选择/对白/节奏）。
- 只输出 JSON。

输出 JSON：
{"A":{"theme":0,"voice":0,"readability":0},"B":{"theme":0,"voice":0,"readability":0},"winner":"A|B|tie","reason":""}
只输出 JSON。`,
    },
  ];
}

/* ---------------- 16. 人物声线盲测 ---------------- */

export function voiceSamplesMessages({ project, bibleBlock }) {
  const cast = [project.bible?.protagonist, ...(project.bible?.cast || [])].filter((p) => p?.name);
  return [
    { role: 'system', content: sys('对白教练') },
    {
      role: 'user',
      content: `根据下面的声线卡，为同一件小事写一组对白样本，用来测试读者能否遮住人名分辨说话人。

${bibleBlock}

要求：
- 在场角色：${cast.map((c) => c.name).join('、')}；每人 2 句，共 ${cast.length * 2} 句。
- 所有人谈同一件事：有人要卖掉一件旧物，其他人反对或试探。
- 只能靠句长、用词、称呼、口癖、禁忌话题、潜台词区分，不能靠人名、职业说明或旁白提示。
- 每句 10–40 字，像真正会出现在小说里的台词，不要解释声线。
- 禁止让角色直接说“我这个人就是……”。

输出 JSON：
{"lines":[{"speaker":"角色名","text":"台词"}]}
只输出 JSON。`,
    },
  ];
}

export function voiceCardsMessages({ project, bibleBlock, sample }) {
  const cast = [project.bible?.protagonist, ...(project.bible?.cast || [])].filter((p) => p?.name);
  return [
    { role: 'system', content: sys('对白设计师') },
    {
      role: 'user',
      content: `为下面这本小说的人物补“声线卡”，用于对话盲测和写作时保持口吻一致。

${bibleBlock}

${sample ? `【已有正文对白样本】\n${sample}\n` : ''}

要求：
- 只给这些人物写：${cast.map((c) => c.name).join('、')}；不要新增人物。
- 每人的声线必须彼此可区分，不能只换形容词。
- rhythm 写句长与停顿习惯（如“短句，常停顿，一句话不超过两次呼吸”）。
- lexicon 写常用词/专业词/文雅或粗俗程度。
- address 写怎么称呼别人（名字/外号/您/不称呼）。
- tics 2–3 个能直接放进台词的口头禅或固定句式。
- taboo 写绝不谈的话题，或一被问到就怎么转移。
- subtext 写嘴上说的和心里想的常见落差。
- sample 写一句 20 字以内的示例台词；有对白样本时优先模仿已有语气，但不要照抄原句。

输出 JSON：
{"characters":[{"name":"","voiceCard":{"rhythm":"","lexicon":"","address":"","tics":[""],"taboo":"","subtext":"","sample":""}}]}
只输出 JSON。`,
    },
  ];
}

export function voiceGuessMessages({ project, bibleBlock, lines }) {  return [
    { role: 'system', content: sys('盲听读者') },
    {
      role: 'user',
      content: `下面是一组匿名对白，说话人已去掉。请只根据声线卡判断每句是谁说的。

${bibleBlock}

【匿名对白】
${lines.map((l, i) => `${i + 1}. ${l.text}`).join('\n')}

要求：
- 每句必须从声线卡在册角色里选一个名字，不要新增人物。
- confidence 0–5：你有多确定。
- reason 只写判断依据（称呼/口癖/句长/潜台词），10–30 字。
- 如果两句实在分不清，也必须在 reason 里说明“可分不清”，不要随便猜。

输出 JSON：
{"guesses":[{"index":1,"name":"","confidence":0,"reason":""}]}
只输出 JSON。`,
    },
  ];
}
