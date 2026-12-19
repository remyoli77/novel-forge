import crypto from 'node:crypto';

export const nowISO = () => new Date().toISOString();

export function sha256(text = '') {
  return crypto.createHash('sha256').update(String(text)).digest('hex');
}

export function uid(prefix = '') {
  const s = crypto.randomBytes(6).toString('hex');
  return prefix ? `${prefix}_${s}` : s;
}

/** 中文为主的 token 粗估：汉字≈1 token，西文按 4 字符≈1 token */
export function estimateTokens(text = '') {
  if (!text) return 0;
  const cjk = (text.match(/[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]/g) || []).length;
  const rest = text.length - cjk;
  return Math.ceil(cjk + rest / 3.6);
}

export function countWords(text = '') {
  // 中文按字计，西文按词计
  const cjk = (text.match(/[\u3400-\u9fff]/g) || []).length;
  const latin = (text.match(/[A-Za-z0-9]+/g) || []).length;
  return cjk + latin;
}

export function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

/** 取 JSON：容忍 ```json 包裹、前后废话、尾逗号 */
export function extractJSON(text = '') {
  if (!text || typeof text !== 'string') return null;
  let s = text.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  try { return JSON.parse(s); } catch {}

  // 找第一个平衡的 { } 或 [ ]
  const starts = [s.indexOf('{'), s.indexOf('[')].filter((i) => i >= 0).sort((a, b) => a - b);
  for (const start of starts) {
    const open = s[start];
    const close = open === '{' ? '}' : ']';
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < s.length; i++) {
      const ch = s[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === open) depth++;
      else if (ch === close) {
        depth--;
        if (depth === 0) {
          const slice = s.slice(start, i + 1);
          for (const attempt of [slice, slice.replace(/,\s*([}\]])/g, '$1')]) {
            try { return JSON.parse(attempt); } catch {}
          }
          break;
        }
      }
    }
  }
  return null;
}

/** 中文 2-gram 切分，用于轻量 BM25 */
export function grams(text = '') {
  const clean = text.replace(/[\s\p{P}\p{S}]+/gu, '');
  const out = [];
  for (let i = 0; i < clean.length - 1; i++) out.push(clean.slice(i, i + 2));
  return out;
}

export function toStringList(value, { commas = false } = {}) {
  if (value == null) return [];
  if (Array.isArray(value)) {
    return value
      .map((v) => (typeof v === 'string' ? v : v == null ? '' : String(v)))
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    const re = commas ? /[；;，,\n]/ : /[；;\n]/;
    return value.split(re).map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

/** 统一作品简介结构：标签/大意/受众/祝福/避雷 */
export function normalizeIntro(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  return {
    tags: toStringList(input.tags),
    synopsis: String(input.synopsis || '').trim(),
    audience: String(input.audience || 'general').trim() || 'general',
    blessing: String(input.blessing || '').trim(),
    warnings: toStringList(input.warnings),
  };
}

/**
 * 大纲脚手架标签：「留问：…」「主题动作：…」这类是给作者/执笔者看的提示，不是小说文字。
 * 真实跑测里 flash 模型把「留问：他停住，是因为忘了，还是因为不敢数下去？」原样写进了第3章正文。
 */
export const SCAFFOLD_LINE_RE = /^[ \t]*(?:\d+[.、][ \t]*)?(?:\[[^\]\n]{0,40}\][ \t]*)?(?:留问|主题动作|本章作用|本章新推进|出章钩子|章末钩子|母题|节拍|场景卡|价值变化)[ \t]*[：:]/;

/** 删掉正文里混进来的脚手架行（只删整行，不动相邻文字） */
export function stripScaffoldLines(text = '') {
  const src = String(text || '');
  const lines = src.split('\n');
  const hit = lines.filter((line) => SCAFFOLD_LINE_RE.test(line));
  if (!hit.length) return { text: src, removed: [] };
  return { text: lines.filter((line) => !SCAFFOLD_LINE_RE.test(line)).join('\n'), removed: hit.map((l) => l.trim()) };
}

/** 统一主题卡结构：问题/谎言/真相/反题/代价/母题 */
export function normalizeThemeCard(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const motifs = (Array.isArray(input.motifs) ? input.motifs : [])
    .filter((x) => x && typeof x === 'object')
    .map((x) => ({
      name: String(x.name || '').trim(),
      setup: String(x.setup || '').trim(),
      recurrences: toStringList(x.recurrences),
      payoff: String(x.payoff || '').trim(),
      meaning: String(x.meaning || '').trim(),
    }))
    .filter((x) => x.name || x.meaning);
  const out = {
    question: String(input.question || '').trim(),
    lie: String(input.lie || '').trim(),
    truth: String(input.truth || '').trim(),
    counter: String(input.counter || '').trim(),
    cost: String(input.cost || '').trim(),
    motifs,
  };
  if (!out.question && !out.lie && !out.truth && !out.counter && !out.cost && !motifs.length) return null;
  return out;
}

/** 统一人物声线卡：句长/用词/称呼/口头禅/禁忌话题/潜台词 */
export function normalizeVoiceCard(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const out = {
    rhythm: String(input.rhythm || '').trim(),
    lexicon: String(input.lexicon || '').trim(),
    address: String(input.address || '').trim(),
    tics: toStringList(input.tics, { commas: true }),
    taboo: String(input.taboo || '').trim(),
    subtext: String(input.subtext || '').trim(),
    sample: String(input.sample || '').trim(),
  };
  const has = out.rhythm || out.lexicon || out.address || out.tics.length || out.taboo || out.subtext || out.sample;
  return has ? out : null;
}

/** 统一规则系统结构：允许旧项目没有 rulebook，但存在时必须归一化 */
export function normalizeRulebook(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const principles = toStringList(input.principles);
  const terms = (Array.isArray(input.terms) ? input.terms : [])
    .filter((x) => x && typeof x === 'object')
    .map((t) => ({
      name: String(t.name || '').trim(),
      definition: String(t.definition || '').trim(),
      cost: String(t.cost || '').trim(),
      exception: String(t.exception || '').trim(),
      effects: (Array.isArray(t.effects) ? t.effects : [])
        .filter((e) => e && typeof e === 'object' && String(e.key || '').trim())
        .map((e) => ({
          key: String(e.key || '').trim(),
          delta: e.delta == null || e.delta === '' || !Number.isFinite(Number(e.delta)) ? null : Number(e.delta),
          dynamic: !!e.dynamic,
          note: String(e.note || '').trim(),
        })),
    }))
    .filter((t) => t.name || t.definition);
  // 状态的表现词：抽象状态（病情稳定档、信任度）不适合在正文里直接报名字报数字，
  // 出现任一表现词（咳/药/脸色）就算落地；可数状态（张数/次数）留空，正文仍要「状态名 + 数字」对上账。
  const cueList = (v) => (Array.isArray(v) ? v : String(v || '').split(/[、，,；;\s]+/))
    .map((c) => String(c || '').trim())
    .filter((c) => c && c.length <= 10)
    .filter((c, i, arr) => arr.indexOf(c) === i)
    .slice(0, 8);
  // 模型会偷懒给所有状态都填 cues（甚至把操作名当表现词），那会把“可数状态必须报数”整条废掉。
  // 只保留程度类状态的 cues：unit 是档/级/层/度… 或 label 本身是程度（稳定档/信任度/亲密度）。
  const GAUGE_UNIT = /^(档|级|层|度|成|分|率|指数|星|品)$/;
  const GAUGE_LABEL = /(档|等级|程度|稳定度|稳定|信任|亲密|士气|声望|疲劳|伤势|病情|气氛|指数)$/;
  const keepCues = (s, list) => {
    if (!list.length) return [];
    if (s.type === 'number' && !GAUGE_UNIT.test(s.unit || '') && !GAUGE_LABEL.test(s.label || '')) return [];
    return list;
  };
  const state = (Array.isArray(input.state) ? input.state : [])
    .filter((x) => x && typeof x === 'object')
    .map((s) => {
      const st = {
        key: String(s.key || '').trim(),
        label: String(s.label || '').trim(),
        initial: String(s.initial ?? '').trim(),
        notes: String(s.notes || '').trim(),
        type: ['number', 'text'].includes(s.type) ? s.type : '',
        unit: String(s.unit || '').trim(),
        min: (s.min !== null && s.min !== undefined && s.min !== '' && Number.isFinite(Number(s.min))) ? Number(s.min) : null,
      };
      st.cues = keepCues(st, cueList(s.cues));
      return st;
    })
    .filter((s) => s.key || s.label);
  const turnRule = String(input.turnRule || '').trim();
  const open = toStringList(input.open);
  if (!principles.length && !terms.length && !state.length && !turnRule && !open.length) return null;
  return { principles, terms, state, turnRule, open };
}

/** 统一章节大纲结构：模型有时把数组字段返回成字符串 */
export function normalizeOutline(input) {
  if (!input) return input;
  let o = input;
  if (Array.isArray(o)) o = { beats: o };
  if (!o || typeof o !== 'object') return { beats: [], cast: [], mustInclude: [], mustAvoid: [], ruleOps: [], stateDelta: [], openQuestions: [] };
  const out = { ...o };
  out.title = typeof out.title === 'string' ? out.title : '';
  out.purpose = typeof out.purpose === 'string' ? out.purpose : '';
  out.newEvent = String(out.newEvent || '').trim();
  out.volumeStep = Number(out.volumeStep) || 0;
  const beats = Array.isArray(out.beats) ? out.beats : out.beats ? [out.beats] : [];
  out.beats = beats
    .filter((b) => b && typeof b === 'object')
    .map((b) => ({
      ...b,
      pov: String(b.pov || ''),
      place: String(b.place || ''),
      time: String(b.time || ''),
      goal: String(b.goal || ''),
      obstacle: String(b.obstacle || ''),
      turn: String(b.turn || ''),
      exit_hook: String(b.exit_hook || ''),
      valueBefore: String(b.valueBefore || ''),
      valueAfter: String(b.valueAfter || ''),
    }));
  out.cast = toStringList(out.cast, { commas: true });
  out.mustInclude = toStringList(out.mustInclude);
  out.mustAvoid = toStringList(out.mustAvoid);
  out.mustRegex = toStringList(out.mustRegex).map((r) => String(r).trim()).filter(Boolean).slice(0, 8);
  out.targetWords = Number(out.targetWords) || 0;
  out.hookType = typeof out.hookType === 'string' ? out.hookType : '';
  const tm = out.themeMove && typeof out.themeMove === 'object' && !Array.isArray(out.themeMove) ? out.themeMove : null;
  out.themeMove = tm ? {
    beliefTested: String(tm.beliefTested || '').trim(),
    choice: String(tm.choice || '').trim(),
    cost: String(tm.cost || '').trim(),
    motif: String(tm.motif || '').trim(),
    question: String(tm.question || '').trim(),
  } : null;
  out.ruleOps = (Array.isArray(out.ruleOps) ? out.ruleOps : [])
    .filter((x) => x && typeof x === 'object')
    .map((x) => ({
      rule: String(x.rule || '').trim(),
      op: String(x.op || '').trim(),
      target: String(x.target || '').trim(),
      cost: String(x.cost || '').trim(),
      state: String(x.state || '').trim(),
    }))
    .filter((x) => x.rule || x.op || x.target);
  out.stateDelta = (Array.isArray(out.stateDelta) ? out.stateDelta : [])
    .filter((x) => x && typeof x === 'object')
    .map((x) => ({
      key: String(x.key || '').trim(),
      change: String(x.change || '').trim(),
      reason: String(x.reason || '').trim(),
    }))
    .filter((x) => x.key || x.change);
  out.openQuestions = toStringList(out.openQuestions);
  return out;
}

export function minhash(text = '', size = 64) {
  const clean = String(text).replace(/\s+/g, '');
  const set = new Set();
  for (let i = 0; i + 5 <= clean.length; i++) set.add(hash(clean.slice(i, i + 5)));
  return [...set].sort((a, b) => a - b).slice(0, size);
}

export function truncate(text = '', max = 400, tail = false) {
  if (text.length <= max) return text;
  return tail ? '…' + text.slice(-max) : text.slice(0, max) + '…';
}

export function sentences(text = '') {
  return text.split(/(?<=[。！？…!?；;])/).map((s) => s.trim()).filter(Boolean);
}

export function paragraphs(text = '') {
  return text.split(/\n+/).map((s) => s.trim()).filter(Boolean);
}

/** 稳定 hash，用于 mock 的确定性变化 */
export function shortHash(str = '') {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function hash(str = '') {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0);
}

export class SSEHub {
  constructor() {
    this.clients = new Set();
  }
  add(res) {
    this.clients.add(res);
    res.on('close', () => this.clients.delete(res));
  }
  send(event, data) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of this.clients) {
      try { res.write(payload); } catch { this.clients.delete(res); }
    }
  }
}

/**
 * 书名清洗：去掉书名号/引号包裹、首尾空白、多余标点。
 * 书名应当是不带装饰的纯标题（如「示例书名」），书名号由界面按需渲染。
 */
export function cleanBookTitle(raw = '') {
  let t = String(raw || '').trim();
  if (!t) return '';
  t = t.replace(/^[《「『"'“”‘’\s]+/, '').replace(/[》」』"'“”‘’\s]+$/, '');
  t = t.replace(/^书名[：:]\s*/, '');
  t = t.replace(/\s+/g, ' ');
  t = t.replace(/[，。；、]+$/, '');
  return t.trim().slice(0, 40);
}
