/**
 * 内置网文技法库（原创策展，不来自任何真实作品）。
 * 用途：大纲与正文提示词按"题材 + 章节位置 + 钩子类型"确定性挑选注入；
 * 只借鉴结构与节奏，禁止照搬原句。可在项目设置里整库关闭。
 */

export const TECHNIQUE_TYPES = {
  opening: '开篇', hook: '章末钩子', cool: '爽点', pacing: '节奏',
  dialogue: '对白', foreshadow: '埋点', suspense: '悬念', emotion: '情绪',
  scene: '场景', ending: '收束',
};

export const TECHNIQUES = [
  /* ---- 开篇 ---- */
  { id: 'k01', type: 'opening', stage: ['golden3'], title: '开场即异常',
    summary: '第一段出现一件"不该发生的小事"，不解释，让违和感自己发酵。',
    usage: '300 字内抛出，靠具体细节而非旁白；异常越日常越瘆人。', tags: ['开篇'] },
  { id: 'k02', type: 'opening', stage: ['golden3'], title: '半截争执切入',
    summary: '以一句没头没尾的对话开场，读者从后半句倒推前因。',
    usage: '首行直接引语，说话人晚两行才出现。', tags: ['开篇', '对白'] },
  { id: 'k03', type: 'opening', stage: ['golden3'], title: '代价前置',
    summary: '主角已经付过一次代价，开场时正在收拾残局。',
    usage: '用"正在失去"替代"即将开始"；残局里埋本章目标。', tags: ['开篇', '代价'] },
  { id: 'k04', type: 'opening', stage: ['golden3'], title: '倒叙一帧',
    summary: '先给结局后一秒的画面，再跳回开头，两段之间只隔一次心跳。',
    usage: '倒叙帧不超过 150 字，且必须是本章会回到的时刻。', tags: ['开篇'] },

  /* ---- 章末钩子 ---- */
  { id: 'k05', type: 'hook', stage: ['any'], title: '物件预告',
    summary: '章末出现一个此前埋过的物件，位置或状态不对。',
    usage: '物件必须前文出现过；只写"它在那里"，不写主角反应。', tags: ['钩子', '埋点'] },
  { id: 'k06', type: 'hook', stage: ['any'], title: '一句台词掀桌',
    summary: '章末配角一句轻描淡写的话，推翻主角本章的全部判断。',
    usage: '台词越平静越好；禁止惊叹号。', tags: ['钩子'] },
  { id: 'k07', type: 'hook', stage: ['any'], title: '时间锁落下',
    summary: '章末给事件装上倒计时：天亮前、三日内、香燃尽时。',
    usage: '倒计时必须具体可感知，下一章立刻生效。', tags: ['钩子', '悬念'] },
  { id: 'k08', type: 'hook', stage: ['any'], title: '视线之外的动静',
    summary: '章末主角背对处传来动静，镜头停在他回头之前。',
    usage: '写到"他回头"为止，下一章写看见了什么。', tags: ['钩子'] },

  /* ---- 爽点 ---- */
  { id: 'k09', type: 'cool', stage: ['mid', 'golden3'], title: '旧债生息',
    summary: '多年前随手结的善缘（或结的仇），此刻连本带利地兑现。',
    usage: '善缘伏笔至少隔 3 章；兑现时让旁观者震惊代替主角自夸。', tags: ['爽点', '伏笔'] },
  { id: 'k10', type: 'cool', stage: ['mid'], title: '身份错位一拍',
    summary: '被轻视者亮出真本事的一瞬，压着写：先写对方不信，再写事实。',
    usage: '亮本事只用一个动作，评价交给旁人。', tags: ['爽点'] },
  { id: 'k11', type: 'cool', stage: ['mid', 'ending'], title: '以弱胜强靠借力',
    summary: '主角赢在借用规则/环境/敌人的力量，而不是自身暴涨。',
    usage: '先立"不能硬拼"，再写借哪一股力；力必须是前文出现过的。', tags: ['爽点', '规则'] },
  { id: 'k12', type: 'cool', stage: ['climax', 'ending'], title: '代价换来的高光',
    summary: '最亮的爽点紧贴最痛的代价，一页之内同场出现。',
    usage: '先付代价再给兑现，顺序不能反。', tags: ['爽点', '代价'] },

  /* ---- 节奏 ---- */
  { id: 'k13', type: 'pacing', stage: ['mid'], title: '三紧一松',
    summary: '连续两三段高压后，插一小段日常烟火气，再拉起。',
    usage: '松弛段不超过 200 字，且在松弛里埋下一个不安细节。', tags: ['节奏'] },
  { id: 'k14', type: 'pacing', stage: ['mid'], title: '切场景不切悬念',
    summary: '场景跳转时，把上一场景的悬念词带到下一场景开头。',
    usage: '跳过路程与等待，只写结果；悬念词重复出现但不解释。', tags: ['节奏'] },
  { id: 'k15', type: 'pacing', stage: ['climax'], title: '短句加速',
    summary: '高潮段落句子长度骤减，动词密度上升，段落只剩一两行。',
    usage: '前后文正常句长对比出加速感；高潮结束再放回长句。', tags: ['节奏'] },
  { id: 'k16', type: 'pacing', stage: ['mid'], title: '日常里藏刀',
    summary: '最平的一章里安排一处微小异常，让读者放不下。',
    usage: '异常不占用转折位，藏在对话或背景里，一章只藏一处。', tags: ['节奏', '埋点'] },

  /* ---- 对白 ---- */
  { id: 'k17', type: 'dialogue', stage: ['any'], title: '台词带目的',
    summary: '每段对话至少一方在争取什么；没有目的的对白删掉。',
    usage: '写前自问：这句话想改变什么？答不出就删。', tags: ['对白'] },
  { id: 'k18', type: 'dialogue', stage: ['mid'], title: '答非所问',
    summary: '用错位回答暴露人物心思：问A答B，B才是真话。',
    usage: '一章最多两次；错位要能被读者回溯理解。', tags: ['对白', '潜台词'] },
  { id: 'k19', type: 'dialogue', stage: ['mid'], title: '口癖带情绪',
    summary: '口头禅复现时节奏或音量变化，标出情绪而不是复读。',
    usage: '同一口癖连续两章原样出现即失效；变化写在标点与停顿上。', tags: ['对白', '声线'] },
  { id: 'k20', type: 'dialogue', stage: ['climax'], title: '沉默作答',
    summary: '关键问题用动作或停顿代替回答，让读者自己接线。',
    usage: '沉默段配一个具体小动作（倒茶、擦手）。', tags: ['对白', '情绪'] },

  /* ---- 埋点 ---- */
  { id: 'k21', type: 'foreshadow', stage: ['mid', 'golden3'], title: '三touch埋点',
    summary: '同一伏笔分三次埋：物件特写、台词提及、他人异常反应。',
    usage: '三次间隔≥1章，回收在两次之后；每次触点换角度。', tags: ['埋点'] },
  { id: 'k22', type: 'foreshadow', stage: ['mid'], title: '数字会说话',
    summary: '把关键数量写进日常（剩三根香、欠七百文），回收时数字对上。',
    usage: '数字出现时不强调；账要能被读者验算。', tags: ['埋点'] },
  { id: 'k23', type: 'foreshadow', stage: ['golden3'], title: '名字即伏笔',
    summary: '人物/店铺/地名里藏一个后文反转的字或典故。',
    usage: '不能太显；揭晓时让读者能回查原文。', tags: ['埋点'] },

  /* ---- 悬念 ---- */
  { id: 'k24', type: 'suspense', stage: ['any'], title: '信息差悬置',
    summary: '读者知道、主角不知道（或反之），把差值悬着不给。',
    usage: '差值每章最多补一小格，全程不齐。', tags: ['悬念'] },
  { id: 'k25', type: 'suspense', stage: ['mid'], title: '第三者转述',
    summary: '关键真相由旁观者说出，且说的人别有用心。',
    usage: '转述必须半真半假；主角的反应写动作不写心理。', tags: ['悬念'] },
  { id: 'k26', type: 'suspense', stage: ['climax'], title: '线索反转',
    summary: '已确认的证据突然指向相反方向，且旧解释仍然成立。',
    usage: '反转前给一次"证人改口"或"物证换位"。', tags: ['悬念'] },

  /* ---- 情绪 ---- */
  { id: 'k27', type: 'emotion', stage: ['any'], title: '情绪外化',
    summary: '悲伤不写悲伤，写手上的动作停了半拍。',
    usage: '配一个可用镜头拍下来的生理反应或小动作。', tags: ['情绪'] },
  { id: 'k28', type: 'emotion', stage: ['mid'], title: '反差拍',
    summary: '大笑、热闹之后立刻接一个冷细节，情绪落差出张力。',
    usage: '冷细节与热闹同一场景；不解释落差。', tags: ['情绪'] },
  { id: 'k29', type: 'emotion', stage: ['climax', 'ending'], title: '延迟崩溃',
    summary: '巨变当下人物是木的，几页后由小事触发崩溃。',
    usage: '触发物必须是巨变现场出现过的小东西。', tags: ['情绪'] },

  /* ---- 场景 ---- */
  { id: 'k30', type: 'scene', stage: ['any'], title: '两感锚点',
    summary: '每个新场景固定两样感官物（声+味、光+温度），后文复现。',
    usage: '复现时改变状态（灯更暗、味变酸）暗示时间与情绪。', tags: ['场景'] },
  { id: 'k31', type: 'scene', stage: ['mid'], title: '场景即态度',
    summary: '环境描写带人物立场：同一间屋子，不同人看到的东西不同。',
    usage: ' POV 视角内写景；景物选择暴露他的心事。', tags: ['场景'] },
  { id: 'k32', type: 'scene', stage: ['climax'], title: '道具收束',
    summary: '高潮场景结束用一件道具的归宿收尾，不言胜负。',
    usage: '道具是本章出现过且带归属的。', tags: ['场景', '收束'] },

  /* ---- 收束 ---- */
  { id: 'k33', type: 'ending', stage: ['ending'], title: '静场定格',
    summary: '章末画面静止：一个动作停在半途，一句话停在半句。',
    usage: '定格前完成本章全部信息交付，不留待下一章补。', tags: ['收束', '钩子'] },
  { id: 'k34', type: 'ending', stage: ['ending', 'climax'], title: '账本式收尾',
    summary: '章末用一笔账、一张单据、一行记录收束，冷而有力。',
    usage: '记录内容与本章代价对得上；不写感言。', tags: ['收束'] },
  { id: 'k35', type: 'ending', stage: ['ending'], title: '回头一瞥',
    summary: '离场前主角回望一次，看到的与他初来时不同。',
    usage: '用差异代替总结；差异点必须前文出现过。', tags: ['收束'] },

  /* ---- 题材特调 ---- */
  { id: 'k36', type: 'cool', stage: ['mid'], genres: ['infinite'], title: '规则内作弊',
    summary: '主角赢在把规则条款用到对手想不到的角落，而不是违规。',
    usage: '先展示条款原文，再展示用法；裁判方认账。', tags: ['规则', '爽点'] },
  { id: 'k37', type: 'suspense', stage: ['mid'], genres: ['mystery'], title: '证词互相咬',
    summary: '三份证词两两兼容、合起来必有一假，让读者自己当侦探。',
    usage: '证词全文给出，不替读者总结矛盾。', tags: ['悬念'] },
  { id: 'k38', type: 'cool', stage: ['mid'], genres: ['xuanhuan', 'xianxia'], title: '境界不等于胜',
    summary: '越级战靠准备、地形与对手破绽，突破只是入场券。',
    usage: '战胜要素提前一章备齐至少两样。', tags: ['爽点'] },
  { id: 'k39', type: 'emotion', stage: ['mid'], genres: ['romance'], title: '退半步的告白',
    summary: '心动时刻让人物先退半步，把告白换成一句关心日常的话。',
    usage: '关心内容与两人共同经历挂钩。', tags: ['情绪'] },
  { id: 'k40', type: 'pacing', stage: ['mid'], genres: ['farming', 'history'], title: '四季换幕',
    summary: '用节气/农时/朝局节律切章，时间流逝自带实感。',
    usage: '章首一句物候，本章事件与之呼应或反衬。', tags: ['节奏', '场景'] },
  { id: 'k41', type: 'hook', stage: ['any'], genres: ['cthulhu'], title: '认知裂缝',
    summary: '章末让一个可靠常识失效一小块（影子多了、门框歪了）。',
    usage: '只给一个不可能细节，其余全部正常。', tags: ['钩子', '悬念'] },
  { id: 'k42', type: 'dialogue', stage: ['mid'], genres: ['palace'], title: '礼数作刃',
    summary: '冲突藏在完全合乎礼数的台词里，敬语越重杀意越冷。',
    usage: '礼数用典准确；真正意图靠读者解码。', tags: ['对白'] },
  { id: 'k43', type: 'scene', stage: ['mid'], genres: ['urban', 'scifi'], title: '旧物计时',
    summary: '用一件旧物（旧表、老歌、巷口味道）标记主角的变化。',
    usage: '同一旧物全篇出现≥3次，每次状态不同。', tags: ['场景', '埋点'] },
  { id: 'k44', type: 'cool', stage: ['mid'], genres: ['urban'], title: '专业即爽点',
    summary: '用真实行业细节压住对手：外行看热闹的那一行话。',
    usage: '细节须可查证；术语后紧跟一句人话解释。', tags: ['爽点'] },
];

/** 题材适配 + 章节位置 → 确定性挑 4 条（同类型不重复） */
export function pickTechniques(project, chapter, n) {
  const enabled = project?.settings?.techniques !== false;
  if (!enabled) return [];
  const genre = project?.genre || '';
  const pool = TECHNIQUES.filter((t) => !t.genres?.length || t.genres.includes(genre));
  if (!pool.length) return [];
  const isVolEnd = (project?.volumes || []).some((v) => Number(v.toChapter) === Number(n));
  const stages = new Set(['any']);
  if (Number(n) <= 3) stages.add('golden3');
  else stages.add('mid');
  if (isVolEnd) { stages.add('ending'); stages.add('climax'); }
  const hookType = String(chapter?.outline?.hookType || '');
  const relevant = pool.filter((t) => !t.stage?.length || t.stage.some((s) => stages.has(s)));
  const ranked = [...relevant].sort((a, b) => {
    const score = (t) => (hookType && t.type === 'hook' ? 1 : 0) + (t.genres?.length ? 1 : 0);
    return score(b) - score(a);
  });
  const start = (Number(n) * 7 + String(hookType).length) % Math.max(1, ranked.length);
  const picked = [];
  const usedTypes = new Set();
  for (let i = 0; i < ranked.length && picked.length < 4; i++) {
    const t = ranked[(start + i * 3) % ranked.length];
    if (usedTypes.has(t.type)) continue;
    usedTypes.add(t.type);
    picked.push(t);
  }
  return picked;
}

/** 渲染为提示词块；总量控制在 ~350 token */
export function techniqueBlock({ project, chapter, n } = {}) {
  const picked = pickTechniques(project, chapter, n);
  if (!picked.length) return '';
  const lines = picked.map((t) =>
    `· 【${TECHNIQUE_TYPES[t.type] || t.type}·${t.title}】${t.summary}（用法：${t.usage}）`);
  return `【本章技法提示（只借鉴结构与节奏，禁止照搬原句或复用同一桥段）】\n${lines.join('\n')}`;
}
