/**
 * 审校结论（verdict）
 *
 * 判定权归代码：规则结果与问题严重度决定 accept / polish / rewrite，
 * 不让模型自己说“我审过了”。
 *
 * - accept：无阻断、无 high、综合分达到阈值
 * - polish：有可定点修复的问题（high/medium 且能引用原文），或非阻断规则未过
 * - rewrite：结构性硬伤（物证/知情/主线/设定）或 high 过多、分数过低
 *
 * 关键：high 多 ≠ 必须重写。如果每条 high 都能在原文里唯一定位，
 * 定点替换比整章重写更省时也更安全（真实实测：4 条 high 全可定点修，
 * 整章重写后反而从 3.4 分/4 high 掉到 3.1 分/8 high）。
 */

const REWRITE_RULES = new Set(['outline_logic', 'drift', 'setting', 'coherence']);

const weight = { high: 3, medium: 2, low: 1 };

/** high 多但全部可定点时，先给一次定点修复的机会；返回 true 表示还有救 */
function canPolishFirst({ highIssues, settings }) {
  if (!highIssues.length) return false;
  // 先试定点修复的前提：每一条 high 都在原文里唯一定位得到
  const allLocatable = highIssues.every((it) => it.quoteVerified && it.quoteUnique !== false);
  if (!allLocatable) return false;
  // 允许关掉这条策略（有项目/用户更想直接重写）
  if (settings.autoLoopPreferPolish === false) return false;
  // 上限：超过这个条数就不试了，逐条改反而容易改乱
  const limit = Math.max(1, Number(settings.autoLoopPolishTryHighCount) || 5);
  return highIssues.length <= limit;
}

/**
 * 引文核验失败的 high 不算"正文硬伤"。
 * 审校模型会编造引文（真实实测 5 条 high 里 2 条引文在原文明明不存在），
 * 这类问题定点替换修不了（没有可替换的原文），整章重写也修不了（换一版正文，
 * 下一轮审校照样可能再编一条）——拿它触发重写只会白烧一次重写。
 * 只保留"能在原文定位"的 high 参与重写判定，编造引文的只作提示。
 */
function locatableHighs(highIssues) {
  return highIssues.filter((it) => it.quoteVerified !== false && it.quoteUnique !== false);
}

export function decideVerdict({
  review = null,
  flags = [],
  settings = {},
  rounds = 0,
} = {}) {
  const acceptScore = Number(settings.autoLoopAcceptScore) || Number(settings.reviewThreshold) || 3.6;
  const rewriteBelow = Number(settings.autoLoopRewriteBelow) || 2.8;
  const issues = Array.isArray(review?.issues) ? review.issues : [];
  const ruleAudit = review?.ruleAudit || {};
  const failedRules = Array.isArray(ruleAudit.failed) ? ruleAudit.failed : [];
  const blockingRules = failedRules.filter((r) => r.blocking);
  const highIssues = issues.filter((it) => it.severity === 'high');
  // 能落到原文的 high（引文核验通过且唯一定位）才算硬伤；编造引文的不参与重写判定
  const solidHighs = locatableHighs(highIssues);
  const inventedHighs = highIssues.length - solidHighs.length;
  const quoteVerified = issues.filter((it) => it.quoteVerified && ['high', 'medium'].includes(it.severity));
  const composite = typeof review?.composite === 'number' ? review.composite : null;
  const reasons = [];

  // 结构性硬伤 → 整章重写（这类问题改句子救不回来，必须动结构）
  const structural = blockingRules.filter((r) => REWRITE_RULES.has(r.id));
  if (structural.length) {
    reasons.push(`结构性规则未过：${structural.map((r) => r.name).join('、')}`);
  }
  // 低分重写要留容差：审校维度是 0–5 整数，加权后步进只有 0.1–0.3，
  // 2.7 与 2.8 这种 0.1 的差属于量化噪声，不该触发一次整章重写。
  const margin = Math.max(0, Number(settings.autoLoopRewriteMargin ?? 0.2));
  if (composite != null && composite < rewriteBelow - margin) {
    reasons.push(`综合分 ${composite} 低于重写线 ${rewriteBelow}（容差 ${margin}）`);
  }
  // high 多：先看能不能定点修（本闭环的第 1 轮且全部可定位时给一次机会）。
  // 注意 rounds 从 1 开始计数：autoLoopChapter 传的是 round（1、2、3…），
  // 判断"是否首次审校"要用 rounds <= 1，不能写 < 1（那样永远不成立）。
  const preferPolish = Number(rounds || 0) <= 1 && canPolishFirst({ highIssues: solidHighs, settings });
  if (solidHighs.length >= 3 && !preferPolish) {
    reasons.push(`high 问题 ${solidHighs.length} 条`);
  }
  if (blockingRules.length >= 3 && !preferPolish) {
    reasons.push(`阻断规则 ${blockingRules.length} 条`);
  }
  if (reasons.length) {
    return {
      verdict: 'rewrite',
      score: composite,
      reasons,
      blocking: blockingRules.map((r) => r.id),
      highCount: solidHighs.length,
      inventedHighs,
      verifiedCount: quoteVerified.length,
      rounds,
    };
  }

  // 有可修复问题 → 定点修
  const polishReasons = [];
  if (solidHighs.length) {
    polishReasons.push(
      preferPolish
        ? `high 问题 ${solidHighs.length} 条，全部可在原文唯一定位，先定点修复`
        : `high 问题 ${solidHighs.length} 条`,
    );
  }
  if (inventedHighs > 0) {
    polishReasons.push(`${inventedHighs} 条 high 引文在原文中不存在（审校编造），不据此重写`);
  }
  if (quoteVerified.length) polishReasons.push(`可定点修复 ${quoteVerified.length} 条`);
  if (blockingRules.length) polishReasons.push(`阻断规则：${blockingRules.map((r) => r.name).join('、')}`);
  if (composite != null && composite < acceptScore) polishReasons.push(`综合分 ${composite} 低于 ${acceptScore}`);
  const fixableFlags = (flags || []).filter((f) =>
    ['state_not_shown', 'state_number_missing', 'must_regex', 'fact', 'promise', 'beat', 'banned', 'must_avoid', 'narrative', 'rule', 'scaffold_leak'].includes(f.type));
  if (fixableFlags.length) polishReasons.push(`确定性告警 ${fixableFlags.length} 条可补写`);
  if (polishReasons.length) {
    return {
      verdict: 'polish',
      score: composite,
      reasons: polishReasons,
      blocking: blockingRules.map((r) => r.id),
      highCount: solidHighs.length,
      inventedHighs,
      verifiedCount: quoteVerified.length,
      rounds,
    };
  }

  return {
    verdict: 'accept',
    score: composite,
    reasons: [`综合分 ${composite ?? '—'} 达到 ${acceptScore}，无阻断`],
    blocking: [],
    highCount: 0,
    verifiedCount: quoteVerified.length,
    rounds,
  };
}

/** 闭环停止条件：连续两轮没有减少 high/阻断，或达到轮次上限。 */
export function shouldStopLoop({
  history = [], maxRounds = 3, cost = 0, maxCost = 0,
} = {}) {
  if (history.length >= maxRounds) {
    return { stop: true, reason: `达到最多 ${maxRounds} 轮` };
  }
  if (maxCost > 0 && cost >= maxCost) {
    return { stop: true, reason: `累计成本 ${cost.toFixed(4)} 达到上限 ${maxCost}` };
  }
  // 连续两轮没有改善（high + 阻断数都没降）就停，避免震荡
  if (history.length >= 2) {
    const last = history[history.length - 1];
    const prev = history[history.length - 2];
    const lastBad = (last.highCount || 0) + (last.blocking?.length || 0);
    const prevBad = (prev.highCount || 0) + (prev.blocking?.length || 0);
    if (lastBad >= prevBad && lastBad > 0) {
      return { stop: true, reason: `连续两轮未改善（${prevBad} → ${lastBad}）` };
    }
  }
  return { stop: false, reason: '' };
}

export function verdictLabel(verdict) {
  return { accept: '通过', polish: '定点修复', rewrite: '整章重写' }[verdict] || verdict;
}
