/**
 * 审校结论（verdict）
 *
 * 判定权归代码：规则结果与问题严重度决定 accept / polish / rewrite，
 * 不让模型自己说“我审过了”。
 *
 * - accept：无阻断、无 high、综合分达到阈值
 * - polish：有可定点修复的问题（high/medium 且能引用原文），或非阻断规则未过
 * - rewrite：结构性硬伤（物证/知情/主线/设定）或 high 过多、分数过低
 */

const REWRITE_RULES = new Set(['outline_logic', 'drift', 'setting', 'coherence']);

const weight = { high: 3, medium: 2, low: 1 };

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
  const quoteVerified = issues.filter((it) => it.quoteVerified && ['high', 'medium'].includes(it.severity));
  const composite = typeof review?.composite === 'number' ? review.composite : null;
  const reasons = [];

  // 结构性硬伤 → 整章重写
  const structural = blockingRules.filter((r) => REWRITE_RULES.has(r.id));
  if (structural.length) {
    reasons.push(`结构性规则未过：${structural.map((r) => r.name).join('、')}`);
  }
  if (composite != null && composite < rewriteBelow) {
    reasons.push(`综合分 ${composite} 低于重写线 ${rewriteBelow}`);
  }
  if (highIssues.length >= 3) {
    reasons.push(`high 问题 ${highIssues.length} 条`);
  }
  if (blockingRules.length >= 3) {
    reasons.push(`阻断规则 ${blockingRules.length} 条`);
  }
  if (reasons.length) {
    return {
      verdict: 'rewrite',
      score: composite,
      reasons,
      blocking: blockingRules.map((r) => r.id),
      highCount: highIssues.length,
      verifiedCount: quoteVerified.length,
      rounds,
    };
  }

  // 有可修复问题 → 定点修
  const polishReasons = [];
  if (highIssues.length) polishReasons.push(`high 问题 ${highIssues.length} 条`);
  if (quoteVerified.length) polishReasons.push(`可定点修复 ${quoteVerified.length} 条`);
  if (blockingRules.length) polishReasons.push(`阻断规则：${blockingRules.map((r) => r.name).join('、')}`);
  if (composite != null && composite < acceptScore) polishReasons.push(`综合分 ${composite} 低于 ${acceptScore}`);
  const fixableFlags = (flags || []).filter((f) =>
    ['state_not_shown', 'must_regex', 'fact', 'promise', 'beat', 'banned', 'narrative', 'rule'].includes(f.type));
  if (fixableFlags.length) polishReasons.push(`确定性告警 ${fixableFlags.length} 条可补写`);
  if (polishReasons.length) {
    return {
      verdict: 'polish',
      score: composite,
      reasons: polishReasons,
      blocking: blockingRules.map((r) => r.id),
      highCount: highIssues.length,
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
