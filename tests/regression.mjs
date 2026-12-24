/**
 * 墨炉回归测试（零依赖，Node 24+）
 * 覆盖：规则账本、卷里程碑查重、卷提示词、事实冲突、密钥隔离、长度补写、修稿补写。
 *
 * 运行：npm test
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-forge-test-'));
process.env.NOVEL_DATA_DIR = TMP;
process.env.NOVEL_DB = path.join(TMP, 'test.db');
process.env.NOVEL_SECRETS = path.join(TMP, 'secrets.json');

const importFile = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const store = await importFile('server/store.mjs');
const A = await importFile('server/agents.mjs');
const P = await importFile('server/prompts.mjs');
const rb = await importFile('server/rulebook.mjs');
const { runChecks } = await importFile('server/checks.mjs');
const { validateOutlineContinuity } = await importFile('server/continuity.mjs');
const N = await importFile('server/naming.mjs');
const M = await importFile('server/memory.mjs');
const ModelMod = await importFile('server/models.mjs');

let passed = 0;
let failed = 0;
const test = async (name, fn) => {
  try {
    await fn();
    passed += 1;
    console.log(`✓ ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`✗ ${name}\n  ${e.message}`);
  }
};
const assert = (cond, message = 'assert failed') => {
  if (!cond) throw new Error(message);
};

const RULEBOOK = {
  principles: ['每破一笔，信用降一级', '无窑口背书，话不作证'],
  terms: [
    { name: '破', definition: '当众指认器物暗纹与标称不符', cost: '信用降一级', exception: '公共库已公示不降', effects: [{ key: 'credit', delta: -1 }] },
    { name: '保', definition: '用窑口信用背书', cost: '按被保器物数扣', exception: '', effects: [{ key: 'credit', delta: null, dynamic: true }] },
  ],
  state: [
    { key: 'credit', label: '行业信用', initial: '5', type: 'number', unit: '级', min: 0, notes: '降到零封杀' },
    { key: 'privacy', label: '暗纹私密', initial: '3', type: 'number', unit: '份', min: 0, notes: '上传即减' },
    { key: 'years', label: '手感存续', initial: '47', type: 'number', unit: '年', min: 0, notes: '提原世界一次失一段' },
  ],
  turnRule: '信用将归零且无物证 → 摸自己旧作 → years-1 → 全书限两次',
  open: ['暗纹公共库背后谁在定价'],
};

const makeProject = (title, extra = {}) => {
  const p = store.createProject({
    title, premise: '一个能摸出暗纹的鉴宝师', genre: 'scifi', platform: 'fanqie',
    lengthPlan: { targetChapters: 60, wordsPerChapter: 2400, volumes: 4 },
    ...extra,
  });
  p.bible = {
    logline: '鉴宝师摸暗纹辨真伪',
    protagonist: { name: '林砚', desire: '说真话', flaw: '太直', voice: '短句' },
    cast: [{ name: '老周' }, { name: '沈岚' }],
    rulebook: JSON.parse(JSON.stringify(RULEBOOK)),
  };
  store.saveProject(p);
  return p;
};

const putChapter = (p, n, { ops = [], deltas = [], newEvent = '', purpose = '', targetWords = 2400 } = {}) => {
  store.saveChapter(p.id, {
    n, title: `第${n}章`, status: 'planned', text: '', versions: [], flags: [],
    outline: {
      title: `第${n}章`, purpose, newEvent, targetWords,
      beats: [{ pov: '林砚', place: '当铺', time: '夜', goal: '摸货', obstacle: '对方不肯', turn: '摸出暗纹', exit_hook: '门外有人' }],
      ruleOps: ops, stateDelta: deltas,
    },
  });
};

console.log('\n[1] 规则账本');
await test('破 + 保：一章只扣一次', async () => {
  const p = makeProject('账本测试');
  for (let n = 1; n <= 6; n++) {
    putChapter(p, n, { ops: [{ op: '破' }, { op: '保' }], deltas: [{ key: 'credit', change: '-1' }] });
  }
  const sim = rb.simulateRuleTimeline(p, 3);
  assert(sim.entries[0].after.credit === 4, `第1章后=${sim.entries[0].after.credit}`);
  assert(sim.entries[1].after.credit === 3, `第2章后=${sim.entries[1].after.credit}`);
  assert(sim.entries[2].after.credit === 2, `第3章后=${sim.entries[2].after.credit}`);
  const mem = store.getMemory(p.id);
  const v4 = rb.validateOutlineRuleMath(p, store.getChapter(p.id, 4), { memory: mem });
  assert(v4.ok, `第4章应通过：${v4.issues.map((x) => x.message).join(' / ')}`);
  assert(v4.prior.credit === 2, `第4章开头=${v4.prior.credit}`);
  const v6 = rb.validateOutlineRuleMath(p, store.getChapter(p.id, 6), { memory: mem });
  assert(!v6.ok && v6.issues.some((x) => /低于下限/.test(x.message)), '第6章应被下限拦截');
});

await test('写前大纲逻辑审校：Mock 通过且不阻断', async () => {
  store.saveConfig({ provider: 'mock' });
  const p = makeProject('大纲逻辑审校');
  putChapter(p, 1, { ops: [], deltas: [] });
  const r = await A.reviewOutlineLogic(p, 1);
  assert(r.ok, `Mock 大纲逻辑审校应通过：${JSON.stringify(r.issues || [])}`);
  assert(r.skipped === false, 'Mock 审校不应被跳过');
});

await test('mustAvoid 写“仍为 X”不能和账本扣减打架', async () => {
  const p = makeProject('mustAvoid 矛盾');
  store.saveChapter(p.id, {
    n: 1, title: '第1章', status: 'planned', text: '', versions: [], flags: [],
    outline: {
      title: '第1章', purpose: '测试', newEvent: '测试',
      beats: [{ pov: '林砚', place: '当铺', time: '夜', goal: '摸货', obstacle: '对方不肯', turn: '摸出暗纹', exit_hook: '门外有人' }],
      ruleOps: [], stateDelta: [],
      mustAvoid: ['林砚读底联并扣手感存续（本章未读，手感存续仍为47）'],
      ruleAudit: { prior: { credit: 5, privacy: 3, years: 47 }, next: { credit: 5, privacy: 3, years: 46 } },
    },
  });
  const r = rb.validateOutlineNarrative(p, store.getChapter(p.id, 1));
  assert(!r.ok && r.issues.some((x) => /mustAvoid|保持 47/.test(x.message)), `mustAvoid 矛盾未被发现：${r.issues.map((x) => x.message).join(' / ')}`);
});

await test('规则卡：操作效果指向不存在的状态必须报错（不能被建模时静默丢弃）', async () => {
  const p = makeProject('悬空效果');
  const dangling = JSON.parse(JSON.stringify(RULEBOOK));
  dangling.terms[0].effects = [{ key: 'nope_state', delta: -1 }];
  const bad = rb.validateRulebook({ ...p, bible: { ...p.bible, rulebook: dangling } }, { strict: true });
  assert(!bad.ok && bad.issues.some((x) => /不存在的状态「nope_state」/.test(x.message)),
    `悬空效果未报错：${bad.issues.map((x) => x.message).join(' / ') || '（无问题）'}`);
  const good = rb.validateRulebook({ ...p, bible: { ...p.bible, rulebook: RULEBOOK } });
  assert(!good.issues.some((x) => /不存在的状态/.test(x.message)), `合法效果被误报：${good.issues.map((x) => x.message).join(' / ')}`);
});

await test('状态没有可变更操作时只提示规则卡，不阻断大纲', async () => {
  const p = makeProject('孤儿状态');
  // RULEBOOK 里没有能改 privacy 的操作，但大纲声明了 privacy 变化
  putChapter(p, 1, { ops: [], deltas: [{ key: 'privacy', change: '-1' }] });
  const r = rb.validateOutlineRuleMath(p, store.getChapter(p.id, 1));
  assert(r.ok, `孤儿状态不应阻断：${r.issues.map((x) => x.message).join(' / ')}`);
  assert(r.issues.some((x) => /没有任何规则操作能改变它/.test(x.message)), '应提示规则卡缺口');
});

await test('ruleOps 文案不能和规则卡效果打架', async () => {
  const p = makeProject('操作文案矛盾');
  putChapter(p, 1, {
    ops: [{ op: '破', target: '旧瓷', cost: '灯暗一格', state: 'credit 不变' }],
    deltas: [{ key: 'credit', change: '-1' }],
  });
  const r = rb.validateOutlineRuleMath(p, store.getChapter(p.id, 1));
  assert(!r.ok && r.issues.some((x) => /不变|不付|不扣/.test(x.message)), `操作文案矛盾未被发现：${r.issues.map((x) => x.message).join(' / ')}`);
});

await test('写前叙事数字审计：beat 旧数字与账本冲突', async () => {
  const p = makeProject('叙事数字审计');
  store.saveChapter(p.id, {
    n: 1, title: '第1章', status: 'planned', text: '', versions: [], flags: [],
    outline: {
      title: '第1章', purpose: '测试', newEvent: '测试',
      beats: [{ pov: '林砚', place: '当铺', time: '夜', goal: '摸货', obstacle: '对方不肯', turn: '行业信用从五级降到四级', exit_hook: '门外有人' }],
      ruleOps: [], stateDelta: [],
      ruleAudit: { prior: { credit: 3, privacy: 3, years: 47 }, next: { credit: 2, privacy: 3, years: 47 } },
    },
  });
  const r = rb.validateOutlineNarrative(p, store.getChapter(p.id, 1));
  assert(!r.ok, '叙事数字冲突未被发现');
  assert(r.issues.some((x) => /行业信用|信用/.test(x.message)), `问题描述不对：${r.issues.map((x) => x.message).join(' / ')}`);
});

await test('叙事审计不把小句里别的“剩一格”误算到记忆年数', async () => {
  const p = makeProject('叙事跨小句误报');
  store.saveChapter(p.id, {
    n: 1, title: '第1章', status: 'planned', text: '', versions: [], flags: [],
    outline: {
      title: '第1章', purpose: '测试', newEvent: '测试',
      beats: [{ pov: '林砚', place: '当铺', time: '夜', goal: '摸货', obstacle: '对方不肯',
        turn: '他翻到账本里“手感存续”那一栏，灯灭了一格——他读的是死当，不是活当。灯剩一格时，他伸手去摸指印。', exit_hook: '门外有人' }],
      ruleOps: [], stateDelta: [],
      ruleAudit: { prior: { credit: 5, privacy: 3, years: 47 }, next: { credit: 5, privacy: 3, years: 46 } },
    },
  });
  const r = rb.validateOutlineNarrative(p, store.getChapter(p.id, 1));
  assert(r.ok, `跨小句“灯剩一格”被误报：${r.issues.map((x) => x.message).join(' / ')}`);
});

await test('叙事审计：顿号并列多个状态时各算各的，不把后面的状态算到第一个数字上', async () => {
  const p = makeProject('叙事顿号并列');
  const build = (state, prior, next) => {
    store.saveChapter(p.id, {
      n: 1, title: '第1章', status: 'planned', text: '', versions: [], flags: [],
      outline: {
        title: '第1章', purpose: '测试', newEvent: '测试', beats: [],
        ruleOps: [{ op: '破', target: '旧瓷', cost: '灯暗一格', state }], stateDelta: [],
        ruleAudit: { prior, next },
      },
    });
    return rb.validateOutlineNarrative(p, store.getChapter(p.id, 1));
  };
  const prior = { credit: 4, privacy: 3, years: 47 };
  const next = { credit: 3, privacy: 2, years: 46 };
  // 真实模型（DeepSeek）写出来的形状：三个状态用顿号并列，整串没有逗号句号
  for (const sep of ['、', '，', ' / ']) {
    const r = build(`credit 4→3${sep}privacy 3→2${sep}years 47→46`, prior, next);
    assert(r.ok, `分隔符「${sep}」的并列写法被误报：${r.issues.map((x) => x.message).join(' / ')}`);
  }
  const bad = build('credit 4→5、privacy 3→2、years 47→46', prior, next);
  assert(!bad.ok && bad.issues.length === 1 && /行业信用/.test(bad.issues[0].message),
    `只应报写错的那个状态，实际：${bad.issues.map((x) => x.message).join(' / ') || '（无）'}`);
  const rem = build('行业信用 4→3，暗纹私密还剩四份', prior, next);
  assert(!rem.ok && rem.issues.some((x) => /暗纹私密/.test(x.message)), `「还剩四份」与写后账本 2 不一致却没报：${rem.issues.map((x) => x.message).join(' / ')}`);
});

await test('叙事写“不付记忆年数”但账本扣了一年应被拦截', async () => {
  const p = makeProject('叙事否定矛盾');
  store.saveChapter(p.id, {
    n: 1, title: '第1章', status: 'planned', text: '', versions: [], flags: [],
    outline: {
      title: '第1章', purpose: '测试', newEvent: '测试',
      beats: [{ pov: '林砚', place: '当铺', time: '夜', goal: '看账', obstacle: '灯暗',
        turn: '他按规矩不付手感存续，直接合上底联离开。', exit_hook: '门外有人' }],
      ruleOps: [], stateDelta: [],
      ruleAudit: { prior: { credit: 5, privacy: 3, years: 47 }, next: { credit: 5, privacy: 3, years: 46 } },
    },
  });
  const r = rb.validateOutlineNarrative(p, store.getChapter(p.id, 1));
  assert(!r.ok && r.issues.some((x) => /不付|不扣/.test(x.message)), `否定矛盾未被发现：${r.issues.map((x) => x.message).join(' / ')}`);
});

await test('0 变化不要求 ruleOps 来源', async () => {
  const p = makeProject('零变化测试');
  p.chapters = [{ n: 1, title: '第1章', hasOutline: true }];
  store.saveProject(p);
  putChapter(p, 1, { ops: [], deltas: [{ key: 'credit', change: '0' }] });
  const math = rb.validateOutlineRuleMath(p, store.getChapter(p.id, 1));
  assert(!math.issues.some((x) => /没有对应的 ruleOps 来源/.test(x.message)), `0 变化被误报：${math.issues.map((x) => x.message).join(' / ')}`);
  assert(math.ok, `应通过：${math.issues.map((x) => x.message).join(' / ')}`);
});

await test('重算账本：3/1/-1 → 4/3/2，且幂等', async () => {
  const p = makeProject('重算测试');
  for (let n = 1; n <= 3; n++) {
    putChapter(p, n, { ops: [{ op: '破' }, { op: '保' }], deltas: [{ key: 'credit', change: '-1' }] });
  }
  p.chapters = Array.from({ length: 3 }, (_, i) => ({ n: i + 1, title: `第${i + 1}章`, hasOutline: true }));
  store.saveProject(p);
  const mem = store.getMemory(p.id);
  mem.ruleStates = [
    { n: 1, values: { credit: 3, privacy: 3, years: 47 }, uncertain: [] },
    { n: 2, values: { credit: 1, privacy: 3, years: 47 }, uncertain: [] },
    { n: 3, values: { credit: -1, privacy: 3, years: 47 }, uncertain: [] },
  ];
  store.saveMemory(p.id, mem);
  const r1 = rb.recomputeRuleStates(p);
  const mem1 = store.getMemory(p.id);
  assert(r1.changed === 3, `changed=${r1.changed}`);
  assert(mem1.ruleStates[0].values.credit === 4, `ch1=${mem1.ruleStates[0].values.credit}`);
  assert(mem1.ruleStates[2].values.credit === 2, `ch3=${mem1.ruleStates[2].values.credit}`);
  const r2 = rb.recomputeRuleStates(p);
  assert(r2.changed === 0, `幂等 changed=${r2.changed}`);
});

console.log('\n[2] 大纲推进');
await test('卷里程碑/实体重叠查重', async () => {
  const p = makeProject('查重测试');
  p.volumes = [{
    n: 1, title: '第一卷', fromChapter: 1, toChapter: 14, themeStage: '正题', goal: '说破并付代价',
    keyEvents: [
      '直播中当众说破赝品', '沈岚递第二期合同逼改口', '私访窑口被剪成炒作', '三家窑口同时关门',
      '老周在旧货市场后巷递碎瓷', '节目组用代签账页换碎瓷拓样', '第三件货暗纹数据被挂售', '进库摸四件只挑一件不签字',
    ],
  }];
  p.chapters = Array.from({ length: 5 }, (_, i) => ({ n: i + 1, title: `第${i + 1}章`, hasOutline: true }));
  store.saveProject(p);
  putChapter(p, 1, { newEvent: '直播摸出暗纹并当场说破', purpose: '首期直播说破' });
  putChapter(p, 2, { newEvent: '后巷摸老周碎瓷，私下确认老坑真品', purpose: '赴老周之约摸碎瓷' });
  putChapter(p, 3, { newEvent: '旧货摊摊主递来记名暗账', purpose: '查旧货摊暗账' });
  putChapter(p, 4, { newEvent: '进库摸四件只挑一件不签字', purpose: '进库验货' });
  putChapter(p, 5, { newEvent: '老周约林砚摸一件不签字的货', purpose: '老周再次约摸货' });
  const rec = A.recapIssues(p, 5, store.getChapter(p.id, 5).outline, { locations: [{ name: '旧货市场后巷' }], canon: [] });
  assert(rec.some((x) => /卷里程碑/.test(x.message)), `应命中里程碑重复：${rec.map((x) => x.message).join(' / ')}`);
});

await test('可重复规则动作不触发“同操作重演”告警', async () => {
  const p = makeProject('同操作测试');
  p.chapters = [1, 2].map((n) => ({ n, title: `第${n}章`, hasOutline: true }));
  store.saveProject(p);
  putChapter(p, 1, { ops: [{ op: '读' }, { op: '破' }], newEvent: '查旧名册', purpose: '查旧名册' });
  putChapter(p, 2, { ops: [{ op: '读' }], newEvent: '查制式剑档', purpose: '查制式剑档' });
  const rec = A.recapIssues(p, 2, store.getChapter(p.id, 2).outline, {});
  assert(!rec.some((x) => /上一章已经用过/.test(x.message)), `读不该报重演：${rec.map((x) => x.message).join(' / ')}`);
  putChapter(p, 2, { ops: [{ op: '破' }], newEvent: '当众说破', purpose: '当众说破' });
  const rec2 = A.recapIssues(p, 2, store.getChapter(p.id, 2).outline, {});
  assert(rec2.some((x) => /上一章已经用过/.test(x.message)), '破仍应提示重演');
});

await test('卷提示词要求足够关键事件', async () => {
  const p = makeProject('提示词测试');
  const content = P.volumesMessages({ project: p, bibleBlock: '', volumeCount: 4, targetChapters: 60, templateBlock: '' })[1].content;
  assert(content.includes('每 2 章至少 1 个'), '缺少每 2 章要求');
  assert(content.includes('7–10'), '缺少 7–10 建议');
});

console.log('\n[3] 一致性');
await test('职业泛称老人不要求登记人物卡', async () => {
  const p = makeProject('临时路人测试');
  const r = validateOutlineContinuity(p, {
    n: 1,
    outline: { cast: ['册房老人', '偏库老人'], beats: [] },
  }, { memory: { characters: [], facts: [] } });
  assert(!r.issues.some((x) => /不在人物卡/.test(x.message)), `老人被误报：${r.issues.map((x) => x.message).join(' / ')}`);
});

await test('事实冲突：同一年龄多条有效记录', async () => {
  const p = makeProject('事实测试');
  const mem = store.getMemory(p.id);
  mem.characters = [{ name: '林砚' }];
  mem.facts = [
    { subject: '林砚', predicate: '年龄', object: '20', chapter: 1, status: 'active', retiredChapter: null },
    { subject: '林砚', predicate: '年龄', object: '18', chapter: 2, status: 'active', retiredChapter: null },
  ];
  const r = runChecks({
    project: p,
    chapter: { n: 3, outline: { targetWords: 100, stateDelta: [], mustRegex: [] }, flags: [] },
    text: '林砚站在门口。',
    memory: mem,
  });
  assert(r.flags.some((f) => f.type === 'fact' && /年龄/.test(f.detail)), '应报年龄冲突');
});

console.log('\n[4] 密钥隔离');
await test('关系图谱与三层知识边界：登记 / 按章可见 / 结束', async () => {
  const p = makeProject('关系测试');
  const mem = store.getMemory(p.id);
  mem.characters = [{ name: '林砚' }, { name: '沈岚' }, { name: '老周' }];
  const first = M.applyChronicle(mem, {
    summary: '林砚和沈岚共同查账。',
    relationsAdd: [{ from: '林砚', to: '沈岚', type: '合作', note: '共同查账后暂时结盟' }],
  }, { n: 1, text: '林砚和沈岚在账房对账。' });
  assert(first.relations?.some((r) => r.from === '林砚' && r.to === '沈岚' && r.status === 'active'), '关系未登记');
  const st1 = M.characterStateAt({ name: '林砚' }, first, 1);
  assert(st1.state.relations?.some((x) => x.includes('沈岚')), `第1章关系不可见：${JSON.stringify(st1.state)}`);
  const second = M.applyChronicle(first, {
    summary: '合作破裂。',
    relationsRetire: [{ from: '林砚', to: '沈岚', type: '合作' }],
  }, { n: 2, text: '两人翻脸。' });
  const st2 = M.characterStateAt({ name: '林砚' }, second, 2);
  assert(!st2.state.relations?.some((x) => x.includes('沈岚')), '关系结束后仍可见');
  const kb = M.knowledgeBoundaryBlock(p, second, { n: 3, outline: { cast: ['林砚', '沈岚'] } }, new Set(['林砚', '沈岚']));
  assert(kb.includes('知识边界') && kb.includes('角色【林砚】已知'), '知识边界块缺角色已知');
});

await test('密钥只进 secrets 文件，不进 DB', async () => {
  store.saveConfig({ provider: 'mock', apiKey: 'sk-test-1234567890' });
  assert(store.getConfig().apiKey === 'sk-test-1234567890', 'getConfig 应回填');
  const db = new DatabaseSync(process.env.NOVEL_DB);
  const row = JSON.parse(db.prepare('SELECT data FROM config WHERE id = 1').get().data);
  db.close();
  assert(row.apiKey === '', `config 表仍有密钥：${row.apiKey}`);
  assert(!fs.readFileSync(process.env.NOVEL_DB).includes('sk-test-1234567890'), 'DB 文件含明文密钥');
  store.saveConfig({ apiKey: '' });
  assert(store.getConfig().apiKey === '', '清空失败');
});

await test('防呆：短 Key 不会覆盖已保存的真实 Key', async () => {
  store.saveConfig({ provider: 'mock', apiKey: 'sk-real-looking-1234567890' });
  assert(store.getConfig().apiKey === 'sk-real-looking-1234567890', '初始 Key 未保存');
  // 短 Key 被静默忽略（已有真实 Key 时不清空、不覆盖）
  store.saveConfig({ apiKey: 'x' });
  assert(store.getConfig().apiKey === 'sk-real-looking-1234567890', `真实 Key 被短 Key 覆盖：${store.getConfig().apiKey}`);
  store.saveConfig({ apiKey: '' });
  assert(store.getConfig().apiKey === '', '显式清空应生效');
});

await test('模型继承：默认模型 / 角色跟随 / 备用与 B 组', async () => {
  const base = store.getConfig();
  store.saveConfig({
    provider: 'mock',
    defaultModel: 'gpt-default',
    models: { ...base.models, writer: '', critic: '' },
    fallbackMode: 'role', fallbackRole: 'critic', fallbackModel: '',
    writerBMode: 'custom', writerB: 'gpt-b',
  });
  const c = store.getConfig();
  assert(store.resolveRoleModel(c, 'writer') === 'gpt-default', `空角色未跟随默认：${store.resolveRoleModel(c, 'writer')}`);
  assert(store.resolveRoleModel(c, 'critic') === 'gpt-default', `空审校未跟随默认：${store.resolveRoleModel(c, 'critic')}`);
  assert(store.resolveAuxModel(c, 'fallback') === 'gpt-default', `备用模型未跟随审校：${store.resolveAuxModel(c, 'fallback')}`);
  assert(store.resolveAuxModel(c, 'writerB') === 'gpt-b', `B 组独立模型丢失：${store.resolveAuxModel(c, 'writerB')}`);
  store.saveConfig({ fallbackMode: 'custom', fallbackModel: 'gpt-fallback', writerBMode: 'role', writerBRole: 'critic' });
  const d = store.getConfig();
  assert(store.resolveAuxModel(d, 'fallback') === 'gpt-fallback', '备用模型独立配置未生效');
  assert(store.resolveAuxModel(d, 'writerB') === 'gpt-default', 'B 组跟随审校未生效');
  store.saveConfig({ fallbackMode: 'off', writerBMode: 'off', models: base.models });
  assert(store.resolveAuxModel(store.getConfig(), 'fallback') === '', '备用模型关闭后仍有值');
});

await test('多接入：保存 / 切换 / Key 隔离', async () => {
  const base = store.getConfig();
  store.saveConfig({
    activeConnectionId: 'conn_a',
    connections: [
      {
        id: 'conn_a', name: '接入 A', provider: 'mock', baseUrl: 'https://a.example/v1',
        models: { ...base.models, writer: 'a-model' }, defaultModel: 'a-model', apiKey: 'sk-test-a-1234567890',
      },
      {
        id: 'conn_b', name: '接入 B', provider: 'openai', baseUrl: 'https://b.example/v1',
        models: { ...base.models, writer: 'b-model' }, defaultModel: 'b-model',
      },
    ],
  });
  const a = store.getConfig();
  assert(a.connections.length === 2, `接入数=${a.connections.length}`);
  assert(a.activeConnectionId === 'conn_a', `当前接入=${a.activeConnectionId}`);
  assert(a.baseUrl === 'https://a.example/v1', '切换后接口地址不对');
  assert(a.models.writer === 'a-model', '切换后模型不对');
  assert(a.apiKey === 'sk-test-a-1234567890', 'A 接入 Key 丢失');
  assert(a.connections.find((c) => c.id === 'conn_b').hasKey === false, 'B 接入不应有 Key');
  store.saveConfig({ activeConnectionId: 'conn_b' });
  const b = store.getConfig();
  assert(b.baseUrl === 'https://b.example/v1', 'B 接入地址未生效');
  assert(b.models.writer === 'b-model', 'B 接入模型未生效');
  assert(b.apiKey === '', `B 接入不应复用 A 的 Key：${b.apiKey}`);
  store.saveConfig({ activeConnectionId: 'conn_a' });
  assert(store.getConfig().apiKey === 'sk-test-a-1234567890', '切回 A 后 Key 丢失');
  store.saveConfig({
    activeConnectionId: 'conn_default',
    connections: [{ id: 'conn_default', name: '默认接入', provider: 'mock', baseUrl: 'https://api.openai.com/v1', models: base.models }],
  });
});

await test('跨接入角色 refs：保存后按接入解析', async () => {
  const base = store.getConfig();
  store.saveConfig({
    activeConnectionId: 'conn_x',
    connections: [
      {
        id: 'conn_x', name: '接入 X', provider: 'mock', baseUrl: 'https://x.example/v1',
        models: { ...base.models, writer: 'x-writer' }, defaultModel: 'x-writer',
      },
      {
        id: 'conn_y', name: '接入 Y', provider: 'mock', baseUrl: 'https://y.example/v1',
        models: { ...base.models, writer: 'y-writer', critic: 'y-critic' }, defaultModel: 'y-writer',
      },
    ],
    models: { ...base.models, writer: 'x-writer' },
    defaultModel: 'x-writer',
    modelRefs: {
      writer: 'conn_y::y-writer', critic: 'conn_y::y-critic',
      outliner: 'conn_x::x-writer', adversary: 'conn_x::x-writer',
      chronicler: 'conn_x::x-writer', utility: 'conn_x::x-writer', theme: 'conn_x::x-writer',
    },
    defaultModelRef: 'conn_x::x-writer',
  });
  const cfg = store.getConfig();
  const writer = store.resolveRoleTarget(cfg, 'writer');
  const critic = store.resolveRoleTarget(cfg, 'critic');
  const outliner = store.resolveRoleTarget(cfg, 'outliner');
  assert(writer.connectionId === 'conn_y' && writer.model === 'y-writer', `执笔跨接入=${writer.connectionId}/${writer.model}`);
  assert(critic.connectionId === 'conn_y' && critic.model === 'y-critic', `主审跨接入=${critic.connectionId}/${critic.model}`);
  assert(outliner.connectionId === 'conn_x' && outliner.model === 'x-writer', `大纲跨接入=${outliner.connectionId}/${outliner.model}`);
  store.saveConfig({
    activeConnectionId: 'conn_default',
    connections: [{ id: 'conn_default', name: '默认接入', provider: 'mock', baseUrl: 'https://api.openai.com/v1', models: base.models }],
    modelRefs: {},
    defaultModelRef: '',
  });
});

await test('模型目录与勾选持久化', async () => {
  const base = store.getConfig();
  store.saveConfig({
    activeConnectionId: 'conn_catalog',
    connections: [{
      id: 'conn_catalog', name: '目录测试', provider: 'mock', baseUrl: 'https://catalog.example/v1',
      models: base.models,
      modelCatalog: [
        { id: 'm1', label: '模型一', contextLength: 1000000 },
        { id: 'm2', label: '模型二' },
      ],
      enabledModels: ['m1'],
    }],
  });
  const c = store.getConfig();
  const conn = c.connections.find((x) => x.id === 'conn_catalog');
  assert(conn?.modelCatalog?.length === 2, `目录条数=${conn?.modelCatalog?.length}`);
  assert(conn?.enabledModels?.length === 1 && conn.enabledModels[0] === 'm1', `勾选=${JSON.stringify(conn?.enabledModels)}`);
  store.saveConfig({
    activeConnectionId: 'conn_default',
    connections: [{ id: 'conn_default', name: '默认接入', provider: 'mock', baseUrl: 'https://api.openai.com/v1', models: base.models }],
  });
});

console.log('\n[5] 写稿与修稿（mock 模型）');
await test('正文不足自动补写一次', async () => {
  store.saveConfig({ provider: 'mock' });
  const p = makeProject('长度测试', { lengthPlan: { targetChapters: 10, wordsPerChapter: 4000, volumes: 1 } });
  p.volumes = [{ n: 1, title: '第一卷', goal: '测试', fromChapter: 1, toChapter: 10, keyEvents: [], ladder: [], endHook: '' }];
  p.chapters = [{ n: 1, title: '第1章', hasOutline: true }];
  store.saveProject(p);
  putChapter(p, 1, { targetWords: 4000 });
  const r = await A.writeChapter(p, 1, {});
  assert(r.lengthRetried === true, `lengthRetried=${r.lengthRetried}`);
  assert(r.text.trim().length > 0, '正文为空');
});

await test('修稿可用 inserts 补写缺失（受回归门禁）', async () => {
  store.saveConfig({ provider: 'mock' });
  const p = makeProject('补写测试');
  p.chapters = [{ n: 1, title: '第1章', hasOutline: true }];
  store.saveProject(p);
  store.saveChapter(p.id, {
    n: 1, title: '第1章', status: 'reviewed', text: '林砚站在当铺门口，雨刚停。屋顶的瓦还滴着水。',
    review: null, versions: [],
    flags: [{ type: 'state_not_shown', severity: 'high', detail: '大纲声明行业信用变化，但正文没有出现信用' }],
    outline: { title: '第1章', purpose: '测试', targetWords: 100, beats: [], ruleOps: [], stateDelta: [] },
  });
  const r = await A.repairFromReview(p, 1, { maxIssues: 1 });
  assert(r.applied.some((x) => x.insert === true), `没有 insert：${JSON.stringify(r.applied)}`);
  assert(r.reverted === false || /确定性告警增加|high 问题增加|分数下降/.test(r.revertReason || ''), `回退原因不是真实回归：${r.revertReason}`);
  // 分批修复：一次只喂给模型一小批问题（真实实测一次改 11 条会顾此失彼，3.5 分掉到 3.0）
  assert(Array.isArray(r.batches) && r.batches.length >= 1, `缺少分批审计：${JSON.stringify(r.batches)}`);
  assert(r.batches.every((b) => b.size <= 4), `单批问题数超过默认 4：${JSON.stringify(r.batches)}`);
});

console.log('\n[6] 审校与一次性修复');
await test('审校提示词不再只列 5 条，修复覆盖全部问题', async () => {
  const p = makeProject('审校提示测试');
  const review = P.reviewMessages({
    project: p, chapter: { n: 5, outline: {} }, text: '测试正文',
    bibleBlock: '', characterBlock: '', templateBlock: '', deterministic: [],
  })[1].content;
  assert(review.includes('列出所有 high/medium'), '审校提示没有要求全量问题');
  assert(!review.includes('最多 5 条'), '审校仍保留 5 条上限');
  const repair = P.repairMessages({
    project: p, chapter: {}, text: '测试正文',
    issues: [{ quote: '测试正文', why: '测试', fix: '测试' }], flags: [],
    bibleBlock: '', characterBlock: '', templateBlock: '',
  })[1].content;
  assert(repair.includes('覆盖全部问题'), '修复提示没有要求覆盖全部');
  assert(repair.includes('"plan"'), '修复提示缺全局修复计划');
});

await test('回滚只在确定性告警/high 问题增加或明显变差时发生', async () => {
  const same = A.shouldRevertRepair({ before: 3.7, after: 3.7, fixed: 2, flagBefore: 1, flagAfter: 1, highBefore: 1, highAfter: 1 });
  assert(same.revert === false, '分数持平但有问题修复，不应回滚');
  const dropButFixed = A.shouldRevertRepair({ before: 3.7, after: 3.2, fixed: 1, flagBefore: 1, flagAfter: 1, highBefore: 1, highAfter: 1 });
  assert(dropButFixed.revert === false, '有修复证据时轻微掉分不应回滚');
  const flagRegression = A.shouldRevertRepair({ before: 3.7, after: 3.7, fixed: 1, flagBefore: 1, flagAfter: 2, highBefore: 1, highAfter: 1 });
  assert(flagRegression.revert === true, '确定性告警增加应回滚');
  const highRegression = A.shouldRevertRepair({ before: 3.7, after: 3.9, fixed: 1, flagBefore: 1, flagAfter: 1, highBefore: 1, highAfter: 2 });
  assert(highRegression.revert === true, 'high 问题增加应回滚');
  const dropNoFix = A.shouldRevertRepair({ before: 3.7, after: 3.2, fixed: 0, flagBefore: 1, flagAfter: 1, highBefore: 1, highAfter: 1 });
  assert(dropNoFix.revert === true, '没有修复证据且明显掉分应回滚');
});

console.log('\n[7] 命名基因库');
await test('种子迁移 + 打散采样', async () => {
  const seed = N.ensureNamingSeed();
  assert(seed.total >= 120, `种子总数=${seed.total}`);
  const pool = N.listNamingItems().filter((x) => (x.affinity?.genres || []).includes('xuanhuan'));
  const sample = N.sampleNamingCards({ genre: 'xuanhuan', platform: 'qidian', count: 5 });
  assert(sample.length === 5, `采样数=${sample.length}`);
  assert(new Set(sample.map((x) => x.id)).size === 5, '采样出现重复卡');
  if (pool.length >= 5) {
    assert(sample.every((x) => (x.affinity?.genres || []).includes('xuanhuan')),
      `同题材基因够用时仍混入跨题材：${sample.map((x) => `${x.id}:${(x.affinity?.genres || []).join('/')}`).join(',')}`);
  } else {
    assert(sample.some((x) => (x.affinity?.genres || []).includes('xuanhuan')), '题材优先采样没有同题材卡');
  }
  const stats = N.namingStats();
  assert(stats.total <= 500, `超过上限：${stats.total}`);
});

await test('跨题材闸门：末世/宫斗卡不能冒充玄幻', async () => {
  const scifi = N.genreConflict({ title: '当铺不收活人，收影子', tags: ['末世', '当铺', '自我残影'] }, 'xuanhuan');
  assert(scifi && scifi.genre === 'scifi', `末世未拦截：${JSON.stringify(scifi)}`);
  const palace = N.genreConflict({ title: '内库账本记着我的空白', tags: ['内库账本', '抹痕'] }, 'xuanhuan');
  assert(palace && palace.genre === 'palace', `宫斗/内库未拦截：${JSON.stringify(palace)}`);
  assert(!N.genreConflict({ title: '三更账本第七页', tags: ['玄幻', '账本', '旧事'] }, 'xuanhuan'), '正常玄幻被误杀');
  assert(!N.genreConflict({ title: '末世当铺', tags: ['末世', '当铺'] }, 'scifi'), '同题材被误杀');
});

await test('书名可读性：16 字上限、单逗号、拒绝嵌套从句', async () => {
  assert(N.titleReadable('当铺不收活人，收影子'), '正常短书名被误杀');
  assert(N.titleReadable('被退婚当天，我捡到了魔尊的崽'), '正常双句被误杀');
  assert(!N.titleReadable('我替人补全天穹传授，每补一枚被除名账勾一笔寿'), '20+ 字设定堆叠未拦截');
  assert(!N.titleReadable('我替你抹掉他恨你那年'), '嵌套时间从句未拦截');
  assert(!N.titleReadable('我靠A，又靠B，还靠C'), '多个逗号未拦截');
});

await test('命名提示词带入视角与题材约束', async () => {
  const content = P.namingInstantMessages({
    genre: 'xuanhuan', platform: 'qidian', pov: 'first', style: ['cold'],
    seeds: [{ id: 's1', theme: '剑温只认一个人', shape: '把代价写进书名', motifs: ['剑'], conflict: '每用一次就少一境', tone: '冷峻' }],
  })[1].content;
  assert(content.includes('视角=first'), '提示词缺视角');
  assert(content.includes('第一人称'), '提示词缺第一人称约束');
  assert(content.includes('题材=玄幻'), '提示词缺题材约束');
});

await test('短剧档提示词带长书名与钩子约束', async () => {
  const content = P.namingInstantMessages({
    genre: 'xuanhuan', platform: 'fanqie', pov: 'first', style: ['fast'],
    titleStyle: 'shortdrama',
    seeds: [{ id: 's1', theme: '刚当上掌门就被退婚', shape: '身份反差', motifs: ['掌门'], conflict: '退婚对象是魔尊', tone: '短剧' }],
    count: 3,
  })[1].content;
  assert(content.includes('10–16 字'), '短剧档缺长度约束');
  assert(content.includes('被X后，我Y') && content.includes('开局X，我Y'), '短剧档缺句式骨架');
  assert(content.includes('无厘头'), '短剧档缺无厘头/搞怪语气');
  assert(content.includes('3 秒内能复述') && content.includes('禁止嵌套从句'), '短剧档缺可读性约束');
  assert(content.includes('最多一个逗号或冒号'), '短剧档缺标点约束');
});

await test('抽题提示词只给碎片和组合配方，不给完整旧主题', async () => {
  const content = P.namingInstantMessages({
    genre: 'xuanhuan', platform: 'fanqie', pov: 'first', style: ['fast'],
    titleStyle: 'shortdrama', mode: 'full', count: 3,
    seeds: [
      { id: 's1', shape: '身份反差', motifs: ['掌门', '退婚书'], tone: '短剧' },
      { id: 's2', shape: '数字钩子', motifs: ['三百年', '剑冢'], tone: '反讽' },
      { id: 's3', shape: '关系错位', motifs: ['魔尊', '崽'], tone: '甜爽' },
    ],
    recipes: [{
      index: 1,
      parts: [{ seedId: 's1', use: '意象' }, { seedId: 's2', use: '命名骨架' }, { seedId: 's3', use: '语气' }],
    }],
  })[1].content;
  assert(content.includes('碎片组合'), '提示词没有声明碎片组合');
  assert(!content.includes('主题种子'), '提示词仍在传完整主题种子');
  assert(content.includes('候选1：意象=s1 + 命名骨架=s2 + 语气=s3'), '提示词缺组合配方');
  assert(content.includes('至少使用 3 张不同卡'), '提示词缺跨卡组合约束');
});


await test('近重复候选被拦住', async () => {
  const before = N.namingStats().total;
  const r = N.addNamingItems([{
    theme: '当铺不收昨天', shape: '短书名', conflict: '记忆可以典当，穷人先卖哪一段',
    motifs: ['记忆', '当铺'], examples: [{ title: '当铺不收昨天', premise: '一个能典当记忆的当铺，掌柜每晚只做三笔生意。' }],
    source: 'llm', kind: 'gene',
  }]);
  assert(r.added.length === 0, `近重复被写入：${JSON.stringify(r.added.map((x) => x.examples?.[0]?.title))}`);
  assert(N.namingStats().total === before, '重复写入改变了库大小');
});

await test('Mock 生成 3 候选 + 趋势入库', async () => {
  store.saveConfig({ provider: 'mock' });
  const r = await N.generateNamingCandidates({ genre: 'xuanhuan', platform: 'qidian', count: 3 });
  assert(r.candidates.length === 3, `候选数=${r.candidates.length}`);
  assert(r.candidates.every((c) => c.title && c.premise), '候选缺书名/设定');
  const t = await N.extractTrendGenes({
    text: '起点 玄幻热榜\n1. 当铺不收昨天 | 记忆 当铺 | 9.1\n2. 剑温不认主 | 剑 名册 | 8.9\n3. 名册之外 | 身份 规则 | 8.7',
    label: '回归测试榜',
  });
  assert(t.added >= 1, `趋势未入库：added=${t.added}, skipped=${t.skipped}`);
  assert(t.total <= 500, `趋势后超上限：${t.total}`);
});

await test('短剧档候选书名落在 10–16 字且不截断', async () => {
  const r = await N.generateNamingCandidates({ genre: 'xuanhuan', platform: 'fanqie', count: 3, titleStyle: 'shortdrama' });
  assert(r.candidates.length === 3, `候选数=${r.candidates.length}`);
  for (const c of r.candidates) {
    assert(c.title.length >= 10 && c.title.length <= 16, `短剧书名长度=${c.title.length}：${c.title}`);
    assert(!/^[《「『"“]|[\u300b」』"”]$/.test(c.title), `书名残留引号：${c.title}`);
  }
  assert(r.candidates.some((c) => /我|你/.test(c.title)), '短剧候选缺少第一/第二人称钩子');
});

await test('混合档同时给出长短书名', async () => {
  const r = await N.generateNamingCandidates({ genre: 'xuanhuan', platform: 'qidian', count: 3, titleStyle: 'hybrid' });
  const lens = r.candidates.map((c) => c.title.length);
  assert(lens.some((n) => n >= 10), `混合档缺长书名：${lens.join('/')}`);
  assert(lens.some((n) => n <= 9), `混合档缺古典短书名：${lens.join('/')}`);
});

await test('旧主题池抽取时过滤跨题材卡', async () => {
  store.db.prepare('DELETE FROM naming_themes').run();
  const now = new Date().toISOString();
  const bad = {
    id: 'nt_bad_genre', title: '当铺不收活人，收影子',
    theme: '末世里我在旧当铺收逃命者的自我残影换物资，每收一单破钟多走一格。',
    premise: '末世当铺收影子换物资。', genre: 'xuanhuan', platform: 'fanqie',
    titleStyle: 'hybrid', tags: ['末世', '当铺', '自我残影'], status: 'fresh',
    score: 0.66, createdAt: now, lastUsedAt: '',
  };
  store.db.prepare(`INSERT INTO naming_themes (id, genre, platform, title_style, status, score, created_at, last_used_at, data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    bad.id, bad.genre, bad.platform, bad.titleStyle, bad.status, bad.score, bad.createdAt, '', JSON.stringify(bad),
  );
  const picked = N.pickThemeCards({ genre: 'xuanhuan', count: 3 });
  assert(!picked.some((c) => c.id === bad.id), '跨题材旧卡仍被抽出');
});

await test('主题池：生成后入库，下一批优先抽未用主题且不重复', async () => {
  store.saveConfig({ provider: 'mock' });
  store.db.prepare('DELETE FROM naming_themes').run();
  store.db.prepare("DELETE FROM naming_patterns WHERE source = 'llm'").run();
  const first = await N.generateNamingCandidates({ genre: 'xuanhuan', platform: 'fanqie', count: 3, titleStyle: 'shortdrama' });
  assert(first.candidates.length === 3, `首批候选数=${first.candidates.length}`);
  assert((first.library?.themes?.total || 0) >= 5, `首批生成后主题池=${first.library?.themes?.total}`);
  const recent = first.candidates.map((c) => ({ theme: c.theme, title: c.title, premise: c.premise }));
  const second = await N.generateNamingCandidates({ genre: 'xuanhuan', platform: 'fanqie', count: 3, titleStyle: 'shortdrama', recent });
  assert(second.candidates.length === 3, `第二批候选数=${second.candidates.length}`);
  const firstTitles = new Set(first.candidates.map((c) => c.title));
  const firstThemes = new Set(first.candidates.map((c) => c.theme));
  assert(second.candidates.every((c) => !firstTitles.has(c.title)), '第二批复用了第一批书名');
  assert(second.candidates.every((c) => !firstThemes.has(c.theme)), '第二批复用了第一批主题');
  assert(second.candidates.every((c) => c.title.length >= 10 && c.title.length <= 24), '第二批短剧书名越界');
});


await test('平台模型拉取：识别免费、参考价与每 token 换算', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      data: [
        { id: 'zero-model', name: 'Zero Model', cost: { text: { input: { price: 0 }, output: { price: 0 } } }, limit: { context: 128000 } },
        { id: 'paid-model', name: 'Paid Model', cost: { text: { input: { price: 0.15 }, output: { price: 0.6 } } } },
        { id: 'openrouter/paid', name: 'OpenRouter Paid', pricing: { prompt: '0.000002', completion: '0.000008' } },
        { id: 'stealth/glyph-cluster:free', name: 'Glyph Cluster' },
        { id: 'flag-free', name: 'Flag Free', free: true },
      ],
    }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = server.address().port;
    const r = await ModelMod.fetchProviderModels({ baseUrl: `http://127.0.0.1:${port}/v1` });
    const byId = Object.fromEntries(r.models.map((m) => [m.id, m]));
    assert(r.count === 5, `模型数=${r.count}`);
    assert(byId['zero-model'].free === true && byId['zero-model'].freeSource === 'price', '零价模型未标免费');
    assert(byId['zero-model'].contextLength === 128000, '上下文长度丢失');
    assert(byId['paid-model'].free !== true, '收费模型被误标免费');
    assert(byId['paid-model'].pricing.inputPerM === 0.15 && byId['paid-model'].pricing.outputPerM === 0.6, '每百万价格解析错误');
    assert(byId['openrouter/paid'].pricing.inputPerM === 2 && byId['openrouter/paid'].pricing.outputPerM === 8, `每 token 换算错误：${JSON.stringify(byId['openrouter/paid'].pricing)}`);
    assert(byId['stealth/glyph-cluster:free'].free === true && byId['stealth/glyph-cluster:free'].freeSource === 'name', ':free 模型未识别');
    assert(byId['flag-free'].free === true && byId['flag-free'].freeSource === 'flag', 'free 标志未识别');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

await test('模型目录持久化保留免费标记与价格', async () => {
  store.saveConfig({
    provider: 'mock',
    connections: [{
      id: 'conn_free_test', name: '免费测试接入', provider: 'mock', baseUrl: 'http://127.0.0.1:9999/v1',
      modelCatalog: [
        { id: 'zero-model', label: 'Zero Model', free: true, freeSource: 'price', pricing: { inputPerM: 0, outputPerM: 0, currency: 'USD' } },
        { id: 'paid-model', label: 'Paid Model', pricing: { inputPerM: 0.15, outputPerM: 0.6, currency: 'USD' } },
      ],
      enabledModels: ['zero-model', 'paid-model'],
    }],
    activeConnectionId: 'conn_free_test',
  });
  const conn = (store.getConfig().connections || []).find((c) => c.id === 'conn_free_test');
  assert(conn, '接入未保存');
  const zero = conn.modelCatalog.find((m) => m.id === 'zero-model');
  const paid = conn.modelCatalog.find((m) => m.id === 'paid-model');
  assert(zero?.free === true && zero?.freeSource === 'price', '免费标记未持久化');
  assert(zero?.pricing?.inputPerM === 0 && zero?.pricing?.outputPerM === 0, '零价未持久化');
  assert(paid?.pricing?.inputPerM === 0.15 && paid?.pricing?.outputPerM === 0.6, '价格未持久化');
});

await test('审校规范：默认 16 条、项目覆盖/删除/新增、只存差异', async () => {
  const R = await importFile('server/rules.mjs');
  assert(R.DEFAULT_REVIEW_RULES.length === 16, `默认规则数=${R.DEFAULT_REVIEW_RULES.length}`);
  assert(R.deterministicRules(R.DEFAULT_REVIEW_RULES).length === 10, '确定性规则数不对');
  assert(R.semanticRules(R.DEFAULT_REVIEW_RULES).length === 6, '语义规则数不对');
  const proj = {
    reviewRules: {
      items: [{ id: 'ai_tone', severity: 'medium' }, { id: 'custom_dlg', name: '对话占比', mode: 'semantic', severity: 'high', scope: 'chapter', criteria: '对话占比低于 20%' }],
      removed: ['title_format'],
    },
  };
  const rules = R.resolveReviewRules(proj);
  assert(rules.length === 16, `合并后规则数=${rules.length}`);
  assert(rules.find((r) => r.id === 'ai_tone').severity === 'medium', '项目覆盖没生效');
  assert(!rules.find((r) => r.id === 'title_format'), '删除没生效');
  const custom = rules.find((r) => r.id === 'custom_dlg');
  assert(custom && custom.system === false, '自定义规则没保留');
  const compact = R.compactReviewRules(rules);
  assert(compact.removed.includes('title_format'), 'compact 没记录删除');
  assert(!compact.items.some((x) => x.id === 'ledger'), 'compact 存了与默认相同的规则');
});

await test('审校规范：确定性判定按命中严重度决定阻断', async () => {
  const R = await importFile('server/rules.mjs');
  const rules = R.DEFAULT_REVIEW_RULES;
  const low = R.evaluateDeterministicRules({ rules, flags: [{ type: 'ending_repeat', severity: 'low', detail: '章末重复' }] });
  assert(low.failed.length === 1 && low.failed[0].id === 'ending_shape', `低危规则映射不对：${JSON.stringify(low.failed)}`);
  assert(low.failed[0].blocking === false, '低危不应阻断');
  const high = R.evaluateDeterministicRules({ rules, flags: [{ type: 'must_regex', severity: 'high', detail: '未命中契约' }] });
  assert(high.failed.length === 1 && high.failed[0].blocking === true, '高危必须阻断');
});

await test('全书文体统计：句式模式/重复句/章末形态/标题', async () => {
  const S = await importFile('server/stylestat.mjs');
  const chapters = [
    '夜里他醒了，屋里没有人，只有灯在响。心头一紧，沉默了。',
    '夜里他醒了，屋里没有人，只有灯在响。心头一紧，没有说话。',
    '他仿佛看见光，仿佛听见雨。她嘴角勾起。',
    '他仿佛听见雨，仿佛看见光。她嘴角勾起。',
    '不是风，而是刀。他心想，仿佛有人在门外站着。',
  ];
  const stats = S.computeStyleStats({ chapters, titles: ['第1章 起', '第二章 承', '第3章 转', '夜里有人敲门', '第5章 尾'] });  assert(stats, '5 章应能统计');
  assert(stats.chapters === 5, `章数=${stats.chapters}`);
  assert(stats.patterns.length > 0, '没有句式模式');
  assert(stats.repeatedSentences.length > 0, '没有跨章重复句');
  assert(stats.titleFormats.mixed === true, '标题混用没识别');
  assert(S.computeStyleStats({ chapters: chapters.slice(0, 4) }) === null, '不足 5 章应返回 null');
  assert(S.styleStatsBlock(stats).includes('全书文体统计'), '提示词块缺失');
});

await test('单章文体偏离：句式明显高于全书章均应报出', async () => {
  const S = await importFile('server/stylestat.mjs');
  const base = Array.from({ length: 6 }, () => '他走进屋子，坐下，仿佛屋里没有人，就点上了灯。');
  const stats = S.computeStyleStats({ chapters: base });
  const spike = '他仿佛看见光，仿佛听见雨，仿佛有人叫他，仿佛世界停了。';
  const issues = S.styleDeviations(stats, spike);
  assert(issues.some((x) => x.type === 'pattern_spike'), `偏离未报出：${JSON.stringify(issues)}`);
});

await test('审校 verdict：通过 / 定点修 / 整章重写', async () => {
  const V = await importFile('server/verdict.mjs');
  const settings = { autoLoopAcceptScore: 3.6, autoLoopRewriteBelow: 2.8 };
  const ok = V.decideVerdict({
    review: { composite: 3.9, issues: [], ruleAudit: { failed: [] } }, flags: [], settings,
  });
  assert(ok.verdict === 'accept', `高分应通过：${ok.verdict}`);
  const polish = V.decideVerdict({
    review: { composite: 3.3, issues: [{ severity: 'medium', quote: '原文', quoteVerified: true }], ruleAudit: { failed: [{ id: 'ai_tone', name: 'AI 味', blocking: false }] } },
    flags: [], settings,
  });
  assert(polish.verdict === 'polish', `中等分应定点修：${polish.verdict}`);
  const rewrite = V.decideVerdict({
    review: { composite: 2.4, issues: [], ruleAudit: { failed: [{ id: 'setting', name: '设定错误', blocking: true }] } },
    flags: [], settings,
  });
  assert(rewrite.verdict === 'rewrite', `结构硬伤应重写：${rewrite.verdict}`);
  const lowScore = V.decideVerdict({ review: { composite: 2.2, issues: [] }, flags: [], settings });
  assert(lowScore.verdict === 'rewrite', '低分应重写');
  // 低分判定要留容差：维度是 0–5 整数，加权步进只有 0.1–0.3，
  // 2.7 vs 2.8 是量化噪声，不该触发整章重写（真实实测就这么被触发过）。
  const nearLine = V.decideVerdict({ review: { composite: 2.7, issues: [] }, flags: [], settings });
  assert(nearLine.verdict !== 'rewrite', `2.7 距 2.8 只差 0.1，不该重写：${nearLine.verdict}`);
  const clearlyLow = V.decideVerdict({ review: { composite: 2.5, issues: [] }, flags: [], settings });
  assert(clearlyLow.verdict === 'rewrite', `2.5 明显低于重写线应重写：${clearlyLow.verdict}`);

  // high 多但全部可在原文唯一定位 → 第 1 轮先定点修，不整章重写
  // （真实实测：4 条 high 全可定点修，整章重写后反而 3.4/4high → 3.1/8high）
  const locatableHigh = Array.from({ length: 4 }, (_, i) => ({
    severity: 'high', quote: `原句${i}`, quoteVerified: true, quoteUnique: true,
  }));
  const tryPolish = V.decideVerdict({
    review: { composite: 3.4, issues: locatableHigh, ruleAudit: { failed: [] } },
    flags: [], settings, rounds: 0,
  });
  assert(tryPolish.verdict === 'polish', `可全部定位的 high 应先定点修：${tryPolish.verdict} / ${tryPolish.reasons.join('；')}`);
  assert(/可.*定位/.test(tryPolish.reasons.join('')), `原因应说明可定位：${tryPolish.reasons.join('；')}`);
  // rounds 从 1 开始计数（autoLoopChapter 传的是 round）。第 1 轮也必须触发；
  // 曾经写成 rounds < 1，真实闭环永远不生效，回归用 0 也测不出来。
  const firstRound = V.decideVerdict({
    review: { composite: 3.4, issues: locatableHigh, ruleAudit: { failed: [] } },
    flags: [], settings, rounds: 1,
  });
  assert(firstRound.verdict === 'polish', `第 1 轮（rounds=1）也应先定点修：${firstRound.verdict} / ${firstRound.reasons.join('；')}`);
  // 已经修过一轮还没解决 → 转整章重写（第 2 轮 rounds=2）
  const secondRound = V.decideVerdict({
    review: { composite: 3.4, issues: locatableHigh, ruleAudit: { failed: [] } },
    flags: [], settings, rounds: 2,
  });
  assert(secondRound.verdict === 'rewrite', `第 2 轮仍 4 条 high 应重写：${secondRound.verdict}`);
  // 引文在原文里不存在的 high 是审校编造：既不定点修也不据此重写，
  // 只留提示（真实实测 5 条 high 里 2 条引文根本搜不到）。
  const invented = V.decideVerdict({
    review: {
      composite: 3.4,
      issues: [...locatableHigh.slice(0, 2), { severity: 'high', quote: '找不到的句子', quoteVerified: false }],
      ruleAudit: { failed: [] },
    },
    flags: [], settings, rounds: 0,
  });
  assert(invented.verdict === 'polish', `编造引文的 high 不该触发重写：${invented.verdict}`);
  assert(invented.inventedHighs === 1, `应识别出 1 条编造 high：${invented.inventedHighs}`);
  assert(/编造/.test(invented.reasons.join('')), `原因应说明编造：${invented.reasons.join('；')}`);
  // 但可核验的 high 仍有 3 条以上时，照样按条数重写（第 2 轮之后）
  const manySolid = V.decideVerdict({
    review: { composite: 3.4, issues: locatableHigh, ruleAudit: { failed: [] } },
    flags: [], settings, rounds: 2,
  });
  assert(manySolid.verdict === 'rewrite', `可核验 high 达 4 条且非首轮应重写：${manySolid.verdict}`);
  // 结构性规则未过 → 无论能不能定位都重写
  const structuralWins = V.decideVerdict({
    review: { composite: 3.4, issues: locatableHigh, ruleAudit: { failed: [{ id: 'setting', name: '设定错误', blocking: true }] } },
    flags: [], settings, rounds: 0,
  });
  assert(structuralWins.verdict === 'rewrite', `结构性问题应压过定点修复：${structuralWins.verdict}`);
  // 可以用开关关掉这条策略
  const disabled = V.decideVerdict({
    review: { composite: 3.4, issues: locatableHigh, ruleAudit: { failed: [] } },
    flags: [], settings: { ...settings, autoLoopPreferPolish: false }, rounds: 0,
  });
  assert(disabled.verdict === 'rewrite', `关闭策略后应重写：${disabled.verdict}`);
});

await test('自动闭环停止条件：轮次上限 / 预算 / 连续无改善', async () => {
  const V = await importFile('server/verdict.mjs');
  assert(V.shouldStopLoop({ history: [1, 2, 3].map(() => ({ highCount: 2, blocking: ['x'] })), maxRounds: 3 }).stop, '达到轮次应停');
  assert(V.shouldStopLoop({ history: [{ highCount: 1 }], cost: 5, maxCost: 3 }).stop, '超预算应停');
  const plateau = V.shouldStopLoop({
    history: [{ highCount: 2, blocking: [] }, { highCount: 2, blocking: [] }], maxRounds: 3,
  });
  assert(plateau.stop && /未改善/.test(plateau.reason), `连续无改善应停：${plateau.reason}`);
  const improving = V.shouldStopLoop({
    history: [{ highCount: 4, blocking: ['a'] }, { highCount: 1, blocking: [] }], maxRounds: 3,
  });
  assert(!improving.stop, '有改善不应停');
});

await test('未知网关默认不传 reasoning_effort，且 JSON 能正常返回', async () => {
  const httpMod = await import('node:http');
  let sawEffort = false;
  let sawResponseFormat = false;
  const srv = httpMod.createServer((req, res) => {
    res.setHeader('Connection', 'close');
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      if (body.reasoning_effort) sawEffort = true;
      if (body.response_format) sawResponseFormat = true;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 5, completion_tokens: 5 },
      }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const port = srv.address().port;
    const base = `http://127.0.0.1:${port}/v1`;
    store.saveConfig({
      provider: 'openai', baseUrl: base, apiKey: 'sk-test-x-1234567890',
      models: { writer: 'reason-model', outliner: 'reason-model', critic: 'reason-model', adversary: 'reason-model', chronicler: 'reason-model', utility: 'reason-model', theme: 'reason-model' },
      defaultModel: 'reason-model',
    });
    const { chatJSON } = await importFile('server/llm.mjs');
    const first = await chatJSON({ messages: [{ role: 'user', content: 'x' }], role: 'utility', task: 'x', json: true, maxTokens: 200 });
    const second = await chatJSON({ messages: [{ role: 'user', content: 'x' }], role: 'utility', task: 'x', json: true, maxTokens: 200 });
    assert(!!first.data && !!second.data, '两次都应成功');
    assert(!sawEffort, '未知网关不应默认传 reasoning_effort');
    assert(sawResponseFormat, '支持 JSON 模式的网关应带 response_format');
  } finally {
    srv.closeAllConnections?.();
    await new Promise((r) => srv.close(() => r()));
    // Windows 上 libuv 在 socket 尚未完全释放时立刻 exit 会触发断言，留一点回收时间
    await new Promise((r) => setTimeout(r, 250));
    store.saveConfig({ provider: 'mock' });
  }
});

await test('平台能力表：按 baseUrl 识别并给出降级计划', async () => {
  const L = await importFile('server/platforms-llm.mjs');
  const oc = L.detectPlatform({ baseUrl: 'https://opencode.ai/zen/go/v1', model: 'kimi-k3' });
  assert(oc.id === 'opencode' && oc.headers['x-opencode-session'], 'OpenCode 识别/必需头缺失');
  assert(oc.capabilities.reasoningEffort === true, 'OpenCode 应支持 reasoning_effort');
  const cc = L.detectPlatform({ baseUrl: 'https://api.commandcode.ai/provider/v1', model: 'deepseek/deepseek-v4.1-flash' });
  assert(cc.id === 'commandcode' && cc.capabilities.reasoningEffort === false, 'CommandCode 不应传 reasoning_effort');
  assert(cc.hints.reasoningBurnsBudget === true, 'CommandCode 应标记推理占预算');
  const plan = L.planRequest({ baseUrl: cc.id === 'commandcode' ? 'https://api.commandcode.ai/provider/v1' : '', model: 'x', json: true, maxTokens: 4000 });
  assert(plan.maxTokens >= 7000, `结构化任务应加预算：${plan.maxTokens}`);
  assert(plan.useReasoningEffort === false, 'CommandCode 计划里不应开 reasoning');
  const ollama = L.detectPlatform({ baseUrl: 'http://127.0.0.1:11434/v1' });
  assert(ollama.capabilities.jsonMode === false && ollama.hints.preferNonStreamForJson, 'Ollama 应降级 JSON 模式');
  const unknown = L.detectPlatform({ baseUrl: 'https://some-gateway.example/v1' });
  assert(unknown.id === 'unknown' && unknown.capabilities.reasoningEffort === false, '未知网关应最保守');
  assert(L.platformCompatSummary({ baseUrl: 'https://api.deepseek.com/v1' }).includes('DeepSeek'), '摘要缺平台名');
});

await test('闭环保护：最后一版更差时回滚到最好版本', async () => {
  // 直接验证比较函数语义（best 优先：坏项少 → 分高 → 字数接近目标）
  const A = await importFile('server/agents.mjs');
  assert(typeof A.autoLoopChapter === 'function', 'autoLoopChapter 未导出');
  const src = fs.readFileSync(path.join(ROOT, 'server/agents.mjs'), 'utf8');
  assert(src.includes('已回滚到第'), '缺少回滚实现');
  assert(src.includes('restored'), '结果里没有 restored 标记');
  // 回滚不能删版本历史：曾经 `versions = best.versions` 把差的重写稿整段抹掉，
  // 用户无法对比"哪里变差了"。现在必须追加 source=rollback 的新版本。
  assert(!/finalCh\.versions = best\.versions/.test(src), '回滚仍在直接替换版本数组（会丢历史）');
  assert(src.includes("source: 'rollback'"), '回滚版本缺少 rollback 来源标记');
  assert(src.includes('重写稿保留在版本历史'), '回滚提示未说明保留历史');
});

await test('重写大纲必须过生成期校验，不过就退回原大纲', async () => {
  const A = await importFile('server/agents.mjs');
  const src = fs.readFileSync(path.join(ROOT, 'server/agents.mjs'), 'utf8');
  const fn = src.slice(src.indexOf('export async function rewriteChapterFromScratch'));
  const body = fn.slice(0, fn.indexOf('export async function chronicleChapter'));
  assert(/outlineRuleErrors\(project, n\)/.test(body), '重写大纲未跑生成期校验');
  assert(/kept: true/.test(body), '校验失败时未标记退回原大纲');
  assert(/ch\.outline = originalOutline/.test(body), '校验失败时未恢复原大纲');
  assert(/outlineOutcome/.test(body), '缺少 outlineOutcome 结果字段');
  assert(typeof A.rewriteChapterFromScratch === 'function', 'rewriteChapterFromScratch 未导出');
});

await test('闭环复审失败时可复用当前正文的审校结果', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'server/agents.mjs'), 'utf8');
  const fn = src.slice(src.indexOf('export async function autoLoopChapter'));
  const body = fn.slice(0, fn.indexOf('export async function repairFromReview'));
  // 真实跑测踩过：修完复审 fetch failed，整章被判 unknown，明明已 4.8 分
  assert(/reusable/.test(body), '复审失败没有可复用判断');
  assert(/reAt >= curAt/.test(body), '复用判断未校验审校晚于当前版本');
  assert(/reviewed = \{ review: c\.review/.test(body), '未复用已有 review');
});

await test('定点修复分批：每批后跑确定性校验，改坏整批回退', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'server/agents.mjs'), 'utf8');
  assert(/function applyRepairPayload/.test(src), '缺少可复用的替换器');
  assert(/function deterministicBadness/.test(src), '缺少确定性坏度计算');
  const fn = src.slice(src.indexOf('export async function repairFromReview'));
  const body = fn.slice(0, fn.indexOf('export async function rewriteChapterFromScratch'));
  assert(/repairBatchSize/.test(body), '缺少分批大小配置');
  assert(/candBadness > baselineBadness/.test(body), '每批未做确定性回归判断');
  assert(/reverted: true/.test(body), '改坏时未标记整批回退');
  assert(/batches: batchAudit/.test(body), '结果里缺少分批审计');
});

await test('书名进指纹：改书名让圣经过期，旧指纹平滑升级', async () => {
  const p = makeProject('书名指纹');
  p.bible = { logline: '测试', protagonist: { name: '林砚' }, worldRules: [], cast: [] };
  p.bibleSourceHash = store.settingsFingerprint(p);
  assert(store.bibleSettingsStale(p) === false, '刚保存的圣经不应过期');
  // 改书名 → 圣经必须过期（书名是硬锚点，不能沿用旧圣经）
  p.title = '书名已改';
  assert(store.bibleSettingsStale(p) === true, '改书名后圣经未过期');
  // 旧算法（不含 title）的存量指纹要平滑升级，不能把所有老项目一次性判过期
  const q = makeProject('旧指纹兼容');
  q.bible = { logline: '测试', protagonist: { name: '林砚' }, worldRules: [], cast: [] };
  q.bibleSourceHash = store.legacySettingsFingerprint(q);
  assert(store.bibleSettingsStale(q) === false, '旧指纹未平滑升级');
});

await test('命名库实时搜索：书名优先、题材过滤、无命中给模糊兜底', async () => {
  const N = await importFile('server/naming.mjs');
  N.addNamingItems([
    {
      theme: '记忆典当', shape: '一座只收记忆的当铺', conflict: '赎回记忆的代价',
      motifs: ['死当票', '铜牌'], tags: ['悬疑'],
      examples: [{ title: '第七位递来他的签名', premise: '当铺只收记忆，第七位客人递来一张死当票。' }],
      source: 'llm', score: 0.8,
      affinity: { genres: ['mystery'], platforms: ['fanqie'] },
    },
    {
      theme: '末世超市', shape: '末日里的补给站', conflict: '物资与人心的取舍',
      motifs: ['罐头', '收音机'], tags: ['都市'],
      examples: [{ title: '我在末世开超市', premise: '末世第九年，超市还开着门。' }],
      source: 'llm', score: 0.6,
      affinity: { genres: ['urban'], platforms: ['fanqie'] },
    },
  ], { skipTrim: true });
  // 按书名命中，且书名权重最高
  const byTitle = N.searchNamingCards({ q: '第七位' });
  assert(byTitle.items.length >= 1, `书名搜索无结果：${JSON.stringify(byTitle)}`);
  assert(byTitle.items[0].examples?.[0]?.title?.includes('第七位'), '书名命中的不是第一条');
  assert(byTitle.items[0].match === '书名', `命中字段不是书名：${byTitle.items[0].match}`);
  // 按意象/主题命中
  assert(N.searchNamingCards({ q: '铜牌' }).items.length >= 1, '意象搜索无结果');
  // 题材过滤
  const urban = N.searchNamingCards({ q: '末世', genre: 'urban' });
  assert(urban.items.length >= 1 && urban.items.every((x) => (x.tags || []).includes('都市') || x.theme.includes('末世')), '题材过滤失效');
  // 无关键词 = 按质量分排序，不是空结果
  assert(N.searchNamingCards({ q: '' }).total >= 2, '空查询应返回全部');
  // 搜不到时不应抛错
  assert(N.searchNamingCards({ q: '完全不存在的词xyz' }).items.length === 0, '无关词不应命中');
});

await test('命名库质量闭环：反馈调整质量分并可沉底', async () => {
  const N = await importFile('server/naming.mjs');
  const card = N.addNamingItems([{
    theme: '反馈测试基因', shape: '一个用于反馈测试的骨架', conflict: '测试冲突',
    motifs: ['测试意象'], tags: ['悬疑'],
    examples: [{ title: '反馈测试书名', premise: '这是一条用于测试反馈闭环的设定。' }],
    source: 'llm', score: 0.6,
  }], { skipTrim: true });
  const id = (N.listNamingItems().find((x) => x.theme === '反馈测试基因') || {}).id;
  assert(id, '测试基因未入库');
  const before = Number(N.listNamingItems().find((x) => x.id === id).score);
  const good = N.feedbackNaming({ id, verdict: 'good' });
  assert(good.score > before, `合适应有正反馈：${before} → ${good.score}`);
  assert(good.feedback.good === 1, `反馈计数错：${JSON.stringify(good.feedback)}`);
  // 连续“不合适”应把分数压到 0 并夹紧，不会为负
  for (let i = 0; i < 20; i++) N.feedbackNaming({ id, verdict: 'bad' });
  const after = N.feedbackNaming({ id, verdict: 'bad' });
  assert(after.score === 0, `差评应沉底且不为负：${after.score}`);
  // 不存在的 id 要报错，不能静默成功
  let threw = false;
  try { N.feedbackNaming({ id: 'np_missing', verdict: 'good' }); } catch { threw = true; }
  assert(threw, '不存在的基因应报错');
});

await test('长书列表分批渲染：写作侧栏与大纲页都不一次铺完', async () => {
  const writeSrc = fs.readFileSync(path.join(ROOT, 'web/js/views/write.js'), 'utf8');
  assert(/const SIDE_PAGE = 80/.test(writeSrc), '写作侧栏缺少分页常量');
  assert(/data-side-more/.test(writeSrc), '写作侧栏缺少“显示更多”');
  assert(/pagedRows\(/.test(writeSrc), '写作侧栏未走分页函数');
  // 当前章必须在首批里，不能展开后还要翻半天
  assert(/c\.n <= S\.n/.test(writeSrc), '当前章未保证落在首批');
  const outlineSrc = fs.readFileSync(path.join(ROOT, 'web/js/views/outline.js'), 'utf8');
  assert(/outlineLimits/.test(outlineSrc), '大纲页缺少分批上限');
  assert(/data-vol-more/.test(outlineSrc), '大纲页缺少“显示更多”');
  assert(/containsCurrent \? curIdx \+ 1 : 0/.test(outlineSrc), '大纲页未保证渲染到当前章');
});

await test('建项目可覆盖项目级 settings（脚本/测试要用）', async () => {
  // 曾经 emptyProject 完全不合并 fields.settings，API 传 autoLoop:false 被静默忽略，
  // goldset 以为跑的是单轮审校，实际跑了完整闭环。
  const p = store.createProject({
    title: 'SETTINGS_OVERRIDE',
    premise: '测试设置覆盖',
    settings: { autoLoop: false, autoRepair: false, autoLoopRounds: 1 },
  });
  assert(p.settings.autoLoop === false, `autoLoop 未被覆盖：${p.settings.autoLoop}`);
  assert(p.settings.autoRepair === false, `autoRepair 未被覆盖：${p.settings.autoRepair}`);
  assert(p.settings.autoLoopRounds === 1, `autoLoopRounds 未被覆盖：${p.settings.autoLoopRounds}`);
  // 没传的开关仍取默认
  assert(p.settings.goldenThree === true, '未传的默认开关被误清');
  store.deleteProject(p.id);
});

await test('单次调用总预算：超时后不再无限重试', async () => {
  const L = await importFile('server/llm.mjs');
  assert(typeof L.chat === 'function', 'chat 未导出');
  const src = fs.readFileSync(path.join(ROOT, 'server/llm.mjs'), 'utf8');
  assert(src.includes('callTotalTimeoutMs'), '缺少总预算配置');
  assert(src.includes('budgetExceeded'), '缺少预算耗尽标记');
  assert(src.includes('remaining()'), '缺少剩余预算计算');
  // 正文预算必须与结构化预算分档：真实模型重写 2400 字在 360 秒内跑不完，会被掐断后暂停
  assert(src.includes('proseTotalTimeoutMs'), '缺少正文总预算配置');
  assert(src.includes('proseRequestTimeoutMs'), '缺少正文单次超时配置');
  assert(/PROSE_TASKS/.test(src), '缺少正文任务集合');
  const d = store.DEFAULT_CONFIG;
  assert((d.proseTotalTimeoutMs || 0) > (d.callTotalTimeoutMs || 0), '正文总预算应大于结构化预算');
  assert((d.proseRequestTimeoutMs || 0) > (d.requestTimeoutMs || 0), '正文单次超时应大于默认单次超时');
  // 长结构化任务（整章大纲 / 规则卡 / 审校）也要加时：120 秒装不下完整大纲 JSON
  assert(src.includes('LONG_STRUCTURED_TASKS'), '缺少长结构化任务集合');
  assert(src.includes('longRequestTimeoutMs'), '缺少长结构化任务超时配置');
  assert((d.longRequestTimeoutMs || 0) > (d.requestTimeoutMs || 0), '长结构化超时应大于默认单次超时');
  // 超时重试用尽后必须抛中文提示，不能被底部的 lastErr = e 覆盖成原始英文异常
  assert(/throw lastErr;\s*\n\s*\}\s*\n\s*\/\/ 兼容不同厂商/.test(src), '超时分支缺少直接抛错');
});

await test('规则卡严格模式：孤儿状态与缺操作升为 error', async () => {
  const p = makeProject('严格规则卡');
  // RULEBOOK 的 privacy 没有操作能改，worldRules 提到“读”但没有读操作
  p.bible.worldRules = ['读一次刻痕会变浅'];
  store.saveProject(p);
  const loose = rb.validateRulebook(p);
  const strict = rb.validateRulebook(p, { strict: true });
  assert(loose.ok, `宽松模式不应阻断：${loose.issues.map((x) => x.message).join(' / ')}`);
  assert(!strict.ok, '严格模式应阻断');
  const errs = strict.issues.filter((x) => x.level === 'error').map((x) => x.message).join(' / ');
  assert(/没有任何操作能改变它/.test(errs), `孤儿状态未报错：${errs}`);
  assert(/读.*没有对应操作定义/.test(errs), `缺操作未报错：${errs}`);
});

await test('mustAvoid 确定性命中：人名+动作、引号原句', async () => {
  const p = makeProject('mustAvoid 检查');
  const mem = store.getMemory(p.id);
  const chapter = {
    n: 1,
    outline: { mustAvoid: ['不写老周正面递票', '不出现「账上不留，人就轻」'] },
  };
  const text = '老周站在门外，把死当票递上来。他说：账上不留，人就轻。';
  const { flags } = runChecks({ project: p, chapter, text, memory: mem });
  const hits = flags.filter((f) => f.type === 'must_avoid');
  assert(hits.length >= 2, `mustAvoid 命中不足：${JSON.stringify(flags.map((f) => f.type))}`);
  assert(hits.some((f) => /老周/.test(f.detail)), '人名+动作未命中');
  assert(hits.some((f) => /账上不留/.test(f.detail)), '引号原句未命中');
});

await test('mustAvoid 不误伤：只提到人名、没有该动作', async () => {
  const p = makeProject('mustAvoid 不误伤');
  const mem = store.getMemory(p.id);
  const chapter = { n: 1, outline: { mustAvoid: ['不写老周正面递票'] } };
  const text = '林砚听说老周昨夜来过，但没见到人。';
  const { flags } = runChecks({ project: p, chapter, text, memory: mem });
  assert(!flags.some((f) => f.type === 'must_avoid'), `误报：${JSON.stringify(flags.filter((f) => f.type === 'must_avoid'))}`);
});

console.log(`\n结果：${passed} 通过，${failed} 失败`);
await test('物证账本：锁起的物件不能在大纲里被直接使用', async () => {
  const p = makeProject('物证账本');
  const mem = store.getMemory(p.id);
  mem.props = [{ id: 'prp1', name: '缺口刻刀', state: 'locked', place: '柜底铁盒', chapter: 1, knownBy: ['林砚'] }];
  store.saveMemory(p.id, mem);
  const bad = validateOutlineContinuity(p, {
    n: 2,
    outline: {
      purpose: '比对刻刀', newEvent: '拿出刻刀',
      beats: [{ pov: '林砚', place: '当铺', time: '夜', goal: '看刻刀', obstacle: '锁着', turn: '他把缺口刻刀放在柜面上比对', exit_hook: '门外有人' }],
      mustInclude: [],
    },
  }, { memory: store.getMemory(p.id) });
  assert(!bad.ok, '锁起的物证被直接使用应报错');
  assert(bad.issues.some((x) => /缺口刻刀/.test(x.message)), `未点名物证：${bad.issues.map((x) => x.message).join(' / ')}`);
  const ok = validateOutlineContinuity(p, {
    n: 2,
    outline: {
      purpose: '比对刻刀', newEvent: '取出刻刀',
      beats: [{ pov: '林砚', place: '当铺', time: '夜', goal: '看刻刀', obstacle: '锁着', turn: '他打开柜底铁盒取出缺口刻刀，放在柜面上比对', exit_hook: '门外有人' }],
      mustInclude: [],
    },
  }, { memory: store.getMemory(p.id) });
  assert(ok.ok, `写了取回过程仍被拦：${ok.issues.map((x) => x.message).join(' / ')}`);
});

await test('物证账本：编年史抽取后按章累积并带历史', async () => {
  const p = makeProject('物证累积');
  const mem0 = store.getMemory(p.id);
  mem0.props = [];
  store.saveMemory(p.id, mem0);
  const m1 = M.applyChronicle(store.getMemory(p.id), {
    propsAdd: [{ name: '死当票', state: 'taken', holder: '陆先生', note: '离柜作废' }],
  }, { n: 1, text: '', outline: {} });
  store.saveMemory(p.id, m1);
  const mem1 = store.getMemory(p.id);
  const applied = M.applyChronicle(mem1, {
    propsAdd: [{ name: '死当票', state: 'held', holder: '沈默', note: '从陆先生手里取回' }],
  }, { n: 2, text: '', outline: {} });
  store.saveMemory(p.id, applied);
  const mem2 = store.getMemory(p.id);
  const prop = mem2.props.find((x) => x.name === '死当票');
  assert(prop, '物证未入库');
  assert(prop.state === 'held' && prop.holder === '沈默', `状态未更新：${prop.state}/${prop.holder}`);
  assert((prop.history || []).length === 2, `历史条数=${(prop.history || []).length}`);
  assert(prop.chapter === 2, `章节=${prop.chapter}`);
  // 近重复名要合并：括号补充说明 / 空格标点差异不能变成两条账
  const merged = M.applyChronicle(store.getMemory(p.id), {
    propsAdd: [{ name: '死当票（“庚”字）', state: 'locked', place: '铁盒' }],
  }, { n: 3, text: '他把死当票锁进铁盒里。', outline: {} });
  const dup = merged.props.filter((x) => /死当票/.test(x.name));
  assert(dup.length === 1, `近重复名未合并：${dup.map((x) => x.name).join(' / ')}`);
  assert(dup[0].state === 'locked' && dup[0].place === '铁盒', `合并后状态未更新：${dup[0].state}/${dup[0].place}`);
  // 修饰词差异也要合并（真实模型给过「庚字十七死当票」与「庚字十七册外死当票」两条）
  const withModifier = M.applyChronicle(store.getMemory(p.id), {
    propsAdd: [{ name: '庚字十七死当票', state: 'held', holder: '沈砚' }],
  }, { n: 4, text: '', outline: {} });
  const withModifier2 = M.applyChronicle(withModifier, {
    propsAdd: [{ name: '庚字十七册外死当票', state: 'taken', holder: '来人' }],
  }, { n: 5, text: '', outline: {} });
  const mod = withModifier2.props.filter((x) => /庚字十七/.test(x.name));
  assert(mod.length === 1, `修饰词差异未合并：${mod.map((x) => x.name).join(' / ')}`);
  assert(mod[0].state === 'taken' && mod[0].holder === '来人', `合并后未取最新状态：${mod[0].state}/${mod[0].holder}`);
  // 不相干的物件不能被并入
  const unrelated = M.applyChronicle(withModifier2, {
    propsAdd: [{ name: '旧墨锭', state: 'held', holder: '沈砚' }],
  }, { n: 6, text: '', outline: {} });
  assert(unrelated.props.some((x) => x.name === '旧墨锭'), '不相干物件被误并');
});

await test('物证兜底抽取：锁定/遗失/损毁按器物词识别，非物件不误抽', async () => {
  const r = M.inferPropStatesFromText('他把缺口刻刀锁进柜底铁盒里。随后死当票丢了。阿七的算盘碎了。他把她的话记在心里。', 3);
  const names = r.map((x) => x.name);
  assert(names.includes('缺口刻刀'), `未抽到刻刀：${names}`);
  assert(r.find((x) => x.name === '缺口刻刀').state === 'locked', '刻刀状态应 locked');
  assert(r.find((x) => x.name === '缺口刻刀').place === '柜底铁盒', '地点缺失');
  assert(names.includes('死当票') && r.find((x) => x.name === '死当票').state === 'lost', '遗失未识别');
  assert(!names.includes('话'), `把“话”误抽成物证：${names}`);
});

await test('账本数字落地：状态词与变化后数值必须在同一句出现', async () => {
  const C = await importFile('server/checks.mjs');
  const p = makeProject('账本数字落地');
  const mk = (text) => C.runChecks({
    project: p,
    chapter: {
      n: 1, text: '',
      outline: {
        title: '第1章', purpose: '测试', beats: [],
        stateDelta: [{ key: 'credit', change: '-1' }],
        ruleAudit: { prior: { credit: 5 }, next: { credit: 4 } },
      },
    },
    text,
    memory: store.getMemory(p.id),
  }).flags;
  // 状态 + 数字同句 → 不报
  const ok = mk('林砚破了这一笔。行业信用降到四级，柜上没人再递话。');
  assert(!ok.some((f) => f.type === 'state_number_missing'), `正确落地被误报：${JSON.stringify(ok)}`);
  // 提了状态但数字没写 → 报 state_number_missing
  const bad = mk('林砚破了这一笔。行业信用又低了一截，柜上没人再递话。');
  assert(bad.some((f) => f.type === 'state_number_missing'), `数字缺失未报：${JSON.stringify(bad)}`);
  // 阿拉伯数字也算
  const digit = mk('林砚破了这一笔。行业信用降到 4 级。');
  assert(!digit.some((f) => f.type === 'state_number_missing'), `阿拉伯数字应算落地：${JSON.stringify(digit)}`);
  // 完全没提状态 → 仍然是 state_not_shown，不重复报数字缺失
  const missing = mk('林砚破了这一笔，柜上没人再递话。');
  assert(missing.some((f) => f.type === 'state_not_shown'), '未提状态应报 state_not_shown');
  assert(!missing.some((f) => f.type === 'state_number_missing'), '未提状态不该再报数字缺失');
});

await test('中文数字「两」识别为 2：两处/两笔也算数字落地', async () => {
  const C = await importFile('server/checks.mjs');
  const p = makeProject('两字数字');
  p.bible.rulebook.state = [...(p.bible.rulebook.state || []), {
    key: 'holeCount', label: '账面空洞总数', initial: '1', type: 'number', unit: '处',
  }];
  store.saveProject(p);
  const flags = C.runChecks({
    project: p,
    chapter: {
      n: 1, text: '',
      outline: {
        stateDelta: [{ key: 'holeCount', change: '1' }],
        ruleAudit: { prior: { holeCount: 1 }, next: { holeCount: 2 } },
      },
    },
    text: '柜底那本总账，账面空洞总数一栏从一处记成两处。',
    memory: store.getMemory(p.id),
  }).flags;
  assert(!flags.some((f) => f.type === 'state_number_missing'), `「两处」未被识别：${JSON.stringify(flags)}`);
});

await test('大纲字数锚定项目计划：模型乱写 3200 会被纠正', async () => {
  const P = await importFile('server/prompts.mjs');
  const src = fs.readFileSync(path.join(ROOT, 'server/agents.mjs'), 'utf8');
  const fn = src.slice(src.indexOf('function applyOutline'));
  const body = fn.slice(0, fn.indexOf('export async function generateOutline'));
  assert(/wordPlanAudit/.test(body), '缺少字数纠正审计');
  assert(/Math\.abs\(declared - planWords\) > planWords \* 0\.25/.test(body), '缺少偏差阈值判断');
  // 提示词要把计划字数写死，并禁止模型自行改数
  const msg = P.outlineMessages({
    project: { bible: { rulebook: { state: [] } }, lengthPlan: { wordsPerChapter: 1400 } },
    bibleBlock: '', volumeBlock: '', contextBlock: '', chapterN: 1,
    templateBlock: '',
  })[1].content;
  assert(/每章 1400 字/.test(msg), '大纲提示词未注入计划字数');
  assert(/"targetWords": 1400/.test(msg), '大纲 schema 示例未用计划字数');
  assert(/不得自行改成 3200/.test(msg), '缺少禁止改字数的约束');
  assert(/不能留空数组/.test(msg), '缺少账本必须声明的约束');
  assert(/第四张票起/.test(msg), '缺少配额序号一致性约束（第二张票不能写成第四笔）');
});

await test('超长压缩：超过 1.3 倍才压，压后必须守住契约与坏度', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'server/agents.mjs'), 'utf8');
  const fn = src.slice(src.indexOf('export async function writeChapter'));
  const body = fn.slice(0, fn.indexOf('const DRAFT_VARIATIONS'));
  // 只在明显超长时触发；开关可关
  assert(/words > target \* 1\.3/.test(body), '缺少超长阈值判断');
  assert(/compressOverlong !== false/.test(body), '缺少 compressOverlong 开关');
  assert(/task: 'compress'/.test(body), '缺少压缩任务');
  // 压后必须同时满足：字数落区间、硬伤不升、mustRegex 仍命中
  assert(/cw >= target \* 0\.75 && cw <= target \* 1\.15/.test(body), '缺少压后字数区间校验');
  assert(/afterBad <= beforeBad/.test(body), '缺少坏度回退保护');
  assert(/compressionBadness/.test(body), '压缩未使用专用坏度（会被 cast/rhythm 噪声误拒）');
  assert(/COMPRESSION_HARD_TYPES/.test(src) && /'length'/.test(src), '压缩坏度未包含 length 等硬类型');
  assert(/mustRegex/.test(body) && /contractOk/.test(body), '缺少硬契约保护');
  // 最多两轮；第一轮没压到位时，只要确实变短就带着“还差多少字”再压一轮（实测一轮只删 88 字）
  assert(/attempt <= 2/.test(body), '缺少压缩轮次上限');
  assert(/compressAudit/.test(body), '缺少压缩审计');
  assert(/forceHint/.test(body) && /还差 \$\{Math\.max\(1, cw - hi\)\} 字/.test(body), '缺少第二轮“还差多少字”的强制提示');
  assert(/cw >= baseWords\) break/.test(body), '缺少“没变短就停手”的保护');
  // 压缩任务要按正文类任务发（关推理、给足预算）
  const llm = fs.readFileSync(path.join(ROOT, 'server/llm.mjs'), 'utf8');
  assert(/PROSE_TASKS = new Set\(\[[^\]]*'compress'/.test(llm), 'compress 未归入正文类任务');
  assert(store.DEFAULT_CONFIG.proseTotalTimeoutMs > 0, '缺少正文预算');
  // 写前提示词要给硬约束：篇幅上限 + 账本数字同句
  const P = await importFile('server/prompts.mjs');
  const msg = P.writeMessages({
    project: { chapterN: 1, bible: { rulebook: { state: [] } } },
    bibleBlock: '', templateBlock: '', volumeBlock: '',
    outlineBlock: '', contextBlock: '', targetWords: 1400,
  })[1].content;
  assert(/超过目标 1\.3 倍会被系统自动压缩/.test(msg), '正文提示词缺少超长硬约束');
  assert(/状态名 \+ 变化后的数值/.test(msg), '正文提示词缺少账本数字同句要求');
  assert(/叙述视角是硬约束/.test(msg) && /第三人称限知/.test(msg), '正文提示词缺少视角硬约束');
  assert(/禁止用“我\/我们”作叙述者/.test(msg), '第三人称限知未禁止第一人称叙述');
  const cont = P.continueMessages({
    project: { chapterN: 1, pov: 'third-limited' },
    lastText: '上一句。', outlineBlock: '', contextBlock: '', templateBlock: '', targetWords: 600,
  })[1].content;
  assert(/保持本章叙述视角/.test(cont) && /禁止用“我\/我们”作叙述者/.test(cont), '续写提示词缺少视角硬约束');
});

/* ---------------- HTTP 层与 Mock 起名（全接口扫测补的回归） ---------------- */
const { spawn } = await import('node:child_process');

/** 另起一个干净的测试服务：独立数据目录/库/密钥，默认 Mock，不碰任何真实数据 */
async function startTestServer() {
  // 随机端口可能撞上本机别的服务（实测撞过 Project Hub：它的 /api/health 也回 200，导致导入返回 UNAUTHORIZED）
  // 所以：① 就绪判断必须认墨炉自己的 health 形状（ok+provider）；② 撞了换端口重试。
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const port = 4500 + Math.floor(Math.random() * 400);
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-forge-http-'));
    const child = spawn(process.execPath, ['server/index.mjs'], {
      cwd: ROOT,
      stdio: 'ignore',
      env: {
        ...process.env, PORT: String(port), NOVEL_DATA_DIR: dataDir,
        NOVEL_DB: path.join(dataDir, 'http.db'), NOVEL_SECRETS: path.join(dataDir, 'secrets.json'),
      },
    });
    const base = `http://127.0.0.1:${port}`;
    let ready = false;
    for (let i = 0; i < 60; i++) {
      if (child.exitCode !== null) break;
      try {
        const r = await fetch(`${base}/api/health`);
        const d = await r.json().catch(() => null);
        if (r.ok && d?.ok === true && typeof d.provider === 'string') { ready = true; break; }
      } catch {}
      await new Promise((r) => setTimeout(r, 250));
    }
    if (ready) return { child, base, dataDir };
    child.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
    lastErr = new Error(`测试服务 15 秒内没有就绪（端口 ${port}，可能被别的服务占用）`);
  }
  throw lastErr;
}
// 直接走 http.request：fetch 会把 `//` 这类路径规范化掉，测不到真实请求行
const rawRequest = (base, method, urlPath, body) => new Promise((resolve, reject) => {
  const u = new URL(base);
  const req = http.request({
    host: u.hostname, port: u.port, method, path: urlPath,
    headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {},
  }, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
  });
  req.on('error', reject);
  if (body) req.write(body);
  req.end();
});

await test('畸形请求路径不再打死服务进程', async () => {
  const srv = await startTestServer();
  try {
    const r = await rawRequest(srv.base, 'GET', '//');
    assert(r.status === 400, `GET // 应返回 400，实际 ${r.status}`);
    const bad = await rawRequest(srv.base, 'GET', '/%E0%A4%A');
    assert(bad.status === 400, `坏转义路径应 400，实际 ${bad.status}`);
    const h = await rawRequest(srv.base, 'GET', '/api/health');
    assert(h.status === 200, `之后服务应仍可用，实际 ${h.status}`);
  } finally { srv.child.kill(); try { fs.rmSync(srv.dataDir, { recursive: true, force: true }); } catch {} }
});

await test('大体积中文请求体跨块不乱码（导入与项目包往返）', async () => {
  const srv = await startTestServer();
  try {
    const unit = '夜雨落在当铺的青瓦上，掌柜把第三盏灯挑亮，柜台上多了一张没有署名的当票。';
    const texts = Array.from({ length: 10 }, (_, i) => unit.repeat(300).slice(0, 10100 + i * 37));
    const content = texts.map((t, i) => `第${i + 1}章 灯下${i + 1}\n\n${t}\n\n`).join('');
    assert(Buffer.byteLength(content) > 3 * 64 * 1024, '样本要跨过至少 3 个 64KB 边界');
    const readAll = async (pid) => Promise.all(texts.map((_, i) => fetch(`${srv.base}/api/projects/${pid}/chapters/${i + 1}`)
      .then((r) => r.json()).then((d) => d.chapter?.text)));
    const imp = JSON.parse((await rawRequest(srv.base, 'POST', '/api/import/text',
      JSON.stringify({ title: '大包测试', content, autoMemory: false }))).text);
    assert(imp.ok, `导入失败：${imp.error || ''}`);
    (await readAll(imp.project.id)).forEach((t, i) => assert(t === texts[i],
      `第${i + 1}章正文与原文不一致（乱码 ${(String(t).match(/\uFFFD/g) || []).length} 个）`));
    const bundle = JSON.parse((await rawRequest(srv.base, 'GET', `/api/export/bundle/${imp.project.id}`)).text);
    const imp2 = JSON.parse((await rawRequest(srv.base, 'POST', '/api/import/bundle', JSON.stringify({ bundle }))).text);
    assert(imp2.ok, `项目包导入失败：${imp2.error || ''}`);
    (await readAll(imp2.project.id)).forEach((t, i) => assert(t === texts[i], `副本第${i + 1}章正文与原文不一致`));
  } finally { srv.child.kill(); try { fs.rmSync(srv.dataDir, { recursive: true, force: true }); } catch {} }
});

await test('Mock 起名覆盖全部题材，反复抽取不重样', async () => {
  const { mockJSON } = await importFile('server/mock.mjs');
  for (const g of Object.keys(N.GENRE_LABELS)) {
    for (const [style, [lo, hi], minDistinct] of [['classic', [4, 12], 6], ['shortdrama', [10, 16], 9]]) {
      const titles = new Set();
      for (let s = 0; s < 40; s++) {
        const out = mockJSON('naming_instant', { genre: g, platform: 'fanqie', mode: 'full', count: 3, titleStyle: style, extra: { seed: s * 7919 } });
        for (const c of out.candidates) {
          titles.add(c.title);
          assert(c.title.length >= lo && c.title.length <= hi && N.titleReadable(c.title), `${g}/${style}「${c.title}」不合书名规则`);
          assert(!N.genreConflict(c, g), `${g} 抽到了其他题材的卡「${c.title}」`);
          assert(c.premise.length >= 8 && c.theme.length >= 6, `「${c.title}」缺设定或主题`);
        }
      }
      assert(titles.size >= minDistinct, `${g}/${style} 只有 ${titles.size} 种书名，换几批就重样`);
    }
  }
  const th = mockJSON('theme_instant', { theme: '守着全城最后一家当铺的年轻人，每收一件当品就老一岁', genre: 'xuanhuan', titleStyle: 'shortdrama' });
  assert(th.title && th.premise && th.anchors?.length >= 2, 'Mock 随机主题缺书名/设定/核心词');
});

await test('起名结果带淘汰审计，候选不足时说明被哪条规则筛掉', async () => {
  const r = await N.generateNamingCandidates({ genre: 'urban', platform: 'fanqie', pov: 'third-limited', count: 3, titleStyle: 'shortdrama', recent: [] });
  assert(r.candidates.length === 3, `Mock 起名应给 3 个候选，实际 ${r.candidates.length}：${r.warning}`);
  assert(r.audit && Number.isInteger(r.audit.raw), '起名结果缺 audit');
  const src = fs.readFileSync(path.join(ROOT, 'server/naming.mjs'), 'utf8');
  assert(/function rejectSummary/.test(src) && /audit\.premise \+= 1/.test(src), '缺淘汰原因统计');
  const ocr = fs.readFileSync(path.join(ROOT, 'server/ocr.mjs'), 'utf8');
  assert(/path\.join\(ROOT, 'scripts', 'ocr\.ps1'\)/.test(ocr), 'OCR 脚本路径应跟程序目录而不是数据目录');
});

console.log('\n[12] 第二轮真实跑测修复');

await test('未登记人名：代词/副词/动词重叠不再被当成人名', async () => {
  const C = await importFile('server/checks.mjs');
  const p = makeProject('人名误报');
  const mk = (text) => C.runChecks({ project: p, chapter: { n: 1, outline: {} }, text, memory: store.getMemory(p.id) }).flags;
  const noise = '他没说验出什么。他没问。她不答。他想了想道：“走吧。”她轻轻说：“好。”他笑了笑，没接话。';
  const f1 = mk(noise);
  assert(!f1.some((f) => f.type === 'cast'), `代词/副词被误报成人名：${JSON.stringify(f1.filter((f) => f.type === 'cast'))}`);
  const real = '沈九说：“货在里头。”沈九又问了一句。';
  const f2 = mk(real);
  assert(f2.some((f) => f.type === 'cast' && /沈九/.test(f.detail)), `未登记人名「沈九」漏报：${JSON.stringify(f2)}`);
});

await test('状态落地支持规则卡表现词：抽象状态不必报账本术语', async () => {
  const C = await importFile('server/checks.mjs');
  const p = makeProject('表现词落地');
  p.bible.rulebook.state.push({ key: 'sisterHealth', label: '妹妹病情稳定档', initial: '2', type: 'number', unit: '档', min: 0, notes: '押一件增一档', cues: ['药', '咳', '脸色'] });
  store.saveProject(p);
  const mk = (text) => C.runChecks({
    project: p,
    chapter: { n: 1, outline: { stateDelta: [{ key: 'sisterHealth', change: '1' }], ruleAudit: { prior: { sisterHealth: 3 }, next: { sisterHealth: 4 } } } },
    text, memory: store.getMemory(p.id),
  }).flags;
  const ok = mk('陈宁捧着药碗，喝到第三口，说今天不苦。');
  assert(!ok.some((f) => ['state_not_shown', 'state_number_missing'].includes(f.type)), `表现词落地被误报：${JSON.stringify(ok)}`);
  const missing = mk('陈宁坐在床边，看着灶火发呆。');
  assert(missing.some((f) => f.type === 'state_not_shown'), `连表现词都没有时应报未落地：${JSON.stringify(missing)}`);
  p.bible.rulebook.state.find((s) => s.key === 'sisterHealth').cues = [];
  store.saveProject(p);
  const count = C.runChecks({
    project: p,
    chapter: { n: 1, outline: { stateDelta: [{ key: 'credit', change: '-1' }], ruleAudit: { prior: { credit: 5 }, next: { credit: 4 } } } },
    text: '林砚破了这一笔。行业信用又低了一截。', memory: store.getMemory(p.id),
  }).flags;
  assert(count.some((f) => f.type === 'state_number_missing'), '没配表现词的可数状态仍应要求同句报数');
  // 模型会给所有状态乱填 cues（真实跑测把操作名当表现词），可数状态的 cues 必须在归一化时丢掉
  const { normalizeRulebook } = await importFile('server/util.mjs');
  const dropped = normalizeRulebook({ state: [{ key: 'tickets', label: '当票张数', initial: '0', type: 'number', unit: '张', cues: ['当票', '票'] }] });
  assert(dropped.state[0].cues.length === 0, `可数状态的 cues 应被丢弃：${JSON.stringify(dropped.state[0].cues)}`);
  const kept = normalizeRulebook({ state: [{ key: 'trust', label: '信任度', initial: '3', type: 'number', unit: '度', cues: ['眼神', '沉默'] }] });
  assert(kept.state[0].cues.length === 2, '程度类状态的 cues 应保留');
});

await test('审校引文核对：引号样式与省略号长度不算差异', async () => {
  const C = await importFile('server/checks.mjs');
  const text = '陈默回过头，问那老妇：“我祖母——姓什么？”老妇张着嘴，没答上来。';
  const a = C.verifyQuote(text, '回过头，问那老妇：「我祖母——姓什么？」');
  assert(a.verified && a.match === 'normalized', `「」应能对上 “”：${JSON.stringify(a)}`);
  const b = C.verifyQuote(text, '老妇张着嘴，没答上来。');
  assert(b.verified && b.match === 'exact', '逐字引文应精确命中');
  const c = C.verifyQuote(text, '老妇摇摇头，什么也没说。');
  assert(!c.verified, '不存在的引文不应核验通过');
  const t2 = '他停在那里，很久没有说话……随后把灯吹熄了。';
  const d = C.verifyQuote(t2, '他停在那里，很久没有说话…随后把灯吹熄了。');
  assert(d.verified, '省略号「……」与「…」应视为同一处');
});

await test('大纲脚手架文字：判违规、阻断硬契约、生成时整行删除', async () => {
  const C = await importFile('server/checks.mjs');
  const { stripScaffoldLines, SCAFFOLD_LINE_RE } = await importFile('server/util.mjs');
  const { FLAG_RULE, evaluateDeterministicRules, resolveReviewRules } = await importFile('server/rules.mjs');
  const p = makeProject('脚手架泄漏');
  const text = '陈宁喝完药，把碗递回来。“哥，吹灯吧。”\n留问：他停住，是因为忘了，还是因为不敢数下去？\n黑暗里，他听见妹妹翻身。';
  const flags = C.runChecks({ project: p, chapter: { n: 1, outline: {} }, text, memory: store.getMemory(p.id) }).flags;
  assert(flags.some((f) => f.type === 'scaffold_leak' && f.severity === 'high'), `脚手架文字未报：${JSON.stringify(flags)}`);
  assert(FLAG_RULE.scaffold_leak === 'contract', '脚手架泄漏应归到硬契约');
  assert(FLAG_RULE.state_number_missing === 'narrative', 'state_number_missing 应归到叙事数字（此前漏映射）');
  const ev = evaluateDeterministicRules({ rules: resolveReviewRules(p), flags, styleIssues: [] });
  const contract = ev.results.find((r) => r.id === 'contract');
  assert(contract && contract.blocking, '脚手架泄漏应阻断硬契约');
  const stripped = stripScaffoldLines(text);
  assert(stripped.removed.length === 1 && !stripped.text.includes('留问'), `生成时应自动删行：${JSON.stringify(stripped)}`);
  assert(stripped.text.includes('陈宁喝完药') && stripped.text.includes('黑暗里'), '删行不应伤到相邻正文');
  assert(!SCAFFOLD_LINE_RE.test('“留问？”他问。'), '对话里的「留问」不应误判');
});

await test('例外分支与未知操作：允许在大纲重建时删掉操作', async () => {
  const p = makeProject('例外分支');
  p.bible.rulebook.terms.push({ name: '认', definition: '认下一愿', cost: '债增一笔', exception: '愿主已死则无效', effects: [{ key: 'debtLines', delta: 1 }, { key: 'obsession', delta: 1 }] });
  p.bible.rulebook.state.push({ key: 'debtLines', label: '愿线', initial: '0', type: 'number', unit: '条', min: 0 });
  p.bible.rulebook.state.push({ key: 'obsession', label: '执念', initial: '0', type: 'number', unit: '缕', min: 0 });
  store.saveProject(p);
  const eff = (op) => rb.voidOpReason(p, op);
  assert(/例外/.test(eff({ op: '认', state: '认愿无效，不动账' })), '走例外分支应判为没生效');
  assert(/不变/.test(eff({ op: '认', state: '愿线不变，执念不变' })), '固定效果全被写成不变应判为没生效');
  assert(/不在规则卡/.test(eff({ op: '抵债', state: '香火气清零' })), '规则卡没有的操作应判为没生效');
  assert(!eff({ op: '认', state: 'debtLines 0→1，obsession 0→1', cost: '债增一笔' }), `正常操作不应误判：${eff({ op: '认', state: 'debtLines 0→1，obsession 0→1' })}`);
});

await test('引文核验不过的模型 high 不再算规则阻断', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'server/agents.mjs'), 'utf8');
  assert(/verified: item\.quoteVerified !== false/.test(src), 'modelHits 未记录引文核验状态');
  assert(/modelHits\.some\(\(h\) => h\.severity === 'high' && h\.verified\)/.test(src), '未核验的 high 仍在阻断规则');
});

await test('大纲冲突需人工时任务转暂停，重试只补未通过的章', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'server/pipeline.mjs'), 'utf8');
  assert(/class HumanNeededError/.test(src), '缺少 HumanNeededError');
  assert(/e\.humanNeeded/.test(src) && /'paused', e\.message/.test(src), '需人工的错误未让任务转暂停');
  assert((src.match(/throw new HumanNeededError\(/g) || []).length >= 6, '仍有需人工的大纲报错被当成普通失败');
  assert(/skipValid: true/.test(src), '重试未只补未通过的章');
  const agents = fs.readFileSync(path.join(ROOT, 'server/agents.mjs'), 'utf8');
  assert(/skipValid && hasValidOutline\(n\)/.test(agents), 'generateOutlineBatch 未按 skipValid 跳过已通过的章');
});

await test('大纲逻辑修复提示词：按问题类型给合法出路，不只改词句', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'server/agents.mjs'), 'utf8');
  const fn = src.slice(src.indexOf('export async function repairOutlineLogic'));
  const body = fn.slice(0, fn.indexOf('export function applyOutlineDraft'));
  assert(/按问题类型给合法出路/.test(body), '缺少“按问题类型给出路”的总要求');
  assert(/beat 自相矛盾/.test(body) && /知识边界/.test(body) && /账目与叙事不符/.test(body), '缺少自相矛盾/知识边界/账目不符的修复路径');
  assert(/待作者确认/.test(body), '无法解决的 high 未要求写 openQuestions');
  assert(/第 2 次修复/.test(body), '第二次修复未放宽到可换等价物证');
});

await test('批量预演时长：优先按本项目实测耗时，缺大纲也计时，双审校并行按一次墙钟', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'server/index.mjs'), 'utf8');
  assert(/medianSeconds/.test(src) && /usageLog/.test(src), 'batch-plan 未按 usageLog 实测耗时估算');
  assert(/missingOutlines \* outlineM\.seconds/.test(src), '写章预演未把缺大纲的时间算进去');
  assert(/\(review \? reviewM\.seconds : 0\)/.test(src), '双审校墙钟被按调用次数翻倍');
  assert(/reviewCalls \* reviewTokens|reviewCalls \* u\.reviewTokens/.test(src + fs.readFileSync(path.join(ROOT, 'web/js/batch.js'), 'utf8')), '调用数/费用仍应按两次审校计');
  assert(/secondsSource/.test(src) && /latencySamples/.test(src), '缺少估算来源与样本数');
  const ui = fs.readFileSync(path.join(ROOT, 'web/js/batch.js'), 'utf8');
  assert(/\(review \? u\.reviewSeconds : 0\)/.test(ui), '前端时长口径与后端不一致');
  assert(/missingOutlines \|\| 0\) \* \(u\.outlineSeconds/.test(ui), '前端未把缺大纲时间算进去');
  assert(/!u \|\| !u\.draftTokens/.test(ui), '大纲预演会走进写章公式（unit 无 draftTokens 时应跳过）');
});

await test('规则卡整理：短标签 + 仅程度类状态加表现词，key/数值不变', async () => {
  store.saveConfig({ provider: 'mock' });
  const p = makeProject('规则卡整理');
  p.bible.rulebook.state = p.bible.rulebook.state.map((s) => (
    s.key === 'credit' ? { ...s, label: '行业信用的等级程度', unit: '度' }
      : s.key === 'privacy' ? { ...s, label: '暗纹私密还剩的份数' }
        : { ...s, label: '剩余手感存续年数' }));
  store.saveProject(p);
  const A2 = await importFile('server/agents.mjs');
  const r = await A2.relabelRulebook(p);
  const byKey = new Map(r.rulebook.state.map((s) => [s.key, s]));
  assert(byKey.get('years').initial === '47' && byKey.get('years').min === 0, '整理不该改 initial/min');
  assert([...byKey.get('years').label].length <= 5, `可数状态标签应压到 ≤5 字：${byKey.get('years').label}`);
  assert((byKey.get('years').cues || []).length === 0, '可数状态不应有表现词');
  assert((byKey.get('privacy').cues || []).length === 0, '可数状态不应有表现词');
  assert((byKey.get('credit').cues || []).length > 0, '程度类状态应有表现词');
  assert(r.changed.length >= 2, `应有标签变化：${JSON.stringify(r.changed)}`);
  assert(!r.rulebook.state.some((s) => /^[的之]/.test(s.label)), `标签不应以「的/之」开头：${r.rulebook.state.map((s) => s.label).join('、')}`);
  const keys = r.rulebook.state.map((s) => s.key).join();
  const r2 = await A2.relabelRulebook(p);
  assert(r2.rulebook.state.map((s) => s.key).join() === keys, '整理改变了 key');
  const src = fs.readFileSync(path.join(ROOT, 'server/index.mjs'), 'utf8');
  assert(/rulebook.*relabel/.test(src) && /任务「\$\{active\.title\}」正在进行/.test(src), '整理接口缺少“任务进行中”保护');
});

await test('大纲逻辑审校带上最近章节骨架，能识别场景同构', async () => {
  const P2 = await importFile('server/prompts.mjs');
  const msg = P2.outlineLogicMessages({ project: makeProject('公式化'), outline: { beats: [] }, recentBlock: '第1章《押一件》：1) 押一件 → 遇到老妇' });
  const text = msg[1].content;
  assert(/最近章节的场景骨架/.test(text) && /第1章《押一件》/.test(text), '提示词未带最近章节骨架');
  assert(/场景同构/.test(text) && /formula/.test(text), '缺少场景同构检查项');
  const agents = fs.readFileSync(path.join(ROOT, 'server/agents.mjs'), 'utf8');
  const fn = agents.slice(agents.indexOf('export async function reviewOutlineLogic'));
  const body = fn.slice(0, fn.indexOf('export async function repairOutlineLogic'));
  assert(/recentBlock/.test(body) && /getChapter\(project\.id, n - back\)/.test(body), 'reviewOutlineLogic 未汇总最近章节骨架');
  const repair = agents.slice(agents.indexOf('export async function repairOutlineLogic'));
  const rbody = repair.slice(0, repair.indexOf('export function applyOutlineDraft'));
  assert(/场景同构/.test(rbody), '大纲修复提示词缺少场景同构的修法');
  const pipeline = fs.readFileSync(path.join(ROOT, 'server/pipeline.mjs'), 'utf8');
  assert(/logicAudit = \{ ok: true, issues: logic\.issues/.test(pipeline), '首轮通过时未落盘逻辑审校结果（medium 场景同构会丢）');
  const ui = fs.readFileSync(path.join(ROOT, 'web/js/views/outline.js'), 'utf8');
  assert(/写前逻辑审校/.test(ui) && /logicAudit/.test(ui), '大纲页没有展示逻辑审校/场景同构');
});

await test('写前逻辑审校收口：引文必须落在大纲/所引字段，假设不判 high', async () => {
  const A2 = await importFile('server/agents.mjs');
  const outline = {
    purpose: '他合眼收下半份夜钱',
    beats: [{ turn: '他合上眼，收下半份夜钱' }, { turn: '他把债簿合上' }],
    ruleOps: [{ op: '合眼', state: 'nightFee+0.5' }],
    stateDelta: [{ key: 'nightFee', change: '+1', reason: '按操作全额记1' }],
  };
  const ok = A2.sanitizeLogicIssues(outline, [
    { severity: 'high', type: 'logic', where: 'beats[0].turn', quote: '他合上眼，收下半份夜钱', why: '与后文矛盾', fix: '改' },
  ]);
  assert(!ok.ok && ok.issues[0].quoteVerified, '合法高危应保留');
  const bad = A2.sanitizeLogicIssues(outline, [
    { severity: 'high', type: 'logic', where: 'outline.stateDelta', quote: 'nightFee+0.5', why: '声明变化 0.5', fix: '改' },
  ]);
  assert(bad.ok === true && bad.issues[0].severity === 'medium' && bad.issues[0].quoteVerified === false, `引文不在 stateDelta 里应降级：${JSON.stringify(bad.issues)}`);
  const rule = A2.sanitizeLogicIssues(outline, [
    { severity: 'high', type: 'rule', where: 'ruleAudit.issues[0]', quote: '他合上眼，收下半份夜钱', why: '规则卡…', fix: '改' },
  ]);
  assert(rule.issues[0].severity === 'medium' && rule.issues[0].scope === 'rulebook', '引用 ruleAudit 的问题不应阻断');
  const hyp = A2.sanitizeLogicIssues(outline, [
    { severity: 'high', type: 'logic', where: 'beats[1].turn', quote: '他把债簿合上', why: '如果正文写成开启第二窍，则须扣根基', fix: '改' },
  ]);
  assert(hyp.issues[0].severity === 'medium', '假设性判断不应判 high');
  const none = A2.sanitizeLogicIssues(outline, [{ severity: 'high', type: 'logic', where: 'beats[1].turn', quote: '', why: '缺引文', fix: '改' }]);
  assert(none.issues[0].severity === 'medium', '缺引文不应判 high');
});

await test('大纲提示词：分支一致性 + ruleOps.state 数值纪律 + 账本口径', async () => {
  const P2 = await importFile('server/prompts.mjs');
  const p = makeProject('提示词分支');
  const msg = P2.outlineMessages({ project: p, bibleBlock: '', volumeBlock: '', contextBlock: '', fingerprintBlock: '', chapterN: 1 })[1].content;
  assert(/purpose \/ newEvent 必须与 beats、stateDelta 同支/.test(msg), '缺少分支一致性要求');
  assert(/部分例外/.test(msg) && /ruleOps\.state 只写与 effects 一致的数值/.test(msg), '缺少部分例外/state 数值纪律');
  assert(/不要把半份写成 0\.5/.test(msg), '缺少禁止自造小数的说明');
  const logic = P2.outlineLogicMessages({ project: p, outline: {}, ruleLedgerBlock: '【当前规则账本（写本章前，硬约束）】' })[1].content;
  assert(/账本口径/.test(logic) && /不要拿 initial 反推/.test(logic), '逻辑审校缺少账本口径');
  assert(/ruleOps\.state/.test(logic) && /不得引用 ruleAudit/.test(logic), '逻辑审校缺少证据纪律');
  assert(/写前账本/.test(logic), '逻辑审校未注入写前账本');
});

await test('规则卡：例外里的数值分支要提示（无法记账）', async () => {
  const p = makeProject('数值例外');
  p.bible.rulebook.terms[0].exception = '无名尸夜钱减半';
  store.saveProject(p);
  const audit = rb.validateRulebook(p);
  assert(audit.issues.some((i) => i.level === 'warning' && /数值分支/.test(i.message)), `应提示数值分支：${JSON.stringify(audit.issues)}`);
  const clean = makeProject('无例外');
  clean.bible.rulebook.terms[0].exception = '公共库已公示不降';
  store.saveProject(clean);
  assert(!rb.validateRulebook(clean).issues.some((i) => /数值分支/.test(i.message)), '普通例外不应误报');
});

await test('规则卡不可执行：开书与写章都停下等人工，修复后复用圣经继续', async () => {
  const agents = fs.readFileSync(path.join(ROOT, 'server/agents.mjs'), 'utf8');
  assert(/规则卡不可执行/.test(agents) && /err\.humanNeeded = true/.test(agents), 'generateBible 未在规则卡不可执行时停下');
  const pipeline = fs.readFileSync(path.join(ROOT, 'server/pipeline.mjs'), 'utf8');
  assert(/复用现有圣经/.test(pipeline), '恢复时未复用现有圣经');
  assert(/规则卡不可执行/.test(pipeline) && /getConfig\(\)\.provider !== 'mock'/.test(pipeline), '写章闸门未校验规则卡可执行性');
  assert(/validateRulebook\(project, \{ strict: true \}\)/.test(pipeline), '未按最新规则卡重算审计');
});

/* ---------------- 对话开书与作品库 ---------------- */
const Studio = await importFile('server/studio.mjs');
const Library = await importFile('server/library.mjs');

await test('对话设定卡归一：枚举映射/书名兜底/数值夹紧/方向卡兜底', async () => {
  const r = Studio.normalizeChatBrief({
    premise: '被裁当天替对门公司送文件，签了一份只有我能看懂的合同。',
    genre: '都市故事', styles: ['网文爽感', '未知文风'], pov: '第一人称', platform: '番茄',
    chapterCount: 999, wordsPerChapter: 100,
    directions: [],
  });
  const b = r.brief;
  assert(b.genre === 'xuanhuan', `未知题材应兜底 xuanhuan：${b.genre}`);
  assert(b.styles[0] === 'webnovel', `文风标签应映射为 id：${b.styles}`);
  assert(b.pov === 'first' && b.platform === 'fanqie', `视角/平台映射失败：${b.pov}/${b.platform}`);
  assert(b.chapterCount === 120 && b.wordsPerChapter === 800, `数值未夹紧：${b.chapterCount}/${b.wordsPerChapter}`);
  assert(b.directions.length === 1 && b.directions[0].name, '方向卡应兜底');
  assert(r.warnings.length >= 2, `被兜底处应给 warnings：${JSON.stringify(r.warnings)}`);
  const t = Studio.normalizeChatBrief({ title: '不是天骄是容器', premise: '一个杂役替天骄残魂烧香还债，每还一愿就多认一个别人许的愿望。', genre: 'xuanhuan' });
  assert(t.brief.title && [...t.brief.title].length >= 4 && [...t.brief.title].length <= 16, `书名应落在 4–16 字：${t.brief.title}`);
});

await test('HTTP 对话开书→建项目→开书→第1章→自动进作品库', async () => {
  const srv = await startTestServer();
  try {
    await rawRequest(srv.base, 'PUT', '/api/config', JSON.stringify({ provider: 'mock' }));
    const turn = JSON.parse((await rawRequest(srv.base, 'POST', '/api/chat', JSON.stringify({ messages: [{ role: 'user', content: '想写都市逆袭：被裁当天替对门公司送文件' }] }))).text);
    assert(turn.ok && turn.ready && turn.brief?.title, `对话未给出设定卡：${JSON.stringify(turn).slice(0, 200)}`);
    const b = turn.brief;
    const created = JSON.parse((await rawRequest(srv.base, 'POST', '/api/projects', JSON.stringify({
      title: b.title, premise: b.premise, genre: b.genre, styles: b.styles, pov: b.pov, tense: b.tense, platform: b.platform,
      lengthPlan: { targetChapters: b.chapterCount, wordsPerChapter: b.wordsPerChapter, volumes: 1 },
      settings: { autoLoop: false, goldenThree: true },
    }))).text);
    assert(created.ok && created.project?.id, `建项目失败：${JSON.stringify(created).slice(0, 200)}`);
    const pid = created.project.id;
    const jobsOf = async () => JSON.parse((await rawRequest(srv.base, 'GET', `/api/projects/${pid}/jobs`)).text).jobs;
    const waitJob = async (jobId, ms = 120000) => {
      const t0 = Date.now();
      for (;;) {
        await new Promise((r) => setTimeout(r, 400));
        const j = (await jobsOf()).find((x) => x.id === jobId);
        if (j && ['done', 'failed', 'paused', 'cancelled'].includes(j.status)) return j;
        if (Date.now() - t0 > ms) throw new Error(`任务超时：${j?.status || '未知'}`);
      }
    };
    const bs = JSON.parse((await rawRequest(srv.base, 'POST', `/api/projects/${pid}/jobs`, JSON.stringify({ type: 'bootstrap', direction: b.directions[0], outlineCount: 3 }))).text);
    const boot = await waitJob(bs.job.id);
    assert(boot.status === 'done', `开书失败：${boot.error || ''}`);
    const ch1 = JSON.parse((await rawRequest(srv.base, 'GET', `/api/projects/${pid}/chapters/1`)).text).chapter;
    assert(ch1?.outline, '第1章应有大纲');
    const bw = JSON.parse((await rawRequest(srv.base, 'POST', `/api/projects/${pid}/jobs`, JSON.stringify({ type: 'batch-write', from: 1, to: 1, options: { drafts: 1, review: true, chronicle: true } }))).text);
    const w = await waitJob(bw.job.id, 180000);
    assert(['done', 'paused'].includes(w.status), `写章异常：${w.status} ${w.error || ''}`);
    const ch1b = JSON.parse((await rawRequest(srv.base, 'GET', `/api/projects/${pid}/chapters/1`)).text).chapter;
    assert(ch1b?.text && ch1b.wordCount > 0, '第1章应有正文');
    const lib = JSON.parse((await rawRequest(srv.base, 'GET', '/api/library')).text);
    assert(lib.works?.some((x) => x.pid === pid), `作品库应自动落盘：${JSON.stringify(lib).slice(0, 240)}`);
    const read = JSON.parse((await rawRequest(srv.base, 'GET', `/api/library/${pid}`)).text);
    assert(read.chapters?.length >= 1 && read.chapters[0].text.length > 100, '作品库阅读内容异常');
  } finally { srv.child.kill(); try { fs.rmSync(srv.dataDir, { recursive: true, force: true }); } catch {} }
});

await test('作品库：自定义目录写入/列出/读取/路径安全', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(TMP, 'lib-'));
  const prev = store.getConfig().library;
  try {
    store.saveConfig({ library: { root: tmpRoot, autoWrite: true } });
    const p = makeProject('作品库测试');
    A.ensureChapterMeta(p, 1);
    store.saveProject(p);
    store.saveChapter(p.id, { n: 1, title: '第1章 门口的账', status: 'drafted', text: '第一段。\n\n第二段。', outline: { title: '第1章 门口的账' }, versions: [], flags: [] });
    const w = Library.writeWork(p.id);
    assert(!w.skipped && w.chapters === 1, `写入失败：${JSON.stringify(w)}`);
    assert(fs.existsSync(path.join(w.dir, 'book.json')) && fs.existsSync(path.join(w.dir, 'book.md')), '书文件缺失');
    assert(fs.readdirSync(path.join(w.dir, 'chapters')).length === 1, '章节文件缺失');
    const list = Library.listWorks();
    assert(list.works.some((x) => x.pid === p.id), '列表缺少作品');
    const read = Library.readWork(p.id);
    assert(read.chapters[0].text.includes('第一段') && read.work.title === p.title, '读取内容不一致');
    // 删除作品库落盘目录：目录应被移除，但 SQLite 主库项目不受影响，重复删除报 404
    const del = Library.deleteWork(p.id);
    assert(del.ok && !fs.existsSync(w.dir), '删除作品库落盘目录失败');
    assert(!Library.listWorks().works.some((x) => x.pid === p.id), '删除后列表仍残留作品');
    assert(!!store.getProject(p.id), '删除作品库不应删除主库项目数据');
    let delAgain = null;
    try { Library.deleteWork(p.id); } catch (e) { delAgain = e; }
    assert(delAgain?.status === 404, '重复删除不存在的作品应 404');
    let bogus = null;
    try { Library.readWork('p_not_exists'); } catch (e) { bogus = e; }
    assert(bogus?.status === 404, '不存在的作品应 404');
    store.saveConfig({ library: { root: 'relative/dir' } });
    let threw = false;
    try { Library.libraryRoot(); } catch { threw = true; }
    assert(threw, '相对路径应被拒绝');
  } finally {
    store.saveConfig({ library: { root: prev?.root || '', autoWrite: prev?.autoWrite !== false } });
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
  }
});

await test('对话/作品库已接入侧栏与路由，自动落盘钩子存在', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  assert(/data-view="studio"/.test(html) && /data-view="library"/.test(html), '侧栏缺少入口');
  const app = fs.readFileSync(path.join(ROOT, 'web/js/app.js'), 'utf8');
  assert(/import \* as studio/.test(app) && /studio, library: libraryView/.test(app), 'VIEWS 未注册');
  assert(/NO_PROJECT_VIEWS/.test(app) && /'studio', 'library'/.test(app), '无项目时未放行');
  const st = fs.readFileSync(path.join(ROOT, 'web/js/store.js'), 'utf8');
  assert(/'studio', 'library'/.test(st), '路由白名单缺少');
  const pipe = fs.readFileSync(path.join(ROOT, 'server/pipeline.mjs'), 'utf8');
  assert(/Library\.autoWriteWork/.test(pipe), '缺少自动落盘钩子');
  const idx = fs.readFileSync(path.join(ROOT, 'server/index.mjs'), 'utf8');
  assert(/if \(a === 'chat'/.test(idx) && /Library\.autoWriteWork\(id\)/.test(idx), '对话/定稿落盘路由缺失');
  assert(/if \(a === 'trial'/.test(idx), '缺少试用路由');
  const appJ = fs.readFileSync(path.join(ROOT, 'web/js/app.js'), 'utf8');
  assert(/empty-trial/.test(appJ) && /startTrial/.test(appJ), '空状态缺少试用入口');
  const stJ = fs.readFileSync(path.join(ROOT, 'web/js/views/studio.js'), 'utf8');
  assert(/trial-banner/.test(stJ) && /st-trial-seed/.test(stJ), '对话页缺少试用提示/入口');
  const libJ = fs.readFileSync(path.join(ROOT, 'web/js/views/library.js'), 'utf8');
  assert(/lib-trial/.test(libJ), '作品库缺少试用示例入口');
  assert(/data-del=/.test(libJ) && /id="wr-del"/.test(libJ) && /libraryDelete/.test(libJ) && /confirmDialog/.test(libJ), '作品库缺少删除按钮或二次确认');
  const apiJ = fs.readFileSync(path.join(ROOT, 'web/js/api.js'), 'utf8');
  assert(/libraryDelete:/.test(apiJ) && /Library\.deleteWork/.test(idx), '缺少作品库删除接口/路由');
  assert(/trial-proj/.test(appJ) && /S\.view !== 'library'\) return/.test(libJ), '项目库弹窗试用入口或作品库竞态守卫缺失');
  const pkg = fs.readFileSync(path.join(ROOT, 'scripts/package-portable.mjs'), 'utf8');
  assert(/INCLUDE_DIRS = \[[^\]]*'demo'/.test(pkg), '打包脚本未包含 demo 数据');
});

/* ---------------- 试用模式与下一轮质量修复 ---------------- */
await test('试用模式：示例数据包可载入、写入作品库、重复载入不复制', async () => {
  const Trial = await importFile('server/trial.mjs');
  const tmpRoot = fs.mkdtempSync(path.join(TMP, 'trial-'));
  const prev = store.getConfig().library;
  try {
    store.saveConfig({ library: { root: tmpRoot, autoWrite: true } });
    assert(Trial.trialAvailable(), '缺少 demo/seed-bundle.json');
    const r1 = Trial.seedTrial();
    assert(r1.created && r1.project?.id && r1.project.bible, '示例项目应载入');
    assert(r1.project.source === 'trial-demo', '示例项目来源标记缺失');
    assert(r1.project.chapters.length >= 2, '示例项目章节缺失');
    const ch1 = store.getChapter(r1.project.id, 1);
    assert(ch1?.text && ch1.text.length > 100, '示例第1章正文缺失');
    assert(r1.library && !r1.library.skipped, '示例书应写入作品库');
    assert(fs.existsSync(path.join(tmpRoot, r1.library.rel, 'book.md')), '作品库 book.md 缺失');
    const r2 = Trial.seedTrial();
    assert(!r2.created && r2.project.id === r1.project.id, '重复载入不应新建项目');
    const status = Trial.trialStatus();
    assert(status.loaded && status.projectId === r1.project.id, '试用状态异常');
  } finally {
    store.saveConfig({ library: { root: prev?.root || '', autoWrite: true } });
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
  }
});

await test('HTTP 试用：POST /api/trial/seed 一键载入示例书并列出作品库', async () => {
  const srv = await startTestServer();
  try {
    const r = JSON.parse((await rawRequest(srv.base, 'POST', '/api/trial/seed', '{}')).text);
    assert(r.ok && r.created && r.project?.title && r.project.chapters?.length >= 2, `试用载入失败：${JSON.stringify(r).slice(0, 200)}`);
    const lib = JSON.parse((await rawRequest(srv.base, 'GET', '/api/library')).text);
    assert(lib.works?.some((w) => w.pid === r.project.id), '作品库应包含示例书');
    const again = JSON.parse((await rawRequest(srv.base, 'POST', '/api/trial/seed', '{}')).text);
    assert(again.ok && again.created === false && again.project.id === r.project.id, '重复调用不应新建');
    const st = JSON.parse((await rawRequest(srv.base, 'GET', '/api/trial')).text);
    assert(st.ok && st.loaded && st.projectId === r.project.id, 'GET /api/trial 状态异常');
  } finally { srv.child.kill(); try { fs.rmSync(srv.dataDir, { recursive: true, force: true }); } catch {} }
});

await test('黄金三章：第一人称“我”在场不算主角缺席，第三人称仍要姓名', async () => {
  const p = makeProject('第一人称测试', { pov: 'first' });
  const memory = store.getMemory(p.id);
  const chapter = { n: 1, title: '第1章 门口', outline: { title: '第1章 门口', targetWords: 2400 } };
  const firstText = '我站在门口，手里攥着那张纸。' + '雨下得很大。'.repeat(60);
  const fp = runChecks({ project: p, chapter, text: firstText, memory });
  assert(!(fp.flags || []).some((f) => f.type === 'golden' && /没有出现主角/.test(f.detail || '')), '第一人称有“我”仍误报主角缺席');
  const p3 = { ...p, pov: 'third-limited' };
  const cp = runChecks({ project: p3, chapter, text: firstText, memory });
  assert((cp.flags || []).some((f) => f.type === 'golden' && /没有出现主角/.test(f.detail || '')), '第三人称未出现主角应告警');
  const named = runChecks({ project: p3, chapter, text: '林砚站在门口。' + '雨下得很大。'.repeat(60), memory });
  assert(!(named.flags || []).some((f) => f.type === 'golden' && /没有出现主角/.test(f.detail || '')), '第三人称出现姓名不应告警');
});

await test('规则校验：全 0 stateDelta 不要求 ruleOps，非 0 才要求', async () => {
  const p = makeProject('零变化测试');
  const mk = (stateDelta) => ({ n: 1, title: '第1章', outline: { title: '第1章', purpose: '测试', beats: [], mustInclude: [], ruleOps: [], stateDelta } });
  const zero = rb.validateOutlineRules(p, mk([{ key: 'credit', change: '0', reason: '未破' }, { key: 'privacy', change: '0', reason: '未读' }]));
  assert(!(zero.issues || []).some((x) => /没有 ruleOps/.test(x.message)), '全 0 变化不应报缺少 ruleOps');
  const nonzero = rb.validateOutlineRules(p, mk([{ key: 'credit', change: '-1', reason: '破' }]));
  assert((nonzero.issues || []).some((x) => /没有 ruleOps/.test(x.message)), '非 0 变化应报缺少 ruleOps');
});

await test('写手大纲块：注入写前审校 medium 提醒，不再注入已修复的 high', async () => {
  const chapter = {
    n: 2, title: '第2章', outline: {
      title: '第2章', purpose: '测试', beats: [{ goal: 'a' }], targetWords: 1400,
      logicAudit: { ok: true, issues: [
        { severity: 'medium', where: 'beats[1]', why: '苏小姐不该知道签收单', fix: '改为例行追问' },
        { severity: 'high', where: 'beats[0]', why: '已修复硬伤', fix: '不会出现' },
      ] },
    },
  };
  const block = M.outlineBlock(chapter, RULEBOOK);
  assert(/写前审校提醒/.test(block) && /苏小姐不该知道签收单/.test(block) && /改为例行追问/.test(block), '未把写前审校提醒注入写手');
  assert(!/已修复硬伤/.test(block), 'high 级问题不应注入写手');
});

/* ---------------- 书稿助手：挂在当前作品上的对话操作 ---------------- */
await test('书稿助手：诊断/改设定/改圣经/列大纲/写下一章/处理冲突/新开书（Mock 路由）', async () => {
  const Assistant = await importFile('server/assistant.mjs');
  const prevProvider = store.getConfig().provider;
  store.saveConfig({ provider: 'mock' });
  const p = makeProject('助手测试', { lengthPlan: { targetChapters: 8, wordsPerChapter: 1400, volumes: 1 } });
  A.ensureChapterMeta(p, 1);
  store.saveProject(p);
  store.saveChapter(p.id, {
    n: 1, title: '第1章', status: 'drafted', text: '林砚站在门口。' + '雨下得很大。'.repeat(60),
    outline: { title: '第1章', purpose: '测试', beats: [{ goal: 'a' }], targetWords: 1400, stateDelta: [{ key: 'credit', change: '0' }], ruleOps: [] },
    versions: [], flags: [],
  });
  const created = [];
  const resumed = [];
  const fake = {
    jobs: [],
    list() { return this.jobs; },
    create(pid, spec) {
      const j = { id: `j_fake_${created.length + 1}`, projectId: pid, type: spec.type, title: spec.title, status: 'queued', createdAt: new Date().toISOString(), steps: spec.steps.map((s) => ({ ...s, status: 'pending' })) };
      this.jobs.push(j); created.push(j); return j;
    },
    get(pid, id) { return this.jobs.find((j) => j.id === id) || null; },
    resume(id) { resumed.push(id); const j = this.jobs.find((x) => x.id === id); if (j) j.status = 'queued'; return j; },
  };
  const turn = (text) => Assistant.assistantTurn({ projectId: p.id, messages: [{ role: 'user', content: text }], runner: fake });
  try {
    const d = await turn('诊断这本书：现在有什么问题？');
    assert(d.action.type === 'diagnose' && d.result?.diagnosis?.projectId === p.id, `诊断动作异常：${JSON.stringify(d.action)}`);
    const patch = await turn('把每章字数改成 1600，书名改成《助手改的书名》');
    assert(patch.action.type === 'patch_project', `改设定动作异常：${JSON.stringify(patch.action)}`);
    const p2 = store.getProject(p.id);
    assert(p2.title === '助手改的书名' && p2.lengthPlan.wordsPerChapter === 1600, '设定没有落盘');
    const b = await turn('把主题改成世界是一场交易');
    assert(b.action.type === 'update_bible' && store.getProject(p.id).bible.theme === '世界是一场交易', '圣经修改未落盘');
    const o = await turn('生成第4章大纲');
    assert(o.action.type === 'outline_one' && o.job?.id && created.at(-1).type === 'outline' && created.at(-1).steps[0].id === 'outline', '大纲任务异常');
    const w = await turn('写下一章');
    assert(w.action.type === 'next_chapter' && w.job && created.at(-1).type === 'chapter' && created.at(-1).steps.some((s) => s.id === 'write'), '写下一章任务异常');
    const nb = await turn('新开一本：想写个悬疑故事，快递员收到死者的包裹');
    assert(nb.contextSwitch === 'new' && nb.brief?.title, '新开一本书切换异常');
    fake.jobs.push({
      id: 'j_paused_1', projectId: p.id, type: 'chapter', title: '生成第2章', status: 'paused',
      error: 'fetch failed: 网络超时', createdAt: new Date().toISOString(),
      steps: [{ id: 'write', label: '第2章', params: { n: 2 }, status: 'failed', error: 'fetch failed' }],
    });
    const rc = await turn('帮我把暂停的任务处理掉并继续');
    assert(rc.action.type === 'resolve_conflict' && resumed.includes('j_paused_1'), `冲突任务未继续：${JSON.stringify(rc.action)} / ${String(rc.reply).slice(0, 120)}`);
    const diag = Assistant.diagnoseProject(p.id, { runner: fake });
    assert(diag.pausedJobs.length === 0, '诊断应反映任务已恢复为 queued');
    const snap = Assistant.projectSnapshot(p.id, diag, fake);
    assert(/当前作品/.test(snap) && /规则卡/.test(snap), '快照缺少作品状态');
  } finally { store.saveConfig({ provider: prevProvider }); }
});

await test('书稿助手：前端上下文切换/诊断接口/提示词与 Mock 路由已接入', async () => {
  const st = fs.readFileSync(path.join(ROOT, 'web/js/views/studio.js'), 'utf8');
  assert(/st-ctx-select/.test(st) && /书稿助手/.test(st), '对话页缺少上下文切换/书稿助手标题');
  assert(/data-st-prompt/.test(st) && /loadBookPanel/.test(st) && /diagnose/.test(st), '对话页缺少当前书面板/快速动作/诊断');
  assert(/projectId: pid/.test(st) && /api\.chatTurn\(\{ messages: state\.messages \}\)/.test(st), '对话页未区分新书与当前书请求');
  assert(/chatTurnStream/.test(st) && /liveHtml/.test(st) && /live-step/.test(st) && /startLive/.test(st), '对话页缺少流式进度卡片');
  assert(/MAX_ROUNDS/.test(st) && /自动继续/.test(st) && /autoContinue/.test(st), '对话页缺少自动继续闭环');
  assert(/正在自动处理并继续/.test(st) && /action: \{ type: 'resolve_conflict', jobId \}/.test(st), '任务暂停时缺少自动处理冲突');
  const apiJs = fs.readFileSync(path.join(ROOT, 'web/js/api.js'), 'utf8');
  assert(/diagnose: \(id\) => request\(`\/projects\/\$\{id\}\/diagnose`\)/.test(apiJs), 'api.js 缺少 diagnose');
  assert(/chatTurnStream: async/.test(apiJs), 'api.js 缺少流式对话接口');
  const idx = fs.readFileSync(path.join(ROOT, 'server/index.mjs'), 'utf8');
  assert(/Assistant\.assistantTurn/.test(idx) && /c === 'diagnose'/.test(idx), 'index 缺少助手/诊断路由');
  const pr = fs.readFileSync(path.join(ROOT, 'server/prompts.mjs'), 'utf8');
  assert(/export function assistantMessages/.test(pr) && /resolve_conflict/.test(pr), 'prompts 缺少书稿助手提示词');
  const mk = fs.readFileSync(path.join(ROOT, 'server/mock.mjs'), 'utf8');
  assert(/task === 'assistant_plan'/.test(mk), 'mock 缺少 assistant_plan');
});

await test('HTTP 书稿助手：当前书上下文诊断/写下一章/新书切换（隔离实例）', async () => {
  const srv = await startTestServer();
  try {
    await rawRequest(srv.base, 'PUT', '/api/config', JSON.stringify({ provider: 'mock' }));
    const seed = JSON.parse((await rawRequest(srv.base, 'POST', '/api/trial/seed', '{}')).text);
    const pid = seed.project.id;
    const chat = async (text) => JSON.parse((await rawRequest(srv.base, 'POST', '/api/chat', JSON.stringify({ projectId: pid, messages: [{ role: 'user', content: text }] }))).text);
    const dg = JSON.parse((await rawRequest(srv.base, 'GET', `/api/projects/${pid}/diagnose`)).text);
    assert(dg.ok && dg.stats?.writtenChapters >= 2 && Array.isArray(dg.issues), `诊断接口异常：${JSON.stringify(dg).slice(0, 200)}`);
    const diag = await chat('诊断这本书：现在有什么问题？');
    assert(diag.ok && diag.action?.type === 'diagnose' && /诊断/.test(diag.reply), `诊断回复异常：${JSON.stringify(diag).slice(0, 200)}`);
    const nxt = await chat('写下一章');
    assert(nxt.ok && nxt.action?.type === 'next_chapter' && nxt.job?.id, `写下一章未创建任务：${JSON.stringify(nxt).slice(0, 220)}`);
    let job = null;
    const t0 = Date.now();
    for (;;) {
      await new Promise((r) => setTimeout(r, 500));
      const jobs = JSON.parse((await rawRequest(srv.base, 'GET', `/api/projects/${pid}/jobs`)).text).jobs;
      job = jobs.find((j) => j.id === nxt.job.id);
      if (job && ['done', 'failed', 'paused', 'cancelled'].includes(job.status)) break;
      if (Date.now() - t0 > 90000) throw new Error(`写章任务超时：${job?.status || '未知'}`);
    }
    assert(['done', 'paused'].includes(job.status), `写章异常：${job.status} ${job.error || ''}`);
    const ch3 = JSON.parse((await rawRequest(srv.base, 'GET', `/api/projects/${pid}/chapters/3`)).text).chapter;
    assert(ch3?.text && ch3.wordCount > 0, '下一章应有正文');
    const nb = await chat('新开一本：写个悬疑故事，快递员收到死者的包裹');
    assert(nb.ok && nb.contextSwitch === 'new' && nb.brief?.title, `新书切换失败：${JSON.stringify(nb).slice(0, 220)}`);
    const proj = JSON.parse((await rawRequest(srv.base, 'GET', `/api/projects/${pid}`)).text).project;
    assert(proj.title && proj.chapters?.length >= 3, '原作品数据意外丢失');
  } finally { srv.child.kill(); try { fs.rmSync(srv.dataDir, { recursive: true, force: true }); } catch {} }
});

await test('HTTP 书稿助手流式：NDJSON 先推 plan/progress 再推 result', async () => {
  const srv = await startTestServer();
  try {
    await rawRequest(srv.base, 'PUT', '/api/config', JSON.stringify({ provider: 'mock' }));
    const seed = JSON.parse((await rawRequest(srv.base, 'POST', '/api/trial/seed', '{}')).text);
    const pid = seed.project.id;
    const raw = await rawRequest(srv.base, 'POST', '/api/chat', JSON.stringify({
      projectId: pid, stream: true,
      messages: [{ role: 'user', content: '把每章字数改成 1700' }],
    }));
    const lines = raw.text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const types = lines.map((x) => x.type);
    assert(types.includes('plan') && types.includes('result'), `缺少 plan/result 事件：${types.join(',')}`);
    assert(types.indexOf('plan') < types.indexOf('result'), 'plan 应在 result 之前');
    const result = lines.find((x) => x.type === 'result');
    assert(result.action?.type === 'patch_project' && result.ok, `流式结果动作异常：${JSON.stringify(result.action)}`);
    const proj = JSON.parse((await rawRequest(srv.base, 'GET', `/api/projects/${pid}`)).text).project;
    assert(proj.lengthPlan.wordsPerChapter === 1700, '流式执行后设定未落盘');
    // 直接动作：跳过 LLM，按正常化后的动作执行（自动修复冲突走这条）
    const directRaw = await rawRequest(srv.base, 'POST', '/api/chat', JSON.stringify({
      projectId: pid, stream: true, messages: [],
      action: { type: 'patch_project', patch: { lengthPlan: { wordsPerChapter: 1650 } } },
    }));
    const directLines = directRaw.text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const directRes = directLines.find((x) => x.type === 'result');
    assert(directRes?.ok && directRes.action?.type === 'patch_project', `直接动作执行失败：${JSON.stringify(directRes).slice(0, 200)}`);
    const proj2 = JSON.parse((await rawRequest(srv.base, 'GET', `/api/projects/${pid}`)).text).project;
    assert(proj2.lengthPlan.wordsPerChapter === 1650, '直接动作未落盘');
    // 全量处理：应返回 autoContinue=true 并选下一个可处理的问题（示例书缺第4章大纲）
    const autoRaw = await rawRequest(srv.base, 'POST', '/api/chat', JSON.stringify({
      projectId: pid, stream: true,
      messages: [{ role: 'user', content: '把这些问题都处理完' }],
    }));
    const autoLines = autoRaw.text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const autoRes = autoLines.find((x) => x.type === 'result');
    assert(autoRes?.ok && autoRes.autoContinue === true && autoRes.action?.type === 'outline_one' && autoRes.action.chapter === 4 && autoRes.job?.id, `自动继续计划异常：${JSON.stringify(autoRes).slice(0, 300)}`);
  } finally { srv.child.kill(); try { fs.rmSync(srv.dataDir, { recursive: true, force: true }); } catch {} }
});

await test('书稿助手加固：浮点参数/记账/逻辑大纲修复/修失败不盲目resume/前端熔断', async () => {
  const Assistant = await import('../server/assistant.mjs');
  const Trial = await import('../server/trial.mjs');
  const prevProvider = store.getConfig().provider;
  store.saveConfig({ provider: 'mock' });
  try {
    const seeded = Trial.seedTrial();
    const pid = seeded.project.id;
    const beforeCalls = store.getProject(pid).stats?.calls || 0;
    const beforeLogLen = (store.getProject(pid).usageLog || []).length;

    // 1) 浮点设置不被 Math.round 改歪
    const fp = await Assistant.assistantActionTurn({
      projectId: pid,
      action: { type: 'patch_project', patch: { settings: { autoRepairThreshold: 3.5, autoLoopAcceptScore: 3.85, autoLoopMaxCost: 0.75, autoLoopRounds: 4 } } },
    });
    assert(fp.ok, `浮点参数修改失败：${JSON.stringify(fp)}`);
    const pAfter = store.getProject(pid);
    assert(pAfter.settings.autoRepairThreshold === 3.5, `autoRepairThreshold 被四舍五入：${pAfter.settings.autoRepairThreshold}`);
    assert(pAfter.settings.autoLoopAcceptScore === 3.85, `autoLoopAcceptScore 被四舍五入：${pAfter.settings.autoLoopAcceptScore}`);
    assert(pAfter.settings.autoLoopMaxCost === 0.75, `autoLoopMaxCost 被四舍五入：${pAfter.settings.autoLoopMaxCost}`);
    assert(pAfter.settings.autoLoopRounds === 4, `autoLoopRounds 异常：${pAfter.settings.autoLoopRounds}`);

    // 2) assistantTurn 规划调用写入 project.usageLog 和 stats.calls
    const turnRes = await Assistant.assistantTurn({
      projectId: pid,
      messages: [{ role: 'user', content: '诊断这本书：现在有什么问题？' }],
    });
    assert(turnRes.ok && turnRes.action?.type === 'diagnose', '诊断失败');
    const pAcc = store.getProject(pid);
    assert((pAcc.stats?.calls || 0) > beforeCalls, 'assistantTurn 未计入 stats.calls');
    assert((pAcc.usageLog || []).length > beforeLogLen && pAcc.usageLog.at(-1)?.task === 'assistant_plan', `assistantTurn 未记入 usageLog：${JSON.stringify(pAcc.usageLog?.at(-1))}`);

    // 3) outline_repair 覆盖大纲逻辑硬伤修复（不仅限于规则账本）
    const ch1 = store.getChapter(pid, 1);
    const origLogic = ch1.outline?.logicAudit;
    ch1.outline.logicAudit = {
      ok: false,
      issues: [{ severity: 'high', where: 'beats[0]', why: '物证钥匙尚未取出却已被使用', quote: '', fix: '补齐取出动作' }],
    };
    store.saveChapter(pid, ch1);
    const rep = await Assistant.assistantActionTurn({
      projectId: pid,
      action: { type: 'outline_repair', chapter: 1 },
    });
    assert(rep.ok && /逻辑硬伤/.test(rep.reply), `outline_repair 未触发逻辑硬伤修复：${JSON.stringify(rep).slice(0, 260)}`);
    const ch1After = store.getChapter(pid, 1);
    ch1After.outline.logicAudit = origLogic;
    store.saveChapter(pid, ch1After);

    // 4) autoResolveJob 无法自动修复时绝不盲目 resume
    const resumedIds = [];
    const fakeRunner = {
      jobs: [{
        id: 'j_unfixable', projectId: pid, type: 'chapter', title: '生成第99章', status: 'paused',
        error: '第99章大纲需要作者手工决策主线走向',
        steps: [{ id: 'write', label: '第99章', params: { n: 99 }, status: 'failed', error: '第99章需要人工确认' }],
      }],
      list() { return this.jobs; },
      get(_p, id) { return this.jobs.find((j) => j.id === id) || null; },
      resume(id) { resumedIds.push(id); return this.jobs.find((j) => j.id === id); },
    };
    const unfix = await Assistant.assistantActionTurn({
      projectId: pid,
      action: { type: 'resolve_conflict', jobId: 'j_unfixable' },
      runner: fakeRunner,
    });
    assert(unfix.ok === false && resumedIds.length === 0, `无法修复的任务不应被 resume：${JSON.stringify(unfix)}`);

    // 5) 源码防回归断言：熔断/停止按钮/HTTP流式保活与超时/prompt示例层级
    const st = fs.readFileSync(path.join(ROOT, 'web/js/views/studio.js'), 'utf8');
    assert(/st-stop-auto/.test(st) && /stagnantRounds/.test(st) && /自动处理已熔断/.test(st), 'studio.js 缺少熔断或手动停止控制');
    const idx = fs.readFileSync(path.join(ROOT, 'server/index.mjs'), 'utf8');
    assert(/server\.requestTimeout\s*=\s*0/.test(idx) && /type:\s*'ping'/.test(idx), 'index.mjs 缺少长流超时放开或 ping 保活');
    const apiJs = fs.readFileSync(path.join(ROOT, 'web/js/api.js'), 'utf8');
    assert(/ev\.type === 'ping'/.test(apiJs), 'api.js 未忽略 ping 心跳');
    const pr = fs.readFileSync(path.join(ROOT, 'server/prompts.mjs'), 'utf8');
    assert(/"action":\{"type":"outline_one","chapter":4\},"autoContinue":false/.test(pr), 'prompts.mjs 规则 8 的 autoContinue 示例层级仍未修正');
  } finally { store.saveConfig({ provider: prevProvider }); }
});

await test('书稿助手 Phase 3：长动作 Job 化（repair_chapter/outline_repair/generate_volumes）与长书视野窗口', async () => {
  const Assistant = await import('../server/assistant.mjs');
  // 1) 长书窗口测试：50 章项目，第 45 章有逻辑硬伤 → diagnose 和 snapshot 均必须命中第 45 章
  const longP = store.createProject({ title: '长篇窗口测', premise: '主角在五十章里追查一个跨越十年的账本秘密', lengthPlan: { targetChapters: 50, wordsPerChapter: 1400, volumes: 2 } });
  longP.bible = { logline: '测试长篇', theme: '真相', conflict: '查账', worldRules: [], protagonist: { name: '林七' }, cast: [] };
  longP.volumes = [{ n: 1, title: '卷一', fromChapter: 1, toChapter: 50, goal: '查清真相' }];
  longP.chapters = [];
  for (let n = 1; n <= 50; n++) {
    longP.chapters.push({ n, title: `第${n}章`, status: n <= 44 ? 'drafted' : 'planned', wordCount: n <= 44 ? 1200 : 0 });
    store.saveChapter(longP.id, {
      n, title: `第${n}章`, status: n <= 44 ? 'drafted' : 'planned',
      text: n <= 44 ? '正文内容'.repeat(100) : '',
      wordCount: n <= 44 ? 1200 : 0,
      outline: {
        title: `第${n}章大纲`,
        purpose: '推进主线',
        beats: [{ goal: '调查', turn: '发现线索' }],
        ...(n === 45 ? { logicAudit: { ok: false, issues: [{ severity: 'high', where: 'beats[0]', why: '第45章缺失钥匙却被直接使用' }] } } : {}),
      },
    });
  }
  store.saveProject(longP);
  const longDiag = Assistant.diagnoseProject(longP.id);
  assert(longDiag.issues.some((x) => x.code === 'outline_logic_high' && x.chapter === 45), `50章长篇诊断漏掉第45章逻辑硬伤：${JSON.stringify(longDiag.issues)}`);
  const longSnap = Assistant.projectSnapshot(longP.id, longDiag);
  assert(/第45章/.test(longSnap), `50章长篇快照未包含第45章：${longSnap.slice(-400)}`);

  // 2) HTTP 隔离实例下，repair_chapter / outline_repair / generate_volumes 走 JobRunner 队列并返回 job.id
  const srv = await startTestServer();
  try {
    await rawRequest(srv.base, 'PUT', '/api/config', JSON.stringify({ provider: 'mock' }));
    const seed = JSON.parse((await rawRequest(srv.base, 'POST', '/api/trial/seed', '{}')).text);
    const pid = seed.project.id;
    const waitJob = async (jobId) => {
      const t0 = Date.now();
      for (;;) {
        await new Promise((r) => setTimeout(r, 300));
        const jobs = JSON.parse((await rawRequest(srv.base, 'GET', `/api/projects/${pid}/jobs`)).text).jobs;
        const j = jobs.find((x) => x.id === jobId);
        if (j && ['done', 'failed', 'paused', 'cancelled'].includes(j.status)) return j;
        if (Date.now() - t0 > 60000) throw new Error(`任务超时：${jobId}`);
      }
    };
    const act = async (action) => JSON.parse((await rawRequest(srv.base, 'POST', '/api/chat', JSON.stringify({ projectId: pid, action, messages: [] }))).text);

    const volRes = await act({ type: 'generate_volumes' });
    assert(volRes.ok && volRes.job?.id && volRes.job.type === 'volumes', `generate_volumes 未走 Job：${JSON.stringify(volRes).slice(0, 220)}`);
    const volJob = await waitJob(volRes.job.id);
    assert(volJob.status === 'done', `generate_volumes 任务未完成：${volJob.status} ${volJob.error || ''}`);

    const repRes = await act({ type: 'repair_chapter', chapter: 1 });
    assert(repRes.ok && repRes.job?.id && repRes.job.type === 'repair-chapter', `repair_chapter 未走 Job：${JSON.stringify(repRes).slice(0, 220)}`);
    const repJob = await waitJob(repRes.job.id);
    assert(repJob.status === 'done', `repair_chapter 任务未完成：${repJob.status} ${repJob.error || ''}`);

    const orRes = await act({ type: 'outline_repair', chapter: 1 });
    assert(orRes.ok && orRes.job?.id && orRes.job.type === 'outline-repair', `outline_repair 未走 Job：${JSON.stringify(orRes).slice(0, 220)}`);
    const orJob = await waitJob(orRes.job.id);
    assert(orJob.status === 'done', `outline_repair 任务未完成：${orJob.status} ${orJob.error || ''}`);

    // 3) 源码防回归：regenerateOutlineForRuleConflict 必须纳入 validateOutlineContinuity 校验
    const agSrc = fs.readFileSync(path.join(ROOT, 'server/agents.mjs'), 'utf8');
    const regenBlock = agSrc.slice(agSrc.indexOf('export async function regenerateOutlineForRuleConflict'), agSrc.indexOf('export async function repairOutlineNarrative'));
    assert(/validateOutlineContinuity\(project,\s*ch,\s*\{\s*memory\s*\}\)/.test(regenBlock), 'regenerateOutlineForRuleConflict 缺少 validateOutlineContinuity 校验');
    const repBlock = agSrc.slice(agSrc.indexOf('export async function repairFromReview'), agSrc.indexOf('export async function repairFromReview') + 1600);
    assert(/sevRank/.test(repBlock) && /status !== 'fixed'/.test(repBlock), 'repairFromReview 缺少 high 优先排序或未过滤已修复项');

    // 4) HTTP DELETE /api/library/:pid 端到端删除验证（只删落盘目录，主库项目仍在）
    const libBefore = JSON.parse((await rawRequest(srv.base, 'GET', '/api/library')).text);
    assert(libBefore.works?.some((w) => w.pid === pid), '示例书应已写入作品库');
    const libDel = JSON.parse((await rawRequest(srv.base, 'DELETE', `/api/library/${pid}`)).text);
    assert(libDel.ok && libDel.pid === pid, `HTTP 作品库删除失败：${JSON.stringify(libDel)}`);
    const libAfter = JSON.parse((await rawRequest(srv.base, 'GET', '/api/library')).text);
    assert(!libAfter.works?.some((w) => w.pid === pid), 'HTTP 删除后作品库仍包含该作品');
    const projStill = JSON.parse((await rawRequest(srv.base, 'GET', `/api/projects/${pid}`)).text);
    assert(projStill.ok && projStill.project?.id === pid, '删除作品库后主库项目不应丢失');
  } finally { srv.child.kill(); try { fs.rmSync(srv.dataDir, { recursive: true, force: true }); } catch {} }
});

await test('全栈深度体检修复：min:null/余量正则/备份路径安全/XML清洗/单换行导入/前端P0防回归', async () => {
  const Util = await import('../server/util.mjs');
  const RB = await import('../server/rulebook.mjs');
  const Exp = await import('../server/export.mjs');
  const Imp = await import('../server/importer.mjs');

  // 1) normalizeRulebook 与 buildRuleModel：min: null 不得被 Number(null) 静默变成 0
  const rbNorm = Util.normalizeRulebook({
    principles: ['允许透支信用'],
    state: [{ key: 'credit', label: '信用分', initial: '10', type: 'number', unit: '分', min: null }],
    terms: [{ name: '透支', cost: '信用分-20', effects: [{ key: 'credit', delta: -20 }] }],
  });
  assert(rbNorm.state[0].min === null, `normalizeRulebook 把 min:null 误转为：${rbNorm.state[0].min}`);
  const model = RB.buildRuleModel({ bible: { rulebook: rbNorm } });
  assert(model.states[0].min === null, `buildRuleModel 把 min:null 误转为：${model.states[0].min}`);

  // 2) validateOutlineNarrative：单单位“还剩X层”匹配生效且比对写后账本 next
  const pNar = makeProject('余量正则测试');
  pNar.bible = {
    rulebook: Util.normalizeRulebook({
      principles: ['每次消耗1层'],
      state: [{ key: 'layers', label: '灵盾', initial: '5层', type: 'number', unit: '层', min: 0 }],
      terms: [{ name: '护体', cost: '灵盾-1层', effects: [{ key: 'layers', delta: -1 }] }],
    }),
  };
  const chNarBad = {
    n: 1,
    outline: {
      title: '第1章',
      beats: [{ goal: '护体后还剩2层', turn: '脱险' }],
      ruleOps: [{ op: '护体', cost: '灵盾-1层', state: '灵盾-1' }],
      stateDelta: [{ key: 'layers', delta: -1, reason: '护体消耗' }],
    },
  };
  const narRes = RB.validateOutlineNarrative(pNar, chNarBad, { prior: { layers: 5 }, next: { layers: 4 } });
  assert(!narRes.ok && narRes.issues.some((x) => /还剩2层/.test(x.message)), `单单位余量正则未命中错误：${JSON.stringify(narRes)}`);
  const chNarOk = { ...chNarBad, outline: { ...chNarBad.outline, beats: [{ goal: '护体后还剩4层', turn: '脱险' }] } };
  const narOk = RB.validateOutlineNarrative(pNar, chNarOk, { prior: { layers: 5 }, next: { layers: 4 } });
  assert(narOk.ok, `正确的单单位余量不应误报：${JSON.stringify(narOk)}`);

  // 3) export.xml 清洗 XML 1.0 非法控制字符 + DOCX 含 document.xml.rels
  const cleaned = Exp.xml('你好\x00\x0B\x1F<世界>&');
  assert(cleaned === '你好&lt;世界&gt;&amp;', `xml() 未清洗控制字符：${JSON.stringify(cleaned)}`);
  const docxBuf = Exp.buildDocx({ title: '测试书', premise: '简介' }, [{ n: 1, title: '第一章', text: '第一段\x00内容' }]);
  assert(docxBuf.includes(Buffer.from('word/_rels/document.xml.rels')), 'DOCX 缺少 word/_rels/document.xml.rels');

  // 4) importer：单章标题按 1 章保留 + 单换行长文本自动分段切章
  const oneCh = Imp.splitChapters('第1章 唯一开篇\n这是正文内容。');
  assert(oneCh.detected === 'heading' && oneCh.chapters.length === 1 && oneCh.chapters[0].title === '唯一开篇', `单章标题切分异常：${JSON.stringify(oneCh)}`);
  const singleNl = Array.from({ length: 120 }, (_, i) => `这是第${i + 1}行单换行长文本内容用于测试自动分章。`).join('\n');
  const chunked = Imp.splitChapters(singleNl, { chunkSize: 600 });
  assert(chunked.chapters.length >= 2, `单换行长文本未按单换行切分：${chunked.chapters.length}`);

  // 5) deleteProject 同步清理 chapter_commits（无孤儿记录）
  const dp = makeProject('删库清理测');
  store.addChapterCommit(dp.id, 1, { v: 1, text: 'abc' });
  store.deleteProject(dp.id);
  const orphan = store.db.prepare('SELECT COUNT(*) c FROM chapter_commits WHERE project_id = ?').get(dp.id).c;
  assert(orphan === 0, `deleteProject 残留 chapter_commits：${orphan}`);

  // 6) HTTP POST /api/system/backup 路径穿越拦截
  const srv = await startTestServer();
  try {
    const badBk = await rawRequest(srv.base, 'POST', '/api/system/backup', JSON.stringify({ file: '../outside.db' }));
    assert(badBk.status === 400 || JSON.parse(badBk.text).file?.includes('backup'), `backup 路径穿越未拦截：${badBk.status} ${badBk.text}`);
    const badName = await rawRequest(srv.base, 'POST', '/api/system/backup', JSON.stringify({ file: '..' }));
    assert(badName.status === 400, `backup 非法文件名应返回 400：${badName.status}`);
  } finally { srv.child.kill(); try { fs.rmSync(srv.dataDir, { recursive: true, force: true }); } catch {} }

  // 7) 前端 P0/P1 防回归源码断言
  const writeJs = fs.readFileSync(path.join(ROOT, 'web/js/views/write.js'), 'utf8');
  assert(!/toastAsync\(/.test(writeJs), 'write.js 仍残留未定义 toastAsync');
  const libJs = fs.readFileSync(path.join(ROOT, 'web/js/views/library.js'), 'utf8');
  assert(/id="wr-toc"/.test(libJs), 'library.js 阅读器目录缺少 id="wr-toc"');
  const uiJs = fs.readFileSync(path.join(ROOT, 'web/js/ui.js'), 'utf8');
  assert(/confirm-mask/.test(uiJs), 'ui.js confirmDialog 未使用独立确认遮罩');
  const canonJs = fs.readFileSync(path.join(ROOT, 'web/js/views/canon.js'), 'utf8');
  assert(/if \(!editing\) payload\.state = \{\}/.test(canonJs), 'canon.js 编辑人物卡可能清空 state');
  const progJs = fs.readFileSync(path.join(ROOT, 'web/js/progress.js'), 'utf8');
  assert(/const immediate = !!tickTimer/.test(progJs), 'progress.js 缺少并发进度条立显修复');
  const tlJs = fs.readFileSync(path.join(ROOT, 'web/js/views/timeline.js'), 'utf8');
  assert(/data-tl-del/.test(tlJs), 'timeline.js 缺少删除按钮');

  // 8) 开书对话防连环反问：提示词含强制出卡与换新规则，且 chatBookTurn 在“你来想一个新的”时直接出设定卡
  const prSrc = fs.readFileSync(path.join(ROOT, 'server/prompts.mjs'), 'utf8');
  assert(/本轮强制出卡/.test(prSrc) && /立刻换新/.test(prSrc), 'chatBookMessages 缺少防连环反问规则');
  const Studio = await import('../server/studio.mjs');
  const prevP = store.getConfig().provider;
  store.saveConfig({ provider: 'mock' });
  try {
    const turnNew = await Studio.chatBookTurn({
      messages: [
        { role: 'user', content: '换个主题' },
        { role: 'assistant', content: '你想换哪一层？' },
        { role: 'user', content: '你来想一个新的' },
      ],
    });
    assert(turnNew.ready && turnNew.brief?.title && turnNew.brief?.directions?.length >= 1, `开书对话未直接出卡：${JSON.stringify(turnNew).slice(0, 220)}`);

    // 9) 书名朗朗上口与目标明确升级：可读性门禁 + catchiness 打分 + skipPool + 前端按钮
    assert(N.titleReadable('穿书当账房，我靠平账保命'), '好书名被误杀');
    assert(!N.titleReadable('我今天在仙门后山捡到一本无字天书'), '14+字无停顿憋气长句未拦截');
    assert(!N.titleReadable('我把他的账给的了结着'), '虚词堆砌书名未拦截');
    const sGood = N.titleCatchinessScore('穿书当账房，我靠平账保命', 'shortdrama');
    const sFlat = N.titleCatchinessScore('我不赌天骄输，我赌谁替他去死', 'shortdrama');
    assert(sGood > sFlat + 0.2, `catchiness 区分度不足：good=${sGood} flat=${sFlat}`);
    const freshDraw = await N.generateNamingCandidates({ genre: 'history', platform: 'fanqie', count: 3, titleStyle: 'shortdrama', skipPool: true });
    assert(freshDraw.usage !== null && freshDraw.candidates.length >= 1, `skipPool 未跳过旧池现想：${JSON.stringify(freshDraw).slice(0, 200)}`);
    assert(freshDraw.fromPool === false, `skipPool 现想时 fromPool 应为 false：${freshDraw.fromPool}`);
    const appSrc = fs.readFileSync(path.join(ROOT, 'web/js/app.js'), 'utf8');
    assert(/np-theme-fresh/.test(appSrc) && /skipPool/.test(appSrc), 'app.js 缺少跳过旧池现想按钮');
    assert(/data-np-reject/.test(appSrc) && /namingThemeFeedback/.test(appSrc) && /namingAdopt/.test(appSrc), 'app.js 缺少淘汰/跳过/采纳闭环');
    const stSrc = fs.readFileSync(path.join(ROOT, 'web/js/views/studio.js'), 'utf8');
    assert(/st-reroll-title/.test(stSrc) && /namingAdopt/.test(stSrc), 'studio.js 缺少换顺口书名或采纳回流');
    assert(/lastGlobalPid/.test(stSrc) && /on\('project'/.test(stSrc), 'studio.js 缺少新建/切换项目自动同步上下文');

    // 10) 卡池自进化：一键淘汰移出池并降权、采纳好书名正反馈回流、trimThemePool 自动清洗不顺口旧卡
    const adoptRes = N.recordAdoptedTitle({
      title: '贬谪当县令，我靠修路成首辅',
      premise: '被贬到穷县当县令，他靠修官道收路税一步步杀回中枢成首辅。',
      genre: 'history', platform: 'fanqie',
    });
    assert(adoptRes.ok && adoptRes.catchiness >= 0.75, `采纳好书名评分异常：${JSON.stringify(adoptRes)}`);
    // 往主题池塞一条不过 titleReadable 的旧卡，验证 trimThemePool 自动清洗
    store.db.prepare('INSERT INTO naming_themes (id, genre, platform, title_style, status, score, created_at, last_used_at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('nt_bad_old', 'xuanhuan', 'fanqie', 'shortdrama', 'fresh', 0.5, new Date().toISOString(), '', JSON.stringify({ id: 'nt_bad_old', title: '我把他的账给的了结着还剩半条命的', theme: '旧卡测试', premise: '测试' }));
    N.trimThemePool();
    assert(!store.db.prepare('SELECT id FROM naming_themes WHERE id = ?').get('nt_bad_old'), 'trimThemePool 未自动清洗不顺口旧卡');
    // 测试 rejectThemeCard 一键移出
    store.db.prepare('INSERT INTO naming_themes (id, genre, platform, title_style, status, score, created_at, last_used_at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('nt_reject_1', 'xuanhuan', 'fanqie', 'shortdrama', 'fresh', 0.6, new Date().toISOString(), '', JSON.stringify({ id: 'nt_reject_1', title: '开局当杂役，我靠扫地成圣', theme: '测试淘汰', premise: '测试' }));
    const rej = N.rejectThemeCard({ id: 'nt_reject_1', remove: true });
    assert(rej.ok && rej.removed === 1 && !store.db.prepare('SELECT id FROM naming_themes WHERE id = ?').get('nt_reject_1'), `rejectThemeCard 未移出主题卡：${JSON.stringify(rej)}`);

    // 11) mustAvoid 不误伤单字词干 + 扫描多处出现；物证/关系删除支持
    const pMa = makeProject('mustAvoid 精校');
    const memMa = store.getMemory(pMa.id);
    const maNoHit = runChecks({
      project: pMa,
      chapter: { n: 1, outline: { mustAvoid: ['不写老周开口', '不写老周当众认错'] } },
      text: '老周开了门，转身走进当铺后院，始终一言未发。',
      memory: memMa,
    });
    assert(!maNoHit.flags.some((f) => f.type === 'must_avoid'), `单字词干误伤：${JSON.stringify(maNoHit.flags)}`);
    const maMulti = runChecks({
      project: pMa,
      chapter: { n: 1, outline: { mustAvoid: ['不写老周开口'] } },
      text: `老周站在巷口抽烟。${'雨点打在青石板上，街巷里静悄悄的。'.repeat(12)}过了半晌，老周终于开口说了实话。`,
      memory: memMa,
    });
    assert(maMulti.flags.some((f) => f.type === 'must_avoid'), '人名第二次出现时的 mustAvoid 未命中');
    assert(/data-del-prop/.test(canonJs) && /data-del-rel/.test(canonJs), 'canon.js 缺少物证/关系删除按钮');
  } finally { store.saveConfig({ provider: prevP }); }
});

await test('verdict：must_avoid 告警必须触发定点修复（FC-003）', async () => {
  const V = await importFile('server/verdict.mjs');
  const res = V.decideVerdict({
    review: { composite: 3.8, issues: [], ruleAudit: { failed: [] } },
    flags: [{ type: 'must_avoid', severity: 'high', detail: '违反禁忌词' }],
    settings: { autoLoopAcceptScore: 3.6, autoLoopRewriteBelow: 2.8 },
  });
  assert(res.verdict === 'polish', `must_avoid 应触发 polish 而非 ${res.verdict}`);
});

await test('autoRepairOnHigh 门禁：高分但有已核验 high/阻断时触发，编造引文不误触发（FC-003）', async () => {
  const P = await importFile('server/pipeline.mjs');
  const pDef = makeProject('autoRepairOnHigh 默认值');
  assert(pDef.settings?.autoRepairOnHigh === true, `默认应开启 autoRepairOnHigh：${pDef.settings?.autoRepairOnHigh}`);

  // autoLoop: false, autoRepair: true, threshold: 3.2，综合分 3.8（高于阈值）但有 1 条已核验且唯一 high → 触发修复
  const pHigh = makeProject('FC-003 高危触发', { settings: { autoLoop: false, autoRepair: true, autoRepairThreshold: 3.2 } });
  const rTrigger = P.evalAutoRepairTrigger({
    review: {
      composite: 3.8,
      issues: [{ severity: 'high', quote: '原文句', quoteVerified: true, quoteUnique: true }],
      ruleAudit: { failed: [] },
    },
    threshold: pHigh.settings.autoRepairThreshold,
    repairOnHigh: pHigh.settings.autoRepairOnHigh !== false,
  });
  assert(rTrigger.trigger && rTrigger.hasHighOrBlocking && !rTrigger.lowScore, `高分+已核验 high 应触发修复：${JSON.stringify(rTrigger)}`);
  assert(rTrigger.verifiedHighs === 1 && rTrigger.maxIssues === 3, `计数/maxIssues 异常：${JSON.stringify(rTrigger)}`);
  assert(/高危\/阻断自动修复/.test(rTrigger.reason), `触发原因文案异常：${rTrigger.reason}`);

  // 综合分 3.8 + 1 条 quoteVerified: false（审校编造引文）的 high → 不误触发
  const rFake = P.evalAutoRepairTrigger({
    review: {
      composite: 3.8,
      issues: [{ severity: 'high', quote: '不存在的句子', quoteVerified: false, quoteUnique: false }],
      ruleAudit: { failed: [] },
    },
    threshold: 3.2,
    repairOnHigh: true,
  });
  assert(!rFake.trigger && rFake.verifiedHighs === 0, `编造引文 high 不得误触发修复：${JSON.stringify(rFake)}`);

  // 综合分 3.8 + 1 条 quoteUnique: false（非唯一引文）→ 不误触发
  const rNonUnique = P.evalAutoRepairTrigger({
    review: {
      composite: 3.8,
      issues: [{ severity: 'high', quote: '重复句', quoteVerified: true, quoteUnique: false }],
      ruleAudit: { failed: [] },
    },
    threshold: 3.2,
    repairOnHigh: true,
  });
  assert(!rNonUnique.trigger && rNonUnique.verifiedHighs === 0, `非唯一引文 high 不得误触发修复：${JSON.stringify(rNonUnique)}`);

  // 综合分 3.8 + 1 项 blocking 规则未过 → 触发修复
  const rBlock = P.evalAutoRepairTrigger({
    review: {
      composite: 3.8,
      issues: [],
      ruleAudit: { failed: [{ id: 'ledger', name: '账本', blocking: true }] },
    },
    threshold: 3.2,
    repairOnHigh: true,
  });
  assert(rBlock.trigger && rBlock.blockingCount === 1, `高分+阻断规则应触发修复：${JSON.stringify(rBlock)}`);

  // 显式关闭 autoRepairOnHigh 后，高分+已核验 high 不触发
  const rOff = P.evalAutoRepairTrigger({
    review: {
      composite: 3.8,
      issues: [{ severity: 'high', quote: '原文句', quoteVerified: true, quoteUnique: true }],
      ruleAudit: { failed: [] },
    },
    threshold: 3.2,
    repairOnHigh: false,
  });
  assert(!rOff.trigger, `关闭 autoRepairOnHigh 后不应触发：${JSON.stringify(rOff)}`);

  // 多条已核验 high + blocking 时 maxIssues 放宽且封顶 8
  const rCap = P.evalAutoRepairTrigger({
    review: {
      composite: 3.8,
      issues: Array.from({ length: 7 }, (_, i) => ({ severity: 'high', quote: `句${i}`, quoteVerified: true, quoteUnique: true })),
      ruleAudit: { failed: [{ id: 'a', blocking: true }, { id: 'b', blocking: true }, { id: 'c', blocking: true }] },
    },
    threshold: 3.2,
    repairOnHigh: true,
  });
  assert(rCap.maxIssues === 8, `maxIssues 应封顶 8：${rCap.maxIssues}`);

  // 低分时依然触发低分自动修复
  const rLow = P.evalAutoRepairTrigger({
    review: { composite: 2.9, issues: [], ruleAudit: { failed: [] } },
    threshold: 3.2,
    repairOnHigh: false,
  });
  assert(rLow.trigger && rLow.lowScore && rLow.reason === '低分自动修复', `低分应触发低分修复：${JSON.stringify(rLow)}`);

  // autoStop：开启 autoRepairOnHigh 且 autoRepairPause !== false 时，修复后仍残留已核验 high/阻断也应暂停
  const sHighRes = P.evalAutoRepairStop({
    n: 1,
    review: {
      composite: 3.8,
      issues: [{ severity: 'high', quote: '原句', quoteVerified: true, quoteUnique: true }],
      ruleAudit: { failed: [{ id: 'ledger', blocking: true }] },
    },
    threshold: 3.2,
    autoRepair: true,
    repairOnHigh: true,
    autoRepairPause: true,
    repairResult: { before: 3.8, after: 3.8 },
  });
  assert(sHighRes && /1 条已核验 high/.test(sHighRes) && /1 项阻断/.test(sHighRes), `残留 high/阻断未暂停或缺少计数：${sHighRes}`);
  const sFakeRes = P.evalAutoRepairStop({
    n: 1,
    review: {
      composite: 3.8,
      issues: [{ severity: 'high', quote: '编造', quoteVerified: false, quoteUnique: false }],
      ruleAudit: { failed: [] },
    },
    threshold: 3.2,
    autoRepair: true,
    repairOnHigh: true,
    autoRepairPause: true,
    repairResult: null,
  });
  assert(sFakeRes === null, `仅残留编造引文 high 不应暂停：${sFakeRes}`);
  const sPauseOff = P.evalAutoRepairStop({
    n: 1,
    review: {
      composite: 3.8,
      issues: [{ severity: 'high', quote: '原句', quoteVerified: true, quoteUnique: true }],
      ruleAudit: { failed: [] },
    },
    threshold: 3.2,
    autoRepair: true,
    repairOnHigh: true,
    autoRepairPause: false,
    repairResult: { before: 3.8, after: 3.8 },
  });
  assert(sPauseOff === null, `autoRepairPause=false 时不应暂停：${sPauseOff}`);

  // 接线防回归：pipeline 使用 evalAutoRepairTrigger/evalAutoRepairStop、assistant 白名单含 autoRepairOnHigh、concept.js 有开关
  const pipeSrc = fs.readFileSync(path.join(ROOT, 'server/pipeline.mjs'), 'utf8');
  assert(/evalAutoRepairTrigger\(/.test(pipeSrc) && /evalAutoRepairStop\(/.test(pipeSrc) && /autoRepairOnHigh/.test(pipeSrc) && /effectiveApplied/.test(pipeSrc), 'pipeline.mjs 未正确接入 evalAutoRepairTrigger/evalAutoRepairStop 或 effectiveApplied');
  const idxSrc = fs.readFileSync(path.join(ROOT, 'server/index.mjs'), 'utf8');
  assert(/const DATA_BACKUP = path\.join\(DATA, 'backups'\)/.test(idxSrc), 'server/index.mjs DATA_BACKUP 仍硬编码 ROOT/data');
  const astSrc = fs.readFileSync(path.join(ROOT, 'server/assistant.mjs'), 'utf8');
  assert(/autoRepairOnHigh/.test(astSrc), 'assistant.mjs applyProjectPatch 缺少 autoRepairOnHigh');
  const cptSrc = fs.readFileSync(path.join(ROOT, 'web/js/views/concept.js'), 'utf8');
  assert(/tp-autorepair-high/.test(cptSrc) && /autoRepairOnHigh/.test(cptSrc), 'concept.js 缺少 tp-autorepair-high 复选框');
  const agSrc = fs.readFileSync(path.join(ROOT, 'server/agents.mjs'), 'utf8');
  assert(/proseMaxTokens\(ctx\.targetWords\)/.test(agSrc), 'agents.mjs 未复用 proseMaxTokens');
});

await test('FC-008 修复提示去补丁味 + 大纲反向联动自检 + assistant autoLoopPreferPolish 白名单', async () => {
  const P2 = await importFile('server/prompts.mjs');
  const p = makeProject('FC-008 提示词');
  p.bible = { rulebook: { principles: ['测试公理'], state: [], terms: [] } };
  const om = P2.outlineMessages({ project: p, bibleBlock: '', volumeBlock: '', contextBlock: '', fingerprintBlock: '', chapterN: 1 })[1].content;
  assert(/反向联动自检/.test(om) && /禁止凭空写/.test(om), 'outlineMessages 缺少 stateDelta↔ruleOps 反向联动自检');
  const wm = P2.writeMessages({ project: p, bibleBlock: '', volumeBlock: '', outlineBlock: '', contextBlock: '', targetWords: 1400 })[1].content;
  assert(/去补丁味/.test(wm) && /说明书旁白/.test(wm), 'writeMessages 缺少账本融入去补丁味约束');
  const rm = P2.repairMessages({
    project: p, chapter: { n: 1 }, text: '测试正文',
    issues: [{ quote: '测试正文', why: '测试', fix: '测试' }], flags: [],
    bibleBlock: '', characterBlock: '', templateBlock: '',
  })[1].content;
  assert(/最小侵入、严禁补丁味/.test(rm) && /叙述者旁白解释句/.test(rm), 'repairMessages 缺少去补丁味最小侵入约束');
  const astSrc = fs.readFileSync(path.join(ROOT, 'server/assistant.mjs'), 'utf8');
  assert(/autoLoopPreferPolish/.test(astSrc), 'assistant.mjs applyProjectPatch 缺少 autoLoopPreferPolish 白名单');
});

console.log(`
结果：${passed} 通过，${failed} 失败`);
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
process.exit(failed ? 1 : 0);
