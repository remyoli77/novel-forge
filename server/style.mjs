/**
 * 文风指纹与 AI 腔检测。
 * 全部是本地统计，不调用模型；用于提示词约束、确定性检查和评估。
 */
import { sentences, paragraphs, countWords } from './util.mjs';

const CJK = /[\u3400-\u9fff]/g;
const cjkLen = (s = '') => (s.match(CJK) || []).length;

export const AI_CLICHE_WORDS = [
  '仿佛', '犹如', '宛如', '一丝', '微微', '轻轻', '淡淡', '似乎', '不由得', '不禁', '忍不住',
  '眼中闪过', '心中涌起', '五味杂陈', '说不出话', '空气凝固', '深吸一口气', '沉默片刻', '沉默良久',
  '指尖泛白', '嘴角勾起', '意味深长', '不易察觉', '无声地', '缓缓', '终于', '忽然间', '刹那间',
];

export const AI_CLICHE_PATTERNS = [
  { name: '不是X而是Y', re: /不是[^。！？\n]{1,24}而是/g },
  { name: '那一刻…意识到', re: /那一刻[^。！？\n]{0,16}(意识到|明白|懂了|才知道)/g },
  { name: '虽然…但是…', re: /虽然[^。！？\n]{1,30}但是/g },
  { name: '与此同时', re: /与此同时/g },
];

export function analyzeText(text = '') {
  const sents = sentences(text);
  const paras = paragraphs(text);
  const lens = sents.map((s) => cjkLen(s)).filter((n) => n > 0);
  const totalChars = countWords(text);
  const avgSentence = lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 0;
  const variance = lens.length
    ? lens.reduce((a, b) => a + Math.pow(b - avgSentence, 2), 0) / lens.length
    : 0;
  const sentenceSd = Math.sqrt(variance);
  const shortRatio = lens.length ? lens.filter((n) => n <= 10).length / lens.length : 0;

  const dialogueChars = (text.match(/“[^”]{1,400}”|"[^"]{1,400}"/g) || []).reduce((a, s) => a + s.length, 0);
  const dialogueRatio = text.length ? dialogueChars / text.length : 0;

  const commas = (text.match(/[，,]/g) || []).length;
  const periods = (text.match(/[。！？!?]/g) || []).length;
  const commaRatio = periods ? commas / periods : 0;

  const paragraphAvg = paras.length ? text.length / paras.length : 0;

  const adverbWords = ['非常', '十分', '极其', '格外', '略微', '稍稍', '更加', '越发', '十分地', '真的'];
  const adverbHits = adverbWords.reduce((a, w) => a + (text.split(w).length - 1), 0);
  const adverbRatio = totalChars ? (adverbHits / totalChars) * 1000 : 0;

  const clicheHits = [];
  for (const w of AI_CLICHE_WORDS) {
    const n = text.split(w).length - 1;
    if (n > 0) clicheHits.push({ word: w, count: n });
  }
  for (const p of AI_CLICHE_PATTERNS) {
    const matches = text.match(p.re) || [];
    if (matches.length) clicheHits.push({ word: p.name, count: matches.length });
  }
  clicheHits.sort((a, b) => b.count - a.count);
  const clicheTotal = clicheHits.reduce((a, b) => a + b.count, 0);
  const clichePer1000 = totalChars ? (clicheTotal / totalChars) * 1000 : 0;

  const directEmotion = ['感到', '意识到', '心中', '内心', '情绪', '复杂', '难过', '愤怒', '恐惧', '喜悦'];
  const emotionTotal = directEmotion.reduce((a, w) => a + (text.split(w).length - 1), 0);

  return {
    chars: totalChars,
    sentences: sents.length,
    paragraphs: paras.length,
    avgSentence: round(avgSentence),
    sentenceSd: round(sentenceSd),
    shortRatio: round(shortRatio),
    dialogueRatio: round(dialogueRatio),
    commaRatio: round(commaRatio),
    paragraphAvg: round(paragraphAvg),
    adverbRatio: round(adverbRatio),
    clicheTotal,
    clichePer1000: round(clichePer1000),
    clicheHits: clicheHits.slice(0, 12),
    emotionTotal,
  };
}

function round(n, d = 2) {
  const p = Math.pow(10, d);
  return Math.round((n || 0) * p) / p;
}

export function buildProfile(metrics, { source = 'chapter' } = {}) {
  return {
    source,
    chars: metrics.chars,
    avgSentence: metrics.avgSentence,
    sentenceSd: metrics.sentenceSd,
    shortRatio: metrics.shortRatio,
    dialogueRatio: metrics.dialogueRatio,
    commaRatio: metrics.commaRatio,
    paragraphAvg: metrics.paragraphAvg,
    adverbRatio: metrics.adverbRatio,
    createdAt: new Date().toISOString(),
  };
}

export function compareStyle(metrics, profile) {
  if (!profile) return [];
  const out = [];
  const near = (a, b, tol) => b > 0 && Math.abs(a - b) / b > tol;
  if (near(metrics.avgSentence, profile.avgSentence, 0.25)) {
    out.push(`平均句长 ${metrics.avgSentence}，指纹 ${profile.avgSentence}（偏差 >25%）`);
  }
  if (Math.abs(metrics.shortRatio - profile.shortRatio) > 0.1) {
    out.push(`短句比例 ${Math.round(metrics.shortRatio * 100)}%，指纹 ${Math.round(profile.shortRatio * 100)}%`);
  }
  if (Math.abs(metrics.dialogueRatio - profile.dialogueRatio) > 0.12) {
    out.push(`对话占比 ${Math.round(metrics.dialogueRatio * 100)}%，指纹 ${Math.round(profile.dialogueRatio * 100)}%`);
  }
  if (Math.abs(metrics.commaRatio - profile.commaRatio) > 0.5) {
    out.push(`逗号/句号比 ${metrics.commaRatio}，指纹 ${profile.commaRatio}`);
  }
  if (near(metrics.paragraphAvg, profile.paragraphAvg, 0.35)) {
    out.push(`平均段长 ${metrics.paragraphAvg} 字，指纹 ${profile.paragraphAvg}`);
  }
  if (profile.adverbRatio > 0 && metrics.adverbRatio > profile.adverbRatio * 1.6 + 1) {
    out.push(`副词密度 ${metrics.adverbRatio}/千字，指纹 ${profile.adverbRatio}/千字`);
  }
  return out;
}

/* ---------------- 文风同质化护栏 ---------------- */

const SIM_DIMS = [
  ['avgSentence', 0.18], ['sentenceSd', 0.25], ['shortRatio', 0.35],
  ['dialogueRatio', 0.35], ['commaRatio', 0.3], ['paragraphAvg', 0.3],
];

/** 两稿文风相似度 0–1：维度差异越小越像；用于发现"一个腔调" */
export function styleSimilarity(a = {}, b = {}) {
  let total = 0;
  let close = 0;
  for (const [key, tol] of SIM_DIMS) {
    const x = Number(a[key]);
    const y = Number(b[key]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    total += 1;
    const base = Math.max(Math.abs(x), Math.abs(y), 1e-6);
    const diff = Math.abs(x - y) / base;
    close += Math.max(0, 1 - diff / (tol * 2));
  }
  return total ? Math.round((close / total) * 100) / 100 : 0;
}

/**
 * 多稿同质化检查：两两相似度 ≥ threshold 视为"同一腔调"。
 * 返回最不相似的一对作为"建议优先"，并给出可执行建议。
 */
export function styleVarianceReport(drafts = [], { threshold = 0.82 } = {}) {
  const items = drafts.map((d) => ({ index: d.index, style: d.style || analyzeText(d.text || '') }));
  const pairs = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      pairs.push({
        a: items[i].index, b: items[j].index,
        similarity: styleSimilarity(items[i].style, items[j].style),
      });
    }
  }
  pairs.sort((x, y) => x.similarity - y.similarity);
  const homogeneous = pairs.length > 0 && pairs.every((p) => p.similarity >= threshold);
  const dims = (s) => ({ avgSentence: s.avgSentence, sentenceSd: s.sentenceSd, shortRatio: s.shortRatio, dialogueRatio: s.dialogueRatio });
  return {
    drafts: items.length,
    threshold,
    pairs,
    homogeneous,
    mostDistinct: pairs[0] || null,
    styles: items.map((x) => ({ index: x.index, ...dims(x.style) })),
    advice: homogeneous
      ? '几稿文风过于接近（同一腔调）：建议在提示词里明确区分开场方式、叙述距离与长短句配比，或换一个模型再生成一稿。'
      : pairs.length
        ? `差异最大的两稿是第${pairs[0].a}稿与第${pairs[0].b}稿（相似度 ${Math.round(pairs[0].similarity * 100)}%）；选优时优先在这两稿之间比。`
        : '只有一稿，无法比较文风差异。',
  };
}

export function rhythmFlags(metrics) {
  const flags = [];
  if (metrics.sentences >= 12 && metrics.sentenceSd < 5) {
    flags.push(`句长过于均匀（标准差 ${metrics.sentenceSd}），需要长短句交替`);
  }
  if (metrics.sentences >= 12 && metrics.shortRatio < 0.1) {
    flags.push(`短句比例 ${Math.round(metrics.shortRatio * 100)}% 偏低，节奏可能拖沓`);
  }
  if (metrics.commaRatio > 0 && (metrics.commaRatio < 0.8 || metrics.commaRatio > 2.4)) {
    flags.push(`逗号/句号比 ${metrics.commaRatio} 异常，检查是否长句堆叠或碎句过多`);
  }
  return flags;
}

export function findAiParagraphs(text = '', limit = 4) {
  const out = [];
  const re = /[^\n]+/g;
  let m;
  let idx = 0;
  while ((m = re.exec(text))) {
    idx++;
    const raw = m[0];
    const p = raw.trim();
    if (!p) continue;
    const reasons = [];
    const hits = AI_CLICHE_WORDS.filter((w) => p.includes(w));
    if (hits.length) reasons.push(`AI 腔：${hits.slice(0, 4).join('、')}`);
    for (const pat of AI_CLICHE_PATTERNS) {
      if (pat.re.test(p)) reasons.push(`句式：${pat.name}`);
      pat.re.lastIndex = 0;
    }
    const emotions = ['感到', '意识到', '心中', '内心', '情绪', '复杂', '说不出'].filter((w) => p.includes(w));
    if (emotions.length) reasons.push(`直接情绪：${emotions.join('、')}`);
    if (p.length > 280) reasons.push('超长段落');
    if (reasons.length) {
      out.push({ index: idx - 1, start: m.index, end: m.index + raw.length, text: p, reasons });
    }
  }
  return out
    .sort((a, b) => (b.reasons[0]?.startsWith('AI 腔') ? 1 : 0) - (a.reasons[0]?.startsWith('AI 腔') ? 1 : 0))
    .slice(0, limit);
}

export function stylePromptBlock(profile) {
  if (!profile) return '';
  return `【作者文风指纹（尽量贴近）】
- 平均句长约 ${profile.avgSentence} 字（允许 ±25%），句长必须长短交替
- 短句（≤10 字）比例约 ${Math.round(profile.shortRatio * 100)}%
- 对话占比约 ${Math.round(profile.dialogueRatio * 100)}%
- 逗号/句号比约 ${profile.commaRatio}，平均段长约 ${profile.paragraphAvg} 字
- 不要通篇匀速；该断句就断句，短句可以独立成段`;
}

export function antiAiBlock() {
  return `【反 AI 腔（硬性）】
- 禁用：仿佛、犹如、宛如、一丝、微微、轻轻、淡淡、似乎、不由得、不禁、忍不住、眼中闪过、心中涌起、五味杂陈、说不出话来、空气凝固、深吸一口气、沉默片刻、指尖泛白、嘴角勾起、意味深长、不易察觉
- 禁用"不是……而是……"式解释；禁用"那一刻他/她意识到……"
- 情绪不要直接说明，用动作、物象、生理反应表现
- 禁止每段都 3–5 行、每句都 20–25 字的匀速节奏；允许短句、断句、不完整句`;
}
