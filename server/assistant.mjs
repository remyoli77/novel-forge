/**
 * 书稿助手：挂在当前作品上的对话式操作入口。
 *
 * 和「对话开书」不同：这里知道当前书的全部状态（圣经 / 规则卡 / 分卷 / 大纲 /
 * 正文 / 审校 / 任务），能按用户的话执行白名单动作——列大纲、改设定、修冲突、
 * 继续暂停的任务、修复低分章节——而不是重新开一本书。
 *
 * 门禁不变：所有生成/修复/恢复都调用现有 agents 与 pipeline，助手不绕过校验、
 * 不伪造完成；长任务交给 JobRunner 排队并返回 job 给前端轮询。
 */
import {
  getProject, saveProject, getChapter, saveChapter, getMemory, saveMemory,
  settingsFingerprint,
} from './store.mjs';
import * as A from './agents.mjs';
import * as P from './prompts.mjs';
import { chatBookTurn } from './studio.mjs';
import { chatJSON } from './llm.mjs';
import { buildOutlineSteps, buildBatchWriteSteps } from './pipeline.mjs';
import { GENRE_LIST, STYLE_LIST, POV_LIST, TENSE_LIST, PLATFORM_LIST } from './templates.mjs';
import {
  validateRulebook, validateOutlineRules, validateOutlineRuleMath,
  validateOutlineNarrative, formatRuleIssues,
} from './rulebook.mjs';
import { validateOutlineContinuity } from './continuity.mjs';
import { buildRenameMap, applyCharacterRename } from './rename.mjs';
import { cleanBookTitle, countWords, nowISO, shortHash, uid } from './util.mjs';
import { titleReadable } from './naming.mjs';

export const ACTION_TYPES = [
  'none', 'diagnose', 'new_book',
  'patch_project', 'update_bible',
  'generate_directions', 'generate_bible', 'generate_volumes',
  'generate_rulebook', 'relabel_rulebook', 'check_rules',
  'outline_one', 'outline_batch', 'outline_repair',
  'write_chapter', 'next_chapter', 'batch_write',
  'repair_chapter', 'review_chapter',
  'resume_job', 'resolve_conflict', 'cancel_job',
];

/** 前端/进度事件用的动作中文名 */
export const ACTION_LABELS = {
  none: '组织回答', diagnose: '体检当前作品', new_book: '切换到新书开书',
  patch_project: '更新作品设定', update_bible: '更新设定圣经',
  generate_directions: '换一批构思方向', generate_bible: '生成全书圣经', generate_volumes: '生成分卷规划',
  generate_rulebook: '生成规则卡', relabel_rulebook: '整理规则卡标签', check_rules: '检查规则卡与账本',
  outline_one: '生成章节大纲', outline_batch: '批量生成大纲', outline_repair: '修复章节大纲冲突',
  write_chapter: '写章节正文', next_chapter: '写下一章', batch_write: '批量写章节',
  repair_chapter: '定点修复章节', review_chapter: '重新审校章节',
  resume_job: '继续任务', resolve_conflict: '自动处理冲突并继续', cancel_job: '取消任务',
};

const toIdMap = (list) => new Map(list.flatMap((x) => [[x.id, x.id], [x.label, x.id]]));
const GENRE_MAP = toIdMap(GENRE_LIST);
const STYLE_MAP = toIdMap(STYLE_LIST);
const POV_MAP = toIdMap(POV_LIST);
const TENSE_MAP = toIdMap(TENSE_LIST);
const PLATFORM_MAP = toIdMap(PLATFORM_LIST);
const labelOf = (list, id) => list.find((x) => x.id === id)?.label || id || '';

const clean = (v, max = 200) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const cut = (v, n = 80) => clean(typeof v === 'string' ? v : JSON.stringify(v ?? ''), n);
const clampInt = (v, min, max, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const asText = (v, n = 200) => {
  if (v == null) return '';
  if (typeof v === 'string') return clean(v, n);
  if (Array.isArray(v)) return v.map((x) => cut(x, Math.max(20, Math.floor(n / Math.max(1, v.length))))).join('；').slice(0, n);
  return cut(v, n);
};

function requireProject(projectId) {
  const p = getProject(projectId);
  if (!p) { const e = new Error('项目不存在'); e.status = 404; throw e; }
  return p;
}

/* ---------------- 诊断 ---------------- */

function jobBrief(j) {
  const steps = Array.isArray(j.steps) ? j.steps : [];
  const done = steps.filter((s) => s.status === 'done').length;
  const failedStep = steps.find((s) => s.status === 'failed' || (s.error && s.status !== 'done')) || null;
  return {
    id: j.id,
    type: j.type || '',
    title: j.title || '',
    status: j.status || '',
    error: j.error || failedStep?.error || '',
    progress: `${done}/${steps.length}`,
    failedStep: failedStep ? { id: failedStep.id, label: failedStep.label, n: failedStep.params?.n ?? null, error: failedStep.error || '' } : null,
    updatedAt: j.updatedAt || '',
  };
}

/**
 * 当前作品体检：集合规则卡/大纲冲突、低分或遗留 high 的章节、暂停/失败任务。
 * 只读，不消耗模型调用；供助手 prompt、右侧面板与 GET /projects/:id/diagnose 共用。
 */
export function diagnoseProject(projectId, { runner } = {}) {
  const p = requireProject(projectId);
  const memory = getMemory(projectId);
  const jobs = (runner && typeof runner.list === 'function') ? (runner.list(projectId) || []) : [];
  const activeJobs = jobs.filter((j) => ['running', 'queued'].includes(j.status));
  const pausedJobs = jobs.filter((j) => j.status === 'paused');
  const failedJobs = jobs.filter((j) => ['failed', 'interrupted'].includes(j.status));
  const issues = [];
  const add = (x) => issues.push({ detail: '', ...x });

  if (!p.bible) {
    add({
      code: 'no_bible', severity: 'error', title: '还没有全书圣经',
      detail: '开书的第一步是生成圣经（卖点/主题/规则/人物/主线），有了它才能生成规则卡、分卷和大纲。',
      suggest: 'generate_bible',
    });
  } else {
    if (!p.bible.rulebook) {
      add({
        code: 'no_rulebook', severity: 'warn', title: '还没有规则卡',
        detail: '没有规则卡时只能依赖自然语言圣经，规则口径容易漂移；建议生成规则卡。',
        suggest: 'generate_rulebook',
      });
    } else {
      const audit = validateRulebook(p, { strict: true });
      const errs = (audit.issues || []).filter((x) => x.level === 'error');
      if (errs.length) {
        add({
          code: 'rulebook_invalid', severity: 'error', title: `规则卡不可执行（${errs.length} 项结构错误）`,
          detail: errs.slice(0, 4).map((x) => `${x.where || 'rulebook'}：${x.message}`).join('；'),
          suggest: 'generate_rulebook',
        });
      }
      const rb = p.bible.rulebook;
      if (!(rb.state || []).length && !(rb.terms || []).length) {
        add({
          code: 'rulebook_empty', severity: 'warn', title: '规则卡内容为空',
          detail: '状态与操作都为空，建议重新生成或到构思页整理。',
          suggest: 'generate_rulebook',
        });
      }
    }
    if (!(p.volumes || []).length) {
      add({ code: 'no_volumes', severity: 'warn', title: '还没有分卷规划', detail: '分卷决定全书节奏与各章位置，可以让助手直接生成分卷规划。', suggest: 'generate_volumes' });
    }
  }

  const chapterMetas = [...(p.chapters || [])].sort((a, b) => a.n - b.n);
  const target = Number(p.lengthPlan?.targetChapters) || chapterMetas.length || 1;
  const missingOutlines = [];
  const ruleConflictChapters = [];
  const logicChapters = [];
  const lowScoreChapters = [];
  const highIssueChapters = [];
  let written = 0;
  let words = 0;
  let approved = 0;
  let lastWrittenN = 0;
  const loadedChapters = [];

  for (const meta of chapterMetas) {
    const n = meta.n;
    const ch = getChapter(projectId, n);
    if (!ch) continue;
    loadedChapters.push({ n, ch });
    if (ch.status === 'approved') approved += 1;
    if (ch.text && ch.text.trim()) {
      written += 1;
      words += ch.wordCount || countWords(ch.text);
      if (n > lastWrittenN) lastWrittenN = n;
    }
    const hasOutline = !!(ch.outline && (ch.outline.title || (ch.outline.beats || []).length));
    if (!hasOutline) {
      if (n <= target && !(ch.text || '').trim()) missingOutlines.push(n);
      continue;
    }
    if (ch.text && ch.text.trim()) {
      const score = ch.review?.composite;
      const threshold = Number(p.settings?.autoRepairThreshold) || 3.2;
      if (typeof score === 'number' && score < threshold) lowScoreChapters.push({ n, score, threshold });
      const highs = (ch.review?.issues || []).filter((x) => x.severity === 'high' && x.status !== 'fixed' && x.quoteVerified !== false);
      if (highs.length) highIssueChapters.push({ n, score: score ?? null, count: highs.length, examples: highs.slice(0, 2).map((x) => clean(x.why || x.quote || '', 80)) });
    }
  }
  // 大纲确定性校验上限 40 章，但按优先级选窗（高危逻辑章 + 最近已写/待写活跃窗口 + 前排补齐），避免 40 章以上的长篇失明
  const outlineCandidates = loadedChapters.filter(({ ch }) => !!(ch.outline && (ch.outline.title || (ch.outline.beats || []).length)));
  const outlineCheckSet = new Set();
  for (const { n, ch } of outlineCandidates) {
    if ((ch.outline?.logicAudit?.issues || []).some((x) => x.severity === 'high')) outlineCheckSet.add(n);
  }
  const winStart = Math.max(1, lastWrittenN - 10);
  const winEnd = Math.max(20, lastWrittenN + 15);
  for (const { n } of outlineCandidates) {
    if (outlineCheckSet.size >= 40) break;
    if (n >= winStart && n <= winEnd) outlineCheckSet.add(n);
  }
  for (const { n } of outlineCandidates) {
    if (outlineCheckSet.size >= 40) break;
    outlineCheckSet.add(n);
  }
  for (const { n, ch } of outlineCandidates) {
    if (!outlineCheckSet.has(n)) continue;
    const ruleErrs = [
      ...(validateOutlineRules(p, ch).issues || []),
      ...(validateOutlineRuleMath(p, ch, { memory }).issues || []),
      ...(validateOutlineNarrative(p, ch).issues || []),
      ...(validateOutlineContinuity(p, ch, { memory }).issues || []),
    ].filter((x) => x.level === 'error');
    if (ruleErrs.length) {
      ruleConflictChapters.push({ n, messages: ruleErrs.slice(0, 3).map((x) => `${x.where || 'outline'}：${x.message}`) });
    }
    const logicHigh = (ch.outline?.logicAudit?.issues || []).filter((x) => x.severity === 'high');
    if (logicHigh.length) logicChapters.push({ n, messages: logicHigh.slice(0, 2).map((x) => x.why || x.message || '') });
  }
  if (missingOutlines.length) {
    add({
      code: 'missing_outline', severity: 'warn', title: `${missingOutlines.length} 章还没有大纲`,
      detail: `例如第 ${missingOutlines.slice(0, 8).join('、')} 章；可以先列大纲再写正文。`,
      chapter: missingOutlines[0], suggest: 'outline_one',
    });
  }
  if (ruleConflictChapters.length) {
    const first = ruleConflictChapters[0];
    add({
      code: 'outline_rule_conflict', severity: 'error',
      title: `${ruleConflictChapters.length} 章大纲与规则账本/连续性冲突`,
      detail: ruleConflictChapters.slice(0, 3).map((x) => `第${x.n}章：${x.messages.join('；')}`).join(' ｜ ').slice(0, 420),
      chapter: first.n, suggest: 'outline_repair',
    });
  }
  if (logicChapters.length) {
    add({
      code: 'outline_logic_high', severity: 'error',
      title: `${logicChapters.length} 章大纲有未解决的高优先级逻辑硬伤`,
      detail: logicChapters.slice(0, 3).map((x) => `第${x.n}章：${x.messages.join('；')}`).join(' ｜ ').slice(0, 360),
      chapter: logicChapters[0].n, suggest: 'outline_repair',
    });
  }
  if (lowScoreChapters.length) {
    add({
      code: 'chapter_low_score', severity: 'warn',
      title: `${lowScoreChapters.length} 章审校分低于自动修复阈值`,
      detail: lowScoreChapters.slice(0, 5).map((x) => `第${x.n}章 ${x.score}/5（阈值 ${x.threshold}）`).join('；'),
      chapter: lowScoreChapters[0].n, suggest: 'repair_chapter',
    });
  }
  if (highIssueChapters.length) {
    add({
      code: 'chapter_high_issues', severity: 'warn',
      title: `${highIssueChapters.length} 章还有未解决的 high 问题`,
      detail: highIssueChapters.slice(0, 3).map((x) => `第${x.n}章（${x.count} 条${x.score != null ? `，评分 ${x.score}/5` : ''}）：${x.examples.join('；')}`).join(' ｜ ').slice(0, 420),
      chapter: highIssueChapters[0].n, suggest: 'repair_chapter',
    });
  }
  for (const j of pausedJobs.slice(-2)) {
    const jb = jobBrief(j);
    add({
      code: 'job_paused', severity: 'error', title: `任务「${j.title || j.type}」已暂停`,
      detail: clean(j.error || '任务暂停等待处理', 420),
      jobId: j.id, chapter: jb.failedStep?.n ?? null, suggest: 'resolve_conflict',
    });
  }
  for (const j of failedJobs.slice(-2)) {
    const jb = jobBrief(j);
    add({
      code: 'job_failed', severity: 'error', title: `任务「${j.title || j.type}」${j.status === 'interrupted' ? '已中断' : '失败'}`,
      detail: clean(j.error || jb.failedStep?.error || '任务没有完成', 360),
      jobId: j.id, chapter: jb.failedStep?.n ?? null, suggest: 'resume_job',
    });
  }
  const rank = { error: 0, warn: 1, info: 2 };
  issues.sort((a, b) => (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3));

  return {
    ok: true,
    projectId,
    title: p.title,
    premise: p.premise || '',
    genre: p.genre || '',
    status: p.status || '',
    trial: p.source === 'trial-demo',
    stats: {
      targetChapters: target,
      totalChapters: chapterMetas.length,
      writtenChapters: written,
      approved,
      words,
      volumes: (p.volumes || []).length,
      hasBible: !!p.bible,
      hasRulebook: !!p.bible?.rulebook,
    },
    issues,
    activeJobs: activeJobs.map(jobBrief),
    pausedJobs: pausedJobs.map(jobBrief),
    failedJobs: failedJobs.map(jobBrief),
    generatedAt: nowISO(),
  };
}

export function diagnosisText(diag) {
  if (!diag.issues.length) return '未发现规则冲突、低分章节或暂停任务。';
  return diag.issues.map((x, i) => `${i + 1}. [${x.severity}] ${x.title}${x.detail ? `：${x.detail}` : ''}`).join('\n').slice(0, 3000);
}

/* ---------------- 快照（给模型读的作品状态） ---------------- */

export function projectSnapshot(projectId, diag, runner) {
  const p = requireProject(projectId);
  const d = diag || diagnoseProject(projectId, { runner });
  const L = [];
  const target = Number(p.lengthPlan?.targetChapters) || 1;
  const wpc = Number(p.lengthPlan?.wordsPerChapter) || 0;
  L.push(`【当前作品】《${p.title}》 id=${p.id}｜状态=${p.status || ''}｜题材=${labelOf(GENRE_LIST, p.genre)}｜视角=${labelOf(POV_LIST, p.pov)}｜平台=${labelOf(PLATFORM_LIST, p.platform)}｜计划 ${target} 章 × 每章 ${wpc} 字`);
  L.push(`一句话：${cut(p.premise, 160)}`);
  L.push(`设置：自动闭环=${p.settings?.autoLoop !== false ? '开' : '关'}；黄金三章=${p.settings?.goldenThree !== false ? '开' : '关'}；自动修复=${p.settings?.autoRepair !== false ? '开' : '关'}（阈值 ${p.settings?.autoRepairThreshold ?? 3.2}）；写前逻辑闸门=${p.settings?.outlineLogicGate !== false ? '开' : '关'}；超长压缩=${p.settings?.compressOverlong !== false ? '开' : '关'}`);
  const b = p.bible;
  if (!b) {
    L.push('【设定圣经】尚未生成');
  } else {
    L.push('【设定圣经】');
    L.push(`卖点：${asText(b.logline, 200)}`);
    L.push(`主题：${asText(b.theme, 160)}`);
    L.push(`核心冲突：${asText(b.conflict, 240)}`);
    L.push(`世界规则：${(b.worldRules || []).slice(0, 8).map((x, i) => `${i + 1}. ${cut(x, 110)}`).join(' ')}`);
    const pr = b.protagonist || {};
    L.push(`主角：${pr.name || '—'}；欲望：${cut(pr.desire, 80)}；缺陷：${cut(pr.flaw, 80)}；弧光：${cut(pr.arc, 80)}；口吻：${cut(pr.voice, 80)}`);
    L.push(`主要人物：${(b.cast || []).slice(0, 8).map((c) => `${c.name}${c.role ? `（${c.role}）` : ''}`).join('；')}`);
    L.push(`禁忌：${(b.taboos || []).slice(0, 8).join('；')}`);
    L.push(`主线：${Array.isArray(b.mainline) ? b.mainline.slice(0, 4).join('；') : cut(b.mainline, 300)}`);
    L.push(`结局意象：${cut(b.endingImage, 120)}`);
    if (b.rulebook) {
      const rb = b.rulebook;
      const audit = validateRulebook(p, { strict: true });
      L.push('【规则卡】');
      L.push(`公理：${(rb.principles || []).slice(0, 5).map((x, i) => `${i + 1}. ${cut(x, 100)}`).join(' ')}`);
      L.push(`状态：${(rb.state || []).map((s) => `${s.key}「${s.label || s.key}」初始${s.initial}${s.unit || ''}${s.min != null ? `/min${s.min}` : ''}`).join('；')}`);
      L.push(`操作：${(rb.terms || []).map((t) => `${t.name}（代价：${cut(t.cost, 40)}；效果：${(t.effects || []).map((e) => `${e.key}${e.delta == null ? '?' : `${e.delta >= 0 ? '+' : ''}${e.delta}`}`).join(',') || '无'}${t.exception ? `；例外：${cut(t.exception, 50)}` : ''}）`).join('；')}`);
      L.push(`规则卡结构校验：${audit.ok ? '通过' : `不通过（${audit.issues.filter((x) => x.level === 'error').slice(0, 3).map((x) => x.message).join('；')}）`}`);
    } else {
      L.push('【规则卡】尚未生成');
    }
  }
  if ((p.volumes || []).length) {
    L.push(`【分卷】${p.volumes.map((v) => `第${v.n}卷《${v.title}》（${v.fromChapter}–${v.toChapter}章）：${cut(v.goal, 70)}`).join('；')}`);
  } else L.push('【分卷】尚未规划');

  const chapters = [...(p.chapters || [])].sort((x, y) => x.n - y.n);
  L.push('【章节列表】');
  // 智能 20 章采样窗口：优先包含有问题章、最近已写 5 章、接下来待写 5 章，再用前排补齐，确保中长篇不失明
  const loaded = chapters.map((meta) => {
    const ch = getChapter(p.id, meta.n) || {};
    const hasText = !!(ch.text || '').trim();
    const o = ch.outline || {};
    const hasOutline = !!(o.title || (o.beats || []).length);
    return { meta, n: meta.n, ch, hasText, hasOutline };
  });
  const selectedNs = new Set();
  for (const it of d.issues || []) {
    if (Number(it.chapter) > 0 && selectedNs.size < 20) selectedNs.add(Number(it.chapter));
  }
  for (const item of loaded) {
    if (selectedNs.size >= 20) break;
    const hasHigh = (item.ch.review?.issues || []).some((x) => x.severity === 'high' && x.status !== 'fixed' && x.quoteVerified !== false);
    const hasLogicHigh = (item.ch.outline?.logicAudit?.issues || []).some((x) => x.severity === 'high');
    if (hasHigh || hasLogicHigh) selectedNs.add(item.n);
  }
  const writtenItems = loaded.filter((x) => x.hasText);
  for (const item of writtenItems.slice(-5)) {
    if (selectedNs.size >= 20) break;
    selectedNs.add(item.n);
  }
  const lastWritten = writtenItems.length ? writtenItems[writtenItems.length - 1].n : 0;
  for (const item of loaded.filter((x) => !x.hasText && x.n > lastWritten && (x.hasOutline || x.n <= target)).slice(0, 5)) {
    if (selectedNs.size >= 20) break;
    selectedNs.add(item.n);
  }
  for (const item of loaded) {
    if (selectedNs.size >= 20) break;
    if (!item.hasText && !item.hasOutline && item.n > 12) continue;
    selectedNs.add(item.n);
  }
  const chosen = loaded.filter((x) => selectedNs.has(x.n)).sort((a, b) => a.n - b.n);
  for (const { meta, n, ch, hasText, hasOutline } of chosen) {
    const o = ch.outline || {};
    const parts = [`- 第${n}章《${ch.title || meta.title || ''}》｜${hasText ? `已写${ch.wordCount || meta.wordCount || countWords(ch.text)}字/${ch.status || meta.status}` : '未写'}`];
    if (ch.review?.composite != null) parts.push(`评分${ch.review.composite}/5`);
    const flags = (ch.flags || []).filter((f) => f.severity !== 'low').slice(0, 3).map((f) => `${f.type}:${cut(f.detail, 46)}`);
    if (flags.length) parts.push(`flags:${flags.join('；')}`);
    if (hasOutline) {
      const beats = (o.beats || []).slice(0, 3).map((bt, i) => `${i + 1}) ${cut(bt.goal, 38)}→${cut(bt.turn, 38)}`).join(' ');
      parts.push(`大纲：${o.title || ''}；作用：${cut(o.purpose, 70)}${beats ? `；beats：${beats}` : ''}`);
      const logic = (o.logicAudit?.issues || []).slice(0, 2).map((x) => `[${x.severity}]${cut(x.why, 56)}`);
      if (logic.length) parts.push(`写前审校：${logic.join('；')}`);
    } else if (n <= target) parts.push('大纲：无');
    if (hasText && (ch.review?.issues || []).length) {
      const hi = (ch.review.issues || []).filter((x) => x.severity === 'high' && x.status !== 'fixed' && x.quoteVerified !== false).slice(0, 3).map((x) => cut(x.why, 70));
      if (hi.length) parts.push(`未解决high：${hi.join('；')}`);
    }
    L.push(parts.join('｜'));
  }
  if (chapters.length > chosen.length) L.push(`（已优先展示有问题/最近/待写共 ${chosen.length} 章，其余 ${chapters.length - chosen.length} 章未展开，可以指定章号提问）`);
  if (d.pausedJobs.length) L.push(`【暂停任务】${d.pausedJobs.slice(-2).map((j) => `${j.title}（${j.id}）：${cut(j.error || '', 200)}`).join('；')}`);
  if (d.activeJobs.length) L.push(`【进行中任务】${d.activeJobs.map((j) => `${j.title} ${j.progress}`).join('；')}`);
  if (d.failedJobs.length) L.push(`【失败或中断任务】${d.failedJobs.slice(-2).map((j) => `${j.title}：${cut(j.error || '', 150)}`).join('；')}`);
  return L.join('\n').slice(0, 15000);
}

/* ---------------- 动作归一 ---------------- */

function listMaps(p) {
  const chapters = [...(p.chapters || [])].sort((a, b) => a.n - b.n);
  return {
    chapters,
    target: Number(p.lengthPlan?.targetChapters) || chapters.length || 1,
    nextOutline() {
      const maxMeta = Math.max(0, ...chapters.map((m) => m.n));
      const limit = Math.max(this.target, maxMeta);
      for (let n = 1; n <= limit; n++) {
        const ch = getChapter(p.id, n);
        const o = ch?.outline;
        if (ch && !(o && (o.title || (o.beats || []).length))) return n;
        if (!ch && n <= this.target) return n;
      }
      return Math.max(1, limit);
    },
    nextWrite() {
      for (let n = 1; n <= this.target; n++) {
        const ch = getChapter(p.id, n);
        if (!ch || !(ch.text || '').trim()) return n;
      }
      return null;
    },
    latestWritten() {
      let last = 0;
      for (const m of chapters) {
        const ch = getChapter(p.id, m.n);
        if (ch?.text?.trim()) last = Math.max(last, m.n);
      }
      return last || 1;
    },
  };
}

function normalizeAction(raw, p, diag) {
  const a = raw && typeof raw === 'object' ? { ...raw } : (typeof raw === 'string' ? { type: raw } : { type: 'none' });
  let type = clean(a.type, 40);
  if (!ACTION_TYPES.includes(type)) type = 'none';
  const maps = listMaps(p);
  const chapterFrom = (val) => {
    const n = Math.round(Number(val));
    return Number.isFinite(n) && n >= 1 && n <= 999 ? n : null;
  };
  const issueChapter = (diag?.issues || []).map((x) => Number(x.chapter)).find((n) => n > 0) || null;
  const explicit = chapterFrom(a.chapter ?? a.n);
  const out = { ...a, type };
  delete out.patchExtra;
  switch (type) {
    case 'outline_one':
      out.chapter = explicit || maps.nextOutline();
      break;
    case 'outline_repair':
    case 'repair_chapter':
    case 'review_chapter':
      out.chapter = explicit || issueChapter || maps.latestWritten();
      out.maxIssues = clampInt(a.maxIssues, 1, 10, 4);
      break;
    case 'write_chapter':
      out.chapter = explicit || maps.nextWrite() || maps.latestWritten();
      out.drafts = clampInt(a.drafts, 1, 3, 1);
      break;
    case 'next_chapter': {
      const n = maps.nextWrite();
      if (!n || n > maps.target) return { type: 'none', reason: '已经是最后一章了' };
      out.chapter = n;
      break;
    }
    case 'batch_write': {
      let from = clampInt(a.from, 1, maps.target, maps.nextWrite() || 1);
      let to = clampInt(a.to, 1, maps.target, from);
      if (to < from) [from, to] = [to, from];
      out.from = from; out.to = to;
      break;
    }
    case 'outline_batch': {
      let from = clampInt(a.from, 1, Math.max(maps.target, 200), a.from ?? maps.nextOutline());
      let to = clampInt(a.to, 1, Math.max(maps.target, 200), from + 2);
      if (to < from) [from, to] = [to, from];
      out.from = from; out.to = to;
      break;
    }
    case 'resolve_conflict':
    case 'resume_job':
    case 'cancel_job':
      out.jobId = clean(a.jobId, 60);
      break;
    case 'patch_project': {
      const src = (a.patch && typeof a.patch === 'object') ? { ...a.patch } : {};
      for (const k of ['title', 'premise', 'genre', 'styles', 'pov', 'tense', 'platform', 'lengthPlan', 'settings']) if (src[k] === undefined && a[k] !== undefined) src[k] = a[k];
      out.patch = src;
      break;
    }
    case 'update_bible': {
      const src = (a.biblePatch && typeof a.biblePatch === 'object') ? { ...a.biblePatch } : (a.patch && typeof a.patch === 'object' ? { ...a.patch } : {});
      for (const k of ['logline', 'theme', 'conflict', 'endingImage', 'worldRules', 'taboos', 'mainline', 'protagonist']) if (src[k] === undefined && a[k] !== undefined) src[k] = a[k];
      out.biblePatch = src;
      break;
    }
    default:
      break;
  }
  return out;
}

/* ---------------- 执行 ---------------- */

function applyProjectPatch(p, patch) {
  if (!patch || typeof patch !== 'object' || !Object.keys(patch).length) throw new Error('没有说明要修改哪些设定');
  const changed = [];
  if (patch.title !== undefined) {
    const t = cleanBookTitle(patch.title);
    if (!t) throw new Error('书名不能为空');
    p.title = t;
    changed.push(`书名→《${t}》`);
  }
  if (patch.premise !== undefined) {
    const s = clean(patch.premise, 200);
    if ([...s].length < 8) throw new Error('一句话设定太短（至少 8 字）');
    p.premise = s;
    changed.push('一句话设定');
  }
  const enumFields = [
    ['genre', GENRE_MAP, GENRE_LIST, '题材'],
    ['pov', POV_MAP, POV_LIST, '视角'],
    ['tense', TENSE_MAP, TENSE_LIST, '时态'],
    ['platform', PLATFORM_MAP, PLATFORM_LIST, '平台'],
  ];
  for (const [key, map, list, label] of enumFields) {
    if (patch[key] === undefined) continue;
    const val = clean(patch[key], 24);
    const id = map.get(val);
    if (!id) throw new Error(`${label}「${val}」不在模板里（可选：${list.map((x) => x.label).join('、')}）`);
    p[key] = id;
    changed.push(`${label}→${labelOf(list, id)}`);
  }
  if (patch.styles !== undefined) {
    const arr = Array.isArray(patch.styles) ? patch.styles : [patch.styles];
    const ids = [];
    for (const s of arr) {
      const id = STYLE_MAP.get(clean(s, 16));
      if (id && !ids.includes(id)) ids.push(id);
    }
    if (!ids.length) throw new Error(`文风不可识别（可选：${STYLE_LIST.map((x) => x.label).join('、')}）`);
    p.styles = ids.slice(0, 2);
    changed.push(`文风→${p.styles.map((id) => labelOf(STYLE_LIST, id)).join(' + ')}`);
  }
  if (patch.lengthPlan !== undefined) {
    if (!patch.lengthPlan || typeof patch.lengthPlan !== 'object') throw new Error('lengthPlan 格式不对');
    const lp = { ...(p.lengthPlan || {}) };
    if (patch.lengthPlan.targetChapters !== undefined) {
      const v = Math.round(Number(patch.lengthPlan.targetChapters));
      if (!Number.isFinite(v) || v < 6 || v > 500) throw new Error('计划章数需在 6–500 之间');
      lp.targetChapters = v;
      changed.push(`计划章数→${v}`);
    }
    if (patch.lengthPlan.wordsPerChapter !== undefined) {
      const v = Math.round(Number(patch.lengthPlan.wordsPerChapter));
      if (!Number.isFinite(v) || v < 600 || v > 4000) throw new Error('每章字数需在 600–4000 之间');
      lp.wordsPerChapter = v;
      changed.push(`每章字数→${v}`);
    }
    p.lengthPlan = lp;
  }
  if (patch.settings !== undefined) {
    if (!patch.settings || typeof patch.settings !== 'object') throw new Error('settings 格式不对');
    const bools = {
      autoLoop: '自动闭环', autoLoopPreferPolish: '高危先定点修', goldenThree: '黄金三章', autoRepair: '自动修复', autoRepairOnHigh: '高危自动修复', autoRepairPause: '修复失败暂停',
      compressOverlong: '超长压缩', outlineLogicGate: '写前逻辑闸门', autoRebuildOutline: '大纲自动重建',
    };
    const nums = {
      autoLoopRounds: ['自动闭环轮数', 1, 6, true], autoLoopAcceptScore: ['闭环通过分', 0, 5, false],
      autoLoopRewriteBelow: ['闭环重写线', 0, 5, false], autoLoopMaxCost: ['闭环费用上限', 0, 1000, false],
      autoRepairThreshold: ['自动修复阈值', 0, 5, false], repairBatchSize: ['修复批大小', 1, 20, true],
    };
    p.settings = p.settings || {};
    for (const [k, label] of Object.entries(bools)) {
      if (patch.settings[k] === undefined) continue;
      const v = patch.settings[k];
      if (v !== true && v !== false && v !== 'true' && v !== 'false') throw new Error(`${label}需要 true/false`);
      const bv = v === true || v === 'true';
      p.settings[k] = bv;
      changed.push(`${label}→${bv ? '开' : '关'}`);
    }
    for (const [k, [label, min, max, isInt]] of Object.entries(nums)) {
      if (patch.settings[k] === undefined) continue;
      const raw = Number(patch.settings[k]);
      const v = isInt ? Math.round(raw) : Math.round(raw * 10000) / 10000;
      if (!Number.isFinite(v) || v < min || v > max) throw new Error(`${label}需在 ${min}–${max} 之间`);
      p.settings[k] = v;
      changed.push(`${label}→${v}`);
    }
  }
  if (!changed.length) throw new Error('没有可修改的字段（支持：书名/一句话/题材/文风/视角/平台/章数/每章字数/开关参数）');
  p.updatedAt = nowISO();
  saveProject(p);
  return changed;
}

function applyBiblePatch(p, patch) {
  if (!p.bible) throw new Error('还没有全书圣经，先让我生成圣经');
  if (!patch || typeof patch !== 'object' || !Object.keys(patch).length) throw new Error('没有说明要改圣经的哪些内容');
  const before = JSON.parse(JSON.stringify(p.bible));
  const changed = [];
  const textFields = [['logline', '卖点'], ['theme', '主题'], ['conflict', '核心冲突'], ['endingImage', '结局意象'], ['direction', '方向']];
  for (const [key, label] of textFields) {
    if (patch[key] === undefined) continue;
    if (typeof patch[key] !== 'string') throw new Error(`${label}需要文字`);
    const s = clean(patch[key], key === 'logline' ? 300 : 500);
    if (!s) throw new Error(`${label}不能为空`);
    p.bible[key] = s;
    changed.push(label);
  }
  if (patch.worldRules !== undefined) {
    if (!Array.isArray(patch.worldRules)) throw new Error('世界规则需要数组');
    const arr = patch.worldRules.map((x) => clean(x, 300)).filter(Boolean).slice(0, 12);
    if (!arr.length) throw new Error('世界规则不能为空');
    p.bible.worldRules = arr;
    changed.push(`世界规则（${arr.length} 条）`);
  }
  if (patch.taboos !== undefined) {
    if (!Array.isArray(patch.taboos)) throw new Error('禁忌清单需要数组');
    const arr = patch.taboos.map((x) => clean(x, 160)).filter(Boolean).slice(0, 12);
    if (!arr.length) throw new Error('禁忌清单不能为空');
    p.bible.taboos = arr;
    changed.push(`禁忌清单（${arr.length} 条）`);
  }
  if (patch.mainline !== undefined) {
    if (!Array.isArray(patch.mainline)) throw new Error('主线需要数组（四幕）');
    const arr = patch.mainline.map((x) => clean(x, 400)).filter(Boolean).slice(0, 8);
    if (!arr.length) throw new Error('主线不能为空');
    p.bible.mainline = arr;
    changed.push('主线');
  }
  if (patch.protagonist !== undefined) {
    if (!patch.protagonist || typeof patch.protagonist !== 'object') throw new Error('主角设定格式不对');
    const pr = { ...(p.bible.protagonist || {}) };
    for (const [k, label] of [['name', '主角名'], ['desire', '主角欲望'], ['flaw', '主角缺陷'], ['arc', '主角弧光'], ['voice', '主角口吻']]) {
      if (patch.protagonist[k] === undefined) continue;
      const s = clean(patch.protagonist[k], k === 'name' ? 20 : 200);
      if (!s) throw new Error(`${label}不能为空`);
      pr[k] = s;
      changed.push(label);
    }
    if (changed.length) p.bible.protagonist = pr;
  }
  if (patch.cast !== undefined) {
    throw new Error('配角卡请在「设定」页用影响面分析修改（对话里只支持主角与文本设定）');
  }
  if (!changed.length) throw new Error('没有可修改的圣经字段');
  // 主角改名：沿用现有改名级联（正文/大纲/记忆/分卷同步）
  const castNames = [p.bible.protagonist?.name, ...(p.bible.cast || []).map((c) => c.name)].filter(Boolean);
  if (castNames.length) p.bible.castNames = castNames;
  const map = buildRenameMap(before, p.bible);
  if (map.size) applyCharacterRename(p, map);
  const mem = getMemory(p.id);
  const names = [...new Set([p.bible.protagonist?.name, ...(p.bible.cast || []).map((x) => x.name), ...(p.bible.castNames || [])].filter(Boolean))];
  let memDirty = false;
  for (const name of names) {
    if (!mem.characters.find((x) => x.name === name)) {
      mem.characters.push({ id: uid('ch'), name, role: '角色', state: {}, anchors: [] });
      memDirty = true;
    }
  }
  if (memDirty) saveMemory(p.id, mem);
  p.bibleHash = shortHash(JSON.stringify(p.bible || {}));
  p.bibleSourceHash = settingsFingerprint(p);
  p.bibleUpdatedAt = nowISO();
  if (map.size) p.volumesBibleHash = p.bibleHash;
  p.updatedAt = nowISO();
  saveProject(p);
  return { changed, renamed: [...map.entries()].map(([from, to]) => `${from}→${to}`) };
}

function ruleCheckReport(p) {
  const memory = getMemory(p.id);
  const issues = [];
  const bibleReport = validateRulebook(p, { strict: true });
  for (const x of bibleReport.issues || []) {
    if (x.level === 'error') issues.push({ scope: 'bible', n: 0, text: `规则卡：${x.message}` });
  }
  const chapters = [...(p.chapters || [])].sort((a, b) => a.n - b.n).slice(0, 40);
  for (const meta of chapters) {
    const ch = getChapter(p.id, meta.n);
    if (!ch?.outline) continue;
    const list = [
      ...(validateOutlineRules(p, ch).issues || []),
      ...(validateOutlineRuleMath(p, ch, { memory }).issues || []),
      ...(validateOutlineNarrative(p, ch).issues || []),
      ...(validateOutlineContinuity(p, ch, { memory }).issues || []),
    ].filter((x) => x.level === 'error');
    for (const x of list.slice(0, 2)) issues.push({ scope: 'outline', n: meta.n, text: `第${meta.n}章 ${x.where || 'outline'}：${x.message}` });
  }
  return { ok: !issues.length, issues };
}

function makeJobSafely(runner, projectId, spec) {
  if (!runner || typeof runner.create !== 'function') throw new Error('任务队列不可用');
  const active = runner.list(projectId).filter((j) => ['running', 'queued'].includes(j.status));
  const job = runner.create(projectId, spec);
  const queuedNote = active.length ? `（前面还有 ${active.length} 个任务，会按顺序执行）` : '';
  return { job: runner.get(projectId, job.id) || job, queuedNote };
}

async function autoResolveJob(projectId, jobId, runner, onEvent = null) {
  const progress = (label, detail = '') => { if (typeof onEvent === 'function') { try { onEvent({ type: 'progress', label, detail }); } catch {} } };
  if (!runner || typeof runner.list !== 'function') throw new Error('任务队列不可用');
  progress('检查暂停任务', '正在读取任务失败原因与当前作品状态');
  const jobs = runner.list(projectId) || [];
  const target = jobId
    ? jobs.find((j) => j.id === jobId)
    : [...jobs].reverse().find((j) => ['paused', 'failed', 'interrupted'].includes(j.status));
  if (!target) return { ok: false, error: '当前没有暂停、失败或中断的任务需要处理' };
  if (['done', 'cancelled'].includes(target.status)) return { ok: false, error: `任务「${target.title}」已经结束，不需要处理` };
  if (['running', 'queued'].includes(target.status)) return { ok: false, error: `任务「${target.title}」正在运行，请等它结束或先问我进度` };

  let p = getProject(projectId);
  const fixes = [];
  let repairedCount = 0;
  const failedSteps = (target.steps || []).filter((s) => s.status === 'failed' || s.error);
  const errText = [target.error, ...failedSteps.map((s) => s.error)].filter(Boolean).join('\n');
  // 用户自己按的暂停（没有具体失败原因）：直接继续即可
  if (!String(errText).trim() || /^已暂停/.test(String(target.error || '').trim())) {
    const updated = runner.resume(target.id);
    return { ok: true, job: runner.get(projectId, target.id) || updated || target, fixes: [], summary: `已继续任务「${target.title}」。` };
  }
  const chapterNums = [...new Set([
    ...failedSteps.map((s) => Number(s.params?.n)).filter((x) => x > 0),
    ...[...String(errText).matchAll(/第\s*(\d+)\s*章/g)].map((m) => Number(m[1])).filter((x) => x > 0),
  ])];
  const memory = getMemory(projectId);

  // 1) 规则卡不可执行：重新生成后做严格校验
  if (/规则卡/.test(errText)) {
    const errs = (validateRulebook(p, { strict: true }).issues || []).filter((x) => x.level === 'error');
    if (errs.length) {
      progress('重新生成规则卡', '原规则卡不可执行，正在按圣经重建并进行结构校验');
      try {
        const r = await A.generateRulebook(p);
        p.bible = p.bible || {};
        p.bible.rulebook = r.rulebook;
        const audit = validateRulebook(p, { strict: true });
        p.bible.rulebookAudit = { ok: audit.ok, issues: audit.issues };
        saveProject(p);
        const afterErrs = audit.issues.filter((x) => x.level === 'error').length;
        if (audit.ok || afterErrs < errs.length) repairedCount += 1;
        fixes.push(audit.ok ? '规则卡已重新生成并通过结构校验' : `规则卡已重生成，但仍有 ${afterErrs} 项结构错误`);
      } catch (e) { fixes.push(`规则卡重生成失败：${e.message}`); }
      p = getProject(projectId);
    }
  }

  // 2) 按失败步骤涉及的章节修大纲：缺大纲 → 生成；规则/叙事/逻辑冲突 → 依次综合修复
  for (const n of chapterNums.slice(0, 4)) {
    const ch = getChapter(projectId, n);
    if (!ch) continue;
    if (!(ch.outline && (ch.outline.title || (ch.outline.beats || []).length))) {
      if (p.bible) {
        progress(`生成第${n}章大纲`, '失败步骤缺大纲，先补出这一章大纲');
        try { await A.generateOutline(p, n); saveProject(p); repairedCount += 1; fixes.push(`第${n}章大纲已生成`); } catch (e) { fixes.push(`第${n}章大纲生成失败：${e.message}`); }
      }
      continue;
    }
    const r = await A.repairOutlineComprehensive(p, n, { memory, progress, errText, forceRuleRebuild: false });
    repairedCount += r.repaired;
    fixes.push(...r.notes);
  }

  // 3) 低分 / 自动修复 / 自动闭环未通过：对相应章节做一轮定点修复
  if (/修复|阈值|闭环|评分|低于|分数|未通过/.test(errText)) {
    for (const n of chapterNums.slice(0, 2)) {
      const ch = getChapter(projectId, n);
      if (!ch?.text || !ch.review) continue;
      progress(`定点修复第${n}章`, '按审校问题分批修改并复核');
      try {
        const r = await A.repairFromReview(p, n, { maxIssues: 4 });
        saveProject(p);
        const appliedCount = r.reverted ? 0 : (r.applied?.length || 0);
        const improvedOrHold = !r.reverted && (r.after == null || r.before == null || r.after >= r.before);
        if (appliedCount > 0 && improvedOrHold) repairedCount += 1;
        fixes.push(`第${n}章已尝试定点修复：${r.before} → ${r.after}（应用 ${appliedCount} 处）`);
      } catch (e) { fixes.push(`第${n}章定点修复失败：${e.message}`); }
    }
  }

  const transient = /fetch failed|timeout|超时|terminated|网络|服务重启|interrupted|中断|429|rate|5\s*0\d/i.test(errText);
  if (repairedCount === 0 && !transient) {
    const attemptedNote = fixes.length ? `已尝试处理但未能修通：${fixes.join('；')}。` : '没有找到可自动修复的项。';
    return {
      ok: false,
      error: `${attemptedNote}需要人工处理：${clean(target.error || errText || '原因不明', 260)}`,
      fixes,
      repairedCount,
      job: target,
    };
  }
  const updated = runner.resume(target.id);
  return {
    ok: true,
    job: runner.get(projectId, target.id) || updated || target,
    fixes,
    repairedCount,
    summary: `已${fixes.length ? '处理并继续' : '继续'}任务「${target.title}」${fixes.length ? `：${fixes.join('；')}` : '（上次看起来是临时性错误）'}`,
  };
}

async function executeAction({ projectId, action, runner, onEvent = null }) {
  const progress = (label, detail = '') => { if (typeof onEvent === 'function') { try { onEvent({ type: 'progress', label, detail }); } catch {} } };
  const p = getProject(projectId);
  const memory = getMemory(projectId);
  const type = action.type;
  switch (type) {
    case 'none':
      return { ok: true, summary: '' };

    case 'diagnose': {
      const diag = diagnoseProject(projectId, { runner });
      const errors = diag.issues.filter((x) => x.severity === 'error');
      const warns = diag.issues.filter((x) => x.severity === 'warn');
      const lines = [];
      if (!diag.issues.length) {
        lines.push(`诊断通过：已写 ${diag.stats.writtenChapters}/${diag.stats.targetChapters} 章，未发现规则冲突、低分章节或暂停任务。`);
      } else {
        lines.push(`诊断：发现 ${errors.length} 个错误、${warns.length} 个提醒：`);
        for (const x of diag.issues.slice(0, 8)) lines.push(`· ${x.title}${x.detail ? `：${clean(x.detail, 160)}` : ''}`);
      }
      return { ok: true, summary: lines.join('\n'), result: { diagnosis: diag } };
    }

    case 'patch_project': {
      const p2 = requireProject(projectId);
      const changed = applyProjectPatch(p2, action.patch);
      return { ok: true, summary: `已更新作品设定：${changed.join('、')}。`, result: { changed } };
    }

    case 'update_bible': {
      const p2 = requireProject(projectId);
      const r = applyBiblePatch(p2, action.biblePatch);
      return { ok: true, summary: `已更新设定圣经：${r.changed.join('、')}${r.renamed.length ? `（同步改名 ${r.renamed.join('、')}）` : ''}。`, result: r };
    }

    case 'generate_directions': {
      const p2 = requireProject(projectId);
      if (!p2.premise) throw new Error('还没有一句话设定，先告诉我故事想法');
      progress('换一批方向', '按当前一句话设定生成新的方向卡');
      const r = await A.generateDirections(p2, p2.premise, { variation: Date.now() });
      saveProject(p2);
      const dirs = r.directions || [];
      return { ok: true, summary: `已换一批方向：${dirs.map((d) => d.name).join(' / ')}。选中的方向可以继续让我生成圣经。`, result: { directions: dirs } };
    }

    case 'generate_bible': {
      const p2 = requireProject(projectId);
      if (!p2.premise) throw new Error('还没有一句话设定，先告诉我故事想法');
      if (runner && typeof runner.create === 'function') {
        const { job, queuedNote } = makeJobSafely(runner, projectId, {
          type: 'bible', title: '生成全书圣经',
          steps: [{ id: 'bible', label: '生成全书圣经与规则卡', params: { direction: p2._direction || r0(p2) } }],
          params: { source: 'assistant' },
        });
        return { ok: true, job, summary: `已开始生成全书圣经与规则卡${queuedNote}，完成后我会在这里告诉你。` };
      }
      progress('生成全书圣经', '重新生成圣经与规则卡（真实模型可能需要 1–2 分钟）');
      const r = await A.generateBible(p2, p2._direction || r0(p2));
      saveProject(p2);
      return { ok: true, summary: `全书圣经已生成：${clean(r.bible?.logline || '', 80)}。`, result: { bible: r.bible } };
    }

    case 'generate_volumes': {
      const p2 = requireProject(projectId);
      if (!p2.bible) throw new Error('还没有全书圣经，先让我生成圣经再规划分卷');
      if (runner && typeof runner.create === 'function') {
        const { job, queuedNote } = makeJobSafely(runner, projectId, {
          type: 'volumes', title: '生成分卷规划',
          steps: [{ id: 'volumes', label: '规划全书分卷结构', params: {} }],
          params: { source: 'assistant' },
        });
        return { ok: true, job, summary: `已开始规划全书分卷${queuedNote}，完成后我会在这里告诉你。` };
      }
      progress('生成分卷规划', '按圣经与目标章数规划分卷结构');
      const r = await A.generateVolumes(p2);
      saveProject(p2);
      return { ok: true, summary: `分卷规划已生成（共 ${(r.volumes || p2.volumes || []).length} 卷）。`, result: { volumes: r.volumes || p2.volumes } };
    }

    case 'generate_rulebook': {
      const p2 = requireProject(projectId);
      if (!p2.bible) throw new Error('还没有全书圣经，先让我生成圣经再生成规则卡');
      if (runner && typeof runner.create === 'function') {
        const { job, queuedNote } = makeJobSafely(runner, projectId, {
          type: 'rulebook', title: '生成规则卡',
          steps: [{ id: 'rulebook', label: '抽取规则卡并严格校验', params: {} }],
          params: { source: 'assistant' },
        });
        return { ok: true, job, summary: `已开始生成规则卡${queuedNote}，完成后我会在这里告诉你。` };
      }
      progress('生成规则卡', '按圣经抽取规则状态、操作与代价，并做严格校验');
      const r = await A.generateRulebook(p2);
      p2.bible = p2.bible || {};
      p2.bible.rulebook = r.rulebook;
      const audit = validateRulebook(p2, { strict: true });
      p2.bible.rulebookAudit = { ok: audit.ok, issues: audit.issues };
      saveProject(p2);
      return { ok: true, summary: `规则卡已生成（${(r.rulebook?.terms || []).length} 个操作、${(r.rulebook?.state || []).length} 个状态；结构校验${audit.ok ? '通过' : '仍有错误'}）。`, result: { rulebook: r.rulebook, audit } };
    }

    case 'relabel_rulebook': {
      const p2 = requireProject(projectId);
      if (!p2.bible?.rulebook?.state?.length) throw new Error('还没有规则卡，先生成规则卡');
      const active = (runner?.list(projectId) || []).find((j) => ['running', 'queued'].includes(j.status));
      if (active) throw new Error(`任务「${active.title}」正在进行，等它结束再整理规则卡（避免写到一半标签变了）`);
      progress('整理规则卡标签', '把状态标签压短并补表现词，数值与 key 不变');
      const r = await A.relabelRulebook(p2);
      p2.bible.rulebook = r.rulebook;
      saveProject(p2);
      return { ok: true, summary: '规则卡标签/表现词已整理；状态 key、初始值和操作效果未改动。', result: r };
    }

    case 'check_rules': {
      const p2 = requireProject(projectId);
      const report = ruleCheckReport(p2);
      const summary = report.ok
        ? `规则检查通过：规则卡结构正确，已检查的 ${Math.min(40, (p2.chapters || []).length)} 章大纲没有账本/叙事/连续性冲突。`
        : `规则检查发现 ${report.issues.length} 个问题：${report.issues.slice(0, 5).map((x) => x.text).join('；').slice(0, 420)}`;
      return { ok: report.ok, summary, result: report };
    }

    case 'outline_one': {
      const p2 = requireProject(projectId);
      if (!p2.bible) throw new Error('还没有全书圣经，先让我生成圣经再列大纲');
      const n = action.chapter;
      const { job, queuedNote } = makeJobSafely(runner, projectId, {
        type: 'outline', title: `生成第${n}章大纲`,
        steps: [{ id: 'outline', label: `第${n}章：生成大纲`, params: { n, force: true } }],
        params: { n, source: 'assistant' },
      });
      return { ok: true, job, summary: `已开始生成第${n}章大纲${queuedNote}，完成后我会在这里告诉你；也可以随时问进度。` };
    }

    case 'outline_batch': {
      const p2 = requireProject(projectId);
      if (!p2.bible) throw new Error('还没有全书圣经，先让我生成圣经再列大纲');
      const { from, to } = action;
      const { job, queuedNote } = makeJobSafely(runner, projectId, {
        type: 'outline-batch', title: from === to ? `生成第${from}章大纲` : `批量生成大纲 ${from}–${to}`,
        steps: buildOutlineSteps({ from, to }, p2.bible?.rulebook ? 1 : 3),
        params: { from, to, source: 'assistant' },
      });
      return { ok: true, job, summary: `已开始批量生成第${from}–${to}章大纲${queuedNote}。` };
    }

    case 'outline_repair': {
      const p2 = requireProject(projectId);
      const n = action.chapter;
      const ch = getChapter(projectId, n);
      if (!ch?.outline) throw new Error(`第${n}章还没有大纲，先让我生成大纲`);
      if (runner && typeof runner.create === 'function') {
        const { job, queuedNote } = makeJobSafely(runner, projectId, {
          type: 'outline-repair', title: `修复第${n}章大纲`,
          steps: [{ id: 'outline_repair', label: `第${n}章：修复大纲冲突（规则/叙事/逻辑）`, params: { n, forceRuleRebuild: true } }],
          params: { n, source: 'assistant' },
        });
        return { ok: true, job, summary: `已开始修复第${n}章大纲${queuedNote}，完成后我会在这里告诉你。` };
      }
      const r = await A.repairOutlineComprehensive(p2, n, { memory, progress, forceRuleRebuild: true });
      if (!r.ok) {
        return {
          ok: false,
          noProgress: r.repaired === 0,
          summary: `${r.notes.join('；')}。需要到大纲页手工修正，或告诉我更具体的改法。`,
          result: r,
        };
      }
      return { ok: true, summary: `${r.notes.join('；')}。`, result: r };
    }

    case 'write_chapter': {
      const p2 = requireProject(projectId);
      if (!p2.bible) throw new Error('还没有全书圣经，先让我生成圣经');
      const n = action.chapter;
      const drafts = action.drafts || 1;
      const ch = getChapter(projectId, n);
      const hasOutline = !!(ch?.outline && (ch.outline.title || (ch.outline.beats || []).length));
      const steps = [];
      if (!hasOutline) steps.push({ id: 'outline', label: `第${n}章：生成大纲`, params: { n } });
      steps.push({ id: 'write', label: `第${n}章：生成正文${drafts > 1 ? `（${drafts}稿选优）` : ''}`, params: { n, drafts } });
      steps.push({ id: 'postprocess', label: `第${n}章：审校并登记记忆`, params: { n } });
      steps.push({ id: 'drift', label: `第${n}章：主线贴合检测`, params: { n } });
      const { job, queuedNote } = makeJobSafely(runner, projectId, {
        type: 'chapter', title: ch?.text?.trim() ? `重写第${n}章` : `生成第${n}章`,
        steps, params: { n, source: 'assistant' },
      });
      return { ok: true, job, summary: `已开始${ch?.text?.trim() ? '重写' : '写'}第${n}章${!!ch?.text?.trim() ? '（旧版会自动留存为历史版本）' : ''}${queuedNote}。` };
    }

    case 'next_chapter':
    case 'batch_write': {
      const p2 = requireProject(projectId);
      if (!p2.bible) throw new Error('还没有全书圣经，先让我生成圣经');
      let from, to;
      if (type === 'next_chapter') { from = action.chapter; to = action.chapter; }
      else { from = action.from; to = action.to; }
      if (type === 'batch_write' || from !== to) {
        const { job, queuedNote } = makeJobSafely(runner, projectId, {
          type: 'batch-write', title: `批量生成第${from}–${to}章`,
          steps: buildBatchWriteSteps({ from, to }, { drafts: 1, review: true, chronicle: true }),
          params: { from, to, options: { drafts: 1, review: true, chronicle: true }, source: 'assistant' },
        });
        return { ok: true, job, summary: `已开始写第${from}–${to}章${queuedNote}，完成后我会告诉你。` };
      }
      return executeAction({ projectId, action: { ...action, type: 'write_chapter', chapter: from }, runner });
    }

    case 'repair_chapter': {
      const p2 = requireProject(projectId);
      const n = action.chapter;
      const ch = getChapter(projectId, n);
      if (!ch?.text?.trim()) throw new Error(`第${n}章还没有正文，没法修复`);
      if (runner && typeof runner.create === 'function') {
        const { job, queuedNote } = makeJobSafely(runner, projectId, {
          type: 'repair-chapter', title: `定点修复第${n}章`,
          steps: [{ id: 'repair_chapter', label: `第${n}章：按审校问题定点修复`, params: { n, maxIssues: action.maxIssues || 4 } }],
          params: { n, maxIssues: action.maxIssues || 4, source: 'assistant' },
        });
        return { ok: true, job, summary: `已开始定点修复第${n}章${queuedNote}，完成后我会在这里告诉你。` };
      }
      const beforeHighs = (ch.review?.issues || []).filter((x) => x.severity === 'high' && x.status !== 'fixed' && x.quoteVerified !== false).length;
      progress(`定点修复第${n}章`, '按审校问题分批修改并复核（可能需要几十秒）');
      const r = await A.repairFromReview(p2, n, { maxIssues: action.maxIssues || 4 });
      saveProject(p2);
      const chAfter = getChapter(projectId, n);
      const afterHighs = (chAfter?.review?.issues || []).filter((x) => x.severity === 'high' && x.status !== 'fixed' && x.quoteVerified !== false).length;
      const appliedCount = r.reverted ? 0 : (r.applied?.length || 0);
      const scoreDropped = r.after != null && r.before != null && r.after < r.before;
      const noProgress = Boolean(r.reverted) || appliedCount === 0 || (scoreDropped && afterHighs >= beforeHighs);
      const resPayload = { ...r, beforeHighs, afterHighs, noProgress };
      if (r.reverted) {
        return { ok: true, noProgress: true, summary: `第${n}章定点修复后复审未改善，已自动回滚原稿（${r.revertReason || '复审变差'}；high 仍为 ${afterHighs} 条），建议到写作页人工审阅。`, result: resPayload };
      }
      if (scoreDropped) {
        return { ok: true, noProgress, summary: `第${n}章定点修复：${r.before} → ${r.after}（应用 ${appliedCount} 处，跳过 ${r.skipped?.length || 0} 处；high ${beforeHighs}→${afterHighs}）。修复后分数反而下降，但改动已保留在版本记录，可在写作页回滚或人工调整。`, result: resPayload };
      }
      if (appliedCount === 0) {
        return { ok: true, noProgress: true, summary: `第${n}章定点修复未能应用修改（应用 0 处，跳过 ${r.skipped?.length || 0} 处；high 仍为 ${afterHighs} 条），建议到写作页人工审阅。`, result: resPayload };
      }
      return { ok: true, noProgress, summary: `第${n}章定点修复完成：${r.before ?? '—'} → ${r.after ?? '—'}（应用 ${appliedCount} 处${r.skipped?.length ? `，跳过 ${r.skipped.length} 处` : ''}；high ${beforeHighs}→${afterHighs}）。`, result: resPayload };
    }

    case 'review_chapter': {
      const p2 = requireProject(projectId);
      const n = action.chapter;
      const ch = getChapter(projectId, n);
      if (!ch?.text?.trim()) throw new Error(`第${n}章还没有正文，先让我写这一章`);
      if (runner && typeof runner.create === 'function') {
        const { job, queuedNote } = makeJobSafely(runner, projectId, {
          type: 'review-chapter', title: `审校第${n}章`,
          steps: [{ id: 'review', label: `第${n}章：主审 + 对抗审并行复核`, params: { n } }],
          params: { n, source: 'assistant' },
        });
        return { ok: true, job, summary: `已开始重新审校第${n}章${queuedNote}，完成后我会在这里告诉你。` };
      }
      progress(`重新审校第${n}章`, '主审 + 对抗审并行复核');
      const r = await A.reviewChapter(p2, n);
      saveProject(p2);
      const high = (r.review?.issues || []).filter((x) => x.severity === 'high' && x.status !== 'fixed').length;
      return { ok: true, summary: `第${n}章审校完成：综合 ${r.review?.composite ?? '—'}/5，high ${high} 条，flags ${(r.flags || []).length} 个。`, result: { review: r.review, flags: r.flags } };
    }

    case 'resume_job': {
      if (!runner || typeof runner.list !== 'function') throw new Error('任务队列不可用');
      const jobs = runner.list(projectId) || [];
      const target = action.jobId
        ? jobs.find((j) => j.id === action.jobId)
        : [...jobs].reverse().find((j) => ['paused', 'failed', 'interrupted'].includes(j.status));
      if (!target) throw new Error('没有暂停/失败/中断的任务可以继续');
      if (target.status === 'done') throw new Error(`任务「${target.title}」已经完成`);
      if (target.status === 'cancelled') throw new Error(`任务「${target.title}」已取消，不能继续；需要的话我重新开一个任务`);
      if (['running', 'queued'].includes(target.status)) throw new Error(`任务「${target.title}」正在运行`);
      const job = runner.resume(target.id);
      return { ok: true, job: runner.get(projectId, target.id) || job, summary: `已继续任务「${target.title}」。如果它再次停在同一处，说「自动处理冲突」，我来修。` };
    }

    case 'resolve_conflict': {
      const r = await autoResolveJob(projectId, action.jobId, runner, onEvent);
      if (!r.ok) return { ok: false, summary: r.error || '没能自动处理', job: r.job || null, result: r };
      return { ok: true, job: r.job, summary: r.summary, result: r };
    }

    case 'cancel_job': {
      if (!runner || typeof runner.list !== 'function') throw new Error('任务队列不可用');
      const jobs = runner.list(projectId) || [];
      const target = action.jobId
        ? jobs.find((j) => j.id === action.jobId)
        : [...jobs].reverse().find((j) => ['running', 'queued', 'paused', 'interrupted', 'failed'].includes(j.status));
      if (!target) throw new Error('没有可取消的任务');
      if (target.status === 'done' || target.status === 'cancelled') throw new Error(`任务「${target.title}」已经结束`);
      await runner.cancel(target.id);
      return { ok: true, job: runner.get(projectId, target.id) || target, summary: `已取消任务「${target.title}」。` };
    }

    default:
      return { ok: true, summary: '' };
  }
}

function r0(p) {
  // 给 generateBible 用：沿用项目已有方向或 undefined
  return p?._direction || undefined;
}

function defaultReplyFor(type) {
  const map = {
    diagnose: '我先看一下当前作品的状态。',
    patch_project: '好的，我来改设定。', update_bible: '好的，我来更新设定圣经。',
    generate_directions: '好，换一批方向。', generate_bible: '好，重新生成全书圣经。', generate_volumes: '好，规划全书分卷。',
    generate_rulebook: '好，重新生成规则卡。', relabel_rulebook: '好，整理规则卡标签。', check_rules: '我检查一下规则卡和账本。',
    outline_one: '好，列这一章大纲。', outline_batch: '好，批量列大纲。', outline_repair: '好，先按规则账本修这章大纲。',
    write_chapter: '好，来写这一章。', next_chapter: '好，写下一章。', batch_write: '好，批量写这几章。',
    repair_chapter: '好，我按审校问题修这一章。', review_chapter: '好，重新审校这一章。',
    resume_job: '好，继续这个任务。', resolve_conflict: '好，我来诊断并处理这个暂停任务。', cancel_job: '好，取消这个任务。',
  };
  return map[type] || '';
}

/**
 * 书稿助手一轮对话：理解意图 → 选白名单动作 → 执行 → 返回 reply + action + job。
 * 用户明确要“新开一本”时转交 chatBookTurn 并返回 contextSwitch:'new'。
 */
export async function assistantTurn({ projectId, messages = [], runner, onEvent = null } = {}) {
  const emit = (ev) => { if (typeof onEvent === 'function') { try { onEvent(ev); } catch {} } };
  const p = requireProject(projectId);
  const history = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && ['user', 'assistant'].includes(m.role) && clean(m.content, 4000))
    .slice(-14)
    .map((m) => ({ role: m.role, content: clean(m.content, 4000) }));
  const lastUser = [...history].reverse().find((m) => m.role === 'user');
  if (!lastUser) throw new Error('先说说想处理什么');

  const diag = diagnoseProject(projectId, { runner });
  const snapshot = projectSnapshot(projectId, diag, runner);
  const res = await chatJSON({
    messages: P.assistantMessages({ snapshot, diagnosis: diagnosisText(diag), history }),
    role: 'outliner', task: 'assistant_plan',
    ctx: { project: p, extra: { messages: history, snapshot, diagnosis: diag } },
    temperature: 0.25,
    maxTokens: 1800,
  });
  // 将书稿助手规划调用纳入项目成本与用量账本（在执行动作前落盘，避免被后续 saveProject 覆盖）
  A.account(p, { ...res, task: res.task || 'assistant_plan' });
  saveProject(p);
  const plan = res.data || {};
  const modelReply = clean(plan.reply, 500);
  let action = normalizeAction(plan.action, p, diag);
  const lastText = lastUser.content || '';
  // 用户明确要求“全部处理完/自动处理/闭环”，或这是（自动继续）轮次 → 本轮动作完成后继续下一轮
  const wantsAll = /(自动继续|全部处理|都处理|全处理|处理完|闭环|全部解决|都解决|所有问题|这些问题|剩余问题|把.{0,8}(问题|冲突|异常).{0,10}(处理|解决|修)|直到.{0,8}(完成|解决|没有))/.test(lastText);
  let autoContinue = plan.autoContinue === true || plan.action?.autoContinue === true || (wantsAll && action.type !== 'none');
  if (action.type === 'none' || action.type === 'new_book') autoContinue = false;

  // 明确要新开一本：交给开书策划，前端会切到“新书”上下文
  if (action.type === 'new_book') {
    emit({ type: 'plan', reply: '', action });
    emit({ type: 'progress', label: '切换到新书开书', detail: '正在整理新书设定卡…' });
    const r = await chatBookTurn({ messages: [lastUser] });
    return {
      reply: r.reply || '好，我们新开一本。先说说想写什么故事？',
      ready: r.ready, brief: r.brief || null, warnings: r.warnings || [],
      contextSwitch: 'new', action: { type: 'new_book' }, projectId, autoContinue: false,
      usage: res.usage, cost: res.cost,
    };
  }

  emit({ type: 'plan', reply: modelReply, action });

  if (action.type === 'none' && action.reason) {
    const reply = modelReply || action.reason;
    return { reply, action: { type: 'none' }, projectId, usage: res.usage, cost: res.cost, autoContinue: false };
  }

  let exec;
  if (action.type !== 'none') emit({ type: 'progress', label: ACTION_LABELS[action.type] || '处理中', detail: '助手正在执行这一步，请稍候…' });
  try {
    exec = await executeAction({ projectId, action, runner, onEvent: emit });
  } catch (e) {
    const status = e.status ? `（${e.status}）` : '';
    exec = { ok: false, error: `${e.message}${status}`, summary: '', job: null };
  }
  if (exec.ok === false || exec.noProgress === true) autoContinue = false;
  const replyParts = [modelReply || defaultReplyFor(action.type)];
  if (exec.summary) replyParts.push(exec.summary);
  if (exec.ok === false && exec.error) replyParts.push(`操作未完成：${exec.error}`);
  const reply = replyParts.filter(Boolean).join('\n').trim().slice(0, 1600);
  return {
    reply: reply || '（我没太听清，可以再具体说一句吗？例如“写下一章”“修一下第 2 章”“处理冲突并继续”。）',
    action,
    result: exec.result !== undefined ? exec.result : null,
    job: exec.job || null,
    ok: exec.ok !== false,
    error: exec.ok === false ? (exec.error || '') : '',
    projectId,
    autoContinue,
    usage: res.usage,
    cost: res.cost,
  };
}

/**
 * 直接执行一个动作（不走 LLM 规划）：前端自动修复暂停任务 / 自动继续循环时调用。
 * action 仍然要经过 normalizeAction 校验，不信任客户端直接给原始参数。
 */
export async function assistantActionTurn({ projectId, action: rawAction, runner, onEvent = null } = {}) {
  const emit = (ev) => { if (typeof onEvent === 'function') { try { onEvent(ev); } catch {} } };
  const p = requireProject(projectId);
  const diag = diagnoseProject(projectId, { runner });
  const action = normalizeAction(rawAction, p, diag);
  if (action.type === 'none' || action.type === 'new_book') {
    const msg = action.type === 'none' ? '没有识别到要执行的自动动作。' : '新开一本需要走开书对话。';
    emit({ type: 'plan', reply: msg, action });
    return { reply: msg, action, result: null, job: null, ok: false, error: msg, projectId, autoContinue: false };
  }
  emit({ type: 'plan', reply: '', action });
  emit({ type: 'progress', label: ACTION_LABELS[action.type] || '处理中', detail: '助手正在自动执行这一步，请稍候…' });
  let exec;
  try {
    exec = await executeAction({ projectId, action, runner, onEvent: emit });
  } catch (e) {
    const status = e.status ? `（${e.status}）` : '';
    exec = { ok: false, error: `${e.message}${status}`, summary: '', job: null };
  }
  const replyParts = [exec.summary || ''];
  if (exec.ok === false && exec.error) replyParts.push(`操作未完成：${exec.error}`);
  return {
    reply: replyParts.filter(Boolean).join('\n').trim() || '已执行。',
    action,
    result: exec.result !== undefined ? exec.result : null,
    job: exec.job || null,
    ok: exec.ok !== false,
    error: exec.ok === false ? (exec.error || '') : '',
    projectId,
    autoContinue: false,
  };
}
