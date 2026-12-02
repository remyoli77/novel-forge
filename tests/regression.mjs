/**
 * 墨炉回归测试（零依赖，Node 24+）
 * 覆盖：规则账本、卷里程碑查重、卷提示词、事实冲突、密钥隔离、长度补写、修稿补写。
 *
 * 运行：npm test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-forge-test-'));
process.env.NOVEL_DB = path.join(TMP, 'test.db');
process.env.NOVEL_SECRETS = path.join(TMP, 'secrets.json');

const importFile = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const store = await importFile('server/store.mjs');
const A = await importFile('server/agents.mjs');
const P = await importFile('server/prompts.mjs');
const rb = await importFile('server/rulebook.mjs');
const { runChecks } = await importFile('server/checks.mjs');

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

await test('卷提示词要求足够关键事件', async () => {
  const p = makeProject('提示词测试');
  const content = P.volumesMessages({ project: p, bibleBlock: '', volumeCount: 4, targetChapters: 60, templateBlock: '' })[1].content;
  assert(content.includes('每 2 章至少 1 个'), '缺少每 2 章要求');
  assert(content.includes('7–10'), '缺少 7–10 建议');
});

console.log('\n[3] 一致性');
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

await test('修稿可用 inserts 补写缺失', async () => {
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
  const ch = store.getChapter(p.id, 1);
  assert(r.applied.some((x) => x.insert === true), `没有 insert：${JSON.stringify(r.applied)}`);
  assert(r.reverted === false, '不应回退');
  assert(ch.text.includes('他低头看了一眼'), `正文未补写：${ch.text}`);
});

console.log(`\n结果：${passed} 通过，${failed} 失败`);
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
process.exit(failed ? 1 : 0);
