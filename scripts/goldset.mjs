#!/usr/bin/env node
/**
 * 真实模型 gold set 基线：固定设定 + 固定章数，跨次跑同一套流程，记录可对比指标。
 *
 * 用法（服务器需已配置真实模型）：
 *   node scripts/goldset.mjs --api http://127.0.0.1:4477/api --chapters 3 --label deepseek-flash
 *   node scripts/goldset.mjs --api ... --keep            # 保留项目，便于人工读稿
 *
 * 输出：data/goldset-runs/<时间>-<label>.json，并打印一张对照表。
 * 指标：每章综合分 / high 数 / 规则阻断 / 字数 / 耗时 / tokens，附均值与总耗时。
 */
import fs from 'node:fs';
import path from 'node:path';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
};

const API = String(arg('api', 'http://127.0.0.1:4477/api')).replace(/\/+$/, '');
const CHAPTERS = Math.max(1, Math.min(6, Number(arg('chapters', 3)) || 3));
const LABEL = String(arg('label', 'default')).replace(/[^\w.-]+/g, '-');
const KEEP = arg('keep', false) === true;
const AUTO_LOOP = arg('autoloop', false) === true;
const GOLD = {
  title: 'GOLDSET_MEMORY_PAWN',
  premise: '一个能典当记忆的当铺，掌柜每晚只做三笔生意；第七位客人递来的死当票，竟写着掌柜自己的名字。',
  genre: 'mystery',
  styles: ['cold', 'cinematic'],
  pov: 'third-limited',
  platform: 'zhihu',
  lengthPlan: { targetChapters: 6, wordsPerChapter: 1400, volumes: 2 },
  // 基线默认单轮审校（可复现、成本可控）；--autoloop 才跑完整闭环
  settings: { autoLoop: AUTO_LOOP, autoRepair: false },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = async (p, opts = {}) => {
  const res = await fetch(`${API}${p}`, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!res.ok || (data.ok === false && data.error)) throw new Error(`${p} ${res.status} ${data.error || text.slice(0, 200)}`);
  return data;
};

async function waitJob(projectId, jobId, { timeoutMs = 30 * 60000 } = {}) {
  const started = Date.now();
  for (;;) {
    const { jobs } = await j(`/projects/${projectId}/jobs`);
    const job = jobs.find((x) => x.id === jobId) || jobs[jobs.length - 1];
    if (!job) throw new Error('任务消失');
    if (['done', 'failed', 'paused', 'cancelled'].includes(job.status)) return job;
    if (Date.now() - started > timeoutMs) throw new Error(`任务超时（${job.status}）`);
    await sleep(2500);
  }
}

const main = async () => {
  const health = await j('/health');
  if (health.provider === 'mock') {
    console.error('拒绝运行：当前服务是 Mock 提供方。gold set 需要真实模型，否则指标没有意义。');
    process.exit(2);
  }
  console.log(`gold set @ ${API} · provider=${health.provider} · ${CHAPTERS} 章 · label=${LABEL}`);

  const { project } = await j('/projects', { method: 'POST', body: GOLD });
  console.log(`项目 ${project.id} 已创建`);

  const boot = await j(`/projects/${project.id}/jobs`, {
    method: 'POST',
    body: { type: 'bootstrap', direction: null, outlineCount: CHAPTERS },
  });
  const bootJob = await waitJob(project.id, boot.job.id);
  if (bootJob.status !== 'done') throw new Error(`开书失败：${bootJob.error || bootJob.status}`);
  console.log(`开书完成（${Math.round((Date.parse(bootJob.updatedAt) - Date.parse(bootJob.createdAt)) / 1000)}s）`);

  const rows = [];
  const t0 = Date.now();
  for (let n = 1; n <= CHAPTERS; n++) {
    const started = Date.now();
    const { job } = await j(`/projects/${project.id}/chapters/${n}/write`, {
      method: 'POST',
      body: { review: true, chronicle: true },
    });
    const done = await waitJob(project.id, job.id);
    const { chapter } = await j(`/projects/${project.id}/chapters/${n}`);
    const review = chapter?.review || {};
    const failed = (review.ruleAudit?.failed || []).filter((x) => x.blocking).map((x) => x.id);
    const row = {
      n,
      status: done.status,
      error: done.error || '',
      composite: typeof review.composite === 'number' ? review.composite : null,
      high: (review.issues || []).filter((x) => x.severity === 'high').length,
      blocking: failed,
      words: chapter?.wordCount || 0,
      seconds: Math.round((Date.now() - started) / 1000),
      tokens: (done.tokens || 0) || 0,
    };
    rows.push(row);
    console.log(`第${n}章 ${row.status} ${row.composite ?? '—'}/5 · high ${row.high} · ${row.words} 字 · ${row.seconds}s${failed.length ? ` · 阻断 ${failed.join('+')}` : ''}`);
    if (row.status !== 'done') break;
  }

  const { project: finalProject } = await j(`/projects/${project.id}`);
  const scored = rows.filter((r) => typeof r.composite === 'number');
  const summary = {
    label: LABEL,
    api: API,
    provider: health.provider,
    at: new Date().toISOString(),
    chapters: rows.length,
    avgComposite: scored.length ? Math.round((scored.reduce((a, r) => a + r.composite, 0) / scored.length) * 100) / 100 : null,
    totalHigh: rows.reduce((a, r) => a + r.high, 0),
    blockedChapters: rows.filter((r) => r.blocking.length).length,
    avgWords: rows.length ? Math.round(rows.reduce((a, r) => a + r.words, 0) / rows.length) : 0,
    totalSeconds: Math.round((Date.now() - t0) / 1000),
    tokens: finalProject?.stats?.tokens || 0,
    cost: finalProject?.stats?.cost || 0,
    rows,
  };

  const dir = path.join(process.cwd(), 'data', 'goldset-runs');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${LABEL}.json`);
  fs.writeFileSync(file, JSON.stringify({ gold: GOLD, summary }, null, 2));

  console.log('\n=== 汇总 ===');
  console.log(`平均综合分 ${summary.avgComposite ?? '—'}/5 · high 合计 ${summary.totalHigh} · 有阻断 ${summary.blockedChapters}/${summary.chapters} 章`);
  console.log(`平均字数 ${summary.avgWords} · 总耗时 ${summary.totalSeconds}s · tokens ${summary.tokens} · 成本 ${summary.cost}`);
  console.log(`已写入 ${file}`);

  if (!KEEP) {
    await j(`/projects/${project.id}`, { method: 'DELETE' });
    console.log('项目已删除（加 --keep 可保留读稿）');
  } else {
    console.log(`项目保留：${project.id}`);
  }
};

main().catch((e) => {
  console.error(`gold set 失败：${e.message}`);
  process.exit(1);
});
