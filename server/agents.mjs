import { chat, chatJSON, addUsage } from './llm.mjs';
import { getConfig, getChapter, saveChapter, getMemory, saveMemory, getMaterials, settingsFingerprint, getProject, saveProject, addChapterCommit, listThemePool, addThemePoolItems, resolveRoleModel, resolveAuxTarget } from './store.mjs';
import { composeTemplate, DIRECTION_ANGLES, GENRE_LIST, PLATFORM_LIST } from './templates.mjs';
import * as P from './prompts.mjs';
import { assembleContext, applyChronicle, bibleBlock, volumeBlock, characterCard, outlineBlock, factActiveAt, authorProfileBlock, annotationsBlock, knowledgeBoundaryBlock } from './memory.mjs';
import { techniqueBlock } from './techniques.mjs';
import { resolveReviewRules, rulesForPrompt, evaluateDeterministicRules, summarizeRuleResults, FLAG_RULE as FLAG_RULE_FOR_TYPE, SEVERITY_WEIGHT } from './rules.mjs';
import { decideVerdict, shouldStopLoop, verdictLabel } from './verdict.mjs';
import { computeStyleStats, styleStatsBlock, styleDeviations } from './stylestat.mjs';
import { runChecks, compositeScore, verifyReviewQuotes, verifyQuote } from './checks.mjs';
import { countWords, nowISO, truncate, uid, shortHash, normalizeOutline, normalizeRulebook, normalizeThemeCard, normalizeVoiceCard, stripScaffoldLines } from './util.mjs';
import { mergeCharacters } from './importer.mjs';
import { validateRulebook, validateOutlineRules, validateOutlineRuleMath, validateOutlineNarrative, priorRuleState, commitRuleState, buildRuleModel, formatRuleIssues, voidOpReason } from './rulebook.mjs';
import { validateOutlineContinuity } from './continuity.mjs';
import { outlineFingerprint, volumeFingerprint } from './chain.mjs';
import { stylePromptBlock, antiAiBlock, analyzeText, compareStyle, findAiParagraphs, styleVarianceReport } from './style.mjs';

/* ---------------- 通用 ---------------- */

export function account(project, result) {
  project.stats = project.stats || { words: 0, cost: 0, calls: 0 };
  project.stats.calls = (project.stats.calls || 0) + 1;
  project.stats.cost = Math.round(((project.stats.cost || 0) + (result.cost || 0)) * 1e6) / 1e6;
  project.stats.tokens = (project.stats.tokens || 0) + (result.usage?.prompt || 0) + (result.usage?.completion || 0);
  project.usageLog = project.usageLog || [];
  project.usageLog.push({
    at: nowISO(),
    model: result.model || '',
    task: result.task || '',
    prompt: result.usage?.prompt || 0,
    completion: result.usage?.completion || 0,
    cost: result.cost || 0,
    ms: result.elapsedMs || 0,
  });
  if (project.usageLog.length > 500) project.usageLog = project.usageLog.slice(-500);
  return project;
}

function castNames(project) {
  const b = project.bible;
  return [...new Set([b?.protagonist?.name, ...(b?.cast || []).map((c) => c.name)].filter(Boolean))];
}

/** 把圣经里的角色落到人物卡（保留人工已编辑的字段） */
function syncCharacters(project, memory) {
  const b = project.bible;
  if (!b) return memory;
  const mem = memory;
  const all = [
    { ...b.protagonist, role: '主角', arc: b.protagonist?.arc },
    ...(b.cast || []),
  ].filter((c) => c?.name);
  for (const c of all) {
    let card = mem.characters.find((x) => x.name === c.name);
    if (!card) {
      card = { id: uid('ch'), name: c.name, anchors: [] };
      mem.characters.push(card);
    }
    card.role = card.role || c.role || '角色';
    card.desire = card.desire || c.desire || '';
    card.flaw = card.flaw || c.flaw || '';
    card.voice = card.voice || c.voice || '';
    card.arc = card.arc || c.arc || '尚未开始变化';
    card.state = card.state || {};
    card.traits = card.traits?.length ? card.traits : [];
  }
  return mem;
}

export function ensureChapterMeta(project, n) {
  let meta = project.chapters.find((c) => c.n === n);
  if (!meta) {
    const vol = (project.volumes || []).find((v) => n >= v.fromChapter && n <= v.toChapter);
    meta = {
      n,
      title: `第${n}章`,
      volumeN: vol?.n || 1,
      status: 'planned',
      stale: false,
      fingerprint: [],
      scores: null,
      flags: [],
      createdAt: nowISO(),
    };
    project.chapters.push(meta);
    project.chapters.sort((a, b) => a.n - b.n);
    saveChapter(project.id, {
      n, title: meta.title, text: '', outline: null, versions: [], currentVersion: 0,
      status: 'planned', updatedAt: nowISO(), wordCount: 0,
    });
  }
  return meta;
}

/* ---------------- 1. 一句话 → 方向 ---------------- */

/** 随机主题 → AI 判断为什么叫这个名字，并生成书名 + 一句话设定（新建长篇用，不挂项目） */
export async function generateThemeInstant({ theme, genre, platform, themeGenre = '', mustWords = [], titleStyle = '' } = {}) {
  const text = String(theme || '').trim();
  if (!text) throw new Error('缺少主题');
  const must = (Array.isArray(mustWords) ? mustWords : [])
    .map((x) => String(x || '').trim()).filter(Boolean).slice(0, 6);

  const run = async (repair = '') => {
    const res = await chatJSON({
      messages: P.themeInstantMessages({ theme: text, genre, platform, themeGenre, mustWords: must, repair, titleStyle }),
      role: 'theme', task: 'theme_instant',
      ctx: { theme: text, genre, platform, mustWords: must, repair: !!repair, titleStyle },
      temperature: repair ? 0.6 : 0.85,
    });
    const d = res.data || {};
    const title = String(d.title || '').replace(/[《》「」『』"'“”]/g, '').trim().slice(0, 30);
    const premise = String(d.premise || '').trim().slice(0, 100);
    const reason = String(d.reason || '').trim().slice(0, 240);
    const anchors = (Array.isArray(d.anchors) ? d.anchors : [])
      .map((x) => String(x || '').trim())
      .filter((a) => a && text.includes(a))
      .slice(0, 4);
    const coverage = anchors.filter((a) => `${title}${premise}`.includes(a)).length;
    const coreKept = !!anchors[0] && `${title}${premise}`.includes(anchors[0]);
    const mustCoverage = must.filter((w) => `${title}${premise}`.includes(w)).length;
    return { title, premise, reason, anchors, coverage, coreKept, mustCoverage, usage: res.usage, cost: res.cost };
  };

  let out = await run();
  let usage = out.usage;
  let cost = out.cost || 0;
  if (!out.title || !out.premise) throw new Error('模型没有返回完整的书名/一句话设定');

  // 主题 tags 是硬锚点：至少保留两个；没有 tags 时才退回 AI 自选的 anchors
  const mustLow = must.length >= 2 && out.mustCoverage < 2;
  const missingAnchors = !must.length && out.anchors.length < 2;
  const lowCoverage = !must.length && !missingAnchors && out.coverage < 2;
  const coreLost = !must.length && !missingAnchors && !out.coreKept;

  if (mustLow || missingAnchors || lowCoverage || coreLost) {
    const repair = mustLow
      ? `主题核心词「${must.join('、')}」在书名/设定里只保留了 ${out.mustCoverage} 个。必须原样保留至少两个，不得偷换概念。`
      : missingAnchors
        ? '上一版没有给出至少 2 个主题核心词（anchors），或 anchors 不在主题原句里。请先列出 2–4 个主题原句中的不可替换核心词，再起名。'
        : coreLost
          ? `第 1 个核心词「${out.anchors[0]}」没有出现在书名或设定里。请重写，让书名或 premise 原样保留它，并至少保留两个核心词。`
          : `上一版 anchors=${out.anchors.join('、')}，但书名/设定只保留了 ${out.coverage} 个；请重写，至少保留两个核心词，不得偷换概念。`;
    const retry = await run(repair);
    usage = addUsage(usage, retry.usage);
    cost += retry.cost || 0;
    if (retry.title && retry.premise) out = { ...retry, usage, cost };
    else out = { ...out, usage, cost };
  }

  if (!out.title || !out.premise) throw new Error('模型没有返回完整的书名/一句话设定');
  if (must.length >= 2 && out.mustCoverage < 2) {
    throw new Error(`AI 两次都没有保留主题核心词（${must.join('、')}），这次输出不可靠；请重试，或把「主题 / 起名」换成更强的模型`);
  }
  return {
    title: out.title,
    premise: out.premise,
    reason: out.reason,
    anchors: out.anchors,
    anchorCoverage: out.coverage,
    coreAnchor: out.anchors[0] || '',
    mustWords: must,
    mustCoverage: out.mustCoverage,
    usage,
    cost,
    warning: out.anchors.length >= 2 && !out.coreKept ? '核心词保留不足，建议手动检查书名与设定' : '',
  };
}

export async function generateDirections(project, premise, opts = {}) {
  const tpl = composeTemplate(project);
  const angleIds = (opts.angles && opts.angles.length) ? opts.angles : ['concept', 'emotion', 'subversion'];
  const angles = angleIds.map((id) => DIRECTION_ANGLES.find((a) => a.id === id)).filter(Boolean);
  const variation = opts.variation || 1;
  const seed = `${Date.now()}-${variation}`;
  const res = await chatJSON({
    messages: P.directionsMessages({
      premise, templateBlock: tpl.block, genreLabel: tpl.genre.label,
      angles, count: mathCount(angles.length), variation,
    }),
    role: 'utility', task: 'directions',
    ctx: { project, extra: { premise, angles: angleIds, seed, variation } },
    temperature: 0.95,
  });
  account(project, res);
  return { directions: res.data.directions || [], conflicts: tpl.conflicts, usage: res.usage, cost: res.cost, variation };
}

function mathCount(n) {
  return Math.max(1, Math.min(6, n));
}

/* ---------------- 2. 圣经 ---------------- */

function isBibleShape(d) {
  return !!(d && typeof d === 'object' && !Array.isArray(d)
    && d.protagonist && typeof d.protagonist === 'object'
    && (Array.isArray(d.worldRules) || Array.isArray(d.mainline)));
}

function bibleFields(b) {
  return [
    ['theme', b?.theme || ''],
    ['conflict', b?.conflict || ''],
    ['endingImage', b?.endingImage || ''],
    ['worldRules', (b?.worldRules || []).join('|')],
    ['mainline', (b?.mainline || []).join('|')],
    ['taboos', (b?.taboos || []).join('|')],
    ['protagonist.desire', b?.protagonist?.desire || ''],
    ['protagonist.flaw', b?.protagonist?.flaw || ''],
  ];
}

function unchangedBibleFields(prev, next) {
  const before = new Map(bibleFields(prev));
  return bibleFields(next)
    .filter(([k, v]) => v && v === before.get(k))
    .map(([k]) => k);
}

export async function generateBible(project, direction) {
  const tpl = composeTemplate(project);
  const config = getConfig();
  // 圣经是全书最大的一次结构化输出；沿用 2200 默认上限会被截断成半截 JSON。
  const bibleMaxTokens = Math.max(6000, Number(config.maxTokens) || 0);
  const prev = project.bible;
  const base = {
    premise: project.premise || direction?.logline || '',
    direction,
    templateBlock: tpl.block,
    genre: tpl.genre,
    povLabel: tpl.pov.label,
    platformLabel: tpl.platform.label,
    authorBlock: authorProfileBlock(config.authorProfile),
  };

  const baseMessages = P.bibleMessages(base);
  const res = await chatJSON({
    messages: baseMessages,
    role: 'outliner', task: 'bible', ctx: { project, extra: { direction } },
    maxTokens: bibleMaxTokens,
  });
  account(project, res);
  let data = res.data;
  let retried = false;
  let totalCost = res.cost || 0;
  let totalUsage = res.usage || { prompt: 0, completion: 0 };

  // 结构校验：真实模型偶尔会把圣经输出成数组，或被 max_tokens 截断。
  if (!isBibleShape(data) || res.truncated) {
    const fix = await chatJSON({
      messages: [
        ...baseMessages,
        { role: 'assistant', content: JSON.stringify(data ?? null).slice(0, 1200) },
        { role: 'user', content: `上一条${res.truncated ? '被截断，' : ''}不是合格的圣经对象：必须是单个 JSON 对象（不能是数组），且包含 logline、theme、worldRules、conflict、protagonist、cast、mainline、taboos、endingImage。请压缩到 1200 字以内重新输出完整对象：themeCard.motifs 最多 2 个、cast 最多 2 个、每个 voiceCard 不超过 4 行、rulebook terms 最多 4 个、state 最多 5 个；不要展开解释，确保 JSON 完整闭合。` },
      ],
      role: 'outliner', task: 'bible', ctx: { project, extra: { direction } },
      temperature: 0.4,
      maxTokens: bibleMaxTokens,
    });
    account(project, fix);
    totalCost += fix.cost || 0;
    totalUsage = addUsage(totalUsage, fix.usage);
    if (isBibleShape(fix.data)) data = fix.data;
    else throw new Error(`模型返回的圣经结构不正确${res.truncated || fix.truncated ? '（输出被截断）' : ''}；已按 ${bibleMaxTokens} tokens 重试。请在设置里把单次最大 tokens 调到 6000+，或换支持长输出的模型`);
  }
  let unchanged = direction && prev ? unchangedBibleFields(prev, data) : [];

  // 真实模型偶尔会"只换卖点、不动冲突/规则/主线"：检测到 3 个以上字段未变就重试一次
  if (direction && prev && unchanged.length >= 3 && config.provider !== 'mock') {
    try {
      const retry = await chatJSON({
        messages: P.bibleMessages({
          ...base,
          retryNote: `以下字段与上一版完全相同：${unchanged.join('、')}。这说明没有跟随选定方向。`,
        }),
        role: 'outliner', task: 'bible', ctx: { project, extra: { direction } },
        temperature: 0.9,
        maxTokens: bibleMaxTokens,
      });
      account(project, retry);
      const better = unchangedBibleFields(prev, retry.data);
      totalCost += retry.cost || 0;
      totalUsage = addUsage(totalUsage, retry.usage);
      if (better.length < unchanged.length) {
        data = retry.data;
        unchanged = better;
        retried = true;
      }
    } catch {}
  }

  if (data?.rulebook) {
    const rb = normalizeRulebook(data.rulebook);
    if (rb) data.rulebook = rb;
    else delete data.rulebook;
  }
  project.bible = {
    ...data,
    castNames: castNames({ bible: data }),
    direction: direction
      ? { name: direction.name || '', angle: direction.angle || null, tone: direction.tone || '' }
      : null,
    generation: { retried, unchanged },
  };

  // 生成期规则卡门禁：缺操作 / 孤儿状态在这里就补齐，不留到大纲阶段才炸。
  // Mock 只做自检不调模型；真实模型最多补两轮。补不动就带着问题返回，不阻断开书。
  let rulebookAudit = null;
  if (project.bible.rulebook) {
    let audit = validateRulebook(project, { strict: true });
    if (!audit.ok && config.provider !== 'mock') {
      for (let attempt = 1; attempt <= 2 && !audit.ok; attempt++) {
        const problems = audit.issues.filter((x) => x.level === 'error').map((x) => `- ${x.where}：${x.message}`).join('\n');
        try {
          const fix = await chatJSON({
            messages: P.rulebookRepairMessages({ project, bibleBlock: bibleBlock(project), issues: problems }),
            role: 'outliner', task: 'rulebook_repair',
            ctx: { project, extra: { attempt } },
            temperature: 0.2,
            maxTokens: Math.max(3000, Number(config.maxTokens) || 0),
          });
          account(project, fix);
          totalCost += fix.cost || 0;
          totalUsage = addUsage(totalUsage, fix.usage);
          const fixed = normalizeRulebook(fix.data?.rulebook || fix.data);
          if (fixed) {
            project.bible.rulebook = fixed;
            audit = validateRulebook(project, { strict: true });
          }
        } catch (e) {
          rulebookAudit = { ok: false, issues: audit.issues, error: e.message };
          break;
        }
      }
    }
    rulebookAudit = rulebookAudit || { ok: audit.ok, issues: audit.issues };
    project.bible.rulebookAudit = rulebookAudit;
  }

  project.bibleHash = shortHash(JSON.stringify(project.bible));
  project.bibleSourceHash = settingsFingerprint(project);
  project.bibleUpdatedAt = nowISO();
  if (project.status !== 'writing') project.status = 'bible';
  const mem = syncCharacters(project, getMemory(project.id));
  saveMemory(project.id, mem);
  // 规则卡不可执行 → 保存现场后停下等人工。带着坏账本继续开书，后面每一章都会被
  // “凭空出现 / 自相矛盾”拦住，写出来的大纲也全是 0 变更。
  if (rulebookAudit && !rulebookAudit.ok && getConfig().provider !== 'mock') {
    const errors = (rulebookAudit.issues || []).filter((x) => x.level === 'error');
    saveProject(project);
    const err = new Error(`规则卡不可执行（${errors.length} 项结构错误），已停在建圣经这一步：${errors.slice(0, 3).map((x) => x.message).join('；')}。请到构思页给操作补上 effects（或重新生成规则卡），再点任务上的「继续」。`);
    err.humanNeeded = true;
    throw err;
  }
  return { bible: project.bible, usage: totalUsage, cost: totalCost, retried, unchanged };
}

/* ---------------- 2.5 从正文反推圣经 ---------------- */

export async function generateBibleFromText(project, sample) {
  const maxTokens = Math.max(6000, Number(getConfig().maxTokens) || 0);
  const res = await chatJSON({
    messages: P.bibleFromTextMessages({ sample: truncate(sample, 14000), title: project.title }),
    role: 'outliner', task: 'bible_from_text',
    ctx: { project, extra: { sample } }, temperature: 0.3, maxTokens,
  });
  account(project, res);
  let data = res.data;
  if (!isBibleShape(data)) {
    throw new Error(`模型返回的圣经结构不正确${res.truncated ? '（输出被截断）' : ''}；已按 ${maxTokens} tokens 生成。请在设置里把单次最大 tokens 调到 6000+，或换支持长输出的模型`);
  }
  if (data?.rulebook) {
    const rb = normalizeRulebook(data.rulebook);
    if (rb) data.rulebook = rb;
    else delete data.rulebook;
  }
  project.bible = {
    ...data,
    castNames: castNames({ bible: data }),
    derivedFromText: true,
    direction: { name: '从正文反推', angle: 'derived', tone: '' },
  };
  project.bibleHash = shortHash(JSON.stringify(project.bible));
  project.bibleSourceHash = settingsFingerprint(project);
  project.bibleUpdatedAt = nowISO();
  if (project.status === 'new') project.status = 'bible';
  const mem = syncCharacters(project, getMemory(project.id));
  saveMemory(project.id, mem);
  return { bible: project.bible, usage: res.usage, cost: res.cost };
}

/* ---------------- 2.6 规则系统生成（不落盘） ---------------- */

export async function generateRulebook(project) {
  if (!project?.bible) throw new Error('先生成全书圣经，再抽规则系统');
  const res = await chatJSON({
    messages: P.rulebookMessages({ project, bibleBlock: bibleBlock(project) }),
    role: 'outliner', task: 'rulebook',
    ctx: { project, extra: {} }, temperature: 0.2,
  });
  account(project, res);
  const rulebook = normalizeRulebook(res.data);
  if (!rulebook) throw new Error('规则系统结构不正确，请重试或换模型');
  return { rulebook, usage: res.usage, cost: res.cost };
}

/**
 * 整理规则卡状态标签：短标签 + 表现词（只改 label/unit/notes/cues，数值与 key 原样保留）。
 * 用于旧作品：规则卡是早期生成的，标签带账本腔、没有 cues，正文无法自然落地。
 */
export async function relabelRulebook(project) {
  const rb = project?.bible?.rulebook;
  if (!rb?.state?.length) throw new Error('还没有规则卡，先生成规则卡再整理');
  const res = await chatJSON({
    messages: P.rulebookRelabelMessages({ project, bibleBlock: bibleBlock(project), rulebook: rb }),
    role: 'utility', task: 'rulebook_labels',
    ctx: { project, extra: {} }, temperature: 0.2,
  });
  account(project, res);
  const updates = new Map((Array.isArray(res.data?.state) ? res.data.state : [])
    .filter((x) => x && x.key)
    .map((x) => [String(x.key).trim(), x]));
  const clean = (v, max) => String(v || '').replace(/[《》「」『』“”"'"]/g, '').replace(/\s+/g, '').trim().slice(0, max);
  const merged = JSON.parse(JSON.stringify(rb));
  merged.state = (rb.state || []).map((s) => {
    const u = updates.get(s.key);
    if (!u) return { ...s };
    const next = { ...s };
    // 去掉书名号/引号；以「的/之」开头的标签是切词切坏的，往后修
    const label = clean(u.label, 6).replace(/^[的之]/, '');
    if (label && [...label].length >= 2) next.label = label;
    const unit = clean(u.unit, 2);
    if (unit) next.unit = unit;
    const notes = String(u.notes || '').replace(/\s+/g, ' ').trim();
    if (notes) next.notes = notes.slice(0, 60);
    if (Array.isArray(u.cues)) next.cues = u.cues;
    return next;
  });
  const normalized = normalizeRulebook(merged) || rb;
  const labels = new Set();
  for (const s of normalized.state) {
    const l = String(s.label || s.key);
    if (labels.has(l)) throw new Error(`整理后状态标签重复：「${l}」，已放弃本次整理`);
    labels.add(l);
  }
  const audit = validateRulebook({ ...project, bible: { ...project.bible, rulebook: normalized } });
  if (!audit.ok) {
    throw new Error(`整理后的规则卡校验未通过：${formatRuleIssues(audit.issues.filter((x) => x.level === 'error'))}`);
  }
  const changed = [];
  for (const s of normalized.state) {
    const before = (rb.state || []).find((x) => x.key === s.key) || {};
    if (String(before.label || '') !== String(s.label || '') || String(before.unit || '') !== String(s.unit || '')) {
      changed.push({ key: s.key, before: before.label || '', after: s.label || '', unit: s.unit || '' });
    }
  }
  return {
    rulebook: normalized,
    changed,
    cues: normalized.state.filter((s) => (s.cues || []).length).map((s) => ({ key: s.key, cues: s.cues })),
    usage: res.usage,
    cost: res.cost,
  };
}

export async function generateThemeCard(project) {
  if (!project?.bible) throw new Error('先生成全书圣经，再抽主题卡');
  const res = await chatJSON({
    messages: P.themeCardMessages({ project, bibleBlock: bibleBlock(project) }),
    role: 'outliner', task: 'theme_card',
    ctx: { project, extra: {} }, temperature: 0.3,
  });
  account(project, res);
  const themeCard = normalizeThemeCard(res.data);
  if (!themeCard) throw new Error('主题卡结构不正确，请重试或换模型');
  return { themeCard, usage: res.usage, cost: res.cost };
}

/* ---------------- 2.5 全局主题池 ---------------- */

export async function generateThemePool(project, { genres, platforms, count = 20 } = {}) {
  const genreIds = GENRE_LIST.map((g) => g.id);
  const platformIds = PLATFORM_LIST.map((p) => p.id);
  const askGenres = (Array.isArray(genres) && genres.length ? genres : genreIds).filter((g) => genreIds.includes(g));
  const askPlatforms = (Array.isArray(platforms) && platforms.length ? platforms : platformIds).filter((p) => platformIds.includes(p));
  const n = Math.min(30, Math.max(1, Number(count) || 20));
  const existing = listThemePool({}).map((x) => x.theme).slice(0, 80);
  const res = await chatJSON({
    messages: P.themePoolMessages({ genres: askGenres, platforms: askPlatforms, existing, count: n }),
    role: 'utility', task: 'theme_pool',
    ctx: { project, extra: { genres: askGenres, platforms: askPlatforms, count: n } },
    temperature: 0.95,
  });
  account(project, res);
  const raw = Array.isArray(res.data?.themes) ? res.data.themes : [];
  const genreSet = new Set(genreIds);
  const platformSet = new Set(platformIds);
  const items = raw.map((x) => ({
    theme: String(x.theme || '').trim(),
    title: String(x.title || '').trim(),
    premise: String(x.premise || '').trim(),
    genre: genreSet.has(x.genre) ? x.genre : (askGenres[0] || ''),
    platforms: (Array.isArray(x.platforms) ? x.platforms : []).filter((p) => platformSet.has(p)),
    tags: Array.isArray(x.tags) ? x.tags.map((t) => String(t)) : [],
    source: 'llm',
  })).filter((x) => x.theme && x.title);
  const r = addThemePoolItems(items);
  return { added: r.added.length, skipped: r.skipped, counts: r.counts, usage: res.usage, cost: res.cost };
}

export async function generateVoiceCards(project) {
  if (!project?.bible) throw new Error('先生成全书圣经，再补声线卡');
  const names = [project.bible.protagonist, ...(project.bible.cast || [])].map((p) => p?.name).filter(Boolean);
  if (!names.length) throw new Error('圣经里还没有有名字的人物');
  const dialogue = [];
  for (const meta of project.chapters.slice(0, 3)) {
    const ch = getChapter(project.id, meta.n);
    if (!ch?.text) continue;
    const lines = quotedDialogue(ch.text, names).slice(0, 8);
    for (const l of lines) dialogue.push(`${l.speaker}：${l.text}`);
    if (dialogue.length >= 16) break;
  }
  const firstN = project.chapters?.[0]?.n;
  const firstText = dialogue.length || !firstN ? '' : (getChapter(project.id, firstN)?.text || '');
  const sample = dialogue.length ? dialogue.slice(0, 16).join('\n') : truncate(firstText, 3000);
  const res = await chatJSON({
    messages: P.voiceCardsMessages({ project, bibleBlock: bibleBlock(project), sample }),
    role: 'outliner', task: 'voice_cards',
    ctx: { project, extra: { sample } }, temperature: 0.4,
  });
  account(project, res);
  const byName = new Map((res.data?.characters || [])
    .filter((c) => c?.name)
    .map((c) => [String(c.name).trim(), normalizeVoiceCard(c.voiceCard)]));
  let updated = 0;
  for (const person of [project.bible.protagonist, ...(project.bible.cast || [])]) {
    if (!person?.name) continue;
    const vc = byName.get(person.name);
    if (vc) { person.voiceCard = vc; updated++; }
  }
  saveProject(project);
  if (!updated) throw new Error('模型没有返回可用的声线卡，请重试或换模型');
  return { bible: project.bible, updated, usage: res.usage, cost: res.cost };
}

/* ---------------- 3. 分卷 ---------------- */

export async function generateVolumes(project) {
  const tpl = composeTemplate(project);
  const res = await chatJSON({
    messages: P.volumesMessages({
      project,
      bibleBlock: bibleBlock(project),
      volumeCount: project.lengthPlan?.volumes || 4,
      targetChapters: project.lengthPlan?.targetChapters || 40,
      templateBlock: tpl.block,
    }),
    role: 'outliner', task: 'volumes', ctx: { project, extra: {} },
  });
  account(project, res);
  project.volumes = (res.data.volumes || []).map((v, i) => ({
    ...v,
    n: v.n || i + 1,
    themeStage: ['正题', '反题', '合题'].includes(v.themeStage) ? v.themeStage : '',
    fromChapter: v.fromChapter || i * 10 + 1,
    toChapter: v.toChapter || (i + 1) * 10,
  }));
  project.volumesBibleHash = project.bibleHash || shortHash(JSON.stringify(project.bible || {}));
  for (const meta of project.chapters) {
    const v = project.volumes.find((x) => meta.n >= x.fromChapter && meta.n <= x.toChapter);
    if (v) meta.volumeN = v.n;
  }
  if (project.status !== 'writing') project.status = 'outlined';
  return { volumes: project.volumes, usage: res.usage, cost: res.cost };
}

/* ---------------- 4. 章节大纲 ---------------- */

/** 当前规则账本：把已累计状态、下限和剩余额度带进大纲提示词，避免模型每章都从初始值重扣 */
export function ruleLedgerPromptBlock(project, n, memory) {
  if (!project?.bible?.rulebook) return '';
  const prior = priorRuleState(project, n, memory);
  const numeric = (prior.model?.states || []).filter((s) => s.kind === 'number');
  if (!numeric.length) return '';
  const lines = numeric.map((s) => {
    const cur = prior.state?.[s.key];
    const floor = s.min != null ? `，下限 ${s.min}` : '';
    const left = s.min != null && Number.isFinite(Number(cur))
      ? `，距下限 ${Math.round((Number(cur) - s.min) * 100) / 100}`
      : '';
    const unknown = prior.uncertain?.has(s.key) ? '（前文不确定）' : '';
    return `· ${s.label}（${s.key}）：当前 ${cur ?? '?'}${floor}${left}${unknown}`;
  });
  const vol = (project.volumes || []).find((v) => n >= v.fromChapter && n <= v.toChapter);
  const remain = vol ? Math.max(1, vol.toChapter - n + 1) : 1;
  return [
    '【当前规则账本（写本章前，硬约束）】',
    ...lines,
    '- stateDelta 写的是从当前值算起的本章净变化，不是从初始值重算。',
    '- 任何状态不得低于下限；额度不够时，改用不消耗该状态的动作（私下确认、只看不说、借他人之口），或使用规则卡里的转机规则。',
    `- 本卷还剩 ${remain} 章（含本章）；同一状态最多消耗 1–2 次，给卷末留余量，不要连续几章用光。`,
    '- 只能用规则卡已有的操作，不得新增规则或例外。',
  ].join('\n');
}

/** 本卷里程碑与已写事件：让模型看到哪些事件已经用过，避免每章重演 */
export function volumeProgressPromptBlock(project, n) {
  const vol = (project.volumes || []).find((v) => n >= v.fromChapter && n <= v.toChapter);
  if (!vol) return '';
  const keyEvents = vol.keyEvents || [];
  const prev = (project.chapters || []).filter((c) => c.n >= vol.fromChapter && c.n < n).slice(-14);
  const used = prev.map((c) => {
    const event = c.newEvent || getChapter(project.id, c.n)?.outline?.newEvent || c.purpose || '';
    return { n: c.n, event };
  }).filter((x) => x.event);
  const lines = [];
  if (keyEvents.length) {
    lines.push(`【本卷里程碑（共 ${keyEvents.length} 个，不是每章任务）】`);
    keyEvents.forEach((e, i) => lines.push(`${i + 1}. ${e}`));
  }
  lines.push(used.length ? '【本卷已经写过的事件（不得重演）】' : '【本卷已经写过的事件】本章是卷首，无');
  used.forEach((x) => lines.push(`第${x.n}章：${x.event}`));
  lines.push('- 本章只能推进一个还没被写过的里程碑，或写已用事件的后果/调查/关系变化；不要把上一章的事件换个说法再演一遍。');
  lines.push(`- 本卷还剩 ${Math.max(1, vol.toChapter - n + 1)} 章（含本章）；状态消耗要给后面留余量。`);
  return lines.join('\n');
}

function prepareOutline(project, n, { ruleRepairBlock = '' } = {}) {
  const memory = getMemory(project.id);
  const chapter = getChapter(project.id, n) || { n, outline: null };
  const tpl = composeTemplate(project);

  const existingTitles = project.chapters
    .filter((c) => c.n !== n && c.title && !/^第\d+章$/.test(c.title))
    .map((c) => c.title)
    .slice(-60);
  const prevSum = (memory.summaries || []).filter((s) => s.n === n - 1)[0];
  const fingerprints = project.chapters
    .filter((c) => c.n < n && c.fingerprint?.length)
    .slice(-20)
    .flatMap((c) => c.fingerprint.map((f) => `第${c.n}章：${f}`));

  const ctx = {
    project, memory, chapter: { ...chapter, n, outline: chapter.outline },
    materials: getMaterials(project.id), config: getConfig(),
  };
  const assembled = assembleContext(ctx);
  const messages = P.outlineMessages({
    project,
    bibleBlock: bibleBlock(project),
    ruleLedgerBlock: ruleLedgerPromptBlock(project, n, memory),
    volumeProgressBlock: volumeProgressPromptBlock(project, n),
    volumeBlock: volumeBlock(project, n),
    contextBlock: assembled.blocks
      .filter((b) => ['关键设定（硬约束）', '活跃伏笔（勿遗忘，时机到要推进）'].includes(b.label))
      .map((b) => `【${b.label}】\n${b.text}`).join('\n\n'),
    fingerprintBlock: fingerprints.slice(-12).join('\n'),
    chapterN: n,
    prevSummary: prevSum?.summary || '',
    templateBlock: tpl.block,
    existingTitles,
    goldenThree: project.settings?.goldenThree !== false,
    ruleRepairBlock,
    authorBlock: authorProfileBlock(ctx.config.authorProfile),
    techniqueBlock: techniqueBlock({ project, chapter: { ...chapter, n }, n }),
    annotationsBlock: annotationsBlock(chapter),
  });
  return { messages, existingTitles, assembled, chapter };
}

/** 清洗章节标题：去掉残符号、括号、书名号、序号后缀、占位词 */
export function cleanChapterTitle(raw) {
  let t = String(raw || '').trim();
  if (!t) return '';
  // 去掉首尾残缺符号（含中文括号、书名号、引号的单边）
  t = t.replace(/^[」』）)\]】》"'"'、·\s]+/, '').replace(/[「『（(\[【《"'"'、·\s]+$/, '');
  // 去掉包裹的书名号/引号
  t = t.replace(/^[《「『"'']+|[》」』"'']+$/g, '');
  // 去掉「第N章」前缀
  t = t.replace(/^第\s*[0-9一二三四五六七八九十百]+\s*章[：:·\s]*/, '');
  // 去掉查重留下的序号后缀 （2）/ (3)
  t = t.replace(/[（(]\s*\d+\s*[)）]\s*$/, '');
  // 去掉占位词
  if (/^(未命名|无标题|章节标题|新章节|待定)$/.test(t)) return '';
  // 去掉残留的中间残缺括号内容（如「宝间）」）
  t = t.replace(/[」』）)】》]/g, '').replace(/[「『（(【《]/g, '');
  // 去掉分隔符两侧多余空白
  t = t.replace(/\s*[·・]\s*/g, '·').replace(/\s+/g, '');
  return t.trim();
}

/** 从大纲内容里提炼一个有事件感的后备标题（不拼地点前缀） */
export function fallbackTitle(outline, n) {
  const beats = Array.isArray(outline?.beats) ? outline.beats : [];
  const pick = (s) => String(s || '').replace(/[，。！？…；：、"“”'‘’（）()《》\s]/g, '').trim();
  // 优先用转折（事件感最强），其次目标、钩子
  for (const b of beats) {
    for (const field of ['turn', 'goal', 'exit_hook']) {
      const raw = pick(b?.[field]);
      if (raw.length >= 4) return raw.slice(0, 8);
    }
  }
  const purpose = pick(outline?.purpose);
  if (purpose.length >= 4) return purpose.slice(0, 8);
  return `第${n}章`;
}

/** 标题与已有标题的重复判断：完全相同或去掉标点后相同都算重复 */
function titleKey(t) {
  return String(t || '').replace(/[\s·・，。！？…；：、"'“”‘’（）()《》【】]/g, '');
}

/**
 * 保证标题唯一。
 * 原则：优先用模型给的标题；撞名时才换角度。
 * 换角度不做机械截断（会断出「拒绝在结论卡上签」这种半句），
 * 而是从 beat 里挑一个**完整短句**（按标点切分自然边界）。
 */
export function uniqueChapterTitle(title, outline, n, existingTitles) {
  const used = new Set((existingTitles || []).map(titleKey).filter(Boolean));
  let base = cleanChapterTitle(title);
  if (!base) base = fallbackTitle(outline, n);
  if (!used.has(titleKey(base))) return base;

  // 撞名：从 beat 的完整短句里找一个未用过的
  const beats = Array.isArray(outline?.beats) ? outline.beats : [];
  const shortClauses = (text) => String(text || '')
    .split(/[，。；！？]/)
    .map((s) => cleanChapterTitle(s))
    .filter((s) => s.length >= 4 && s.length <= 10);
  const candidates = [];
  for (const b of beats) {
    for (const field of ['turn', 'goal', 'obstacle', 'exit_hook']) {
      candidates.push(...shortClauses(b?.[field]));
    }
  }
  candidates.push(...shortClauses(outline?.purpose));

  for (const cand of candidates) {
    const key = titleKey(cand);
    if (key && !used.has(key)) return cand;
  }

  // 用「卷名·N」兜底，但用中文数字，且不再堆叠地名
  const cn = ['', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  for (let i = 2; i <= 10; i++) {
    const cand = `${base}·${cn[i]}`;
    if (!used.has(titleKey(cand))) return cand;
  }
  return `${base}·${n}`;
}

/** 与本章之前所有章节的重演检查（同卷）：只提示，不阻断 */
export function recapIssues(project, n, outline, memory = {}) {
  const issues = [];
  const norm = (s) => String(s || '').replace(/[\s，。；：、,.!?！？"'「」『』（）()]/g, '');
  const bigrams = (s) => {
    const set = new Set();
    for (let i = 0; i + 1 < s.length; i++) set.add(s.slice(i, i + 2));
    return set;
  };
  const sim = (a, b) => {
    const A = bigrams(a);
    const B = bigrams(b);
    if (!A.size || !B.size) return 0;
    let inter = 0;
    for (const x of A) if (B.has(x)) inter++;
    return inter / Math.min(A.size, B.size);
  };

  const vol = (project.volumes || []).find((v) => n >= v.fromChapter && n <= v.toChapter);
  const from = vol?.fromChapter || 1;
  const prevMetas = (project.chapters || []).filter((c) => c.n < n && c.n >= from).slice(-30);
  const curNew = norm(outline.newEvent);
  const curPurpose = norm(outline.purpose);
  const curAll = `${curNew}${curPurpose}`;

  // 卷里程碑映射：同一卷里两章都落在同一条里程碑，说明在重复推进同一个事件
  const keyEvents = (vol?.keyEvents || []).map((k) => norm(k));
  const bestKey = (text) => {
    let idx = -1;
    let score = 0;
    keyEvents.forEach((k, i) => {
      const s = sim(text, k);
      if (s > score) { score = s; idx = i; }
    });
    return score >= 0.18 ? idx : -1;
  };
  const curKey = bestKey(curAll);

  // 实体词：人物名 + 地点 + 已登记设定；地点/设定补尾词（旧货市场后巷 → 后巷）
  const entitySet = new Set();
  const addEntity = (raw, tail = false) => {
    const t = String(raw || '').trim();
    if (!t || t.length < 2) return;
    entitySet.add(t);
    if (tail && t.length >= 4) entitySet.add(t.slice(-2));
  };
  addEntity(project.bible?.protagonist?.name);
  for (const c of project.bible?.cast || []) addEntity(c?.name);
  for (const l of memory.locations || []) addEntity(l?.name, true);
  for (const c of memory.canon || []) addEntity(c?.title, true);
  const entities = [...entitySet];

  let added = 0;
  for (const meta of prevMetas) {
    if (added >= 2) break;
    const p = getChapter(project.id, meta.n)?.outline;
    if (!p) continue;
    const pNew = norm(p.newEvent);
    const pPurpose = norm(p.purpose);
    const pAll = `${pNew}${pPurpose}`;

    const pKey = bestKey(pAll);
    if (curKey >= 0 && pKey === curKey) {
      issues.push({
        level: 'warning', where: 'outline.newEvent',
        message: `本章与第${meta.n}章都在推进卷里程碑第${curKey + 1}条「${(vol.keyEvents[curKey] || '').slice(0, 24)}」；同一里程碑只能落一次，改成后果/调查/新选择`,
      });
      added++;
      continue;
    }

    const shared = entities.filter((e) => curAll.includes(e) && pAll.includes(e));
    if (shared.length >= 2) {
      issues.push({
        level: 'warning', where: 'outline.newEvent',
        message: `本章与第${meta.n}章共享核心元素：${shared.slice(0, 3).join('、')}；可能是同一事件换说法`,
      });
      added++;
      continue;
    }

    const s1 = sim(curNew, pNew);
    const s2 = (!curNew && curPurpose && pPurpose) ? sim(curPurpose, pPurpose) : 0;
    if (s1 >= 0.25 || s2 >= 0.35) {
      issues.push({
        level: 'warning', where: 'outline.newEvent',
        message: `本章新事件与第${meta.n}章高度相似；本卷已经写过，改成后果、调查或新选择`,
      });
      added++;
    }
  }

  const prev = n > 1 ? getChapter(project.id, n - 1) : null;
  if (prev?.outline) {
    // 读/转/借温这类是可重复的规则动作，账本会逐次扣费；只有「破/保」这种
    // 高代价公开动作连续出现时才提示可能是同一场戏重演。
    const repeatSensitive = new Set(['破', '保']);
    const prevOps = new Set((prev.outline.ruleOps || []).map((o) => o.op).filter(Boolean));
    for (const op of outline.ruleOps || []) {
      if (op.op && repeatSensitive.has(op.op) && prevOps.has(op.op)) {
        issues.push({
          level: 'warning', where: 'outline.ruleOps',
          message: `上一章已经用过「${op.op}」，本章再用会重复同一笔代价；确认不是重演`,
        });
        break;
      }
    }
  }
  return issues;
}

/** 模型常把「摸/查/签合同」误挂成读/保；操作自述“未上传/不变”时按规则移除 */
export function sanitizeLooseOps(project, outline) {
  if (!project?.bible?.rulebook || !outline) return outline;
  const notes = [];
  outline.ruleOps = (outline.ruleOps || []).filter((op) => {
    const text = `${op.cost || ''} ${op.state || ''} ${op.target || ''}`;
    if (op.op === '读' && /未上传|不上传|不传|仅手感|只摸|不变|不扣/.test(text)) {
      notes.push('「读」写成仅手感/未上传，已移除；摸器物不需要挂 op');
      return false;
    }
    if (op.op === '保' && /未背书|不背书|不担保|仅条款|不变|不扣/.test(text)) {
      notes.push('「保」写成不背书/仅条款，已移除；只有用窑口信用背书才用「保」');
      return false;
    }
    return true;
  });
  if (notes.length) {
    outline.looseOpAudit = {
      issues: [...new Set(notes)].map((message) => ({ level: 'warning', where: 'outline.ruleOps', message })),
    };
  }
  return outline;
}

/** 模型常只写 op 不写 stateDelta；固定效果由规则卡决定，这里自动补齐（动态效果不补） */
function fillFixedStateDelta(project, outline) {
  if (!project?.bible?.rulebook || !outline) return outline;
  const model = buildRuleModel(project);
  if (!model) return outline;
  const declared = new Set((outline.stateDelta || []).map((d) => d.key));
  const fixed = new Map();
  for (const op of outline.ruleOps || []) {
    const term = model.terms.find((t) => t.name === op.op)
      || model.terms.find((t) => t.name && String(op.rule || '').includes(t.name));
    if (!term) continue;
    for (const e of term.effects || []) {
      if (e.dynamic || e.delta == null) continue;
      fixed.set(e.key, Math.round(((fixed.get(e.key) || 0) + Number(e.delta)) * 100) / 100);
    }
  }
  for (const [key, delta] of fixed) {
    if (declared.has(key) || !delta) continue;
    outline.stateDelta = outline.stateDelta || [];
    outline.stateDelta.push({
      key,
      change: String(delta),
      reason: '按规则操作的固定效果自动登记',
    });
    declared.add(key);
  }
  return outline;
}

function applyOutline(project, n, data, usedTitles) {
  const outline = normalizeOutline(data || {});
  sanitizeLooseOps(project, outline);
  fillFixedStateDelta(project, outline);
  // 篇幅锚定项目计划：真实模型会自作主张写 3200（计划 1400），
  // 导致正文目标字数、压缩阈值、长度检查全部按错的数字走。
  // 偏差超过 25% 就按计划字数纠正，并留审计说明。
  const planWords = Math.round(Number(project.lengthPlan?.wordsPerChapter) || 0);
  if (planWords > 0) {
    const declared = Math.round(Number(outline.targetWords) || 0);
    if (!declared || Math.abs(declared - planWords) > planWords * 0.25) {
      outline.targetWords = planWords;
      outline.wordPlanAudit = { declared: declared || null, used: planWords, reason: '大纲字数与项目计划不一致，已按计划字数' };
    }
  }
  if (!outline.title || !String(outline.title).trim() || /^第\d+章$/.test(String(outline.title).trim())) {
    outline.title = fallbackTitle(outline, n);
  }
  // 传入的旧标题先清洗，避免脏标题（带残符号/序号）继续污染查重
  const rawList = usedTitles instanceof Set ? [...usedTitles] : (usedTitles || []);
  const used = new Set(rawList.map(cleanChapterTitle).filter(Boolean));
  outline.title = uniqueChapterTitle(outline.title, outline, n, [...used]);
  used.add(outline.title);

  const chapter = getChapter(project.id, n) || { n, outline: null };
  const memory = getMemory(project.id);
  if (project.bible?.rulebook) {
    const math = validateOutlineRuleMath(project, { n, outline }, { memory });
    outline.ruleAudit = {
      ok: math.ok,
      issues: math.issues,
      prior: math.prior || null,
      next: math.next || null,
      source: math.source || '',
    };
  }
  const continuity = validateOutlineContinuity(project, { n, outline }, { memory });
  outline.continuityAudit = continuity;
  outline.recapAudit = { issues: recapIssues(project, n, outline, memory) };
  // 记录生成本章时所在卷的指纹，用于检测「卷改了但大纲没重排」
  {
    const vol = (project.volumes || []).find((v) => n >= v.fromChapter && n <= v.toChapter);
    if (vol) outline.volHash = volumeFingerprint(vol);
  }
  chapter.outline = outline;
  chapter.title = outline.title || `第${n}章`;
  chapter.status = 'planned';
  const meta = project.chapters.find((c) => c.n === n);
  if (meta) {
    meta.title = chapter.title;
    meta.hookType = outline.hookType;
    meta.newEvent = outline.newEvent || '';
    meta.volumeStep = outline.volumeStep || 0;
    meta.fingerprint = (outline.beats || []).map((b) => `${b.goal || ''}→${b.turn || ''}`.slice(0, 40));
  }
  saveChapter(project.id, chapter);
  return { outline, chapter };
}

export async function generateOutline(project, n) {
  const meta = ensureChapterMeta(project, n);
  const prep = prepareOutline(project, n);
  const res = await chatJSON({
    messages: prep.messages,
    role: 'outliner', task: 'outline',
    ctx: { project, chapter: { n }, cast: castNames(project), extra: {} },
    // 推理型网关会先吃掉几千 token 再输出 JSON；4000 根本不够，给到 12000
    maxTokens: Math.max(12000, Number(getConfig().maxTokens) || 0),
  });
  account(project, res);
  const { outline, chapter } = applyOutline(project, n, res.data, prep.existingTitles);
  if (!meta.title) meta.title = chapter.title;

  // 生成期全量校验：账本 + 叙事数字 + 连续性；不合格先按账本重建。
  // 物证/知情类检查需要读原文，放在写正文前（reviewOutlineLogic），这里不重复花调用。
  let repairUsage = { prompt: 0, completion: 0 };
  let repairCost = 0;
  let repairedFlag = false;
  let errors = outlineRuleErrors(project, n);
  if (errors.length && project.bible?.rulebook && project.settings?.autoRebuildOutline !== false) {
    const repaired = await regenerateOutlineForRuleConflict(project, n, { maxAttempts: 2 });
    repairUsage = repaired.usage || repairUsage;
    repairCost = repaired.cost || 0;
    repairedFlag = repaired.fixed;
    errors = outlineRuleErrors(project, n);
    if (!errors.length) {
      const ch2 = getChapter(project.id, n);
      return {
        outline: ch2.outline,
        chapter: ch2,
        usage: addUsage(res.usage, repairUsage),
        cost: (res.cost || 0) + repairCost,
        context: prep.assembled,
        repaired: true,
      };
    }
  }
  if (errors.length) {
    const err = new Error(`大纲生成校验未通过：${formatRuleIssues(errors)}。请补规则卡操作或手工修正大纲。`);
    err.ruleIssues = errors;
    throw err;
  }
  const finalCh = getChapter(project.id, n);
  return {
    outline: finalCh?.outline || outline,
    chapter: finalCh || chapter,
    usage: addUsage(res.usage, repairUsage),
    cost: (res.cost || 0) + repairCost,
    context: prep.assembled,
    repaired: repairedFlag,
  };
}

/** 只生成不落盘：给跨章流水线在写正文时预取下一章大纲 */
export async function draftOutline(projectId, n) {
  const project = getProject(projectId);
  if (!project) throw new Error('项目不存在');
  const prep = prepareOutline(project, n);
  const res = await chatJSON({
    messages: prep.messages,
    role: 'outliner', task: 'outline',
    ctx: { project, chapter: { n }, cast: castNames(project), extra: {} },
    maxTokens: Math.max(12000, Number(getConfig().maxTokens) || 0),
  });
  account(project, res);
  return { n, data: res.data, existingTitles: prep.existingTitles, usage: res.usage, cost: res.cost };
}

/** 规则冲突时按当前账本重建大纲；最多尝试 maxAttempts 次，全部失败则恢复原大纲 */
export async function regenerateOutlineForRuleConflict(project, n, { maxAttempts = 2 } = {}) {
  const chapter0 = getChapter(project.id, n);
  if (!chapter0?.outline) throw new Error('本章还没有大纲，无法重建');
  const original = JSON.parse(JSON.stringify(chapter0.outline));
  const originalTitle = chapter0.title;
  const meta0 = project.chapters.find((c) => c.n === n);
  const originalMetaTitle = meta0?.title;
  const memory = getMemory(project.id);
  const collectIssues = () => {
    const ch = getChapter(project.id, n);
    return [
      ...validateOutlineRules(project, ch).issues,
      ...validateOutlineRuleMath(project, ch, { memory }).issues,
      ...validateOutlineContinuity(project, ch, { memory }).issues,
    ].filter((x) => x.level === 'error');
  };
  let issues = collectIssues();
  const attempts = Math.max(1, Math.min(3, Number(maxAttempts) || 2));
  let usage = { prompt: 0, completion: 0 };
  let cost = 0;
  let best = null;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    const baseCh = getChapter(project.id, n);
    if (baseCh) { baseCh.outline = JSON.parse(JSON.stringify(original)); saveChapter(project.id, baseCh); }
    const prior = priorRuleState(project, n, memory);
    const labels = new Map((project.bible?.rulebook?.state || []).map((s) => [s.key, s.label || s.key]));
    const stateText = Object.entries(prior.state || {})
      .filter(([, v]) => v !== '' && v != null)
      .map(([k, v]) => `${labels.get(k) || k}=${v}`).join('，');
    const issueText = issues.map((x, i) => `${i + 1}. [${x.where}] ${x.message}`).join('\n');
    // 主书（暗纹/信用线）专用的补操作提示：只在规则卡真的有这些状态和操作时注入，别的书不沾
    const rbStateLabels = (project.bible?.rulebook?.state || []).map((s) => s.label || s.key);
    const rbTermNames = (project.bible?.rulebook?.terms || []).map((t) => t.name);
    const hasState = (label) => rbStateLabels.some((x) => String(x).includes(label));
    const hasTerm = (name) => rbTermNames.includes(name);
    const bookHints = [
      hasState('回声审查倒计时') && hasTerm('审') ? '- 如果 stateDelta 有「回声审查倒计时」非零变化：必须补一条 op="审" 的 ruleOps；' : '',
      hasState('留痕标记数') && hasTerm('留') ? '- 如果 stateDelta 有「留痕标记数」非零变化：必须补一条 op="留" 的 ruleOps；' : '',
      hasState('队伍积分') && hasTerm('兑') ? '- 如果 stateDelta 有「队伍积分」非零变化：必须补一条 op="兑" 的 ruleOps；' : '',
      hasState('目标刻痕剩余层数') && hasTerm('补') ? '- 如果「目标刻痕剩余层数」会被扣到 0 以下：先补一条 op="补" 的 ruleOps（补刻/重刻，把层数补到足够），再执行读/擦；stateDelta 写本章净变化，不能为负。' : '',
    ].filter(Boolean).join('\n');
    const repairBlock = `【规则冲突修复（最高优先级）】
这是第 ${n} 章的重新生成，不是新章。必须保留原大纲的剧情意图、beat 数量和章末钩子；只修正与规则账本冲突的部分。
当前规则账本（写本章前）：${stateText || '见规则卡'}
冲突：
${issueText || '（无结构错误，但需要重新核对）'}

现有大纲 JSON：
${JSON.stringify(original, null, 2).slice(0, 9000)}

要求：
- 如果只是 stateDelta 数值写错，改成正确的累计值；term.effects 里每个固定变化都要在 stateDelta 里逐项写出。
- 如果 ruleOps 的操作/代价与规则卡不符，替换成规则卡允许的操作与代价（保留这条规则操作）。
- 如果原操作不在规则卡 terms 里（规则卡没为这类剧情事件定义操作），而本章账本状态实际不变：删掉这条 ruleOps，stateDelta 相关项写 0，并在 openQuestions 记一条「剧情涉及「X」，规则卡未定义对应操作，待作者确认」。
- 如果原操作走的是 term.exception（例外分支：无效/落空/反噬）或这次操作没有成功：同样删掉该 ruleOps，stateDelta 写 0，reason 注明「走例外分支，规则卡未登记例外效果，不动账」；例外自带的代价不要自行扣数，写进 openQuestions。
- 如果冲突来自例外分支的「减半/加倍/免除」这类数值（effects 没定义）：把相关 stateDelta 改成 0，reason 写「例外数值未在规则卡定义，待作者确认」，并在 openQuestions 记一条；不要自造 0.5/1.5 这类小数。
- 如果操作成功、但例外只影响其中一项或几项数值：其它项按 effects 照记，被例外影响的项写 0 + openQuestions 说明。
- 如果问题来自对账本的误读（把 initial 当累计、把 ruleOps.state 当 stateDelta、或引用 ruleAudit/日志）：不要为它改剧情；把 ruleOps.state 改成与 effects 一致的数值，并在 stateDelta.reason 里写清与写前账本的关系（如「已含于初始值 7」「已在前文发生」）。
- 如果冲突来自物证状态或连续性（例如物件在前章已锁起/遗失/被夺/损毁，本章却直接使用）：在对应 beat 里补写合法取回/解锁/归还过程，或改用其他在手物件/线索，不能凭空直接使用不可用物证。
- 如果剧情动作本身违反公理，改成本章能合法成立的动作，保留转折、冲突与钩子；
${bookHints}
- 不得新增规则卡里没有的操作，不得让代价凭空消失，不得把累计状态直接重置为初值；
- 输出完整大纲 JSON，不要解释。`;
    const prep = prepareOutline(project, n, { ruleRepairBlock: repairBlock });
    const res = await chatJSON({
      messages: prep.messages,
      role: 'outliner', task: 'outline_rule_repair',
      ctx: { project, chapter: { n }, cast: castNames(project), extra: { attempt } },
      temperature: 0.2,
    });
    account(project, res);
    usage = addUsage(usage, res.usage);
    cost += res.cost || 0;
    const { outline } = applyOutline(project, n, res.data, prep.existingTitles);
    issues = collectIssues();
    // 删 ruleOps/stateDelta 只有在「原操作本来就没生效」时才是合法出路（操作不在规则卡里、
    // 走例外分支、或固定效果全被写成不变）；正常生效的操作删掉就是靠删除规避冲突。
    const voidable = (original.ruleOps || []).every((op) => voidOpReason(project, op));
    if ((original.ruleOps || []).length && !(outline.ruleOps || []).length && !voidable) {
      issues.push({ level: 'error', where: 'outline.ruleOps', message: '重建时删除了原有规则操作；必须保留 ruleOps 并修正代价/数值，不能靠删除规避冲突' });
    }
    if ((original.stateDelta || []).length && !(outline.stateDelta || []).length && !voidable) {
      issues.push({ level: 'error', where: 'outline.stateDelta', message: '重建时删除了原有状态变化；必须保留 stateDelta 并修正为正确累计值' });
    }
    if (!issues.length) {
      return { fixed: true, attempts: attempt, outline, issues: [], usage, cost };
    }
    if (!best || issues.length < best.errorCount) {
      best = { errorCount: issues.length, data: res.data };
    }
    // 下一次重试以原始大纲为剧情基准，只带最新冲突
  }

  // 全部失败：恢复原大纲，避免把更差的候选留在用户面前
  const ch = getChapter(project.id, n);
  ch.outline = original;
  ch.title = originalTitle || ch.title;
  saveChapter(project.id, ch);
  const restoredIssues = collectIssues();
  ch.outline.ruleAudit = {
    ok: !restoredIssues.some((x) => x.level === 'error'),
    issues: restoredIssues,
    prior: priorRuleState(project, n, memory).state,
    next: null,
    source: '恢复原大纲',
  };
  saveChapter(project.id, ch);
  const meta = project.chapters.find((c) => c.n === n);
  if (meta) meta.title = originalMetaTitle || meta.title;
  return { fixed: false, attempts, outline: original, issues, usage, cost, bestErrorCount: best?.errorCount };
}


/** 写前叙事数字校正：beat/themeMove/ruleOps 里的旧数字与账本冲突时，只改数字相关句子。 */
export async function repairOutlineNarrative(project, n, { maxAttempts = 2 } = {}) {
  const chapter0 = getChapter(project.id, n);
  if (!chapter0?.outline) throw new Error('本章还没有大纲，无法校正叙事数字');
  const original = JSON.parse(JSON.stringify(chapter0.outline));
  const originalTitle = chapter0.title;
  const meta0 = project.chapters.find((c) => c.n === n);
  const originalMetaTitle = meta0?.title;
  const memory = getMemory(project.id);
  const check = () => validateOutlineNarrative(project, getChapter(project.id, n));
  let issues = check().issues || [];
  if (!issues.length) return { fixed: true, attempts: 0, outline: original, issues: [], usage: { prompt: 0, completion: 0 }, cost: 0 };
  const attempts = Math.max(1, Math.min(3, Number(maxAttempts) || 2));
  let usage = { prompt: 0, completion: 0 };
  let cost = 0;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    const ch = getChapter(project.id, n);
    if (ch) { ch.outline = JSON.parse(JSON.stringify(original)); saveChapter(project.id, ch); }
    const prior = priorRuleState(project, n, memory);
    const labels = new Map((project.bible?.rulebook?.state || []).map((s) => [s.key, s.label || s.key]));
    const fmt = (obj) => Object.entries(obj || {}).filter(([, v]) => v !== '' && v != null)
      .map(([k, v]) => `${labels.get(k) || k}=${v}`).join('，');
    const issueText = issues.map((x, i) => `${i + 1}. [${x.where}] ${x.message}`).join('\n');
    const repairBlock = `【叙事数字校正（不是重写剧情，最高优先级）】
写前账本：${fmt(prior.state) || '见规则卡'}
写后账本：${fmt(original.ruleAudit?.next) || '见规则卡'}
冲突：
${issueText}

现有大纲 JSON：
${JSON.stringify(original, null, 2).slice(0, 9000)}

要求：
- 保留原大纲的 beat 数量、事件顺序、转折、钩子、mustInclude/mustAvoid 和人物关系；
- 只改与规则状态数字冲突的句子（purpose / beats / themeMove / ruleOps.target / ruleOps.state）以及必要的 ruleOps/stateDelta；
- 正文叙事中的层数、次数、金额必须和上面的写前/写后账本一致；
- 如果剧情需要增加层数/资源，先补一条合法操作（如「补」「审」「兑」「留」）并登记，不得直接假设或重置账本；
- 不得新增规则、人物、事件；不得删除原有 ruleOps/stateDelta；
- 输出完整大纲 JSON，不要解释。`;
    const prep = prepareOutline(project, n, { ruleRepairBlock: repairBlock });
    const res = await chatJSON({
      messages: prep.messages,
      role: 'outliner', task: 'outline_narrative_repair',
      ctx: { project, chapter: { n }, cast: castNames(project), extra: { attempt } },
      temperature: 0.2,
    });
    account(project, res);
    usage = addUsage(usage, res.usage);
    cost += res.cost || 0;
    const { outline } = applyOutline(project, n, res.data, prep.existingTitles);
    const ruleErrors = outlineRuleErrors(project, n);
    const narr = check();
    if (!ruleErrors.length && narr.ok) {
      const ch2 = getChapter(project.id, n);
      ch2.outline.narrativeAudit = {
        ok: true, issues: [], prior: narr.prior, next: narr.next,
        at: nowISO(), source: '叙事数字校正',
      };
      saveChapter(project.id, ch2);
      return { fixed: true, attempts: attempt, outline, issues: [], usage, cost };
    }
    issues = [...ruleErrors, ...(narr.issues || [])];
  }

  const ch = getChapter(project.id, n);
  ch.outline = original;
  ch.title = originalTitle || ch.title;
  ch.outline.narrativeAudit = {
    ok: false, issues, prior: priorRuleState(project, n, memory).state,
    next: original.ruleAudit?.next || null, at: nowISO(), source: '恢复原大纲',
  };
  saveChapter(project.id, ch);
  const meta = project.chapters.find((c) => c.n === n);
  if (meta) meta.title = originalMetaTitle || meta.title;
  return { fixed: false, attempts, outline: original, issues, usage, cost };
}

/** 写正文前的大纲逻辑审校：物证账、知情边界、在场与因果。 */
/**
 * 逻辑审校结果收口（确定性）：
 * - 引文必须能在本章大纲原文里找到（逐字，或去标点/空白后逐字）；找不到的 high 降为 medium；
 * - where 指向 ruleAudit/rulebook/logs 的问题不是本章大纲矛盾（账本数字另有确定性校验）→ 降为 medium 并标 scope='rulebook'；
 * - “如果正文写成…/若台词…”这类假设判断不能判 high；
 * - 首轮通过时也返回全部 issues（含 medium），由调用方落盘供大纲页展示。
 */
export function sanitizeLogicIssues(outline, issues = []) {
  const json = JSON.stringify(outline || {});
  const norm = (s) => String(s || '').replace(/[\s，。！？…；：、,.!?"'“”‘’「」『』（）()《》]/g, '');
  const jsonNorm = norm(json);
  const quoteOk = (q) => {
    const t = String(q || '').trim();
    if (!t) return false;
    if (json.includes(t)) return true;
    const n = norm(t);
    return n.length >= 4 && jsonNorm.includes(n);
  };
  // 指向 stateDelta / ruleOps 的问题，引文必须真的在那个字段里。
  // 真实误报：审校把 ruleOps.state 的 "nightFee+0.5" 当成 stateDelta 的声明（stateDelta 实际是 +1）。
  const fieldText = (where) => {
    const w = String(where || '');
    if (/stateDelta/i.test(w)) return JSON.stringify(outline?.stateDelta || []);
    if (/ruleOps?/i.test(w)) return JSON.stringify(outline?.ruleOps || []);
    return '';
  };
  const inField = (q, field) => {
    if (!field) return true;
    const t = String(q || '').trim();
    if (!t) return false;
    if (field.includes(t)) return true;
    const n = norm(t);
    return n.length >= 4 && norm(field).includes(n);
  };
  const HYPOTHETICAL = /(如果|若|假如|倘若)[^。；\n]{0,12}(正文|写成|写|台词|对白|读者)/;
  const RULE_SCOPE = /^(ruleAudit|rulebook|audit|logs?)\b/i;
  const stats = { total: issues.length, verified: 0, downgraded: 0, rulebook: 0 };
  const out = (Array.isArray(issues) ? issues : []).map((it) => {
    const quoteVerified = quoteOk(it?.quote);
    const field = fieldText(it?.where);
    const fieldOk = inField(it?.quote, field);
    let severity = ['high', 'medium', 'low'].includes(it?.severity) ? it.severity : 'medium';
    let note = '';
    let scope = it?.scope || 'outline';
    if (RULE_SCOPE.test(String(it?.where || ''))) {
      scope = 'rulebook';
      note = '规则卡/账本口径问题，不作为本章大纲阻断';
      if (severity === 'high') { severity = 'medium'; stats.downgraded += 1; }
      stats.rulebook += 1;
    } else if (!quoteVerified || !fieldOk) {
      note = !quoteVerified
        ? (it?.quote ? '引文未在本章大纲中找到，降为提示' : '缺少大纲原文引文，降为提示')
        : `引文不在所引字段（${it?.where}）里，降为提示`;
      if (severity === 'high') { severity = 'medium'; stats.downgraded += 1; }
    }
    if (severity === 'high' && HYPOTHETICAL.test(String(it?.why || ''))) {
      severity = 'medium';
      note = `${note ? `${note}；` : ''}假设性判断（“如果…就…”），不作为硬伤`;
      stats.downgraded += 1;
    }
    if (quoteVerified) stats.verified += 1;
    return { ...it, severity, quoteVerified: quoteVerified && fieldOk, note, scope };
  });
  return { issues: out, ok: !out.some((x) => x.severity === 'high'), stats };
}

export async function reviewOutlineLogic(project, n) {
  const chapter = getChapter(project.id, n);
  if (!chapter?.outline) return { ok: true, issues: [], usage: null, cost: 0, skipped: true };
  const memory = getMemory(project.id);
  const prev = getChapter(project.id, n - 1);
  const summary = (memory.summaries || []).find((s) => Number(s.n) === Number(n) - 1)?.summary || '';
  const prevBlock = [
    summary ? `上一章摘要：${summary}` : '',
    prev?.outline ? `上一章大纲：${JSON.stringify(prev.outline).slice(0, 5000)}` : '',
  ].filter(Boolean).join('\n\n');
  // 最近 3 章的场景骨架（标题 + 每个 beat 的目标→转折→钩子），用于识别“结构复读”
  const recentBlock = [2, 3].map((back) => {
    const ch = getChapter(project.id, n - back);
    if (!ch?.outline) return '';
    const beats = (ch.outline.beats || []).map((b, i) => `${i + 1}) ${b.goal || ''} → ${b.turn || ''}${b.exit_hook ? `；钩子：${b.exit_hook}` : ''}`);
    return `第${n - back}章《${ch.title || ''}》：${beats.join(' / ')}`.slice(0, 900);
  }).filter(Boolean).join('\n');
  const knowledgeBlock = knowledgeBoundaryBlock(project, memory, n, new Set(castNames(project)));
  const ruleLedgerBlock = ruleLedgerPromptBlock(project, n, memory);
  try {
    const res = await chatJSON({
      messages: P.outlineLogicMessages({
        project, outline: chapter.outline, knowledgeBlock, prevBlock, recentBlock, ruleLedgerBlock, chapterN: n,
      }),
      role: 'critic', task: 'outline_logic_review',
      ctx: { project, chapter: { n }, cast: castNames(project), extra: { gate: 'outline_logic' } },
      temperature: 0.1,
      maxTokens: 3000,
    });
    const raw = Array.isArray(res.data?.issues) ? res.data.issues : [];
    const mapped = raw.map((x) => ({
      severity: ['high', 'medium', 'low'].includes(x?.severity) ? x.severity : 'medium',
      type: String(x?.type || 'logic'),
      where: String(x?.where || 'outline').slice(0, 120),
      quote: String(x?.quote || '').slice(0, 300),
      why: String(x?.why || '').slice(0, 600),
      fix: String(x?.fix || '').slice(0, 600),
    })).filter((x) => x.why || x.fix).slice(0, 12);
    const sanitized = sanitizeLogicIssues(chapter.outline, mapped);
    return {
      ok: sanitized.ok,
      issues: sanitized.issues,
      quoteStats: sanitized.stats,
      usage: res.usage || null,
      cost: res.cost || 0,
      skipped: false,
    };
  } catch (e) {
    // 审校模型失败不应阻断写作；记录警告，让正文审校兜底。
    return { ok: true, issues: [], usage: null, cost: 0, skipped: true, warning: e.message };
  }
}

/** 按逻辑审校问题修复大纲；保留 beat 数量、顺序与章末钩子。 */
export async function repairOutlineLogic(project, n, { issues = [], maxAttempts = 2 } = {}) {
  const chapter0 = getChapter(project.id, n);
  if (!chapter0?.outline) throw new Error('本章还没有大纲，无法修复逻辑');
  const original = JSON.parse(JSON.stringify(chapter0.outline));
  const originalTitle = chapter0.title;
  const meta0 = project.chapters.find((c) => c.n === n);
  const originalMetaTitle = meta0?.title;
  const attempts = Math.max(1, Math.min(2, Number(maxAttempts) || 2));
  let usage = { prompt: 0, completion: 0 };
  let cost = 0;
  let lastIssues = issues;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const ch = getChapter(project.id, n);
    if (ch) { ch.outline = JSON.parse(JSON.stringify(original)); saveChapter(project.id, ch); }
    const issueText = lastIssues.map((x, i) => `${i + 1}. [${x.severity}/${x.where}] ${x.why}${x.quote ? `（原文：${x.quote}）` : ''}${x.fix ? `；改法：${x.fix}` : ''}`).join('\n');
    const repairBlock = `【大纲逻辑修复（不是重写剧情，最高优先级）】
在写正文前发现以下物证/知情/在场/因果矛盾：
${issueText || '（未提供具体问题，请按物证与知情边界重新自检）'}

现有大纲 JSON：
${JSON.stringify(original, null, 2).slice(0, 9000)}

要求：
- 保留原大纲的 beat 数量、事件顺序、转折、章末钩子和 mustInclude/mustAvoid；
- 只改与上述矛盾相关的句子；物证缺失/被带走/锁进铁盒后，不能在同一章被拿出使用；必须写清谁持有、在哪、何时转移；
- 角色只能使用其“已知”内的信息；不在场的人不能知道现场细节；
- **按问题类型给合法出路，不要只改词句硬凑**：
  · beat 自相矛盾（同一 beat 写了两件互斥的事/时序颠倒）→ 只改这两句的时序与措辞，保留该 beat 的目标、转折和钩子；两个互斥事实不能同时保留；
  · 知识边界（角色知道未登记的信息）→ 补信息来源（亲眼看到/别人告知/文书），或删掉该知识细节、改成猜疑与试探；
  · 账目与叙事不符（标题/台词里的次数、响数、层数与账本对不上）→ 改叙事里的数字或 stateDelta，二者取一；
  · 场景同构（formula，结构复读）→ 换事件类型或场景：不要又把“押一件→同一家当铺验货→街上遇到被遗忘的人”写一遍；保留本章的卷阶梯功能与章末钩子，换冲突轴/地点/代价呈现方式；
  · 物证链断（既缺失又使用）→ 换一个等价物证，或补一次“取出/移交”的动作，写清位置与持有人；
  · 某条 high 与主线无关、确实无法在不改剧情的前提下解决 → 允许换掉该 beat 的具体物证/手法（保留功能），并在 openQuestions 记一条“待作者确认”；
- 不得新增规则卡没有的规则/操作，不得靠隐藏信息制造反转；
${attempt > 1 ? '- 这是第 2 次修复：上一轮仍有问题，说明只改词句不够。允许替换等价物证/事件细节，但必须保留该 beat 的目标、转折功能和章末钩子；不要为了保留原句而留下硬伤。\n' : ''}- 输出完整大纲 JSON，不要解释。`;
    const prep = prepareOutline(project, n, { ruleRepairBlock: repairBlock });
    const res = await chatJSON({
      messages: prep.messages,
      role: 'outliner', task: 'outline_logic_repair',
      ctx: { project, chapter: { n }, cast: castNames(project), extra: { attempt } },
      temperature: 0.2,
      maxTokens: Math.max(4000, Number(getConfig().maxTokens) || 0),
    });
    account(project, res);
    usage = addUsage(usage, res.usage);
    cost += res.cost || 0;
    const { outline } = applyOutline(project, n, res.data, prep.existingTitles);
    const deterministic = [
      ...validateOutlineRules(project, getChapter(project.id, n)).issues,
      ...validateOutlineRuleMath(project, getChapter(project.id, n), { memory: getMemory(project.id) }).issues,
      ...validateOutlineNarrative(project, getChapter(project.id, n)).issues,
      ...validateOutlineContinuity(project, getChapter(project.id, n), { memory: getMemory(project.id) }).issues,
    ].filter((x) => x.level === 'error');
    const logic = await reviewOutlineLogic(project, n);
    const high = (logic.issues || []).filter((x) => x.severity === 'high');
    if (!deterministic.length && !high.length && !logic.skipped) {
      const ch2 = getChapter(project.id, n);
      ch2.outline.logicAudit = {
        ok: true, issues: logic.issues || [], at: nowISO(), source: '大纲逻辑修复',
      };
      saveChapter(project.id, ch2);
      return { fixed: true, attempts: attempt, outline, issues: [], usage, cost };
    }
    lastIssues = [
      ...deterministic.map((x) => ({ severity: 'high', where: x.where || 'outline', why: x.message, fix: '' })),
      ...(logic.issues || []),
    ];
  }
  const ch = getChapter(project.id, n);
  ch.outline = original;
  // 恢复原大纲时保留本次失败的 logicAudit，让大纲页能直接标红显示未解决的逻辑硬伤
  if (ch.outline && lastIssues.length) {
    ch.outline.logicAudit = {
      ok: false, issues: lastIssues, at: nowISO(), source: '大纲逻辑修复未通过',
    };
  }
  ch.title = originalTitle || ch.title;
  saveChapter(project.id, ch);
  const meta = project.chapters.find((c) => c.n === n);
  if (meta) meta.title = originalMetaTitle || meta.title;
  return { fixed: false, attempts, outline: original, issues: lastIssues, usage, cost };
}

/** 单章大纲综合修复：依次检查并修复规则账本/连续性 → 叙事数字 → 逻辑硬伤。
 * 供 pipeline step 与 assistant 共用，避免诊断报逻辑硬伤却只跑规则重建。 */
export async function repairOutlineComprehensive(project, n, { memory = null, progress = () => {}, errText = '', forceRuleRebuild = false } = {}) {
  const projectId = project.id;
  const mem = memory || getMemory(projectId);
  let ch = getChapter(projectId, n);
  if (!ch?.outline) return { attempted: 0, repaired: 0, failed: 1, ok: false, notes: [`第${n}章还没有大纲`], lastResult: null, usage: { prompt: 0, completion: 0 }, cost: 0 };

  let attempted = 0;
  let repaired = 0;
  let failed = 0;
  const notes = [];
  let lastResult = null;
  let usage = { prompt: 0, completion: 0 };
  let cost = 0;

  const ruleErrs = [
    ...(validateOutlineRules(project, ch).issues || []),
    ...(validateOutlineRuleMath(project, ch, { memory: mem }).issues || []),
    ...(validateOutlineContinuity(project, ch, { memory: mem }).issues || []),
  ].filter((x) => x.level === 'error');
  if (ruleErrs.length) {
    attempted += 1;
    progress(`重建第${n}章大纲`, '按规则账本与连续性修正操作与状态变化（最多尝试 3 次）');
    try {
      const r = await regenerateOutlineForRuleConflict(project, n, { maxAttempts: 3 });
      saveProject(project);
      lastResult = r;
      usage = addUsage(usage, r.usage);
      cost += r.cost || 0;
      if (r.fixed) {
        repaired += 1;
        notes.push(`第${n}章大纲已按规则账本重建并通过校验`);
      } else {
        failed += 1;
        notes.push(`第${n}章大纲重建 ${r.attempts} 次仍未通过：${formatRuleIssues(r.issues || []).slice(0, 160)}`);
      }
    } catch (e) {
      failed += 1;
      notes.push(`第${n}章大纲重建失败：${e.message}`);
    }
  }

  ch = getChapter(projectId, n);
  const narrErrs = (validateOutlineNarrative(project, ch).issues || []).filter((x) => x.level === 'error');
  if (narrErrs.length) {
    attempted += 1;
    progress(`校正第${n}章大纲叙事数字`, '让大纲里的数字与写前账本一致');
    try {
      const r = await repairOutlineNarrative(project, n, { maxAttempts: 2 });
      saveProject(project);
      lastResult = r;
      usage = addUsage(usage, r.usage);
      cost += r.cost || 0;
      if (r.fixed) {
        repaired += 1;
        notes.push(`第${n}章大纲叙事数字已校正`);
      } else {
        failed += 1;
        notes.push(`第${n}章大纲叙事数字 ${r.attempts} 次仍未校正`);
      }
    } catch (e) {
      failed += 1;
      notes.push(`第${n}章大纲叙事数字校正失败：${e.message}`);
    }
  }

  ch = getChapter(projectId, n);
  const logicAll = ch?.outline?.logicAudit?.issues || [];
  const logicHigh = logicAll.filter((x) => x.severity === 'high');
  if (logicHigh.length || /逻辑审校|逻辑硬伤/.test(String(errText || ''))) {
    attempted += 1;
    progress(`修复第${n}章大纲逻辑硬伤`, '按审校问题重写冲突片段并复核');
    try {
      const r = await repairOutlineLogic(project, n, { issues: logicHigh.length ? logicHigh : logicAll, maxAttempts: 2 });
      saveProject(project);
      lastResult = r;
      usage = addUsage(usage, r.usage);
      cost += r.cost || 0;
      if (r.fixed) {
        repaired += 1;
        notes.push(`第${n}章大纲逻辑硬伤已修复`);
      } else {
        failed += 1;
        notes.push(`第${n}章大纲逻辑修复 ${r.attempts} 次仍未通过`);
      }
    } catch (e) {
      failed += 1;
      notes.push(`第${n}章大纲逻辑修复失败：${e.message}`);
    }
  }

  if (attempted === 0 && forceRuleRebuild) {
    attempted += 1;
    progress(`重建第${n}章大纲`, '按规则账本重新校验并优化大纲（最多尝试 3 次）');
    try {
      const r = await regenerateOutlineForRuleConflict(project, n, { maxAttempts: 3 });
      saveProject(project);
      lastResult = r;
      usage = addUsage(usage, r.usage);
      cost += r.cost || 0;
      if (r.fixed) {
        repaired += 1;
        notes.push(`第${n}章大纲已按规则账本重建并通过校验（${r.attempts} 次尝试）`);
      } else {
        failed += 1;
        notes.push(`第${n}章大纲重建 ${r.attempts} 次仍未通过：${formatRuleIssues(r.issues || []).slice(0, 260)}`);
      }
    } catch (e) {
      failed += 1;
      notes.push(`第${n}章大纲重建失败：${e.message}`);
    }
  }

  return { attempted, repaired, failed, ok: failed === 0 && (repaired > 0 || attempted === 0), notes, lastResult, usage, cost };
}

/** 把预取的大纲落到当前 project 对象；标题查重与 ruleAudit 仍走 applyOutline */
export function applyOutlineDraft(project, n, draft) {
  const meta = ensureChapterMeta(project, n);
  const { outline, chapter } = applyOutline(project, n, draft.data, draft.existingTitles || []);
  if (!meta.title) meta.title = chapter.title;
  if (draft.usage || draft.cost) account(project, { usage: draft.usage, cost: draft.cost });
  return { outline, chapter };
}

async function mapPool(items, limit, fn) {
  const results = new Array(items.length);
  let index = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (index < items.length) {
      const i = index++;
      try {
        results[i] = { status: 'fulfilled', value: await fn(items[i], i) };
      } catch (e) {
        results[i] = { status: 'rejected', reason: e };
      }
    }
  });
  await Promise.all(workers);
  return results;
}

/** 批量生成大纲：有规则账本时逐章生成（后一章依赖前一章账本），否则并行 */
/** 生成期大纲确定性校验：账本 + 叙事数字 + 连续性，一次跑全。 */
function outlineRuleErrors(project, n) {
  const ch = getChapter(project.id, n);
  if (!ch?.outline) return [];
  const memory = getMemory(project.id);
  return [
    ...validateOutlineRules(project, ch).issues,
    ...validateOutlineRuleMath(project, ch, { memory }).issues,
    ...validateOutlineNarrative(project, ch).issues,
    ...validateOutlineContinuity(project, ch, { memory }).issues,
  ].filter((x) => x.level === 'error');
}

/**
 * 批量生成大纲：有规则账本时逐章生成（后一章依赖前一章账本），否则并行。
 * skipValid=true 用于「失败后重试/恢复任务」：已通过规则校验的章不重复生成，只补没过的。
 */
export async function generateOutlineBatch(projectId, chapters, { concurrency = 3, skipValid = false } = {}) {
  let project = getProject(projectId);
  if (!project) throw new Error('项目不存在');
  const ns = [...new Set(chapters.map(Number).filter(Boolean))].sort((a, b) => a - b);
  for (const n of ns) ensureChapterMeta(project, n);
  saveProject(project);

  project = getProject(projectId);
  const used = new Set(project.chapters
    .map((c) => c.title)
    .filter((t) => t && !/^第\d+章$/.test(t)));
  const done = [];
  const reused = [];
  const failed = [];
  let cost = 0;
  let usage = { prompt: 0, completion: 0 };
  const hasValidOutline = (n) => {
    const ch = getChapter(projectId, n);
    if (!ch?.outline || (!(ch.outline.beats || []).length && !ch.outline.title)) return false;
    return outlineRuleErrors(project, n).length === 0;
  };

  // 规则账本必须逐章推进：后一章的「当前账本」依赖前一章刚落盘的大纲。
  // 一次性 prepare 所有章节会让它们看到同一份旧账本，从而重复扣同一笔代价。
  if (project.bible?.rulebook) {
    for (const n of ns) {
      try {
        if (skipValid && hasValidOutline(n)) { reused.push(n); continue; }
        const prep = prepareOutline(project, n);
        const res = await chatJSON({
          messages: prep.messages,
          role: 'outliner', task: 'outline',
          ctx: { project, chapter: { n }, cast: castNames(project), extra: {} },
        });
        account(project, res);
        cost += res.cost || 0;
        usage = addUsage(usage, res.usage);
        const applied = applyOutline(project, n, res.data, used);
        if (applied.outline?.title) used.add(applied.outline.title);
        saveProject(project);
        project = getProject(projectId);
        let ruleErrors = outlineRuleErrors(project, n);
        if (ruleErrors.length) {
          const repaired = await regenerateOutlineForRuleConflict(project, n, { maxAttempts: 2 });
          cost += repaired.cost || 0;
          usage = addUsage(usage, repaired.usage);
          project = getProject(projectId);
          if (!repaired.fixed) {
            failed.push(`第${n}章：规则冲突 ${formatRuleIssues(repaired.issues || ruleErrors)}`);
            continue;
          }
          const fixedCh = getChapter(projectId, n);
          if (fixedCh?.title) used.add(fixedCh.title);
          ruleErrors = outlineRuleErrors(project, n);
        }
        if (ruleErrors.length) {
          failed.push(`第${n}章：规则校验未通过 ${formatRuleIssues(ruleErrors)}`);
          continue;
        }
        done.push(n);
      } catch (e) {
        failed.push(`第${n}章：${e.message || '失败'}`);
      }
    }
    saveProject(project);
    if (failed.length) {
      throw new Error(`部分章节大纲失败（已完成 ${done.length + reused.length}/${ns.length}${reused.length ? `，复用 ${reused.join('、')}` : ''}）：${failed.slice(0, 3).join('；')}`);
    }
    return { chapters: done, reused, usage, cost, sequential: true };
  }

  const preps = ns
    .filter((n) => {
      if (!skipValid) return true;
      if (hasValidOutline(n)) { reused.push(n); return false; }
      return true;
    })
    .map((n) => ({ n, ...prepareOutline(project, n) }));

  const settled = await mapPool(preps, concurrency, async (prep) => {
    const res = await chatJSON({
      messages: prep.messages,
      role: 'outliner', task: 'outline',
      ctx: { project, chapter: { n: prep.n }, cast: castNames(project), extra: {} },
    });
    return { n: prep.n, res };
  });

  project = getProject(projectId);
  settled.forEach((item, i) => {
    const n = preps[i].n;
    if (item.status === 'rejected') {
      failed.push(`第${n}章：${item.reason?.message || '失败'}`);
      return;
    }
    const { res } = item.value;
    account(project, res);
    cost += res.cost || 0;
    usage = addUsage(usage, res.usage);
    const applied = applyOutline(project, n, res.data, used);
    if (applied.outline?.title) used.add(applied.outline.title);
    done.push(n);
  });

  saveProject(project);
  if (failed.length) {
    throw new Error(`部分章节大纲失败（已完成 ${done.length + reused.length}/${ns.length}${reused.length ? `，复用 ${reused.join('、')}` : ''}）：${failed.slice(0, 3).join('；')}`);
  }
  return { chapters: done, reused, usage, cost, sequential: false };
}

/* ---------------- 5. 正文 ---------------- */

function buildWriteContext(project, n, { extraInstruction } = {}) {
  const meta = ensureChapterMeta(project, n);
  const memory = getMemory(project.id);
  const chapter = getChapter(project.id, n) || { n };
  if (!chapter.outline) throw new Error('本章还没有大纲，请先生成大纲');

  const tpl = composeTemplate(project);
  const prev = getChapter(project.id, n - 1);
  const prevTail = prev?.text ? truncate(prev.text, 700, true) : '';
  const projectWithPrev = { ...project, chapterN: n, _prevText: prevTail, _memory: memory };

  const assembled = assembleContext({
    project: projectWithPrev, memory, chapter,
    materials: getMaterials(project.id), config: getConfig(), extraInstruction,
  });

  const fingerprints = project.chapters
    .filter((c) => c.n !== n && c.fingerprint?.length)
    .slice(-20)
    .flatMap((c) => c.fingerprint.map((f) => `第${c.n}章：${f}`));

  const targetWords = chapter.outline?.targetWords || project.lengthPlan?.wordsPerChapter || 2400;
  const messages = P.writeMessages({
    project: projectWithPrev,
    bibleBlock: bibleBlock(project),
    volumeBlock: volumeBlock(project, n),
    outlineBlock: outlineBlock(chapter, project.bible?.rulebook),
    contextBlock: assembled.text,
    prevTail,
    fingerprintBlock: fingerprints.slice(-12).join('\n'),
    templateBlock: tpl.block,
    extraInstruction,
    targetWords,
    goldenThree: project.settings?.goldenThree !== false,
    antiAiBlock: antiAiBlock(),
  });

  return { meta, memory, chapter, assembled, targetWords, messages, prevTail };
}

function saveChapterText(project, ctx, text, { source, note }) {
  const chapter = ctx.chapter;
  const oldText = chapter.text || '';
  if (oldText.trim()) {
    chapter.versions = chapter.versions || [];
    chapter.versions.push({
      v: chapter.versions.length + 1, at: nowISO(), source: 'before-regenerate',
      note: '重生成前的自动备份', text: oldText, words: countWords(oldText),
    });
  }
  chapter.versions = chapter.versions || [];
  const v = chapter.versions.length + 1;
  chapter.versions.push({
    v, at: nowISO(), source, note, text, words: countWords(text),
  });
  chapter.currentVersion = v;
  chapter.text = text;
  chapter.status = 'drafted';
  // 记录写这一版正文时所用的大纲指纹，用于检测「大纲后改、正文没跟上」
  chapter.outlineHashAtWrite = outlineFingerprint(chapter.outline);
  const sources = Array.isArray(ctx.assembled?.sources) ? ctx.assembled.sources : [];
  if (sources.length) {
    const seen = new Set();
    chapter.contextSources = sources
      .filter((x) => {
        const key = `${x.kind}:${x.id}`;
        if (!x.id || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 24)
      .map((x) => ({ kind: x.kind, id: x.id, title: x.title || '', type: x.type || '' }));
  }
  const { flags, metrics } = runChecks({ project, chapter, text, memory: ctx.memory });
  chapter.flags = flags;
  chapter.metrics = metrics;
  chapter.updatedAt = nowISO();
  ctx.meta.status = 'drafted';
  ctx.meta.wordCount = countWords(text);
  if (['new', 'bible', 'outlined'].includes(project.status)) project.status = 'writing';
  saveChapter(project.id, chapter);
  return { flags, metrics, version: v };
}

const proseMaxTokens = (targetWords) => Math.max(2000, Math.round((Number(targetWords) || 0) * 3.2));

export async function writeChapter(project, n, { onDelta, signal, extraInstruction, chapterOverride } = {}) {
  const ctx = buildWriteContext(project, n, { extraInstruction });
  if (chapterOverride) ctx.chapter = chapterOverride;
  let res = await chat({
    messages: ctx.messages,
    role: 'writer',
    stream: !!onDelta,
    onDelta,
    signal,
    task: 'prose',
    ctx: { project, chapter: ctx.chapter, seed: `${n}-${Date.now()}`, text: ctx.chapter.text || '' },
    // 中文 1 字约 1–1.5 token；推理型网关还会先烧几千 token，留 3.2 倍余量
    maxTokens: proseMaxTokens(ctx.targetWords),
  });
  account(project, res);

  let text = res.text.trim();
  if (!text) throw new Error('模型没有返回正文（可能是输出额度被推理占满或请求被截断）；请重试或换非推理模型');
  // 大纲脚手架（「留问：…」「主题动作：…」这类给作者看的提示）偶尔会被原样写进正文：整行删掉
  const scaffoldStrip = stripScaffoldLines(text);
  if (scaffoldStrip.removed.length) text = scaffoldStrip.text.trim();
  let scaffoldNote = scaffoldStrip.removed.length ? `，已删 ${scaffoldStrip.removed.length} 行大纲脚手架` : '';
  let usage = res.usage;
  let cost = res.cost || 0;
  let lengthRetried = false;

  // 正文明显偏短时，完整重写一次补足；不拼接、不改变 beat 顺序，避免结尾被续写带偏
  const target = ctx.targetWords || project.lengthPlan?.wordsPerChapter || 2400;
  let words = countWords(text);
  if (!res.truncated && words > 0 && words < target * 0.8) {
    try {
      const lengthInstruction = `${extraInstruction ? `${extraInstruction}\n` : ''}上一版正文只有 ${words} 字，目标 ${target} 字。请重写完整本章，补足到 ${Math.round(target * 0.9)}–${Math.round(target * 1.1)} 字；补足的是场景细节、动作、对话和因果过渡，不得重复前文、不得改变 beat 顺序和章末钩子。`;
      const retryCtx = buildWriteContext(project, n, { extraInstruction: lengthInstruction });
      if (chapterOverride) retryCtx.chapter = chapterOverride;
      const retry = await chat({
        messages: retryCtx.messages,
        role: 'writer',
        stream: false,
        signal,
        task: 'prose',
        ctx: { project, chapter: retryCtx.chapter, seed: `${n}-len-${Date.now()}`, text: retryCtx.chapter.text || '' },
        maxTokens: proseMaxTokens(retryCtx.targetWords),
      });
      account(project, retry);
      usage = addUsage(usage, retry.usage);
      cost += retry.cost || 0;
      lengthRetried = true;
      const retryText = (retry.text || '').trim();
      if (retryText && !retry.truncated) {
        const retryWords = countWords(retryText);
        const distance = (w) => Math.abs(w - target);
        if (retryWords > 0 && distance(retryWords) < distance(words)) {
          res = retry;
          text = retryText;
          words = retryWords;
        }
      }
    } catch {
      // 补写失败不影响第一版；保留已生成正文
    }
  }

  /**
   * 超长压缩：真实模型经常无视目标字数（goldset 实测：目标 1400 字写出 2916 字）。
   * 最多压两轮（模型一次常压不到目标：实测 809 字稿要求 690 仍给 800+）；
   * 每轮都必须同时满足：
   * - 压后字数落在目标的 0.75–1.15 倍
   * - 确定性告警不增加（坏度不升）
   * - outline.mustRegex 硬契约仍然命中
   * 任一条不满足就保留原稿，宁可贵一点字数也不破坏契约。
   */
  let compressNote = '';
  const compressAudit = [];
  if (!res.truncated && words > target * 1.3 && project.settings?.compressOverlong !== false) {
    const lo = Math.round(target * 0.85);
    const hi = Math.round(target * 1.05);
    const beforeBad = compressionBadness(runChecks({ project, chapter: ctx.chapter, text, memory: ctx.memory }).flags);
    const patterns = Array.isArray(ctx.chapter?.outline?.mustRegex) ? ctx.chapter.outline.mustRegex : [];
    let base = text;
    let guardHint = '';
    let forceHint = '';
    for (let attempt = 1; attempt <= 2; attempt++) {
      const baseWords = countWords(base);
      if (baseWords <= hi) break;
      try {
        const compress = await chat({
          messages: [
            {
              role: 'system',
              content: '你是中文长篇小说的资深编辑，只做压缩，不新增情节、不改人物关系、不改任何数字。',
            },
            {
              role: 'user',
              content: [
                `【任务】把下面这章正文压缩到 ${lo}–${hi} 字（当前 ${baseWords} 字，必须删掉至少 ${Math.max(1, baseWords - hi)} 字，超过 ${hi} 字视为失败）。`,
                '必须保留：beat 顺序、章末钩子、所有对话与关键动作、所有数字与账本/物证/规则相关句子（含状态名与变化后的数值）。',
                '可以删：重复的景物描写、形容词堆叠、解释性心理、同义反复的过渡句；必要时整段删除最不重要的场景描写。',
                '不要合并场景，不要改人名，不要新增或删掉任何一笔交易/规则操作。',
                guardHint,
                forceHint,
                '只输出压缩后的正文，不要标题、不要说明。',
                '',
                `【正文】`,
                truncate(base, 16000),
              ].filter(Boolean).join('\n'),
            },
          ],
          role: 'writer', stream: false, signal,
          task: 'compress',
          ctx: { project, chapter: ctx.chapter, seed: `${n}-compress-${attempt}-${Date.now()}`, text: base },
          temperature: attempt === 1 ? 0.15 : 0.2,
          maxTokens: Math.max(3000, Math.round(hi * 2.6)),
        });
        account(project, compress);
        usage = addUsage(usage, compress.usage);
        cost += compress.cost || 0;
        const compressed = (compress.text || '').trim();
        const cw = countWords(compressed);
        compressAudit.push({ attempt, from: baseWords, to: cw, truncated: !!compress.truncated });
        if (!compressed || compress.truncated) break;
        const within = cw >= target * 0.75 && cw <= target * 1.15;
        if (within) {
          const afterBad = compressionBadness(runChecks({ project, chapter: ctx.chapter, text: compressed, memory: ctx.memory }).flags);
          const contractOk = patterns.every((raw) => {
            try { return new RegExp(String(raw)).test(compressed); } catch { return true; }
          });
          if (afterBad <= beforeBad && contractOk) {
            text = compressed;
            words = cw;
            compressNote = `已压缩到 ${cw} 字`;
            break;
          }
          // 字数达标但账本/契约被压坏：保持原稿 text 作为底稿重试（避免拿缺数字坏稿重压或因 baseWords<=hi 直接 break）
          if (attempt === 1) {
            base = text;
            guardHint = '注意：上一版压缩把账本/关键数字写丢了。这一轮必须从原稿重新压缩，原样保留所有含数字、状态名、物证、金额、笔数的句子，删描写而不是删事实。';
            compressAudit[compressAudit.length - 1].guardFailed = true;
            continue;
          }
          break;
        }
        // 还没进区间：只要确实变短了就继续第二轮，并明确告诉模型还差多少字；
        // 真实实测模型第一轮只删了 88 字（1995→1907），旧逻辑按 0.95 停手，结果 42% 超长留到成稿。
        if (attempt >= 2 || cw >= baseWords) break;
        base = compressed;
        forceHint = `上一轮只压到 ${cw} 字（要求 ≤ ${hi}），还差 ${Math.max(1, cw - hi)} 字。这一轮必须整段删除最不重要的场景、重复的景物描写和解释性心理，至少删掉 ${Math.max(1, cw - hi)} 字；不要只改词或删单个形容词。`;
      } catch {
        break; // 压缩失败不影响原稿
      }
    }
    if (compressAudit.length) {
      ctx.chapter.compressAudit = { target, lo, hi, attempts: compressAudit, accepted: !!compressNote };
    }
  }

  const { flags, metrics } = saveChapterText(project, ctx, text, { source: 'generated', note: `模型生成${compressNote ? `（${compressNote}）` : ''}${scaffoldNote}` });
  if (res.truncated) {
    flags.push({ type: 'length', severity: 'high', detail: '正文达到输出上限被截断，结尾可能不完整；建议调高「单次最大 tokens」后重新生成本章' });
    ctx.chapter.flags = flags;
    saveChapter(project.id, ctx.chapter);
  }
  return { text, flags, metrics, truncated: !!res.truncated, lengthRetried, usage, cost, context: ctx.assembled };
}

const DRAFT_VARIATIONS = [
  '多稿第1稿：保持当前节奏，重点把人物动作、场景细节和对话写实。',
  '多稿第2稿：事实、beat 顺序不变，换一种开场与叙述切入，强化章末钩子。',
  '多稿第3稿：更克制，减少解释和心理说明，增加潜台词、留白与短句。',
];

export async function writeChapterDrafts(project, n, { count = 2, onDraft, signal } = {}) {
  const ctx = buildWriteContext(project, n);
  const drafts = [];
  let totalCost = 0;
  let totalUsage = { prompt: 0, completion: 0 };
  const total = Math.max(1, Math.min(3, count));
  let finished = 0;

  // 多稿上下文相同、互不依赖，并行生成；写库与选稿仍在主流程串行完成
  const settled = await mapPool(
    Array.from({ length: total }, (_, i) => i),
    Math.min(total, 3),
    async (i) => {
      if (signal?.aborted) throw new Error('aborted');
      const res = await chat({
        messages: [...ctx.messages, { role: 'user', content: DRAFT_VARIATIONS[i % DRAFT_VARIATIONS.length] }],
        role: 'writer',
        stream: false,
        signal,
        task: 'prose_draft',
        ctx: { project, chapter: ctx.chapter, seed: `draft-${i + 1}-${Date.now()}`, text: '' },
        maxTokens: proseMaxTokens(ctx.targetWords),
        temperature: 0.8 + i * 0.08,
      });
      account(project, res);
      finished += 1;
      onDraft?.(finished, total);
      return { i, res };
    },
  );

  const failures = [];
  for (const item of settled) {
    if (item.status === 'rejected') { failures.push(item.reason); continue; }
    const { i, res } = item.value;
    totalCost += res.cost || 0;
    totalUsage = addUsage(totalUsage, res.usage);
    const text = (res.text || '').trim();
    if (!text) { failures.push(new Error(`第${i + 1}稿为空`)); continue; }
    drafts.push({ index: i + 1, text, style: analyzeText(text) });
  }
  drafts.sort((a, b) => a.index - b.index);
  if (signal?.aborted) throw new Error('aborted');
  if (!drafts.length) throw new Error(`多稿生成失败：${failures[0]?.message || '没有产生任何草稿'}`);

  let chosen = 1;
  let reason = '';
  try {
    const judge = await chatJSON({
      messages: P.judgeDraftsMessages({
        project,
        bibleBlock: bibleBlock(project),
        outlineBlock: outlineBlock(ctx.chapter, project.bible?.rulebook),
        drafts: drafts.map((d) => ({ index: d.index, text: truncate(d.text, 5000) })),
        platformLabel: composeTemplate(project).platform.label,
      }),
      role: 'critic',
      task: 'judge_drafts',
      ctx: { project, chapter: ctx.chapter, extra: { drafts: drafts.map((d) => ({ index: d.index, text: truncate(d.text, 3000) })) } },
      temperature: 0.2,
    });
    account(project, judge);
    totalCost += judge.cost || 0;
    totalUsage = addUsage(totalUsage, judge.usage);
    chosen = Number(judge.data?.chosen) || 1;
    reason = judge.data?.reason || '';
  } catch {
    reason = '';
  }

  if (!drafts.length) throw new Error('多稿生成失败：没有产生任何草稿');
  if (!Number.isInteger(chosen) || chosen < 1) chosen = drafts[0].index;
  let chosenDraft = drafts.find((d) => d.index === chosen);
  if (!chosenDraft) { chosenDraft = drafts[0]; chosen = chosenDraft.index; }

  // 评审失败时按本地指标兜底：AI 腔越少、文风偏差越小、告警越少越好
  if (!reason) {
    let bestScore = -Infinity;
    drafts.forEach((d) => {
      const { flags } = runChecks({ project, chapter: { ...ctx.chapter, text: d.text }, text: d.text, memory: ctx.memory });
      const dev = project.styleProfile ? compareStyle(d.style, project.styleProfile).length : 0;
      const score = -(d.style.clicheTotal * 2) - dev * 2 - flags.length;
      if (score > bestScore) { bestScore = score; chosen = d.index; }
    });
    chosenDraft = drafts.find((d) => d.index === chosen) || drafts[0];
    chosen = chosenDraft.index;
    reason = '评审调用失败，按本地文风与确定性指标选择';
  }
  const oldText = ctx.chapter.text || '';
  if (oldText.trim()) {
    ctx.chapter.versions = ctx.chapter.versions || [];
    ctx.chapter.versions.push({
      v: ctx.chapter.versions.length + 1, at: nowISO(), source: 'before-regenerate',
      note: '多稿生成前的自动备份', text: oldText, words: countWords(oldText),
    });
  }
  const variance = drafts.length > 1
    ? styleVarianceReport(drafts, { threshold: Number(project.settings?.styleVarianceThreshold) || 0.82 })
    : null;
  ctx.chapter.versions = ctx.chapter.versions || [];
  let chosenVersion = null;
  for (const d of drafts) {
    const v = ctx.chapter.versions.length + 1;
    ctx.chapter.versions.push({
      v, at: nowISO(), source: `draft-${d.index}`,
      note: `多稿 #${d.index}${d.index === chosen ? '（选中）' : ''}`,
      text: d.text, words: countWords(d.text),
    });
    if (d.index === chosen) chosenVersion = v;
  }
  ctx.chapter.currentVersion = chosenVersion;
  ctx.chapter.text = chosenDraft.text;
  ctx.chapter.status = 'drafted';
  const { flags, metrics } = runChecks({ project, chapter: ctx.chapter, text: chosenDraft.text, memory: ctx.memory });
  ctx.chapter.flags = flags;
  ctx.chapter.metrics = metrics;
  if (variance) ctx.chapter.styleVariance = { at: nowISO(), ...variance };
  ctx.chapter.updatedAt = nowISO();
  ctx.meta.status = 'drafted';
  ctx.meta.wordCount = countWords(chosenDraft.text);
  if (['new', 'bible', 'outlined'].includes(project.status)) project.status = 'writing';
  saveChapter(project.id, ctx.chapter);

  return {
    text: chosenDraft.text,
    flags,
    metrics,
    usage: totalUsage,
    cost: totalCost,
    chosen,
    reason,
    variance,
    versions: drafts.map((d) => ({ index: d.index, words: countWords(d.text), cliche: d.style.clicheTotal, chosen: d.index === chosen })),
    context: ctx.assembled,
  };
}

export async function continueChapter(project, n, { onDelta, signal, targetWords = 700 } = {}) {
  const memory = getMemory(project.id);
  const chapter = getChapter(project.id, n);
  if (!chapter?.text) throw new Error('本章还没有正文，无法续写');
  const tpl = composeTemplate(project);
  const assembled = assembleContext({ project: { ...project, _prevText: '' }, memory, chapter, materials: getMaterials(project.id), config: getConfig() });

  const res = await chat({
    messages: P.continueMessages({
      project: { ...project, chapterN: n },
      lastText: truncate(chapter.text, 1200, true),
      outlineBlock: outlineBlock(chapter, project.bible?.rulebook),
      contextBlock: assembled.text,
      templateBlock: tpl.block,
      targetWords,
    }),
    role: 'writer', stream: !!onDelta, onDelta, signal,
    ctx: { project, chapter, text: chapter.text, seed: `cont-${Date.now()}` },
  });
  account(project, res);

  chapter.text = `${chapter.text}\n\n${res.text.trim()}`;
  chapter.status = 'drafted';
  chapter.versions = chapter.versions || [];
  const cv = chapter.versions.length + 1;
  chapter.versions.push({ v: cv, at: nowISO(), source: 'continued', note: '续写', text: chapter.text, words: countWords(chapter.text) });
  chapter.currentVersion = cv;
  const { flags, metrics } = runChecks({ project, chapter, text: chapter.text, memory });
  chapter.flags = flags;
  chapter.metrics = metrics;
  const meta = project.chapters.find((c) => c.n === n);
  if (meta) { meta.status = 'drafted'; meta.wordCount = countWords(chapter.text); }
  if (['new', 'bible', 'outlined'].includes(project.status)) project.status = 'writing';
  saveChapter(project.id, chapter);
  return { text: chapter.text, flags, metrics, usage: res.usage, cost: res.cost };
}

/* ---------------- 6. 审校 ---------------- */

export async function reviewSnapshot(project, chapter, { previousIssues = [], repairSummary = '', signal } = {}) {
  const memory = getMemory(project.id);
  if (!chapter?.text) throw new Error('本章还没有正文');
  const tpl = composeTemplate(project);
  const { flags } = runChecks({ project, chapter, text: chapter.text, memory });

  const charBlock = (memory.characters || [])
    .filter((c) => (chapter.outline?.cast || []).includes(c.name) || c.role === '主角')
    .map((c) => characterCard(c, { memory, asOf: chapter.n }))
    .join('\n\n');

  const config = getConfig();
  const factBlock = (memory.facts || [])
    .filter((f) => f.status === 'active' && factActiveAt(f, chapter.n))
    .slice(-20)
    .map((f) => `· ${f.subject}｜${f.predicate}：${f.object}（第${f.chapter}章）`)
    .join('\n');
  const castSet = new Set([...(chapter.outline?.cast || []), ...(chapter.outline?.beats || []).map((b) => b.pov)].filter(Boolean));
  const knowledgeBlock = knowledgeBoundaryBlock(project, memory, chapter, castSet);
  const reviewRules = resolveReviewRules(project);
  const priorChapters = (project.chapters || [])
    .filter((c) => Number(c.n) < Number(chapter.n))
    .sort((a, b) => Number(a.n) - Number(b.n));
  const styleStats = computeStyleStats({
    chapters: priorChapters.map((c) => getChapter(project.id, c.n)?.text || '').filter(Boolean),
    titles: (project.chapters || []).map((c) => c.title).filter(Boolean),
    stopwords: (memory.characters || []).map((c) => c.name).filter(Boolean),
  });
  const styleIssues = styleDeviations(styleStats, chapter.text);
  const ruleEvaluation = evaluateDeterministicRules({ rules: reviewRules, flags, styleIssues });
  const shared = {
    project,
    chapter,
    text: truncate(chapter.text, 12000),
    bibleBlock: bibleBlock(project),
    characterBlock: charBlock,
    factBlock,
    knowledgeBlock,
    templateBlock: tpl.block,
    styleBlock: stylePromptBlock(project.styleProfile),
    deterministic: flags,
    authorBlock: authorProfileBlock(config.authorProfile),
    previousIssues,
    repairSummary,
    reviewRulesBlock: rulesForPrompt(reviewRules),
    styleStatsBlock: styleStatsBlock(styleStats),
  };
  const reviewMaxTokens = Math.max(5000, Number(config.maxTokens) || 0);

  const tasks = [
    chatJSON({
      messages: P.reviewMessages(shared),
      role: 'critic', task: 'review', ctx: { project, chapter, extra: {} }, temperature: 0.3,
      maxTokens: reviewMaxTokens, signal,
    }),
  ];
  if (config.dualReview !== false) {
    tasks.push(chatJSON({
      messages: P.adversaryMessages(shared),
      role: 'adversary', task: 'adversary', ctx: { project, chapter, extra: {} }, temperature: 0.4,
      maxTokens: reviewMaxTokens, signal,
    }));
  }

  const settled = await Promise.allSettled(tasks);
  const okList = settled.filter((s) => s.status === 'fulfilled').map((s) => s.value);
  if (!okList.length) throw new Error(settled[0]?.reason?.message || '审校失败');
  for (const r of okList) account(project, r);

  const reviews = okList.map((r) => r.data);
  const usage = okList.reduce((a, r) => addUsage(a, r.usage), { prompt: 0, completion: 0 });
  let cost = okList.reduce((a, r) => a + (r.cost || 0), 0);

  let disagreement = null;
  let third = null;
  let thirdError = '';
  if (reviews.length > 1 && config.thirdVote !== false) {
    disagreement = reviewDisagreement(reviews, {
      dimThreshold: Number(config.thirdVoteDimThreshold) || 1,
      totalThreshold: Number(config.thirdVoteThreshold) || 0.8,
    });
    if (disagreement.disputed) {
      try {
        const res = await chatJSON({
          messages: P.thirdVoteMessages({
            ...shared,
            reviewA: reviews[0],
            reviewB: reviews[1],
            disputedDims: disagreement.askDims,
          }),
          role: 'critic', task: 'third_vote',
          ctx: { project, chapter, extra: { disputedDims: disagreement.askDims } },
          temperature: 0.2,
          maxTokens: Math.max(3000, Number(config.maxTokens) || 0),
          signal,
        });
        account(project, res);
        third = res.data;
        cost += res.cost || 0;
      } catch (e) {
        thirdError = e.message;
      }
    }
  }

  const review = reviews.length > 1
    ? mergeReviews(reviews, { third, askDims: disagreement?.askDims || [] })
    : { ...reviews[0] };
  review.dual = reviews.length > 1;
  review.models = { critic: resolveRoleModel(config, 'critic'), adversary: reviews.length > 1 ? resolveRoleModel(config, 'adversary') : null };
  if (third) review.models.third = resolveRoleModel(config, 'critic');
  if (disagreement?.disputed) {
    review.thirdVote = {
      disputed: true,
      resolved: !!third,
      dims: disagreement.askDims,
      totalSpread: disagreement.totalSpread,
      scores: third?.scores || null,
      verdict: third?.verdict || '',
      model: third ? resolveRoleModel(config, 'critic') : null,
      error: thirdError || '',
    };
  }
  review.at = nowISO();
  review.composite = compositeScore(review.scores);

  const verifiedIssues = verifyReviewQuotes(chapter.text, review.issues || []);
  review.issues = verifiedIssues;
  review.quoteAudit = {
    total: verifiedIssues.length,
    verified: verifiedIssues.filter((x) => x.quoteVerified).length,
    unverified: verifiedIssues.filter((x) => !x.quoteVerified).length,
  };

  // 规则判定：确定性结论 + 模型 issue 归到规则。只做事实汇总，不自动改稿。
  const issueByRule = new Map();
  for (const item of verifiedIssues) {
    const ruleId = String(item.rule || '').trim()
      || (item.type === 'ai_tone' ? 'ai_tone' : FLAG_RULE_FOR_TYPE[item.type] || '');
    if (!ruleId) continue;
    if (!issueByRule.has(ruleId)) issueByRule.set(ruleId, []);
    issueByRule.get(ruleId).push({
      severity: item.severity,
      detail: item.why || item.quote || '',
      type: item.type || '',
      // 与 verdict 同一口径：引文核验不过的 high 只是提示，不算规则阻断（审校模型会编造引文）
      verified: item.quoteVerified !== false,
    });
  }
  const ruleResults = ruleEvaluation.results.map((r) => {
    const modelHits = issueByRule.get(r.id) || [];
    const modelBlocking = modelHits.some((h) => h.severity === 'high' && h.verified);
    return {
      ...r,
      pass: r.pass && modelHits.length === 0,
      blocking: r.blocking || modelBlocking,
      modelHits,
    };
  });
  const semanticCovered = new Set(reviewRules.filter((r) => r.enabled && r.mode === 'semantic').map((r) => r.id));
  const uncoveredSemantic = verifiedIssues.filter((it) => {
    const id = String(it.rule || '').trim() || FLAG_RULE_FOR_TYPE[it.type] || '';
    return !id || !semanticCovered.has(id);
  });
  review.ruleAudit = {
    at: nowISO(),
    results: ruleResults,
    failed: ruleResults.filter((r) => !r.pass),
    unmatchedFlags: ruleEvaluation.unmatched,
    uncoveredIssues: uncoveredSemantic.length,
    styleStatsAvailable: !!styleStats,
    summary: summarizeRuleResults({ failed: ruleResults.filter((x) => !x.pass) }),
  };

  return { review, flags, usage, cost, styleStats };
}

export async function reviewChapter(project, n, options = {}) {
  const chapter = getChapter(project.id, n);
  if (!chapter?.text) throw new Error('本章还没有正文');
  const r = await reviewSnapshot(project, chapter, options);

  chapter.review = r.review;
  if (chapter.status !== 'approved') chapter.status = 'reviewed';
  const meta = project.chapters.find((c) => c.n === n);
  if (meta) {
    if (meta.status !== 'approved') meta.status = 'reviewed';
    meta.scores = r.review.scores;
    meta.composite = r.review.composite;
  }
  saveChapter(project.id, chapter);
  return r;
}

const SEVERITY_ORDER = { high: 0, medium: 1, low: 2 };

function median(nums = []) {
  const list = nums.filter((v) => typeof v === 'number').sort((a, b) => a - b);
  if (!list.length) return 0;
  const mid = Math.floor(list.length / 2);
  const value = list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
  return Math.round(value * 10) / 10;
}

/** 双审分歧：维度分差或综合分差超阈值时，只把这些维度交给第三票 */
function reviewDisagreement(list, { dimThreshold = 1, totalThreshold = 0.8 } = {}) {
  const dims = ['coherence', 'character', 'style', 'instruction', 'readability', 'theme'];
  const details = dims.map((dimension) => {
    const values = list.map((r) => r?.scores?.[dimension]).filter((v) => typeof v === 'number');
    return {
      dimension,
      values,
      spread: values.length > 1 ? Math.round((Math.max(...values) - Math.min(...values)) * 10) / 10 : 0,
    };
  }).filter((x) => x.values.length > 1);
  const disputedDims = details.filter((x) => x.spread >= dimThreshold).map((x) => x.dimension);
  const totals = list.map((r) => compositeScore(r?.scores || {}));
  const totalSpread = totals.length ? Math.round((Math.max(...totals) - Math.min(...totals)) * 10) / 10 : 0;
  const askDims = (disputedDims.length ? disputedDims : details.sort((a, b) => b.spread - a.spread).slice(0, 2).map((x) => x.dimension));
  return {
    disputed: disputedDims.length > 0 || totalSpread >= totalThreshold,
    disputedDims, askDims, details, totalSpread, totals,
  };
}

function mergeReviews(list, { third = null, askDims = [] } = {}) {
  const dims = ['coherence', 'character', 'style', 'instruction', 'readability', 'theme'];
  const scores = {};
  for (const d of dims) {
    const vals = list.map((r) => r.scores?.[d]).filter((v) => typeof v === 'number');
    if (d === 'theme' && !vals.length) continue;
    if (!vals.length) { scores[d] = 0; continue; }
    const thirdScore = third?.scores?.[d];
    if (askDims.includes(d) && typeof thirdScore === 'number') {
      scores[d] = median([...vals, thirdScore]);
    } else {
      scores[d] = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
    }
  }

  const roles = ['critic', 'adversary', third ? 'third' : ''].filter(Boolean);
  const byKey = new Map();
  const ordered = third ? [...list, third] : list;
  for (let ri = 0; ri < ordered.length; ri++) {
    const role = roles[ri] || 'review';
    for (const it of ordered[ri]?.issues || []) {
      const key = (it.quote || it.why || '').replace(/[\s，。！？、；：“”"'‘’]/g, '').slice(0, 14);
      if (!key) continue;
      if (!byKey.has(key)) {
        byKey.set(key, { ...it, votes: 0, sources: [] });
      }
      const rec = byKey.get(key);
      rec.votes += 1;
      if (!rec.sources.includes(role)) rec.sources.push(role);
      if ((SEVERITY_ORDER[it.severity] ?? 9) < (SEVERITY_ORDER[rec.severity] ?? 9)) rec.severity = it.severity;
      if (!rec.fix && it.fix) rec.fix = it.fix;
      if (it.status === 'remaining') rec.status = 'remaining';
      else if (!rec.status) rec.status = 'new';
    }
  }
  // 全量保留 high/medium；low 只留最关键的 3 条，避免修复 prompt 被低价值问题淹没。
  const allIssues = [...byKey.values()]
    .sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9) || b.votes - a.votes);
  const issues = [
    ...allIssues.filter((x) => x.severity !== 'low'),
    ...allIssues.filter((x) => x.severity === 'low').slice(0, 3),
  ];

  return {
    scores,
    issues,
    verdict: list.map((r) => r.verdict).filter(Boolean).join(' ｜ '),
    verdicts: list.map((r) => r.verdict || ''),
    thirdVerdict: third?.verdict || '',
    adjudication: third?.adjudication || [],
  };
}

/* ---------------- 7. 局部重写 ---------------- */

export async function rewriteSelection(project, n, { selection, instruction, before = '', after = '' }) {
  if (!selection?.trim()) throw new Error('请先选中要重写的段落');
  const memory = getMemory(project.id);
  const chapter = getChapter(project.id, n);
  const tpl = composeTemplate(project);
  const charBlock = (memory.characters || []).map((c) => characterCard(c, { compact: true, memory, asOf: n })).join('\n');

  const res = await chatJSON({
    messages: P.rewriteMessages({
      project,
      selection,
      before: truncate(before, 400, true),
      after: truncate(after, 400),
      instruction,
      bibleBlock: truncate(bibleBlock(project), 900),
      characterBlock: charBlock,
      templateBlock: tpl.block,
      authorBlock: authorProfileBlock(getConfig().authorProfile),
      annotationsBlock: annotationsBlock(chapter),
    }),
    role: 'writer', task: 'rewrite', ctx: { project, chapter, extra: { selection, instruction } },
  });
  account(project, res);
  return { text: res.data.text || '', note: res.data.note || '', usage: res.usage, cost: res.cost };
}

/* ---------------- 7.5 低分定点修复 ---------------- */

/** 修稿回滚只看真实回归：确定性检查变差、high 问题变多，或分数明显下降且没有任何修复证据。 */
export function shouldRevertRepair({
  before = null, after = null, fixed = 0,
  flagBefore = 0, flagAfter = 0, highBefore = 0, highAfter = 0,
  highComparable = true, reviewFailed = false,
} = {}) {
  if (reviewFailed) return { revert: false, reason: '复审失败，保留修复文本，请重新审校' };
  if (flagAfter > flagBefore) return { revert: true, reason: `确定性告警增加：${flagBefore} → ${flagAfter}` };
  if (highComparable && highAfter > highBefore) return { revert: true, reason: `high 问题增加：${highBefore} → ${highAfter}` };
  const scoreDrop = before != null && typeof after === 'number' && before - after > 0.3;
  if (scoreDrop && fixed === 0) return { revert: true, reason: `分数下降且没有可验证修复：${before} → ${after}` };
  return { revert: false, reason: '' };
}

/**
 * 章节自动闭环：写（已完成）→ 审 → 修 → 再审，直到通过 / 停手。
 * 判定权在代码：verdict 决定定点修还是整章重写；停止条件防止震荡与烧钱。
 *
 * 保护：每轮记录“最好版本”，闭环结束时若当前版本比最好版本差，自动回滚到最好版本。
 * 真实模型实测过整章重写把 3.6 分改成 2.2、字数掉到 881 的情况，不能只看最后一轮。
 */
export async function autoLoopChapter(project, n, {
  maxRounds = 3,
  maxCost = 0,
  onRound = null,
  signal = null,
  checkGate = null,
} = {}) {
  const settings = project.settings || {};
  const roundsLimit = Math.max(1, Math.min(5, Number(maxRounds) || Number(settings.autoLoopRounds) || 3));
  const costLimit = Math.max(0, Number(maxCost) || Number(settings.autoLoopMaxCost) || 0);
  const targetWords = Number(project.lengthPlan?.wordsPerChapter) || 2400;
  const history = [];
  let totalCost = 0;
  let totalUsage = { prompt: 0, completion: 0 };
  let lastReview = null;
  let lastFlags = [];
  let verdict = null;
  let stopReason = '';
  let cachedReview = null;
  let polishStalled = false;
  // 最好版本：分数高、high 少、阻断少、字数不离谱
  let best = null;
  const badness = (v) => (v.highCount || 0) + (v.blocking?.length || 0) * 2;
  const snapshot = (round, review, flags) => {
    const ch = getChapter(project.id, n);
    if (!ch?.text?.trim()) return null;
    return {
      round,
      score: typeof review?.composite === 'number' ? review.composite : null,
      highCount: (review?.issues || []).filter((x) => x.severity === 'high' && x.quoteVerified !== false).length,
      blocking: review?.ruleAudit?.failed?.filter((x) => x.blocking).map((x) => x.id) || [],
      words: ch.wordCount || countWords(ch.text),
      text: ch.text,
      versions: JSON.parse(JSON.stringify(ch.versions || [])),
      currentVersion: ch.currentVersion || 0,
      outline: ch.outline ? JSON.parse(JSON.stringify(ch.outline)) : null,
      review: review ? JSON.parse(JSON.stringify(review)) : null,
      flags: JSON.parse(JSON.stringify(flags || [])),
    };
  };
  const better = (a, b) => {
    if (!a) return false;
    if (!b) return true;
    const aBad = badness(a); const bBad = badness(b);
    if (aBad !== bBad) return aBad < bBad;
    if ((a.score ?? 0) !== (b.score ?? 0)) return (a.score ?? 0) > (b.score ?? 0);
    // 同分时保留字数更接近目标的版本（防止重写把 2400 字砍成 881 字）
    return Math.abs(a.words - targetWords) < Math.abs(b.words - targetWords);
  };

  for (let round = 1; round <= roundsLimit; round++) {
    checkGate?.();
    const chapter = getChapter(project.id, n);
    if (!chapter?.text?.trim()) throw new Error('本章还没有正文，无法进入自动闭环');
    let reviewed;
    if (cachedReview) {
      // 上一轮 repairFromReview 已对当前文本做过完整复审，直接复用，避免重复调用双审浪费时间与费用
      reviewed = cachedReview;
      cachedReview = null;
    } else {
      try {
        reviewed = await reviewChapter(project, n, { signal });
      } catch (e) {
        if (e.name === 'AbortError' || e.message === 'aborted') throw e;
        // 复审调用失败（网络/超时）时，如果章节上已有"就是针对当前这版正文"的审校结果，
        // 直接复用，不要因为一次网络抖动把整章判成 unknown（真实跑测踩过 fetch failed）。
        const c = getChapter(project.id, n);
        const curAt = c?.versions?.[(c?.currentVersion || 1) - 1]?.at || '';
        const reAt = c?.review?.at || '';
        const reusable = c?.review && typeof c.review.composite === 'number'
          && (!curAt || !reAt || reAt >= curAt);
        if (reusable) {
          reviewed = { review: c.review, flags: c.flags || [], usage: null, cost: 0 };
        } else {
          return {
            ok: false, verdict: 'unknown', rounds: round, stopReason: `审校失败：${e.message}`,
            error: e.message, history, cost: totalCost, usage: totalUsage,
          };
        }
      }
    }
    lastReview = reviewed.review;
    lastFlags = reviewed.flags || [];
    totalCost += reviewed.cost || 0;
    totalUsage = addUsage(totalUsage, reviewed.usage || { prompt: 0, completion: 0 });

    verdict = decideVerdict({ review: lastReview, flags: lastFlags, settings, rounds: round });
    if (polishStalled && verdict.verdict === 'polish') {
      const hasRewritten = history.some((h) => h.verdict === 'rewrite');
      if (!hasRewritten && round < roundsLimit && !(costLimit > 0 && totalCost >= costLimit)) {
        verdict = {
          ...verdict,
          verdict: 'rewrite',
          reasons: [...(verdict.reasons || []), '上轮定点修复未生效，升级为整章重写一次'],
        };
      }
    }
    const snap = snapshot(round, lastReview, lastFlags);
    if (snap && better(snap, best)) best = snap;
    history.push({
      round,
      verdict: verdict.verdict,
      composite: verdict.score,
      highCount: verdict.highCount,
      blocking: verdict.blocking,
      reasons: verdict.reasons,
      words: snap?.words ?? null,
      cost: totalCost,
    });
    onRound?.(round, verdict, totalCost);
    if (verdict.verdict === 'accept') {
      stopReason = '规则与综合分通过';
      break;
    }
    if (polishStalled && verdict.verdict === 'polish') {
      stopReason = '定点修复未带来有效改动，已停止空转';
      break;
    }
    polishStalled = false;

    const stop = shouldStopLoop({ history, maxRounds: roundsLimit, cost: totalCost, maxCost: costLimit });
    // 若上一轮是定点修（polish）未降级、本轮刚升级为整章重写（rewrite）且尚未达到轮次/成本上限，放行一次重写机会
    const escalatedToRewrite = verdict.verdict === 'rewrite'
      && history.length >= 2
      && history[history.length - 2]?.verdict === 'polish'
      && !history.slice(0, -1).some((h) => h.verdict === 'rewrite')
      && round < roundsLimit
      && !(costLimit > 0 && totalCost >= costLimit);
    if (stop.stop && !escalatedToRewrite) { stopReason = stop.reason; break; }

    checkGate?.();
    try {
      if (verdict.verdict === 'rewrite') {
        const r = await rewriteChapterFromScratch(project, n, {
          issues: lastReview?.issues || [],
          withOutline: settings.autoLoopRewriteOutline !== false,
          signal,
        });
        totalCost += r.cost || 0;
        totalUsage = addUsage(totalUsage, r.usage || { prompt: 0, completion: 0 });
        cachedReview = null;
        // 重写出的大纲没过校验、被退回原大纲：记进历史，别让用户以为大纲也换了
        if (r.outlineOutcome?.kept) {
          const last = history[history.length - 1];
          if (last) last.outlineKept = r.outlineOutcome.issues;
          onRound?.(history.length, verdict, totalCost);
        }
      } else {
        const r = await repairFromReview(project, n, { maxIssues: 20 });
        totalCost += r.cost || 0;
        totalUsage = addUsage(totalUsage, r.usage || { prompt: 0, completion: 0 });
        lastReview = r.review || lastReview;
        if (r.reverted || r.effectiveApplied === 0) polishStalled = true;
        if (r.review && !r.reviewError) {
          cachedReview = { review: r.review, flags: r.flags || [], usage: null, cost: 0 };
        }
      }
    } catch (e) {
      if (e.name === 'AbortError' || e.message === 'aborted') throw e;
      stopReason = `第 ${round} 轮${verdictLabel(verdict.verdict)}失败：${e.message}`;
      break;
    }
  }

  // 收尾：若最后一版比最好版本差，回滚到最好版本。
  // 回滚只切"当前生效版本"，绝不删除历史：曾经直接 `versions = best.versions` 替换整个数组，
  // 结果把差版本（2424 字那次重写）从库里彻底抹掉，用户再也无法对比"到底哪里变差了"。
  let restored = false;
  const finalCh = getChapter(project.id, n);
  if (best && finalCh?.text && best.text !== finalCh.text) {
    const finalSnap = {
      score: finalCh.review?.composite ?? null,
      highCount: (finalCh.review?.issues || []).filter((x) => x.severity === 'high' && x.quoteVerified !== false).length,
      blocking: finalCh.review?.ruleAudit?.failed?.filter((x) => x.blocking).map((x) => x.id) || [],
      words: finalCh.wordCount || countWords(finalCh.text),
    };
    const finalAccepted = verdict?.verdict === 'accept';
    if (!finalAccepted && better(best, finalSnap)) {
      // 保留现有版本链，把最好版本的正文作为新版本追加进来（source=rollback），
      // 这样 both「差的重写稿」和「回滚后的好稿」都在历史里可查。
      finalCh.versions = finalCh.versions || [];
      const dup = finalCh.versions.find((v) => (v.text || '') === best.text);
      if (dup) {
        finalCh.currentVersion = dup.v;
      } else {
        const v = finalCh.versions.length + 1;
        finalCh.versions.push({
          v, at: nowISO(), source: 'rollback',
          note: `闭环回滚：恢复到第 ${best.round} 轮的更好版本（${best.score ?? '—'} 分 / ${best.words} 字）`,
          text: best.text, words: best.words,
        });
        finalCh.currentVersion = v;
      }
      finalCh.text = best.text;
      finalCh.wordCount = best.words;
      if (best.outline) finalCh.outline = best.outline;
      finalCh.review = best.review;
      finalCh.flags = best.flags;
      if (finalCh.status !== 'approved') finalCh.status = 'reviewed';
      saveChapter(project.id, finalCh);
      const meta = project.chapters.find((c) => c.n === n);
      if (meta) {
        meta.wordCount = best.words;
        meta.scores = best.review?.scores || null;
        meta.composite = best.score;
        if (meta.status !== 'approved') meta.status = 'reviewed';
      }
      restored = true;
      stopReason = `${stopReason}${stopReason ? '；' : ''}已回滚到第 ${best.round} 轮的更好版本（${best.score ?? '—'} 分 / ${best.words} 字），重写稿保留在版本历史`;
    }
  }

  // 收尾：闭环结束后登记记忆，保证下一章读到最新事实
  let chronicle = null;
  try {
    chronicle = await chronicleChapter(project, n, { force: true });
    totalCost += chronicle.cost || 0;
    totalUsage = addUsage(totalUsage, chronicle.usage || { prompt: 0, completion: 0 });
  } catch (e) {
    stopReason = `${stopReason}${stopReason ? '；' : ''}记忆登记失败：${e.message}`;
  }

  const finalVerdict = verdict?.verdict === 'accept'
    ? 'accept'
    : (history.length ? history[history.length - 1].verdict : 'unknown');
  const result = {
    ok: finalVerdict === 'accept',
    verdict: finalVerdict,
    rounds: history.length,
    history,
    stopReason: finalVerdict === 'accept' ? (stopReason || '通过') : stopReason,
    cost: totalCost,
    usage: totalUsage,
    chronicle: !!chronicle,
    restored,
    bestRound: best?.round || null,
    bestScore: best?.score ?? null,
    bestWords: best?.words ?? null,
  };

  const ch = getChapter(project.id, n);
  if (ch) {
    ch.loopAudit = { ...result, at: nowISO() };
    if (ch.review) ch.review.verdict = finalVerdict;
    saveChapter(project.id, ch);
  }
  const meta = project.chapters.find((c) => c.n === n);
  if (meta) meta.loopVerdict = finalVerdict;
  saveProject(project);
  return result;
}

/**
 * 把修复返回的 replacements/inserts 应用到正文。
 * 逐字定位、不唯一就跳过——不猜、不模糊匹配。
 */
function applyRepairPayload(text, data) {
  const replacements = Array.isArray(data?.replacements) ? data.replacements : [];
  const inserts = Array.isArray(data?.inserts) ? data.inserts : [];
  const applied = [];
  const skipped = [];
  let out = text;
  for (const item of replacements) {
    const quote = String(item?.quote || '').trim();
    const replacement = String(item?.replacement || '').trim();
    if (!quote || !replacement) { skipped.push('空 quote/replacement'); continue; }
    let first = out.indexOf(quote);
    let matchLen = quote.length;
    if (first >= 0) {
      if (out.indexOf(quote, first + matchLen) >= 0) { skipped.push(`不唯一：${quote.slice(0, 24)}`); continue; }
    } else {
      // 引号/省略号样式容错：复用 verifyQuote 定位（仍要求唯一命中，不猜）
      const v = verifyQuote(out, quote);
      if (!v.verified || !v.unique || typeof v.offset !== 'number' || !v.match) {
        skipped.push(`找不到：${quote.slice(0, 24)}`);
        continue;
      }
      first = v.offset;
      matchLen = v.match.length;
    }
    out = out.slice(0, first) + replacement + out.slice(first + matchLen);
    applied.push({ quote, replacement, note: String(item?.note || '') });
  }
  // inserts：锚点后补一小段，解决“缺失/没落地”类问题（如信用变化没写出来）
  for (const item of inserts) {
    const anchor = String(item?.after || '').trim();
    const insertText = String(item?.text || '').trim();
    if (!anchor || !insertText) { skipped.push('空 insert'); continue; }
    let first = out.indexOf(anchor);
    let matchLen = anchor.length;
    if (first >= 0) {
      if (out.indexOf(anchor, first + matchLen) >= 0) { skipped.push(`锚点不唯一：${anchor.slice(0, 24)}`); continue; }
    } else {
      const v = verifyQuote(out, anchor);
      if (!v.verified || !v.unique || typeof v.offset !== 'number' || !v.match) {
        skipped.push(`找不到锚点：${anchor.slice(0, 24)}`);
        continue;
      }
      first = v.offset;
      matchLen = v.match.length;
    }
    out = out.slice(0, first + matchLen) + '\n\n' + insertText + out.slice(first + matchLen);
    applied.push({ insert: true, quote: anchor, replacement: insertText, note: String(item?.note || '') });
  }
  // 修复插入有时会带进「留问：…」这类大纲脚手架，落库前统一删行
  const scaffold = stripScaffoldLines(out);
  if (scaffold.removed.length) {
    applied.push({ remove: true, quote: scaffold.removed[0].slice(0, 40), replacement: '', note: `删除大纲脚手架 ${scaffold.removed.length} 行` });
  }
  return { text: scaffold.text, applied, skipped };
}

/** 确定性检查的“坏度”：high/medium 告警 + 硬契约未命中加重计权。用于判断某批替换是否把稿子改坏。 */
function deterministicBadness(flags = []) {
  let score = 0;
  for (const f of flags) {
    if (f.severity === 'high') score += 3;
    else if (f.severity === 'medium') score += 1;
    if (['must_regex', 'state_not_shown', 'state_number_missing', 'fact', 'must_avoid', 'scaffold_leak'].includes(f.type)) score += 2;
  }
  return score;
}

/**
 * 压缩专用坏度：只看“内容硬伤”（账本/契约/设定/事实/beat/长度），
 * 不看 cast/rhythm/pov/style 这类文风噪声。
 * 真实实测：压缩把 809 字删到 653（-19%）、length 告警消失，
 * 只因多出一条“疑似未登记人名”就被判定改坏，压缩永远无法落地。
 */
const COMPRESSION_HARD_TYPES = new Set([
  'state_not_shown', 'state_number_missing', 'must_regex', 'must_avoid',
  'rule', 'fact', 'narrative', 'beat', 'ledger', 'length', 'outline_logic', 'scaffold_leak',
]);
function compressionBadness(flags = []) {
  let score = 0;
  for (const f of flags) {
    if (!COMPRESSION_HARD_TYPES.has(f.type)) continue;
    if (f.severity === 'high') score += 3;
    else if (f.severity === 'medium') score += 1;
  }
  return score;
}

export async function repairFromReview(project, n, { maxIssues = 30, batchSize } = {}) {
  const chapter = getChapter(project.id, n);
  if (!chapter?.text?.trim()) throw new Error('本章还没有正文');
  const review = chapter.review;
  const limit = Math.max(1, Math.min(30, Number(maxIssues) || 30));
  const candidates = (review?.issues || [])
    .filter((it) => it && it.status !== 'fixed')
    .map((it) => {
      const v = verifyQuote(chapter.text, it?.quote);
      return {
        ...it,
        quoteVerified: v.verified,
        quoteMatch: v.match || null,
        quoteOffset: v.offset ?? null,
        quoteUnique: !!v.unique,
        quoteReason: v.reason || '',
      };
    })
    .filter((it) => it.quoteVerified && ['high', 'medium'].includes(it.severity));
  // 严格按高危优先排序（high > medium，同级唯一引文优先、blocking 优先），防止 maxIssues 截断时被 medium 挤掉 high
  const sevRank = (s) => (s === 'high' ? 0 : s === 'medium' ? 1 : 2);
  candidates.sort((a, b) => (
    sevRank(a.severity) - sevRank(b.severity)
    || Number(b.quoteUnique) - Number(a.quoteUnique)
    || Number(!!b.blocking) - Number(!!a.blocking)
  ));
  // 保留全部高危问题（即使含非唯一引文），不被唯一 medium 挤掉
  const highPool = candidates.filter((it) => it.severity === 'high');
  const medUnique = candidates.filter((it) => it.severity !== 'high' && it.quoteUnique);
  const medPool = medUnique.length ? medUnique : candidates.filter((it) => it.severity !== 'high');
  const issues = [...highPool, ...medPool].slice(0, limit);
  // 确定性检查里的“缺失/冲突型”问题没有引文，用 inserts/replacements 补修（与 verdict.mjs 保持同步）
  const fixableFlags = (chapter.flags || [])
    .filter((f) => ['state_not_shown', 'state_number_missing', 'must_regex', 'fact', 'promise', 'beat', 'banned', 'must_avoid', 'scaffold_leak', 'narrative', 'rule'].includes(f.type))
    .slice(0, 20);
  if (!issues.length && !fixableFlags.length) {
    throw new Error('没有可定点修复的问题（审校引文均未通过逐字核验，也没有可补写的确定性告警）');
  }

  const memory = getMemory(project.id);
  const tpl = composeTemplate(project);
  const cast = new Set([...((chapter.outline?.cast) || []), project.bible?.protagonist?.name].filter(Boolean));
  const charBlock = (memory.characters || [])
    .filter((c) => cast.size === 0 || cast.has(c.name) || c.role === '主角')
    .map((c) => characterCard(c, { compact: true, memory, asOf: n })).join('\n\n');
  const factBlock = (memory.facts || [])
    .filter((f) => f.status === 'active' && factActiveAt(f, n))
    .slice(-20)
    .map((f) => `· ${f.subject}｜${f.predicate}：${f.object}（第${f.chapter}章）`)
    .join('\n');
  const repairMaxTokens = Math.max(5000, Number(getConfig().maxTokens) || 0);
  const originalText = chapter.text;
  const originalStatus = chapter.status;
  const originalReview = chapter.review;
  const originalFlags = chapter.flags;
  const originalMetrics = chapter.metrics;
  const originalVersion = chapter.currentVersion;
  const meta0 = project.chapters.find((c) => c.n === n);
  const originalMeta = meta0 ? {
    status: meta0.status, wordCount: meta0.wordCount, scores: meta0.scores, composite: meta0.composite,
  } : null;

  /**
   * 分批替换：一次性让模型改十几条会顾此失彼（真实实测：11 条一次改完，3.5 分掉到 3.0）。
   * 按批处理，每批后跑确定性检查，本批把稿子改坏就整批回退，不污染下一批。
   */
  const batchSizeEff = Math.max(1, Math.min(8, Number(batchSize) || Number(project.settings?.repairBatchSize) || 4));
  const jobs = [
    ...issues.map((it) => ({ kind: 'issue', item: it })),
    ...fixableFlags.map((f) => ({ kind: 'flag', item: f })),
  ];
  const batches = [];
  for (let i = 0; i < jobs.length; i += batchSizeEff) batches.push(jobs.slice(i, i + batchSizeEff));

  let text = chapter.text;
  const applied = [];
  const skipped = [];
  const plan = [];
  const batchAudit = [];
  let usage = { prompt: 0, completion: 0 };
  let cost = 0;
  let baselineBadness = deterministicBadness(runChecks({ project, chapter, text, memory }).flags);

  for (let bi = 0; bi < batches.length; bi++) {
    const batch = batches[bi];
    const batchIssues = batch.filter((x) => x.kind === 'issue').map((x) => x.item);
    const batchFlags = batch.filter((x) => x.kind === 'flag').map((x) => x.item);
    let res;
    try {
      res = await chatJSON({
        messages: P.repairMessages({
          project,
          chapter,
          text: truncate(text, 14000),
          issues: batchIssues,
          flags: batchFlags,
          bibleBlock: truncate(bibleBlock(project), 2000),
          outlineBlock: truncate(outlineBlock(chapter, project), 2400),
          knowledgeBlock: truncate(knowledgeBoundaryBlock(project, memory, n), 2000),
          characterBlock: charBlock,
          factBlock,
          templateBlock: tpl.block,
          styleBlock: stylePromptBlock(project.styleProfile),
          authorBlock: authorProfileBlock(getConfig().authorProfile),
        }),
        role: 'writer', task: 'repair',
        ctx: { project, chapter, extra: { issues: batchIssues, flags: batchFlags, text, batch: bi + 1 } },
        temperature: 0.3,
        maxTokens: repairMaxTokens,
      });
    } catch (e) {
      // 单批失败不影响其他批；记下来继续
      batchAudit.push({ batch: bi + 1, size: batch.length, applied: 0, reverted: false, error: e.message });
      skipped.push(`第${bi + 1}批失败：${e.message}`);
      continue;
    }
    account(project, res);
    usage = addUsage(usage, res.usage || { prompt: 0, completion: 0 });
    cost += res.cost || 0;
    if (Array.isArray(res.data?.plan)) plan.push(...res.data.plan);

    const r = applyRepairPayload(text, res.data);
    if (!r.applied.length) {
      batchAudit.push({ batch: bi + 1, size: batch.length, applied: 0, reverted: false, skipped: r.skipped.length });
      skipped.push(...r.skipped);
      continue;
    }
    // 本批确定性校验：坏度上升就整批回退，保留上一批的成果
    const candidate = runChecks({ project, chapter, text: r.text, memory });
    const candBadness = deterministicBadness(candidate.flags);
    if (candBadness > baselineBadness) {
      batchAudit.push({
        batch: bi + 1, size: batch.length, applied: 0, reverted: true,
        reason: `确定性告警变差 ${baselineBadness} → ${candBadness}`,
      });
      skipped.push(`第${bi + 1}批回退：确定性告警变差 ${baselineBadness} → ${candBadness}`);
      continue;
    }
    text = r.text;
    baselineBadness = candBadness;
    applied.push(...r.applied);
    skipped.push(...r.skipped);
    batchAudit.push({ batch: bi + 1, size: batch.length, applied: r.applied.length, reverted: false });
  }

  if (!applied.length) {
    throw new Error(`定点修复没有产生可用替换${skipped.length ? `（${skipped.slice(0, 2).join('；')}）` : ''}`);
  }

  const before = review?.composite ?? null;
  chapter.versions = chapter.versions || [];
  const v = chapter.versions.length + 1;
  const revertedBatches = batchAudit.filter((b) => b.reverted).length;
  chapter.versions.push({
    v, at: nowISO(), source: 'review-fix',
    note: `分批修复 ${applied.length} 处（${batchAudit.length} 批${revertedBatches ? `，回退 ${revertedBatches} 批` : ''}）`,
    text, words: countWords(text), batches: batchAudit,
  });
  chapter.currentVersion = v;
  chapter.text = text;
  chapter.wordCount = countWords(text);
  chapter.status = 'drafted';
  chapter.review = null;
  const meta = project.chapters.find((c) => c.n === n);
  if (meta) {
    meta.status = 'drafted';
    meta.wordCount = chapter.wordCount;
    meta.scores = null;
    meta.composite = null;
  }
  saveChapter(project.id, chapter);
  saveProject(project);

  let rr = null;
  let reviewError = '';
  try {
    rr = await reviewChapter(project, n, {
      previousIssues: issues,
      repairSummary: applied.map((x, i) => `${i + 1}. ${x.insert ? '补写' : '替换'}：${String(x.note || '').slice(0, 80)}`).join('；'),
    });
    saveProject(project);
  } catch (e) {
    reviewError = e.message;
  }
  const after = rr?.review?.composite ?? null;
  let afterFlags = rr?.flags || [];  if (reviewError) {
    try {
      const check = runChecks({ project, chapter, text: chapter.text, memory: getMemory(project.id) });
      afterFlags = check.flags;
    } catch {}
  }
  const reviewIssues = rr?.review?.issues || [];
  // 复评模型不一定稳定输出 status；用原问题引文做一次保守归类：
  // 引文仍是原问题 → remaining；引文变了/新出现 → new。
  const qkey = (s) => String(s || '').replace(/\s+/g, '');
  const originalQuotes = (review?.issues || []).map((it) => qkey(it.quote)).filter(Boolean);
  for (const it of reviewIssues) {
    if (it.status === 'remaining') continue;
    const q = qkey(it.quote);
    const sameOld = q && originalQuotes.some((old) => old === q || (q.length >= 8 && old.includes(q)) || (old.length >= 8 && q.includes(old)));
    if (sameOld) it.status = 'remaining';
    else if (!it.status) it.status = 'new';
  }
  const hasStatuses = reviewIssues.length > 0;
  const remainingIssues = reviewIssues.filter((it) => it.status === 'remaining');
  const newIssues = reviewIssues.filter((it) => it.status !== 'remaining');
  const highBefore = (review?.issues || []).filter((it) => it.severity === 'high' && it.quoteVerified !== false).length;
  const highAfter = reviewIssues.filter((it) => it.severity === 'high' && it.quoteVerified !== false).length;
  const flagBefore = (originalFlags || []).length;
  const flagsResolved = Math.max(0, flagBefore - afterFlags.length);
  const quoteGone = issues.filter((it) => it.quote && !chapter.text.includes(it.quote)).length;
  const fixed = Math.max(quoteGone, flagsResolved);
  const decision = shouldRevertRepair({
    before, after, fixed,
    flagBefore, flagAfter: afterFlags.length,
    highBefore, highAfter,
    highComparable: (review?.issues || []).length > 0,
    reviewFailed: !!reviewError,
  });
  const reverted = decision.revert;
  if (reverted) {
    chapter.versions = (chapter.versions || []).filter((x) => x.v !== v);
    chapter.text = originalText;
    chapter.wordCount = countWords(originalText);
    chapter.currentVersion = originalVersion;
    chapter.status = originalStatus;
    chapter.review = originalReview;
    chapter.flags = originalFlags;
    chapter.metrics = originalMetrics;
    if (meta && originalMeta) {
      meta.status = originalMeta.status || originalStatus;
      meta.wordCount = chapter.wordCount;
      meta.scores = originalMeta.scores || null;
      meta.composite = originalMeta.composite || null;
    }
    saveChapter(project.id, chapter);
    saveProject(project);
  } else if (rr) {
    rr.review.repairAudit = {
      before,
      after,
      fixed,
      remaining: hasStatuses ? remainingIssues.length : null,
      newIssues: hasStatuses ? newIssues.length : reviewIssues.length,
      flagBefore,
      flagAfter: afterFlags.length,
      applied: applied.length,
      skipped: skipped.length,
      plan: plan.length,
      batches: batchAudit,
      reviewError,
    };
    const latestCh = getChapter(project.id, n) || chapter;
    latestCh.review = rr.review;
    saveChapter(project.id, latestCh);
    saveProject(project);
  }
  return {
    before,
    after,
    reverted,
    revertReason: decision.reason,
    fixed,
    remaining: hasStatuses ? remainingIssues.length : null,
    newIssues: hasStatuses ? newIssues.length : reviewIssues.length,
    flagBefore,
    flagAfter: afterFlags.length,
    applied,
    effectiveApplied: reverted ? 0 : applied.length,
    skipped,
    plan: plan.length,
    batches: batchAudit,
    reviewError,
    version: reverted ? originalVersion : v,
    review: reverted ? originalReview : (rr?.review || null),
    flags: reverted ? (originalFlags || []) : afterFlags,
    usage: addUsage(usage, rr?.usage || { prompt: 0, completion: 0 }),
    cost: cost + (rr?.cost || 0),
  };
}

/* ---------------- 8. 编年史官 ---------------- */

/** 整章重写：按审校结论重写正文；结构性问题时允许连大纲一起重写。 */
export async function rewriteChapterFromScratch(project, n, { issues = [], withOutline = false, onDelta, signal } = {}) {
  let outlineOutcome = null;
  if (withOutline) {
    const originalOutline = getChapter(project.id, n)?.outline
      ? JSON.parse(JSON.stringify(getChapter(project.id, n).outline)) : null;
    const prep = prepareOutline(project, n, {
      ruleRepairBlock: `【结构重写（写正文前先修大纲）】
上一轮审校结论为“整章重写”，原因：
${issues.map((x, i) => `${i + 1}. [${x.severity || ''}/${x.where || ''}] ${x.why || x.message || ''}`).join('\n') || '（未提供细节）'}

要求：
- 保留卷目标、本章 purpose 和章末钩子要服务的主线方向；
- 修掉物证/知情/在场/因果硬伤；物证一旦缺失或被带走，不能同一章再用；
- 不得新增规则卡没有的规则，不得靠隐藏信息制造反转；
- 输出完整大纲 JSON。`,
    });
    const outlineRes = await chatJSON({
      messages: prep.messages,
      role: 'outliner', task: 'outline_logic_repair',
      ctx: { project, chapter: { n }, cast: castNames(project), extra: { mode: 'chapter_rewrite' } },
      temperature: 0.25,
      maxTokens: Math.max(4000, Number(getConfig().maxTokens) || 0),
    });
    account(project, outlineRes);
    applyOutline(project, n, outlineRes.data, prep.existingTitles);
    saveProject(project);
    // 生成期校验：走正常大纲同样的四项检查。重写出来的大纲若自带账本/契约违规，
    // 直接拿它写正文只会再造一批硬伤（真实实测：重写后阻断项从 ledger+narrative
    // 变成 ledger+contract，high 从 4 涨到 8）。不过就退回原大纲，只重写正文。
    const outlineErrors = outlineRuleErrors(project, n);
    if (outlineErrors.length) {
      if (originalOutline) {
        const ch = getChapter(project.id, n);
        ch.outline = originalOutline;
        ch.title = originalOutline.title || ch.title;
        saveChapter(project.id, ch);
        const meta = project.chapters.find((c) => c.n === n);
        if (meta) meta.title = ch.title;
        saveProject(project);
      }
      outlineOutcome = {
        kept: true,
        issues: outlineErrors.slice(0, 5).map((x) => String(x.message || '').slice(0, 120)),
      };
    } else {
      outlineOutcome = { kept: false, issues: [] };
    }
  }
  const chapter = getChapter(project.id, n);
  const instruction = [
    '上一轮审校判定整章重写，请完整重写本章正文。',
    issues.length
      ? `必须避免以下问题：\n${issues.slice(0, 8).map((x, i) => `${i + 1}. ${x.why || x.message || ''}${x.fix ? `（改法：${x.fix}）` : ''}`).join('\n')}`
      : '',
    '要求：按大纲 beat 顺序推进，保留章末钩子；不要复述上一版措辞。',
  ].filter(Boolean).join('\n\n');
  const r = await writeChapter(project, n, { onDelta, signal, extraInstruction: instruction, chapterOverride: chapter });
  return { ...r, outlineRewritten: !!withOutline && !outlineOutcome?.kept, outlineOutcome };
}

export async function chronicleChapter(project, n, { force = false } = {}) {
  const memory = getMemory(project.id);
  const chapter = getChapter(project.id, n);
  if (!chapter?.text) throw new Error('本章没有正文，无法登记记忆');
  if ((memory.summaries || []).some((s) => s.n === n) && !force) {
    return { memory, skipped: true };
  }
  const res = await chatJSON({
    messages: P.chronicleMessages({
      project,
      chapter,
      text: truncate(chapter.text, 14000),
      bibleBlock: truncate(bibleBlock(project), 900),
      characterBlock: (memory.characters || []).map((c) => characterCard(c, { compact: true, memory, asOf: n })).join('\n'),
      existingBlock: (memory.summaries || []).slice(-2).map((s) => `第${s.n}章摘要：${s.summary}`).join('\n'),
    }),
    role: 'chronicler', task: 'chronicle', ctx: { project, chapter, cast: castNames(project), extra: {} },
  });
  account(project, res);

  const next = applyChronicle(memory, res.data, chapter);
  saveMemory(project.id, next);
  const ruleState = commitRuleState(project, n);
  const latestChapter = getChapter(project.id, n);
  const commit = latestChapter?.status === 'approved'
    ? addChapterCommit(project.id, latestChapter, { source: 'chronicle' })
    : null;
  return { memory: getMemory(project.id), extracted: res.data, ruleState, commit, usage: res.usage, cost: res.cost };
}

/* ---------------- 7.5 定点去 AI 化 ---------------- */

export async function rewriteAiParagraphs(project, n) {
  const chapter = getChapter(project.id, n);
  if (!chapter?.text) throw new Error('本章还没有正文');
  const memory = getMemory(project.id);
  const targets = findAiParagraphs(chapter.text, 4);
  if (!targets.length) return { changed: false, count: 0, text: chapter.text, note: '没有检测到明显 AI 腔段落' };

  const tpl = composeTemplate(project);
  const res = await chatJSON({
    messages: P.deaiMessages({
      project,
      paragraphs: targets,
      bibleBlock: truncate(bibleBlock(project), 900),
      characterBlock: (memory.characters || []).map((c) => characterCard(c, { compact: true, memory, asOf: n })).join('\n'),
      styleBlock: stylePromptBlock(project.styleProfile),
      antiAiBlock: antiAiBlock(),
      authorBlock: authorProfileBlock(getConfig().authorProfile),
    }),
    role: 'writer', task: 'deai',
    ctx: { project, chapter, extra: { paragraphs: targets } },
    temperature: 0.5,
  });
  account(project, res);

  const byIndex = new Map(targets.map((t) => [t.index, t]));
  const rewrites = (res.data?.rewrites || [])
    .map((r) => ({ index: Number(r.index), text: String(r.text || '').trim() }))
    .filter((r) => byIndex.has(r.index) && r.text.length >= 10)
    .filter((r) => {
      const t = byIndex.get(r.index);
      return r.text.length >= t.text.length * 0.4 && r.text.length <= t.text.length * 1.6;
    })
    .sort((a, b) => b.index - a.index);

  if (!rewrites.length) return { changed: false, count: 0, text: chapter.text, note: '模型未返回可用的改写' };

  let text = chapter.text;
  for (const r of rewrites) {
    const t = byIndex.get(r.index);
    text = text.slice(0, t.start) + r.text + text.slice(t.end);
  }

  const { chapter: updated } = addVersion(project, n, {
    text, source: 'deai', note: `去 AI 化：${rewrites.length} 段`,
  });
  updated.status = 'drafted';
  updated.review = null;
  const { flags, metrics } = runChecks({ project, chapter: updated, text, memory });
  updated.flags = flags;
  updated.metrics = metrics;
  saveChapter(project.id, updated);
  const meta = project.chapters.find((c) => c.n === n);
  if (meta) { meta.status = 'drafted'; meta.scores = null; meta.composite = null; }

  return { changed: true, count: rewrites.length, text, note: res.data?.note || '', usage: res.usage, cost: res.cost };
}

/* ---------------- 8.6 读者视角 ---------------- */

export async function readerReview(project, n) {
  const chapter = getChapter(project.id, n);
  if (!chapter?.text) throw new Error('本章还没有正文');
  const tpl = composeTemplate(project);
  const res = await chatJSON({
    messages: P.readerMessages({
      project,
      chapter,
      text: truncate(chapter.text, 12000),
      platformLabel: tpl.platform.label,
      genreLabel: tpl.genre.label,
    }),
    role: 'critic', task: 'reader',
    ctx: { project, chapter, extra: {} },
    temperature: 0.5,
  });
  account(project, res);
  const data = res.data || {};
  chapter.readerReview = { ...data, at: nowISO() };
  saveChapter(project.id, chapter);
  const meta = project.chapters.find((c) => c.n === n);
  if (meta) meta.reader = data;
  return { readerReview: chapter.readerReview, usage: res.usage, cost: res.cost };
}

/* ---------------- 8.7 人物声线盲测 ---------------- */

function quotedDialogue(text = '', names = []) {
  const out = [];
  const re = /[“「]([^”」\n]{6,80})[”」]/g;
  let m;
  while ((m = re.exec(text))) {
    const quote = m[1].trim();
    const before = text.slice(Math.max(0, m.index - 90), m.index);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 40);
    const near = names.filter((name) => before.includes(name) || after.includes(name));
    if (quote && near.length === 1) out.push({ text: quote, speaker: near[0] });
    if (out.length >= 8) break;
  }
  return out;
}

export async function blindVoiceTest(project, n = 0) {
  const people = [project.bible?.protagonist, ...(project.bible?.cast || [])].filter((p) => p?.name);
  if (people.length < 2) throw new Error('至少需要两个有名字的人物才能做声线盲测');
  const names = people.map((p) => p.name);
  const chapter = n ? getChapter(project.id, n) : null;
  const fromChapter = chapter?.text ? quotedDialogue(chapter.text, names) : [];
  let mode = 'bible';
  let lines = [];
  let usage = { prompt: 0, completion: 0 };
  let cost = 0;

  if (fromChapter.length >= 4) {
    mode = 'chapter';
    lines = fromChapter.map((x) => ({ text: x.text, actual: x.speaker }));
  } else {
    const res = await chatJSON({
      messages: P.voiceSamplesMessages({ project, bibleBlock: bibleBlock(project) }),
      role: 'writer', task: 'voice_samples',
      ctx: { project, extra: {} }, temperature: 0.8,
    });
    account(project, res);
    usage = addUsage(usage, res.usage);
    cost += res.cost || 0;
    lines = (res.data?.lines || [])
      .filter((l) => l?.text && names.includes(l.speaker))
      .slice(0, 10)
      .map((l) => ({ text: String(l.text).trim(), actual: l.speaker }));
  }
  if (lines.length < 2) throw new Error('没有拿到足够的对白样本，请重试');

  const guessRes = await chatJSON({
    messages: P.voiceGuessMessages({
      project,
      bibleBlock: bibleBlock(project),
      lines: lines.map((l) => ({ text: l.text })),
    }),
    role: 'critic', task: 'voice_guess',
    ctx: { project, extra: { lines: lines.map((l) => ({ text: l.text })) } },
    temperature: 0.2,
  });
  account(project, guessRes);
  usage = addUsage(usage, guessRes.usage);
  cost += guessRes.cost || 0;
  const guesses = guessRes.data?.guesses || [];
  const byIndex = new Map(guesses.map((g) => [Number(g.index), g]));
  const rows = lines.map((l, i) => {
    const g = byIndex.get(i + 1) || {};
    const guess = names.includes(g.name) ? g.name : '';
    return {
      text: l.text,
      actual: l.actual,
      guess,
      confidence: Number(g.confidence) || 0,
      reason: String(g.reason || '').trim(),
      ok: guess === l.actual,
    };
  });
  const correct = rows.filter((r) => r.ok).length;
  const accuracy = Math.round((correct / rows.length) * 100);
  const result = {
    at: nowISO(), mode, chapter: n || null, total: rows.length, correct, accuracy,
    lines: rows,
    note: accuracy >= 80
      ? '声线可区分。继续保持，不要让口癖变成机械复读。'
      : accuracy >= 50
        ? '部分可分。给分不清的人补一个称呼习惯或禁忌话题，比加口癖更有效。'
        : '基本分不清。先补声线卡的称呼、禁忌与潜台词，再重测。',
  };
  project.voiceTest = result;
  saveProject(project);
  return { voiceTest: result, usage, cost };
}

/* ---------------- 8.6b 版本盲评 A/B ---------------- */

/* ---------------- 8.4 真双模型 A/B ---------------- */

/** 用 B 组执笔模型另写一版（只入版本，不改当前稿），供盲评对比 */
export async function abWriteDraft(project, n, { modelB = '', extraInstruction = '' } = {}) {
  const config = getConfig();
  const bTarget = resolveAuxTarget(config, 'writerB');
  const bModel = String(modelB || bTarget?.model || '').trim();
  if (!bModel) throw new Error('先在设置里启用 B 组执笔模型（设置 → 角色分配 → B 组执笔）');
  const ctx = buildWriteContext(project, n, { extraInstruction });
  const res = await chat({
    messages: ctx.messages,
    role: 'writer',
    model: bModel,
    connectionId: modelB ? '' : (bTarget?.connectionId || ''),
    task: 'prose_ab',
    ctx: { project, chapter: ctx.chapter, seed: `ab-${n}-${Date.now()}`, text: ctx.chapter.text || '' },
    maxTokens: proseMaxTokens(ctx.targetWords),
  });
  account(project, res);
  const text = (res.text || '').trim();
  if (!text) throw new Error('B 组模型没有返回正文');
  const chapter = ctx.chapter;
  chapter.versions = chapter.versions || [];
  const v = chapter.versions.length + 1;
  chapter.versions.push({
    v, at: nowISO(), source: 'ab-draft',
    note: `B 组模型稿（${bModel}）`, text, words: countWords(text),
  });
  saveChapter(project.id, chapter);
  const { flags, metrics } = runChecks({ project, chapter, text, memory: getMemory(project.id) });
  return { v, model: bModel, words: countWords(text), flags, metrics, usage: res.usage, cost: res.cost };
}

/** 记录人工盲评裁决，用于校准模型评审与人的一致率 */
export async function recordAbFeedback(project, n, { userWinner, modelWinner } = {}) {
  const entry = {
    at: nowISO(), n,
    user: ['A', 'B', 'tie'].includes(userWinner) ? userWinner : 'tie',
    model: ['A', 'B', 'tie'].includes(modelWinner) ? modelWinner : 'tie',
  };
  entry.agree = entry.user === entry.model;
  project.abCalibration = Array.isArray(project.abCalibration) ? project.abCalibration : [];
  project.abCalibration.push(entry);
  if (project.abCalibration.length > 200) project.abCalibration = project.abCalibration.slice(-200);
  saveProject(project);
  const total = project.abCalibration.length;
  const agree = project.abCalibration.filter((x) => x.agree).length;
  return { entry, agree, total, agreeRate: total ? Math.round((agree / total) * 100) : null };
}

export async function compareVersions(project, n, vA, vB) {  const chapter = getChapter(project.id, n);
  if (!chapter) throw new Error('章节不存在');
  const a = (chapter.versions || []).find((x) => Number(x.v) === Number(vA));
  const b = (chapter.versions || []).find((x) => Number(x.v) === Number(vB));
  if (!a || !b) throw new Error('请选择两个存在的版本');
  if (a.v === b.v) throw new Error('两个版本不能相同');
  const res = await chatJSON({
    messages: P.abCompareMessages({
      project,
      chapter,
      textA: truncate(a.text, 9000),
      textB: truncate(b.text, 9000),
    }),
    role: 'critic', task: 'ab_compare',
    ctx: { project, chapter, extra: { a: a.v, b: b.v } },
    temperature: 0.2,
  });
  account(project, res);
  const data = res.data || {};
  const winner = ['A', 'B', 'tie'].includes(data.winner) ? data.winner : 'tie';
  return {
    a: { v: a.v, source: a.source, note: a.note, words: a.words },
    b: { v: b.v, source: b.source, note: b.note, words: b.words },
    scoresA: data.A || {}, scoresB: data.B || {},
    winner,
    reason: String(data.reason || ''),
    usage: res.usage, cost: res.cost,
  };
}

/* ---------------- 8.5 导入：人物识别 ---------------- */

export async function extractCharacters(project, sample) {
  const res = await chatJSON({
    messages: P.characterExtractMessages({ sample: truncate(sample, 14000), title: project.title }),
    role: 'outliner', task: 'characters',
    ctx: { project, extra: { sample } }, temperature: 0.2,
  });
  account(project, res);
  const characters = (res.data.characters || []).filter((c) => c?.name);
  const mem = mergeCharacters(getMemory(project.id), characters);
  saveMemory(project.id, mem);
  return { characters, usage: res.usage, cost: res.cost };
}

/* ---------------- 9. 主线漂移 ---------------- */

export async function driftCheck(project, n) {
  const memory = getMemory(project.id);
  const sum = (memory.summaries || []).find((s) => s.n === n);
  if (!sum) return { skipped: true, reason: '本章尚无摘要' };
  const vol = (project.volumes || []).find((v) => n >= v.fromChapter && n <= v.toChapter);
  const res = await chatJSON({
    messages: P.driftMessages({
      project, volumeGoal: vol?.goal, mainline: project.bible?.mainline, summary: sum.summary,
    }),
    role: 'critic', task: 'drift', ctx: { project, chapter: { n }, extra: {} }, temperature: 0.2,
  });
  account(project, res);
  return { ...res.data, usage: res.usage, cost: res.cost };
}

/* ---------------- 版本 ---------------- */

export function addVersion(project, n, { text, source, note = '', scores = null, issues = null }) {
  const chapter = getChapter(project.id, n);
  if (!chapter) throw new Error('章节不存在');
  const v = (chapter.versions?.length || 0) + 1;
  chapter.versions = chapter.versions || [];
  chapter.versions.push({
    v,
    at: nowISO(),
    source,
    note,
    text,
    words: countWords(text),
    scores,
    issues,
  });
  chapter.currentVersion = v;
  chapter.text = text;
  chapter.wordCount = countWords(text);
  saveChapter(project.id, chapter);
  return { chapter, version: chapter.versions[chapter.versions.length - 1] };
}

export function restoreVersion(project, n, v) {
  const chapter = getChapter(project.id, n);
  const ver = chapter.versions?.find((x) => x.v === v);
  if (!ver) throw new Error('版本不存在');
  chapter.text = ver.text;
  chapter.currentVersion = v;
  chapter.status = 'drafted';
  saveChapter(project.id, chapter);
  const meta = project.chapters.find((c) => c.n === n);
  if (meta) { meta.status = 'drafted'; meta.stale = true; }
  return chapter;
}
