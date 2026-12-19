/**
 * 规则系统校验 + 数值状态机。
 * - 结构校验：规则卡是否可执行
 * - 数值推演：把 state / term.effects / outline.ruleOps 变成可计算的账本
 * - 写前拦截：stateDelta 与规则效果、前文累计状态对不上时直接报错
 */
import { getChapter, getMemory, saveChapter, saveMemory } from './store.mjs';
import { nowISO } from './util.mjs';

function issue(level, where, message, extra = {}) {
  return { level, where, message, ...extra };
}

/* ---------------- 中文数字与状态解析 ---------------- */

const CN_DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CN_UNITS = { 十: 10, 百: 100, 千: 1000, 万: 10000 };
const AMOUNT_RE = /([零〇一二三四五六七八九十百千万两半]+|\d+(?:\.\d+)?)\s*(年|岁|寸|道|阶|次|个|人|笔|页|天|日|成|分|%)?/g;

export function parseCnNumber(raw = '') {
  const text = String(raw).trim();
  if (!text) return null;
  if (text === '半') return 0.5;
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
  let total = 0;
  let section = 0;
  let number = 0;
  let seen = false;
  for (const ch of text) {
    if (CN_DIGITS[ch] != null) {
      number = CN_DIGITS[ch];
      seen = true;
    } else if (CN_UNITS[ch]) {
      const unit = CN_UNITS[ch];
      if (unit === 10000) {
        section = (section + (number || 1)) * unit;
        total += section;
        section = 0;
      } else {
        section += (number || 1) * unit;
      }
      number = 0;
      seen = true;
    }
  }
  if (!seen) return null;
  return total + section + number;
}

function listedAmounts(text = '') {
  const out = [];
  AMOUNT_RE.lastIndex = 0;
  let m;
  while ((m = AMOUNT_RE.exec(text))) {
    const before = text[m.index - 1] || '';
    if (['第', '初', '周', '礼'].includes(before)) continue;
    const value = parseCnNumber(m[1]);
    if (value == null) continue;
    out.push({ value, unit: m[2] || '', index: m.index, raw: m[0] });
  }
  return out;
}

function firstAmount(text = '') {
  return listedAmounts(text)[0] || null;
}

function unitCompatible(stateUnitValue, amountUnit) {
  if (!stateUnitValue || !amountUnit) return true;
  if (stateUnitValue === amountUnit) return true;
  return ['年', '岁'].includes(stateUnitValue) && ['年', '岁'].includes(amountUnit);
}

function stateUnit(s = {}) {
  if (s.unit) return s.unit;
  const hit = firstAmount(s.initial || '');
  return hit?.unit || '';
}

function stateKind(s = {}) {
  if (s.type === 'number' || s.type === 'text') return s.type;
  if (firstAmount(s.initial || '') != null) return 'number';
  return 'text';
}

function stateAliases(s = {}) {
  const label = s.label || '';
  const out = new Set([
    String(s.key || '').trim(),
    label,
    label.replace(/剩余|总|数量|数|状态|值|第三本|辖下|本庙/g, '').trim(),
  ]);
  if (/寿/.test(label) && !/债|村|总|辖/.test(label)) ['寿数', '折寿', '阳寿', '寿'].forEach((x) => out.add(x));
  if (/岁/.test(label)) ['岁数', '岁'].forEach((x) => out.add(x));
  if (/金身/.test(label)) ['金身', '金身裂痕'].forEach((x) => out.add(x));
  if (/裂|痕/.test(label)) ['裂痕', '血痕'].forEach((x) => out.add(x));
  if (/村落|村/.test(label)) ['村落', '村', '总扣寿'].forEach((x) => out.add(x));
  if (/账簿|账/.test(label)) ['账簿', '账页'].forEach((x) => out.add(x));
  if (/阶/.test(label)) out.add('阶');
  if (/位置/.test(label)) out.add('位置');
  return [...out].filter((x) => x && x.length >= 1);
}

function modelStates(rb = {}) {
  return (rb.state || []).map((s) => ({
    key: s.key,
    label: s.label || s.key,
    kind: stateKind(s),
    unit: stateUnit(s),
    min: (s.min !== null && s.min !== undefined && s.min !== '' && Number.isFinite(Number(s.min)))
      ? Number(s.min)
      : (/寿|年|岁/.test(s.label || '') ? 0 : null),
    initialRaw: s.initial || '',
    initial: stateKind(s) === 'number' ? (firstAmount(s.initial || '')?.value ?? 0) : String(s.initial || ''),
    aliases: stateAliases(s),
  }));
}

function resolveState(model, text = '') {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const exact = model.states.find((s) => s.key === raw || s.label === raw);
  if (exact) return exact;
  return model.states.find((s) => s.aliases.some((a) => raw.includes(a) || a.includes(raw)))
    || model.states.find((s) => s.label && (s.label.includes(raw) || raw.includes(s.label)))
    || null;
}

/** 从一段代价文本里找与某个状态最接近的数量 */
function effectForState(text, state) {
  const source = String(text || '');
  if (!source) return null;
  let best = null;
  let dynamicOnly = null;
  for (const alias of state.aliases) {
    if (!alias) continue;
    let from = 0;
    let found = false;
    while (from < source.length) {
      const idx = source.indexOf(alias, from);
      if (idx < 0) break;
      from = idx + alias.length;
      const sliceStart = Math.max(0, idx - 12);
      const window = source.slice(sliceStart, idx + alias.length + 18);
      const aliasPos = idx - sliceStart;
      const clauseStart = Math.max(...['，', '。', '；', ';', '！', '？', '\n'].map((p) => source.lastIndexOf(p, idx))) + 1;
      const clauseEnds = ['，', '。', '；', ';', '！', '？', '\n']
        .map((p) => source.indexOf(p, idx)).filter((x) => x >= 0);
      const clause = source.slice(clauseStart, clauseEnds.length ? Math.min(...clauseEnds) : source.length);
      const dynamic = /等额|等量|同等|相同|翻倍|减半|清零|全部|剩余|视情况|按实际/.test(clause);
      if (dynamic && !dynamicOnly) dynamicOnly = { alias, aliasLen: alias.length, aliasIndex: idx, amountIndex: idx };
      for (const a of listedAmounts(window)) {
        if (state.unit && a.unit && !unitCompatible(state.unit, a.unit)) continue;
        if (state.unit && !a.unit) {
          // 没有单位的数字只在紧邻别名时采用，避免把“一笔”当成“一年”
          if (Math.abs(a.index - aliasPos) > 6) continue;
        }
        const dist = Math.abs(a.index - aliasPos);
        if (!best || dist < best.dist) best = { amount: a.value, unit: a.unit, dynamic, dist, alias, aliasLen: alias.length, aliasIndex: idx, amountIndex: sliceStart + a.index };
      }
      found = true;
      if (best) break;
    }
    if (found && best) break;
  }
  if (!best && dynamicOnly) {
    const around = source.slice(Math.max(0, dynamicOnly.aliasIndex - 8), dynamicOnly.aliasIndex + dynamicOnly.alias.length + 16);
    const negative = /折|扣|减|失|掉|损|耗|降|削|少/.test(around);
    const positive = /加|增|补|回补|涨|升|多/.test(around);
    const sign = negative ? -1 : positive ? 1 : (/寿|年|岁|债|资源|量/.test(state.label) ? -1 : 1);
    return {
      key: state.key, delta: null, dynamic: true, direction: sign,
      note: `从代价文本推断：${around.trim()}`,
      _aliasLen: dynamicOnly.aliasLen, _amountIndex: dynamicOnly.amountIndex,
    };
  }
  if (!best) return null;
  const around = source.slice(Math.max(0, best.aliasIndex - 8), best.aliasIndex + best.alias.length + 16);
  const negative = /折|扣|减|失|掉|损|耗|降|削|少/.test(around);
  const positive = /加|增|补|回补|涨|升|多/.test(around);
  let sign;
  if (/裂|痕|次|阶|层|道/.test(state.label) && !/减|少|降/.test(around)) sign = 1;
  else if (negative && !positive) sign = -1;
  else if (positive && !negative) sign = 1;
  else if (/寿|年|岁|债|资源|量/.test(state.label)) sign = -1;
  else sign = 1;
  return {
    key: state.key,
    delta: best.dynamic ? null : Math.round(best.amount * sign * 100) / 100,
    dynamic: best.dynamic,
    direction: sign,
    note: `从代价文本推断：${around.trim()}`,
    _aliasLen: best.aliasLen,
    _amountIndex: best.amountIndex,
  };
}

function inferEffects(text, model) {
  const candidates = [];
  for (const state of model.states) {
    if (state.kind !== 'number') continue;
    const e = effectForState(text, state);
    if (e) candidates.push(e);
  }
  // 同一个数量只归给最具体的状态，避免「折寿」同时扣到所有带“寿”字的资源上
  const byAmount = new Map();
  for (const e of candidates) {
    const key = `${e._amountIndex}`;
    const old = byAmount.get(key);
    if (!old || e._aliasLen > old._aliasLen) byAmount.set(key, e);
  }
  return [...byAmount.values()]
    .sort((a, b) => a._amountIndex - b._amountIndex)
    .map(({ _aliasLen, _amountIndex, ...e }) => e);
}

export function explainEffects(project, text) {
  const model = buildRuleModel(project);
  if (!model) return [];
  return model.states
    .filter((s) => s.kind === 'number')
    .map((s) => ({ state: s.label, key: s.key, hit: effectForState(text, s) }));
}

export function buildRuleModel(project) {
  const rb = project?.bible?.rulebook;
  if (!rb) return null;
  const model = { rulebook: rb, states: modelStates(rb), terms: [], byKey: new Map() };
  model.states.forEach((s) => model.byKey.set(s.key, s));
  model.terms = (rb.terms || []).map((t) => {
    const explicit = (t.effects || [])
      .map((e) => {
        const state = resolveState(model, e.key);
        return state ? {
          key: state.key,
          delta: e.delta == null ? null : Number(e.delta),
          dynamic: !!e.dynamic || e.delta == null,
          direction: e.delta == null ? 0 : Math.sign(Number(e.delta)),
          note: e.note || '规则卡显式效果',
        } : null;
      })
      .filter(Boolean);
    const inferred = explicit.length ? [] : inferEffects(t.cost, model);
    return { ...t, effects: explicit.length ? explicit : inferred };
  });
  return model;
}

export function initialState(model) {
  if (!model) return {};
  const state = {};
  for (const s of model.states) state[s.key] = s.kind === 'number' ? s.initial : s.initialRaw;
  return state;
}

/* ---------------- 声明变化解析 ---------------- */

function parseDeclared(change = '') {
  const text = String(change || '').replace(/[−–]/g, '-').trim();
  if (!text) return { before: null, after: null, delta: null, text };
  if (/不变|无变化|未变/.test(text)) {
    const a = firstAmount(text);
    return { before: a?.value ?? null, after: a?.value ?? null, delta: 0, text };
  }
  const arrow = text.split(/\s*(?:→|->|—>|➜|=>)\s*/);
  if (arrow.length >= 2) {
    const before = firstAmount(arrow[0])?.value ?? null;
    const after = firstAmount(arrow.slice(1).join(' '))?.value ?? null;
    return {
      before,
      after,
      delta: before != null && after != null ? Math.round((after - before) * 100) / 100 : null,
      text,
    };
  }
  const amounts = listedAmounts(text);
  if (!amounts.length) return { before: null, after: null, delta: null, text };
  if (/减|扣|降|少|失|掉|折/.test(text) && amounts.length >= 2) {
    const before = amounts[0].value;
    const after = amounts[amounts.length - 1].value;
    if (before !== after) return { before, after, delta: Math.round((after - before) * 100) / 100, text };
    return { before, after, delta: -Math.abs(amounts[1]?.value ?? 0), text };
  }
  if (/加|增|补|涨|升|翻|变为|余|剩/.test(text) && amounts.length >= 2) {
    const before = amounts[0].value;
    const after = amounts[amounts.length - 1].value;
    return { before, after, delta: Math.round((after - before) * 100) / 100, text };
  }
  if (/^[-+]?\d+(?:\.\d+)?$/.test(text)) {
    return { before: null, after: null, delta: Number(text), text };
  }
  return { before: null, after: null, delta: amounts.length === 1 ? amounts[0].value : null, text };
}

function parseDeclaredMap(model, deltas = []) {
  const map = new Map();
  for (const d of deltas) {
    const state = resolveState(model, d.key);
    if (!state) continue;
    map.set(state.key, { state, raw: d, ...parseDeclared(d.change) });
  }
  return map;
}

/* ---------------- 操作推演 ---------------- */

const NEG_WORD = '(?:不付|不扣|不减|不变|不消耗|免去|无需|不用付|没有减少)';

/** op 的 state/cost 文案是否把这个状态写成「不变/不付/不扣」 */
function deniesState(st, opText = '') {
  const aliases = [
    st.key,
    st.label,
    String(st.label || '').replace(/剩余|总|数量|数|状态|值/g, '').trim(),
  ].filter(Boolean);
  const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return aliases.some((alias) => {
    const a = esc(alias);
    return new RegExp(`(?:${NEG_WORD})[^。；，\\n]{0,12}${a}|${a}[^。；，\\n]{0,12}(?:${NEG_WORD})`).test(opText);
  });
}

/**
 * 这条 ruleOps 是否「没有真正生效」，返回可直接展示的原因；正常生效返回空串。
 * 用于大纲重建：这类操作允许直接删掉（而不是硬改成主分支效果）。
 * - 操作名不在规则卡 terms 里（剧情事件没有对应的规则操作）；
 * - state/cost 写明走例外分支、无效、落空（例：「愿主已死，认愿无效」）；
 * - 把该操作的全部固定效果都写成「不变/不付/不扣」。
 */
export function voidOpReason(project, op = {}) {
  const model = buildRuleModel(project);
  if (!model) return '';
  const name = String(op.op || '').trim();
  const term = model.terms.find((t) => t.name === name)
    || model.terms.find((t) => t.name && String(op.rule || '').includes(t.name));
  if (!term) return name ? `操作「${name}」不在规则卡的操作里` : '规则操作缺少 op';
  const text = `${op.state || ''} ${op.cost || ''}`;
  if (/(例外|无效|未生效|不生效|没生效|落空)/.test(text)) return `操作「${term.name}」写明走例外分支或没有生效`;
  const fixed = (term.effects || []).filter((e) => !e.dynamic && Number(e.delta));
  if (fixed.length && fixed.every((e) => {
    const st = model.byKey.get(e.key);
    return st && deniesState(st, text);
  })) {
    return `操作「${term.name}」的固定效果全被写成不变/不付`;
  }
  return '';
}

function applyOps(model, state, ops = [], declared = new Map()) {
  const next = { ...state };
  const applied = [];
  const dynamic = [];
  const unknown = [];
  const fixedDelta = new Map();
  for (const op of ops) {
    const term = model.terms.find((t) => t.name === op.op)
      || model.terms.find((t) => t.name && String(op.rule || '').includes(t.name));
    if (!term) { unknown.push(op); continue; }
    const effects = term.effects.length ? term.effects : inferEffects(op.cost || '', model);
    if (!effects.length) { unknown.push({ ...op, reason: '没有可计算效果' }); continue; }
    for (const e of effects) {
      const st = model.byKey.get(e.key);
      if (!st || st.kind !== 'number') continue;
      if (e.dynamic) {
        dynamic.push({ key: e.key, term: term.name, direction: e.direction });
      } else {
        const delta = Number(e.delta) || 0;
        next[e.key] = Math.round((Number(next[e.key] || 0) + delta) * 100) / 100;
        fixedDelta.set(e.key, Math.round(((fixedDelta.get(e.key) || 0) + delta) * 100) / 100);
        applied.push({ key: e.key, delta, term: term.name, source: 'effects' });
      }
    }
  }
  // stateDelta 是「本章净变化」：固定效果先算，动态效果只补残差，且同一状态一章只补一次。
  // 否则同一笔 delta 会被固定效果和动态效果各消费一次（如「破」+「保」一章扣两次）。
  const dynamicSeen = new Set();
  for (const d of dynamic) {
    if (dynamicSeen.has(d.key)) continue;
    dynamicSeen.add(d.key);
    const decl = declared.get(d.key);
    if (!decl || typeof decl.delta !== 'number') continue;
    const residual = Math.round((decl.delta - (fixedDelta.get(d.key) || 0)) * 100) / 100;
    next[d.key] = Math.round((Number(next[d.key] || 0) + residual) * 100) / 100;
    applied.push({ key: d.key, delta: residual, term: d.term, source: 'stateDelta' });
  }
  return { next, applied, dynamic, unknown };
}

function uncertaintyOf(result, previous = new Set()) {
  const set = new Set(previous);
  for (const d of result.dynamic) set.add(d.key);
  for (const a of result.applied) if (a.source === 'stateDelta') set.delete(a.key);
  return set;
}

export function simulateRuleTimeline(project, toN, { fromState = null, fromN = 0 } = {}) {
  const model = buildRuleModel(project);
  if (!model) return { model, state: {}, entries: [], uncertain: new Set() };
  let state = fromState ? { ...fromState } : initialState(model);
  let uncertain = new Set();
  const entries = [];
  const start = Math.max(1, fromN + 1);
  for (let n = start; n <= toN; n++) {
    const chapter = getChapter(project.id, n);
    const outline = chapter?.outline || {};
    const declared = parseDeclaredMap(model, outline.stateDelta || []);
    const applied = applyOps(model, state, outline.ruleOps || [], declared);
    const uncertainBefore = new Set(uncertain);
    uncertain = uncertaintyOf(applied, uncertain);
    entries.push({
      n,
      before: { ...state },
      after: { ...applied.next },
      applied,
      dynamic: applied.dynamic,
      uncertainBefore: [...uncertainBefore],
      uncertain: [...uncertain],
    });
    state = applied.next;
  }
  return { model, state, entries, uncertain };
}

function latestCommitted(memory, n) {
  const list = (memory.ruleStates || []).filter((x) => Number(x.n) < n).sort((a, b) => Number(a.n) - Number(b.n));
  return list[list.length - 1] || null;
}

export function priorRuleState(project, n, memory = getMemory(project.id)) {
  const committed = latestCommitted(memory, n);
  if (committed && Number(committed.n) === n - 1) {
    return {
      model: buildRuleModel(project),
      state: { ...(committed.values || {}) },
      uncertain: new Set(committed.uncertain || []),
      source: `第${committed.n}章已登记状态`,
    };
  }
  if (committed) {
    const sim = simulateRuleTimeline(project, n - 1, { fromState: committed.values, fromN: Number(committed.n) });
    return { model: sim.model, state: sim.state, uncertain: sim.uncertain, source: `第${committed.n}章已登记状态 + 后续大纲` };
  }
  const sim = simulateRuleTimeline(project, n - 1);
  return { model: sim.model, state: sim.state, uncertain: sim.uncertain, source: '从初始状态推演' };
}

export function validateOutlineRuleMath(project, chapter, { memory, prior: priorOverride } = {}) {
  const model = buildRuleModel(project);
  const issues = [];
  if (!model || !model.states.some((s) => s.kind === 'number')) return { ok: true, issues, expected: null };
  const n = Number(chapter?.n) || 1;
  const outline = chapter?.outline || {};
  const ops = Array.isArray(outline.ruleOps) ? outline.ruleOps : [];
  const deltas = Array.isArray(outline.stateDelta) ? outline.stateDelta : [];
  if (!ops.length && !deltas.length) return { ok: true, issues, expected: null };

  const prior = priorOverride || priorRuleState(project, n, memory);
  const priorUncertain = prior.uncertain || new Set();
  const declared = parseDeclaredMap(model, deltas);
  const result = applyOps(model, prior.state, ops, declared);

  // 1) 逐操作核对：是否登记、方向、能否解析；数值是否对得上留到逐状态里算净变化
  const fixedByKey = new Map();
  const dynamicKeys = new Set();
  const missingDeclared = new Set();
  const unparsed = new Set();
  for (const op of ops) {
    const term = model.terms.find((t) => t.name === op.op)
      || model.terms.find((t) => t.name && String(op.rule || '').includes(t.name));
    if (!term) continue;
    const effects = term.effects.length ? term.effects : inferEffects(op.cost || '', model);
    if (!effects.length) {
      issues.push(issue('warning', 'outline.ruleOps', `操作「${op.op}」没有可计算的状态效果；规则卡可补 effects，或确认它只影响剧情不改变数值`));
      continue;
    }
    for (const e of effects) {
      const st = model.byKey.get(e.key);
      if (!st || st.kind !== 'number') continue;
      if (e.dynamic) dynamicKeys.add(e.key);
      else fixedByKey.set(e.key, Math.round(((fixedByKey.get(e.key) || 0) + (Number(e.delta) || 0)) * 100) / 100);
      const d = declared.get(e.key);
      if (!d) {
        if (!missingDeclared.has(e.key)) {
          missingDeclared.add(e.key);
          issues.push(issue('error', 'outline.stateDelta',
            `操作「${op.op}」按规则应使「${st.label}」${e.dynamic ? '发生变化' : `${e.delta > 0 ? '+' : ''}${e.delta}`}，但 stateDelta 没有登记`));
        }
        continue;
      }
      // op 的 state/cost 文案不能和规则卡 effects 打架：如 effects=years -1，却写「years 不变」
      if (!e.dynamic && Number(e.delta)) {
        if (deniesState(st, `${op.state || ''} ${op.cost || ''}`)) {
          issues.push(issue('error', 'outline.ruleOps',
            `操作「${op.op}」的规则效果是「${st.label}」${e.delta > 0 ? '+' : ''}${e.delta}，但大纲写成「不变/不付/不扣」；代价不能换到别的状态或凭空消失`));
        }
      }
      if (d.delta == null) {
        if (!unparsed.has(e.key)) {
          unparsed.add(e.key);
          issues.push(issue('warning', 'outline.stateDelta',
            `「${st.label}」的变化「${d.raw.change || ''}」无法解析为数值，规则账本无法核对`));
        }
        continue;
      }
      if (e.dynamic && e.direction && Math.sign(d.delta) !== e.direction) {
        issues.push(issue('error', 'outline.stateDelta',
          `操作「${op.op}」应使「${st.label}」${e.direction < 0 ? '减少' : '增加'}，但大纲写成 ${d.delta}`));
      }
    }
  }

  // 2) 逐状态核对：stateDelta 是本章净变化，不能按每个效果各扣一次
  for (const [key, d] of declared) {
    const st = d.state;
    if (st.kind !== 'number') continue;
    if (d.delta == null) continue; // 上面已提示无法解析
    const hasDynamic = dynamicKeys.has(key);
    const fixed = fixedByKey.get(key) || 0;
    const covered = hasDynamic || fixed !== 0 || result.applied.some((a) => a.key === key);
    if (!covered) {
      // 0 变化只是说明“本章没动这项”，不需要 ruleOps 来源；真正的漏记由非零值报错。
      if (Math.abs(d.delta) <= 0.001) continue;
      // 状态本身没有任何操作能改它 → 这是规则卡缺口，不是大纲错误。
      // 报 warning 并指向规则卡，避免自动重建陷入死循环（改大纲永远修不好规则卡）。
      const changeable = model.terms.some((t) => (t.effects || []).some((e) => e.key === key));
      if (!changeable && !hasDynamic) {
        issues.push(issue('warning', 'rulebook.state',
          `「${st.label}」没有任何规则操作能改变它，但大纲声明了变化 ${d.raw.change || ''}；请先在规则卡补一条操作（effects 指向「${st.key}」），或改大纲不要动这个状态`));
        continue;
      }
      issues.push(issue('error', 'outline.ruleOps',
        `「${st.label}」声明了变化 ${d.raw.change || ''}，但没有对应的 ruleOps 来源；数值代价不能凭空出现`));
      continue;
    }
    if (!hasDynamic && Math.abs(d.delta - fixed) > 0.001) {
      issues.push(issue('error', 'outline.stateDelta',
        `「${st.label}」声明变化 ${d.delta}，但按规则操作应为 ${fixed}`));
    }
    const certain = !priorUncertain.has(key);
    const before = Number(prior.state[key] || 0);
    if (d.before != null && certain && Math.abs(d.before - before) > 0.001) {
      issues.push(issue('error', 'outline.stateDelta',
        `第${n}章开头「${st.label}」写 ${d.before}，但规则账本为 ${prior.state[key]}（更早章节已累计）；前文可能重置了状态`));
    }
    // 纯动态效果以 stateDelta 为准；纯固定效果以规则卡累计值为准
    const expectedAfter = Math.round((before + (hasDynamic ? d.delta : fixed)) * 100) / 100;
    if (d.after != null && certain && Math.abs(d.after - expectedAfter) > 0.001) {
      issues.push(issue('error', 'outline.stateDelta',
        `第${n}章结尾「${st.label}」写 ${d.after}，但按账本应为 ${expectedAfter}`));
    }
    if (certain && st.min != null && expectedAfter < st.min) {
      issues.push(issue('error', 'outline.stateDelta',
        `「${st.label}」将被扣到 ${expectedAfter}，低于下限 ${st.min}`));
    }
  }

  // 3) 前文本身不确定时，把不确定性传递出来
  for (const key of priorUncertain) {
    const st = model.byKey.get(key);
    if (st && declared.has(key)) {
      issues.push(issue('warning', 'outline.stateDelta', `「${st.label}」的前文状态不确定，无法严格核对开头值`));
    }
  }

  return {
    ok: !issues.some((x) => x.level === 'error'),
    issues,
    prior: prior.state,
    next: result.next,
    expected: result.applied,
    dynamic: result.dynamic,
    source: prior.source,
  };
}


/* ---------------- 大纲叙事数字审计：beat/ruleOps 里的旧数字不能和账本打架 ---------------- */

const NA_NUM = '0-9零〇一二三四五六七八九十百千万两半';
const NA_RE = new RegExp(`[${NA_NUM}]+`);

function naTexts(outline) {
  const out = [];
  const push = (where, text) => {
    if (typeof text === 'string' && text.trim()) out.push({ where, text });
  };
  push('outline.purpose', outline.purpose);
  push('outline.newEvent', outline.newEvent);
  (outline.beats || []).forEach((b, i) => {
    ['goal', 'obstacle', 'turn', 'exit_hook', 'valueBefore', 'valueAfter'].forEach((k) => push(`outline.beats[${i}].${k}`, b?.[k]));
  });
  const tm = outline.themeMove || {};
  ['beliefTested', 'choice', 'cost', 'motif', 'question'].forEach((k) => push(`outline.themeMove.${k}`, tm[k]));
  (outline.ruleOps || []).forEach((op, i) => {
    push(`outline.ruleOps[${i}].target`, op?.target);
    push(`outline.ruleOps[${i}].state`, op?.state);
  });
  (outline.mustInclude || []).forEach((x, i) => push(`outline.mustInclude[${i}]`, x));
  return out;
}

/** 检查 beat / themeMove / ruleOps 里的状态数字是否与写前/写后账本一致。 */
export function validateOutlineNarrative(project, chapter, { prior: priorOverride, next: nextOverride } = {}) {
  const model = buildRuleModel(project);
  if (!model) return { ok: true, issues: [], prior: null, next: null };
  const outline = chapter?.outline || {};
  const prior = priorOverride || outline.ruleAudit?.prior || null;
  const next = nextOverride || outline.ruleAudit?.next || null;
  if (!prior && !next) return { ok: true, issues: [], prior, next };
  const numStates = model.states.filter((s) => s.kind === 'number');
  const unitCount = new Map();
  for (const st of numStates) if (st.unit) unitCount.set(st.unit, (unitCount.get(st.unit) || 0) + 1);
  const issues = [];
  const add = (where, key, message) => {
    if (!issues.some((x) => x.where === where && x.key === key && x.message === message)) {
      issues.push(issue('error', 'outline.narrative', message, { where, key }));
    }
  };
  const texts = naTexts(outline);

  // mustAvoid 里的“仍为 X / 保持不变”不能和账本变化打架
  (outline.mustAvoid || []).forEach((raw, i) => {
    const text = String(raw || '');
    const m = text.match(/(?:仍为|仍|保持|不变|未变|没有变|还是)\s*([0-9零〇一二三四五六七八九十百千万两半]+)/);
    if (!m) return;
    const val = parseCnNumber(m[1]);
    if (val == null) return;
    for (const st of numStates) {
      if (prior?.[st.key] == null || next?.[st.key] == null) continue;
      if (Number(prior[st.key]) !== val) continue;
      if (Math.abs(Number(next[st.key]) - Number(prior[st.key])) <= 0.001) continue;
      add(`outline.mustAvoid[${i}]`, st.key,
        `mustAvoid 写「${st.label}」保持 ${val}，但写后账本变化 ${Number(next[st.key]) - Number(prior[st.key])}`);
    }
  });

  for (const st of numStates) {
    const aliases = [...new Set([
      st.key,
      st.label,
      String(st.label || '').replace(/^.*?(?=(剩余|数量|总数|层数|段数|标记数|积分|倒计时))/, ''),
      String(st.label || '').replace(/(剩余|层数|数量|标记数|段数|积分|倒计时)$/g, ''),
      // 去掉结尾的量词类字：「认得的亲人数」在正文里常写作「认得的亲人还剩五位」
      String(st.label || '').replace(/[数量值度]$/, ''),
    ].filter((x) => x && String(x).length >= 2))];
    for (const { where, text } of texts) {
      let hit = false;
      const reEscape = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const negAlias = aliases.find((a) => text.includes(a));
      if (negAlias && prior?.[st.key] != null && next?.[st.key] != null) {
        const delta = Number(next[st.key]) - Number(prior[st.key]);
        const negWord = '(?:不付|不扣|不减|不消耗|免去|无需|不用付|没有减少)';
        const negRe = new RegExp(`(?:${negWord})[^。；，\\n]{0,12}${reEscape(negAlias)}|${reEscape(negAlias)}[^。；，\\n]{0,12}(?:${negWord})`);
        if (Math.abs(delta) > 0.001 && negRe.test(text)) {
          add(where, st.key, `叙事写「不付/不扣」，但写后账本「${st.label}」变化了 ${delta}`);
        }
      }
      for (const alias of aliases) {
        const idx = text.indexOf(alias);
        if (idx < 0) continue;
        // 只在“状态别名所在的小句”里找数字，避免把同段里别的名词（如“灯剩一格”）
        // 误算到当前状态（如“记忆年数”）。跨小句的数字宁可漏报，也不能误拦写作。
        // 「、」也算小句边界：模型常把多个状态并列写成「a 1→2、b 6→5、c 3→4」，
        // 不切开的话后两个状态会被拿去和第一个状态的数字比，整章大纲被误判不合格。
        const stops = ['，', '。', '；', ';', '！', '？', '\n', '—', '：', ':', '、', '/'];
        const clauseStart = Math.max(...stops.map((p) => text.lastIndexOf(p, idx))) + 1;
        const nextStops = stops.map((p) => text.indexOf(p, idx + alias.length)).filter((x) => x >= 0);
        const clauseEnd = nextStops.length ? Math.min(...nextStops) : text.length;
        // 数字可能紧跟在别名后面（「kinKnown 6→5」），也可能在别名前面（「还剩 5 位亲人」）：
        // 两边都找，取离别名最近的那一个
        const arrowRe = new RegExp(`([${NA_NUM}]+)\\s*(?:→|->|变成|变为|降到|升到|剩到|到)\\s*([${NA_NUM}]+)`, 'g');
        const afterText = text.slice(idx + alias.length, clauseEnd);
        const beforeText = text.slice(clauseStart, idx);
        const afterArrows = [...afterText.matchAll(arrowRe)];
        const beforeArrows = [...beforeText.matchAll(arrowRe)];
        const arrow = afterArrows[0] || beforeArrows.at(-1);
        if (arrow) {
          hit = true;
          const before = parseCnNumber(arrow[1]);
          const after = parseCnNumber(arrow[2]);
          if (before != null && prior?.[st.key] != null && before !== Number(prior[st.key])) {
            add(where, st.key, `叙事数字「${arrow[1]}→${arrow[2]}」与写前账本「${st.label}=${prior[st.key]}」不一致`);
          }
          if (after != null && next?.[st.key] != null && after !== Number(next[st.key])) {
            add(where, st.key, `叙事数字「${arrow[1]}→${arrow[2]}」与写后账本「${st.label}=${next[st.key]}」不一致`);
          }
        }
        const remRe = new RegExp(`(?:还剩|只剩|还有|余下|剩下?)\\s*(?:这|那)?\\s*([${NA_NUM}]+)`, 'g');
        const rem = [...beforeText.matchAll(remRe)].at(-1) || [...afterText.matchAll(remRe)][0];
        if (rem) {
          hit = true;
          const val = parseCnNumber(rem[1]);
          if (val != null && next?.[st.key] != null && val !== Number(next[st.key])) {
            add(where, st.key, `叙事写「还剩${rem[1]}」，但写后账本「${st.label}=${next[st.key]}」`);
          }
        }
        break;
      }
      const safeUnits = ['层', '级', '岁', '年'];
      if (hit || !st.unit || !safeUnits.includes(st.unit) || unitCount.get(st.unit) !== 1) continue;
      const unit = st.unit;
      const unitRe = new RegExp(`(?:从)?([${NA_NUM}]+)${unit}(?:剩到|降到|变成|变到|到)([${NA_NUM}]+)${unit}`);
      const remRe = new RegExp(`(?:还剩|只剩|还有|余下|剩下?)([${NA_NUM}]{1,6})${unit}`);
      const layers = text.match(unitRe);
      if (layers) {
        const before = parseCnNumber(layers[1]);
        const after = layers[2] ? parseCnNumber(layers[2]) : null;
        if (before != null && prior?.[st.key] != null && before !== Number(prior[st.key])) {
          add(where, st.key, `叙事数字「${layers[0]}」与写前账本「${st.label}=${prior[st.key]}」不一致`);
        }
        if (after != null && next?.[st.key] != null && after !== Number(next[st.key])) {
          add(where, st.key, `叙事数字「${layers[0]}」与写后账本「${st.label}=${next[st.key]}」不一致`);
        }
        continue;
      }
      const rem = text.match(remRe);
      if (rem) {
        const after = parseCnNumber(rem[1]);
        if (after != null && next?.[st.key] != null && after !== Number(next[st.key])) {
          add(where, st.key, `叙事数字「${rem[0]}」与写后账本「${st.label}=${next[st.key]}」不一致`);
        }
      }
    }
  }
  return { ok: !issues.length, issues, prior, next };
}

export function commitRuleState(project, n) {
  const model = buildRuleModel(project);
  if (!model || !model.states.some((s) => s.kind === 'number')) return null;
  const memory = getMemory(project.id);
  const committed = latestCommitted(memory, n);
  const sim = committed
    ? simulateRuleTimeline(project, n, { fromState: committed.values, fromN: Number(committed.n) })
    : simulateRuleTimeline(project, n);
  if (!sim.model) return null;
  const entry = {
    n,
    values: sim.state,
    uncertain: [...sim.uncertain],
    at: nowISO(),
    source: 'outline',
  };
  memory.ruleStates = (memory.ruleStates || []).filter((x) => Number(x.n) !== n);
  memory.ruleStates.push(entry);
  memory.ruleStates.sort((a, b) => Number(a.n) - Number(b.n));
  memory.ruleState = sim.state;
  saveMemory(project.id, memory);
  return entry;
}

/** 找出前文账本里已经越过下限的状态；这类问题重建当前章大纲无效，必须先重算账本 */
export function brokenLedgerStates(project, priorState) {
  const model = buildRuleModel(project);
  if (!model || !priorState) return [];
  return model.states
    .filter((s) => s.kind === 'number' && s.min != null && Number(priorState[s.key]) < s.min)
    .map((s) => ({
      key: s.key,
      label: s.label,
      value: Number(priorState[s.key]),
      min: s.min,
    }));
}

/**
 * 找出「第一个把账本扣到下限以下」的章节。
 * committed=true 表示该章已登记账本（要重算账本）；
 * committed=false 表示该章还只是大纲（要修那一章，不是当前章）。
 */
export function ledgerBreach(project, beforeN = Infinity) {
  const model = buildRuleModel(project);
  if (!model) return null;
  const memory = getMemory(project.id);
  const limit = Number.isFinite(Number(beforeN)) ? Number(beforeN) : Infinity;
  const hitOf = (values) => model.states
    .filter((s) => s.kind === 'number' && s.min != null && Number(values?.[s.key]) < s.min)
    .map((s) => ({ key: s.key, label: s.label, value: Number(values[s.key]), min: s.min }));

  const committed = (memory.ruleStates || [])
    .filter((x) => Number(x.n) < limit)
    .sort((a, b) => Number(a.n) - Number(b.n));
  // 1) 已登记账本本身就低于下限（例如旧算法重复扣账留下的 -1）
  for (const x of committed) {
    const hit = hitOf(x.values);
    if (hit.length) return { n: Number(x.n), committed: true, states: hit };
  }

  // 2) 已登记账本正常，继续沿后续大纲推演，找出第一个把账本扣穿的章节
  const last = committed[committed.length - 1];
  const fromN = last ? Number(last.n) : 0;
  const metaMax = Math.max(0, ...(project.chapters || []).map((c) => Number(c.n) || 0));
  const toN = Math.min(Number.isFinite(limit) ? limit - 1 : metaMax, metaMax);
  if (!toN || toN <= fromN) return null;
  const sim = simulateRuleTimeline(project, toN, last ? { fromState: last.values, fromN } : {});
  for (const e of sim.entries) {
    const hit = hitOf(e.after);
    if (hit.length) return { n: e.n, committed: false, states: hit };
  }
  return null;
}

/**
 * 按修正后的算法重放已登记账本。
 * 只重算 memory.ruleStates 里已有的章节（通常是已定稿章节），不把未写章节算进已登记账本；
 * 随后用修正后的账本刷新所有已有大纲章节的 ruleAudit，避免页面继续显示旧快照。
 */
export function recomputeRuleStates(project) {
  const memory = getMemory(project.id);
  const oldEntries = (memory.ruleStates || []).filter((x) => Number(x.n) > 0);
  if (!oldEntries.length) return { changed: 0, total: 0, audits: 0, before: [], after: [] };
  const model = buildRuleModel(project);
  if (!model) return { changed: 0, total: 0, audits: 0, before: [], after: [] };

  const committedNs = [...new Set(oldEntries.map((x) => Number(x.n)))].sort((a, b) => a - b);
  const maxCommitted = committedNs[committedNs.length - 1];
  const sim = simulateRuleTimeline(project, maxCommitted);
  const byN = new Map(sim.entries.map((e) => [e.n, e]));
  const oldByN = new Map(oldEntries.map((x) => [Number(x.n), x]));

  const entries = committedNs.map((n) => {
    const e = byN.get(n);
    const old = oldByN.get(n);
    return {
      n,
      values: { ...(e?.after || old?.values || {}) },
      uncertain: [...(e?.uncertain || [])],
      at: nowISO(),
      source: 'recompute',
    };
  });

  const changed = entries.filter((e) => {
    const old = oldByN.get(e.n);
    return !old
      || JSON.stringify(old.values || {}) !== JSON.stringify(e.values)
      || JSON.stringify([...(old.uncertain || [])].sort()) !== JSON.stringify([...e.uncertain].sort());
  }).length;

  memory.ruleStates = entries;
  memory.ruleState = entries.length ? entries[entries.length - 1].values : {};
  saveMemory(project.id, memory);

  // 刷新所有已有大纲章节的规则审计（含尚未写到的章节），让页面看到真实状态。
  // 注意：project.chapters 只是元数据，不一定带 hasOutline；这里逐章读取真实大纲。
  const maxMeta = Math.max(0, ...(project.chapters || []).map((c) => Number(c.n) || 0));
  const scanTo = Math.max(maxCommitted, maxMeta);
  const outlined = [];
  for (let n = 1; n <= scanTo; n++) {
    const ch = getChapter(project.id, n);
    if (ch?.outline) outlined.push(n);
  }
  const maxOutline = outlined.length ? outlined[outlined.length - 1] : maxCommitted;
  const auditSim = simulateRuleTimeline(project, Math.max(maxCommitted, maxOutline));
  const auditByN = new Map(auditSim.entries.map((e) => [e.n, e]));
  const committedSet = new Set(entries.map((e) => e.n));
  const breachByN = new Map();
  let firstBreach = null;
  for (const e of auditSim.entries) {
    if (!firstBreach) {
      const hit = auditSim.model.states
        .filter((s) => s.kind === 'number' && s.min != null && Number(e.after[s.key]) < s.min)
        .map((s) => ({ key: s.key, label: s.label, value: Number(e.after[s.key]), min: s.min }));
      if (hit.length) firstBreach = { n: e.n, committed: committedSet.has(e.n), states: hit };
    }
    if (firstBreach) breachByN.set(e.n, firstBreach);
  }
  let audits = 0;
  for (const n of outlined) {
    const ch = getChapter(project.id, n);
    if (!ch?.outline) continue;
    const e = auditByN.get(n);
    const prior = e ? {
      model: auditSim.model,
      state: e.before,
      uncertain: new Set(e.uncertainBefore || []),
      source: '重算账本',
    } : null;
    const report = validateOutlineRuleMath(project, ch, { memory, prior });
    ch.outline.ruleAudit = {
      ok: report.ok,
      issues: report.issues,
      prior: report.prior,
      next: report.next,
      breach: breachByN.get(n) || null,
      source: '重算账本',
    };
    saveChapter(project.id, ch);
    audits++;
  }

  return {
    changed,
    total: entries.length,
    audits,
    before: oldEntries.map((x) => ({ n: x.n, values: x.values })),
    after: entries.map((x) => ({ n: x.n, values: x.values })),
  };
}

/* ---------------- 结构校验 ---------------- */

/**
 * 校验规则系统本身。
 * @param {object} project
 * @param {{strict?: boolean}} opts strict=true 用于生成期门禁：
 *   孤儿状态（没有任何操作能改）从 warning 升为 error，强制模型补操作，而不是留到写章节时才炸。
 */
export function validateRulebook(project, { strict = false } = {}) {
  const issues = [];
  const rb = project?.bible?.rulebook;
  if (!rb) {
    issues.push(issue('warning', 'bible.rulebook', '尚未建立规则系统；生成时只能依赖自然语言圣经，容易出现规则口径漂移'));
    return { ok: true, issues };
  }

  const principles = rb.principles || [];
  if (principles.length < 2) issues.push(issue('warning', 'rulebook.principles', '公理少于 2 条，规则系统可能撑不住长篇'));
  if (principles.length > 8) issues.push(issue('warning', 'rulebook.principles', '公理超过 8 条，容易互相冲突；建议只保留真正不可违背的条目'));

  const terms = rb.terms || [];
  if (!terms.length) issues.push(issue('warning', 'rulebook.terms', '没有操作定义；建议至少定义“破/补全/改/读/抹”中的常用操作'));
  const model = buildRuleModel(project);
  const seenTerms = new Set();
  for (const t of terms) {
    const name = (t.name || '').trim();
    if (!name) { issues.push(issue('error', 'rulebook.terms', '存在没有名称的操作')); continue; }
    if (seenTerms.has(name)) issues.push(issue('error', 'rulebook.terms', `操作「${name}」重复定义`));
    seenTerms.add(name);
    if (!t.definition) issues.push(issue('warning', `rulebook.terms.${name}`, `操作「${name}」缺少定义`));
    if (!t.cost) issues.push(issue('warning', `rulebook.terms.${name}`, `操作「${name}」缺少代价`));
    // 必须查原始 effects：buildRuleModel 会把解析不到状态的 effect 直接丢掉，
    // 查模型里的 effects 永远发现不了“引用了不存在的状态”（模型把 key 写错时这条效果会静默失效）
    for (const e of t.effects || []) {
      const key = String(e?.key || '').trim();
      if (key && !resolveState(model, key)) {
        issues.push(issue('error', `rulebook.terms.${name}`, `操作「${name}」的效果引用了不存在的状态「${key}」`));
      }
    }
    // 例外里的数值分支（减半/折十五年/只响半声…）无法被 effects 表达，大纲写它就是“凭空出现”或自造小数。
    // 只提示不阻断：让作者在构思页决定改成 effects 分支，还是写明“按作者裁定/不改数值”。
    if (t.exception) {
      const hit = String(t.exception).match(/(减半|折半|对折|加倍|翻倍|半声|半份|抹零|取整|四舍五入|全免|免除|不扣|不付|不消耗)|折(?:[一二三四五六七八九十百千两\d]+)(?:年|月|天|日|岁)/);
      if (hit) {
        issues.push(issue('warning', `rulebook.terms.${name}`,
          `操作「${name}」的例外写着数值分支「${hit[0]}」，但 effects 只能记主分支；大纲无法按例外记账。请把例外改成可计算的效果，或写明“不改变数值/按作者裁定”。`));
      }
    }
  }

  const state = rb.state || [];
  if (!state.length) issues.push(issue('warning', 'rulebook.state', '没有可追踪状态；建议至少登记岁数、部位/资源、规则状态'));
  const seenKeys = new Set();
  for (const s of state) {
    const key = (s.key || '').trim();
    if (!key) { issues.push(issue('error', 'rulebook.state', '存在没有 key 的状态字段')); continue; }
    if (seenKeys.has(key)) issues.push(issue('error', 'rulebook.state', `状态 key「${key}」重复`));
    seenKeys.add(key);
    if (s.initial === '' || s.initial == null) issues.push(issue('warning', `rulebook.state.${key}`, `状态「${s.label || key}」缺少初始值`));
    const ms = model?.byKey.get(key);
    if (ms?.kind === 'number' && firstAmount(ms.initialRaw) == null) {
      issues.push(issue('warning', `rulebook.state.${key}`, `状态「${s.label || key}」被标为数值，但初始值「${ms.initialRaw}」解析不出数字`));
    }
  }

  if (!rb.turnRule) issues.push(issue('warning', 'rulebook.turnRule', '没有转机规则；主角走到绝境时容易写成临时开挂或死路'));
  if (!(rb.open || []).length) issues.push(issue('warning', 'rulebook.open', '没有允许发散的空白；大纲容易把后续剧情写死'));

  // 每个数值状态都应有操作能改变它，否则大纲写它的变化必然被判“凭空出现”
  const changedKeys = new Set();
  for (const t of terms) {
    const mt = model?.terms.find((x) => x.name === t.name);
    for (const e of mt?.effects || []) changedKeys.add(e.key);
  }
  for (const s of state) {
    const ms = model?.byKey.get(s.key);
    if (ms?.kind !== 'number') continue;
    if (changedKeys.has(s.key)) continue;
    issues.push(issue(strict ? 'error' : 'warning', `rulebook.state.${s.key}`,
      `状态「${s.label || s.key}」没有任何操作能改变它；大纲写它的变化会被判「凭空出现」。补一条操作并让 effects 指向它，或删掉这个状态。`));
  }

  const worldText = (project?.bible?.worldRules || []).join('\n');
  for (const word of ['破', '补全', '改', '读', '抹', '转']) {
    if (worldText.includes(word) && !seenTerms.has(word)) {
      issues.push(issue(strict ? 'error' : 'warning', 'rulebook.terms',
        `圣经里出现「${word}」但没有对应操作定义，写章节时会缺合法操作。补上「${word}」的 definition/cost/effects，或改写公理避免用到它。`));
    }
  }

  return { ok: !issues.some((x) => x.level === 'error'), issues };
}

export function validateOutlineRules(project, chapter) {
  const issues = [];
  const rb = project?.bible?.rulebook;
  if (!rb) return { ok: true, issues };
  const outline = chapter?.outline || {};
  const ops = Array.isArray(outline.ruleOps) ? outline.ruleOps : [];
  const deltas = Array.isArray(outline.stateDelta) ? outline.stateDelta : [];
  if (!ops.length && !deltas.length) return { ok: true, issues };

  const model = buildRuleModel(project);
  const termNames = new Set((rb.terms || []).map((t) => t.name).filter(Boolean));
  const stateKeys = new Set((rb.state || []).map((s) => s.key).filter(Boolean));

  for (const op of ops) {
    if (!op.op) issues.push(issue('error', 'outline.ruleOps', '规则操作缺少 op'));
    else if (termNames.size && !termNames.has(op.op)) {
      issues.push(issue('error', 'outline.ruleOps', `规则操作「${op.op}」不在规则系统的 terms 里`));
    }
    if (!op.cost) issues.push(issue('warning', 'outline.ruleOps', `规则操作「${op.op || op.rule || '未命名'}」没有写代价`));
    if (!op.state) issues.push(issue('warning', 'outline.ruleOps', `规则操作「${op.op || op.rule || '未命名'}」没有写状态变化`));
  }
  if (ops.length && !deltas.length) {
    issues.push(issue('warning', 'outline.stateDelta', '大纲有 ruleOps 但没有 stateDelta；读者看不到规则到底改变了什么'));
  }
  for (const d of deltas) {
    if (!d.key) issues.push(issue('error', 'outline.stateDelta', '状态变化缺少 key'));
    else if (stateKeys.size && !stateKeys.has(d.key) && !resolveState(model, d.key)) {
      issues.push(issue('warning', 'outline.stateDelta', `状态「${d.key}」不在规则系统的 state 里`));
    }
    if (!d.change) issues.push(issue('warning', 'outline.stateDelta', `状态「${d.key || '未命名'}」没有写变化值`));
  }
  // 全是 0 变化的 stateDelta 只是“本章没动账”，不需要 ruleOps 来源
  const hasNonZeroDelta = deltas.some((d) => {
    const c = String(d.change || '').trim();
    return c && !/^(0|不变|无变化|未变)$/.test(c) && !/^[+\-]?0(?:\.0+)?$/.test(c);
  });
  if (hasNonZeroDelta && !ops.length) {
    issues.push(issue('warning', 'outline.ruleOps', '大纲有 stateDelta 但没有 ruleOps；状态变化缺少规则操作来源'));
  }

  return { ok: !issues.some((x) => x.level === 'error'), issues };
}

export function formatRuleIssues(issues = []) {
  return issues.map((x) => `[${x.level}] ${x.where}：${x.message}`).join('\n');
}
