/**
 * 小说 Agent 评测器（隔离 Mock 环境）
 *
 * 目的：不只测“代码能不能跑”，而是按 Agent 能力维度跑一条完整创作链：
 * 开书 → 分卷 → 3 章大纲 → 2 章正文 → 审校 → 全量修复 → 记忆/上下文/链条/命名/导出。
 *
 * 运行：npm run eval:agent
 * 报告：eval/reports/latest.json / latest.md
 *
 * 注意：Mock 模式只验证系统行为与一致性门禁，不代表真实文笔质量；
 * 真实模型评估应另建 gold set，不能拿 Mock 分数当作品质量。
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMP = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-forge-eval-'));
const DATA = path.join(TEMP, 'data');
const DB = path.join(DATA, 'eval.db');
const SECRETS = path.join(DATA, '.local-secrets.json');
fs.mkdirSync(DATA, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round = (n, d = 2) => Math.round((Number(n) || 0) * 10 ** d) / 10 ** d;
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

async function freePort() {
  const srv = net.createServer();
  await new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', resolve);
  });
  const port = srv.address().port;
  await new Promise((resolve) => srv.close(resolve));
  return port;
}

const port = await freePort();
const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs')], {
  cwd: ROOT,
  env: {
    ...process.env,
    PORT: String(port),
    NOVEL_DATA_DIR: DATA,
    NOVEL_DB: DB,
    NOVEL_SECRETS: SECRETS,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});
let stdout = '';
let stderr = '';
child.stdout.on('data', (d) => { stdout += d; });
child.stderr.on('data', (d) => { stderr += d; });

const API = `http://127.0.0.1:${port}/api`;
async function j(pathname, opts = {}) {
  const { allowNotOk = false, ...fetchOpts } = opts;
  const res = await fetch(API + pathname, {
    headers: { 'content-type': 'application/json' },
    ...fetchOpts,
    body: fetchOpts.body ? JSON.stringify(fetchOpts.body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!res.ok || (!allowNotOk && data?.ok === false)) {
    throw new Error(`${pathname} → ${res.status} ${(data?.error || text).slice(0, 400)}`);
  }
  return data;
}

async function waitHealth() {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (child.exitCode != null) throw new Error('服务提前退出');
    try {
      const r = await fetch(`${API}/health`);
      if (r.ok) return r.json();
    } catch {}
    await sleep(250);
  }
  throw new Error('服务启动超时');
}

async function waitJob(projectId, jobId, timeout = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    await sleep(400);
    const jobs = (await j(`/projects/${projectId}/jobs`)).jobs || [];
    const job = jobs.find((x) => x.id === jobId);
    if (job && ['done', 'failed', 'cancelled', 'paused'].includes(job.status)) return job;
  }
  throw new Error(`任务超时：${jobId}`);
}

async function waitJobDone(projectId, jobId) {
  let job = await waitJob(projectId, jobId);
  if (job.status === 'paused') {
    await j(`/jobs/${job.id}/resume`, { method: 'POST' });
    job = await waitJob(projectId, jobId);
  }
  return job;
}

const report = {
  at: new Date().toISOString(),
  env: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    provider: 'mock',
    mode: 'isolated',
  },
  checks: [],
  metrics: {},
  errors: [],
  warnings: [],
};
const check = (id, label, pass, value, { critical = true } = {}) => {
  const row = { id, label, pass: !!pass, value, critical };
  report.checks.push(row);
  if (!row.pass) {
    (critical ? report.errors : report.warnings).push(`${label}：${JSON.stringify(value)}`);
  }
  return row;
};

let finished = false;
async function cleanup() {
  if (finished) return;
  finished = true;
  if (child.exitCode == null) {
    child.kill();
    await Promise.race([once(child, 'exit'), sleep(4000)]);
  }
  if (child.exitCode == null) child.kill('SIGKILL');
  await Promise.race([once(child, 'exit'), sleep(2000)]);
  try { fs.rmSync(TEMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
}

const started = Date.now();
try {
  const health = await waitHealth();
  check('health', '隔离服务健康', health?.ok === true, health);
  check('mock', '使用 Mock 提供方', health?.provider === 'mock', health?.provider);

  const created = await j('/projects', {
    method: 'POST',
    body: {
      title: 'EVAL_AGENT',
      premise: '一个能典当记忆的当铺，掌柜每晚只做三笔生意。',
      genre: 'mystery',
      styles: ['cold', 'cinematic'],
      pov: 'third-limited',
      platform: 'zhihu',
      lengthPlan: { targetChapters: 6, wordsPerChapter: 1400, volumes: 2 },
    },
  });
  const project = created.project;
  check('project', '创建项目', !!project?.id, project?.id);

  const dirs = await j(`/projects/${project.id}/directions`, {
    method: 'POST',
    body: { premise: '一个能典当记忆的当铺，掌柜每晚只做三笔生意。' },
  });
  check('directions', '生成方向卡', (dirs.directions || []).length >= 2, (dirs.directions || []).length);
  const direction = dirs.directions?.[0];

  const bootJob = await j(`/projects/${project.id}/jobs`, {
    method: 'POST',
    body: { type: 'bootstrap', direction, outlineCount: 3 },
  });
  const boot = await waitJobDone(project.id, bootJob.job.id);
  check('bootstrap', '开书任务完成', boot.status === 'done', boot.status);
  check('bootstrap_steps', '开书步骤全部完成', (boot.steps || []).every((s) => s.status === 'done'), (boot.steps || []).map((s) => s.status));

  const proj = (await j(`/projects/${project.id}`)).project;
  const outlines = (proj.chapters || []).filter((c) => c.n <= 3 && c.hasOutline).length;
  check('outlines', '前 3 章大纲齐全', outlines === 3, `${outlines}/3`);
  check('volumes', '分卷已生成', (proj.volumes || []).length >= 1, (proj.volumes || []).length);

  for (const n of [1, 2]) {
    const w = await j(`/projects/${project.id}/chapters/${n}/write`, { method: 'POST', body: {} });
    const wj = await waitJobDone(project.id, w.job.id);
    check(`write_${n}`, `第 ${n} 章正文完成`, wj.status === 'done', wj.status);
  }
  const ch1 = (await j(`/projects/${project.id}/chapters/1`)).chapter;
  const ch2 = (await j(`/projects/${project.id}/chapters/2`)).chapter;
  const written = [ch1, ch2].filter((c) => (c?.wordCount || 0) > 0).length;
  check('written', '至少 2 章有正文', written >= 2, `${written}/2`);

  const chainBefore = await j(`/projects/${project.id}/chain`, { allowNotOk: true });
  check('chain_before', '修复前链条完整', chainBefore.ok === true, chainBefore.summary || chainBefore.firstBreak);

  const review = (await j(`/projects/${project.id}/chapters/1/review`, { method: 'POST' })).review;
  check('review', '审校完成', review?.composite != null, review?.composite);
  check('review_score', 'Mock 审校综合分 ≥ 3.0', (review?.composite || 0) >= 3.0, review?.composite, { critical: false });
  check('review_quotes', '审校引文核验', (review?.quoteAudit?.verified || 0) >= 1, review?.quoteAudit);

  let repair = null;
  try {
    repair = await j(`/projects/${project.id}/chapters/1/repair`, { method: 'POST', body: {} });
    check('repair', '全量修复返回审计', typeof repair.reverted === 'boolean' && Array.isArray(repair.applied), {
      reverted: repair.reverted, applied: repair.applied?.length, fixed: repair.fixed,
    });
    check('repair_audit', '修复审计含剩余/新问题', repair.remaining === null || typeof repair.remaining === 'number', {
      remaining: repair.remaining, newIssues: repair.newIssues,
    });
    check('repair_effective', '修复至少验证 1 处', (repair.fixed || 0) > 0, {
      fixed: repair.fixed, applied: repair.applied?.length, remaining: repair.remaining,
    }, { critical: false });
    if (repair.reverted) report.warnings.push(`修复被回退：${repair.revertReason || ''}`);
  } catch (e) {
    check('repair', '全量修复返回审计', false, e.message);
  }

  let memoryRefresh = null;
  try {
    memoryRefresh = await j(`/projects/${project.id}/chapters/1/chronicle`, { method: 'POST' });
    check('memory_refresh', '修复后重算记忆', !!memoryRefresh.memory, {
      summaries: memoryRefresh.memory?.summaries?.length,
      facts: memoryRefresh.memory?.facts?.length,
    });
  } catch (e) {
    check('memory_refresh', '修复后重算记忆', false, e.message);
  }
  const chainAfter = await j(`/projects/${project.id}/chain`, { allowNotOk: true });
  check('chain_after', '修复后链条恢复', chainAfter.ok === true, chainAfter.summary || chainAfter.firstBreak);

  const mem = await j(`/projects/${project.id}/memory`);
  check('memory', '记忆摘要覆盖已写章节', (mem.memory?.summaries || []).length >= written, (mem.memory?.summaries || []).length);
  const ctx = await j(`/projects/${project.id}/context?n=2`);
  check('context', '上下文未超预算', ctx.totalTokens <= ctx.budget, `${ctx.totalTokens}/${ctx.budget}`);

  const naming = await j('/naming/instant', {
    method: 'POST',
    body: { genre: 'mystery', platform: 'zhihu', count: 3 },
  });
  const titles = (naming.candidates || []).map((c) => c.title).filter(Boolean);
  check('naming', '命名候选 3 条', titles.length === 3, titles);
  check('naming_unique', '命名候选不重复', new Set(titles).size === titles.length, titles);

  const cover = await (await fetch(`${API}/projects/${project.id}/cover?w=1200`)).text();
  check('cover', '封面 SVG', /<svg/.test(cover) && /1200/.test(cover), cover.length);
  const exp = await (await fetch(`${API}/projects/${project.id}/export?format=md&all=1`)).text();
  check('export', 'Markdown 导出', exp.length > 0, exp.length);

  report.metrics = {
    durationMs: Date.now() - started,
    chapters: written,
    outlines,
    volumes: (proj.volumes || []).length,
    composite: review?.composite ?? null,
    reviewIssues: review?.issues?.length ?? 0,
    quoteVerified: review?.quoteAudit?.verified ?? 0,
    repairApplied: repair?.applied?.length ?? 0,
    repairReverted: repair?.reverted ?? null,
    repairFixed: repair?.fixed ?? null,
    memoryRefresh: !!memoryRefresh?.memory,
    chainBefore: chainBefore.ok === true,
    chainAfter: chainAfter.ok === true,
    memorySummaries: (mem.memory?.summaries || []).length,
    contextTokens: ctx.totalTokens,
    contextBudget: ctx.budget,
    namingTitles: titles,
    cost: round(proj.stats?.cost, 4),
    tokens: proj.stats?.tokens ?? 0,
    calls: proj.stats?.calls ?? 0,
  };
} catch (e) {
  report.errors.push(`执行失败：${e.message}`);
  report.errors.push(stderr.slice(-800));
} finally {
  await cleanup();
}

const critical = report.checks.filter((c) => c.critical);
const passed = report.checks.filter((c) => c.pass).length;
const criticalPassed = critical.filter((c) => c.pass).length;
report.summary = {
  pass: report.errors.length === 0 && criticalPassed === critical.length,
  passed,
  total: report.checks.length,
  criticalPassed,
  criticalTotal: critical.length,
  score: report.checks.length ? round((passed / report.checks.length) * 100, 1) : 0,
  warnings: report.warnings.length,
  errors: report.errors.length,
};

const outDir = path.join(ROOT, 'eval', 'reports');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'latest.json'), JSON.stringify(report, null, 2));
const rows = report.checks.map((c) => `| ${c.pass ? '✅' : '❌'} | ${c.label} | ${typeof c.value === 'object' ? JSON.stringify(c.value) : c.value} |`).join('\n');
const md = `# 小说 Agent 评测报告

- 时间：${report.at}
- 环境：Node ${report.env.node} / ${report.env.platform} / ${report.env.provider}
- 结果：**${report.summary.pass ? '通过' : '未通过'}** · ${report.summary.criticalPassed}/${report.summary.criticalTotal} 关键项 · 总分 ${report.summary.score}
- 耗时：${report.metrics.durationMs ? (report.metrics.durationMs / 1000).toFixed(1) + 's' : '—'}
- 成本：${report.metrics.cost ?? '—'} · tokens ${report.metrics.tokens ?? '—'}

| 状态 | 检查项 | 值 |
|---|---|---|
${rows}

## 指标

\`\`\`json
${JSON.stringify(report.metrics, null, 2)}
\`\`\`

## 说明

Mock 模式只验证系统行为与一致性门禁，不代表真实文笔质量。真实模型评估应另建 gold set，并固定模型版本、温度与提示词。
`;
fs.writeFileSync(path.join(outDir, 'latest.md'), md);
console.log(md);
process.exit(report.summary.pass ? 0 : 1);
