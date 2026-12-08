/**
 * 全书文体统计（stylestat）
 * 纯本地统计，不调用模型。统计归代码，裁定归模型/人。
 *
 * 用途：单章审校看不出“全书越来越像 AI”，只有跨章频率能暴露。
 * 指标：固定句式模式、高频短语、跨章逐字重复句、章末短句占比、开篇时间词率、标题格式。
 */

const MIN_CHAPTERS = 5;
const PHRASE_WINDOW = 20;
const SHORT_ENDING_RUNES = 30;

const PATTERN_DEFS = [
  { name: '矫正句「不是…而是」', re: /不是[^。！？\n]{1,24}?[，、]?(?:而)?是/g },
  { name: '计时量词「X息/X瞬」', re: /[一两二三四五六七八九十几数半][息瞬]/g },
  { name: '明喻「仿佛/如同/宛如」', re: /仿佛|如同|宛如|犹如/g },
  { name: '沉默节拍「沉默了/没有说话」', re: /沉默了|没有说话|没有回头|沉默片刻|沉默良久/g },
  { name: '神态模板「眼中闪过/嘴角勾起」', re: /眼[中底]闪过|目光一凝|瞳孔一缩|眼眶微红|嘴角[微轻一]?[勾扬翘]|咬了咬唇|不可置信/g },
  { name: '躯体反应「心头一紧/倒吸凉气」', re: /心头一[紧沉颤]|身子一[颤震僵]|倒吸(?:了)?一口凉气/g },
  { name: '思维标记「心想/意识到/感到」', re: /心想|意识到|感到|觉得/g },
  { name: '抽象套话「一种说不出的」', re: /一种说不出的|说不清[的道]|的意义在于|真正的[^。！？\n]{1,10}是/g },
];

const SENTENCE_SPLIT = /[。！？\n]+/;
const OPENING_TIME_RE = /夜|清晨|黎明|天亮|醒来|晨光|一整夜/;
const TITLE_PREFIX_RE = /^#{0,6}\s*第\s*[零〇一二三四五六七八九十百千万两\d]+\s*章/;

const CJK_ONLY = /^[\u4e00-\u9fff]+$/;
const EDGE_STOP = '的了着是在和与就也都还又把被他她它我你这那';

const round1 = (n) => Math.round(n * 10) / 10;

function cjkLen(text = '') {
  let n = 0;
  for (const ch of String(text)) if (ch >= '\u4e00' && ch <= '\u9fff') n += 1;
  return n;
}

function splitSentences(text = '') {
  return String(text).split(SENTENCE_SPLIT).map((s) => s.trim()).filter(Boolean);
}

function validGram(gram) {
  for (const ch of gram) if (ch < '\u4e00' || ch > '\u9fff') return false;
  if (EDGE_STOP.includes(gram[0]) || EDGE_STOP.includes(gram[gram.length - 1])) return false;
  return true;
}

function stopwordBigrams(stopwords = []) {
  const out = [];
  for (const w of stopwords) {
    const chars = [...String(w || '').trim()];
    if (chars.length < 2) continue;
    for (let i = 0; i + 2 <= chars.length; i++) out.push(chars.slice(i, i + 2).join(''));
  }
  return out;
}

function minePhrases(chapters, stopwords = []) {
  const window = chapters.slice(Math.max(0, chapters.length - PHRASE_WINDOW));
  const text = window.join('\n');
  const chars = [...text];
  const threshold = Math.max(8, Math.floor(window.length / 2));
  const counts = new Map();
  for (let size = 3; size <= 6; size++) {
    for (let i = 0; i + size <= chars.length; i++) {
      const gram = chars.slice(i, i + size).join('');
      if (!validGram(gram)) continue;
      counts.set(gram, (counts.get(gram) || 0) + 1);
    }
  }
  const stops = stopwordBigrams(stopwords);
  const cands = [...counts.entries()]
    .filter(([g, c]) => c >= threshold && !stops.some((s) => g.includes(s)))
    .map(([text2, count]) => ({ text: text2, count }))
    .sort((a, b) => (b.count - a.count) || (b.text.length - a.text.length) || a.text.localeCompare(b.text));
  const out = [];
  for (const c of cands) {
    if (out.length >= 8) break;
    if (out.some((p) => p.text.includes(c.text) || c.text.includes(p.text))) continue;
    out.push(c);
  }
  return out;
}

function repeatedSentences(chapters) {
  const map = new Map(); // sentence -> {chapters:Set, count}
  chapters.forEach((text, idx) => {
    for (const s of splitSentences(text)) {
      if (cjkLen(s) < 8) continue;
      const hit = map.get(s) || { chapters: new Set(), count: 0 };
      hit.chapters.add(idx);
      hit.count += 1;
      map.set(s, hit);
    }
  });
  return [...map.entries()]
    .filter(([, v]) => v.chapters.size >= 2)
    .map(([text, v]) => ({ text: text.slice(0, 80), chapters: v.chapters.size, count: v.count }))
    .sort((a, b) => b.chapters - a.chapters || b.count - a.count)
    .slice(0, 10);
}

function endingShape(chapters) {
  const lengths = [];
  let short = 0;
  for (const text of chapters) {
    const paras = String(text).split(/\n+/).map((p) => p.trim()).filter(Boolean);
    if (!paras.length) continue;
    const last = paras[paras.length - 1];
    const n = cjkLen(last);
    lengths.push(n);
    if (n <= SHORT_ENDING_RUNES) short += 1;
  }
  if (!lengths.length) return { shortRatio: 0, medianRunes: 0, chapters: 0 };
  const sorted = [...lengths].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  return {
    shortRatio: Math.round((short / lengths.length) * 100) / 100,
    medianRunes: median,
    chapters: lengths.length,
  };
}

function openingTimeRate(chapters) {
  let hit = 0; let total = 0;
  for (const text of chapters) {
    const first = String(text).split(/\n+/).map((p) => p.trim()).filter(Boolean)[0] || '';
    if (!first) continue;
    total += 1;
    if (OPENING_TIME_RE.test(first.slice(0, 40))) hit += 1;
  }
  return total ? Math.round((hit / total) * 100) / 100 : 0;
}

function titleFormats(titles = []) {
  let withPrefix = 0; let without = 0;
  for (const raw of titles) {
    const t = String(raw || '').split('\n')[0].trim();
    if (!t) continue;
    if (TITLE_PREFIX_RE.test(t)) withPrefix += 1;
    else without += 1;
  }
  return { withPrefix, withoutPrefix: without, mixed: withPrefix > 0 && without > 0 };
}

/**
 * @param {{chapters: string[], titles?: string[], stopwords?: string[]}} input
 * @returns {null | object}
 */
export function computeStyleStats({ chapters = [], titles = [], stopwords = [] } = {}) {
  const texts = (Array.isArray(chapters) ? chapters : []).filter((t) => String(t || '').trim());
  if (texts.length < MIN_CHAPTERS) return null;
  const all = texts.join('\n');
  const patterns = [];
  for (const def of PATTERN_DEFS) {
    const total = (all.match(def.re) || []).length;
    if (!total) continue;
    patterns.push({ name: def.name, total, perChapter: round1(total / texts.length) });
  }
  patterns.sort((a, b) => b.perChapter - a.perChapter);
  return {
    chapters: texts.length,
    patterns,
    topPhrases: minePhrases(texts, stopwords),
    repeatedSentences: repeatedSentences(texts),
    ending: endingShape(texts),
    openingTimeRate: openingTimeRate(texts),
    titleFormats: titleFormats(titles),
    computedAt: new Date().toISOString(),
  };
}

/** 把统计结果压成提示词块；没有统计时返回空串。 */
export function styleStatsBlock(stats) {
  if (!stats) return '';
  const parts = [];
  if (stats.patterns?.length) {
    parts.push('固定句式（全书合计 / 章均）：' + stats.patterns.slice(0, 6)
      .map((p) => `${p.name} ${p.total} 次 / ${p.perChapter}`).join('；'));
  }
  if (stats.topPhrases?.length) {
    parts.push('近期高频短语：' + stats.topPhrases.slice(0, 8).map((p) => `${p.text}(${p.count})`).join('、'));
  }
  if (stats.repeatedSentences?.length) {
    parts.push('跨章逐字重复句：' + stats.repeatedSentences.slice(0, 5).map((s) => `「${s.text}」出现在 ${s.chapters} 章`).join('；'));
  }
  if (stats.ending) {
    parts.push(`章末短句收尾占比 ${Math.round(stats.ending.shortRatio * 100)}%（中位 ${stats.ending.medianRunes} 字）`);
  }
  if (typeof stats.openingTimeRate === 'number') {
    parts.push(`开篇时间词率 ${Math.round(stats.openingTimeRate * 100)}%`);
  }
  if (stats.titleFormats?.mixed) {
    parts.push(`标题格式混用：带「第N章」${stats.titleFormats.withPrefix} 章、不带 ${stats.titleFormats.withoutPrefix} 章`);
  }
  if (!parts.length) return '';
  return `【全书文体统计（确定性事实，不是评分）】\n${parts.join('\n')}\n这些数字异常不代表必须改，但同一模式章均过高、章末形态同构、长句跨章复读时应当换写法。`;
}

/** 单章与全书基线的偏离，用于确定性审校规则。 */
export function styleDeviations(stats, chapterText = '') {
  const issues = [];
  if (!stats) return issues;
  const text = String(chapterText || '');
  if (!text.trim()) return issues;
  for (const p of stats.patterns || []) {
    const def = PATTERN_DEFS.find((d) => d.name === p.name);
    if (!def) continue;
    const local = (text.match(def.re) || []).length;
    // 章内明显高于全书基线：至少 3 次，且达到章均的 2.5 倍。
    if (local >= 3 && local >= p.perChapter * 2.5) {
      issues.push({
        rule: 'ai_tone', type: 'pattern_spike', severity: 'medium',
        detail: `本章「${p.name}」出现 ${local} 次，全书章均 ${p.perChapter} 次，明显高于基线`,
      });
    }
  }
  const localEnding = endingShape([text]);
  if (stats.ending?.shortRatio >= 0.8 && localEnding.chapters && localEnding.shortRatio === 1) {
    issues.push({
      rule: 'ending_shape', type: 'ending_repeat', severity: 'low',
      detail: `全书章末短句收尾占比 ${Math.round(stats.ending.shortRatio * 100)}%，本章仍是短句收尾`,
    });
  }
  return issues;
}
