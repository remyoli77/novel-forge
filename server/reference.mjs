/**
 * 参考小说拆解：抓取公开网页 / 粘贴正文 → 分块摘要 → 合并成核心内容、核心观点、核心爆点。
 * 不保存原文，只保存分析结果；不做登录、付费墙或反爬绕过。
 */
import { chatJSON, addUsage } from './llm.mjs';
import * as P from './prompts.mjs';
import { countWords, nowISO, uid, sentences, paragraphs, truncate } from './util.mjs';

const MAX_BYTES = 3_000_000;
const MAX_TEXT = 160_000;
const CHUNK_CHARS = 12_000;

function account(project, result) {
  project.stats = project.stats || { words: 0, cost: 0, calls: 0 };
  project.stats.calls = (project.stats.calls || 0) + 1;
  project.stats.cost = Math.round(((project.stats.cost || 0) + (result.cost || 0)) * 1e6) / 1e6;
  project.stats.tokens = (project.stats.tokens || 0) + (result.usage?.prompt || 0) + (result.usage?.completion || 0);
}

function isPrivateHost(hostname = '') {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h.endsWith('.local') || h === '0.0.0.0') return true;
  if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:')) return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 10 || a === 127 || a === 0 || a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function assertPublicUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error('URL 格式不正确'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('只支持 http/https 公开网页');
  if (u.username || u.password) throw new Error('URL 不能带账号密码');
  if (isPrivateHost(u.hostname)) throw new Error('不允许抓取本机/内网地址');
  return u;
}

function decodeEntities(s = '') {
  const map = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return s
    .replace(/&([a-z]+);/gi, (_, k) => map[k.toLowerCase()] ?? `&${k};`)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));
}

function extractText(html = '') {
  const title = decodeEntities((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
  let s = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<head[\s\S]*?<\/head>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/section|\/article)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  s = decodeEntities(s).replace(/\r/g, '');
  const lines = s.split('\n').map((x) => x.replace(/[ \t\u00a0]+/g, ' ').trim()).filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const line of lines) {
    if (line.length < 8 && !/[。！？…]/.test(line)) continue;
    if (/^(首页|目录|上一页|下一页|上一章|下一章|加入书签|投推荐票|返回顶部|登录|注册)$/.test(line)) continue;
    const key = line.slice(0, 40);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return { title, text: out.join('\n\n').slice(0, MAX_TEXT) };
}

async function readLimited(res) {
  const reader = res.body?.getReader();
  if (!reader) return Buffer.from(await res.arrayBuffer());
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) throw new Error('网页超过 3MB，已停止抓取');
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

export async function fetchPublicText(rawUrl) {
  const u = assertPublicUrl(rawUrl);
  const res = await fetch(u, {
    redirect: 'follow',
    signal: AbortSignal.timeout(25000),
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.6',
    },
  });
  if (!res.ok) throw new Error(`抓取失败：HTTP ${res.status}`);
  // 防止公开 URL 重定向到内网
  if (res.url) assertPublicUrl(res.url);
  const contentType = res.headers.get('content-type') || '';
  if (!/text|html|xml/i.test(contentType)) throw new Error(`该地址不是网页正文（${contentType || '未知类型'}）`);
  const buf = await readLimited(res);
  let charset = (contentType.match(/charset=([\w-]+)/i) || [])[1] || '';
  if (!charset) {
    const head = buf.subarray(0, 4096).toString('latin1');
    charset = (head.match(/charset=["']?([\w-]+)/i) || [])[1] || 'utf-8';
  }
  const normalized = /^(gbk|gb2312|gb18030)$/i.test(charset) ? 'gb18030' : charset.toLowerCase();
  let html = '';
  try { html = new TextDecoder(normalized).decode(buf); }
  catch { html = new TextDecoder('utf-8').decode(buf); }
  const extracted = extractText(html);
  if (countWords(extracted.text) < 300) {
    throw new Error('抓到的正文太少，可能需要登录/JS 渲染。请换公开页面，或直接粘贴正文');
  }
  return { ...extracted, url: res.url || u.href, bytes: buf.length };
}

function splitChunks(text = '') {
  const paras = String(text).split(/\n+/).map((s) => s.trim()).filter(Boolean);
  const chunks = [];
  let buf = '';
  for (const p of paras) {
    if (p.length > CHUNK_CHARS) {
      if (buf) { chunks.push(buf); buf = ''; }
      for (let i = 0; i < p.length; i += CHUNK_CHARS) chunks.push(p.slice(i, i + CHUNK_CHARS));
      continue;
    }
    if ((buf + '\n\n' + p).length > CHUNK_CHARS && buf) {
      chunks.push(buf);
      buf = p;
    } else {
      buf += (buf ? '\n\n' : '') + p;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

function pickChunks(chunks, max) {
  if (chunks.length <= max) return chunks;
  const picked = new Set();
  for (let i = 0; i < max; i++) {
    picked.add(Math.round(i * (chunks.length - 1) / Math.max(1, max - 1)));
  }
  return [...picked].sort((a, b) => a - b).map((i) => chunks[i]);
}

/* ---------------- V3.4 确定性结构分析 / 证据核验 / 卡片去重 ---------------- */

const GENRE_ROUTES = [
  { label: '悬疑', keys: ['悬疑', '推理', '犯罪', '惊悚', 'mystery'], focus: '重点提取线索投放、误导、反转、章末钩子、伏笔回收；结构上关注信息差和揭示节奏。' },
  { label: '言情', keys: ['言情', '情感', '爱情', 'romance'], focus: '重点提取关系推拉、情绪兑现、视角切换、潜台词；人物上关注欲望与防御机制。' },
  { label: '无限流', keys: ['无限流', '规则', '副本', '怪谈'], focus: '重点提取规则机制、能力边界、代价、副本结构；结构上关注规则揭示与利用顺序。' },
  { label: '玄幻仙侠', keys: ['玄幻', '仙侠', '修仙', 'xuanhuan', 'xianxia'], focus: '重点提取境界/资源体系、升级节拍、宗门关系、金手指限制；结构上关注升级与反噬。' },
  { label: '历史', keys: ['历史', '宫斗', '权谋', 'history'], focus: '重点提取制度、礼法、势力关系、时代细节；人物上关注立场与利益。' },
  { label: '都市', keys: ['都市', '职场', '现实', 'urban'], focus: '重点提取现实规则、阶层冲突、信息差、爽点兑现；结构上关注打脸与翻盘节拍。' },
  { label: '科幻', keys: ['科幻', '赛博', '末世', 'scifi'], focus: '重点提取设定卖点、技术限制、社会后果；结构上关注设定揭示与代价。' },
];

export function routeGenre(genre = '') {
  const s = String(genre || '').toLowerCase();
  return GENRE_ROUTES.find((r) => r.keys.some((k) => s.includes(k.toLowerCase())))
    || { label: '通用', focus: '全面提取核心能力、叙事、结构、人物、用梗、爆点切入和埋点规则。' };
}

const CHAPTER_HEAD_RE = /^[ \t]*(第\s*[0-9零〇一二三四五六七八九十百千万两]+\s*[章回节][^\n]{0,30})[ \t]*$/gm;

export function splitReferenceChapters(text = '') {
  const s = String(text || '');
  const heads = [...s.matchAll(CHAPTER_HEAD_RE)];
  if (heads.length < 2) return [{ n: 1, title: '全文', start: 0, end: s.length, text: s }];
  const out = [];
  if (heads[0].index > 200) {
    out.push({ n: 1, title: '开篇', start: 0, end: heads[0].index, text: s.slice(0, heads[0].index) });
  }
  for (let i = 0; i < heads.length; i++) {
    const start = heads[i].index;
    const end = i + 1 < heads.length ? heads[i + 1].index : s.length;
    out.push({ n: out.length + 1, title: heads[i][1].trim().slice(0, 40), start, end, text: s.slice(start, end) });
  }
  return out;
}

function dialogueChars(text = '') {
  const hits = String(text).match(/[“「][^”」]{2,200}[”」]/g) || [];
  return hits.reduce((a, x) => a + x.length, 0);
}

function chapterHookType(last = '') {
  if (!last) return '无';
  if (/[?？]\s*$/.test(last) || /(吗|呢|么)[。！？…]*$/.test(last)) return '疑问';
  if (/[“「][^”」]{2,}[”」]/.test(last.slice(-160))) return '对白';
  if (/(却|竟|原来|没想到|突然|偏偏|直到|反而)/.test(last.slice(-160))) return '反转';
  if (/(忽然|意识到|发现|看见|出现|背后|门外|电话|多了一个|少了一个|没有人)/.test(last.slice(-180))) return '悬念';
  if (/(…|\.\.\.)\s*$/.test(last) || sentences(last).slice(-1)[0]?.length <= 12) return '悬念';
  return '陈述';
}

export function chapterMetrics(ch, index = 0) {
  const text = ch.text || '';
  const ss = sentences(text);
  const ps = paragraphs(text);
  const chars = countWords(text);
  const last = ss.slice(-2).join('');
  return {
    n: ch.n || index + 1,
    title: ch.title || `第${index + 1}章`,
    chars,
    start: ch.start ?? 0,
    end: ch.end ?? text.length,
    sentences: ss.length,
    paragraphs: ps.length,
    avgSentence: ss.length ? Math.round((chars / ss.length) * 10) / 10 : 0,
    avgParagraph: ps.length ? Math.round((chars / ps.length) * 10) / 10 : 0,
    dialogueRatio: chars ? Math.round((dialogueChars(text) / chars) * 1000) / 1000 : 0,
    hookType: chapterHookType(last),
    lastLine: truncate(last, 70),
  };
}

export function aggregateStructure(chapters = []) {
  const sum = chapters.reduce((a, c) => {
    a.chars += c.chars;
    a.sentences += c.sentences;
    a.paragraphs += c.paragraphs;
    a.dialogue += c.dialogueRatio * c.chars;
    a.hooks[c.hookType] = (a.hooks[c.hookType] || 0) + 1;
    return a;
  }, { chars: 0, sentences: 0, paragraphs: 0, dialogue: 0, hooks: {} });
  const longest = [...chapters].sort((a, b) => b.chars - a.chars)[0];
  const shortest = [...chapters].sort((a, b) => a.chars - b.chars)[0];
  return {
    chapterCount: chapters.length,
    chars: sum.chars,
    avgSentence: sum.sentences ? Math.round((sum.chars / sum.sentences) * 10) / 10 : 0,
    avgParagraph: sum.paragraphs ? Math.round((sum.chars / sum.paragraphs) * 10) / 10 : 0,
    dialogueRatio: sum.chars ? Math.round((sum.dialogue / sum.chars) * 1000) / 1000 : 0,
    hookCounts: sum.hooks,
    longest: longest ? { n: longest.n, title: longest.title, chars: longest.chars } : null,
    shortest: shortest ? { n: shortest.n, title: shortest.title, chars: shortest.chars } : null,
  };
}

function normText(s = '') {
  return String(s).replace(/[\s\p{P}]/gu, '').toLowerCase();
}

export function verifyEvidence(items = [], chunk = '', index = 0) {
  const source = normText(chunk);
  return (Array.isArray(items) ? items : [])
    .filter((x) => x && typeof x === 'object')
    .slice(0, 8)
    .map((x) => {
      const quote = String(x.quote || '').trim().slice(0, 40);
      const claim = String(x.claim || '').trim().slice(0, 160);
      const q = normText(quote);
      const verified = q.length >= 4 && source.includes(q);
      return { claim, quote, verified, chunk: index + 1, offset: verified ? source.indexOf(q) : -1 };
    })
    .filter((x) => x.claim || x.quote);
}

function cardKeyText(c = {}) {
  return normText(`${c.title || ''}${c.summary || ''}`);
}

function bigrams(s = '') {
  const out = new Set();
  for (let i = 0; i + 1 < s.length; i++) out.add(s.slice(i, i + 2));
  return out;
}

function similarCard(a, b) {
  if (!a || !b || a.type !== b.type) return false;
  const ta = normText(a.title);
  const tb = normText(b.title);
  if (ta && tb && Math.min(ta.length, tb.length) >= 4 && (ta.includes(tb) || tb.includes(ta))) return true;
  const sa = bigrams(cardKeyText(a));
  const sb = bigrams(cardKeyText(b));
  if (!sa.size || !sb.size) return false;
  let inter = 0;
  for (const g of sa) if (sb.has(g)) inter++;
  return inter / Math.min(sa.size, sb.size) >= 0.62;
}

function mergeCardFields(target, source) {
  if (!target || !source) return target;
  if ((source.summary || '').length > (target.summary || '').length) target.summary = source.summary;
  if ((source.usage || '').length > (target.usage || '').length) target.usage = source.usage;
  target.tags = [...new Set([...(target.tags || []), ...(source.tags || [])])].slice(0, 12);
  if (source.sourceTitle && target.sourceTitle !== source.sourceTitle) {
    target.sourceTitles = [...new Set([...(target.sourceTitles || [target.sourceTitle]).filter(Boolean), source.sourceTitle])];
  }
  target.updatedAt = nowISO();
  return target;
}

/** 新卡先去重，再与已有卡合并；只返回真正新增的卡 */
export function dedupeCraftCards(cards = [], existing = []) {
  const pool = existing.map((c) => ({ ...c, tags: [...(c.tags || [])] }));
  const added = [];
  let merged = 0;
  for (const card of cards) {
    const hit = [...pool, ...added].find((x) => similarCard(x, card));
    if (hit) {
      mergeCardFields(hit, card);
      merged++;
    } else {
      added.push(card);
    }
  }
  return { added, existing: pool, merged, };
}

export function dedupeExistingCards(existing = []) {
  const r = dedupeCraftCards(existing, []);
  return { cards: r.added, merged: r.merged };
}

export function referenceQuality({ coverage, chapters, evidence, cards, merged }) {
  const evidenceTotal = evidence.length;
  const evidenceVerified = evidence.filter((e) => e.verified).length;
  const evidenceRatio = evidenceTotal ? Math.round((evidenceVerified / evidenceTotal) * 100) / 100 : 0;
  const readRatio = coverage.totalChunks ? coverage.readChunks / coverage.totalChunks : 1;
  const warnings = [];
  if (evidenceTotal && evidenceRatio < 0.6) warnings.push(`证据核验率 ${Math.round(evidenceRatio * 100)}%，部分结论缺少可回查引文`);
  if (cards.length < 5) warnings.push('可用灵感卡少于 5 张，建议扩大阅读范围或换一段参考');
  if (readRatio < 0.5) warnings.push('本次只读了不到一半分段，结论可能偏局部');
  if (!chapters.length) warnings.push('没有识别到章节结构，结构量化按全文处理');
  return {
    chapters: chapters.length,
    evidenceTotal,
    evidenceVerified,
    evidenceRatio,
    readRatio: Math.round(readRatio * 100) / 100,
    cardCount: cards.length,
    mergedCount: merged,
    warnings,
  };
}


function list(value) {
  if (Array.isArray(value)) return value.filter(Boolean).map((x) => typeof x === 'string' ? x : JSON.stringify(x));
  return [];
}

function normalizeAnalysis(raw = {}) {
  return {
    title: String(raw.title || ''),
    premise: String(raw.premise || ''),
    core: String(raw.core || ''),
    themes: list(raw.themes),
    abilities: (Array.isArray(raw.abilities) ? raw.abilities : []).filter((x) => x && typeof x === 'object').map((x) => ({
      name: String(x.name || ''),
      summary: String(x.summary || ''),
      why: String(x.why || ''),
      tags: list(x.tags),
    })),
    narrative: (Array.isArray(raw.narrative) ? raw.narrative : []).filter((x) => x && typeof x === 'object').map((x) => ({
      name: String(x.name || ''),
      pattern: String(x.pattern || ''),
      effect: String(x.effect || ''),
    })),
    narrativeFragments: (Array.isArray(raw.narrativeFragments) ? raw.narrativeFragments : []).filter((x) => x && typeof x === 'object').map((x) => ({
      name: String(x.name || ''),
      pattern: String(x.pattern || ''),
      effect: String(x.effect || ''),
      tags: list(x.tags),
    })),
    viewpointFragments: (Array.isArray(raw.viewpointFragments) ? raw.viewpointFragments : []).filter((x) => x && typeof x === 'object').map((x) => ({
      idea: String(x.idea || ''),
      use: String(x.use || ''),
      tags: list(x.tags),
    })),
    styleEssence: (Array.isArray(raw.styleEssence) ? raw.styleEssence : []).filter((x) => x && typeof x === 'object').map((x) => ({
      name: String(x.name || ''),
      pattern: String(x.pattern || ''),
      effect: String(x.effect || ''),
    })),
    structureRules: (Array.isArray(raw.structureRules) ? raw.structureRules : []).filter((x) => x && typeof x === 'object').map((x) => ({
      name: String(x.name || ''),
      pattern: String(x.pattern || ''),
      effect: String(x.effect || ''),
    })),
    characterRules: (Array.isArray(raw.characterRules) ? raw.characterRules : []).filter((x) => x && typeof x === 'object').map((x) => ({
      name: String(x.name || ''),
      pattern: String(x.pattern || ''),
      effect: String(x.effect || ''),
    })),
    memeRules: (Array.isArray(raw.memeRules) ? raw.memeRules : []).filter((x) => x && typeof x === 'object').map((x) => ({
      name: String(x.name || ''),
      timing: String(x.timing || ''),
      effect: String(x.effect || ''),
      risk: String(x.risk || ''),
    })),
    hookRules: (Array.isArray(raw.hookRules) ? raw.hookRules : []).filter((x) => x && typeof x === 'object').map((x) => ({
      type: String(x.type || ''),
      entry: String(x.entry || ''),
      why: String(x.why || ''),
      when: String(x.when || ''),
    })),
    foreshadowRules: (Array.isArray(raw.foreshadowRules) ? raw.foreshadowRules : []).filter((x) => x && typeof x === 'object').map((x) => ({
      rule: String(x.rule || ''),
      setup: String(x.setup || ''),
      payoff: String(x.payoff || ''),
      risk: String(x.risk || ''),
    })),
    hooks: (Array.isArray(raw.hooks) ? raw.hooks : []).filter((x) => x && typeof x === 'object').map((x) => ({
      type: String(x.type || ''),
      desc: String(x.desc || ''),
      why: String(x.why || ''),
    })),
    structure: list(raw.structure),
    characters: (Array.isArray(raw.characters) ? raw.characters : []).filter((x) => x && typeof x === 'object').map((x) => ({
      name: String(x.name || ''),
      role: String(x.role || ''),
      want: String(x.want || ''),
      flaw: String(x.flaw || ''),
      arc: String(x.arc || ''),
    })),
    style: String(raw.style || ''),
    lessons: list(raw.lessons),
    avoid: list(raw.avoid),
    tags: list(raw.tags),
  };
}

/** 只把抽象模式/观点转成可检索卡，不保存原文句子 */
function cardsFromReference(ref) {
  const a = ref.analysis || {};
  const base = { sourceRefId: ref.id, sourceTitle: ref.title, sourceUrl: ref.sourceUrl || '', createdAt: ref.fetchedAt };
  const cards = [];
  for (const x of a.abilities || []) {
    if (!x.name && !x.summary) continue;
    cards.push({ id: uid('craft'), ...base, type: 'ability', title: x.name || '核心能力', summary: x.summary || '', usage: x.why || '', tags: x.tags || [] });
  }
  for (const x of a.narrative || []) {
    if (!x.name && !x.pattern) continue;
    cards.push({ id: uid('craft'), ...base, type: 'narrative', title: x.name || '叙事手法', summary: x.pattern || '', usage: x.effect || '', tags: [] });
  }
  for (const x of a.narrativeFragments || []) {
    if (!x.name && !x.pattern) continue;
    cards.push({ id: uid('craft'), ...base, type: 'fragment', title: x.name || '叙事片段', summary: x.pattern || '', usage: x.effect || '', tags: x.tags || [] });
  }
  for (const x of a.viewpointFragments || []) {
    if (!x.idea) continue;
    cards.push({ id: uid('craft'), ...base, type: 'viewpoint', title: x.idea, summary: x.idea, usage: x.use || '', tags: x.tags || [] });
  }
  for (const x of a.styleEssence || []) {
    if (!x.name && !x.pattern) continue;
    cards.push({ id: uid('craft'), ...base, type: 'style', title: x.name || '样式精华', summary: x.pattern || '', usage: x.effect || '', tags: [] });
  }
  for (const x of a.structureRules || []) {
    if (!x.name && !x.pattern) continue;
    cards.push({ id: uid('craft'), ...base, type: 'structure', title: x.name || '结构规则', summary: x.pattern || '', usage: x.effect || '', tags: [] });
  }
  for (const x of a.characterRules || []) {
    if (!x.name && !x.pattern) continue;
    cards.push({ id: uid('craft'), ...base, type: 'character', title: x.name || '人物塑造', summary: x.pattern || '', usage: x.effect || '', tags: [] });
  }
  for (const x of a.memeRules || []) {
    if (!x.name && !x.timing) continue;
    cards.push({ id: uid('craft'), ...base, type: 'meme', title: x.name || '用梗规则', summary: x.timing || '', usage: [x.effect, x.risk ? `失效：${x.risk}` : ''].filter(Boolean).join('；'), tags: ['用梗'] });
  }
  for (const x of a.hookRules || []) {
    if (!x.entry && !x.type) continue;
    cards.push({ id: uid('craft'), ...base, type: 'hook', title: x.type || '爆点切入', summary: x.entry || '', usage: [x.why, x.when ? `适合：${x.when}` : ''].filter(Boolean).join('；'), tags: ['爆点'] });
  }
  for (const x of a.foreshadowRules || []) {
    if (!x.rule && !x.setup) continue;
    cards.push({ id: uid('craft'), ...base, type: 'foreshadow', title: x.rule || '埋点规则', summary: x.setup || '', usage: [x.payoff ? `回收：${x.payoff}` : '', x.risk ? `风险：${x.risk}` : ''].filter(Boolean).join('；'), tags: ['埋点'] });
  }
  for (const x of a.hooks || []) {
    if (!x.desc) continue;
    cards.push({ id: uid('craft'), ...base, type: 'hook', title: x.type || '核心爆点', summary: x.desc, usage: x.why || '', tags: ['爆点'] });
  }
  return cards;
}

export async function analyzeReference(project, { url = '', title = '', text = '', maxChunks = 4, genre = '' } = {}) {
  const provided = String(text || '').trim();
  let page = { title: String(title || '').trim(), text: provided, url: '' };
  if (!provided) {
    if (!url) throw new Error('请提供公开小说 URL，或直接粘贴正文');
    const fetched = await fetchPublicText(url);
    page = { ...fetched, title: title || fetched.title || '' };
  }
  const genreRoute = routeGenre(genre || project?.genre || '');
  const chapters = splitReferenceChapters(page.text).map(chapterMetrics).slice(0, 300);
  const structure = aggregateStructure(chapters);
  const structureSummary = [
    `${structure.chapterCount} 章`,
    `平均句长 ${structure.avgSentence} 字`,
    `平均段长 ${structure.avgParagraph} 字`,
    `对话占比 ${Math.round(structure.dialogueRatio * 100)}%`,
    `章末钩子：${Object.entries(structure.hookCounts).map(([k, v]) => `${k}${v}`).join('、') || '未识别'}`,
  ].join('；');
  const all = splitChunks(page.text);
  if (!all.length) throw new Error('没有可分析的正文');
  const requested = Number(maxChunks);
  const full = !Number.isFinite(requested) || requested <= 0;
  const HARD_CAP = 120;
  const max = full ? HARD_CAP : Math.max(1, Math.min(12, requested));
  const selected = full && all.length <= max ? all : pickChunks(all, max);
  const coverage = {
    mode: full ? 'full' : 'sample',
    totalChunks: all.length,
    readChunks: selected.length,
    truncated: all.length > selected.length,
    chars: countWords(page.text),
  };

  let usage = { prompt: 0, completion: 0 };
  let cost = 0;
  const parts = [];
  const evidence = [];
  for (let i = 0; i < selected.length; i++) {
    const res = await chatJSON({
      messages: P.referenceChunkMessages({
        title: page.title || title || '未命名参考',
        url: page.url || url,
        chunk: selected[i],
        index: i,
        total: selected.length,
        genreLabel: genreRoute.label,
        focus: genreRoute.focus,
      }),
      role: 'outliner', task: 'reference_chunk',
      ctx: { project, extra: { title: page.title, url: page.url || url, index: i, total: selected.length, chunk: selected[i], genreLabel: genreRoute.label } },
      temperature: 0.2,
    });
    account(project, res);
    usage = addUsage(usage, res.usage);
    cost += res.cost || 0;
    const ev = verifyEvidence(res.data?.evidence, selected[i], i);
    evidence.push(...ev);
    parts.push({ ...(res.data || {}), evidence: ev });
  }

  const callMerge = async (chunks) => {
    const res = await chatJSON({
      messages: P.referenceMergeMessages({
        title: page.title || title || '未命名参考',
        url: page.url || url,
        chunks,
        genreLabel: genreRoute.label,
        focus: genreRoute.focus,
        structureSummary,
      }),
      role: 'critic', task: 'reference_merge',
      ctx: { project, extra: { title: page.title, url: page.url || url, chunks, genreLabel: genreRoute.label } },
      temperature: 0.2,
    });
    account(project, res);
    usage = addUsage(usage, res.usage);
    cost += res.cost || 0;
    return res;
  };

  // 全篇或长文：先按 8 段合组，再合并组摘要，避免一次塞入过多分段
  let merged;
  if (parts.length <= 8) {
    merged = await callMerge(parts);
  } else {
    const groups = [];
    for (let i = 0; i < parts.length; i += 8) {
      const group = await callMerge(parts.slice(i, i + 8));
      groups.push(group.data);
    }
    merged = await callMerge(groups);
  }

  const analysis = normalizeAnalysis(merged.data);
  const ref = {
    id: uid('ref'),
    title: String(title || analysis.title || page.title || '未命名参考').trim(),
    sourceUrl: page.url || url || '',
    fetchedAt: nowISO(),
    chars: countWords(page.text),
    chunkCount: selected.length,
    coverage,
    genre: genreRoute.label,
    structure,
    chapters,
    evidence: evidence.slice(0, 80),
    analysis,
  };
  const rawCards = cardsFromReference(ref);
  project.craftCards = Array.isArray(project.craftCards) ? project.craftCards : [];
  const deduped = dedupeCraftCards(rawCards, project.craftCards);
  const cards = deduped.added;
  project.craftCards = deduped.existing;
  project.craftCards.push(...cards);
  if (project.craftCards.length > 300) project.craftCards = project.craftCards.slice(-300);
  ref.cardCount = cards.length;
  ref.mergedCount = deduped.merged;
  ref.quality = referenceQuality({
    coverage, chapters, evidence: ref.evidence,
    cards, merged: deduped.merged,
  });
  project.references = Array.isArray(project.references) ? project.references : [];
  project.references.push(ref);
  if (project.references.length > 50) project.references = project.references.slice(-50);
  return { reference: ref, cards, merged: deduped.merged, usage, cost };
}
