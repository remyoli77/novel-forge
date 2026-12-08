/**
 * 大纲连续性检查：在写正文前，用第 N 章时点的事实/人物状态检查分镜。
 * 只报高置信问题；默认不阻断写作（UI 提示，接入下游可升级为门禁）。
 */
import { characterStateAt } from './memory.mjs';

const DEAD_RE = /死|亡|殒|毙|阵亡|身亡/;

/** 去掉名字后面的括注与修饰，如「某角色（消息/隔空施压）」→「某角色」 */
function normalizeCastName(raw) {
  return String(raw || '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[，,·—\-\s].*$/, '')
    .trim();
}

/**
 * 临时路人判定：这类角色只出现在一场戏里，不需要登记人物卡。
 * 规则：名字里带职业/泛称，且不在已知人物里。
 */
const INCIDENTAL_RE = /(掌柜|老板|伙计|小二|店小|守卫|门房|侍卫|婢女|太监|宫女|衙役|差役|捕快|船夫|车夫|路人|摊主|小贩|客人|宾客|观众|记者|助理|导演|编导|场工|场务|司机|保镖|医生|护士|律师|主持|评审|嘉宾|售货|收银|保安|保洁|搬运|跑堂|掌勺|学徒|老人|老者|守夜|看门|扫地|递|送|旁|某|众人|人群|声音|声)/;
function isIncidentalCast(name, knownNames) {
  if (!name) return true;
  if (knownNames.has(name)) return false;
  if (INCIDENTAL_RE.test(name)) return true;
  // 「递信封的人」这类无名指代
  if (name.length >= 6 && /的(人|声音|手下|跟班)$/.test(name)) return true;
  return false;
}

export function validateOutlineContinuity(project, chapter, { memory } = {}) {
  const issues = [];
  const n = Number(chapter?.n) || 1;
  const outline = chapter?.outline || {};
  if (!outline || (!outline.cast?.length && !outline.beats?.length)) {
    return { ok: true, issues, asOf: n };
  }
  const mem = memory || { facts: [], characters: [] };
  const facts = mem.facts || [];
  const cast = [...new Set([
    ...(outline.cast || []),
    ...(outline.beats || []).map((b) => b.pov),
  ].filter(Boolean))].map((name) => normalizeCastName(name)).filter(Boolean);

  const knownNames = new Set([
    ...(mem.characters || []).map((c) => normalizeCastName(c.name)),
    normalizeCastName(project?.bible?.protagonist?.name),
    ...(project?.bible?.cast || []).map((c) => normalizeCastName(c.name)),
  ].filter(Boolean));

  for (const name of cast) {
    // 临时路人（掌柜/伙计/守卫/递信封的人…）不要求登记人物卡
    if (isIncidentalCast(name, knownNames)) continue;
    const all = facts.filter((f) => f.subject === name);
    const activeDeath = all.find((f) =>
      f.predicate === '生死'
      && DEAD_RE.test(String(f.object || ''))
      && Number(f.chapter) < n
      && (!f.retiredChapter || Number(f.retiredChapter) >= n));
    if (activeDeath) {
      issues.push({
        level: 'error', where: 'outline.cast',
        message: `${name} 在第${activeDeath.chapter}章已死亡，但第${n}章分镜仍安排其出场`,
        evidence: activeDeath,
      });
      continue;
    }
    const state = characterStateAt({ name }, mem, n).state;
    if (state.condition && DEAD_RE.test(state.condition)) {
      issues.push({
        level: 'error', where: 'outline.cast',
        message: `${name} 在第${n}章时点已死亡，不能出现在分镜里`,
      });
      continue;
    }
    if (!knownNames.has(name)) {
      issues.push({
        level: 'warning', where: 'outline.cast',
        message: `${name} 不在人物卡/圣经人物里；确认不是临时路人或错名`,
      });
      continue;
    }
    const first = all.length ? Math.min(...all.map((f) => Number(f.chapter) || 0)) : 0;
    // 只有「最早记录晚于本章」才算提前登场；first === n 表示本章就是首次出场，正常
    if (first > n) {
      issues.push({
        level: 'warning', where: 'outline.cast',
        message: `${name} 的最早事实记录在第${first}章，晚于第${n}章；可能是提前登场`,
      });
    }
  }

  // 物证连续性：账本里标记为锁起/遗失/已毁/被夺的物件，不能在本章大纲里被直接使用
  const props = (mem.props || []).filter((p) => Number(p.chapter || 0) < n);
  if (props.length && outline?.beats?.length) {
    const unavailable = props.filter((p) => ['locked', 'lost', 'destroyed', 'taken'].includes(p.state));
    const outlineText = [
      outline.purpose, outline.newEvent,
      ...(outline.beats || []).flatMap((b) => [b.goal, b.obstacle, b.turn, b.exit_hook]),
      ...(outline.mustInclude || []),
    ].filter(Boolean).join('\n');
    const stateLabel = { locked: '锁起', lost: '遗失', destroyed: '已毁', taken: '被夺' };
    for (const prop of unavailable) {
      if (!prop.name || prop.name.length < 2) continue;
      if (!outlineText.includes(prop.name)) continue;
      // 大纲里明确写了“取回/取出/打开/找回/捡到”，视为已交代恢复过程，不报
      const esc = prop.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const recoverRe = new RegExp(`(取回|取出|掏出|打开|找回|捡到|夺回|拿出)[^。；\\n]{0,12}${esc}|${esc}[^。；\\n]{0,12}(取回|取出|掏出|打开|找回|捡到|夺回|拿出)`);
      if (recoverRe.test(outlineText)) continue;
      issues.push({
        level: 'error',
        where: 'outline.props',
        message: `物证「${prop.name}」上一章状态为${stateLabel[prop.state] || prop.state}${prop.place ? `（在${prop.place}）` : ''}，本章大纲直接使用了它，但没写取回过程；先补“谁在何时如何取回”，或换一个物件`,
      });
    }
  }

  return {
    ok: !issues.some((x) => x.level === 'error'),
    issues,
    asOf: n,
  };
}
