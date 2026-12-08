/**
 * Mock 模型：无 API Key 时也能完整演练全流程。
 * 输出由输入的 beat / bible 驱动，保证"改大纲 → 正文跟着变"的可见因果。
 */
import { hash, paragraphs, sentences, countWords, truncate } from './util.mjs';
import { guessNames } from './importer.mjs';

function rng(seed) {
  let a = hash(String(seed)) || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (r, arr) => arr[Math.floor(r() * arr.length) % arr.length];

const W = {
  sound: ['风从檐下穿过，带着湿土味。', '远处有铁器轻碰的声响，一下，又一下。', '能听见自己的呼吸，比想象中重。', '屋里有很轻的滴水声，落进某种容器里。', '街那头有人在收摊，竹竿磕在石板上。'],
  light: ['灯芯结了一段花，光压低了些。', '天光从纸窗渗进来，是灰白色。', '烛火被风推得歪了一下，影子跟着挪。', '月光落在门槛上，像一层薄霜。', '没有灯，只有炉膛里一点红。'],
  smell: ['空气里有旧木头和陈墨的味道。', '一股药味，苦得发涩。', '她闻到了雨前的那种腥气。', '桌上有冷掉的茶，浮着一层油光。'],
  body: ['他的手指停在袖口，没有再动。', '她把杯子放下，杯底磕出一声轻响。', '他往后退了半步，脚后跟碰到门槛。', '她没有立刻回答，先看了一眼门外。', '他抬起眼，目光在她脸上停了一瞬。'],
  think: ['他心里清楚，这一步退不得。', '她忽然意识到，对方等的不是这句话。', '有些事一旦问出口，就再也回不去了。', '这个念头只闪了一下，被她按了下去。'],
};

function sceneOpening(r, place, pov, timeWord) {
  const t = timeWord || '夜里';
  return [
    `${t}，${place}。${pick(r, W.sound)}`,
    `${pick(r, W.light)}${pick(r, W.smell)}`,
  ].join('');
}

function renderBeat(r, beat, cast) {
  const pov = beat.pov || cast[0] || '他';
  const name = /^[他她]$/.test(pov) ? pov : pov;
  const place = beat.place || '屋内';
  const lines = [];

  lines.push(sceneOpening(r, place, name, beat.time));
  lines.push(`${name}来的时候，${pick(r, W.think)}`);

  if (beat.goal) {
    lines.push(`这一趟，${name}是为了${beat.goal.replace(/^要/, '')}。`);
  }

  const obstacle = beat.obstacle || '';
  if (obstacle) {
    lines.push(`${obstacle.replace(/^[^，]*要/, '')}——对方把话摆在那里，不轻不重。`);
    lines.push(pick(r, W.body));
    lines.push(`“${pick(r, ['你知道我要什么。', '这件事，没有商量的余地。', '你确定要问下去？', '规矩就是规矩。'])}”`);
    lines.push(`${name}没有接话。${pick(r, W.think)}`);
  }

  if (beat.turn) {
    lines.push('转折来得很轻。');
    lines.push(`${beat.turn.replace(/^[^，]*发现/, '她发现')}。`);
    lines.push(pick(r, W.body));
  }

  if (beat.exit_hook) {
    lines.push(`${beat.exit_hook}。`);
    lines.push(`${name}的手指，慢慢收紧了。`);
  }

  return lines.join('\n\n');
}

export function mockProse(ctx = {}) {
  const { project = {}, chapter = {}, text = '', seed = '' } = ctx;
  const beats = chapter.outline?.beats || [];
  const cast = (chapter.outline?.cast || project.castNames || ['他']).filter(Boolean);
  const r = rng(`${project.id || ''}-${chapter.n || 0}-${seed}`);
  const targetWords = Math.min(chapter.outline?.targetWords || project.lengthPlan?.wordsPerChapter || 2400, 2600);

  const parts = [];
  if (text && text.trim()) {
    // 续写：接住最后一句话的语感
    parts.push(`那句话落地之后，屋里静了片刻。`);
  }

  if (!beats.length) {
    const fallback = [
      { pov: cast[0] || '他', place: '屋内', goal: '弄清一件旧事', obstacle: '对方不肯说', turn: '她发现对方也在等', exit_hook: '门外传来脚步声' },
    ];
    for (const b of fallback) parts.push(renderBeat(r, b, cast));
  } else {
    beats.forEach((b, i) => {
      if (i > 0) parts.push(pick(r, ['半个时辰后。', '话说到这里，天已经暗透了。', '再开口时，两个人都换了语气。', '事情没有结束，只是换了个方向。']));
      parts.push(renderBeat(r, b, cast));
    });
  }

  // 补足篇幅：加一段余韵与钩子
  parts.push([
    `${pick(r, W.sound)}`,
    `${cast[0] || '他'}站起身，${pick(r, ['把椅子推回原位', '替她把门掩上', '在门口停了一停'])}。`,
    `${pick(r, ['有些账，迟早要算。', '这一夜之后，很多事都不一样了。', '他没有回头。'])}`,
  ].join(''));

  let out = parts.join('\n\n');
  // 用短段扩写到目标篇幅（mock 的"篇幅填充"，真实模型不需要）
  const fillers = [
    `窗外的雨小了些，石板路上积着水，映出半截灯影。`,
    `隔墙有人在低声说话，听不清内容，只听见尾音往下坠。`,
    `茶已经凉透，杯壁上留着一圈深色的痕。`,
    `她想起很多年前的一个下午，也是这样的光。`,
    `檐下的风铃响了一下，随即又静下去。`,
    `桌上的账册摊开着，最后一页的字迹比前面用力。`,
    `楼下的门开了又合，脚步声停在半途。`,
    `灯花爆了一下，屋里暗了半寸。`,
    `有人在外头磨刀，声音很慢。`,
    `桌上那碗面已经坨了，筷子还架着。`,
    `风把窗纸吹得鼓起来，又贴回去。`,
    `远处的更鼓敲过三下，尾音散在巷子里。`,
    `墙角的影子挪了挪，像是有人换了个姿势。`,
    `她把袖口收紧，指尖有点凉。`,
    `井台边有水渍，一直延到门口。`,
    `街上有马蹄声，近了一阵又远了。`,
    `灶膛里还剩一点火，映着半张脸。`,
    `屋檐滴水，落在石阶上，一下一下。`,
  ];
  let i = 0;
  const offset = Math.abs(Number(chapter.n || 0)) * 3;
  while (countWords(out) < targetWords * 0.86 && i < 60) {
    out += `\n\n${fillers[(i + offset) % fillers.length]}`;
    i++;
  }
  return out;
}

/* ---------------- JSON 任务 ---------------- */

const NAMES = ['林砚', '沈渡', '苏晚', '裴照', '阿箬', '陆停舟', '白蘅', '谢无咎'];

export function mockJSON(task, ctx = {}) {
  const { project = {}, chapter = {}, extra = {} } = ctx;
  const r = rng(`${task}-${project.id || ''}-${chapter.n || 0}-${extra.seed || ''}`);
  const genre = project.genre || 'xuanhuan';
  const cast = ctx.cast?.length ? ctx.cast : NAMES.slice(0, 3);
  const title = project.title || '无名之书';

  if (task === 'directions') {
    const premise = String(extra.premise || project.premise || '一个尚未命名的世界').trim();
    const core = premise.replace(/\s+/g, '').replace(/[。！？…]+$/, '');
    let shortCore = core;
    if (core.length > 30) {
      const cut = core.slice(0, 30);
      const clean = cut.replace(/[^，。；！？]*$/, '').replace(/[，、；：]+$/, '');
      shortCore = (clean.length >= 12 ? clean : cut) + '……';
    }
    const lead = /[。！？…]$/.test(shortCore) ? shortCore : shortCore + '。';
    const angleIds = (extra.angles && extra.angles.length)
      ? extra.angles.slice(0, 6)
      : ['concept', 'emotion', 'subversion'];

    const pool = [...NAMES];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const [a, b, c] = pool;
    const place = pick(r, ['城西旧宅', '临街旧铺', '临河的驿站', '没有招牌的药铺', '废弃的祠堂', '城南的旧戏楼']);
    const cost = pick(r, ['十年阳寿', '一段最重要的记忆', '一个名字', '回到故乡的资格', '最后一件信物']);
    const want = pick(r, ['把日子过回原样', '找回一个人', '弄清那晚发生了什么', '守住一件东西', '把欠的债还清']);
    const second = pick(r, ['沈渡', '裴照', '陆停舟', '谢无咎']) === a ? b : pick(r, ['沈渡', '裴照', '陆停舟', '谢无咎']);
    const rot = (arr, k) => arr[(Math.abs(Number(extra.variation || 1)) + k) % arr.length];

    const templates = {
      concept: () => ({
        name: rot(['换命', '代价', '缺口', '典当', '赊账', '尾款', '旧印', '第三笔'], 0),
        logline: `${lead}${a}很快发现：规则允许你做任何事，只要付得起${cost}。`,
        hook: pick(r, ['第三次交易之后，他忘了自己为什么来。', `${a}在账本上看见了自己的名字。`, `有人替他付过一次账，代价还没到。`]),
        tone: '冷峻、强设定',
        why: '一个可量化代价的核心设定，能持续产出冲突与升级。',
      }),
      emotion: () => ({
        name: rot(['余温', '归期', '未寄出的信', '灯下', '长夜', '回信', '等一个人', '旧照片'], 1),
        logline: `${lead}${a}只想${want}，可${place}里每个人都记得那件事。`,
        hook: pick(r, ['她要守住的不是秘密，是一个人。', '所有人都劝他别再问了，除了那个不该出现的人。']),
        tone: '克制、余味长',
        why: '关系与秘密提供长期情绪张力，适合中长篇。',
      }),
      subversion: () => ({
        name: rot(['知局者', '最后一页', '反派席位', '配角起义', '剧透者', '倒着走的人', '第二稿'], 2),
        logline: `${lead}所有人都以为${a}是棋子，只有他知道剧本的最后一页。`,
        hook: '他要在必败的结局里，救下一个不该活的人。',
        tone: '悲壮、反类型',
        why: '视角反转带来差异化记忆点，但要求人物更强。',
      }),
      ensemble: () => ({
        name: rot(['五份证词', '同一条街', '三个夜晚', '六个证人', '各说各话', '街坊'], 3),
        logline: `${lead}同一件事，五个人给出五个版本；${a}的说法是唯一对不上的那句。`,
        hook: pick(r, ['每个人都在保护另一个人。', `${second}说：那天夜里，街上只有三个人。`]),
        tone: '群像、冷峻',
        why: '多视角天然产生信息差与重读价值。',
      }),
      mystery: () => ({
        name: rot(['第一夜', '不在场', '第七个证人', '空格', '失踪的账页', '早到的钟'], 4),
        logline: `${lead}第一夜就死了一个人，而${a}有最完美的不在场证明。`,
        hook: pick(r, ['死者在前一天来找过他，留下一句没说完的话。', '监控里出现的，是三年前的他自己。']),
        tone: '悬疑、压迫',
        why: '开篇即事件，信息差驱动追更。',
      }),
      light: () => ({
        name: rot(['打烊之前', '小店奇谈', '今天也没关门', '赊一碗面', '隔壁的猫', '周一歇业'], 5),
        logline: `${lead}${a}只想把日子过稳，麻烦却总在下班前找上门。`,
        hook: '他只想把今天混过去，结果今天不放他走。',
        tone: '轻松、微暖',
        why: '单元剧结构好写，适合稳定更新。',
      }),
    };

    const directions = angleIds.map((id) => {
      const fn = templates[id] || templates.concept;
      return { angle: id, ...fn() };
    });
    // 同一批里避免出现重复类型（旧卡片没有 angle 时可能全落到 concept）
    const fallback = ['concept', 'emotion', 'subversion', 'ensemble', 'mystery', 'light'];
    const used = new Set();
    for (const d of directions) {
      if (used.has(d.angle)) {
        const alt = fallback.find((x) => !used.has(x));
        if (alt) d.angle = alt;
      }
      used.add(d.angle);
    }
    return { directions };
  }

  if (task === 'bible' || task === 'bible_from_text') {
    const dir = extra.direction || {};
    const fromText = task === 'bible_from_text';
    const derived = fromText ? guessNames(extra.sample || '', 3) : [];
    const castNames2 = derived.length >= 2 ? derived : cast;
    const [A, B, C] = [castNames2[0], castNames2[1] || '沈渡', castNames2[2] || '阿箬'];
    const premise = String(extra.premise || project.premise || '').replace(/\s+/g, '');
    const core = premise.length > 34 ? `${premise.slice(0, 34)}……` : premise;
    const clause = premise.split(/[，,。；;]/).filter(Boolean).pop() || premise;
    const motif = (clause.replace(/^[我他她]/, '').trim() || premise).slice(0, 16);

    const inferAngle = (d) => {
      const s = `${d.name || ''}${d.tone || ''}${d.logline || ''}`;
      if (/情绪|余温|归期|未寄|信|守|靠近|重逢|暗恋/.test(s)) return 'emotion';
      if (/反套路|反派|棋子|剧本|最后一页|剧透|第二稿|知局/.test(s)) return 'subversion';
      if (/群像|证词|版本|同一条街|各说各话/.test(s)) return 'ensemble';
      if (/悬念|证人|不在场|第一夜|死|失踪/.test(s)) return 'mystery';
      if (/轻松|日常|打烊|小店|歇业/.test(s)) return 'light';
      return 'concept';
    };
    const angle = dir.angle || inferAngle(dir);

    const arcMap = {
      concept: '从"只信交易"到"愿意为一个人破例"',
      emotion: '从"把话咽回去"到"当面把话说完"',
      subversion: '从"按剧本走"到"自己写最后一页"',
      ensemble: '从"只信自己看见的"到"接受另一种证词"',
      mystery: '从"要一个答案"到"承担答案的代价"',
      light: '从"把麻烦挡在门外"到"允许别人进来"',
    };
    const desireMap = {
      concept: '付清一笔不该由他付的账',
      emotion: '留住一个正在离开的人',
      subversion: '改掉一个已经写好的结局',
      ensemble: '证明自己没有说谎',
      mystery: '找出那一晚真正发生了什么',
      light: '把日子安稳地过下去',
    };
    const flawMap = {
      concept: '把所有人当筹码',
      emotion: '用沉默代替解释',
      subversion: '以为自己能控制代价',
      ensemble: '只相信自己看见的版本',
      mystery: '不肯放过任何一个细节',
      light: '什么忙都答应',
    };
    const voiceMap = {
      concept: '话少，句短，习惯用反问收尾',
      emotion: '语气平和，关键处停顿',
      subversion: '爱用条件句，像在推演',
      ensemble: '反复确认"你确定吗"',
      mystery: '问句多，回答短',
      light: '絮叨，爱打岔',
    };

    const base = {
      logline: dir.logline || (premise ? `${premise.slice(0, 40)}${premise.length > 40 ? '……' : ''}` : `${A}在${title}的世界里，用一次背叛换回一个真相。`),
      protagonist: {
        name: A, desire: desireMap[angle], flaw: flawMap[angle],
        arc: arcMap[angle], voice: voiceMap[angle],
        voiceCard: angle === 'emotion'
          ? { rhythm: '中长句，关键处停顿', lexicon: '日常词，少用术语', address: '叫对方全名', tics: ['你先别急', '我不是这个意思'], taboo: '不提当年那封信', subtext: '关心说成责备', sample: '你先别急，我不是来要一个答案的。' }
          : angle === 'subversion'
            ? { rhythm: '短句，爱用条件句', lexicon: '推演词、数字', address: '直呼其名，不加敬称', tics: ['如果我没算错', '那就还有第三种走法'], taboo: '不提自己改过剧本', subtext: '用推演掩盖恐惧', sample: '如果我没算错，你还有第三种走法。' }
            : { rhythm: '话少，句短，结尾常反问', lexicon: '交易行话', address: '称对方"客官"', tics: ['按规矩来', '你确定？'], taboo: '不提自己的当票', subtext: '越在意越谈钱', sample: '按规矩来。你确定要当这个？' },
      },
      cast: [
        { name: B, role: angle === 'subversion' ? '剧本里的必死者' : '对手/镜像', desire: '守住自己相信的秩序', flaw: '不肯承认自己错了', voice: '温和但不容置疑',
          voiceCard: { rhythm: '长句，层层递进', lexicon: '书面语、规则术语', address: '称对方"你"，从不称名', tics: ['规矩就是规矩', '我是在帮你'], taboo: '不谈自己破过例', subtext: '用道理压人', sample: '规矩就是规矩，我是在帮你。' } },
        { name: C, role: '同伴', desire: '被看见', flaw: '过度讨好', voice: '话多，爱问为什么',
          voiceCard: { rhythm: '碎句，抢话', lexicon: '口语、感叹词', address: '叫哥/姐或外号', tics: ['为什么呀', '我就说嘛'], taboo: '不提被丢下那次', subtext: '用热闹掩饰害怕', sample: '为什么呀？我就说嘛，他肯定知道。' } },
      ],
      castNames: [A, B, C],
      rulebook: {
        principles: [
          '规则必须以文字张贴；完整朗读才生效。',
          '违反规则必须付出可见代价，代价不能免除。',
          '主角不能对玩家直接说出自己的规则身份。',
        ],
        terms: [
          { name: '破', definition: '读全并违反规则', cost: '失去一岁并掉对应部位', exception: '补全可阻止本次扣除', effects: [{ key: 'years', delta: -1, note: '每破一条规则' }] },
          { name: '补全', definition: '把缺失条款补完整，使本次破不成立', cost: '必须付出另一种代价，不能白拿', exception: '仅限缺句/缺字的条款', effects: [{ key: 'years', delta: null, dynamic: true, note: '补全的代价按缺失条款决定' }] },
          { name: '改', definition: '改写条款文字或标点', cost: '被判定新加则作废并倒扣一年', exception: '全场无人判定为新加时生效', effects: [{ key: 'years', delta: -1, note: '改写被判定为新加时倒扣' }] },
          { name: '抹', definition: '用另一条规则的破绽抹去残文', cost: '受同载限制；载体错则倒扣', exception: '同载条款可跨规则使用', effects: [{ key: 'years', delta: null, dynamic: true, note: '按被抹条款的代价倒扣' }] },
        ],
        state: [
          { key: 'years', label: '岁数', initial: '20', type: 'number', unit: '年', notes: '破规则 -1；归零触发转机' },
          { key: 'parts', label: '部位', initial: '未定', type: 'text', notes: '一条规则对应一个部位' },
          { key: 'rules', label: '规则状态', initial: '以正文为准', type: 'text', notes: 'active/broken/patched' },
        ],
        turnRule: '岁数归零 → 被抹去而非死亡；至少一人记得她且欠她一次选择时可回归，代价是失去一段相关记忆；每卷最多一次。',
        open: ['漏洞的具体利用方式可多解', '配角是否知情可随剧情变化', '转机的触发者可以换人'],
      },
      themeCard: {
        question: '当规则本身不公时，守规则还是救人？',
        lie: '只要把每一笔账算清，就不会再有人被亏欠。',
        truth: '账算得再清，也不能替一个人决定他该失去什么。',
        counter: '主角越是按规则赢，越接近变成规则的一部分。',
        cost: '每一次破例都要用一段记忆或一个关系来付账。',
        motifs: [
          { name: '当票', setup: '第一章柜台上那张写错名字的当票', recurrences: ['第3章', '第9章'], payoff: '终卷用当票赎回被抹去的记忆', meaning: '被记录下来的亏欠' },
          { name: '灯', setup: '雨夜里总有一盏灯逆着水走', recurrences: ['第5章'], payoff: '灯灭时主角第一次主动选择', meaning: '还有人记得' },
        ],
      },
    };

    if (fromText) {
      return {
        ...base,
        theme: '在已有的规则里，为自己争得一次选择。',
        worldRules: [
          core ? `「${core}」在正文中已经成立，后续不能推翻。` : '已有正文中的设定优先于新设定。',
          '人物的能力与信息范围不能超过前文已经展示的部分。',
          '已经发生的事件不可撤销，只能被重新解释。',
          '人物关系的变化必须有前文依据。',
          '新设定只能补充，不能与旧设定冲突。',
        ],
        conflict: `${A}想${desireMap[angle]}，但${B}掌握着前文里没有交出的那部分真相。`,
        mainline: [
          '第一幕：承接——延续前文的处境与未解决的矛盾。',
          '第二幕：加压——旧线索重新浮出，逼主角做选择。',
          '第三幕：代价——主角为选择付出前文已经埋下的代价。',
          '第四幕：落点——解决主线，保留一两个可继续的尾巴。',
        ],
        taboos: ['不推翻前文已发生的事件', '不新增与旧设定冲突的规则', '不让角色知道前文没给出的信息'],
        endingImage: '最后一页停在半句话上，剩下的由读者补完。',
      };
    }

    const variants = {
      concept: {
        theme: '任何得到都要标价：世界不是背景，是账本。',
        worldRules: [
          core ? `「${core}」是可执行的世界规则，不是隐喻；违反会当场反噬。` : '核心设定是可执行的规则，不是氛围描写。',
          '每一次获益都必须写明代价；代价可以延期，但不能免除。',
          '规则对所有人一致，差别只在谁付得起。',
          '知情者不能替别人付款，否则承受双倍反噬。',
          '已支付的代价不可撤销，只能转移给自愿承接者。',
          '第三笔交易由规则方定价，不接受讨价还价。',
        ],
        conflict: `围绕「${motif}」，${A}要${desireMap.concept}，而${B}手里正好有，条件是${A}替他做一件不能留名的事。`,
        mainline: [
          `第一幕：定价——「${motif}」第一次显形，主角看清规则，也第一次付不起。`,
          '第二幕：加价——他借别人的代价过关，债主换成了更难缠的人。',
          '第三幕：违约——他试图绕开规则，发现规则本身在等他违约。',
          '第四幕：清算——他必须选择：付清，或让别人替他付。',
        ],
        taboos: ['不写无代价的获得', '不临时新增规则救场', '不靠巧合免除代价', '不写降智的规则方'],
        endingImage: '账本最后一页只剩一行：已结清。',
      },
      emotion: {
        theme: '失去之后，人还能不能重新选择靠近。',
        worldRules: [
          '秘密一旦说出口，就会改变两个人的位置。',
          '承诺在说出口的那一刻生效，无法撤回。',
          '被伤害的人不会因为解释而复原，只能因为时间改变。',
          '记忆会美化缺席的人，也会丑化在场的人。',
          '关系的远近由行动决定，不由血缘或名分决定。',
        ],
        conflict: `「${motif}」把${A}和${B}重新绑在一起；${B}留下的条件是：${A}必须先承认那件事。`,
        mainline: [
          `第一幕：重逢——「${motif}」让两个人被迫重新共处，旧账被翻出。`,
          '第二幕：试探——每一次靠近都伴随一次退让与一次误解。',
          '第三幕：摊牌——秘密说出口，关系反而更远。',
          '第四幕：选择——不是和好，而是决定要不要继续。',
        ],
        taboos: ['不靠误会推动全部剧情', '不写无代价的和解', '不把配角当情感工具'],
        endingImage: '很多年后，她仍会在雨天多摆一副碗筷。',
      },
      subversion: {
        theme: '当棋子知道自己在棋盘上，规则还成立吗。',
        worldRules: [
          '主角知道一部分"剧本"，但每次改变都会让另一处更糟。',
          '预知只能看到结果，看不到代价。',
          '局内人无法直接说出真相，只能通过行动暗示。',
          '改变关键节点会让原本的盟友变成敌人。',
          '结局可以被推迟，不能被取消。',
        ],
        conflict: `「${motif}」其实是一份写好的剧本；${A}要救${B}，但${B}正是剧本里必须死的那个人。`,
        mainline: [
          `第一幕：知情——「${motif}」让主角发现自己记得"还没发生"的事。`,
          '第二幕：改线——他救下一个人，另一个人因此陷入更糟的处境。',
          '第三幕：反噬——他意识到自己也是剧本的一部分。',
          '第四幕：重写——他选择改掉结局，而不是改掉某个人。',
        ],
        taboos: ['不写全知全能', '不让预知免费', '不靠新设定翻盘', '不写无代价的改命'],
        endingImage: '最后一页被撕掉了，剩下的空白由他自己写。',
      },
      ensemble: {
        theme: '同一件事，谁有资格说自己看见的是真的。',
        worldRules: [
          '每个视角只掌握一部分事实，且都真诚地相信自己是对的。',
          '关键事件至少有三个版本，彼此矛盾但不能同时为假。',
          '人物会为自己的立场修改记忆。',
          '信息在传递中必然损耗，损耗方向与人物的利益一致。',
          '真相只在多方证词交叉处成立。',
        ],
        conflict: `「${motif}」之后，${A}和${B}对同一晚的描述完全相反，而${C}拒绝作证。`,
        mainline: [
          `第一幕：事件——「${motif}」发生了，所有人都看见，却说法不一。`,
          '第二幕：证词——每个人的版本都成立，也都缺一块。',
          '第三幕：矛盾——两个人的证词在同一件物证上撞车。',
          '第四幕：交叉——真相不是谁对，而是谁在保护谁。',
        ],
        taboos: ['不写全知叙述者', '不靠巧合对齐证词', '不把群像写成工具人'],
        endingImage: '五个人站在同一条街上，没有一个人抬头看同一盏灯。',
      },
      mystery: {
        theme: '真相不是被藏起来，是被所有人共同忽略。',
        worldRules: [
          '所有异常必须在同一套物证规则下可解释。',
          '凶手必须在开场前出现至少一次。',
          '每条线索至少被两个人物接触过。',
          '隐瞒信息的人物必须有独立动机，不能只为误导读者。',
          '时间线以可验证的物件为准，不以口供为准。',
        ],
        conflict: `「${motif}」的第一夜就死了人；${A}要在下一次出事前证明${B}无罪，但所有证据都指向${B}。`,
        mainline: [
          `第一幕：案发——「${motif}」的第一夜，一个人死了，所有不在场证明都太完美。`,
          '第二幕：追查——每查一层，证词就少一个可信的人。',
          '第三幕：反转——真正的线索来自最早被忽略的细节。',
          '第四幕：落点——抓住凶手，也付出无法挽回的代价。',
        ],
        taboos: ['不写凭空出现的线索', '不让凶手在结尾才登场', '不靠巧合破案', '不写警察降智'],
        endingImage: '案卷合上时，窗外正好天亮，没有人觉得轻松。',
      },
      light: {
        theme: '把一件小事做好，也要和世界讲价。',
        worldRules: [
          '麻烦总在收工前出现，且不能靠钱解决。',
          '熟客的请求不能拒绝，但可以讲条件。',
          '每一章解决一件小事，留下一个小尾巴。',
          '人物的能力有限，解决问题靠人情与手艺。',
          '坏事不会突然消失，只会被换一种方式接受。',
        ],
        conflict: `「${motif}」的日常里，${A}只想安稳过完这一季，可${B}带来的麻烦正好卡在他最不擅长的部分。`,
        mainline: [
          `第一幕：日常——「${motif}」照旧发生，只是多了一个不好拒绝的请求。`,
          '第二幕：小麻烦——麻烦不大，但每解决一次就多一个关系。',
          '第三幕：人情——主角不得不动用自己最不想动用的关系。',
          '第四幕：收束——事情解决了，日子继续，留下一个下次的由头。',
        ],
        taboos: ['不写灭世危机', '不靠天降贵人', '不把日常写成流水账'],
        endingImage: '打烊之后，两个人把最后一只碗洗完，谁也没提明天。',
      },
    };

    return { ...base, ...(variants[angle] || variants.concept) };
  }
  if (task === 'volumes') {
    const bible = project.bible || {};
    const A = bible.protagonist?.name || cast[0];
    const B = bible.cast?.[0]?.name || cast[1] || '沈渡';
    const C = bible.cast?.[1]?.name || cast[2] || '阿箬';
    const mainline = (bible.mainline || []).filter(Boolean);
    const rules = (bible.worldRules || []).filter(Boolean);
    const flaw = bible.protagonist?.flaw || '把所有人当棋子';
    const desire = bible.protagonist?.desire || '拿回被夺走的东西';
    const conflict = bible.conflict || project.premise || '主角必须在自己与另一个人之间做选择';
    const ending = bible.endingImage || '雪停之后，空荡的院子里只剩一把没人坐的椅子。';

    const total = project.lengthPlan?.targetChapters || 40;
    const vols = project.lengthPlan?.volumes || 4;
    const per = Math.max(3, Math.ceil(total / vols));
    const cn = ['一', '二', '三', '四', '五', '六', '七', '八'];
    const volNames = ['入局', '借势', '反噬', '抉择', '余波', '回响', '终局', '后记'];
    const stripAct = (s) => String(s).replace(/^第[一二三四五六七八九十]+幕[：:]\s*/, '');

    return {
      volumes: Array.from({ length: vols }, (_, i) => {
        const act = mainline[i] || `第${i + 1}阶段：冲突升级，代价变重`;
        const next = mainline[i + 1] || ending;
        return {
          n: i + 1,
          title: `第${cn[i] || i + 1}卷　${volNames[i] || '余波'}`,
          goal: stripAct(act),
          themeStage: i === 0 ? '正题' : (i === vols - 1 && vols >= 3 ? '合题' : '反题'),
          ladder: [
            `察觉规则：${truncate(rules[0] || conflict, 26)}`,
            `${A}试图绕开代价，第一次失败`,
            `找到缝隙：${truncate(rules[1] || '代价可以转移，但不能免除', 24)}`,
            `用缝隙换到筹码，${B}正面介入`,
            `筹码反噬：${truncate(rules[2] || '已付的代价不可撤销', 24)}`,
          ],
          keyEvents: [
            `${A}为了${desire}，第一次主动使用规则`,
            `${B}拿「${truncate((project.bible?.logline || project.premise || '').split(/[，,。；;]/).filter(Boolean).pop() || '', 16)}」逼${A}表态`,
            `${A}的缺陷「${flaw}」让${C}付出代价并离开`,
            `主角亲手打破自己定下的规矩，规则方第一次现身`,
          ],
          endHook: stripAct(next),
          foreshadows: [`卷${i + 1}伏笔：${truncate(rules[i % Math.max(1, rules.length)] || '规则的另一面', 28)}`],
          fromChapter: i * per + 1,
          toChapter: Math.min(total, (i + 1) * per),
          plannedChapters: Math.min(per, total - i * per),
        };
      }),
    };
  }

  if (task === 'outline_logic_review') {
    return { issues: [] };
  }

  if (task === 'outline' || task === 'outline_rule_repair' || task === 'outline_narrative_repair' || task === 'outline_logic_repair') {
    const n = chapter.n || 1;
    const bible = project.bible || {};
    const A = bible.protagonist?.name || cast[0];
    const B = bible.cast?.[0]?.name || cast[1] || '沈渡';
    const C = bible.cast?.[1]?.name || cast[2] || '阿箬';
    const rules = (bible.worldRules || []).filter(Boolean);
    const flaw = bible.protagonist?.flaw || '把所有人当棋子';
    const desire = bible.protagonist?.desire || '拿回被夺走的东西';
    const conflict = bible.conflict || project.premise || '主角必须在两件事之间做选择';
    const taboos = (bible.taboos || []).filter(Boolean);
    const vol = (project.volumes || []).find((v) => n >= v.fromChapter && n <= v.toChapter) || project.volumes?.[0] || {};
    const rule1 = truncate(rules[0] || '任何获益都必须付出代价', 30);
    const rule2 = truncate(rules[1] || '代价可以转移，但不能免除', 30);
    const volGoal = truncate(vol.goal || '让主角失去退路', 28);
    const premiseText = bible.logline || project.premise || '';
    const clause = premiseText.split(/[，,。；;]/).filter(Boolean).pop() || premiseText;
    const motif = (clause.replace(/^[我他她]/, '').trim() || premiseText).slice(0, 16);

    const beats = [
      {
        pov: A,
        place: pick(r, ['临街旧铺', '城西旧宅', '断桥驿站', '废弃的祠堂', '河埠头']),
        time: pick(r, ['子时', '黄昏', '天将亮时']),
        goal: `${A}要${desire}`,
        obstacle: `规则${rule1.startsWith('「') ? rule1 : `「${rule1}」`}挡在前面`,
        turn: `${B}点破${A}的缺陷：${flaw}`,
        valueBefore: '以为只要照规矩办事就安全',
        valueAfter: '发现规矩本身在等人犯错',
        exit_hook: pick(r, [`${A}在账本上看见了自己的名字`, `门外有人轻声说：别回头`, `灯灭的一瞬，屋里多了一个人的呼吸`]),
      },
      {
        pov: A,
        place: pick(r, ['后巷', '当铺内室', '回程的桥头', '没有招牌的药铺']),
        time: pick(r, ['稍后', '半个时辰后']),
        goal: `围绕「${motif}」核实被隐瞒的那一半`,
        obstacle: `${B}开出的条件触犯规则${rule2.startsWith('「') ? rule2 : `「${rule2}」`}`,
        turn: `${A}发现自己也被算进了代价`,
        valueBefore: '想查出是谁在背后做局',
        valueAfter: '意识到自己也是账上的一笔',
        exit_hook: pick(r, [`${C}留下一句没说完的话就走了`, `远处传来一声钟响，早了半个时辰`]),
      },
      {
        pov: A,
        place: pick(r, ['城门下', '河埠头', '一间没有招牌的药铺', '当铺后院']),
        time: pick(r, ['天将亮时', '后半夜']),
        goal: `把线索交给${C}，换${B}一个承诺`,
        obstacle: `${C}已经知道得太多，规则不允许他再开口`,
        turn: `规则方第一次直接介入，${A}的旧账被翻出`,
        valueBefore: '还有可以交换的筹码',
        valueAfter: '筹码变成了别人手里的把柄',
        exit_hook: pick(r, [`河面上浮起一盏灯，逆着水走`, `她在袖子里摸到一张不属于自己的当票`]),
      },
    ];

    // 标题按"场景 + 词池"生成，并对全书已有标题查重，避免 50 章里出现同名章节
    const used = new Set((project.chapters || [])
      .filter((m) => m.n !== n && m.title && !/^第\d+章$/.test(m.title))
      .map((m) => m.title));
    const placeShort = (beats[0].place || '旧地')
      .replace(/的/g, '')
      .replace(/^(雨夜|城西|废弃|断桥|没有招牌|回程|一间)/, '')
      .slice(-3) || '旧地';
    const words = ['旧账', '空院', '来客', '夜行', '断契', '回声', '加价', '清算', '换命', '尾款', '余温', '灯下', '缺页', '旧印', '空席', '错认', '门槛', '风声', '迟到的信', '第三笔', '未寄', '暗号'];
    let title = '';
    for (const w of words) {
      const cand = `${placeShort}·${w}`;
      if (!used.has(cand)) { title = cand; break; }
    }
    if (!title) {
      let i = 2;
      while (used.has(`${placeShort}·旧账（${i}）`)) i++;
      title = `${placeShort}·旧账（${i}）`;
    }

    return {
      title,
      purpose: `推进卷目标：${volGoal}；本章让${A}围绕核心矛盾做一次选择，并撞上规则${rule1.startsWith('「') ? rule1 : `「${rule1}」`}。`,
      beats,
      cast: [A, B],
      mustInclude: [
        `明确体现一条世界规则：${rule1}`,
        `主角缺陷的一次具体表现：${flaw}`,
      ],
      mustAvoid: [...taboos.slice(0, 2), '不要出现新的人名'],
      targetWords: project.lengthPlan?.wordsPerChapter || 2400,
      hookType: '悬念+信息',
      themeMove: bible.themeCard ? {
        beliefTested: `相信${rule1.startsWith('「') ? rule1 : `「${rule1}」`}能保护人`,
        choice: `${A}选择先救人，再补手续`,
        cost: '欠下规则方一笔说不清的账',
        motif: '当票',
        question: '守规矩和救人，哪一个才算负责？',
      } : null,
      ruleOps: bible.rulebook && n === 1 ? [{ rule: '操作·破', op: '破', target: '第一条规则', cost: '失去一岁', state: 'years 20→19' }] : [],
      stateDelta: bible.rulebook && n === 1 ? [{ key: 'years', change: '20→19', reason: '破了第一条规则，按规则扣一岁' }] : [],
    };
  }

  if (task === 'naming_instant') {
    const mode = ctx.mode || 'full';
    const current = ctx.current || {};
    const titleStyle = ctx.titleStyle || 'hybrid';
    const classicBank = [
      {
        theme: '一个替人保管名字的人，最后发现自己的名字也在别人的账上。',
        title: '余温不认账', premise: '他每替人保管一个名字，就忘掉自己的一段旧事；直到账上出现他的名字。',
        reason: '“余温”和“不认账”把温度与赖账放在一起，正好对应记忆被保管的规则。',
        tags: ['记忆', '账本', '名字'],
        gene: { shape: '把代价写进书名', motifs: ['温度', '账本', '名字'], conflict: '每保管一次就失去一段旧事', tone: '冷峻/古风' },
      },
      {
        theme: '令期只剩三日，他必须在剑与名册之间烧掉一个。',
        title: '三日后交剑', premise: '追杀令只剩三日，他每拖一天就跌半境；交剑可活，名册会被抹掉。',
        reason: '数字把期限顶到书名上，读者一眼知道倒计时在跑。',
        tags: ['期限', '剑', '名册'],
        gene: { shape: '用数字做倒计时', motifs: ['三日', '断剑', '名册'], conflict: '期限内必须交出最不想交的东西', tone: '紧绷' },
      },
      {
        theme: '最低身份的杂役握着最高权限的剑，每用一次就被册子记成另一个人。',
        title: '杂役改册', premise: '杂役摸到一柄认人的剑，能改名册；每改一次，他自己就少一页。',
        reason: '身份反差直接放在书名里：最底层的人改最高层的册。',
        tags: ['身份', '名册', '反讽'],
        gene: { shape: '用身份反差制造钩子', motifs: ['杂役', '剑冢', '名册'], conflict: '用一次权限就被记成另一个人', tone: '反讽' },
      },
      {
        theme: '所有人都说剑不认主，可剑温只认他一个人的手。',
        title: '剑不认主', premise: '名册写剑归宗门，剑温却只认他的手；他越用剑，名册越不认他。',
        reason: '否定式书名把“不认”放在最前面，和主题的规则冲突咬合。',
        tags: ['剑', '否定', '规则'],
        gene: { shape: '否定式书名：反常识', motifs: ['剑温', '名册', '手'], conflict: '规则说剑不认人，剑却只认一个人', tone: '冷硬' },
      },
      {
        theme: '每个人都在替别人垫账，直到有人发现自己就是那笔账。',
        title: '谁在垫账', premise: '令上境界被人提前垫过，他顺着血纹查下去，发现垫账的人写的是他的名字。',
        reason: '问题式书名把“谁”留给读者，和垫账的悬念一致。',
        tags: ['账', '悬念', '身份'],
        gene: { shape: '用问题做书名', motifs: ['血纹', '账页', '名字'], conflict: '查别人的账，最后查到自己是账', tone: '悬疑' },
      },
      {
        theme: '旧铺只在夜雨里开门，卖的不是货，是别人明天要忘的事。',
        title: '旧铺夜雨', premise: '夜雨一落，旧铺就开门；他用一件旧物换走客人明天要忘的事。',
        reason: '双段式书名把场景和天气并置，直接给出可拍的开场。',
        tags: ['旧铺', '夜雨', '记忆'],
        gene: { shape: '双段式书名：意象+意象', motifs: ['旧铺', '夜雨', '旧物'], conflict: '用旧物换走别人明天要忘的事', tone: '潮湿/克制' },
      },
      {
        theme: '守灯人每夜点一盏灯，灯灭时他会忘掉一个名字。',
        title: '灯下无影', premise: '他守着最后一盏灯，每灭一次就忘掉一个名字；灯油只够烧到天亮。',
        reason: '“灯下无影”把光和丢失放在一起，和守灯人的代价咬合。',
        tags: ['灯', '名字', '守夜'],
        gene: { shape: '用否定式意象留白', motifs: ['灯', '影子', '名字'], conflict: '每守一夜就忘掉一个名字', tone: '清冷/夜感' },
      },
      {
        theme: '旧桥只渡欠了债的人，桥下流的不是水，是没还完的账。',
        title: '旧桥不渡', premise: '旧桥只渡欠债的人，他每过一次就替人还一笔账，直到桥下出现他的名字。',
        reason: '“不渡”把桥的规则写成书名，和欠债主题直接咬合。',
        tags: ['桥', '债', '规则'],
        gene: { shape: '用规则否定做书名', motifs: ['旧桥', '账', '水'], conflict: '过一次桥就替人还一笔债', tone: '阴冷/克制' },
      },
      {
        theme: '借命的人每借一年，就要把一年的记忆押在别人那里。',
        title: '借命人', premise: '他靠借命活过三次死局，每次借命都要押一年的记忆；第四次没人肯借。',
        reason: '“借命人”三个字把身份和代价一起说清。',
        tags: ['借命', '记忆', '代价'],
        gene: { shape: '身份+代价做短书名', motifs: ['命', '记忆', '押契'], conflict: '借一年命就押一年记忆', tone: '冷硬/宿命' },
      },
      {
        theme: '最后一页被撕掉的人，会在所有人的记忆里慢慢消失。',
        title: '最后一页', premise: '名册最后一页被撕掉，他开始从所有人的记忆里消失；只有仇人还记得他。',
        reason: '“最后一页”既是物件也是倒计时，和消失规则一致。',
        tags: ['名册', '消失', '记忆'],
        gene: { shape: '用物件+倒计时做书名', motifs: ['名册', '最后一页', '名字'], conflict: '被撕掉一页就从记忆里消失', tone: '悬疑/冷峻' },
      },
    ];
    const longBank = [
      {
        theme: '他刚继任掌门，师门却送来退婚书，退婚对象是魔尊。',
        title: '我都当上掌门了你跟我说退婚',
        premise: '我刚坐上掌门位，师门就替我退了魔尊的婚；退婚书背面写着我的死期。',
        reason: '身份已经拉满却被一纸退婚打回原点，落差就是钩子。',
        tags: ['身份', '退婚', '魔尊'],
        gene: { shape: '第一人称身份反差 + 婚约钩子', motifs: ['掌门', '退婚书', '魔尊'], conflict: '刚掌权就被退婚，退婚对象还是魔尊', tone: '短剧/反讽' },
      },
      {
        theme: '他穿成反派那个早死的爹，本想躺平，结果全宗门都来抱大腿。',
        title: '穿成反派他爹后我成了全宗白月光',
        premise: '我穿成反派他爹，只求活过三章；全宗门却把我当成唯一能镇住魔尊的白月光。',
        reason: '“反派他爹”与“白月光”身份错位，读者立刻想知道他怎么活。',
        tags: ['穿书', '反派', '身份错位'],
        gene: { shape: '穿书身份错位 + 全员误认', motifs: ['反派', '爹', '白月光'], conflict: '想活命却被全宗门当成救世主', tone: '短剧/荒诞' },
      },
      {
        theme: '高武世界，主角每死一次就回到三百年前，辈分越活越高。',
        title: '高武：我比师父多活了三百年',
        premise: '我死一次就回到三百年前，第七次醒来时，当年的师父还在叫我师祖。',
        reason: '数字“三百年”把辈分错位量化，荒诞感一眼可见。',
        tags: ['高武', '辈分', '数字'],
        gene: { shape: '高武设定 + 辈分/数字反差', motifs: ['高武', '师父', '三百年'], conflict: '越死辈分越高，最后成了师父的师祖', tone: '短剧/爽感' },
      },
      {
        theme: '他只想在宗门后勤躺平，系统却每天给他加魔尊经验。',
        title: '说好躺平的我怎么成了魔尊',
        premise: '我只想在后山躺平，系统却把我每天做的饭记成魔尊业绩；全修真界都来讨伐我。',
        reason: '“躺平”与“魔尊”目标反差，读者想知道系统怎么坑他。',
        tags: ['系统', '躺平', '魔尊'],
        gene: { shape: '摆烂目标 + 系统强行升级', motifs: ['躺平', '系统', '魔尊'], conflict: '越想摆烂越被系统推成魔尊', tone: '短剧/搞笑' },
      },
      {
        theme: '他收了一群天才徒弟，自己却连入门剑法都不会，全靠嘴遁。',
        title: '全宗门都以为我是废物师尊',
        premise: '我连入门剑法都不会，却靠一张嘴把全宗门忽悠成第一；直到真魔尊来听课。',
        reason: '“废物”和“师尊”并列，身份反差直接成立。',
        tags: ['师尊', '废物', '反讽'],
        gene: { shape: '废物身份 + 全员误认', motifs: ['师尊', '废物', '宗门'], conflict: '越不会越被当成深藏不露', tone: '短剧/反讽' },
      },
      {
        theme: '现代奶茶店开在仙门山脚，掌门喝上瘾后拿镇派法宝抵账。',
        title: '我在仙门卖奶茶，掌门天天来赊账',
        premise: '我把奶茶店开到仙门山脚，掌门天天赊账；直到他拿镇派剑抵一杯珍珠奶茶。',
        reason: '现代小生意撞上仙门权力，日常感和荒诞感同时成立。',
        tags: ['仙门', '奶茶', '日常'],
        gene: { shape: '现代职业闯入仙侠 + 日常荒诞', motifs: ['奶茶店', '仙门', '掌门'], conflict: '掌门赊账赊到要拿镇派剑抵债', tone: '短剧/轻喜' },
      },
      {
        theme: '她被退婚当天捡到一个孩子，孩子他爹是刚出关的魔尊。',
        title: '退婚当天我捡到了魔尊的崽',
        premise: '退婚当天我捡到一个崽，他管我叫娘，管刚出关的魔尊叫爹。',
        reason: '退婚与捡崽两个事件硬撞，关系网一秒建立。',
        tags: ['退婚', '魔尊', '带崽'],
        gene: { shape: '退婚事件 + 意外关系绑定', motifs: ['退婚', '崽', '魔尊'], conflict: '被退婚当天捡到魔尊的孩子', tone: '短剧/甜爽' },
      },
      {
        theme: '系统逼他走反派剧情，他每次反着来，最后把女主娶回家。',
        title: '系统让我害女主，我把她娶了',
        premise: '系统每天催我害女主，我转头给她送饭；任务失败一百次后，她带着嫁妆来救我。',
        reason: '系统指令与主角选择相反，反差带来连续笑点和悬念。',
        tags: ['系统', '反派', '女主'],
        gene: { shape: '系统任务 + 反向操作', motifs: ['系统', '女主', '嫁妆'], conflict: '系统让害女主，主角却把女主娶了', tone: '短剧/甜爽' },
      },
      {
        theme: '他在剑冢沉睡三百年，醒来发现背上长出一柄会说话的剑。',
        title: '沉睡三百年后我背上多了个剑灵',
        premise: '我在剑冢睡了三年，醒来背上多了个剑灵；它说我是它第三百个主人。',
        reason: '沉睡+身体异变，把“金手指”变成甩不掉的麻烦。',
        tags: ['剑灵', '沉睡', '金手指'],
        gene: { shape: '沉睡开局 + 身体绑定奇遇', motifs: ['剑冢', '剑灵', '三百年'], conflict: '醒来背上多了个甩不掉的剑灵', tone: '短剧/奇遇' },
      },
      {
        theme: '他继承一座破庙，靠给山精野怪办业务攒香火成圣。',
        title: '开局一座破庙，我靠香火成圣',
        premise: '我继承一座漏雨破庙，第一位香客是山鬼；它许愿让整座山都来上香。',
        reason: '开局资产极低，成长路径具体，数字/经营钩子清楚。',
        tags: ['庙', '香火', '经营'],
        gene: { shape: '低开局 + 经营成长', motifs: ['破庙', '香火', '山鬼'], conflict: '靠给山精野怪办业务攒香火成圣', tone: '短剧/经营' },
      },
    ];
    const n = Math.max(1, Math.min(8, Number(ctx.count) || 3));
    const used = new Set((ctx.usedTitles || []).map((x) => String(x)));
    const pick = (bank, offset) => {
      const available = bank.filter((x) => !used.has(x.title));
      const source = available.length ? available : bank;
      const item = source[(Math.floor(r() * source.length) + offset) % source.length];
      used.add(item.title);
      return item;
    };
    const candidates = Array.from({ length: n }, (_, i) => {
      const bank = titleStyle === 'classic'
        ? classicBank
        : titleStyle === 'shortdrama'
          ? longBank
          : (i % 3 === 2 ? classicBank : longBank);
      const x = pick(bank, i);
      return {
        seedId: `mock_${i}`,
        usedSeedIds: ctx.recipes?.[i]?.seedIds || [`mock_${i}`],
        recipe: ctx.recipes?.[i]?.parts || [],
        theme: mode === 'title' ? (current.theme || x.theme) : x.theme,
        title: mode === 'premise' ? (current.title || x.title) : x.title,
        premise: mode === 'title' ? (current.premise || x.premise) : x.premise,
        reason: x.reason, tags: x.tags, gene: x.gene,
      };
    });
    return { candidates };
  }

  if (task === 'naming_trend') {
    return {
      genes: [
        {
          shape: '把代价写进书名', motifs: ['旧账', '温度', '名字'],
          conflict: '每用一次能力，就失去一段与某人的记忆', tone: '冷峻/古风',
          examples: [{ title: '借温的人', premise: '他把剑温借给仇人，每借一次就少半境。' }],
          tags: ['记忆', '账本'], affinity: { genres: ['xuanhuan'], platforms: ['qidian'] },
        },
        {
          shape: '用数字做倒计时', motifs: ['三日', '腰牌', '断剑'],
          conflict: '期限到之前必须交出最不想交的东西', tone: '紧绷',
          examples: [{ title: '三日期满', premise: '令期只剩三日，交剑可活，交名可死。' }],
          tags: ['期限', '剑'], affinity: { genres: ['xianxia'], platforms: ['qidian'] },
        },
        {
          shape: '用身份反差制造钩子', motifs: ['杂役', '剑冢', '名册'],
          conflict: '最低身份的人握着最高权限，每用一次就被记成另一个人', tone: '反讽',
          examples: [{ title: '册外之人', premise: '名册上没有他的名字，令上却写着他的价。' }],
          tags: ['身份', '名册'], affinity: { genres: ['xuanhuan'], platforms: ['fanqie'] },
        },
        {
          shape: '用问题做书名', motifs: ['血纹', '账页', '名字'],
          conflict: '查别人的账，最后查到自己是账', tone: '悬疑',
          examples: [{ title: '垫账人', premise: '他查别人的账，最后查到自己是那笔账。' }],
          tags: ['账', '悬念'], affinity: { genres: ['mystery'], platforms: ['zhihu'] },
        },
      ],
    };
  }

  if (task === 'theme_pool') {
    const genres = extra.genres?.length ? extra.genres : ['xuanhuan'];
    const platforms = extra.platforms?.length ? extra.platforms : ['qidian'];
    const n = Math.min(30, Math.max(1, Number(extra.count) || 20));
    const axes = ['规则', '记忆', '身份', '交易', '复仇', '家庭', '阶层', '生死', '秘密', '传承'];
    const wants = ['把日子过回原样', '找回一个人', '守住一件东西', '查清一桩旧事', '替家人赎罪', '离开小镇', '证明自己没疯'];
    const costs = ['十年的阳寿', '一段最重要的记忆', '一个名字', '回乡的资格', '最后一件信物', '全部积蓄', '唯一的证人'];
    const suffixes = ['之外', '的账', '七日', '纪', '背面'];
    const themes = [];
    const seen = new Set();
    for (let i = 0; i < n; i++) {
      const axis = axes[i % axes.length];
      const who = NAMES[i % NAMES.length];
      const want = pick(r, wants);
      const cost = pick(r, costs);
      const base = `当${axis}可以被买卖，${who}想${want}，底线还剩多少？`;
      let theme = base;
      let k = 1;
      while (seen.has(theme)) theme = `${base}（${++k}）`;
      seen.add(theme);
      themes.push({
        theme,
        title: `${axis}${pick(r, suffixes)}`.slice(0, 6),
        premise: `${who}想${want}，代价是${cost}；${axis}这条规则背后，一直有人在记账。`,
        genre: genres[i % genres.length],
        platforms: [platforms[i % platforms.length]],
        tags: [axis, '代价'],
      });
    }
    return { themes };
  }

  if (task === 'review') {
    const text = String(ctx.chapter?.text || '');
    const pool = sentences(text).filter((s) => s.length >= 10 && s.length <= 56);
    const pickText = () => (pool.length ? pool[Math.floor(r() * pool.length)] : (text.slice(0, 30) || '（正文为空）'));
    const score = () => 3 + Math.floor(r() * 3);
    return {
      scores: {
        coherence: score(), character: score(), style: Math.min(5, score()),
        instruction: 3 + Math.floor(r() * 2), readability: score(), theme: score(),
      },
      issues: [
        {
          type: 'character', severity: 'medium',
          quote: pickText(),
          why: '此处只有动作，没有体现主角"话少但会用反问"的声线；遮住人名也能被任何角色使用。',
          fix: '在动作后补一句短反问，例如"你确定要问下去？"，保持她的锋利。',
        },
        {
          type: 'style', severity: 'low',
          quote: pickText(),
          why: '开篇连续环境描写，信息密度偏低，进入人物目标偏慢。',
          fix: '砍掉一句环境描写，直接进入人物动作或对话。',
        },
        {
          type: 'style', severity: 'high',
          quote: '这句话在正文里并不存在，用来验证引文核验。',
          why: '（Mock 演示）引文核验应把这条判为未核验，并且不进入自动修复。',
          fix: '无需修复；这是一条故意编造的引文。',
        },
      ],
      verdict: '大方向可用，需修两处：人物语气与一处开篇节奏。',
    };
  }

  if (task === 'reader') {
    const t = String(ctx.chapter?.text || '');
    const quote = t.replace(/\s+/g, '').slice(60, 96) || '这一段';
    return {
      immersion: 4, continueReading: 4, skimRisk: 2, payoff: 3,
      themeRecall: '主角想守住自己相信的东西，但这一章的选择让他付出了代价。', themeQuestion: '规则能不能保护人，还是只会吃人？',
      skimAt: [quote],
      liked: ['章末的钩子让人想翻下一页'],
      advice: ['开头可以直接进入冲突，少铺环境', '让配角说话更像自己的口癖', '中段有一处解释过多，改成动作'],
      verdict: '会追，但第一章需要再快一点。',
    };
  }

  if (task === 'deai') {
    const paras = extra.paragraphs || [];
    const rewrites = paras.map((p) => {
      let t = String(p.text || '')
        .replace(/仿佛|犹如|宛如|一丝|微微|轻轻|淡淡|似乎|不由得|不禁|忍不住|眼中闪过|心中涌起|五味杂陈|说不出话|空气凝固|深吸一口气|沉默片刻|指尖泛白|嘴角勾起|意味深长|不易察觉/g, '')
        .replace(/那一刻[^。！？]*?(意识到|明白|懂了)[^。！？]*。/g, '他停了一下。');
      t = t.replace(/[，。]{2,}/g, '。').trim();
      if (t === p.text) t = `${t} 门外的脚步声停了一下。`;
      return { index: p.index, text: t };
    });
    return { rewrites, note: '去掉套话，补了动作与声音' };
  }

  if (task === 'judge_drafts') {
    const drafts = extra.drafts || [];
    return {
      chosen: 1,
      reason: '第1稿的情节推进更完整，章末钩子更明确。',
      ranking: drafts.map((d, i) => ({ index: d.index || i + 1, score: Math.max(2, 4.5 - i * 0.5), note: '可用' })),
    };
  }

  if (task === 'characters') {
    const names = guessNames(extra.sample || '', 5);
    const traits = [['克制', '记仇', '重诺'], ['谨慎', '多疑', '护短'], ['直率', '冲动', '讲义气'], ['冷静', '算计', '不甘'], ['温吞', '固执', '心软']];
    return {
      characters: (names.length ? names : ['林砚', '沈渡']).map((name, i) => ({
        name,
        role: i === 0 ? '主角' : ['对手', '同伴', '导师', '阻碍者'][i - 1] || '角色',
        desire: ['拿回被夺走的东西', '守住自己定下的规矩', '被看见', '找到一个答案', '活下去'][i % 5],
        flaw: ['把所有人当棋子', '不肯承认自己错了', '过度讨好', '不肯求助', '过度警觉'][i % 5],
        voice: ['话少，句短，习惯用反问收尾', '温和但不容置疑', '话多，爱问为什么', '用条件句说话', '常提"那时候"'][i % 5],
        traits: traits[i % traits.length],
      })),
    };
  }

  if (task === 'adversary') {
    const text = ctx.chapter?.text || '';
    const pool = sentences(text).filter((s) => s.length >= 10 && s.length <= 56);
    const pickText = () => (pool.length ? pool[Math.floor(r() * pool.length)] : (text.slice(0, 30) || '（正文为空）'));
    const score = () => 2 + Math.floor(r() * 4);
    return {
      scores: {
        coherence: score(), character: score(), style: 3 + Math.floor(r() * 2),
        instruction: 2 + Math.floor(r() * 3), readability: 3 + Math.floor(r() * 2), theme: 2 + Math.floor(r() * 3),
      },
      issues: [
        {
          type: 'coherence', severity: 'high',
          quote: pickText(),
          why: '这句话之前缺少一个"她为什么会在这里"的动机交代，读者会感到人物被剧情推着走。',
          fix: '在此前补半句明确动机，或删掉这句解释、用动作带出。',
        },
        {
          type: 'character', severity: 'medium',
          quote: pickText(),
          why: '此处语气偏软，与人物卡"话少、用反问收尾"的锋利感不符。',
          fix: '改成一句短反问，或让沉默承担情绪，不要补解释。',
        },
      ],
      verdict: '最该先补的是动机链：本章至少有一处人物行动缺少前因。',
    };
  }

  if (task === 'third_vote') {
    const dims = extra.disputedDims?.length ? extra.disputedDims : ['coherence'];
    const scores = {};
    for (const d of dims) scores[d] = 3;
    return {
      scores,
      issues: [],
      adjudication: dims.map((d) => ({ dimension: d, reason: 'Mock 第三票：两侧各有道理，按正文证据取中间判断。' })),
      verdict: '第三票已复核争议维度。',
    };
  }

  if (task === 'chronicle') {
    const n = chapter.n || 1;
    return {
      summary: `第${n}章：${cast[0]}在${chapter.outline?.beats?.[0]?.place || '旧宅'}追查线索，被${cast[1]}以条件相逼；她付出代价换到一条信息，却发现信息指向一个已死之人。章末出现新的威胁。`,
      beatsDone: (chapter.outline?.beats || []).map((b) => b.goal || '推进'),
      cast: cast.slice(0, 2),
      stateDelta: [
        `${cast[0]} 获得：${pick(r, ['一条关于纹样的线索', '一枚旧印', '一张不属于自己的当票'])}`,
        `${cast[0]} 失去：${pick(r, ['一样抵押物', '十年的阳寿', '一个可以回去的地方'])}`,
        `与${cast[1]}的关系：${pick(r, ['由交易转为互相试探', '从对手变成暂时的同路人', '开始互相隐瞒'])}`,
      ],
      hook: chapter.outline?.beats?.slice(-1)[0]?.exit_hook || '新威胁出现',
      canonAdd: [
        { kind: 'place', title: chapter.outline?.beats?.[0]?.place || '旧宅', body: '常年不见阳光，梁上挂着褪色的符纸，空气里有陈墨与药味。', tags: ['场景', '常驻'] },
      ],
      foreshadowAdd: [
        { clue: '旧物上的纹样', plantedCh: n, dueCh: n + 8 },
      ],
      promises: [
        { action: 'open', kind: 'relationship', text: `第${n}章的约定：${cast[1]}替${cast[0]}查一件事`, dueCh: n + 4, cost: '欠对方一次不能拒绝的请求' },
      ],
      factsAdd: [
        { subject: cast[0], predicate: '位置', object: chapter.outline?.beats?.[0]?.place || '旧宅', chapter: n },
        { subject: cast[0], predicate: '持有', object: '旧印', chapter: n },
        { subject: cast[1], predicate: '关系', object: `与${cast[0]}互相试探`, chapter: n },
      ],
      factsRetire: [],
      timelineAdd: [
        {
          storyTime: `第${n}日 ${pick(r, ['夜', '黄昏', '天将亮时'])}`,
          chapter: n,
          event: pick(r, ['交换情报', '发现旧印', '当票被换', '与对手正面对峙', '追到一处空宅']),
          cause: pick(r, ['追查纹样', '核对账册', '寻找知情者']),
          effect: pick(r, ['得知知情者已死', '线索指向自己', '被对方先一步察觉', '拿到一件不该存在的东西']),
        },
      ],
    };
  }

  if (task === 'rewrite') {
    const original = extra.selection || '';
    const instruction = extra.instruction || '更克制';
    const sents = sentences(original);
    const rewritten = sents.map((s) =>
      s.replace(/心中五味杂陈|说不出话来|不由得|宛如实质/g, '').trim()
    ).filter(Boolean);
    const additions = {
      '更有张力': '空气像被谁按住，谁也不肯先松手。',
      '扩写': '窗外的雨声忽然大了，把两个人的呼吸都盖住。',
      '更口语': '“行吧，”她说，“你把话说完。”',
    };
    const base = rewritten.join('') || original;
    const add = additions[instruction] || '';
    return {
      text: add ? `${base}\n\n${add}` : base,
      note: `按“${instruction}”重写，保留原信息点与人物语气。`,
    };
  }

  if (task === 'title') {
    return { title: `${title}·第${chapter.n || 1}章` };
  }

  if (task === 'repair') {
    const issues = extra.issues || [];
    const flags = extra.flags || [];
    const text = String(extra.text || '');
    const count = (s) => text.split(s).length - 1;
    const first = issues.find((x) => x?.quote && count(x.quote) === 1);
    let quote = first?.quote || '';
    if (!quote) {
      const parts = [...text.matchAll(/[^。！？\n]{12,48}[。！？]?/g)].map((m) => m[0].trim());
      quote = parts.find((s) => s.length >= 12 && count(s) === 1) || '';
    }
    // 只有确定性缺失告警、没有引文问题时，mock 走 inserts 补写
    if (!issues.length && flags.length) {
      return {
        replacements: [],
        inserts: quote ? [{ after: quote, text: '他低头看了一眼，没再说话。', note: 'mock 补写缺失' }] : [],
      };
    }
    return {
      replacements: quote
        ? [{ quote, replacement: `${quote.replace(/[。！？]$/, '')}，他把话在舌尖压了一压。`, note: 'mock 定点修复' }]
        : [],
    };
  }

  if (task === 'reference_chunk') {
    const raw = String(extra.chunk || '').replace(/\s+/g, '');
    const quote = raw.slice(12, 28) || '这一段的主角做出选择';
    return {
      events: ['参考片段里的主角进入新场景，发现一条被隐藏的线索。', '对手先一步行动，主角被迫做出选择。'],
      characters: [{ name: cast[0] || '主角', role: '主角', want: '查明真相', flaw: '不肯求助', change: '开始主动布局' }],
      hooks: ['开篇抛出一个无法解释的异常', '用代价逼主角做选择'],
      themes: ['规则保护人，也限制人', '知道真相是否比活着更重要'],
      structure: ['开场钩子', '第一次升级'],
      style: '短句推进，对话承担信息释放，段落偏短。',
      evidence: [{ claim: '主角在异常面前被迫做选择', quote }],
      tags: ['悬疑', '成长'],
    };
  }

  if (task === 'reference_merge') {
    return {
      title: extra.title || '参考拆解',
      premise: '一个被规则困住的人，用一次次选择换回真相与自由。',
      core: '主角在看似稳定的规则里发现异常，追查线索时触动更大势力的利益；他一边付出代价，一边重新理解规则与人的关系，最终必须在保住身边人和揭开真相之间做出选择。',
      themes: ['规则既是保护也是束缚', '真相的代价', '人如何在限制中保留选择'],
      abilities: [{ name: '规则改写', summary: '主角能改标点与措辞，但每次改动都要付出身体或岁数代价', why: '能力有明确边界，适合连续制造选择', tags: ['规则', '代价'] }],
      narrative: [{ name: '信息差推进', pattern: '先让读者看到异常，再让角色逐步接近解释', effect: '持续制造想知道答案的动力' }],
      narrativeFragments: [{ name: '异常开场', pattern: '日常场景里出现一个无法解释的小异常', effect: '前三章快速建立悬念', tags: ['开场', '悬念'] }, { name: '代价选择', pattern: '角色在获得线索前必须先失去一样东西', effect: '让推进有重量', tags: ['选择', '代价'] }],
      viewpointFragments: [{ idea: '规则保护人，也限制人', use: '适合让反派也拥有正当理由', tags: ['主题'] }, { idea: '知道真相不一定比活着更好', use: '适合做中点反转的道德困境', tags: ['主题', '反转'] }],
      styleEssence: [{ name: '冷峻短句', pattern: '短句推进，信息分段释放，少形容词多动作', effect: '制造压迫感' }],
      structureRules: [{ name: '异常—试探—反噬', pattern: '先用小异常开场，再让主角主动试探，最后让规则反噬', effect: '三拍建立追读动力' }],
      characterRules: [{ name: '欲望先行', pattern: '人物登场先给一个具体目标，再给一个会害他的缺陷', effect: '让读者快速理解人物' }],
      memeRules: [{ name: '紧张后的短吐槽', timing: '高压场景结束后用一句短吐槽泄压', effect: '让读者喘口气', risk: '连续用会破坏紧张感' }],
      hookRules: [{ type: '悬念', entry: '从无法解释的异常切入', why: '信息差制造追读', when: '章首或章末' }],
      foreshadowRules: [{ rule: '三次埋点', setup: '同一物件在不同场景出现三次，每次含义变化', payoff: '卷末回收', risk: '只埋不收会变成废笔' }],
      hooks: [
        { type: '悬念', desc: '开篇出现无法解释的异常', why: '读者会想知道规则背后是谁在操控' },
        { type: '情绪', desc: '主角为救人放弃一次机会', why: '代价让选择变得可信' },
        { type: '反转', desc: '盟友其实是规则的一部分', why: '推翻前面的信任关系' },
      ],
      structure: ['开场钩子：异常出现', '第一次升级：主角主动试探', '中点反转：盟友立场变化', '高潮：规则代价兑现', '结尾：留下新的问题'],
      characters: [{ name: cast[0] || '主角', role: '主角', want: '查明真相', flaw: '不肯求助', arc: '从独自硬扛到学会借力' }],
      style: '短句、强钩子、对话推进，信息分段释放。',
      lessons: ['每章给一个可复述的钩子', '代价要具体，不能只写心理', '配角要有自己的目标'],
      avoid: ['不要靠临时新增规则救场', '不要让主角无代价地赢'],
      tags: ['悬疑', '规则', '成长'],
    };
  }

  if (task === 'rulebook' || task === 'rulebook_repair') {
    return {
      principles: [
        '规则必须以文字张贴；完整朗读才生效。',
        '违反规则必须付出可见代价，代价不能免除。',
        '主角不能对玩家直接说出自己的规则身份。',
      ],
      terms: [
        { name: '破', definition: '读全并违反规则', cost: '失去一岁并掉对应部位', exception: '补全可阻止本次扣除' },
        { name: '补全', definition: '把缺失条款补完整，使本次破不成立', cost: '必须付出另一种代价，不能白拿', exception: '仅限缺句/缺字的条款' },
        { name: '改', definition: '改写条款文字或标点', cost: '被判定新加则作废并倒扣一年', exception: '全场无人判定为新加时生效' },
        { name: '抹', definition: '用另一条规则的破绽抹去残文', cost: '受同载限制；载体错则倒扣', exception: '同载条款可跨规则使用' },
      ],
      state: [
        { key: 'years', label: '岁数', initial: '未定', notes: '破规则 -1；归零触发转机' },
        { key: 'parts', label: '部位', initial: '未定', notes: '一条规则对应一个部位' },
        { key: 'rules', label: '规则状态', initial: '以正文为准', notes: 'active/broken/patched' },
      ],
      turnRule: '岁数归零 → 被抹去而非死亡；至少一人记得她且欠她一次选择时可回归，代价是失去一段相关记忆；每卷最多一次。',
      open: ['漏洞的具体利用方式可多解', '配角是否知情可随剧情变化', '转机的触发者可以换人'],
    };
  }

  if (task === 'theme_card') {
    const bible = ctx.project?.bible || {};
    const A = bible.protagonist?.name || cast[0] || '主角';
    const flaw = bible.protagonist?.flaw || '把所有人当筹码';
    const theme = String(bible.theme || project.premise || '人在规则里为自己争一次选择');
    return {
      question: `${theme.replace(/[。！？]$/, '')}——这到底是保护，还是借口？`,
      lie: `${A}相信：只要赢下这一局，就能把${flaw}变成优点。`,
      truth: '赢和守住是两件事；有些东西一旦拿来交换，就再也赎不回来。',
      counter: `${A}每靠近答案一步，就更像自己反对的那个人。`,
      cost: `每次动用规则漏洞，都要用一段关系或一段记忆来付账。`,
      motifs: [
        { name: '当票', setup: '第一章柜台上那张写错名字的当票', recurrences: ['第2章', '第6章'], payoff: '终卷凭当票赎回被抹掉的记忆', meaning: '被记录下来的亏欠' },
        { name: '灯', setup: '雨夜里一盏逆着水走的灯', recurrences: ['第4章'], payoff: '灯灭时主人第一次主动选择', meaning: '仍然有人记得' },
      ],
    };
  }

  if (task === 'voice_cards') {
    const b = ctx.project?.bible || {};
    const people = [b.protagonist, ...(b.cast || [])].filter((p) => p?.name);
    return {
      characters: people.map((p, i) => ({
        name: p.name,
        voiceCard: p.voiceCard || {
          rhythm: i === 0 ? '短句，常停顿' : '中长句，层层递进',
          lexicon: i === 0 ? '日常词，少术语' : '书面语，爱讲道理',
          address: i === 0 ? '直呼其名' : '称对方"你"',
          tics: [i === 0 ? '按规矩来' : '规矩就是规矩'],
          taboo: i === 0 ? '不提自己的账' : '不谈自己破过例',
          subtext: i === 0 ? '越在意越谈钱' : '用道理压人',
          sample: i === 0 ? '按规矩来，你确定？' : '规矩就是规矩，我是在帮你。',
        },
      })),
    };
  }

  if (task === 'voice_samples') {
    const b = ctx.project?.bible || {};
    const people = [b.protagonist, ...(b.cast || [])].filter((p) => p?.name);
    const lines = [];
    for (const p of people) {
      const vc = p.voiceCard || {};
      const tic = (vc.tics || [])[0] || '按规矩来';
      lines.push({ speaker: p.name, text: `${tic}，这件事没有你想的那么简单。` });
      const sample = vc.sample ? String(vc.sample).replace(/[。！？!?]$/, '') : tic;
      lines.push({ speaker: p.name, text: `${sample}，你打算怎么办？` });
    }
    return { lines };
  }

  if (task === 'voice_guess') {
    const b = ctx.project?.bible || {};
    const people = [b.protagonist, ...(b.cast || [])].filter((p) => p?.name);
    const lines = ctx.extra?.lines || [];
    return {
      guesses: lines.map((l, i) => {
        const text = String(l.text || '');
        const hit = people.find((p) => {
          const vc = p.voiceCard || {};
          return (vc.tics || []).some((t) => t && text.includes(t))
            || (vc.sample && text.includes(String(vc.sample).slice(0, 8)));
        }) || people[i % people.length] || {};
        return { index: i + 1, name: hit.name || '', confidence: 4, reason: '命中声线卡里的口癖或示例句' };
      }),
    };
  }

  if (task === 'ab_compare') {
    return {
      A: { theme: 4, voice: 4, readability: 4 },
      B: { theme: 3.5, voice: 4, readability: 4.5 },
      winner: 'A',
      reason: 'A 的主题选择更具体，代价落到了人物关系上；B 节奏更顺，但主题推进偏解释。',
    };
  }

  return { ok: true };
}

/** 逐字流式输出，模拟真实打点节奏 */
export async function* streamText(text, { delay = 10, chunk = 3, signal } = {}) {
  for (let i = 0; i < text.length; i += chunk) {
    if (signal?.aborted) throw new Error('aborted');
    yield text.slice(i, i + chunk);
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
  }
}
