/**
 * 对话开书：把一句自然语言变成一份可编辑的「设定卡」（brief），再交给现有开书流水线。
 * 只负责“理解 + 归一”，不绕过任何门禁：真正的生成走 POST /jobs（bootstrap / batch-write）。
 */
import { chatJSON, addUsage } from './llm.mjs';
import * as P from './prompts.mjs';
import { GENRE_LIST, STYLE_LIST, POV_LIST, TENSE_LIST, PLATFORM_LIST } from './templates.mjs';
import { cleanBookTitle } from './util.mjs';
import { titleReadable, titleCatchinessScore, topNamingHints } from './naming.mjs';

const toIdMap = (list) => new Map(list.flatMap((x) => [[x.id, x.id], [x.label, x.id]]));
const GENRE_MAP = toIdMap(GENRE_LIST);
const STYLE_MAP = toIdMap(STYLE_LIST);
const POV_MAP = toIdMap(POV_LIST);
const TENSE_MAP = toIdMap(TENSE_LIST);
const PLATFORM_MAP = toIdMap(PLATFORM_LIST);

const clean = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const clampInt = (v, min, max, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, n)) : fallback;
};

const DEFAULT_DIRECTION = { name: '按设定开书', angle: '沿着一句话设定里的代价一路升级', tone: '与文风一致', hook: '' };

/**
 * 归一化模型返回的设定卡：枚举按模板表映射、书名过门禁、方向和数值夹紧。
 * brief 永远可用（缺什么补默认），warnings 告诉用户哪些被改过。
 */
export function normalizeChatBrief(raw = {}) {
  const warnings = [];
  const pick = (list, map, value, fallback, label) => {
    const text = clean(value, 24);
    if (!text) return fallback;
    const id = map.get(text);
    if (id) return id;
    const fallbackLabel = list.find((x) => x.id === fallback)?.label || fallback;
    warnings.push(`${label}「${text}」不在模板里，已用「${fallbackLabel}」`);
    return fallback;
  };
  const genre = pick(GENRE_LIST, GENRE_MAP, raw.genre, 'xuanhuan', '题材');
  const pov = pick(POV_LIST, POV_MAP, raw.pov, 'third-limited', '视角');
  const tense = pick(TENSE_LIST, TENSE_MAP, raw.tense, 'past', '时态');
  const platform = pick(PLATFORM_LIST, PLATFORM_MAP, raw.platform, 'fanqie', '平台');

  const stylesRaw = Array.isArray(raw.styles) ? raw.styles : (raw.styles ? [raw.styles] : []);
  const styles = [];
  for (const s of stylesRaw) {
    const id = STYLE_MAP.get(clean(s, 12));
    if (id && !styles.includes(id)) styles.push(id);
  }
  if (!styles.length) {
    styles.push('cold');
    if (stylesRaw.length) warnings.push('文风不可识别，已用「冷峻白描」');
  }

  let premise = clean(raw.premise, 120);
  if ([...premise].length < 8) {
    warnings.push('一句话设定太短，已按现有信息补足');
    if (!premise) premise = '一个普通人被卷进一件必须付出代价才能脱身的事。';
  }

  let title = cleanBookTitle(raw.title);
  if (!title) {
    const fallbackTitle = [...premise].slice(0, 14).join('').replace(/[，。；：、,.!?！？]$/, '');
    title = fallbackTitle || '未命名长篇';
    warnings.push('缺少书名，已按一句话设定兜底');
  }
  if (!titleReadable(title) || [...title].length < 4) {
    const short = [...cleanBookTitle(title)].slice(0, 16).join('');
    const fixed = titleReadable(short) && [...short].length >= 4 ? short : '未命名长篇';
    if (fixed !== title) warnings.push(`书名「${title}」不合短剧档规则，已调整为「${fixed}」`);
    title = fixed;
  }
  title = [...title].slice(0, 16).join('');

  const chapterCount = clampInt(raw.chapterCount, 6, 120, 12);
  const wordsPerChapter = clampInt(raw.wordsPerChapter, 800, 4000, 1400);

  const directions = (Array.isArray(raw.directions) ? raw.directions : [])
    .filter((d) => d && typeof d === 'object')
    .map((d) => ({
      name: clean(d.name, 12),
      angle: clean(d.angle, 80),
      tone: clean(d.tone, 40),
      hook: clean(d.hook, 80),
    }))
    .filter((d) => d.name)
    .slice(0, 3);
  if (!directions.length) {
    directions.push({ ...DEFAULT_DIRECTION, hook: premise });
    warnings.push('模型没有给方向卡，已用「按设定开书」兜底');
  }

  return {
    brief: {
      title, titleCatchiness: titleCatchinessScore(title, title.length >= 10 ? 'shortdrama' : 'classic'),
      premise, genre, styles, pov, tense, platform,
      chapterCount, wordsPerChapter,
      settings: { autoLoop: raw.autoLoop !== false, goldenThree: true },
      directions,
    },
    warnings: [...new Set(warnings)].slice(0, 6),
  };
}

/** 一轮对话：把历史发给开书策划，拿回 reply + 可选的设定卡。 */
export async function chatBookTurn({ messages } = {}) {
  const history = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && ['user', 'assistant'].includes(m.role) && clean(m.content, 4000))
    .slice(-12)
    .map((m) => ({ role: m.role, content: clean(m.content, 4000) }));
  const lastUser = [...history].reverse().find((m) => m.role === 'user');
  if (!lastUser) throw new Error('先说说你想写一个什么故事');

  const assistantTurns = history.filter((m) => m.role === 'assistant').length;
  const lastText = lastUser.content || '';
  const discardOld = /(换个主题|换主题|换个设定|换设定|题材一起换|换个题材|换题材|你来想|帮我想|随便来|来个新的|重新想|换一个|另想一个|别用这个|不要这个)/.test(lastText);
  const directApprove = /^(可以|行|好|好的|都行|你定|随便|直接来|直接出卡|出卡)$/.test(lastText.trim());
  // 最多澄清 1 轮：一旦助手已回复过至少 1 轮，或用户明确要求换新/授权 AI 决定，强制直接出设定卡
  const forceReady = assistantTurns >= 1 || discardOld || directApprove;

  const namingHints = topNamingHints({ limit: 3 });

  let res = await chatJSON({
    messages: P.chatBookMessages({ history, forceReady, discardOld, namingHints }),
    role: 'outliner', task: 'chat_brief',
    ctx: { extra: { messages: history, forceReady, discardOld } },
    temperature: 0.7,
    maxTokens: 2400,
  });
  let data = res.data || {};
  let usage = res.usage || { prompt: 0, completion: 0 };
  let cost = res.cost || 0;

  // 服务端硬兜底：强制出卡模式下模型仍反问（ready=false 或缺 brief），补发一次严禁追问的重试
  if (forceReady && (!data.ready || !data.brief)) {
    const retry = await chatJSON({
      messages: P.chatBookMessages({ history, forceReady: true, discardOld, retryStrict: true, namingHints }),
      role: 'outliner', task: 'chat_brief',
      ctx: { extra: { messages: history, forceReady: true, discardOld, retryStrict: true } },
      temperature: 0.65,
      maxTokens: 2400,
    });
    usage = addUsage(usage, retry.usage || { prompt: 0, completion: 0 });
    cost += retry.cost || 0;
    if (retry.data?.brief) {
      data = { ...retry.data, ready: true };
    }
  }

  const ready = !!data.ready && !!data.brief;
  const reply = clean(data.reply, 200) || (ready ? '设定整理好了，看看右边的设定卡。' : '再给我一点信息？');
  const norm = ready ? normalizeChatBrief(data.brief) : { brief: null, warnings: [] };
  return {
    reply,
    ready: !!norm.brief,
    brief: norm.brief,
    warnings: norm.warnings,
    usage,
    cost,
  };
}
