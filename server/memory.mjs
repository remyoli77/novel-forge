import { estimateTokens, grams, truncate, uid, nowISO, toStringList, minhash, sha256 } from './util.mjs';
import { composeTemplate, POVS, TENSES, PLATFORMS } from './templates.mjs';
import { stylePromptBlock } from './style.mjs';
import { techniqueBlock, pickTechniques } from './techniques.mjs';

/* ============ 上下文块 ============ */

const block = (label, text, priority, source = label) => ({
  label,
  text: (text || '').trim(),
  tokens: estimateTokens(text || ''),
  priority,
  source,
});

export function rulebookBlock(project) {
  const r = project?.bible?.rulebook;
  if (!r) return '';
  const principles = (r.principles || []).map((p, i) => `${i + 1}. ${p}`).join('\n');
  const terms = (r.terms || []).map((t) => {
    const effects = (t.effects || []).map((e) => `${e.key}${e.dynamic || e.delta == null ? '=?' : e.delta > 0 ? `+${e.delta}` : e.delta}`).join('、');
    return `· ${t.name}：${t.definition}${t.cost ? `；代价：${t.cost}` : ''}${t.exception ? `；例外：${t.exception}` : ''}${effects ? `；数值：${effects}` : ''}`;
  }).join('\n');
  const state = (r.state || []).map((s) =>
    `· ${s.label || s.key}：${s.initial}${s.type ? `（${s.type}${s.unit ? `/${s.unit}` : ''}）` : ''}${s.notes ? `（${s.notes}）` : ''}${Array.isArray(s.cues) && s.cues.length ? `；正文表现词：${s.cues.join('、')}` : ''}`).join('\n');
  const parts = [
    principles ? `【公理】\n${principles}` : '',
    terms ? `【操作】\n${terms}` : '',
    state ? `【状态】\n${state}` : '',
    r.turnRule ? `【转机规则】${r.turnRule}` : '',
    r.open?.length ? `【允许发散】${r.open.join('；')}` : '',
  ].filter(Boolean);
  return parts.length ? `【规则系统（硬约束）】\n${parts.join('\n')}` : '';
}

export function themeCardBlock(project) {
  const t = project?.bible?.themeCard;
  if (!t) return '';
  const motifs = (t.motifs || []).map((m) =>
    `· ${m.name || '母题'}：首次${m.setup || '—'}；重复${(m.recurrences || []).join('、') || '—'}；回收${m.payoff || '—'}；含义：${m.meaning || '—'}`).join('\n');
  const parts = [
    t.question ? `【主题问题】${t.question}` : '',
    t.lie ? `【主角相信的谎言】${t.lie}` : '',
    t.truth ? `【故事要逼他接受的真相】${t.truth}` : '',
    t.counter ? `【反题】${t.counter}` : '',
    t.cost ? `【接受真相的代价】${t.cost}` : '',
    motifs ? `【母题】\n${motifs}` : '',
  ].filter(Boolean);
  return parts.length ? `【主题卡（主题操作层）】\n${parts.join('\n')}` : '';
}

function voiceCardLine(person) {
  const v = person?.voiceCard;
  if (!v) return '';
  const parts = [
    v.rhythm ? `句长/节奏：${v.rhythm}` : '',
    v.lexicon ? `用词：${v.lexicon}` : '',
    v.address ? `称呼：${v.address}` : '',
    v.tics?.length ? `口癖：${v.tics.join('、')}` : '',
    v.taboo ? `禁忌：${v.taboo}` : '',
    v.subtext ? `潜台词：${v.subtext}` : '',
    v.sample ? `示例：「${v.sample}」` : '',
  ].filter(Boolean);
  return parts.length ? `· ${person.name || '未命名'}：${parts.join('；')}` : '';
}

/** 跨项目作者偏好：只写长期稳定、会影响本书写法的信息，控制在 300 token 内 */
export function authorProfileBlock(author) {
  if (!author) return '';
  const parts = [];
  const push = (label, value, max = 140) => {
    const text = truncate(String(value || '').trim(), max);
    if (text) parts.push(`${label}：${text}`);
  };
  push('常写题材', author.genres);
  push('文风偏好', author.style);
  const meta = [];
  if (author.pov) meta.push(`叙事视角 ${POVS[author.pov]?.label || author.pov}`);
  if (author.tense) meta.push(`时态 ${TENSES[author.tense]?.label || author.tense}`);
  if (Number(author.wordsPerChapter) > 0) meta.push(`常用章长 ${Number(author.wordsPerChapter)} 字`);
  if (author.platform) meta.push(`目标平台 ${PLATFORMS[author.platform]?.label || author.platform}`);
  if (meta.length) parts.push(meta.join('；'));
  push('禁忌/雷点', author.taboos, 220);
  push('写作备注', author.notes, 180);
  if (!parts.length) return '';
  return `【作者偏好（跨项目长期有效；与本书圣经冲突时以本书为准）】\n${parts.map((x) => `· ${x}`).join('\n')}`;
}

/** 作者批注块：未解决的批注注入写作/修订/大纲提示词 */
export function annotationsBlock(chapter) {
  const list = (Array.isArray(chapter?.annotations) ? chapter.annotations : []).filter((a) => a && !a.resolved && a.text);
  if (!list.length) return '';
  return `【作者批注（必须在本章落实；落实后在批注面板标记已解决）】\n${list
    .map((a) => `· ${truncate(a.text, 120)}${a.quote ? `（针对原文：「${truncate(a.quote, 24, true)}」）` : ''}`)
    .join('\n')}`;
}

export function bibleBlock(project) {  const b = project.bible;
  if (!b) return '';
  const voices = [b.protagonist, ...(b.cast || [])].map(voiceCardLine).filter(Boolean);
  const base = [
    `【已定卖点】${b.logline || ''}`,
    `【主题】${b.theme || ''}`,
    `【核心冲突】${b.conflict || ''}`,
    `【世界规则】`,
    ...(b.worldRules || []).map((r, i) => `${i + 1}. ${r}`),
    `【主角】${b.protagonist?.name || ''}：想要${b.protagonist?.desire || ''}；缺陷是${b.protagonist?.flaw || ''}；弧光：${b.protagonist?.arc || ''}；口吻：${b.protagonist?.voice || ''}`,
    `【主要人物】`,
    ...(b.cast || []).map((c) => `· ${c.name}（${c.role || ''}）：想要${c.desire || ''}；缺陷${c.flaw || ''}；说话${c.voice || ''}`),
    voices.length ? `【声线卡（对白必须能盲听分辨）】\n${voices.join('\n')}` : '',
    `【主线】`,
    ...(b.mainline || []).map((m, i) => `${i + 1}. ${m}`),
    `【禁忌】${(b.taboos || []).join('；')}`,
  ].join('\n');
  const theme = themeCardBlock(project);
  const rules = rulebookBlock(project);
  return [base, theme, rules].filter(Boolean).join('\n\n');
}

export function volumeBlock(project, chapterN) {
  const vols = project.volumes || [];
  if (!vols.length) return '';
  const cur = vols.find((v) => chapterN >= v.fromChapter && chapterN <= v.toChapter) || vols[0];
  const idx = vols.indexOf(cur);
  const prev = vols[idx - 1];
  const next = vols[idx + 1];
  return [
    `【当前卷】${cur.title || `第${cur.n}卷`}（第${cur.fromChapter}–${cur.toChapter}章）`,
    `卷目标：${cur.goal || ''}`,
    cur.themeStage ? `主题阶段：${cur.themeStage}` : '',
    `冲突阶梯：${(cur.ladder || []).join(' → ')}`,
    `关键事件：${(cur.keyEvents || []).join('；')}`,
    `卷末钩子：${cur.endHook || ''}`,
    prev ? `【上一卷摘要】${prev.title}：${prev.goal || ''}；结尾：${prev.endHook || ''}` : '',
    next ? `【下一卷方向】${next.title}：${next.goal || ''}` : '',
  ].filter(Boolean).join('\n');
}

export function outlineBlock(chapter, rulebook = null) {
  const o = chapter.outline;
  if (!o) return '';
  const beats = (Array.isArray(o.beats) ? o.beats : []).map((b, i) =>
    `${i + 1}. [${b.time || ''} · ${b.place || ''} · POV ${b.pov || ''}] 目标：${b.goal || ''}；阻碍：${b.obstacle || ''}；转折：${b.turn || ''}${b.valueBefore || b.valueAfter ? `；价值：${b.valueBefore || '?'} → ${b.valueAfter || '?'}` : ''}；出章钩子：${b.exit_hook || ''}`
  );
  const tm = o.themeMove;
  const themeLine = tm && (tm.beliefTested || tm.choice || tm.cost || tm.motif || tm.question)
    ? `主题提示（写作私有，禁止抄进正文）：检验「${tm.beliefTested || '—'}」；选择：${tm.choice || '—'}；代价：${tm.cost || '—'}；母题：${tm.motif || '—'}；给读者的余味：${tm.question || '—'}`
    : '';
  const ops = Array.isArray(o.ruleOps) ? o.ruleOps : [];
  const deltas = Array.isArray(o.stateDelta) ? o.stateDelta : [];
  const stateOf = (key) => (rulebook?.state || []).find((s) => s.key === key);
  const costLines = deltas
    .filter((d) => {
      const change = String(d.change || '').trim();
      return change && !/^(0|不变|无变化|未变)$/.test(change) && !/^[+\-]?0(?:\.0+)?$/.test(change);
    })
    .map((d) => {
      const st = stateOf(d.key) || { key: d.key, label: d.key };
      const label = st.label || st.key || d.key;
      const core = label.replace(/(等级|存续|私密|数量|状态|值|数|总|剩余)/g, '').trim() || label;
      const word = core.length > 2 ? core.slice(-2) : core;
      const cues = (Array.isArray(st.cues) ? st.cues : []).map((c) => String(c || '').trim()).filter(Boolean);
      const how = cues.length
        ? `正文用具体征兆落地即可（出现「${cues.slice(0, 6).join('」「')}」之一，让人物自己数/看账册/从他人反应里感到），不必报数字`
        : `正文必须出现「${word}」或「${label}」，并用一个具体画面落地（人物自己数/看账册/他人转告），不要用系统弹窗直接报答案`;
      return `· ${label}（${d.key}）${d.change}${d.reason ? `：${d.reason}` : ''}。${how}。`;
    });
  const prior = o.ruleAudit?.prior;
  const next = o.ruleAudit?.next;
  const stateLabel = (key) => (rulebook?.state || []).find((s) => s.key === key)?.label || key;
  const fmtState = (obj) => Object.entries(obj || {})
    .filter(([, v]) => v !== '' && v != null)
    .map(([k, v]) => `${stateLabel(k)}=${v}`).join('，');
  const hardFacts = (prior || next)
    ? [
        '【本章硬事实（最高优先级）】',
        prior ? `写前：${fmtState(prior)}` : '',
        next ? `写后：${fmtState(next)}` : '',
        '正文里的层数、次数、金额、人数只能使用上面这组数字；beat、ruleOps.target、旧 state 文字若与它冲突，以本块为准，必要时改写动作或对白，不能照抄旧数字。',
      ].filter(Boolean)
    : [];
  // 写前逻辑审校留下的 medium 级提醒：写手要按修法规避，别把有问题的 beat 原样落成正文
  const logicNotes = (Array.isArray(o.logicAudit?.issues) ? o.logicAudit.issues : [])
    .filter((x) => x && x.severity !== 'high' && (x.why || x.fix))
    .slice(0, 5);
  const logicBlock = logicNotes.length
    ? [`【写前审校提醒（不是正文，写时按修法规避，不要照抄原句）】`,
        ...logicNotes.map((x, i) => `${i + 1}. ${x.where ? `[${x.where}] ` : ''}${x.why || ''}${x.fix ? `；修法：${x.fix}` : ''}`)].join('\n')
    : '';
  return [
    ...hardFacts,
    `【本章】第${chapter.n}章 ${o.title || chapter.title || ''}`,
    `作用：${o.purpose || ''}`,
    o.newEvent ? `新推进：${o.newEvent}${o.volumeStep ? `（卷阶梯 ${o.volumeStep}）` : ''}` : '',
    themeLine,
    ops.length ? `规则操作（正文必须真实发生）：${ops.map((x) => `${x.op}${x.target ? `→${x.target}` : ''}（代价：${x.cost || '—'}）`).join('；')}
状态数字只以上方【规则数值账本】和下方【状态变化】为准；ruleOps 里的旧状态文字可能过期，若与本账本冲突，以账本为准，不要照抄旧数字。` : '',
    costLines.length ? `状态变化（写后硬校验，正文必须出现对应词）：\n${costLines.join('\n')}` : '',
    logicBlock,
    `分镜：`,
    ...beats,
    toStringList(o.mustInclude).length ? `必须包含：${toStringList(o.mustInclude).join('；')}` : '',
    toStringList(o.mustAvoid).length ? `禁止出现：${toStringList(o.mustAvoid).join('；')}` : '',
    (Array.isArray(o.mustRegex) && o.mustRegex.length) ? `必须命中（正则硬契约，逐字满足，写后会校验）：${o.mustRegex.map((r) => `/${r}/`).join('；')}` : '',
    `目标字数：${o.targetWords || 2400}`,
  ].filter(Boolean).join('\n');
}

export function factActiveAt(f, n) {
  return Number(f.chapter) < n && (!f.retiredChapter || Number(f.retiredChapter) >= n);
}

/** 第 n 章开始时的人物状态：只使用该时点前已生效、且尚未失效的事实 */
export function characterStateAt(character, memory, n) {
  const name = character?.name;
  if (!name) return { state: character?.state || {}, via: 'latest', asOf: n };
  const all = (memory?.facts || []).filter((f) => f.subject === name);
  const rels = (memory?.relations || []).filter((r) =>
    (r.from === name || r.to === name)
    && Number(r.chapter || 0) <= n
    && (!r.retiredChapter || Number(r.retiredChapter) > n));
  const relState = rels.map((r) => {
    const other = r.from === name ? r.to : r.from;
    const dir = r.from === name ? '→' : '←';
    return `${dir}${other} ${r.type || '关系'}${r.note ? `（${r.note}）` : ''}`;
  });
  if (!all.length) {
    const base = { ...(character?.state || {}) };
    if (relState.length) base.relations = relState;
    return { state: base, via: relState.length ? 'relations' : 'latest', asOf: n };
  }
  const facts = all.filter((f) => factActiveAt(f, n)).sort((a, b) => Number(a.chapter) - Number(b.chapter));
  const future = all.some((f) => Number(f.chapter) >= n);
  const out = {};
  let location = '';
  let condition = '';
  const holding = [];
  const relationships = [];
  const knows = [];
  for (const f of facts) {
    if (f.predicate === '位置') location = f.object;
    else if (f.predicate === '状态') condition = f.object;
    else if (f.predicate === '生死') condition = /死|亡|殒|毙/.test(f.object) ? '已死亡' : (f.object || condition);
    else if (f.predicate === '持有' && f.object) holding.push(f.object);
    else if (f.predicate === '关系' && f.object) relationships.push(f.object);
    else if (f.predicate === '知情' && f.object) knows.push(f.object);
  }
  if (location) out.location = location;
  if (condition) out.condition = condition;
  if (holding.length) out.holding = [...new Set(holding)].join('、');
  if (relationships.length) out.relationships = [...new Set(relationships)];
  if (knows.length) out.knows = [...new Set(knows)];
  if (relState.length) out.relations = relState;
  return { state: out, via: Object.keys(out).length ? 'facts' : (future ? 'none' : 'latest'), asOf: n };
}

export function characterCard(c, { compact = false, memory = null, asOf = 0 } = {}) {
  const temporal = asOf && memory ? characterStateAt(c, memory, asOf) : null;
  const st = temporal?.state || c.state || {};
  const relationships = temporal
    ? (temporal.via === 'latest' ? (c.relationships || []) : (st.relationships || []))
    : (c.relationships || []);
  const stateBits = [
    st.location ? `位置:${st.location}` : '',
    st.condition ? `状态:${st.condition}` : '',
    st.holding ? `持有:${st.holding}` : '',
    st.knows?.length ? `已知:${st.knows.slice(-4).join('、')}` : '',
    st.relations?.length ? `关系图:${st.relations.slice(-4).join('；')}` : '',
  ].filter(Boolean).join('；');
  if (compact) {
    return `· ${c.name}（${c.role || '角色'}）：想要${c.desire || '—'}；缺陷${c.flaw || '—'}；口吻${c.voice || '—'}${stateBits ? `；${stateBits}` : ''}`;
  }
  return [
    `◆ ${c.name}（${c.role || '角色'}）`,
    c.desire ? `欲望：${c.desire}` : '',
    c.fear ? `恐惧：${c.fear}` : '',
    c.secret ? `秘密：${c.secret}（不可让其他角色知道）` : '',
    c.flaw ? `缺陷：${c.flaw}` : '',
    c.voice ? `说话方式：${c.voice}` : '',
    c.traits?.length ? `性格锚点：${c.traits.join('、')}` : '',
    relationships.length ? `关系：${relationships.join('；')}` : '',
    c.arc ? `弧光进度：${c.arc}` : '',
    stateBits ? `${asOf ? `第${asOf}章状态` : '当前状态'}：${stateBits}` : '',
  ].filter(Boolean).join('\n');
}

/* ============ BM25 轻量检索 ============ */

function buildDocs({ memory, materials, craftCards, excludeChapter }) {
  const docs = [];
  for (const c of memory.canon || []) {
    docs.push({ id: c.id, kind: 'canon', title: c.title, text: `${c.title} ${c.body} ${(c.tags || []).join(' ')}`, ref: c });
  }
  for (const l of memory.locations || []) {
    docs.push({ id: l.id, kind: 'location', title: l.name, text: `${l.name} ${l.body || ''} ${['sound', 'smell', 'light'].map((k) => l.senses?.[k] || '').join(' ')}`, ref: l });
  }
  for (const c of memory.characters || []) {
    docs.push({ id: c.id, kind: 'character', title: c.name, text: `${c.name} ${c.role || ''} ${c.desire || ''} ${c.flaw || ''}`, ref: c });
  }
  for (const s of memory.summaries || []) {
    if (excludeChapter && Math.abs(s.n - excludeChapter) <= 1) continue;
    docs.push({ id: `sum-${s.n}`, kind: 'summary', title: `第${s.n}章摘要`, text: s.summary, ref: s });
  }
  for (const m of materials || []) {
    // 素材按块存：{id,title,tags,chunks:[{id,text}]}
    for (const ch of m.chunks || []) {
      docs.push({ id: ch.id, kind: 'material', title: m.title, text: ch.text, ref: { ...ch, materialId: m.id, materialTitle: m.title, tags: m.tags } });
    }
  }
  for (const c of craftCards || []) {
    docs.push({
      id: c.id, kind: 'craft', title: c.title,
      text: `${c.title} ${c.type || ''} ${c.summary || ''} ${c.usage || ''} ${(c.tags || []).join(' ')}`,
      ref: c,
    });
  }
  return docs;
}

export function search({ memory, materials = [], craftCards = [], query = '', k = 6, excludeChapter = 0 }) {
  const docs = buildDocs({ memory, materials, craftCards, excludeChapter });
  if (!docs.length || !query.trim()) return [];
  const qGrams = grams(query);
  if (!qGrams.length) return [];
  const qSet = new Set(qGrams);
  const N = docs.length;
  const df = new Map();
  const prepared = docs.map((d) => {
    const g = grams(d.text);
    const tf = new Map();
    for (const x of g) tf.set(x, (tf.get(x) || 0) + 1);
    for (const x of new Set(g)) df.set(x, (df.get(x) || 0) + 1);
    return { d, tf, len: g.length || 1 };
  });
  const avgLen = prepared.reduce((a, p) => a + p.len, 0) / prepared.length || 1;
  const k1 = 1.5, b = 0.75;
  const scored = prepared.map(({ d, tf, len }) => {
    let score = 0;
    for (const q of qSet) {
      const f = tf.get(q) || 0;
      if (!f) continue;
      const n = df.get(q) || 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * len) / avgLen)));
    }
    return { ...d, score };
  });
  const max = Math.max(...scored.map((s) => s.score), 1e-6);
  const ranked = scored
    .filter((s) => s.score > 0)
    .map((s) => ({ ...s, score: Math.round((s.score / max) * 100) / 100, bm25: s.score }))
    .sort((a, b2) => b2.score - a.score);

  // 混合重排：BM25 × 查询词字面覆盖率 × 直接命中加成 → 打散"同一素材多块霸榜"
  const qTokens = [...new Set(grams(query))];
  const rerank = (item) => {
    const text = String(item.text || '');
    const hit = qTokens.filter((g) => text.includes(g)).length;
    const coverage = qTokens.length ? hit / qTokens.length : 0;
    const titleHit = qTokens.some((g) => String(item.title || '').includes(g)) ? 1 : 0;
    const hybrid = item.score * 0.55 + coverage * 0.35 + titleHit * 0.1;
    return { ...item, coverage: Math.round(coverage * 100) / 100, hybrid: Math.round(hybrid * 100) / 100 };
  };

  // 多样性：同一来源（同素材/同卡）最多 2 条，避免一个文档占满结果
  const picked = [];
  const perSource = new Map();
  for (const item of ranked.map(rerank).sort((a, b2) => b2.hybrid - a.hybrid)) {
    const key = `${item.kind}:${item.ref?.materialId || item.ref?.id || item.id}`;
    const used = perSource.get(key) || 0;
    if (used >= 2) continue;
    perSource.set(key, used + 1);
    picked.push(item);
    if (picked.length >= k) break;
  }
  if (picked.length < k) {
    for (const item of ranked.map(rerank)) {
      if (picked.some((p) => p.id === item.id)) continue;
      picked.push(item);
      if (picked.length >= k) break;
    }
  }
  return picked;
}

/* ============ 上下文装配 ============ */

/* ---------------- 长书压缩记忆（目标 800–1200 token） ---------------- */

export function compactMemoryBlock(project, memory, chapter, castNames = new Set()) {
  const n = chapter?.n || 1;
  const parts = [];
  const rs = memory.ruleState;
  const labels = new Map((project?.bible?.rulebook?.state || []).map((s) => [s.key, s.label || s.key]));
  const fmt = (obj) => Object.entries(obj || {}).filter(([, v]) => v !== '' && v != null)
    .map(([k, v]) => `${labels.get(k) || k}=${v}`).join('，');
  const nextText = fmt(chapter?.outline?.ruleAudit?.next);
  if ((rs && typeof rs === 'object') || nextText) {
    const values = rs && typeof rs === 'object' ? fmt(rs) : '';
    if (values || nextText) parts.push(`【规则状态】${values}${nextText ? `${values ? ' → ' : ''}本章预期 ${nextText}` : ''}`);
  }
  const sums = (memory.summaries || []).filter((s) => s.n < n).sort((a, b) => a.n - b.n).slice(-3);
  if (sums.length) parts.push(`【近情】${sums.map((s) => `第${s.n}章 ${truncate(s.summary, 80)}`).join('；')}`);

  const chars = (memory.characters || []).filter((c) => castNames.size === 0 || castNames.has(c.name)).slice(0, 4);
  if (chars.length) {
    parts.push(`【在场人物（第${n}章时点）】${chars.map((c) => {
      const st = characterStateAt(c, memory, n).state;
      const bits = [st.location ? `在${st.location}` : '', st.condition || '', st.holding ? `持有${st.holding}` : '', st.knows?.length ? `知道${st.knows.slice(-2).join('、')}` : ''].filter(Boolean);
      return `${c.name}（${c.role || ''}）想要${truncate(c.desire || '', 20)}；缺陷${truncate(c.flaw || '', 20)}${bits.length ? `；${bits.join('，')}` : ''}`;
    }).join('；')}`);
  }

  const facts = (memory.facts || []).filter((f) => factActiveAt(f, n))
    .filter((f) => castNames.size === 0 || castNames.has(f.subject) || n - (f.chapter || 0) <= 8)
    .slice(-8);
  if (facts.length) parts.push(`【事实】${facts.map((f) => `${f.subject}${f.predicate}=${truncate(f.object, 24)}`).join('；')}`);

  const fs = (memory.foreshadows || []).filter((f) => f.status === 'open')
    .filter((f) => !f.dueCh || f.dueCh <= n + 8).slice(-5);
  if (fs.length) parts.push(`【伏笔】${fs.map((f) => `${truncate(f.clue, 28)}${f.dueCh ? `（第${f.dueCh}章）` : ''}`).join('；')}`);

  const ps = (memory.promises || []).filter((p) => p.status === 'open')
    .filter((p) => !p.dueCh || p.dueCh <= n + 5).slice(-5);
  if (ps.length) parts.push(`【承诺】${ps.map((p) => `${truncate(p.text, 28)}${p.dueCh ? `（第${p.dueCh}章到期）` : ''}`).join('；')}`);

  const canon = (memory.canon || []).slice(0, 5);
  if (canon.length) parts.push(`【设定】${canon.map((c) => `${c.title}：${truncate(c.body, 36)}`).join('；')}`);

  if (project?._prevText) parts.push(`【上章结尾】${truncate(project._prevText, 220, true)}`);
  return parts.join('\n');
}


/** 三层知识边界：作者真相 / 读者已知 / 角色已知，防止角色未卜先知。 */
export function knowledgeBoundaryBlock(project, memory, chapter, castNames = new Set()) {
  const n = Number(chapter?.n) || 1;
  const bible = project?.bible || {};
  const secrets = [];
  if (bible.protagonist?.secret) secrets.push({ who: bible.protagonist.name || '主角', text: bible.protagonist.secret });
  for (const c of bible.cast || []) if (c?.secret) secrets.push({ who: c.name || '配角', text: c.secret });
  for (const s of bible.secrets || []) if (s) secrets.push({ who: '设定', text: String(s) });
  const allFacts = (memory?.facts || []).filter((f) => f.status === 'active');
  const futureFacts = allFacts.filter((f) => Number(f.chapter || 0) > n);
  const readerFacts = allFacts.filter((f) => Number(f.chapter || 0) < n && factActiveAt(f, n));
  const chars = (memory?.characters || []).filter((c) => castNames.has(c.name));
  const lines = ['【知识边界（硬约束）】'];
  lines.push(`作者真相（只有你知道；不能直接让角色知道，也不能借旁白提前说破）：${secrets.length ? secrets.slice(0, 4).map((s) => `【${s.who}】${truncate(s.text, 40, true)}`).join('；') : '无额外秘密'}${futureFacts.length ? `；另有 ${futureFacts.length} 条未来事实未发生，禁止提前使用` : ''}`);
  lines.push(`读者已知（截至第${n - 1}章，正文可以引用）：${readerFacts.length ? readerFacts.slice(-10).map((f) => `${f.subject}${f.predicate}=${truncate(f.object, 24, true)}`).join('；') : '（暂无已揭示事实）'}`);
  for (const c of chars.slice(0, 6)) {
    const st = characterStateAt(c, memory, n).state;
    const knows = st.knows?.length ? st.knows.slice(-6).join('、') : '（未登记已知信息）';
    lines.push(`角色【${c.name}】已知：${knows}`);
  }
  const rels = (memory?.relations || []).filter((r) =>
    (castNames.has(r.from) || castNames.has(r.to))
    && Number(r.chapter || 0) < n
    && (!r.retiredChapter || Number(r.retiredChapter) > n));
  if (rels.length) lines.push(`已发生关系：${rels.slice(-8).map((r) => `${r.from}→${r.to} ${r.type || '关系'}${r.note ? `（${truncate(r.note, 20, true)}）` : ''}`).join('；')}`);
  const events = (memory?.timeline || []).filter((e) => Number(e.chapter || 0) < n).slice(-6);
  if (events.length) lines.push(`已发生事件：${events.map((e) => `第${e.chapter}章 ${truncate(e.event || '', 26, true)}${e.effect ? `→${truncate(e.effect, 20, true)}` : ''}`).join('；')}`);
  // 物证账本：谁拿着什么、在哪、什么状态。已经 locked/lost/destroyed 的物件不能无故出现在手里。
  const props = (memory?.props || []).filter((p) => Number(p.chapter || 0) <= n);
  if (props.length) {
    const stateLabel = { held: '在手', locked: '锁起', lost: '遗失', destroyed: '已毁', taken: '被夺', unknown: '不明' };
    lines.push(`物证账本（截至上一章）：${props.slice(-10).map((p) => {
      const where = [p.holder ? `${p.holder}持有` : '', p.place ? `在${p.place}` : '', stateLabel[p.state] || p.state].filter(Boolean).join('/');
      return `${p.name}（${where}）`;
    }).join('；')}`);
    lines.push('物证纪律：账本里标记为「锁起/遗失/已毁/被夺」的物件，不能在本章被同一角色随手取出使用；要使用必须先写清谁在何时取回、如何取回。');
  }
  lines.push('写作纪律：角色只能依据自己的「已知」行动和说话；作者真相、未来事实、其他角色的秘密，未在本章之前揭示的，不得由角色直接说出，也不能用旁白替读者提前揭晓。');
  return lines.join('\n');
}

export function assembleContext({ project, memory, chapter, materials = [], config, extraInstruction }) {
  const tpl = composeTemplate(project);
  const blocks = [];
  const sources = [];
  const budget = Math.floor((config.contextWindow || 64000) * (config.contextBudgetRatio || 0.55));
  const compact = project.settings?.contextMode === 'compact'
    || project.settings?.compactContext === true
    || (project.settings?.compactContext !== false && (project.lengthPlan?.targetChapters || 0) >= 120);

  blocks.push(block('文风与题材契约', tpl.block, 100));
  const styleText = stylePromptBlock(project.styleProfile);
  if (styleText) blocks.push(block('作者文风指纹', styleText, 99));

  const authorText = authorProfileBlock(config?.authorProfile);
  if (authorText) blocks.push(block('作者偏好（跨项目）', authorText, 96));

  const bb = bibleBlock(project);
  if (bb) blocks.push(block('全书圣经', truncate(bb, 1400), 95));

  const rs = memory.ruleState;
  const ruleNext = chapter?.outline?.ruleAudit?.next;
  if (!compact && ((rs && typeof rs === 'object') || (ruleNext && typeof ruleNext === 'object'))) {
    const labels = new Map((project?.bible?.rulebook?.state || []).map((s) => [s.key, s.label || s.key]));
    const fmt = (obj) => Object.entries(obj || {}).filter(([, v]) => v !== '' && v != null)
      .map(([k, v]) => `${labels.get(k) || k}=${v}`).join('，');
    const values = fmt(rs);
    const nextText = fmt(ruleNext);
    if (values || nextText) {
      blocks.push(block('规则数值账本', `${values ? `当前：${values}` : ''}${nextText ? `\n本章大纲预期：${nextText}` : ''}`, 94));
    }
  }

  const vb = volumeBlock(project, chapter.n);
  if (vb) blocks.push(block('当前卷', vb, 90));

  const ob = outlineBlock({ ...chapter, outline: chapter.outline });
  if (ob) blocks.push(block('本章分镜', ob, 100));

  const tech = techniqueBlock({ project, chapter, n: chapter.n });
  if (tech) {
    blocks.push(block('本章技法提示', tech, 89));
    for (const t of pickTechniques(project, chapter, chapter.n)) {
      sources.push({ kind: 'technique', id: t.id, title: t.title, type: t.type });
    }
  }

  const notes = annotationsBlock(chapter);
  if (notes) blocks.push(block('作者批注', notes, 97));

  if (extraInstruction) blocks.push(block('本章特别要求', extraInstruction, 100, 'user'));

  // 在场人物：大纲里出现的角色
  const castNames = new Set([...(chapter.outline?.cast || []), ...(chapter.outline?.beats || []).map((b) => b.pov)].filter(Boolean));
  const kb = knowledgeBoundaryBlock(project, memory, chapter, castNames);
  if (kb) blocks.push(block('知识边界（作者真相 / 读者已知 / 角色已知）', kb, 95));
  if (compact) {
    const cm = compactMemoryBlock(project, memory, chapter, castNames);
    if (cm) blocks.push(block('压缩记忆（长书模式，约 800–1200 token）', cm, 92));
  } else {
    const chars = (memory.characters || []).filter((c) => castNames.has(c.name));
    const pickChars = chars.length ? chars : (memory.characters || []).slice(0, 4);
    if (pickChars.length) {
      blocks.push(block('在场人物卡', pickChars.map((c) => characterCard(c, { memory, asOf: chapter.n })).join('\n\n'), 92));
    }

    // 事实账本：与在场人物相关或近 10 章内仍有效的事实
    const activeFacts = (memory.facts || []).filter((f) => factActiveAt(f, chapter.n));
    const factHits = activeFacts.filter((f) => castNames.has(f.subject) || (chapter.n - (f.chapter || 0) <= 10));
    if (factHits.length) {
      blocks.push(block('事实账本（硬约束）', factHits.slice(-16).map((f) =>
        `· ${f.subject}｜${f.predicate}：${f.object}（第${f.chapter}章）`
      ).join('\n'), 93));
    }

    // 常驻地点
    const places = new Set((chapter.outline?.beats || []).map((b) => b.place).filter(Boolean));
    const locs = (memory.locations || []).filter((l) => places.has(l.name));
    if (locs.length) {
      blocks.push(block('场景设定（保持感官一致）', locs.map((l) =>
        `◆ ${l.name}：${l.body || ''}${l.senses ? `（声音：${l.senses.sound || '—'}；气味：${l.senses.smell || '—'}；光线：${l.senses.light || '—'}）` : ''}`
      ).join('\n'), 85));
    }

    // 活跃伏笔
    const due = (memory.foreshadows || []).filter((f) => f.status === 'open' && f.dueCh && f.dueCh >= chapter.n - 2 && f.dueCh <= chapter.n + 20);
    const openAll = (memory.foreshadows || []).filter((f) => f.status === 'open').slice(-8);
    const fs = due.length ? due : openAll;
    if (fs.length) {
      blocks.push(block('活跃伏笔（勿遗忘，时机到要推进）', fs.map((f) =>
        `· 第${f.plantedCh}章埋：${f.clue}${f.dueCh ? `（计划第${f.dueCh}章前后回收）` : ''}`
      ).join('\n'), 80));
    }

    // 承诺 / 代价账本：到期与超期优先
    const openPromises = (memory.promises || []).filter((p) => p.status === 'open');
    const promiseDue = openPromises
      .filter((p) => p.dueCh && p.dueCh <= chapter.n + 3)
      .sort((a, b) => (a.dueCh || 0) - (b.dueCh || 0));
    const promisePick = (promiseDue.length ? promiseDue : openPromises.slice(-6)).slice(0, 8);
    if (promisePick.length) {
      blocks.push(block('承诺账本（到期要兑现，兑现要有代价）', promisePick.map((p) => {
        const late = p.dueCh && p.dueCh < chapter.n ? `；已超期 ${chapter.n - p.dueCh} 章` : '';
        const dueText = p.dueCh ? `计划第${p.dueCh}章兑现${late}` : '未定期限';
        return `· [${p.kind || '承诺'}] ${p.text}（第${p.openedCh || '?'}章许下；${dueText}）`;
      }).join('\n'), 82));
    }

    // 关键设定
    const canon = (memory.canon || []).slice(0, 10);
    if (canon.length) {
      blocks.push(block('关键设定（硬约束）', canon.map((c) => `· ${c.title}：${truncate(c.body, 120)}`).join('\n'), 75));
    }

    // 近邻摘要
    const sums = (memory.summaries || []).filter((s) => s.n < chapter.n).sort((a, b) => a.n - b.n).slice(-3);
    if (sums.length) {
      blocks.push(block('前情摘要', sums.map((s) => `第${s.n}章：${s.summary}`).join('\n'), 88));
    }
  }

  // 关键词检索补充
  const query = [
    chapter.outline?.title, chapter.outline?.purpose,
    ...(chapter.outline?.beats || []).flatMap((b) => [b.goal, b.obstacle, b.turn, b.place]),
    ...toStringList(chapter.outline?.mustInclude),
  ].filter(Boolean).join(' ');
  const hits = search({ memory, materials, query, k: compact ? 2 : 4, excludeChapter: chapter.n }).filter((h) => h.kind === 'material' || h.kind === 'canon');
  if (hits.length) {
    blocks.push(block('相关素材与考据（可取材，不可照抄）', hits.map((h) =>
      `· [${h.kind === 'material' ? `素材:${h.ref.materialTitle}` : '设定'}] ${truncate(h.ref.text || h.ref.body || '', 220)}`
    ).join('\n'), 70));
    for (const h of hits) {
      if (h.kind === 'material') sources.push({ kind: 'material', id: h.ref.materialId, title: h.ref.materialTitle, type: 'chunk' });
    }
  }

  // 参考拆书沉淀的技法卡：只借鉴结构/节奏/观点，不照搬原句
  const craftCards = project.craftCards || [];
  if (craftCards.length) {
    const craftHits = search({ memory: {}, craftCards, query, k: compact ? 2 : 3 }).filter((h) => h.kind === 'craft');
    if (craftHits.length) {
      const typeLabel = { ability: '核心能力', narrative: '叙事手法', fragment: '叙事片段', viewpoint: '观点片段', style: '样式精华', structure: '故事结构', character: '人物塑造', meme: '用梗时机', hook: '爆点切入', foreshadow: '埋点规则' };
      blocks.push(block('参考技法卡（只借鉴结构，不可照搬原句）', craftHits.map((h) => {
        const c = h.ref;
        return `· [${typeLabel[c.type] || '技法'}] ${c.title}：${truncate(c.summary || '', 180)}${c.usage ? `｜用法：${truncate(c.usage, 120)}` : ''}`;
      }).join('\n'), 72));
      for (const h of craftHits) sources.push({ kind: 'craft', id: h.ref.id, title: h.ref.title, type: h.ref.type || '' });
    }
  }

  // 上章结尾原文
  const prev = project._prevText;
  if (!compact && prev) blocks.push(block('上一章结尾原文', truncate(prev, 700, true), 86));

  // 预算裁剪：按优先级
  blocks.sort((a, b) => b.priority - a.priority);
  const kept = [];
  let used = 0;
  const dropped = [];
  for (const b of blocks) {
    if (used + b.tokens <= budget) {
      kept.push(b);
      used += b.tokens;
    } else if (b.priority >= 90) {
      // 必选项压缩后仍纳入
      const ratio = Math.max(0.2, (budget - used) / Math.max(1, b.tokens));
      const cut = { ...b, text: truncate(b.text, Math.floor(b.text.length * ratio)), tokens: Math.floor(b.tokens * ratio), truncated: true };
      kept.push(cut);
      used += cut.tokens;
    } else {
      dropped.push(b.label);
    }
  }
  // 按注入顺序重排（新鲜度递减）
  const order = ['文风与题材契约', '作者文风指纹', '作者偏好（跨项目）', '全书圣经', '当前卷', '本章特别要求', '作者批注', '本章分镜', '本章技法提示', '在场人物卡', '事实账本（硬约束）', '场景设定（保持感官一致）', '活跃伏笔（勿遗忘，时机到要推进）', '关键设定（硬约束）', '相关素材与考据（可取材，不可照抄）', '前情摘要', '上一章结尾原文'];
  kept.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));

  return {
    blocks: kept,
    dropped,
    totalTokens: used,
    budget,
    sources,
    text: kept.map((b) => `【${b.label}】\n${b.text}`).join('\n\n'),
    template: tpl,
  };
}

/* ============ 记忆写入（编年史官产出） ============ */

/**
 * 物证状态确定性兜底：模型偶尔漏抽 propsAdd，而正文里其实写明了“锁进铁盒/塞回抽屉/掉了”。
 * 只识别三类极高置信句式，且必须带明确地点；识别不到就跳过，不猜。
 *   X 锁进/塞进/放进/压进 <地点>
 *   X 丢了/不见了/碎了/毁了
 */
export function inferPropStatesFromText(text = '', chapterN = 1) {
  const out = [];
  const src = String(text || '');
  if (!src.trim()) return out;
  const NON_PROP = /^(手|话|眼|头|脸|心|气|声音|目光|视线|脚步|身子|人|命)$/;
  // 去掉前导连词/代词/量词后，名字以“的X”或实体词结尾
  const cleanName = (raw) => String(raw || '')
    .replace(/^(于是|随后|接着|然后|最后|他|她|它|把|将|那|这|又|便|就|再|已|已经)+/, '')
    .trim();
  const push = (rawName, state, place, note) => {
    const name = cleanName(rawName);
    if (name.length < 2 || NON_PROP.test(name)) return;
    // 只收“像物件”的名字：含器物词，或以“的+器物”结尾
    if (!/刀|票|信|书|册|钥匙|印|符|牌|匣|盒|袋|瓶|盏|灯|镜|珠|玉|剑|笔|纸|绳|链|锁|图|卷|轴|骨|木|石|针|铃|壶|杯|碗|罐|箱|包|囊|带|扣|钉|铲|钩|扇|伞|布|衣|绢|帕|箫|笛|琴|鼓|钟|锣|匾|碑|棺|算盘|账本|名册|契|药|丹|令牌|面具|怀表|手表|手机|u盘|硬盘|相机|胶片|照片|存折|银行卡|文件|档案|清单/.test(name)) return;
    out.push({ name, state, place: place || '', note: note || '', chapter: chapterN });
  };
  const lockedRe = /([\u4e00-\u9fff]{2,10}?)(?:被)?(?:锁进|锁回|塞进|塞回|放进|放回|压进|收进)([\u4e00-\u9fff]{2,10}?)(?:里|中|内|底下)?[。，；\n]/g;
  for (const m of src.matchAll(lockedRe)) {
    push(m[1], 'locked', m[2].trim(), `正文写明：${m[0].trim()}`);
  }
  const goneRe = /([\u4e00-\u9fff]{2,10}?)(?:已经)?(?:丢了|不见了|碎了|毁了|烧了|被夺走|被抢走)/g;
  for (const m of src.matchAll(goneRe)) {
    const word = m[0].slice(m[1].length);
    const state = /夺|抢/.test(word) ? 'taken' : /碎|毁|烧/.test(word) ? 'destroyed' : 'lost';
    push(m[1], state, '', `正文写明：${m[0].trim()}`);
  }
  const seen = new Set();
  return out.filter((x) => {
    const key = `${x.name}|${x.state}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function applyChronicle(memory, data, chapter) {
  const n = chapter.n;
  const mem = JSON.parse(JSON.stringify(memory));

  // 摘要：同章覆盖
  mem.summaries = (mem.summaries || []).filter((s) => s.n !== n);
  if (data.summary) {
    mem.summaries.push({
      n,
      summary: data.summary,
      textHash: sha256(chapter?.text || ''),
      beatsDone: data.beatsDone || [],
      beatsMissing: missingBeats(chapter.outline, data.beatsDone || []),
      cast: data.cast || [],
      stateDelta: data.stateDelta || [],
      hook: data.hook || '',
      updatedAt: nowISO(),
    });
    mem.summaries.sort((a, b) => a.n - b.n);
  }

  // 设定增量
  for (const c of data.canonAdd || []) {
    if (!c?.title) continue;
    const exist = (mem.canon || []).find((x) => x.title === c.title);
    if (exist) {
      exist.body = c.body || exist.body;
      exist.anchors = [...new Set([...(exist.anchors || []), n])];
    } else {
      mem.canon.push({
        id: uid('c'), kind: c.kind || 'world', title: c.title, body: c.body || '',
        tags: c.tags || [], anchors: [n], status: 'active', createdAt: nowISO(),
      });
      if (c.kind === 'place') {
        mem.locations = mem.locations || [];
        if (!mem.locations.find((l) => l.name === c.title)) {
          mem.locations.push({ id: uid('l'), name: c.title, body: c.body || '', senses: {}, tags: c.tags || [], anchors: [n] });
        }
      }
    }
  }

  // 伏笔
  for (const f of data.foreshadowAdd || []) {
    if (!f?.clue) continue;
    if (!(mem.foreshadows || []).find((x) => x.clue === f.clue)) {
      mem.foreshadows.push({
        id: uid('f'), clue: f.clue, plantedCh: f.plantedCh || n,
        dueCh: f.dueCh || null, status: 'open', paidCh: null,
      });
    }
  }

  // 承诺 / 代价账本
  mem.promises = mem.promises || [];
  mem.promises = mem.promises.filter((p) => !(p.openedCh === n && p.status === 'open'));
  for (const p of data.promises || []) {
    const text = String(p?.text || '').trim();
    if (!text) continue;
    const action = p.action || 'open';
    if (action === 'open') {
      if (mem.promises.some((x) => x.text === text && (x.status === 'open' || x.openedCh === n))) continue;
      mem.promises.push({
        id: uid('pr'), kind: p.kind || 'goal', text,
        openedCh: n, dueCh: Number(p.dueCh) || null,
        status: 'open', closedCh: null, cost: String(p.cost || '').trim(),
        createdAt: nowISO(),
      });
    } else if (action === 'pay' || action === 'break') {
      const hit = mem.promises.find((x) => x.status === 'open'
        && (x.text === text || x.text.includes(text) || text.includes(x.text)));
      if (hit) {
        hit.status = action === 'pay' ? 'paid' : 'broken';
        hit.closedCh = n;
        hit.cost = String(p.cost || hit.cost || '').trim();
      }
    }
  }

  // 全文指纹：用于跨章重复检测
  mem.fingerprints = mem.fingerprints || {};
  mem.fingerprints[n] = minhash(chapter?.text || '', 64);

  // 事实账本：单值事实自动失效，多值事实靠 factsRetire 显式失效
  mem.facts = mem.facts || [];
  // 重登记本章时，先把本章来源的旧事实失效，避免改稿后残留
  for (const f of mem.facts) {
    if (f.status === 'active' && f.chapter === n) {
      f.status = 'retired';
      f.retiredChapter = n;
    }
  }
  const SINGLE = new Set(['生死', '位置', '身份', '状态', '年龄', '职业', '阵营', '职位']);
  for (const r of data.factsRetire || []) {
    if (!r?.subject || !r?.predicate) continue;
    for (const f of mem.facts) {
      if (f.status !== 'active') continue;
      if (f.subject !== r.subject || f.predicate !== r.predicate) continue;
      if (r.object && f.object !== r.object) continue;
      f.status = 'retired';
      f.retiredChapter = n;
    }
  }
  for (const f of data.factsAdd || []) {
    if (!f?.subject || !f?.predicate) continue;
    const subject = String(f.subject).trim();
    const predicate = String(f.predicate).trim();
    const object = String(f.object || '').trim();
    if (!object) continue;
    const chapter = Number(f.chapter) || n;
    if (SINGLE.has(predicate)) {
      for (const old of mem.facts) {
        if (old.status === 'active' && old.subject === subject && old.predicate === predicate && old.object !== object) {
          old.status = 'retired';
          old.retiredChapter = chapter;
        }
      }
    }
    const exists = mem.facts.some((x) => x.status === 'active' && x.subject === subject && x.predicate === predicate && x.object === object);
    if (!exists) {
      mem.facts.push({
        id: uid('fct'), subject, predicate, object, chapter,
        status: 'active', retiredChapter: null, createdAt: nowISO(),
      });
    }
  }

  // 物证账本：本章新增/变更的物件状态
  // propsAdd: [{ name, holder, place, state, note, knownBy }]
  // state：held（在手）/ locked（锁起）/ lost（遗失）/ destroyed（损毁）/ taken（被夺）
  mem.props = mem.props || [];
  const PROP_STATES = new Set(['held', 'locked', 'lost', 'destroyed', 'taken', 'unknown']);
  // 物证名归一化：真实模型与兜底抽取会给出近重复名
  // （「试笔废票」/「试笔废票（“砚”字）」/「庚字十七死当票」/「庚字十七册外死当票」），
  // 不合并就会同一件东西在账本里记两条，后面的“锁起/遗失”判断互相打架。
  const propKey = (name) => String(name || '')
    .replace(/[（(【\[][^）)】\]]*[）)】\]]/g, '')  // 去括号补充说明
    .replace(/[\s　"'“”‘’·、，,.。]/g, '')
    .trim();
  // 归一化键可能仍有「册外」「旧」这类修饰差异（庚字十七死当票 / 庚字十七册外死当票），
  // 再按"短键是长键子串且长度差 ≤4"认定同一物件。长度差太大会把不相干的票并到一起。
  const sameProp = (a, b) => {
    if (!a || !b) return false;
    if (a === b) return true;
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    return long.includes(short) && long.length - short.length <= 4;
  };
  // 旧数据里可能已经并存两条近重复物证：先按归一化键合并，保留最近更新的状态
  const deduped = [];
  for (const p of mem.props) {
    const key = propKey(p.name);
    const hit = key ? deduped.find((x) => sameProp(propKey(x.name), key)) : null;
    if (!hit) { deduped.push(p); continue; }
    const newer = (Number(p.chapter) || 0) >= (Number(hit.chapter) || 0) ? p : hit;
    const older = newer === p ? hit : p;
    Object.assign(hit, {
      ...newer,
      // 名字取更完整的那条（带括号说明的往往信息更多）
      name: String(newer.name || '').length >= String(older.name || '').length ? newer.name : older.name,
      history: [...(older.history || []), ...(newer.history || [])]
        .filter((h, i, arr) => arr.findIndex((x) => x.ch === h.ch && x.state === h.state && x.holder === h.holder && x.place === h.place) === i)
        .slice(-12),
      knownBy: [...new Set([...(older.knownBy || []), ...(newer.knownBy || [])])].slice(0, 12),
    });
  }
  mem.props = deduped;
  // 模型漏抽时用正文确定性兜底补一批；同名（按归一化键）的以模型结果为准
  const modelProps = Array.isArray(data.propsAdd) ? data.propsAdd : [];
  const modelKeys = modelProps.map((m) => propKey(m?.name)).filter(Boolean);
  const inferred = inferPropStatesFromText(chapter?.text || '', n)
    .filter((x) => !modelKeys.some((k) => sameProp(k, propKey(x.name))));
  for (const raw of [...modelProps, ...inferred]) {
    if (!raw?.name) continue;
    const propName = String(raw.name).trim().slice(0, 30);
    if (!propName) continue;
    const key = propKey(propName);
    if (!key) continue;
    const state = PROP_STATES.has(raw.state) ? raw.state : 'unknown';
    const holder = String(raw.holder || '').trim();
    const place = String(raw.place || '').trim();
    const note = String(raw.note || '').trim().slice(0, 120);
    const knownBy = Array.isArray(raw.knownBy)
      ? [...new Set(raw.knownBy.map((x) => String(x).trim()).filter(Boolean))].slice(0, 12)
      : [];
    const existing = mem.props.find((p) => sameProp(propKey(p.name), key));
    if (existing) {
      existing.state = state;
      existing.holder = holder || existing.holder;
      existing.place = place || existing.place;
      existing.note = note || existing.note;
      existing.chapter = n;
      existing.updatedAt = nowISO();
      if (knownBy.length) existing.knownBy = [...new Set([...(existing.knownBy || []), ...knownBy])].slice(0, 12);
      existing.history = [...(existing.history || []), { ch: n, state, holder, place, note }].slice(-12);
    } else {
      mem.props.push({
        id: uid('prp'), name: propName, state, holder, place, note, knownBy,
        chapter: n, createdAt: nowISO(), updatedAt: nowISO(),
        history: [{ ch: n, state, holder, place, note }],
      });
    }
  }

  // 关系图谱：本章新建立/改变/结束的关系
  mem.relations = (mem.relations || []).filter((r) => !(r.chapter === n && r.source === 'chronicle'));
  for (const r of data.relationsRetire || []) {
    if (!r?.from || !r?.to) continue;
    for (const rel of mem.relations) {
      if (rel.status !== 'active') continue;
      if (rel.from !== r.from || rel.to !== r.to) continue;
      if (r.type && rel.type !== r.type) continue;
      rel.status = 'retired';
      rel.retiredChapter = n;
    }
  }
  for (const r of data.relationsAdd || []) {
    if (!r?.from || !r?.to) continue;
    const from = String(r.from).trim();
    const to = String(r.to).trim();
    if (!from || !to || from === to) continue;
    const type = String(r.type || '关系').trim().slice(0, 20) || '关系';
    const note = String(r.note || '').trim().slice(0, 120);
    const exists = mem.relations.find((x) => x.status === 'active' && x.from === from && x.to === to && x.type === type);
    if (exists) {
      exists.note = note || exists.note;
      exists.chapter = n;
      exists.updatedAt = nowISO();
    } else {
      mem.relations.push({
        id: uid('rel'), from, to, type, note, chapter: n,
        status: 'active', retiredChapter: null, source: 'chronicle', createdAt: nowISO(),
      });
    }
  }

  // 时间线：重登记时先清掉本章自动条目，保留人工条目
  mem.timeline = mem.timeline || [];
  mem.timeline = mem.timeline.filter((x) => !(x.chapter === n && (x.source === 'chronicle' || !x.source)));
  for (const t of data.timelineAdd || []) {
    if (!t?.event) continue;
    const ch = t.chapter || n;
    if (mem.timeline.some((x) => x.chapter === ch && x.event === t.event)) continue;
    mem.timeline.push({
      id: uid('t'), storyTime: t.storyTime || '', chapter: ch, source: 'chronicle',
      event: t.event, cause: t.cause || '', effect: t.effect || '',
    });
  }

  // 人物状态增量（尽力解析"名字 动词 内容"）
  for (const delta of data.stateDelta || []) {
    const m = String(delta).match(/^(\S+?)\s+(获得|失去|前往|离开|受伤|知道|得知|持有|放下|答应|拒绝)\s*(.*)$/);
    if (!m) continue;
    const [, name, verb, rest] = m;
    const c = (mem.characters || []).find((x) => x.name === name);
    if (!c) continue;
    c.state = c.state || {};
    if (['获得', '持有'].includes(verb)) {
      const cur = c.state.holding || '';
      if (rest && !cur.includes(rest)) c.state.holding = [cur, rest].filter(Boolean).join('、');
    }
    if (verb === '失去') c.state.holding = rest;
    if (['前往', '离开'].includes(verb)) c.state.location = rest;
    if (verb === '受伤') c.state.condition = rest;
    if (['知道', '得知'].includes(verb)) c.state.knows = [...new Set([...(c.state.knows || []), rest])];
    c.anchors = [...new Set([...(c.anchors || []), n])];
  }

  // 依赖图
  mem.dependencies = mem.dependencies || {};
  const deps = new Set();
  for (const c of mem.characters || []) if (JSON.stringify(c.state || {}).includes(String(n))) deps.add(c.id);
  for (const c of data.canonAdd || []) {
    const hit = (mem.canon || []).find((x) => x.title === c.title);
    if (hit) deps.add(hit.id);
  }
  mem.dependencies[String(n)] = [...new Set([...(mem.dependencies[String(n)] || []), ...deps])];

  return mem;
}

function missingBeats(outline, beatsDone) {
  const beats = Array.isArray(outline?.beats) ? outline.beats : [];
  if (!beats.length || !beatsDone.length) return [];
  const doneGrams = beatsDone.map((d) => new Set(grams(String(d))));
  return beats
    .map((b, i) => ({ i, text: `${b.goal || ''}${b.turn || ''}${b.obstacle || ''}`, label: b.goal || `Beat ${i + 1}` }))
    .filter(({ text }) => {
      const src = new Set(grams(text));
      if (!src.size) return false;
      return !doneGrams.some((dg) => {
        let hit = 0;
        for (const g of dg) if (src.has(g)) hit++;
        return hit / Math.max(1, Math.min(src.size, dg.size)) >= 0.2;
      });
    })
    .map((b) => b.label);
}

/* ============ 影响面分析 ============ */

export function impactAnalysis({ project, memory, target }) {
  // target: {type:'canon'|'character'|'location'|'chapter', id?, n?}
  const term = target.term || '';
  const affected = [];
  const volumes = project.volumes || [];

  const scan = (text = '') => term && text.includes(term);

  for (const ch of project.chapters) {
    const reasons = [];
    if (target.type === 'chapter' && ch.n === target.n) reasons.push('本章本身');
    if (term) {
      if (scan(JSON.stringify(ch.outline || {}))) reasons.push('章节大纲引用');
      const s = (memory.summaries || []).find((x) => x.n === ch.n);
      if (s && scan(s.summary)) reasons.push('章末摘要引用');
      if (s && (s.cast || []).includes(term)) reasons.push('出场人物');
    }
    if (reasons.length) {
      affected.push({
        n: ch.n,
        title: ch.title,
        status: ch.status,
        severity: reasons.includes('本章本身') || reasons.includes('章节大纲引用') ? 'high' : 'medium',
        reasons,
      });
    }
  }

  // 未来章节：同卷 + 通过伏笔关联
  for (const f of memory.foreshadows || []) {
    if (f.status !== 'open') continue;
    if (f.clue && term && f.clue.includes(term) && f.dueCh && !affected.find((a) => a.n === f.dueCh)) {
      affected.push({ n: f.dueCh, title: `第${f.dueCh}章（计划回收伏笔）`, status: 'planned', severity: 'high', reasons: ['伏笔回收点'] });
    }
  }

  affected.sort((a, b) => a.n - b.n);
  const vol = volumes.find((v) => affected[0] && affected[0].n >= v.fromChapter && affected[0].n <= v.toChapter);

  return {
    term,
    affected,
    summary: affected.length
      ? `共 ${affected.length} 处直接依赖「${term}」${vol ? `，最早在第${affected[0].n}章（${vol.title}）` : ''}。`
      : `未发现对「${term}」的显式依赖；仍建议抽查同卷章节。`,
    options: [
      { id: 'mark', label: '仅标记', desc: '把受影响章节标为 stale，提醒你逐章复核，不自动改写。' },
      { id: 'recompute', label: '重算摘要', desc: '重跑受影响章节的摘要与状态增量，不重写正文。' },
      { id: 'cascade', label: '级联重写', desc: '从最早受影响章节起走完整流水线重写（消耗最大）。' },
    ],
  };
}
