/**
 * 模板体系：题材包 × 文风包 × 视角/时态 × 平台腔调 × 角色原型
 * 设计为可叠加的 mixin，冲突按 平台 > 视角 > 文风 > 题材 的优先级解析。
 */

export const GENRES = {
  xuanhuan: {
    id: 'xuanhuan', label: '玄幻', icon: '鳞',
    tagline: '境界、宗门、天骄与逆命',
    world: '以"境界体系"为骨架的世界：修行者以灵气淬体，境界分层明确，越阶需要代价。宗门、世家、秘境构成权力三角。',
    pillars: ['力量体系必须可量化、可感知', '升级要有代价与瓶颈', '敌人要随主角成长而升级'],
    pitfalls: ['境界通胀（前期天骄满地走）', '越阶战斗缺乏代价', '配角沦为工具人'],
    tropes: ['退婚/被逐', '秘境夺宝', '宗门大比', '血脉觉醒', '老爷爷/残魂指点'],
    addresses: ['师尊', '道友', '晚辈', '阁下'],
    tempo: '每 3–5 章一个小高潮，每卷一次大突破',
  },
  xianxia: {
    id: 'xianxia', label: '仙侠', icon: '鹤',
    tagline: '问道、因果、飞升与执念',
    world: '仙门林立，修行即修心。天道有缺，飞升是骗局或考验。因果、誓约、道心是本世界的硬规则。',
    pillars: ['道心与选择互为因果', '仙凡殊途的情感张力', '术法描写要有意象而非数值'],
    pitfalls: ['把仙侠写成换皮玄幻', '道心口号化', '飞升设定前后矛盾'],
    tropes: ['下山历练', '师门恩怨', '渡劫', '斩情/守情', '转世因果'],
    addresses: ['道友', '前辈', '师兄', '仙子'],
    tempo: '以"劫"为节奏单位，每个劫难推进一次道心变化',
  },
  urban: {
    id: 'urban', label: '都市', icon: '楼',
    tagline: '现代规则下的欲望与反击',
    world: '当代都市，金钱、权力、人情构成隐形等级。超自然元素若存在，必须有明确边界与代价。',
    pillars: ['冲突必须落在现实利益上', '信息差是主要武器', '打脸要建立在规则之内'],
    pitfalls: ['无脑装逼打脸', '反派降智', '金钱数字失真'],
    tropes: ['隐藏身份', '职场逆袭', '豪门恩怨', '旧友重逢', '商业狙击'],
    addresses: ['林总', '哥', '小姐', '先生'],
    tempo: '每章一个"憋屈—反转"闭环',
  },
  mystery: {
    id: 'mystery', label: '悬疑', icon: '雾',
    tagline: '线索、误导与不可靠叙述',
    world: '现实或近现实，规则是"所有超常现象最终要有可解释的落点"（或明确宣布为超自然）。',
    pillars: ['每个场景至少埋一条可回收线索', '读者掌握的信息必须可回溯', '反转要重写前面的理解而非推翻'],
    pitfalls: ['靠隐藏信息制造反转', '凶手动机单薄', '线索只在揭晓时出现'],
    tropes: ['密闭空间', '连环案', '双线叙事', '不可靠叙述者', '倒计时'],
    addresses: ['警官', '先生', '女士'],
    tempo: '每 2 章一次线索升级，每卷一次认知颠覆',
  },
  scifi: {
    id: 'scifi', label: '科幻', icon: '轨',
    tagline: '设定即主角，代价即戏剧',
    world: '一个核心科技/物理假设，推演出社会结构与伦理后果。设定必须自洽，且能生成冲突。',
    pillars: ['一个核心设定贯穿全书', '技术必须有社会代价', '用具体细节代替术语堆砌'],
    pitfalls: ['设定说明文', '科技万能', '社会结构不与技术匹配'],
    tropes: ['第一次接触', '意识上传', '时间悖论', '殖民船', 'AI 觉醒'],
    addresses: ['博士', '舰长', '指挥官'],
    tempo: '每卷揭示设定的一层真相',
  },
  romance: {
    id: 'romance', label: '言情', icon: '笺',
    tagline: '关系的推拉与自我成长',
    world: '关系即世界。外部事件的作用是逼迫两人面对关系中的真实问题。',
    pillars: ['每次靠近都伴随一次代价', '冲突来自价值观而非误会', '配角要有自己的生活'],
    pitfalls: ['误会推动一切', '男主只负责宠', '女主人格前后不一'],
    tropes: ['契约关系', '久别重逢', '身份差', '双向暗恋', '破镜重圆'],
    addresses: ['你', '她', '先生'],
    tempo: '每 3 章一次关系状态变化',
  },
  history: {
    id: 'history', label: '历史', icon: '简',
    tagline: '制度、人心与时代的缝隙',
    world: '真实朝代为底，虚构人物填入历史缝隙。礼制、称谓、物质条件必须成立。',
    pillars: ['制度约束人物选择', '胜利要有后勤与人心基础', '避免现代价值观直出'],
    pitfalls: ['现代口吻', '制度想当然', '主角无所不能'],
    tropes: ['权谋站队', '边关军功', '科举晋升', '家族兴衰'],
    addresses: ['大人', '殿下', '先生', '足下'],
    tempo: '以事件（战、案、灾、变）为章节骨架',
  },
  infinite: {
    id: 'infinite', label: '无限流', icon: '环',
    tagline: '副本、规则与人性实验',
    world: '主神/系统发布副本，规则先于剧情。每个副本是一套可被推理的规则系统。',
    pillars: ['规则要明示且可被玩家利用', '团队关系随副本变化', '代价与积分体系稳定'],
    pitfalls: ['规则临时加设定', '队友只为送死', '副本同质化'],
    tropes: ['新手副本', '隐藏规则', '队友背叛', '团灭危机', '兑换强化'],
    addresses: ['队长', '新人', '大佬'],
    tempo: '一副本一卷，卷内 3 次规则升级',
  },
  cthulhu: {
    id: 'cthulhu', label: '克苏鲁', icon: '瞳',
    tagline: '认知崩塌与不可名状',
    world: '宇宙冷漠，人类认知有限。理智是资源，知识即污染。',
    pillars: ['恐怖来自"理解得太多"', '不要正面描写不可名状之物', '调查推进=理智下降'],
    pitfalls: ['怪物具象化', '靠 jump scare', '主角全知全能'],
    tropes: ['旧宅调查', '邪教仪式', '失忆日记', '梦境侵蚀'],
    addresses: ['教授', '先生', '医生'],
    tempo: '每章一次"认知边界后退"',
  },
  farming: {
    id: 'farming', label: '种田', icon: '穗',
    tagline: '一砖一瓦，把日子过成史诗',
    world: '资源稀缺的日常世界，成长来自积累与经营，冲突来自生存与邻里。',
    pillars: ['每章有可感知的"增量"', '细节要具体到工具与做法', '温情与算计并存'],
    pitfalls: ['流水账', '困难秒解', '反派脸谱化'],
    tropes: ['分家', '开荒', '手艺致富', '灾年', '全村致富'],
    addresses: ['婶子', '当家的', '里正'],
    tempo: '以季节/农时为节奏',
  },
  palace: {
    id: 'palace', label: '宫斗', icon: '阙',
    tagline: '礼制之下的生存博弈',
    world: '后宫等级森严，恩宠、子嗣、家族三位一体。一句话可以杀人。',
    pillars: ['每个动作都有政治含义', '信息是最贵的资源', '胜利伴随失去'],
    pitfalls: ['现代思维', '皇帝降智', '靠巧合翻盘'],
    tropes: ['选秀入宫', '争宠', '构陷', '家族牵连', '母凭子贵'],
    addresses: ['娘娘', '嫔妾', '陛下', '姐姐'],
    tempo: '以"事件—构陷—反制"三章循环',
  },
};

export const STYLES = {
  cold: {
    id: 'cold', label: '冷峻白描', icon: '刃',
    desc: '短句、低修饰、动作与物象说话。情绪藏在细节里，不解释。',
    sentence: 14, dialogue: 0.28, metaphor: 'low',
    rules: ['少用形容词，多用动词与名词', '不写"他感到"，写"他做了什么"', '段落不超过 5 行'],
    banned: ['心中五味杂陈', '说不出话来', '宛如实质', '不由得'],
    samples: ['雨停在子时。当铺的灯还亮着，像一只没闭的眼。'],
  },
  classical: {
    id: 'classical', label: '古典雅致', icon: '砚',
    desc: '文言余韵的白话，节奏从容，善用对仗与意象。',
    sentence: 22, dialogue: 0.22, metaphor: 'mid',
    rules: ['多用四字结构，但不生造', '写景即写心', '避免现代口语与网络词'],
    banned: ['搞定', '没问题', 'OK', '莫名'],
    samples: ['檐角铁马轻响，一庭月色凉如水。'],
  },
  webnovel: {
    id: 'webnovel', label: '网文爽感', icon: '焰',
    desc: '短段落、强钩子、camera-close 视角，每隔几段给一次情绪兑现。',
    sentence: 16, dialogue: 0.34, metaphor: 'low',
    rules: ['开篇 100 字内必须出现冲突或悬念', '每 800 字一次情绪兑现', '章末必须留钩子'],
    banned: ['冗长的环境描写', '大段说明'],
    samples: ['他抬起头。所有人都安静了。'],
  },
  cinematic: {
    id: 'cinematic', label: '电影感', icon: '璟',
    desc: '镜头语言：景别切换、声音先行、留白。',
    sentence: 18, dialogue: 0.26, metaphor: 'mid',
    rules: ['场景开头先给声音或光线', '用镜头切换代替转场词', '重要动作放慢'],
    banned: ['与此同时', '另一边'],
    samples: ['门开了一条缝。走廊尽头的灯，闪了三下。'],
  },
  lightnovel: {
    id: 'lightnovel', label: '轻小说', icon: '樱',
    desc: '第一人称吐槽、节奏轻快、对话密度高。',
    sentence: 15, dialogue: 0.42, metaphor: 'mid',
    rules: ['允许内心吐槽', '对话推动剧情', '每章至少一次轻喜剧节拍'],
    banned: ['沉闷的长段心理描写'],
    samples: ['说实话，我当时的第一反应是——跑。'],
  },
  stream: {
    id: 'stream', label: '意识流', icon: '漪',
    desc: '感官与记忆交织，时间可折叠，句子牵引句子。',
    sentence: 26, dialogue: 0.18, metaphor: 'high',
    rules: ['以感官为锚点跳跃', '允许不完整句', '避免全知解释'],
    banned: ['首先', '其次', '总之'],
    samples: ['她想起那年夏天的蝉，和蝉声里母亲切西瓜的声音。'],
  },
};

export const POVS = {
  'first': { id: 'first', label: '第一人称', rule: '全篇使用"我"，叙述者只能知道、看到、听到其视角内的信息。' },
  'third-limited': { id: 'third-limited', label: '第三人称限知', rule: '每章锁定一个 POV 人物的感官与认知，不越界写他人内心。' },
  'third-omniscient': { id: 'third-omniscient', label: '第三人称全知', rule: '可进入多人内心，但每次切换需有明确段落分隔。' },
  'dual': { id: 'dual', label: '双视角交替', rule: '按章或按节交替两位主角视角，切换处必须标注时间锚点。' },
};

export const TENSES = {
  past: { id: 'past', label: '过去时', rule: '叙事使用过去时语感（了/曾/那时），对话用现在时。' },
  present: { id: 'present', label: '现在时', rule: '叙事使用现在时语感，强化临场感。' },
};

export const PLATFORMS = {
  qidian: { id: 'qidian', label: '起点', rule: '章末强钩子；每章 2200–3200 字；爽点要"兑现—升级—再悬念"。' },
  fanqie: { id: 'fanqie', label: '番茄', rule: '短句短段；每 500 字一个小反转；避免长段设定说明；章节 1800–2600 字。' },
  zhihu: { id: 'zhihu', label: '知乎盐选', rule: '开篇 200 字抛出极端情境；第一人称强代入；章节 3000–5000 字。' },
  publish: { id: 'publish', label: '传统出版', rule: '重文学性；允许留白与慢节奏；少用感叹号与网络语。' },
  general: { id: 'general', label: '通用', rule: '均衡节奏，兼顾可读性与文学性。' },
};

export const ARCHETYPES = {
  avenger: { id: 'avenger', label: '复仇者', voice: '话少，句短，习惯用反问收尾', taboo: '不提家人', want: '让仇人付出代价', flaw: '把所有人当棋子' },
  guardian: { id: 'guardian', label: '守护者', voice: '温和但坚定，常用"我来"', taboo: '无法容忍无辜受伤', want: '守住某个人/地方', flaw: '不肯求助' },
  schemer: { id: 'schemer', label: '谋士', voice: '逻辑清晰，爱用条件句', taboo: '被说"算错了"', want: '证明自己的判断', flaw: '把感情也算进变量' },
  wanderer: { id: 'wanderer', label: '浪子', voice: '玩笑话打头，认真话藏在后面', taboo: '被问过去', want: '找到落脚处', flaw: '临门一脚就逃' },
  idealist: { id: 'idealist', label: '理想主义者', voice: '爱讲道理，语速快', taboo: '被指虚伪', want: '改变规则', flaw: '不肯妥协' },
  survivor: { id: 'survivor', label: '幸存者', voice: '话里常带"那时候"', taboo: '密闭空间', want: '活下去并证明值得', flaw: '过度警觉' },
  prodigy: { id: 'prodigy', label: '天才', voice: '用词精准，偶尔刻薄', taboo: '被同情', want: '抵达无人到过之处', flaw: '不懂人心' },
  healer: { id: 'healer', label: '医者', voice: '平静，习惯先问"哪里疼"', taboo: '见死不救', want: '弥补一次失败', flaw: '把自己排在最后' },
};

export const GENRE_LIST = Object.values(GENRES).map((g) => ({ id: g.id, label: g.label, icon: g.icon, tagline: g.tagline }));
export const STYLE_LIST = Object.values(STYLES).map((s) => ({ id: s.id, label: s.label, icon: s.icon, desc: s.desc }));
export const POV_LIST = Object.values(POVS);
export const TENSE_LIST = Object.values(TENSES);
export const PLATFORM_LIST = Object.values(PLATFORMS);
export const ARCHETYPE_LIST = Object.values(ARCHETYPES).map((a) => ({ id: a.id, label: a.label, want: a.want, flaw: a.flaw }));

/** 合并模板，返回解析后的写作契约与冲突清单 */
export function composeTemplate(project = {}) {
  const genre = GENRES[project.genre] || GENRES.xuanhuan;
  const styleIds = (project.styles && project.styles.length ? project.styles : ['cold']).filter((s) => STYLES[s]);
  const styles = (styleIds.length ? styleIds : ['cold']).map((s) => STYLES[s]);
  const pov = POVS[project.pov] || POVS['third-limited'];
  const tense = TENSES[project.tense] || TENSES.past;
  const platform = PLATFORMS[project.platform] || PLATFORMS.general;

  const avg = (key, fallback) => {
    const vals = styles.map((s) => s[key]).filter((v) => typeof v === 'number');
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : fallback;
  };

  const sentence = Math.round(avg('sentence', 16));
  const dialogue = Math.round(avg('dialogue', 0.3) * 100) / 100;
  const banned = [...new Set(styles.flatMap((s) => s.banned || []))];
  const rules = [...new Set(styles.flatMap((s) => s.rules || []))];
  const conflicts = [];

  if (styles.length > 1) {
    const lens = styles.map((s) => s.sentence);
    if (Math.max(...lens) - Math.min(...lens) >= 8) {
      conflicts.push(`句长偏好冲突：${styles.map((s) => `${s.label}(${s.sentence})`).join(' / ')}，已取加权均值 ${sentence} 字`);
    }
    const dl = styles.map((s) => s.dialogue);
    if (Math.max(...dl) - Math.min(...dl) >= 0.15) {
      conflicts.push(`对话占比冲突：${styles.map((s) => `${s.label}(${Math.round(s.dialogue * 100)}%)`).join(' / ')}，已取均值 ${Math.round(dialogue * 100)}%`);
    }
  }

  const archetypes = (project.archetypes || []).map((id) => ARCHETYPES[id]).filter(Boolean);

  const block = [
    `【题材契约：${genre.label}】${genre.world}`,
    `硬性支柱：${genre.pillars.join('；')}`,
    `同类陷阱（务必规避）：${genre.pitfalls.join('；')}`,
    `可用桥段库（择一变化，不得照搬）：${genre.tropes.join('、')}`,
    `称谓系统：${genre.addresses.join('、')}`,
    `【文风契约：${styles.map((s) => s.label).join(' + ')}】`,
    ...rules.map((r) => `· ${r}`),
    `· 平均句长约 ${sentence} 字；对话占比约 ${Math.round(dialogue * 100)}%`,
    `· 禁用表达：${banned.join('、') || '（无）'}`,
    `· 风格样例（模仿语感，不得抄句）：${styles[0].samples.join(' ')}`,
    `【叙述契约】${pov.rule}${tense.rule}`,
    `【平台契约：${platform.label}】${platform.rule}`,
    archetypes.length
      ? `【角色原型锚点】${archetypes.map((a) => `${a.label}：想要${a.want}，缺陷是${a.flaw}，说话${a.voice}`).join('；')}`
      : '',
  ].filter(Boolean).join('\n');

  return { genre, styles, pov, tense, platform, archetypes, sentence, dialogue, banned, rules, conflicts, block };
}

/** 方向卡的可选类型。用户在构思页可以勾选，默认取前三个。 */
export const DIRECTION_ANGLES = [
  { id: 'concept', label: '高概念', desc: '设定驱动，冲突强，升级路径清晰' },
  { id: 'emotion', label: '情绪向', desc: '人物关系与情感张力驱动，余味长' },
  { id: 'subversion', label: '反套路', desc: '视角或结构新鲜，差异化强' },
  { id: 'ensemble', label: '群像', desc: '多视角、多阵营，一件事有多个版本' },
  { id: 'mystery', label: '悬念', desc: '开篇即事件，信息差驱动追读' },
  { id: 'light', label: '轻松/日常', desc: '把高概念降维成日常经营与关系喜剧' },
];
