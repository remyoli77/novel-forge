/**
 * 命名基因库（P0/P1）
 * - 活跃库上限 500 张卡；不按题材/平台做死桶，用多标签亲和度加权。
 * - 卡里存"命名骨架/意象/冲突引擎/语气/示例"，抽题时由模型语义合成，不做字符串拼接。
 * - 趋势包只提取模式，不落源书名；生成候选做相似度门禁，避免照抄。
 */
import { db } from './store.mjs';
import { uid, nowISO, shortHash } from './util.mjs';
import { THEME_POOL, titleCandidates } from '../web/js/themes.js';
import { parseRanking } from './ranking.mjs';
import { chatJSON } from './llm.mjs';
import { namingInstantMessages, namingTrendMessages } from './prompts.mjs';

export const NAMING_MAX = 500;
const CLASSIC_MIN = 100;
const SOURCES = new Set(['classic', 'llm', 'trend', 'material', 'import']);
const KINDS = new Set(['theme', 'gene', 'hybrid']);
const TITLE_STYLES = new Set(['classic', 'hybrid', 'shortdrama']);
const TITLE_RANGE = {
  classic: [4, 12],
  hybrid: [4, 24],
  shortdrama: [10, 24],
};

const titleStyleOf = (value) => (TITLE_STYLES.has(value) ? value : 'hybrid');
const titleFitsStyle = (title, titleStyle) => {
  const [min, max] = TITLE_RANGE[titleStyleOf(titleStyle)];
  return title.length >= min && title.length <= max;
};

const clean = (s, max = 160) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);
const arr = (v, max = 6) => (Array.isArray(v) ? v : []).map((x) => clean(x, 24)).filter(Boolean).slice(0, max);
const uniq = (list) => [...new Set(list)];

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
 * 打散采样：题材/平台只做加权，不做硬过滤；最近用过的降权。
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
  // 题材是上游：先保证至少一张同题材卡，再用加权/跨题材补足。
  if (genre) {
    const genrePool = pool.filter((x) => (x.card.affinity?.genres || []).includes(genre));
    if (genrePool.length) {
      const first = weightedPick(genrePool);
      if (first) {
        const idx = pool.findIndex((x) => x.card.id === first.id);
        if (idx >= 0) pool.splice(idx, 1);
        picked.push(first);
      }
    }
  }
  for (let i = picked.length; i < count && pool.length; i++) {
    let chosen = null;
    for (let attempt = 0; attempt < 24 && pool.length; attempt++) {
      const cand = weightedPick(pool);
      if (!cand) break;
      const conflictText = `${cand.conflict || ''} ${cand.shape || ''}`;
      const similar = picked.some((p) => tooClose(conflictText, [`${p.conflict || ''} ${p.shape || ''}`], 0.78));
      if (similar) continue;
      chosen = cand;
      break;
    }
    if (!chosen && pool.length) chosen = weightedPick(pool);
    if (chosen) picked.push(chosen);
  }
  return picked;
}

function safeSeeds(cards) {
  return cards.map((c) => ({
    id: c.id,
    theme: c.theme || '',
    shape: c.shape || '',
    motifs: c.motifs || [],
    conflict: c.conflict || '',
    tone: c.tone || '',
    kind: c.kind || 'gene',
  }));
}

function normalizeCandidate(raw, { mode, current, genre, platform, titleStyle = 'hybrid' }) {
  const title = clean(raw.title, 30).replace(/[《》「」『』"'“”]/g, '');
  const premise = clean(raw.premise, 100);
  const theme = clean(raw.theme || current.theme, 80);
  const finalTitle = mode === 'premise' ? clean(current.title, 30) : title;
  const finalPremise = mode === 'title' ? clean(current.premise, 100) : premise;
  if (mode !== 'premise' && !titleFitsStyle(finalTitle, titleStyle)) return null;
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
    if (typeof r === 'string') return { id: '', title: clean(r, 30), premise: '' };
    return {
      id: clean(r?.id, 40),
      title: clean(r?.title, 30),
      premise: clean(r?.premise, 100),
    };
  }).filter((r) => r.id || r.title || r.premise);
}

/** 新建长篇：抽 3 个候选；mode=full/title/premise。 */
export async function generateNamingCandidates({
  genre = '', platform = '', pov = '', style = [], count = 3, mode = 'full',
  current = {}, recent = [], titleStyle = 'hybrid',
} = {}) {
  const namingStyle = titleStyleOf(titleStyle);
  const n = Math.max(1, Math.min(5, Number(count) || 3));
  const askCount = Math.min(8, n + 4);
  const recentList = normalizeRecent(recent);
  const seeds = sampleNamingCards({
    genre, platform, count: Math.min(6, askCount),
    recentIds: recentList.map((r) => r.id),
    recentTitles: recentList.map((r) => r.title).filter(Boolean),
  });
  if (!seeds.length) throw new Error('命名基因库为空，请先运行种子迁移');

  const existing = listNamingItems();
  const existingTitles = existing.flatMap((c) => (c.examples || []).map((e) => e.title)).filter(Boolean);
  const existingPremises = existing.flatMap((c) => (c.examples || []).map((e) => e.premise)).filter(Boolean);
  const recentTitles = recentList.map((r) => r.title).filter(Boolean);
  const recentPremises = recentList.map((r) => r.premise).filter(Boolean);
  const seedThemes = seeds.map((s) => s.theme).filter(Boolean);

  let res;
  let usage = null;
  let cost = 0;
  try {
    res = await chatJSON({
      messages: namingInstantMessages({
        genre, platform, pov, style,
        seeds: safeSeeds(seeds),
        recent: recentList.slice(0, 12),
        mode,
        current,
        count: askCount,
        titleStyle: namingStyle,
      }),
      role: 'theme', task: 'naming_instant',
      temperature: mode === 'full' ? 0.95 : 0.82,
      ctx: {
        genre, platform, pov, mode, seeds: seeds.length, count: askCount, current,
        titleStyle: namingStyle,
        usedTitles: [...existingTitles, ...recentTitles].slice(-30),
        extra: { seed: Date.now() },
      },
    });
    usage = res.usage;
    cost = res.cost || 0;
  } catch (e) {
    const fallback = fallbackCandidates(seeds, n, { mode, current, genre, platform, titleStyle: namingStyle });
    if (fallback.length) {
      touchNaming(seeds.map((s) => s.id));
      return {
        candidates: fallback, seeds: safeSeeds(seeds), fallback: true, titleStyle: namingStyle,
        warning: `模型调用失败，已用本地基因卡兜底：${e.message}`,
        usage: null, cost: 0, library: namingStats(),
      };
    }
    throw e;
  }

  const accepted = [];
  const usedTitles = [...existingTitles, ...recentTitles];
  const usedPremises = [...existingPremises, ...recentPremises];
  const accept = (item) => {
    const cand = normalizeCandidate(item, { mode, current, genre, platform, titleStyle: namingStyle });
    if (!cand) return;
    if (mode !== 'premise' && tooClose(cand.title, usedTitles, 0.7)) return;
    if (mode !== 'title' && tooClose(cand.premise, usedPremises, 0.56)) return;
    if (mode === 'full' && cand.theme && tooClose(cand.theme, seedThemes, 0.9)) return;
    if (accepted.some((x) => (mode !== 'premise' && tooClose(x.title, [cand.title], 0.72))
      || (mode !== 'title' && tooClose(x.premise, [cand.premise], 0.6)))) return;
    accepted.push(cand);
    usedTitles.push(cand.title);
    usedPremises.push(cand.premise);
  };
  const firstRaw = Array.isArray(res.data?.candidates) ? res.data.candidates
    : (Array.isArray(res.data?.items) ? res.data.items : []);
  for (const item of firstRaw) {
    accept(item);
    if (accepted.length >= n) break;
  }

  let retryWarning = '';
  if (accepted.length < n) {
    const missing = n - accepted.length;
    try {
      const retry = await chatJSON({
        messages: namingInstantMessages({
          genre, platform, pov, style,
          seeds: safeSeeds(seeds),
          recent: recentList.slice(0, 12),
          mode,
          current,
          count: Math.min(8, missing + 3),
          titleStyle: namingStyle,
          repair: `上一版只有 ${accepted.length} 个候选通过去重，还需要 ${missing} 个。已拒绝/已用书名：${usedTitles.slice(-12).join('、') || '（无）'}。`,
        }),
        role: 'theme', task: 'naming_instant',
        temperature: mode === 'full' ? 0.95 : 0.82,
        ctx: {
          genre, platform, pov, mode, seeds: seeds.length, count: missing + 3, current,
          titleStyle: namingStyle,
          usedTitles: usedTitles.slice(-30),
          extra: { seed: Date.now() + 1 },
        },
      });
      usage = {
        prompt: (usage?.prompt || 0) + (retry.usage?.prompt || 0),
        completion: (usage?.completion || 0) + (retry.usage?.completion || 0),
      };
      cost += retry.cost || 0;
      const retryRaw = Array.isArray(retry.data?.candidates) ? retry.data.candidates
        : (Array.isArray(retry.data?.items) ? retry.data.items : []);
      for (const item of retryRaw) {
        accept(item);
        if (accepted.length >= n) break;
      }
    } catch (e) {
      retryWarning = `二次补候选失败：${e.message}`;
    }
  }

  if (!accepted.length) {
    const fallback = fallbackCandidates(seeds, n, { mode, current, genre, platform, titleStyle: namingStyle });
    touchNaming(seeds.map((s) => s.id));
    return {
      candidates: fallback, seeds: safeSeeds(seeds), fallback: true, titleStyle: namingStyle,
      warning: '模型返回的候选都与已有库/最近使用过近，已用本地基因卡兜底',
      usage, cost, library: namingStats(),
    };
  }

  // 每次调用可把候选里的抽象基因写回候选库；只收前两张，后台淘汰兜底。
  // 只有完整候选才写回抽象基因；只换书名/设定不重复写库。
  const genes = mode === 'full' ? accepted.map((c) => c.gene).filter(Boolean).slice(0, 2) : [];
  if (genes.length) {
    addNamingItems(genes, { skipTrim: true });
    trimNamingPool();
  }
  touchNaming(seeds.map((s) => s.id));

  const hasLong = accepted.some((c) => c.title.length >= 10);
  const hasShort = accepted.some((c) => c.title.length <= 9);
  const hybridMix = namingStyle !== 'hybrid' || mode !== 'full' || accepted.length < 2 || (hasLong && hasShort);

  return {
    candidates: accepted,
    seeds: safeSeeds(seeds),
    fallback: false,
    titleStyle: namingStyle,
    warning: [
      accepted.length < n ? `只筛出 ${accepted.length} 个合格候选，可再换一批` : '',
      !hybridMix ? '混合档没凑齐「短剧长名 + 古典短名」的搭配，可再换一批' : '',
      retryWarning,
    ].filter(Boolean).join('；'),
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
