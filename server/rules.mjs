/**
 * 审校规范（可配置）
 *
 * 设计原则：
 * - 确定性规则由代码判，结果可复现；语义规则交给模型，但必须引用原文举证。
 * - 规则是数据，不是提示词。人工可新增、改严重度、关掉；默认给一套 16 条。
 * - 规则只描述“什么算不合格”，不写“怎么改”；改法由修订阶段决定。
 */

const SEVERITY = new Set(['high', 'medium', 'low']);
const MODES = new Set(['deterministic', 'semantic']);
const SCOPES = new Set(['chapter', 'volume', 'book']);

/** 默认审校规范。id 稳定，升级时按 id 合并，不覆盖用户改过的字段。 */
export const DEFAULT_REVIEW_RULES = [
  {
    id: 'ledger',
    name: '规则账本',
    mode: 'deterministic',
    severity: 'high',
    scope: 'chapter',
    enabled: true,
    criteria: '本章 ruleOps 与 stateDelta 必须和规则卡的 effects 一致，累计状态不能越过下限，代价不能凭空消失或换到别的状态。',
  },
  {
    id: 'narrative',
    name: '叙事数字',
    mode: 'deterministic',
    severity: 'high',
    scope: 'chapter',
    enabled: true,
    criteria: '正文/大纲里写的层数、次数、年数、金额，必须和写前/写后账本一致；同一句里的数字不能被误读成别的状态。',
  },
  {
    id: 'outline_logic',
    name: '物证与知情',
    mode: 'deterministic',
    severity: 'high',
    scope: 'chapter',
    enabled: true,
    criteria: '同一物件不能既缺失/被锁/被带走又被拿来使用；角色不能说出自己“已知”之外的信息；不在场的人不能知道现场细节。',
  },
  {
    id: 'contract',
    name: '硬契约',
    mode: 'deterministic',
    severity: 'high',
    scope: 'chapter',
    enabled: true,
    criteria: '大纲声明的 mustRegex / mustInclude / mustAvoid 必须逐条命中或不触犯；正文不得混入大纲脚手架文字（「留问：」「主题动作：」等提示语）。',
  },
  {
    id: 'forbidden',
    name: '禁用字词',
    mode: 'deterministic',
    severity: 'high',
    scope: 'chapter',
    enabled: true,
    criteria: '正文不得出现作者配置的禁用字或禁用短语，出现一次即不合格。',
  },
  {
    id: 'fatigue',
    name: '疲劳词',
    mode: 'deterministic',
    severity: 'medium',
    scope: 'chapter',
    enabled: true,
    criteria: '同一词或短语在本章出现次数超过阈值即告警；阈值由作者配置，默认按常见 AI 腔词表。',
  },
  {
    id: 'repeat_sentence',
    name: '跨章复读',
    mode: 'deterministic',
    severity: 'medium',
    scope: 'book',
    enabled: true,
    criteria: '同一句长句逐字出现在两章及以上，视为复读，需要改写或删除。',
  },
  {
    id: 'ending_shape',
    name: '章末形态',
    mode: 'deterministic',
    severity: 'medium',
    scope: 'book',
    enabled: true,
    criteria: '连续多章都用 30 字以内短句收尾（占比超过 0.8）视为同构，需要换章末形态。',
  },
  {
    id: 'title_format',
    name: '标题格式',
    mode: 'deterministic',
    severity: 'low',
    scope: 'book',
    enabled: true,
    criteria: '章节标题「第N章」前缀必须全书统一，不能有的带有的不带。',
  },
  {
    id: 'cast',
    name: '人物名单',
    mode: 'deterministic',
    severity: 'medium',
    scope: 'chapter',
    enabled: true,
    criteria: '正文中反复出现（≥2 次）的“某某说/问/道”人名必须在人物卡里登记，避免人物失真。',
  },
  {
    id: 'coherence',
    name: '连贯性',
    mode: 'semantic',
    severity: 'high',
    scope: 'chapter',
    enabled: true,
    criteria: '因果链要成立：关键事件有前置条件，关键决定有触发，事件发生后局面要有实质变化；转场要自然，信息传递不能断。',
  },
  {
    id: 'drift',
    name: '主线偏移',
    mode: 'semantic',
    severity: 'high',
    scope: 'chapter',
    enabled: true,
    criteria: '本章必须服务卷目标和本章 purpose；不能连续多章只重述同一事实、重复拒绝同一行动、把同一选择往后拖。',
  },
  {
    id: 'protagonist',
    name: '主角一致',
    mode: 'semantic',
    severity: 'high',
    scope: 'chapter',
    enabled: true,
    criteria: '主角的行为必须符合欲望、缺陷、弧光和声线卡；关键选择要有动机，不能为了推进剧情而降智。',
  },
  {
    id: 'setting',
    name: '设定错误',
    mode: 'semantic',
    severity: 'high',
    scope: 'chapter',
    enabled: true,
    criteria: '世界观、规则卡、已登记事实不能被违反；不能临时新增规则救场；已付出的代价、已死亡、已永久损伤不能当作没发生。',
  },
  {
    id: 'ai_tone',
    name: 'AI 味',
    mode: 'semantic',
    severity: 'high',
    scope: 'chapter',
    enabled: true,
    criteria: '空泛总结代替具象、情绪贴标签、角色声音同质、套话氛围（空气凝固/时间静止）、书面腔、强行升华点题，出现即算问题，必须引用原文。',
  },
  {
    id: 'foreshadow_hook',
    name: '伏笔与钩子',
    mode: 'semantic',
    severity: 'medium',
    scope: 'chapter',
    enabled: true,
    criteria: '超过 5 章未推进的伏笔要提示；章末钩子不能连续同类型，且必须指向主线推进方向。',
  },
];

const DEFAULT_MAP = new Map(DEFAULT_REVIEW_RULES.map((r) => [r.id, r]));

const clampText = (s, max) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);

function normalizeRule(raw = {}, base = null) {
  const id = String(raw.id || base?.id || '').replace(/[^\w-]/g, '').slice(0, 48);
  if (!id) return null;
  const fallback = base || DEFAULT_MAP.get(id) || {};
  const severity = SEVERITY.has(raw.severity) ? raw.severity : (fallback.severity || 'medium');
  const mode = MODES.has(raw.mode) ? raw.mode : (fallback.mode || 'semantic');
  const scope = SCOPES.has(raw.scope) ? raw.scope : (fallback.scope || 'chapter');
  const name = clampText(raw.name || fallback.name || id, 30) || id;
  const criteria = clampText(raw.criteria || fallback.criteria || '', 400);
  const enabled = raw.enabled === undefined ? (fallback.enabled !== false) : !!raw.enabled;
  return {
    id, name, mode, severity, scope, enabled, criteria,
    ...(fallback.system === false || raw.system === false ? { system: false } : {}),
  };
}

/**
 * 合并默认规范 + 本项目规范。
 * - 同 id：项目字段覆盖默认字段（未填字段保留默认）
 * - 新 id：作为自定义规则追加
 * - 显式删除：用 removed: [id]
 */
export function resolveReviewRules(project = {}) {
  const config = project.reviewRules || {};
  const removed = new Set(Array.isArray(config.removed) ? config.removed.map(String) : []);
  const overrides = Array.isArray(config.items) ? config.items : [];
  const byId = new Map();
  for (const def of DEFAULT_REVIEW_RULES) {
    if (removed.has(def.id)) continue;
    byId.set(def.id, normalizeRule({}, def));
  }
  for (const raw of overrides) {
    const id = String(raw?.id || '');
    if (!id || removed.has(id)) continue;
    const base = byId.get(id) || null;
    const normalized = normalizeRule({ ...base, ...raw }, base);
    if (normalized) {
      // 自定义规则必须保留 system:false，否则会被当成默认规则再合并一次
      if (!DEFAULT_MAP.has(id)) normalized.system = false;
      byId.set(id, normalized);
    }
  }
  return [...byId.values()];
}

export function rulesForPrompt(rules = []) {
  const active = rules.filter((r) => r.enabled);
  if (!active.length) return '';
  const lines = active.map((r, i) => `${i + 1}. [${r.id}] ${r.name}（${r.severity.toUpperCase()}）— ${r.criteria}`);
  return `【审校规范（本书当前生效，必须逐条核对）】\n${lines.join('\n')}\n每条问题必须写上对应的规则 id；没有把握的不要报。`;
}

export function deterministicRules(rules = []) {
  return rules.filter((r) => r.enabled && r.mode === 'deterministic');
}

export function semanticRules(rules = []) {
  return rules.filter((r) => r.enabled && r.mode === 'semantic');
}

/** 保存时只保留与默认不同的字段，避免把整份默认规范写进项目。 */
export function compactReviewRules(rules = []) {
  const items = [];
  const removed = [];
  const incoming = new Map();
  for (const raw of rules) {
    const normalized = normalizeRule(raw);
    if (normalized) incoming.set(normalized.id, normalized);
  }
  for (const def of DEFAULT_REVIEW_RULES) {
    const cur = incoming.get(def.id);
    if (!cur) { removed.push(def.id); continue; }
    const diff = {};
    for (const key of ['name', 'mode', 'severity', 'scope', 'enabled', 'criteria']) {
      if (String(cur[key]) !== String(def[key])) diff[key] = cur[key];
    }
    if (Object.keys(diff).length) items.push({ id: def.id, ...diff });
  }
  for (const [id, cur] of incoming) {
    if (DEFAULT_MAP.has(id)) continue;
    items.push({ ...cur, system: false });
  }
  return { items, removed };
}

/** 校验人工提交的规范；返回 { ok, rules, errors } */
export function validateReviewRules(raw) {
  const errors = [];
  if (raw && !Array.isArray(raw)) return { ok: false, rules: [], errors: ['reviewRules 必须是数组'] };
  const list = Array.isArray(raw) ? raw : [];
  const rules = [];
  for (const item of list) {
    const normalized = normalizeRule(item);
    if (!normalized) { errors.push('规则缺少 id'); continue; }
    if (!normalized.criteria && normalized.mode === 'semantic') errors.push(`规则「${normalized.name}」缺少判定标准`);
    rules.push(normalized);
  }
  return { ok: errors.length === 0, rules, errors };
}

/** flag.type → 规则 id；没映射的 flag 归到最接近的规则。 */
export const FLAG_RULE = {
  rule: 'ledger',
  narrative: 'narrative',
  must_regex: 'contract',
  must_include: 'contract',
  must_avoid: 'contract',
  state_not_shown: 'narrative',
  state_number_missing: 'narrative',
  scaffold_leak: 'contract',
  banned: 'forbidden',
  cliche: 'ai_tone',
  style: 'ai_tone',
  rhythm: 'ai_tone',
  cast: 'cast',
  fact: 'setting',
  foreshadow: 'foreshadow_hook',
  promise: 'foreshadow_hook',
  repeat: 'coherence',
  pov: 'setting',
  golden: 'coherence',
  length: 'coherence',
  pattern_spike: 'ai_tone',
  ending_repeat: 'ending_shape',
};

const SEVERITY_WEIGHT = { high: 3, medium: 2, low: 1 };
export { SEVERITY_WEIGHT };

/**
 * 用生效规则解释确定性检查结果。
 * 返回每条规则的结论（是否通过、命中哪些 flag），供 UI 和自动闭环判定。
 */
export function evaluateDeterministicRules({ rules = [], flags = [], styleIssues = [] } = {}) {
  const det = deterministicRules(rules);
  const byRule = new Map(det.map((r) => [r.id, { ...r, hits: [] }]));
  const unmatched = [];
  const push = (flag) => {
    const ruleId = FLAG_RULE[flag.type];
    const target = ruleId ? byRule.get(ruleId) : null;
    if (target) target.hits.push(flag);
    else unmatched.push(flag);
  };
  for (const flag of flags) push(flag);
  for (const issue of styleIssues) push(issue);
  const results = [...byRule.values()].map((r) => {
    // 规则判定口径：只要命中就算“未通过”；是否阻断由 severity 决定。
    // 规则严重度是这条规则的重要性，命中项的严重度是本次问题的实际严重度。
    const hitSeverity = r.hits.reduce((acc, h) => (SEVERITY_WEIGHT[h.severity] > SEVERITY_WEIGHT[acc] ? h.severity : acc), 'low');
    const effective = r.hits.length
      ? (SEVERITY_WEIGHT[hitSeverity] > SEVERITY_WEIGHT[r.severity] ? hitSeverity : r.severity)
      : null;
    return {
      id: r.id, name: r.name, severity: r.severity, mode: r.mode, scope: r.scope,
      pass: r.hits.length === 0,
      hitSeverity: r.hits.length ? hitSeverity : null,
      effectiveSeverity: effective,
      blocking: r.hits.length > 0 && effective === 'high',
      hits: r.hits.map((h) => ({ type: h.type, severity: h.severity, detail: h.detail })),
    };
  });
  return {
    results,
    unmatched: unmatched.map((h) => ({ type: h.type, severity: h.severity, detail: h.detail })),
    failed: results.filter((r) => !r.pass),
  };
}

/** 把规则结论汇总成一句人话，用于 job 日志/通知。 */
export function summarizeRuleResults(evaluation) {
  if (!evaluation) return '';
  const failed = evaluation.failed || [];
  if (!failed.length) return '确定性规则全部通过';
  return `未通过 ${failed.length} 条：${failed.map((r) => `${r.name}(${r.severity})`).join('、')}`;
}

