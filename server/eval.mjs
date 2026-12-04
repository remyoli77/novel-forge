import { getEvals, saveEvals, getChapter, getProject, getMemory, saveProject } from './store.mjs';
import { runChecks, compositeScore, textMetrics } from './checks.mjs';
import { reviewSnapshot } from './agents.mjs';
import { uid, nowISO, countWords } from './util.mjs';

const DIMENSIONS = ['coherence', 'character', 'style', 'instruction', 'readability'];

export function evaluateLocally({ project, chapter, text, memory }) {
  const { flags, metrics } = runChecks({ project, chapter, text, memory });
  return { flags, metrics, at: nowISO() };
}

export function addCase(projectId, n, label = '') {
  const project = getProject(projectId);
  const chapter = getChapter(projectId, n);
  if (!chapter?.text) throw new Error('该章没有正文，无法建立回归用例');
  const memory = getMemory(projectId);
  const evals = getEvals(projectId);
  const local = evaluateLocally({ project, chapter, text: chapter.text, memory });
  const c = {
    id: uid('case'),
    label: label || `第${n}章 · ${chapter.title || ''}`,
    n,
    text: chapter.text,
    outline: chapter.outline,
    bible: project.bible,
    template: { genre: project.genre, styles: project.styles, pov: project.pov, platform: project.platform },
    scores: chapter.review?.scores || null,
    composite: chapter.review?.composite ?? null,
    flags: local.flags,
    metrics: local.metrics,
    model: project.stats?.lastModel || null,
    createdAt: nowISO(),
  };
  evals.cases.push(c);
  saveEvals(projectId, evals);
  return c;
}

export function listCases(projectId) {
  return getEvals(projectId).cases;
}

export function removeCase(projectId, caseId) {
  const evals = getEvals(projectId);
  evals.cases = evals.cases.filter((c) => c.id !== caseId);
  saveEvals(projectId, evals);
  return evals.cases;
}

/** 回归：对每个用例重新评审（同一正文，验证提示词/模型变更对判定与问题清单的影响） */
export async function runRegression(projectId, { caseIds } = {}) {
  const project = getProject(projectId);
  const memory = getMemory(projectId);
  const evals = getEvals(projectId);
  const cases = evals.cases.filter((c) => !caseIds || caseIds.includes(c.id));
  const results = [];

  for (const c of cases) {
    const chapter = { n: c.n, title: c.title || `第${c.n}章`, outline: c.outline, text: c.text };
    const local = evaluateLocally({ project, chapter, text: c.text, memory });
    let review = null;
    try {
      const r = await reviewSnapshot({ ...project, bible: c.bible || project.bible }, chapter);
      review = r.review;
    } catch {
      review = null;
    }
    const scores = review?.scores || c.scores || null;
    const composite = scores ? compositeScore(scores) : c.composite;
    results.push({
      caseId: c.id,
      label: c.label,
      before: { scores: c.scores, composite: c.composite, flags: c.flags?.length || 0 },
      after: { scores, composite, flags: local.flags.length, metrics: local.metrics },
      delta: {
        composite: round((composite || 0) - (c.composite || 0)),
        perDimension: Object.fromEntries(DIMENSIONS.map((d) => [d, round(((scores?.[d] || 0) - (c.scores?.[d] || 0)))])),
      },
      issues: review?.issues || [],
    });
  }

  saveProject(project); // 回归评审也消耗模型调用，计入账本
  const avgBefore = avg(results.map((r) => r.before.composite || 0));
  const avgAfter = avg(results.map((r) => r.after.composite || 0));
  const run = {
    id: uid('run'),
    at: nowISO(),
    count: results.length,
    avgBefore: round(avgBefore),
    avgAfter: round(avgAfter),
    verdict: avgAfter >= avgBefore - 0.05 ? '不劣于基线' : '低于基线，建议回退提示词或模型',
    results,
  };
  evals.runs.push(run);
  evals.runs = evals.runs.slice(-20);
  saveEvals(projectId, evals);
  return run;
}

/** 成本账本 */
export function costReport(projectId) {
  const project = getProject(projectId);
  const chapters = project.chapters.map((m) => {
    const ch = getChapter(projectId, m.n);
    return {
      n: m.n, title: m.title, status: m.status,
      words: ch?.wordCount || 0,
      charsPerCall: null,
      scores: m.scores || null,
      composite: m.composite ?? null,
      flags: ch?.flags?.length || 0,
      drift: m.drift || null,
    };
  });
  const totalWords = chapters.reduce((a, c) => a + c.words, 0);
  const cost = project.stats?.cost || 0;
  const tokens = project.stats?.tokens || 0;
  return {
    totalWords,
    totalCost: round(cost, 4),
    totalTokens: tokens,
    calls: project.stats?.calls || 0,
    costPerKWord: totalWords ? round((cost / totalWords) * 1000, 4) : 0,
    chapters,
    byStatus: countBy(chapters, (c) => c.status),
    avgScore: round(avg(chapters.filter((c) => c.composite).map((c) => c.composite)), 2),
    avgDrift: round(avg(chapters.filter((c) => c.drift?.score != null).map((c) => c.drift.score)), 2),
  };
}

/** 质量看板：主题/人物声线/场景质感/承诺健康/趋势/成本拆分 */
export function qualityReport(projectId) {
  const project = getProject(projectId);
  const memory = getMemory(projectId);
  const totalWords = project.chapters.reduce((a, m) => a + (m.wordCount || 0), 0);
  const totalCost = project.stats?.cost || 0;
  const latestWritten = project.chapters.filter((m) => (m.wordCount || 0) > 0).reduce((a, m) => Math.max(a, m.n), 0);

  const chapters = project.chapters.map((meta) => {
    const ch = getChapter(projectId, meta.n) || {};
    const scores = ch.review?.scores || meta.scores || null;
    const metrics = ch.metrics || {};
    const text = ch.text || '';
    const sensory = (text.match(/[风雨雪雾灯影烛光声香味冷热潮湿灰尘血墨纸]/g) || []).length;
    const sensoryDensity = text.length ? (sensory / Math.max(1, countWords(text))) * 1000 : 0;
    let scene = 3;
    if (sensoryDensity >= 8) scene += 0.7;
    else if (sensoryDensity >= 4) scene += 0.4;
    else if (sensoryDensity < 1) scene -= 0.5;
    if ((metrics.dialogueRatio || 0) >= 0.2) scene += 0.4;
    if ((metrics.longParagraphs || 0) > 2) scene -= 0.6;
    if ((metrics.avgParagraph || 0) > 80) scene -= 0.4;
    scene = round(Math.max(1, Math.min(5, scene)), 1);
    const words = meta.wordCount || ch.wordCount || 0;
    return {
      n: meta.n,
      title: meta.title || ch.title || `第${meta.n}章`,
      status: meta.status,
      words,
      composite: ch.review?.composite ?? meta.composite ?? null,
      theme: typeof scores?.theme === 'number' ? scores.theme : null,
      voice: typeof scores?.character === 'number' ? scores.character : null,
      scene: words ? scene : null,
      dialogueRatio: metrics.dialogueRatio ?? null,
      cost: totalWords ? round((totalCost * words) / totalWords, 4) : 0,
      drift: meta.drift?.score ?? null,
    };
  });

  const trend = chapters.filter((c) => c.composite != null).map((c) => ({
    n: c.n, composite: c.composite, theme: c.theme, voice: c.voice, scene: c.scene,
  }));
  const openPromises = (memory.promises || []).filter((p) => p.status === 'open');
  const overduePromises = openPromises.filter((p) => p.dueCh && p.dueCh < latestWritten - 2);
  const openForeshadows = (memory.foreshadows || []).filter((f) => f.status === 'open');

  const usageLog = project.usageLog || [];
  const byModel = groupUsage(usageLog, (x) => x.model || '未知');
  const byTask = groupUsage(usageLog, (x) => x.task || '未标记');
  const avgLatency = usageLog.length ? round(usageLog.reduce((a, x) => a + (x.ms || 0), 0) / usageLog.length, 0) : 0;

  const scored = chapters.filter((c) => c.composite != null);
  return {
    summary: {
      scoredChapters: scored.length,
      avgComposite: round(avg(scored.map((c) => c.composite)), 2),
      avgTheme: round(avg(chapters.filter((c) => c.theme != null).map((c) => c.theme)), 2),
      avgVoice: round(avg(chapters.filter((c) => c.voice != null).map((c) => c.voice)), 2),
      avgScene: round(avg(chapters.filter((c) => c.scene != null && c.words).map((c) => c.scene)), 2),
      openPromises: openPromises.length,
      overduePromises: overduePromises.length,
      openForeshadows: openForeshadows.length,
      calls: usageLog.length || project.stats?.calls || 0,
      avgLatencyMs: avgLatency,
      totalCost: round(totalCost, 4),
    },
    trend,
    chapters,
    promises: {
      open: openPromises.length,
      overdue: overduePromises.length,
      items: openPromises.slice(-20).map((p) => ({ text: p.text, dueCh: p.dueCh, status: p.status })),
    },
    byModel,
    byTask,
    latestWritten,
  };
}

function groupUsage(log = [], keyFn) {
  const map = new Map();
  for (const x of log) {
    const key = keyFn(x);
    const cur = map.get(key) || { key, calls: 0, tokens: 0, cost: 0, ms: 0 };
    cur.calls++;
    cur.tokens += (x.prompt || 0) + (x.completion || 0);
    cur.cost += x.cost || 0;
    cur.ms += x.ms || 0;
    map.set(key, cur);
  }
  return [...map.values()].map((x) => ({
    ...x,
    cost: round(x.cost, 4),
    avgMs: x.calls ? round(x.ms / x.calls, 0) : 0,
  })).sort((a, b) => b.cost - a.cost);
}

function avg(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; }
function round(n, d = 2) { const p = Math.pow(10, d); return Math.round((n || 0) * p) / p; }
function countBy(arr, fn) {
  const out = {};
  for (const x of arr) { const k = fn(x); out[k] = (out[k] || 0) + 1; }
  return out;
}
