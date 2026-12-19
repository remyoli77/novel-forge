import { countWords, sentences, paragraphs, grams, minhash, SCAFFOLD_LINE_RE } from './util.mjs';
import { composeTemplate } from './templates.mjs';
import { analyzeText, compareStyle, rhythmFlags } from './style.mjs';
import { validateOutlineRules, validateOutlineRuleMath, validateOutlineNarrative } from './rulebook.mjs';

const CN_DIGIT = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const CN_UNIT = ['', '十', '百', '千'];

/** 整数转中文数字（0–9999），用于核对"账本是 4、正文写四"这类落地问题。 */
function cnNumber(n) {
  const num = Math.floor(Math.abs(Number(n) || 0));
  if (num === 0) return '零';
  if (num < 10) return CN_DIGIT[num];
  if (num < 20) return `十${num % 10 ? CN_DIGIT[num % 10] : ''}`;
  if (num < 100) return `${CN_DIGIT[Math.floor(num / 10)]}十${num % 10 ? CN_DIGIT[num % 10] : ''}`;
  const parts = [];
  const s = String(num);
  for (let i = 0; i < s.length; i++) {
    const d = Number(s[i]);
    if (d === 0) continue;
    parts.push(`${CN_DIGIT[d]}${CN_UNIT[s.length - 1 - i] || ''}`);
  }
  return parts.join('');
}

/** 一个数值在正文里可能的写法：阿拉伯数字 / 中文数字。 */
function numberForms(n) {
  const val = Number(n);
  if (!Number.isFinite(val)) return [];
  const out = new Set([String(val)]);
  if (Number.isInteger(val) && val >= 0 && val <= 9999) {
    out.add(cnNumber(val));
    // 口语里 2 常写“两”（两处/两笔），不能只认“二”
    if (val === 2) out.add('两');
  }
  return [...out];
}

/** 确定性检查：不消耗 token，先跑这一层 */
export function runChecks({ project, chapter, text, memory }) {
  const flags = [];
  const tpl = composeTemplate(project);
  const chars = countWords(text);
  const target = chapter.outline?.targetWords || project.lengthPlan?.wordsPerChapter || 2400;

  // 1. 字数
  const dev = target ? (chars - target) / target : 0;
  if (Math.abs(dev) > 0.25) {
    flags.push({
      type: 'length', severity: Math.abs(dev) > 0.5 ? 'high' : 'low',
      detail: `正文 ${chars} 字，目标 ${target} 字（偏差 ${Math.round(dev * 100)}%）`,
      metric: { chars, target, dev: Math.round(dev * 100) / 100 },
    });
  }

  // 2. 禁用表达
  const hits = [];
  for (const w of tpl.banned) {
    const idx = text.indexOf(w);
    if (idx >= 0) hits.push({ word: w, snippet: text.slice(Math.max(0, idx - 12), idx + w.length + 12) });
  }
  if (hits.length) {
    flags.push({
      type: 'banned', severity: 'medium',
      detail: `命中 ${hits.length} 处文风禁用表达：${hits.map((h) => h.word).join('、')}`,
      evidence: hits,
    });
  }

  // 3. 未登记人名（"某某说/问/道/笑" 中的人名，至少出现 2 次才告警，避免误报）
  const known = new Set((memory.characters || []).map((c) => c.name));
  const found = new Map();
  const re = /(?:^|[。！？…，；\n”"』」\s])([\u4e00-\u9fa5]{2,3})(?=说|问|答|道|笑|低声|抬头|点头|摇头)/g;
  let m;
  // 代词开头的候选（他没说 / 她不答 / 她轻轻道）和动词重叠（想了想道 / 顿了顿）不是人名：
  // 真实跑测里「他没」出现两次就被报成未登记人物，是这条检查最大的误报源。
  const notAName = (s) => /^[他她它我你您这那谁哪某]/.test(s) || /[了着过]/.test(s)
    || /^(轻轻|缓缓|淡淡|微微|悄悄|静静|默默|渐渐|稍稍|纷纷|频频|低低|细细|慢慢|重重|深深|紧紧|冷冷|急急|匆匆|连连|暗暗|怔怔|呆呆|悠悠|幽幽)$/.test(s);
  const ADVERB_TAIL = /[又再也才便却还就都正仍刚只更已曾]$/;
  while ((m = re.exec(text))) {
    let name = m[1];
    if (notAName(name)) continue;
    // 「沈九又问」「陈默又笑道」：名字后面跟了个副词再跟说话动词，尾字不是名字的一部分
    if (name.length === 3) {
      const trimmed = name.replace(ADVERB_TAIL, '');
      if (trimmed.length === 2) name = trimmed;
    }
    found.set(name, (found.get(name) || 0) + 1);
  }
  const stop = new Set(['他', '她', '它', '我', '你', '众人', '有人', '那人', '这人', '对方', '自己', '大家', '谁', '什么', '怎么', '为何', '忽然', '于是', '然后', '接着', '片刻', '半晌', '一时', '这时', '此时', '那时', '闻言', '见状', '说完', '说完便',
    '轻声', '大声', '小声', '冷声', '沉声', '柔声', '笑问', '反问', '追问', '再问', '又问', '又道', '再道', '良久', '许久', '少顷', '片刻后',
    '身后', '背后', '身旁', '一旁', '门口', '门外', '窗外', '屋外', '屋里', '屋内', '房中', '厅中', '殿内', '殿外', '街上', '街边', '巷口', '营中', '军中', '帐中', '床上', '床边', '榻上', '船头', '城头', '高处', '暗处', '人群']);
  const unknown = [...found.entries()]
    .filter(([name, count]) => count >= 2 && !known.has(name) && !stop.has(name))
    .map(([name]) => name);
  if (unknown.length) {
    flags.push({
      type: 'cast', severity: 'medium',
      detail: `出现 ${unknown.length} 个疑似未登记人名：${unknown.slice(0, 6).join('、')}（可能造成人物失真）`,
      evidence: unknown.slice(0, 10),
    });
  }

  // 4. 视角一致性
  const firstCount = (text.match(/我/g) || []).length;
  const thirdCount = (text.match(/[他她]/g) || []).length;
  if (project.pov === 'first' && thirdCount > firstCount * 2 && thirdCount > 20) {
    flags.push({ type: 'pov', severity: 'high', detail: `设定为第一人称，但第三人称代词出现 ${thirdCount} 次、第一人称 ${firstCount} 次，可能视角漂移。` });
  }
  if (project.pov === 'third-limited' && firstCount > thirdCount) {
    flags.push({ type: 'pov', severity: 'medium', detail: `设定为第三人称限知，但第一人称出现 ${firstCount} 次，检查是否越界。` });
  }

  // 5. 重复情节：先比全文指纹，再退回摘要 n-gram
  const fp = minhash(text, 64);
  const prevFps = Object.entries(memory.fingerprints || {})
    .filter(([k]) => Number(k) < chapter.n && Number(k) >= chapter.n - 40)
    .map(([k, v]) => ({ n: Number(k), fp: v }));
  let fullDup = false;
  if (fp.length && prevFps.length) {
    const hits = prevFps.map((p) => {
      const set = new Set(p.fp || []);
      let inter = 0;
      for (const h of fp) if (set.has(h)) inter++;
      return { n: p.n, sim: inter / 64 };
    }).filter((x) => x.sim >= 0.2).sort((a, b) => b.sim - a.sim).slice(0, 3);
    if (hits.length) {
      fullDup = true;
      flags.push({
        type: 'repeat', severity: 'medium',
        detail: `与第${hits.map((h) => h.n).join('、')}章全文高度相似（${hits.map((h) => `${Math.round(h.sim * 100)}%`).join('、')}），检查是否重复桥段/句式`,
        evidence: hits,
      });
    }
  }

  const recent = (memory.summaries || []).filter((s) => s.n < chapter.n && s.n >= chapter.n - 20);
  if (recent.length && !fullDup) {
    const cur = grams(text);
    const curSet = new Set();
    for (let i = 0; i < cur.length - 6; i++) curSet.add(cur.slice(i, i + 8).join(''));
    const dupScores = [];
    for (const s of recent) {
      const g = grams(s.summary);
      const sSet = new Set();
      for (let i = 0; i < g.length - 6; i++) sSet.add(g.slice(i, i + 8).join(''));
      let inter = 0;
      for (const x of sSet) if (curSet.has(x)) inter++;
      const score = inter / Math.max(1, Math.min(sSet.size, curSet.size));
      if (score > 0.08) dupScores.push({ n: s.n, score: Math.round(score * 100) / 100 });
    }
    if (dupScores.length) {
      flags.push({
        type: 'repeat', severity: 'medium',
        detail: `与最近章节存在桥段重合迹象：${dupScores.map((d) => `第${d.n}章(${Math.round(d.score * 100)}%)`).join('、')}。检查是否重复冲突/重复反转。`,
        evidence: dupScores,
      });
    }
  }

  // 6. 伏笔超期
  const overdue = (memory.foreshadows || []).filter((f) => f.status === 'open' && f.dueCh && chapter.n > f.dueCh + 3);
  if (overdue.length) {
    flags.push({
      type: 'foreshadow', severity: 'low',
      detail: `${overdue.length} 条伏笔已超期未回收：${overdue.slice(0, 4).map((f) => `「${f.clue}」计划第${f.dueCh}章`).join('；')}`,
    });
  }

  // 7. 事实账本矛盾
  const activeFacts = (memory.facts || []).filter((f) => f.status === 'active');
  const deadBefore = activeFacts.filter((f) => f.predicate === '生死' && /死|亡|殒|毙/.test(f.object) && Number(f.chapter) < chapter.n);
  const deadNames = [...new Set(deadBefore.map((f) => f.subject))].filter((name) => name && text.includes(name));
  if (deadNames.length) {
    flags.push({
      type: 'fact', severity: 'high',
      detail: `已死亡角色仍在本章出场：${deadNames.join('、')}（死亡记录见事实账本）`,
      evidence: deadBefore.filter((f) => deadNames.includes(f.subject)),
    });
  }
  const singleValued = new Set(['生死', '位置', '身份', '状态', '年龄', '职业', '阵营', '职位']);
  const grouped = new Map();
  for (const f of activeFacts) {
    if (!singleValued.has(f.predicate)) continue;
    const key = `${f.subject}|${f.predicate}`;
    grouped.set(key, [...(grouped.get(key) || []), f]);
  }
  const conflicts = [...grouped.entries()].filter(([, list]) => list.length > 1);
  if (conflicts.length) {
    flags.push({
      type: 'fact', severity: 'medium',
      detail: `事实账本存在冲突：${conflicts.slice(0, 3).map(([k]) => k.replace('|', '的')).join('、')} 同时有多条有效记录`,
    });
  }
  // 持有物归属：物品在正文中出现，但附近没有登记持有者，却出现另一个角色
  const held = activeFacts.filter((f) => f.predicate === '持有' && f.object && text.includes(f.object));
  const castNames = (memory.characters || []).map((c) => c.name).filter(Boolean);
  const holdFlags = [];
  for (const f of held) {
    const idx = text.indexOf(f.object);
    const win = text.slice(Math.max(0, idx - 90), idx + 90);
    if (win.includes(f.subject)) continue;
    const other = castNames.find((name) => name !== f.subject && win.includes(name));
    if (other) holdFlags.push(`「${f.object}」登记由${f.subject}持有，但附近出现${other}`);
    if (holdFlags.length >= 3) break;
  }
  if (holdFlags.length) {
    flags.push({ type: 'fact', severity: 'low', detail: `持有物归属可能不一致：${holdFlags.join('；')}` });
  }

  // 8. 黄金三章（确定性部分）
  const protagonist = project.bible?.protagonist?.name;
  const first300 = text.slice(0, 300);
  // 第一人称叙事里主角就是“我”，前 300 字不出现姓名也算在场
  const openingHasProtagonist = protagonist
    ? (first300.includes(protagonist) || (project.pov === 'first' && first300.includes('我')))
    : null;
  const longParas = paragraphs(text).filter((p) => p.length > 280);
  if (project.settings?.goldenThree !== false && chapter.n <= 3) {
    if (chapter.n === 1 && protagonist && !openingHasProtagonist) {
      flags.push({
        type: 'golden', severity: 'medium',
        detail: `第1章前 300 字没有出现主角「${protagonist}」，开篇代入感可能不足`,
      });
    }
    if (longParas.length) {
      flags.push({
        type: 'golden', severity: 'low',
        detail: `前三章出现 ${longParas.length} 个超长段落（>280 字），检查是否为大段设定说明/人物履历`,
        evidence: longParas.slice(0, 3).map((p) => p.slice(0, 60)),
      });
    }
  }

  // 9. 文风与 AI 腔
  const style = analyzeText(text);
  if (style.clicheTotal >= 4 || style.clichePer1000 >= 1.5) {
    flags.push({
      type: 'cliche', severity: 'medium',
      detail: `命中 ${style.clicheTotal} 处 AI 腔表达：${style.clicheHits.slice(0, 5).map((h) => `${h.word}×${h.count}`).join('、')}`,
      evidence: style.clicheHits,
    });
  }
  if (style.emotionTotal >= 8) {
    flags.push({
      type: 'style', severity: 'low',
      detail: `直接情绪/心理词 ${style.emotionTotal} 处，检查是否在"告诉"而不是"呈现"`,
    });
  }
  const rhythm = rhythmFlags(style);
  if (rhythm.length) {
    flags.push({ type: 'rhythm', severity: 'low', detail: rhythm.join('；') });
  }
  if (project.styleProfile) {
    const deviations = compareStyle(style, project.styleProfile);
    if (deviations.length) {
      flags.push({
        type: 'style', severity: 'medium',
        detail: `与作者文风指纹偏差：${deviations.join('；')}`,
      });
    }
  }

  // 9.5 规则系统：大纲声明与结构是否可执行
  const ruleAudit = validateOutlineRules(project, chapter);
  for (const r of ruleAudit.issues) {
    flags.push({
      type: 'rule', severity: r.level === 'error' ? 'high' : 'low',
      detail: `${r.where}：${r.message}`,
    });
  }
  const mathAudit = validateOutlineRuleMath(project, chapter, { memory });
  for (const r of mathAudit.issues || []) {
    flags.push({
      type: 'rule', severity: r.level === 'error' ? 'high' : 'low',
      detail: `${r.where}：${r.message}`,
    });
  }
  if (chapter.outline?.ruleAudit?.prior || chapter.outline?.ruleAudit?.next) {
    const narr = validateOutlineNarrative(project, {
      n: chapter.n,
      outline: { beats: [{ turn: text }], ruleAudit: chapter.outline.ruleAudit },
    });
    for (const r of narr.issues || []) {
      flags.push({ type: 'narrative', severity: 'high', detail: r.message });
    }
  }

  // 9.6 承诺账本：到期未兑现
  const promiseOverdue = (memory.promises || []).filter((p) => p.status === 'open' && p.dueCh && p.dueCh < chapter.n - 2);
  const dueNow = (memory.promises || []).filter((p) => p.status === 'open' && p.dueCh && p.dueCh >= chapter.n - 2 && p.dueCh <= chapter.n);
  if (promiseOverdue.length) {
    flags.push({
      type: 'promise', severity: 'medium',
      detail: `${promiseOverdue.length} 条承诺已超期未兑现：${promiseOverdue.slice(0, 3).map((p) => `「${p.text}」（计划第${p.dueCh}章）`).join('；')}`,
      evidence: promiseOverdue.slice(0, 6).map((p) => ({ id: p.id, text: p.text, dueCh: p.dueCh })),
    });
  }
  if (dueNow.length) {
    flags.push({
      type: 'promise', severity: 'low',
      detail: `本章前后到期：${dueNow.slice(0, 3).map((p) => `「${p.text}」`).join('；')}；检查是否兑现或明确延期`,
    });
  }

  // 9.8 正则 must 契约：大纲声明、写后确定性校验
  const mustRegex = Array.isArray(chapter.outline?.mustRegex) ? chapter.outline.mustRegex : [];
  const RE_META = new Set([92, 94, 36, 46, 42, 43, 63, 40, 41, 91, 93, 123, 125, 124]);
  const hasReMeta = (v) => [...String(v)].some((ch) => RE_META.has(ch.charCodeAt(0)));
  const escapeRe = (v) => [...String(v)]
    .map((ch) => (RE_META.has(ch.charCodeAt(0)) ? String.fromCharCode(92) + ch : ch)).join('');
  const mustHit = (pattern) => {
    if (new RegExp(pattern).test(text)) return true;
    // 纯中文字面契约允许两句之间插入“他说/她问”等动作标签，但不允许改词或跳句。
    if (hasReMeta(pattern)) return false;
    const clauses = pattern.split(/[。！？]/).map((x) => x.trim()).filter(Boolean);
    if (clauses.length < 2) return false;
    const tolerant = clauses.map(escapeRe).join('.{0,24}?');
    try { return new RegExp(tolerant, 's').test(text); } catch { return false; }
  };
  for (const pattern of mustRegex) {
    if (!pattern || typeof pattern !== 'string') continue;
    try {
      const ok = mustHit(pattern);
      if (!ok) {
        flags.push({
          type: 'must_regex', severity: 'high',
          detail: `正文未命中必须契约：/${pattern}/（大纲声明的硬契约，需改写正文或修订契约）`,
        });
      }
    } catch (e) {
      flags.push({
        type: 'must_regex', severity: 'low',
        detail: `正则契约无效，已跳过：/${pattern.slice(0, 30)}/（${String(e.message || e).slice(0, 60)}）`,
      });
    }
  }

  // 9.9 规则代价落地：stateDelta 有非零变化时，正文必须出现对应状态（或其双字词 / 规则卡给的表现词），
  // 且账本能算出变化后数值时，正文必须有一句把「状态 + 变化后的数字」写在一起。
  // 只出现状态名、数字却写错（如账本 4 张写成“四张加旧票”）以前抓不到。
  const deltas = Array.isArray(chapter.outline?.stateDelta) ? chapter.outline.stateDelta : [];
  const rbState = project?.bible?.rulebook?.state || [];
  const nextMap = chapter.outline?.ruleAudit?.next || null;
  for (const d of deltas) {
    const change = String(d.change || '').trim();
    if (!change || /^(0|不变|无变化|未变)$/.test(change) || /^[+\-]?0(?:\.0+)?$/.test(change)) continue;
    const st = rbState.find((s) => s.key === d.key) || { key: d.key, label: d.key };
    const label = st.label || st.key || '';
    const core = label.replace(/(等级|存续|私密|数量|状态|值|数|总|剩余)/g, '').trim() || label;
    const needles = new Set([label, st.key, core].filter((x) => x && x.length >= 1));
    if (core.length > 2) needles.add(core.slice(-2));
    // 表现词：抽象状态（如「妹妹病情稳定档」）不该在正文里报名字报数字，出现任一表现词就算落地；
    // 可数、要对账的状态（当票张数）不配表现词，仍然要求「状态名 + 数字」出现在同一句。
    const cues = (Array.isArray(st.cues) ? st.cues : []).map((c) => String(c || '').trim()).filter(Boolean);
    const named = [...needles].some((x) => x && text.includes(x));
    const hitNeedle = named || cues.find((c) => text.includes(c));
    if (!hitNeedle) {
      const cueText = cues.length ? `或其表现词（${cues.slice(0, 6).join('、')}）` : '或其关键词';
      flags.push({
        type: 'state_not_shown', severity: 'high',
        detail: `大纲声明「${label}」变化 ${change}，但正文没有出现「${label}」${cueText}；规则代价没有落地`,
      });
      continue;
    }
    // 数字落地：能不能在包含状态词的那一句里同时读到变化后的数值
    if (!named && cues.length) continue; // 表现词型状态不强制报数
    const expected = nextMap && Object.prototype.hasOwnProperty.call(nextMap, d.key) ? Number(nextMap[d.key]) : null;
    if (expected == null || !Number.isFinite(expected)) continue;
    const forms = numberForms(expected);
    const sentences = String(text).split(/[。！？!?\n]/).map((s) => s.trim()).filter(Boolean);
    const withState = sentences.filter((s) => [...needles].some((x) => x && s.includes(x)));
    const shown = withState.some((s) => forms.some((f) => s.includes(f)));
    if (!shown) {
      flags.push({
        type: 'state_number_missing', severity: 'high',
        detail: `大纲账本把「${label}」算到 ${expected}，但正文提到它的句子里没有写出这个数值；读者对不上账（应在同一句写清变化后的数字）`,
        evidence: [{ key: d.key, expected, sample: withState.slice(0, 2) }],
      });
    }
  }

  // 9.92 大纲脚手架漏进正文：「留问：…」「主题动作：…」是提示，不是小说文字。
  // 生成时已自动删行（writeChapter），这里兜住导入/手改/修复插入带进来的情况。
  const scaffoldLeaks = String(text).split('\n').filter((line) => SCAFFOLD_LINE_RE.test(line)).map((l) => l.trim().slice(0, 60));
  if (scaffoldLeaks.length) {
    flags.push({
      type: 'scaffold_leak', severity: 'high',
      detail: `正文里出现 ${scaffoldLeaks.length} 处大纲脚手架文字（${scaffoldLeaks.slice(0, 2).map((s) => `「${s}」`).join('、')}）；「留问/主题动作/出章钩子」这类提示不能出现在小说正文里，应整行删除`,
      evidence: scaffoldLeaks.slice(0, 4),
    });
  }

  // 9.95 mustAvoid 硬约束：抽取条目里的关键实体/动作，正文出现组合即视为触犯。
  // 只做“明确点名”的判断（人名+动作、引号原句、显式“不写X”），不猜语义，避免误伤。
  const mustAvoid = Array.isArray(chapter.outline?.mustAvoid) ? chapter.outline.mustAvoid : [];
  const castAll = [...new Set([
    project?.bible?.protagonist?.name,
    ...(project?.bible?.cast || []).map((c) => c.name),
    ...(memory?.characters || []).map((c) => c.name),
  ].filter(Boolean))];
  for (const raw of mustAvoid) {
    const rule = String(raw || '').trim();
    if (!rule) continue;
    // 1) 引号原句：必须原样不出现
    const quoted = rule.match(/[「『“"]([^」』”"]{4,40})[」』”"]/);
    if (quoted) {
      const phrase = quoted[1].trim();
      if (phrase && text.includes(phrase)) {
        flags.push({
          type: 'must_avoid', severity: 'high',
          detail: `正文出现了 mustAvoid 明令不写的原句「${phrase}」`,
          evidence: [{ rule, phrase }],
        });
        continue;
      }
    }
    // 2) 明确点名的人名 + 该条目的核心动作词
    const named = castAll.filter((name) => rule.includes(name));
    if (!named.length) continue;
    const actionWords = ['递票', '递上', '交出', '签字', '签名', '认下', '当众', '出场', '现身', '开口', '承认', '接下', '收下'];
    const hitActions = actionWords.filter((w) => rule.includes(w));
    if (!hitActions.length) continue;
    // 动作词匹配：默认整词（避免单字词干把“开门/当铺/出门”误判）；
    // 对“递票”兼容动宾分离写法（如“把死当票递上来”），并扫描正文中该人名的全部出现位置。
    const matchAction = (win, w) => (
      w === '递票' ? (win.includes('递票') || (win.includes('递') && win.includes('票'))) : win.includes(w)
    );
    let matched = false;
    for (const name of named) {
      let pos = 0;
      while (pos < text.length) {
        const idx = text.indexOf(name, pos);
        if (idx < 0) break;
        pos = idx + name.length;
        const win = text.slice(Math.max(0, idx - 40), idx + name.length + 60);
        const hit = hitActions.find((w) => matchAction(win, w));
        if (hit) {
          flags.push({
            type: 'must_avoid', severity: 'high',
            detail: `mustAvoid 要求「${rule}」，但正文里「${name}」附近出现了「${hit}」`,
            evidence: [{ rule, name, action: hit }],
          });
          matched = true;
          break;
        }
      }
      if (matched) break;
    }
  }

  // 10. 结构指标（不告警，仅展示）
  const metrics = {
    ...textMetrics(text),
    sentenceSd: style.sentenceSd,
    shortRatio: style.shortRatio,
    commaRatio: style.commaRatio,
    clicheTotal: style.clicheTotal,
    clicheHits: style.clicheHits.slice(0, 6),
    openingHasProtagonist,
    longParagraphs: longParas.length,
  };
  return { flags, metrics };
}

export function textMetrics(text = '') {
  const sents = sentences(text);
  const paras = paragraphs(text);
  const dialogueChars = (text.match(/"[^"]{1,200}"|“[^”]{1,200}”/g) || []).reduce((a, s) => a + s.length, 0);
  const avgSentence = sents.length ? Math.round(sents.reduce((a, s) => a + s.length, 0) / sents.length) : 0;
  return {
    chars: countWords(text),
    paragraphs: paras.length,
    sentences: sents.length,
    avgSentence,
    dialogueRatio: text.length ? Math.round((dialogueChars / text.length) * 100) / 100 : 0,
    avgParagraph: paras.length ? Math.round(text.length / paras.length) : 0,
  };
}

/** 评分 → 百分制综合 */
export function compositeScore(scores = {}) {  // 旧评分没有 theme 维度时保持原权重；新评分加入主题后使用新权重
  const hasTheme = typeof scores.theme === 'number';
  const w = hasTheme
    ? { coherence: 0.25, character: 0.2, style: 0.15, instruction: 0.15, readability: 0.1, theme: 0.15 }
    : { coherence: 0.3, character: 0.25, style: 0.15, instruction: 0.15, readability: 0.15 };
  let sum = 0, wsum = 0;
  for (const [k, weight] of Object.entries(w)) {
    if (typeof scores[k] === 'number') { sum += scores[k] * weight; wsum += weight; }
  }
  return wsum ? Math.round((sum / wsum) * 10) / 10 : 0; // 0–5
}

/* ---------------- 审校引文核验 ---------------- */

function escapeRegExp(s = '') {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const DQ_CHARS = '"“”「」『』〝〞';
const SQ_CHARS = "'‘’＇";
const EVEN_RUN = '…—–-';

/**
 * 引文核对的宽松分词：审校模型常把正文的 “” 抄成 「」，省略号/破折号长度也不一致。
 * 每个 token 是一段正则；调用方用 \s* 把它们连起来（顺便容忍换行与排版差异）。
 */
function lenientTokens(quote = '') {
  const chars = [...String(quote || '').replace(/\s+/g, '')];
  const tokens = [];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (DQ_CHARS.includes(c)) { tokens.push(`[${DQ_CHARS}]`); continue; }
    if (SQ_CHARS.includes(c)) { tokens.push(`[${SQ_CHARS}]`); continue; }
    if (EVEN_RUN.includes(c)) {
      let j = i;
      while (j < chars.length && EVEN_RUN.includes(chars[j])) j++;
      tokens.push(`[${EVEN_RUN}]+`);
      i = j - 1;
      continue;
    }
    tokens.push(escapeRegExp(c));
  }
  return tokens;
}

function paragraphAt(text, offset) {
  return String(text).slice(0, Math.max(0, offset)).split(/\n+/).length;
}

/**
 * 逐字核验一条引文。
 * - 先精确匹配；
 * - 再允许模型改写空白/换行（逐字比对，但容忍排版差异）；
 * - 返回段落、偏移、出现次数，供 UI 定位与修复门禁使用。
 */
export function verifyQuote(text, quote) {
  const t = String(text || '');
  const q = String(quote || '').trim();
  if (!t || !q) return { verified: false, reason: 'empty', quote: q };
  const exactCount = t.split(q).length - 1;
  const exactAt = t.indexOf(q);
  if (exactAt >= 0) {
    return {
      verified: true, match: 'exact', quote: q, offset: exactAt,
      paragraph: paragraphAt(t, exactAt), occurrences: exactCount, unique: exactCount === 1,
    };
  }
  const compact = q.replace(/\s+/g, '');
  if (compact.length >= 8) {
    const re = new RegExp(compact.split('').map(escapeRegExp).join('\\s*'), 'g');
    let matches = [...t.matchAll(re)];
    let match = 'whitespace';
    if (!matches.length) {
      // 再放宽：引号样式（“”↔「」）与省略号/破折号长度不算差异
      const lenient = new RegExp(lenientTokens(q).join('\\s*'), 'g');
      matches = [...t.matchAll(lenient)];
      match = 'normalized';
    }
    if (matches.length) {
      return {
        verified: true, match, quote: q, offset: matches[0].index,
        paragraph: paragraphAt(t, matches[0].index), occurrences: matches.length, unique: matches.length === 1,
      };
    }
  }
  return { verified: false, reason: 'not-found', quote: q, occurrences: 0, unique: false };
}

/** 给审校问题批量打上引文核验结果；未核验的引文不进入自动修复 */
export function verifyReviewQuotes(text, issues = []) {
  return (Array.isArray(issues) ? issues : []).map((it) => {
    const v = verifyQuote(text, it?.quote);
    return {
      ...it,
      quoteVerified: v.verified,
      quoteMatch: v.match || null,
      quoteOffset: v.offset ?? null,
      quoteParagraph: v.paragraph ?? null,
      quoteOccurrences: v.occurrences ?? 0,
      quoteUnique: !!v.unique,
      quoteReason: v.reason || '',
    };
  });
}
