/**
 * 命名基因库 / 抽题池
 * - 基因卡只当碎片用：命名骨架、意象、语气、标签；不把卡里的旧主题句直接喂给模型。
 * - 抽题时先按题材/平台/命名档采样碎片，再按配方跨卡组合成完整主题卡。
 * - 主题卡先写入 naming_themes 池，再从池里随机抽；主题级去重持久化，避免只换书名/换同义词。
 * - 活跃碎片库上限 500；主题池上限 240、已用主题 120 天过期；趋势包只提取模式，不落源书名。
 */
import { db } from './store.mjs';
import { uid, nowISO, shortHash } from './util.mjs';
import { THEME_POOL, titleCandidates } from '../web/js/themes.js';
import { parseRanking } from './ranking.mjs';
import { chatJSON } from './llm.mjs';
import { namingInstantMessages, namingTrendMessages } from './prompts.mjs';

export const NAMING_MAX = 500;
// 起名单次最多等 90 秒；单次模型调用 75 秒（OpenCode 上长 prompt 偶发 55 秒不够），超预算直接回主题池/本地兜底。
export const NAMING_BUDGET_MS = Math.max(30000, Number(process.env.NOVEL_NAMING_BUDGET_MS) || 90000);
const NAMING_CALL_TIMEOUT_MS = Math.max(20000, Math.min(75000, NAMING_BUDGET_MS - 10000));
const NAMING_FULL_TOKENS = 3600;
const NAMING_FIELD_TOKENS = 3000;
const CLASSIC_MIN = 100;
const SOURCES = new Set(['classic', 'llm', 'trend', 'material', 'import']);
const KINDS = new Set(['theme', 'gene', 'hybrid']);
const TITLE_STYLES = new Set(['classic', 'hybrid', 'shortdrama']);
const TITLE_RANGE = {
  classic: [4, 12],
  hybrid: [4, 16],
  shortdrama: [10, 16],
};

const titleStyleOf = (value) => (TITLE_STYLES.has(value) ? value : 'hybrid');
const titleFitsStyle = (title, titleStyle) => {
  const [min, max] = TITLE_RANGE[titleStyleOf(titleStyle)];
  return title.length >= min && title.length <= max;
};

/**
 * 书名可读性：参考 671 条榜单书名的结构——短、顺口、目标明确、一个钩子。
 * 拒绝 17+ 字、嵌套时间从句（“他恨你那年”）、多个逗号/分号堆设定、14+ 字无停顿憋气长句、虚词堆砌。
 */
export function titleReadable(title) {
  const t = String(title || '').trim();
  if (!t || t.length > 16) return false;
  const clauseBreaks = (t.match(/[，,：:；;]/g) || []).length;
  if (clauseBreaks > 1) return false;
  const marks = (t.match(/[，,：:；;？?！!]/g) || []).length;
  if (marks > 2) return false;
  if (/(他|你|我).{0,6}(那年|那夜|那天|那时)/.test(t)) return false;
  // 14–16 字毫无停顿标点念起来太憋气，不朗朗上口
  if (t.length >= 14 && marks === 0) return false;
  // 虚词堆砌（的/了/着/把/被/给 >= 4 次）拖沓拗口
  if ((t.match(/[的了着把被给]/g) || []).length >= 4) return false;
  return true;
}

/**
 * 书名朗朗上口与目标明确度打分（0–1，确定性 0 token）：
 * 奖励均衡停顿节奏、清晰手段/目标动词与爽感抓手；惩罚绕口否定与虚词堆砌。
 */
export function titleCatchinessScore(title, titleStyle = 'hybrid') {
  const t = String(title || '').trim();
  if (!t) return 0;
  let score = 0.55;
  const parts = t.split(/[，,：:？?！!]/).map((s) => s.trim()).filter(Boolean);
  if (parts.length === 2) {
    const [a, b] = parts;
    if (a.length >= 3 && a.length <= 8 && b.length >= 4 && b.length <= 9) score += 0.16;
  } else if (parts.length === 1 && titleStyle === 'classic' && t.length >= 4 && t.length <= 8) {
    score += 0.12;
  } else if (parts.length === 1 && t.length >= 12) {
    score -= 0.14;
  }
  // 手段/动作/目标明确词（如“靠…保命 / 成首富 / 买下 / 翻盘 / 当县令 / 平账”）
  if (/(我靠|靠.{1,4}(保命|成|翻|赢|赚|买|洗|破|镇|杀|升|立|平|换)|反手|开局|穿书|重生|退婚|贬谪|接手)/.test(t)) score += 0.14;
  if (/(保命|首富|首辅|翻盘|买下|掌门|宗门|逆袭|洗冤|暴富|封神|成圣|登顶|赚|赢|抢|收|镇|破)/.test(t)) score += 0.08;
  // 惩罚绕口否定句与多余虚词
  if (/我不.{1,6}我只|不是来.{1,6}/.test(t)) score -= 0.18;
  const fillers = (t.match(/[的了着把被给]/g) || []).length;
  if (fillers >= 3) score -= 0.12;
  return Math.max(0.1, Math.min(0.98, Math.round(score * 100) / 100));
}

const clean = (s, max = 160) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);
const arr = (v, max = 6) => (Array.isArray(v) ? v : []).map((x) => clean(x, 24)).filter(Boolean).slice(0, max);
const uniq = (list) => [...new Set(list)];

export const GENRE_LABELS = {
  xuanhuan: '玄幻', xianxia: '仙侠', urban: '都市', scifi: '科幻', suspense: '悬疑',
  mystery: '推理', history: '历史', palace: '宫斗', farming: '种田', infinite: '无限流',
  cthulhu: '克苏鲁', romance: '言情',
};

// 只收“强标记”：出现就基本可判定跨题材，避免把 都市修仙/玄幻悬疑 这类混血误杀。
const GENRE_CONFLICT_MARKERS = {
  scifi: ['末世', '星际', '太空', '机甲', '赛博朋克', '丧尸'],
  cthulhu: ['克苏鲁', '旧日支配者', '理智值'],
  infinite: ['无限流', '主神空间', '轮回副本'],
  palace: ['宫斗', '宅斗', '后宫', '选秀', '争宠', '内库', '圣旨'],
  farming: ['种田文', '分家', '开荒种地'],
  urban: ['校园', '职场', '总裁', '豪门'],
  mystery: ['刑侦', '破案', '推理小说'],
  history: ['民国', '抗战'],
};

const genreFamily = (g) => (g === 'suspense' ? 'mystery' : g);

/** 返回跨题材证据（题材 id / 标签 / 命中词）；没有冲突返回 null。 */
export function genreConflict(card = {}, genre = '') {
  if (!genre) return null;
  const text = [card.title, card.theme, card.premise, card.reason, ...(card.tags || [])]
    .filter(Boolean).join(' ');
  for (const [g, markers] of Object.entries(GENRE_CONFLICT_MARKERS)) {
    if (genreFamily(g) === genreFamily(genre)) continue;
    const marker = markers.find((m) => text.includes(m));
    if (marker) return { genre: g, label: GENRE_LABELS[g] || g, marker };
  }
  return null;
}

function normText(s) {
  return String(s || '').toLowerCase()
    .replace(/[\s，。！？、；：“”"'‘’（）()\[\]【】—\-·.,;:?!《》]/g, '');
}

function bigrams(text) {
  const s = normText(text);
  if (!s) return new Set();
  if (s.length < 2) return new Set([s]);
  const out = new Set();
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  return out;
}

/** 0–1，字符二元组 Jaccard；中文短标题足够用，零依赖。 */
export function similarity(a, b) {
  const A = bigrams(a);
  const B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const x of A) if (B.has(x)) hit++;
  return hit / (A.size + B.size - hit);
}

function tooClose(text, others = [], threshold = 0.7) {
  const n = normText(text);
  if (!n) return true;
  for (const other of others) {
    const m = normText(other);
    if (!m) continue;
    if (n === m) return true;
    if (n.length >= 6 && m.length >= 6 && (n.includes(m) || m.includes(n))) {
      if (Math.min(n.length, m.length) / Math.max(n.length, m.length) >= 0.6) return true;
    }
    if (similarity(n, m) >= threshold) return true;
  }
  return false;
}

const toneForGenre = (genre) => ({
  xuanhuan: '热血/古风', xianxia: '清冷/古意', mystery: '冷峻/紧绷',
  urban: '现实/锋利', scifi: '冷感/理性', romance: '细腻/克制',
  history: '沉厚/克制', infinite: '规则/压迫', cthulhu: '潮湿/不安',
  farming: '温厚/日常', palace: '绮丽/危险',
}[genre] || '通用');

function titleShape(title) {
  const t = String(title || '');
  if (/[0-9一二三四五六七八九十百千万]/.test(t)) return '数字/量词做钩子';
  if (/[不没未无]/.test(t)) return '否定式书名：反常识';
  if (t.includes('·')) return '双段式书名：意象+意象';
  if (t.length <= 4) return '短书名：用核心意象留白';
  return '把核心动作或代价压进书名';
}

/** 一条旧主题 → 一张经典基因卡（示例只作风格校准，生成时不照抄）。 */
function classicCard(t) {
  return normalizeCard({
    id: `np_${t.id}`,
    theme: t.theme,
    shape: titleShape(t.title),
    conflict: t.theme,
    tone: toneForGenre(t.genre),
    motifs: t.tags?.length ? t.tags : [t.title],
    examples: [{ title: t.title, premise: t.premise }],
    tags: t.tags || [],
    affinity: { genres: t.genre ? [t.genre] : [], platforms: t.platforms || [] },
    source: 'classic',
    kind: 'theme',
    score: 0.76,
  });
}

export function normalizeCard(raw = {}, fallback = {}) {
  const theme = clean(raw.theme, 80);
  const shape = clean(raw.shape || raw.pattern, 140);
  const conflict = clean(raw.conflict || raw.core, 160);
  const tone = clean(raw.tone || '通用', 20);
  const motifs = uniq(arr(raw.motifs, 6));
  const tags = uniq(arr(raw.tags, 6));
  const examples = (Array.isArray(raw.examples) ? raw.examples : [])
    .map((ex) => ({
      title: clean(ex?.title, 30).replace(/[《》「」『』"'“”]/g, ''),
      premise: clean(ex?.premise, 120),
    }))
    .filter((ex) => ex.title.length >= 2 && ex.premise.length >= 6)
    .slice(0, 3);
  const affinity = {
    genres: uniq(arr(raw.affinity?.genres, 4)),
    platforms: uniq(arr(raw.affinity?.platforms, 4)),
  };
  if (!theme && !shape && !conflict && !examples.length) return null;
  const source = SOURCES.has(raw.source) ? raw.source : (SOURCES.has(fallback.source) ? fallback.source : 'llm');
  const kind = KINDS.has(raw.kind) ? raw.kind : (theme ? 'theme' : 'gene');
  const score = Math.max(0, Math.min(1, Number(raw.score ?? fallback.score ?? 0.6) || 0.6));
  const id = raw.id || uid('np');
  const fingerprint = raw.fingerprint || shortHash(`${normText(theme)}|${normText(shape)}|${normText(conflict)}|${examples.map((e) => normText(e.title)).join('|')}`);
  const ttlDays = Number(raw.ttlDays) || null;
  const expiresAt = raw.expiresAt || (ttlDays ? new Date(Date.now() + ttlDays * 86400000).toISOString() : '');
  return {
    id, theme, shape, conflict, tone, motifs, tags, examples, affinity,
    source, kind, score, fingerprint,
    ttlDays, expiresAt,
    usage: Number(raw.usage) || 0,
    createdAt: raw.createdAt || nowISO(),
    updatedAt: raw.updatedAt || nowISO(),
    lastUsedAt: raw.lastUsedAt || '',
  };
}

export function listNamingItems({ source = '' } = {}) {
  const rows = source
    ? db.prepare('SELECT id, data FROM naming_patterns WHERE source = ? ORDER BY created_at DESC').all(source)
    : db.prepare('SELECT id, data FROM naming_patterns ORDER BY created_at DESC').all();
  return rows.map((r) => ({ ...JSON.parse(r.data), id: r.id }));
}

export function namingCounts() {
  const counts = { total: 0, classic: 0, llm: 0, trend: 0, material: 0, import: 0 };
  for (const r of db.prepare('SELECT source, COUNT(*) AS c FROM naming_patterns GROUP BY source').all()) {
    counts.total += Number(r.c) || 0;
    counts[r.source] = Number(r.c) || 0;
  }
  return counts;
}

/**
 * 命名库实时搜索（本地字面匹配，不调模型）。
 * 书名/例句权重最高，其次是主题、骨架；无关键词时按使用次数与质量分排序。
 * 结果带 match 字段说明命中哪儿，方便用户判断"为什么这条相关"。
 */
export function searchNamingCards({ q = '', genre = '', platform = '', source = '', limit = 30 } = {}) {
  const query = String(q || '').trim().toLowerCase();
  const lim = Math.max(1, Math.min(100, Number(limit) || 30));
  let items = listNamingItems({ source });
  if (genre) {
    items = items.filter((x) =>
      (x.affinity?.genres || []).includes(genre)
      || (x.tags || []).includes(genre)
      || (x.motifs || []).join('').includes(genre));
  }
  if (platform) {
    items = items.filter((x) => !(x.affinity?.platforms || []).length || (x.affinity.platforms || []).includes(platform));
  }
  const hay = (x) => [
    { field: '书名', weight: 5, text: (x.examples || []).map((e) => e.title).join(' ') },
    { field: '设定', weight: 3, text: (x.examples || []).map((e) => e.premise).join(' ') },
    { field: '主题', weight: 3, text: x.theme || '' },
    { field: '骨架', weight: 2, text: x.shape || '' },
    { field: '冲突', weight: 2, text: x.conflict || '' },
    { field: '意象', weight: 2, text: (x.motifs || []).join(' ') },
    { field: '标签', weight: 2, text: (x.tags || []).join(' ') },
    { field: '语气', weight: 1, text: x.tone || '' },
  ];
  const scored = items.map((x) => {
    if (!query) {
      return { ...x, score: Number(x.score) || 0, match: '', usage: Number(x.usage) || 0 };
    }
    let best = 0;
    let match = '';
    for (const h of hay(x)) {
      const text = String(h.text || '').toLowerCase();
      if (!text) continue;
      const hits = text.split(query).length - 1;
      if (hits > 0) {
        const s = h.weight + Math.min(3, hits - 1) * 0.5;
        if (s > best) { best = s; match = h.field; }
      }
    }
    // 字面没命中时给一次模糊兜底，避免错别字/语序差异搜不到
    if (!best) {
      const sim = similarity(`${x.theme || ''}${x.shape || ''}${(x.examples || []).map((e) => e.title).join('')}`, query);
      if (sim >= 0.28) { best = sim * 2; match = '近似'; }
    }
    return { ...x, score: best, match, usage: Number(x.usage) || 0 };
  }).filter((x) => (query ? x.score > 0 : true));

  scored.sort((a, b) => (b.score - a.score) || (b.usage - a.usage));
  return {
    q: query,
    total: scored.length,
    items: scored.slice(0, lim).map((x) => ({
      id: x.id, source: x.source, kind: x.kind,
      theme: x.theme, shape: x.shape, conflict: x.conflict, tone: x.tone,
      motifs: x.motifs, tags: x.tags,
      examples: (x.examples || []).slice(0, 2),
      score: Math.round(x.score * 100) / 100,
      match: x.match,
      usage: x.usage,
    })),
  };
}

export function purgeExpiredNaming() {
  const now = Date.now();
  let removed = 0;
  const rows = db.prepare("SELECT id, data FROM naming_patterns WHERE source = 'trend'").all();
  for (const row of rows) {
    let card;
    try { card = JSON.parse(row.data); } catch { continue; }
    if (card.expiresAt && Date.parse(card.expiresAt) < now) {
      db.prepare('DELETE FROM naming_patterns WHERE id = ?').run(row.id);
      removed++;
    }
  }
  return removed;
}

export function trimNamingPool(max = NAMING_MAX) {
  purgeExpiredNaming();
  const rows = db.prepare(`
    SELECT id, source, COALESCE(score, 0) AS score, last_used_at, created_at
    FROM naming_patterns
    ORDER BY COALESCE(score, 0) ASC, COALESCE(last_used_at, created_at) ASC
  `).all();
  let total = rows.length;
  let classic = rows.filter((r) => r.source === 'classic').length;
  let removed = 0;
  for (const r of rows) {
    if (total <= max) break;
    if (r.source === 'classic' && classic <= CLASSIC_MIN) continue;
    db.prepare('DELETE FROM naming_patterns WHERE id = ?').run(r.id);
    total--;
    removed++;
    if (r.source === 'classic') classic--;
  }
  return { total, removed };
}

export function addNamingItems(items = [], { skipTrim = false } = {}) {
  const existing = listNamingItems();
  const keys = new Set(existing.map((x) => x.fingerprint).filter(Boolean));
  const titles = existing.flatMap((x) => (x.examples || []).map((e) => e.title)).filter(Boolean);
  const added = [];
  let skipped = 0;
  for (const raw of items) {
    const card = normalizeCard(raw);
    if (!card) { skipped++; continue; }
    const key = card.fingerprint;
    const firstTitle = card.examples?.[0]?.title || '';
    if (!key || keys.has(key) || (firstTitle && tooClose(firstTitle, titles, 0.7))) {
      skipped++;
      continue;
    }
    keys.add(key);
    if (firstTitle) titles.push(firstTitle);
    db.prepare(`
      INSERT INTO naming_patterns (id, source, kind, score, created_at, updated_at, last_used_at, data)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(card.id, card.source, card.kind, card.score, card.createdAt, card.updatedAt, card.lastUsedAt, JSON.stringify(card));
    added.push(card);
  }
  if (!skipTrim) trimNamingPool();
  return { added, skipped, counts: namingCounts() };
}

export function ensureNamingSeed() {
  purgeExpiredNaming();
  const count = Number(db.prepare('SELECT COUNT(*) AS c FROM naming_patterns').get()?.c || 0);
  if (count > 0) return { seeded: 0, total: count };
  const items = THEME_POOL.map(classicCard).filter(Boolean);
  const r = addNamingItems(items, { skipTrim: true });
  trimNamingPool();
  return { seeded: r.added.length, total: namingCounts().total, skipped: r.skipped };
}

export function namingStats() {
  purgeExpiredNaming();
  ensureNamingSeed();
  const items = listNamingItems();
  const updatedAt = items.reduce((m, x) => (x.updatedAt > m ? x.updatedAt : m), '');
  return {
    total: items.length,
    max: NAMING_MAX,
    counts: namingCounts(),
    themes: namingThemeStats(),
    updatedAt,
  };
}

export function touchNaming(ids = []) {
  const now = nowISO();
  for (const id of [...new Set(ids)].filter(Boolean)) {
    const row = db.prepare('SELECT data FROM naming_patterns WHERE id = ?').get(id);
    if (!row) continue;
    const card = JSON.parse(row.data);
    card.usage = (Number(card.usage) || 0) + 1;
    card.lastUsedAt = now;
    card.updatedAt = now;
    db.prepare('UPDATE naming_patterns SET last_used_at = ?, data = ? WHERE id = ?').run(now, JSON.stringify(card), id);
  }
}

/**
 * 命名库质量闭环（P3）：用户对搜到/抽到的基因反馈合适与否，按反馈调整质量分。
 * 采样本来就按 score 加权，所以“合适的更容易再被抽到，不合适的自然沉底”；
 * 沉底的由 trimNamingPool 按分数淘汰（经典卡保底不会被清）。
 */
export function feedbackNaming({ id = '', verdict = '', note = '' } = {}) {
  const cardId = String(id || '').trim();
  const v = String(verdict || '').trim();
  if (!cardId) throw new Error('缺少基因 id');
  if (!['good', 'bad', 'neutral'].includes(v)) throw new Error('反馈只能是 good / bad / neutral');
  const row = db.prepare('SELECT data FROM naming_patterns WHERE id = ?').get(cardId);
  if (!row) throw new Error('基因不存在（可能已被淘汰）');
  const card = JSON.parse(row.data);
  const now = nowISO();
  const delta = v === 'good' ? 0.06 : v === 'bad' ? -0.12 : 0;
  card.score = Math.max(0, Math.min(1, Math.round(((Number(card.score) || 0.6) + delta) * 1000) / 1000));
  if (v === 'good') card.usage = (Number(card.usage) || 0) + 1;
  card.feedback = {
    good: Number(card.feedback?.good) || 0,
    bad: Number(card.feedback?.bad) || 0,
    neutral: Number(card.feedback?.neutral) || 0,
  };
  card.feedback[v] += 1;
  card.lastFeedback = { verdict: v, note: String(note || '').slice(0, 120), at: now };
  card.updatedAt = now;
  db.prepare('UPDATE naming_patterns SET score = ?, data = ? WHERE id = ?').run(card.score, JSON.stringify(card), cardId);
  return { id: cardId, score: card.score, feedback: card.feedback };
}

function weightedPick(pool) {
  if (!pool.length) return null;
  const total = pool.reduce((s, x) => s + x.w, 0);
  if (!(total > 0)) return pool.splice(0, 1)[0].card;
  let r = Math.random() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= pool[i].w;
    if (r <= 0) return pool.splice(i, 1)[0].card;
  }
  return pool.pop()?.card || null;
}

/**
 * 打散采样：题材优先填满，题材卡不够时才跨题材补位；最近用过的降权。
 * 选卡时尽量让冲突引擎不重复，避免三个候选又是同一件事。
 */
export function sampleNamingCards({ genre = '', platform = '', count = 3, recentIds = [], recentTitles = [] } = {}) {
  purgeExpiredNaming();
  ensureNamingSeed();
  const all = listNamingItems();
  const now = Date.now();
  const recentIdSet = new Set(recentIds);
  const recentTitleList = recentTitles.map((x) => (typeof x === 'string' ? x : x?.title)).filter(Boolean);
  const pool = all.map((card) => {
    let w = 0.35 + (Number(card.score) || 0.5);
    const genres = card.affinity?.genres || [];
    const platforms = card.affinity?.platforms || [];
    if (genre && genres.includes(genre)) w += 1.15;
    else if (genre && genres.length) w *= 0.18;
    else if (genre) w += 0.05;
    if (platform && platforms.includes(platform)) w += 0.4;
    if (!genres.length && !platforms.length) w += 0.12;
    if (recentIdSet.has(card.id)) w *= 0.08;
    const last = Date.parse(card.lastUsedAt || '');
    if (last && now - last < 7 * 86400000) w *= 0.45;
    if (card.theme && tooClose(card.theme, recentTitleList, 0.82)) w *= 0.25;
    return { card, w: Math.max(0.01, w) };
  });
  const picked = [];
  const pickFrom = (source, targetTotal) => {
    const available = source.filter((x) => !picked.some((p) => p.id === x.card.id));
    while (picked.length < targetTotal && available.length) {
      let chosen = null;
      for (let attempt = 0; attempt < 24 && available.length; attempt++) {
        const cand = weightedPick(available);
        if (!cand) break;
        const conflictText = `${cand.conflict || ''} ${cand.shape || ''}`;
        const similar = picked.some((p) => tooClose(conflictText, [`${p.conflict || ''} ${p.shape || ''}`], 0.78));
        if (similar) continue;
        chosen = cand;
        break;
      }
      if (!chosen && available.length) chosen = weightedPick(available);
      if (chosen) picked.push(chosen);
    }
  };
  // 题材是上游：同题材卡够用就全部从同题材里抽；不够才用加权跨题材补位。
  if (genre) {
    const genrePool = pool.filter((x) => (x.card.affinity?.genres || []).includes(genre));
    if (genrePool.length) pickFrom(genrePool, Math.min(count, genrePool.length));
  }
  if (picked.length < count) pickFrom(pool, count);
  return picked;
}

function safeSeeds(cards) {
  return cards.map((c) => ({
    id: c.id,
    shape: c.shape || '',
    motifs: c.motifs || [],
    tone: c.tone || '',
    tags: c.tags || [],
    genres: c.affinity?.genres || [],
    kind: c.kind || 'gene',
  }));
}

function normalizeCandidate(raw, { mode, current, genre, platform, titleStyle = 'hybrid' }) {
  const title = clean(raw.title, 30).replace(/[《》「」『』"'“”]/g, '');
  const premise = clean(raw.premise, 100);
  const theme = clean(raw.theme || current.theme, 80);
  const finalTitle = mode === 'premise' ? clean(current.title, 30) : title;
  const finalPremise = mode === 'title' ? clean(current.premise, 100) : premise;
  if (mode !== 'premise' && (!titleFitsStyle(finalTitle, titleStyle) || !titleReadable(finalTitle))) return null;
  if (mode !== 'title' && finalPremise.length < 8) return null;
  if (!finalTitle || finalTitle.length < 2) return null;
  if (mode === 'full' && (!theme || theme.length < 6)) return null;
  return {
    theme: mode === 'title' ? clean(current.theme, 80) : theme,
    title: finalTitle,
    premise: finalPremise,
    reason: clean(raw.reason, 240),
    tags: uniq(arr(raw.tags, 5)),
    seedId: clean(raw.seedId, 40),
    gene: raw.gene && typeof raw.gene === 'object' ? {
      ...raw.gene,
      examples: raw.gene.examples || [{ title: finalTitle, premise: finalPremise }],
      affinity: raw.gene.affinity || { genres: genre ? [genre] : [], platforms: platform ? [platform] : [] },
      source: 'llm',
      kind: raw.gene.kind || 'gene',
      score: raw.gene.score ?? 0.66,
    } : null,
  };
}

function shortDramaFallbackTitles(theme, count) {
  const core = clean(theme, 20).replace(/[，。！？、；：""''…·《》「」『』]/g, '');
  if (core.length < 2) return [];
  const head = core.slice(0, 8);
  const patterns = [
    `我都${head}了你跟我说这个`,
    `${head}的我，遇上了大麻烦`,
    `说好${head}，结果全变了`,
    `开局${head}，我成了全场最离谱的人`,
    `我靠${head}，成了全宗门的笑话`,
  ];
  return patterns.filter((t) => t.length >= 10 && t.length <= 24).slice(0, count);
}

function fallbackCandidates(seeds, count, { mode, current, genre, platform, titleStyle = 'hybrid' }) {
  if (mode === 'title') {
    const titles = titleCandidates(current.theme || '', genre)
      .filter((t) => titleFitsStyle(t, titleStyle));
    if (titles.length) {
      return titles.slice(0, count).map((title) => ({
        theme: current.theme || '', title, premise: current.premise || '',
        reason: '模型未返回可用书名，先用本地命名变体兜底。', tags: [], fallback: true,
      }));
    }
    const local = shortDramaFallbackTitles(current.theme || current.premise || '', count);
    if (local.length) {
      return local.map((title) => ({
        theme: current.theme || '', title, premise: current.premise || '',
        reason: '模型未返回可用书名，先用本地短剧句式兜底；建议重试换一批。', tags: [], fallback: true,
      }));
    }
  }
  if (mode === 'premise') {
    return [{
      theme: current.theme || '', title: current.title || '', premise: current.premise || '',
      reason: '模型未返回可用设定，先保留当前书名与设定。', tags: [], fallback: true,
    }];
  }
  const out = [];
  for (const seed of seeds) {
    const ex = seed.examples?.[0];
    if (!ex) continue;
    out.push({
      theme: seed.theme || seed.shape || '',
      title: ex.title,
      premise: ex.premise,
      reason: '模型未返回可用候选，先用经典基因卡兜底。',
      tags: seed.tags || [],
      fallback: true,
    });
    if (out.length >= count) break;
  }
  return out;
}

function normalizeRecent(recent = []) {
  return (Array.isArray(recent) ? recent : []).map((r) => {
    if (typeof r === 'string') return { id: '', title: clean(r, 30), theme: '', premise: '' };
    return {
      id: clean(r?.id, 40),
      theme: clean(r?.theme, 100),
      title: clean(r?.title, 30),
      premise: clean(r?.premise, 100),
    };
  }).filter((r) => r.id || r.theme || r.title || r.premise);
}

/* ---------------- 主题卡池：碎片组合后的成品先入库，再随机抽 ---------------- */

const THEME_POOL_MAX = 240;
const THEME_TTL_DAYS = 120;

function parseThemeRow(row) {
  try { return { ...JSON.parse(row.data), id: row.id }; } catch { return null; }
}

export function listThemeCards() {
  return db.prepare('SELECT id, data FROM naming_themes ORDER BY created_at DESC')
    .all().map(parseThemeRow).filter(Boolean);
}

export function namingThemeStats() {
  const rows = db.prepare("SELECT status, COUNT(*) AS c FROM naming_themes GROUP BY status").all();
  const out = { total: 0, fresh: 0, used: 0 };
  for (const r of rows) {
    const c = Number(r.c) || 0;
    out.total += c;
    if (r.status === 'fresh') out.fresh += c;
    else if (r.status === 'used') out.used += c;
  }
  return out;
}

export function purgeExpiredThemes() {
  const cutoff = new Date(Date.now() - THEME_TTL_DAYS * 86400000).toISOString();
  const r = db.prepare("DELETE FROM naming_themes WHERE COALESCE(last_used_at, '') != '' AND last_used_at < ?").run(cutoff);
  return Number(r.changes) || 0;
}

export function trimThemePool(max = THEME_POOL_MAX) {
  purgeExpiredThemes();
  const rows = db.prepare('SELECT id, data, score, last_used_at, created_at FROM naming_themes').all();
  let removed = 0;
  const kept = [];
  for (const r of rows) {
    let card = null;
    try { card = JSON.parse(r.data); } catch {}
    // 1) 自动清洗：不过新版可读性门禁的旧/畸形书名直接移出主题池
    if (!card || !titleReadable(card.title)) {
      db.prepare('DELETE FROM naming_themes WHERE id = ?').run(r.id);
      removed++;
      continue;
    }
    const catchiness = typeof card.catchiness === 'number' ? card.catchiness : titleCatchinessScore(card.title, card.titleStyle);
    const v2 = (Number(card.titleVersion) || 0) >= 2 ? 1 : 0;
    const score = Number(card.score ?? r.score) || 0.5;
    kept.push({ id: r.id, v2, catchiness, score, used: r.last_used_at ? 1 : 0, ts: r.last_used_at || r.created_at || '' });
  }
  // 2) 超出上限时优先淘汰：旧版低顺口度卡 → 低分卡 → 已用早卡
  if (kept.length > max) {
    kept.sort((a, b) => (
      (a.v2 - b.v2)
      || (a.catchiness - b.catchiness)
      || (a.score - b.score)
      || (b.used - a.used)
      || String(a.ts).localeCompare(String(b.ts))
    ));
    const over = kept.length - max;
    for (let i = 0; i < over; i++) {
      db.prepare('DELETE FROM naming_themes WHERE id = ?').run(kept[i].id);
      removed++;
    }
  }
  return { total: Math.min(kept.length, max), removed };
}

/** 淘汰或跳过主题卡：remove=true 立刻移出主题池并重扣来源基因；remove=false（换一批跳过）微降权。 */
export function rejectThemeCard({ id = '', ids = [], seedIds = [], remove = true } = {}) {
  const idList = uniq([id, ...(Array.isArray(ids) ? ids : [])].map((x) => clean(x, 60)).filter(Boolean));
  const affectedSeeds = new Set((Array.isArray(seedIds) ? seedIds : []).map((x) => clean(x, 60)).filter(Boolean));
  let removed = 0;
  let demoted = 0;
  for (const tid of idList) {
    const row = db.prepare('SELECT data FROM naming_themes WHERE id = ?').get(tid);
    if (!row) continue;
    let card = null;
    try { card = JSON.parse(row.data); } catch {}
    for (const sid of (card?.seedIds || [])) if (sid) affectedSeeds.add(sid);
    if (card?.seedId) affectedSeeds.add(card.seedId);
    if (remove) {
      db.prepare('DELETE FROM naming_themes WHERE id = ?').run(tid);
      removed++;
    } else if (card) {
      card.score = Math.max(0.15, Math.round(((Number(card.score) || 0.6) - 0.05) * 1000) / 1000);
      card.updatedAt = nowISO();
      db.prepare('UPDATE naming_themes SET score = ?, data = ? WHERE id = ?').run(card.score, JSON.stringify(card), tid);
      demoted++;
    }
  }
  const delta = remove ? -0.12 : -0.04;
  let seedsUpdated = 0;
  for (const sid of affectedSeeds) {
    const row = db.prepare('SELECT data FROM naming_patterns WHERE id = ?').get(sid);
    if (!row) continue;
    let card = null;
    try { card = JSON.parse(row.data); } catch {}
    if (!card) continue;
    card.score = Math.max(0.05, Math.min(1, Math.round(((Number(card.score) || 0.6) + delta) * 1000) / 1000));
    card.updatedAt = nowISO();
    db.prepare('UPDATE naming_patterns SET score = ?, data = ? WHERE id = ?').run(card.score, JSON.stringify(card), sid);
    seedsUpdated++;
  }
  return { ok: true, removed, demoted, seedsUpdated };
}

/** 采纳书名正反馈闭环：用户真正用某书名创建项目时，给来源基因加分并将顺口好书名沉淀回基因库。 */
export function recordAdoptedTitle({ title = '', premise = '', genre = '', platform = '', seedIds = [], themeId = '' } = {}) {
  const cleanTitle = clean(title, 30).replace(/[《》「」『』"'“”]/g, '');
  const cleanPremise = clean(premise, 120);
  const seeds = new Set((Array.isArray(seedIds) ? seedIds : []).map((x) => clean(x, 60)).filter(Boolean));
  if (themeId) {
    const row = db.prepare('SELECT data FROM naming_themes WHERE id = ?').get(clean(themeId, 60));
    if (row) {
      try {
        const card = JSON.parse(row.data);
        for (const sid of (card.seedIds || [])) if (sid) seeds.add(sid);
        if (card.seedId) seeds.add(card.seedId);
        card.score = Math.min(0.98, Math.round(((Number(card.score) || 0.66) + 0.08) * 1000) / 1000);
        card.updatedAt = nowISO();
        db.prepare('UPDATE naming_themes SET score = ?, data = ? WHERE id = ?').run(card.score, JSON.stringify(card), clean(themeId, 60));
      } catch {}
    }
  }
  let boosted = 0;
  for (const sid of seeds) {
    try { feedbackNaming({ id: sid, verdict: 'good', note: `采纳开书：${cleanTitle.slice(0, 20)}` }); boosted++; } catch {}
  }
  let learned = false;
  const catchiness = titleCatchinessScore(cleanTitle, cleanTitle.length >= 10 ? 'shortdrama' : 'classic');
  if (cleanTitle.length >= 4 && titleReadable(cleanTitle) && catchiness >= 0.65 && cleanPremise.length >= 8) {
    const r = addNamingItems([{
      theme: cleanPremise.slice(0, 80),
      shape: titleShape(cleanTitle),
      conflict: cleanPremise,
      tone: toneForGenre(genre),
      motifs: genre ? [GENRE_LABELS[genre] || genre] : [],
      tags: genre ? [GENRE_LABELS[genre] || genre] : [],
      examples: [{ title: cleanTitle, premise: cleanPremise }],
      affinity: { genres: genre ? [genre] : [], platforms: platform ? [platform] : [] },
      source: 'llm',
      kind: 'gene',
      score: Math.max(0.76, Math.min(0.95, catchiness)),
    }]);
    learned = (r.added?.length || 0) > 0;
  }
  return { ok: true, boosted, learned, catchiness };
}

/** 提取当前库里最顺口的高分书名骨架参考，供对话开书等入口复用。 */
export function topNamingHints({ genre = '', limit = 3 } = {}) {
  const pool = listThemeCards()
    .filter((c) => c.title && titleReadable(c.title) && (!genre || !c.genre || c.genre === genre))
    .map((c) => ({
      title: c.title,
      shape: c.gene?.shape || titleShape(c.title),
      score: titleCatchinessScore(c.title, c.titleStyle || 'shortdrama') + ((Number(c.titleVersion) || 0) >= 2 ? 0.25 : 0),
    }))
    .sort((a, b) => b.score - a.score);
  const out = [];
  for (const item of pool) {
    if (out.length >= limit) break;
    if (out.some((x) => tooClose(x.title, [item.title], 0.55))) continue;
    out.push({ title: item.title, shape: item.shape });
  }
  return out;
}

function normalizeThemeCard(raw, { genre = '', platform = '', titleStyle = 'hybrid', seedIds = [] } = {}) {
  const cand = normalizeCandidate(raw, { mode: 'full', current: {}, genre, platform, titleStyle });
  if (!cand) return null;
  const theme = clean(cand.theme, 120);
  if (theme.length < 6) return null;
  const now = nowISO();
  const ids = uniq([...(Array.isArray(raw.usedSeedIds) ? raw.usedSeedIds : []), ...seedIds, raw.seedId]
    .map((x) => clean(x, 40)).filter(Boolean)).slice(0, 8);
  const catchiness = titleCatchinessScore(cand.title, titleStyle);
  const baseScore = Number(raw.score) || 0.66;
  const score = Math.max(0.4, Math.min(0.96, Math.round((baseScore * 0.55 + catchiness * 0.45) * 100) / 100));
  return {
    ...cand,
    id: clean(raw.id, 40) || uid('nt'),
    theme,
    genre,
    platform,
    titleStyle,
    titleVersion: 2,
    catchiness,
    seedIds: ids,
    recipe: Array.isArray(raw.recipe) ? raw.recipe.slice(0, 8) : [],
    fingerprint: shortHash(normText(theme)),
    status: 'fresh',
    score,
    createdAt: now,
    updatedAt: now,
    lastUsedAt: '',
    usage: 0,
  };
}

function addThemeCards(cards = []) {
  const existing = listThemeCards();
  const usedThemes = existing.map((x) => x.theme).filter(Boolean);
  const usedTitles = existing.map((x) => x.title).filter(Boolean);
  const usedPremises = existing.map((x) => x.premise).filter(Boolean);
  const added = [];
  let skipped = 0;
  for (const card of cards) {
    if (!card) { skipped++; continue; }
    if (tooClose(card.theme, usedThemes, 0.74)) { skipped++; continue; }
    if (tooClose(card.title, usedTitles, 0.7)) { skipped++; continue; }
    if (tooClose(card.premise, usedPremises, 0.58)) { skipped++; continue; }
    db.prepare(`
      INSERT INTO naming_themes (id, genre, platform, title_style, status, score, created_at, last_used_at, data)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(card.id, card.genre || '', card.platform || '', card.titleStyle || '', card.status || 'fresh',
      card.score, card.createdAt, card.lastUsedAt || '', JSON.stringify(card));
    usedThemes.push(card.theme);
    usedTitles.push(card.title);
    usedPremises.push(card.premise);
    added.push(card);
  }
  trimThemePool();
  return { added, skipped };
}

function weightedTheme(list) {
  const weight = (c) => {
    const catchScore = typeof c.catchiness === 'number' ? c.catchiness : titleCatchinessScore(c.title, c.titleStyle);
    const vBonus = (Number(c.titleVersion) || 0) >= 2 ? 0.85 : 0;
    return Math.max(0.05, 0.25 + (Number(c.score) || 0.5) * 0.6 + catchScore * 0.8 + vBonus + (c.lastUsedAt ? 0 : 0.9));
  };
  const total = list.reduce((s, c) => s + weight(c), 0);
  let r = Math.random() * total;
  for (const c of list) {
    r -= weight(c);
    if (r <= 0) return c;
  }
  return list[list.length - 1];
}

/** 只读抽取；选中后由 markThemeCardsUsed 落使用记录。 */
export function pickThemeCards({ count = 3, genre = '', platform = '', titleStyle = 'hybrid', recent = [] } = {}) {
  purgeExpiredThemes();
  trimThemePool();
  const recentThemes = recent.map((r) => r.theme).filter(Boolean);
  const recentTitles = recent.map((r) => r.title).filter(Boolean);
  const recentPremises = recent.map((r) => r.premise).filter(Boolean);
  const all = listThemeCards().filter((c) => {
    if (genre && c.genre && c.genre !== genre) return false;
    if (genre && genreConflict(c, genre)) return false;
    if (platform && c.platform && c.platform !== platform) return false;
    if (titleStyle && c.titleStyle && c.titleStyle !== titleStyle) return false;
    if (tooClose(c.theme, recentThemes, 0.74)) return false;
    if (tooClose(c.title, recentTitles, 0.7)) return false;
    if (!titleReadable(c.title)) return false;
    if (tooClose(c.premise, recentPremises, 0.6)) return false;
    return true;
  });
  const fresh = all.filter((c) => !c.lastUsedAt);
  const used = all.filter((c) => c.lastUsedAt).sort((a, b) => String(a.lastUsedAt).localeCompare(String(b.lastUsedAt)));
  const ordered = [...fresh, ...used];
  const wishes = titleStyle === 'hybrid'
    ? Array.from({ length: count }, (_, i) => (i % 3 === 2 ? 'short' : 'long'))
    : [];
  const picked = [];
  const fits = (c) => !picked.some((p) =>
    tooClose(c.theme, [p.theme], 0.74)
    || tooClose(c.title, [p.title], 0.7)
    || tooClose(c.premise, [p.premise], 0.6));
  let available = ordered.filter(fits);
  while (available.length && picked.length < count) {
    const want = wishes[picked.length];
    const typed = want
      ? available.filter((c) => (want === 'long' ? c.title.length >= 10 : c.title.length <= 9))
      : [];
    const c = weightedTheme(typed.length ? typed : available);
    picked.push(c);
    available = available.filter((x) => x.id !== c.id && fits(x));
  }
  return picked;
}

export function markThemeCardsUsed(ids = []) {
  const now = nowISO();
  for (const id of [...new Set(ids)].filter(Boolean)) {
    const row = db.prepare('SELECT data FROM naming_themes WHERE id = ?').get(id);
    if (!row) continue;
    const card = JSON.parse(row.data);
    card.status = 'used';
    card.lastUsedAt = now;
    card.updatedAt = now;
    card.usage = (Number(card.usage) || 0) + 1;
    db.prepare('UPDATE naming_themes SET status = ?, last_used_at = ?, data = ? WHERE id = ?')
      .run('used', now, JSON.stringify(card), id);
  }
}

function buildRecipes(seeds, count) {
  if (seeds.length < 3) return [];
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = seeds[i % seeds.length];
    const b = seeds[(i + 1) % seeds.length];
    const c = seeds[(i + 2) % seeds.length];
    out.push({
      index: i + 1,
      seedIds: uniq([a.id, b.id, c.id]),
      parts: [
        { seedId: a.id, use: '意象', values: (a.motifs || []).slice(0, 2) },
        { seedId: b.id, use: '命名骨架', values: [b.shape].filter(Boolean) },
        { seedId: c.id, use: '语气', values: [c.tone].filter(Boolean) },
      ],
    });
  }
  return out;
}

function authError(e) {
  return /401|403|API key|api key|authentication|unauthorized|未配置|鉴权/i.test(String(e?.message || ''));
}

const newAudit = () => ({ raw: 0, shape: 0, genre: 0, theme: 0, title: 0, premise: 0, batch: 0 });

/** 模型候选被筛掉的原因汇总：既告诉用户“为什么只剩这几个”，也方便排查闸门是否过紧。 */
function rejectSummary(a) {
  if (!a || !a.raw) return '';
  const parts = [];
  if (a.shape) parts.push(`书名/设定不合风格 ${a.shape}`);
  if (a.genre) parts.push(`跑到其他题材 ${a.genre}`);
  if (a.theme) parts.push(`主题与已有卡过近 ${a.theme}`);
  if (a.title) parts.push(`书名与已有卡过近 ${a.title}`);
  if (a.premise) parts.push(`设定与已有卡过近 ${a.premise}`);
  if (a.batch) parts.push(`同批互相过近 ${a.batch}`);
  return parts.length ? `模型 ${a.raw} 个候选被筛掉：${parts.join('、')}` : '';
}


/** 新建长篇：mode=full 走“碎片组合 → 主题卡池 → 随机抽”；skipPool=true 跳过旧池直接 AI 现想；title/premise 只改单个字段。 */
export async function generateNamingCandidates({
  genre = '', platform = '', pov = '', style = [], count = 3, mode = 'full',
  current = {}, recent = [], titleStyle = 'hybrid', skipPool = false,
} = {}) {
  const namingStyle = titleStyleOf(titleStyle);
  const n = Math.max(1, Math.min(5, Number(count) || 3));
  const recentList = normalizeRecent(recent);
  if (mode === 'full') {
    return generateFullThemeCandidates({ n, namingStyle, genre, platform, pov, style, recentList, skipPool: !!skipPool });
  }
  return generateFieldCandidates({ n, namingStyle, genre, platform, pov, style, mode, current, recentList });
}

async function generateFieldCandidates({ n, namingStyle, genre, platform, pov, style, mode, current, recentList }) {
  const existing = listNamingItems();
  const existingTitles = existing.flatMap((c) => (c.examples || []).map((e) => e.title)).filter(Boolean);
  const existingPremises = existing.flatMap((c) => (c.examples || []).map((e) => e.premise)).filter(Boolean);
  const usedTitles = [...existingTitles, ...recentList.map((r) => r.title).filter(Boolean)];
  const usedPremises = [...existingPremises, ...recentList.map((r) => r.premise).filter(Boolean)];
  const accepted = [];
  const audit = newAudit();
  const accept = (item) => {
    audit.raw += 1;
    const cand = normalizeCandidate(item, { mode, current, genre, platform, titleStyle: namingStyle });
    if (!cand) { audit.shape += 1; return; }
    const genreCheck = mode === 'title'
      ? { title: cand.title, tags: cand.tags, reason: cand.reason || item?.reason }
      : mode === 'premise'
        ? { premise: cand.premise, tags: cand.tags, reason: cand.reason || item?.reason }
        : cand;
    if (genre && genreConflict(genreCheck, genre)) { audit.genre += 1; return; }
    if (mode !== 'premise' && tooClose(cand.title, usedTitles, 0.7)) { audit.title += 1; return; }
    if (mode !== 'title' && tooClose(cand.premise, usedPremises, 0.56)) { audit.premise += 1; return; }
    if (accepted.some((x) => (mode !== 'premise' && tooClose(x.title, [cand.title], 0.72))
      || (mode !== 'title' && tooClose(x.premise, [cand.premise], 0.6)))) { audit.batch += 1; return; }
    accepted.push(cand);
    usedTitles.push(cand.title);
    usedPremises.push(cand.premise);
  };

  let usage = null;
  let cost = 0;
  let warning = '';
  const deadline = Date.now() + NAMING_BUDGET_MS;
  const askCount = Math.min(6, Math.max(5, n + 2));
  const call = async (count = askCount, repair = '') => {
    const res = await chatJSON({
      messages: namingInstantMessages({
        genre, platform, pov, style, seeds: [],
        recent: recentList.slice(0, 12),
        mode, current, count, titleStyle: namingStyle, repair,
      }),
      role: 'theme', task: 'naming_instant',
      temperature: 0.82,
      maxTokens: NAMING_FIELD_TOKENS,
      timeoutMs: NAMING_CALL_TIMEOUT_MS,
      retries: 1,
      noFallback: true,
      deadline,
      ctx: {
        genre, platform, pov, mode, seeds: 0, count, current,
        titleStyle: namingStyle,
        usedTitles: usedTitles.slice(-30),
        extra: { seed: Date.now() },
      },
    });
    usage = {
      prompt: (usage?.prompt || 0) + (res.usage?.prompt || 0),
      completion: (usage?.completion || 0) + (res.usage?.completion || 0),
    };
    cost += res.cost || 0;
    return Array.isArray(res.data?.candidates) ? res.data.candidates
      : (Array.isArray(res.data?.items) ? res.data.items : []);
  };

  try {
    for (const item of await call()) {
      accept(item);
      if (accepted.length >= n) break;
    }
    if (accepted.length < n) {
      const missing = n - accepted.length;
      try {
        for (const item of await call(Math.min(6, missing + 2),
          `上一版只有 ${accepted.length} 个候选通过去重，还需要 ${missing} 个。已用书名：${usedTitles.slice(-12).join('、') || '（无）'}。`)) {
          accept(item);
          if (accepted.length >= n) break;
        }
      } catch (e) { warning = `二次补候选失败：${e.message}`; }
    }
  } catch (e) {
    if (authError(e)) {
      return {
        candidates: [], seeds: [], fallback: true, hardError: true, needsKey: true, audit,
        titleStyle: namingStyle,
        warning: '未配置可用的模型 API Key，无法进行 AI 起名。请在「模型设置」填写 Key，或切换到 Mock 演练模式。',
        usage: null, cost: 0, library: namingStats(),
      };
    }
    const fallback = fallbackCandidates([], n, { mode, current, genre, platform, titleStyle: namingStyle });
    return {
      candidates: fallback, seeds: [], fallback: true, titleStyle: namingStyle,
      warning: `模型调用失败，已用本地书名兜底：${e.message}`,
      audit, usage: null, cost: 0, library: namingStats(),
    };
  }

  if (!accepted.length) {
    const fallback = fallbackCandidates([], n, { mode, current, genre, platform, titleStyle: namingStyle });
    return {
      candidates: fallback, seeds: [], fallback: true, titleStyle: namingStyle,
      warning: `${rejectSummary(audit) || '模型没有返回候选'}；已用本地书名兜底`,
      audit, usage, cost, library: namingStats(),
    };
  }

  accepted.sort((a, b) => titleCatchinessScore(b.title, namingStyle) - titleCatchinessScore(a.title, namingStyle));
  return {
    candidates: accepted,
    seeds: [],
    fallback: false,
    titleStyle: namingStyle,
    warning: [
      accepted.length < n ? `只筛出 ${accepted.length} 个合格候选，可再换一批` : '',
      rejectSummary(audit),
      warning,
    ].filter(Boolean).join('；'),
    audit,
    usage,
    cost,
    library: namingStats(),
  };
}

async function generateFullThemeCandidates({ n, namingStyle, genre, platform, pov, style, recentList, skipPool = false }) {
  const existing = listNamingItems();
  const existingThemes = listThemeCards().map((c) => c.theme).filter(Boolean);
  const existingTitles = [
    ...existing.flatMap((c) => (c.examples || []).map((e) => e.title)),
    ...listThemeCards().map((c) => c.title),
  ].filter(Boolean);
  const existingPremises = listThemeCards().map((c) => c.premise).filter(Boolean);
  const usedThemes = [...existingThemes, ...recentList.map((r) => r.theme).filter(Boolean)];
  const usedTitles = [...existingTitles, ...recentList.map((r) => r.title).filter(Boolean)];
  const usedPremises = [...existingPremises, ...recentList.map((r) => r.premise).filter(Boolean)];

  const audit = newAudit();
  const poolArgs = { count: n, genre, platform, titleStyle: namingStyle, recent: recentList };
  let picked = skipPool ? [] : pickThemeCards(poolArgs);
  // 只有未用过的、且带新版质量标记（titleVersion >= 2）的旧池卡才直接免调用返回；旧版存货自动降权并触发新生成
  let freshPicked = skipPool ? 0 : picked.filter((c) => !c.lastUsedAt && (Number(c.titleVersion) || 0) >= 2).length;
  if (!skipPool && freshPicked >= n) {
    picked.sort((a, b) => titleCatchinessScore(b.title, namingStyle) - titleCatchinessScore(a.title, namingStyle));
    markThemeCardsUsed(picked.map((c) => c.id));
    return fullResult(picked, { n, namingStyle, usage: null, cost: 0, fromPool: true, warning: '', audit });
  }

  let usage = null;
  let cost = 0;
  let warning = '';
  let lastError = null;
  let generated = 0;
  const newlyAdded = [];
  let offGenre = 0;
  const offGenreLabels = new Set();
  const allSeeds = [];
  const deadline = Date.now() + NAMING_BUDGET_MS;
  for (let attempt = 0; attempt < 2 && (skipPool ? newlyAdded.length < n : freshPicked < n); attempt++) {
    if (Date.now() >= deadline) {
      warning = '本次生成超过总等待预算，已停止重试';
      break;
    }
    const seeds = sampleNamingCards({
      genre, platform, count: Math.min(6, Math.max(5, n + 2)),
      recentIds: recentList.map((r) => r.id),
      recentTitles: recentList.map((r) => r.title).filter(Boolean),
    });
    if (!seeds.length) throw new Error('命名基因库为空，请先运行种子迁移');
    allSeeds.push(...seeds);
    const askCount = Math.min(6, Math.max(5, n + 2));
    const recipes = buildRecipes(seeds, askCount);
    try {
      const res = await chatJSON({
        messages: namingInstantMessages({
          genre, platform, pov, style,
          seeds: safeSeeds(seeds),
          recipes,
          recent: recentList.slice(0, 12),
          mode: 'full',
          count: askCount,
          titleStyle: namingStyle,
          repair: warning
            ? `上一轮只有 ${picked.length} 张主题卡可用。${warning} 这次必须换新的碎片组合，不要复用被筛掉的主题、书名或设定。`
            : '',
        }),
        role: 'theme', task: 'naming_instant',
        temperature: 0.95,
        maxTokens: NAMING_FULL_TOKENS,
        timeoutMs: NAMING_CALL_TIMEOUT_MS,
        retries: 1,
        noFallback: true,
        deadline,
        ctx: {
          genre, platform, pov, mode: 'full', seeds: seeds.length, count: askCount,
          current: {}, titleStyle: namingStyle, recipes,
          usedTitles: usedTitles.slice(-30),
          extra: { seed: Date.now() + attempt },
        },
      });
      usage = {
        prompt: (usage?.prompt || 0) + (res.usage?.prompt || 0),
        completion: (usage?.completion || 0) + (res.usage?.completion || 0),
      };
      cost += res.cost || 0;
      const raw = Array.isArray(res.data?.candidates) ? res.data.candidates
        : (Array.isArray(res.data?.items) ? res.data.items : []);
      const batch = [];
      audit.raw += raw.length;
      for (let i = 0; i < raw.length; i++) {
        const card = normalizeThemeCard(raw[i], {
          genre, platform, titleStyle: namingStyle,
          seedIds: recipes[i]?.seedIds || [],
        });
        if (!card) { audit.shape += 1; continue; }
        const conflict = genre ? genreConflict(card, genre) : null;
        if (conflict) {
          offGenre++;
          audit.genre += 1;
          offGenreLabels.add(conflict.label || conflict.genre);
          continue;
        }
        if (tooClose(card.theme, usedThemes, 0.74)) { audit.theme += 1; continue; }
        if (tooClose(card.title, usedTitles, 0.7)) { audit.title += 1; continue; }
        if (tooClose(card.premise, usedPremises, 0.58)) { audit.premise += 1; continue; }
        if (batch.some((x) => tooClose(card.theme, [x.theme], 0.74)
          || tooClose(card.title, [x.title], 0.7)
          || tooClose(card.premise, [x.premise], 0.6))) { audit.batch += 1; continue; }
        batch.push(card);
        usedThemes.push(card.theme);
        usedTitles.push(card.title);
        usedPremises.push(card.premise);
      }
      if (batch.length) {
        const added = addThemeCards(batch);
        generated += added.added.length;
        newlyAdded.push(...added.added);
        if (!added.added.length) warning = '模型候选与主题池过近，已全部丢弃';
      } else {
        warning = offGenre
          ? `模型有 ${offGenre} 个候选跑到了其他题材（${[...offGenreLabels].join('/')}），已丢弃`
          : rejectSummary(audit) || '模型没有返回候选';
      }
    } catch (e) {
      lastError = e;
      warning = `第 ${attempt + 1} 次生成失败：${e.message}`;
      if (authError(e)) break;
      if (e.budgetExceeded || Date.now() >= deadline) break;
    }
    picked = pickThemeCards(poolArgs);
    freshPicked = picked.filter((c) => !c.lastUsedAt && (Number(c.titleVersion) || 0) >= 2).length;
  }

  // 本轮有新生成卡时，按朗朗上口评分优先展示本轮新卡，不够再用池里补位
  const sortedNew = [...newlyAdded].sort((a, b) => titleCatchinessScore(b.title, namingStyle) - titleCatchinessScore(a.title, namingStyle));
  if (sortedNew.length >= n) {
    picked = sortedNew.slice(0, n);
  } else {
    const poolRest = pickThemeCards(poolArgs).filter((c) => !sortedNew.some((x) => x.id === c.id));
    picked = [...sortedNew, ...poolRest].slice(0, n);
  }
  if (picked.length) {
    markThemeCardsUsed(picked.map((c) => c.id));
    const genes = picked.map((c) => c.gene).filter(Boolean).slice(0, 2);
    if (genes.length) {
      addNamingItems(genes, { skipTrim: true });
      trimNamingPool();
    }
    const seedIds = uniq([...picked.flatMap((c) => c.seedIds || []), ...allSeeds.map((s) => s.id)]);
    touchNaming(seedIds);
    return fullResult(picked, {
      n, namingStyle, usage, cost, fromPool: generated === 0, audit,
      warning: [
        picked.length < n ? `主题池只抽出 ${picked.length} 张，可再换一批` : '',
        generated ? '' : '本次没有新增主题卡，返回的是池中未用过的卡',
        warning,
      ].filter(Boolean).join('；'),
    });
  }

  return {
    candidates: [], seeds: safeSeeds(allSeeds), fallback: true, hardError: true,
    needsKey: authError(lastError), titleStyle: namingStyle, audit,
    warning: authError(lastError)
      ? '未配置可用的模型 API Key，无法生成主题卡。请在「模型设置」填写 Key，或切换到 Mock 演练模式；本次没有用本地旧主题冒充。'
      : `没有生成可用主题卡：${warning || lastError?.message || '模型没有返回合格候选'}`,
    usage, cost, library: namingStats(),
  };
}

function fullResult(candidates, { n, namingStyle, usage, cost, fromPool = false, warning = '', audit = null }) {
  const hasLong = candidates.some((c) => c.title.length >= 10);
  const hasShort = candidates.some((c) => c.title.length <= 9);
  const hybridMix = namingStyle !== 'hybrid' || candidates.length < 2 || (hasLong && hasShort);
  const reused = candidates.filter((c) => c.lastUsedAt).length;
  return {
    candidates,
    seeds: [],
    fallback: false,
    fromPool,
    titleStyle: namingStyle,
    warning: [
      candidates.length < n ? `只抽出 ${candidates.length} 个合格候选，可再换一批` : '',
      reused ? `主题池新卡不足，其中 ${reused} 张为复用旧主题` : '',
      !hybridMix ? '混合档没凑齐「短剧长名 + 古典短名」的搭配，可再换一批' : '',
      warning,
    ].filter(Boolean).join('；'),
    audit,
    usage,
    cost,
    library: namingStats(),
  };
}

/** P1：手动榜单 → 提取命名模式 → 生成新示例 → 入库。只把公开书名当一次性分析输入。 */
export async function extractTrendGenes({ text, platform = '', label = '' } = {}) {
  const parsed = parseRanking(text, { platformHint: platform });
  if (!parsed.items.length) throw new Error(parsed.warnings?.[0] || '没有解析到榜单条目');
  const items = parsed.items.slice(0, 60).map((x) => ({
    title: x.title, genre: x.genre || '', tags: x.tags || [],
  }));
  const res = await chatJSON({
    messages: namingTrendMessages({
      items, platform: parsed.platform || platform, label, count: 12,
    }),
    role: 'theme', task: 'naming_trend',
    temperature: 0.85,
    ctx: { items: items.length, platform: parsed.platform || platform },
  });
  const rawGenes = Array.isArray(res.data?.genes) ? res.data.genes
    : (Array.isArray(res.data?.patterns) ? res.data.patterns : []);
  const sourceTitles = items.map((x) => x.title);
  const existing = listNamingItems();
  const existingTitles = existing.flatMap((c) => (c.examples || []).map((e) => e.title)).filter(Boolean);
  const existingPremises = existing.flatMap((c) => (c.examples || []).map((e) => e.premise)).filter(Boolean);
  const prepared = [];
  let skipped = 0;
  for (const raw of rawGenes) {
    const card = normalizeCard({
      ...raw,
      source: 'trend',
      kind: raw.kind || 'gene',
      score: Math.max(0.6, Math.min(0.9, Number(raw.score) || 0.66)),
      ttlDays: 90,
    });
    if (!card) { skipped++; continue; }
    const examples = (card.examples || []).filter((ex) =>
      !tooClose(ex.title, [...sourceTitles, ...existingTitles], 0.72)
      && !tooClose(ex.premise, existingPremises, 0.56));
    if (!examples.length) { skipped++; continue; }
    card.examples = examples.slice(0, 3);
    prepared.push(card);
  }
  const added = addNamingItems(prepared);
  return {
    added: added.added.length,
    skipped: skipped + added.skipped,
    total: added.counts.total,
    max: NAMING_MAX,
    parsed: {
      total: parsed.items.length,
      platform: parsed.platform || platform || '',
      warnings: parsed.warnings || [],
    },
    genes: added.added.slice(0, 6).map((c) => ({
      shape: c.shape, motifs: c.motifs, conflict: c.conflict, tone: c.tone,
      examples: c.examples, tags: c.tags,
    })),
    usage: res.usage,
    cost: res.cost || 0,
  };
}
