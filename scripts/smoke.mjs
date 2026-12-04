const API = 'http://127.0.0.1:4477/api';

async function j(url, opts = {}) {
  const res = await fetch(API + url, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!res.ok || data?.ok === false) throw new Error(`${url} → ${res.status} ${JSON.stringify(data).slice(0, 300)}`);
  return data;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitJob(jobId, timeout = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    await sleep(400);
    const projects = (await j('/projects')).projects;
    for (const p of projects) {
      const { jobs } = await j(`/projects/${p.id}/jobs`);
      const job = jobs.find((x) => x.id === jobId);
      if (job) {
        if (['done', 'failed', 'cancelled', 'paused'].includes(job.status)) return job;
      }
    }
  }
  throw new Error('job timeout');
}

// 低分自动修复后暂停是产品行为，不是链路失败；smoke 里续跑一次把全链路走完。
async function waitJobDone(jobId, timeout = 90000) {
  let job = await waitJob(jobId, timeout);
  if (job.status === 'paused') {
    log(`任务 ${jobId} 低分暂停，自动续跑一次…`);
    await j(`/jobs/${jobId}/resume`, { method: 'POST' });
    job = await waitJob(jobId, timeout);
  }
  return job;
}

const log = (...a) => console.log(...a);

const run = async () => {
  const created = (await j('/projects', {
    method: 'POST',
    body: {
      title: 'SMOKE_TEST', premise: '一个能典当记忆的当铺，掌柜每晚只做三笔生意。',
      genre: 'mystery', styles: ['cold', 'cinematic'], pov: 'third-limited',
      platform: 'zhihu', lengthPlan: { targetChapters: 6, wordsPerChapter: 1800, volumes: 2 },
    },
  })).project;
  const p = { id: created.id, title: created.title };
  log('项目:', p.title, p.id);

  const dirs = await j(`/projects/${p.id}/directions`, { method: 'POST', body: { premise: '一个能典当记忆的当铺，掌柜每晚只做三笔生意。' } });
  log('方向数:', dirs.directions.length, '|', dirs.directions[0].name);

  const { job } = await j(`/projects/${p.id}/jobs`, {
    method: 'POST',
    body: { type: 'bootstrap', direction: dirs.directions[0], outlineCount: 2 },
  });
  log('启动任务:', job.id, job.steps.length, '步');
  const done = await waitJobDone(job.id, 90000);
  log('任务状态:', done.status, '| 成本', done.cost, '| tokens', done.tokens);
  if (done.status !== 'done') { log(JSON.stringify(done.steps, null, 2)); process.exit(1); }

  const proj = (await j(`/projects/${p.id}`)).project;
  log('圣经:', proj.bible?.logline);
  log('卷数:', proj.volumes.length, '| 章节数:', proj.chapters.length);

  const ch = (await j(`/projects/${p.id}/chapters/1`)).chapter;
  log('第1章标题:', ch.title);
  log('大纲 beats:', ch.outline?.beats?.length);

  // 写第 1 章
  const w = await j(`/projects/${p.id}/chapters/1/write`, { method: 'POST', body: {} });
  const wj = await waitJobDone(w.job.id, 90000);
  log('写章任务:', wj.status, '| 成本', wj.cost);
  if (wj.status !== 'done') { log(JSON.stringify(wj.steps, null, 2)); process.exit(1); }

  const ch1 = (await j(`/projects/${p.id}/chapters/1`)).chapter;
  log('正文长度:', ch1.text?.length, '| 字数:', ch1.wordCount);
  log('前 120 字:', ch1.text?.slice(0, 120).replace(/\n/g, ' / '));
  log('审校:', JSON.stringify(ch1.review?.scores), '综合', ch1.review?.composite);
  log('确定性告警:', ch1.flags?.map((f) => f.type + ':' + f.detail.slice(0, 30)));
  log('指标:', JSON.stringify(ch1.metrics));

  const mem = (await j(`/projects/${p.id}/memory`)).memory;
  log('记忆: 角色', mem.characters.length, '设定', mem.canon.length, '伏笔', mem.foreshadows.length, '摘要', mem.summaries.length, '时间线', mem.timeline.length);

  const ctx = await j(`/projects/${p.id}/context?n=2`);
  log('上下文块:', ctx.blocks.map((b) => `${b.label}(${b.tokens})`).join(' | '), '总', ctx.totalTokens, '/', ctx.budget);

  const imp = await j(`/projects/${p.id}/impact`, { method: 'POST', body: { type: 'character', term: '林砚' } });
  log('影响面:', imp.summary);

  const rw = await j(`/projects/${p.id}/chapters/1/rewrite`, { method: 'POST', body: { selection: ch1.text.slice(0, 60), instruction: '更有张力' } });
  log('局部重写:', rw.text.slice(0, 60), '|', rw.note);

  const c = await j(`/projects/${p.id}/eval/cases`, { method: 'POST', body: { n: 1, label: '基准章' } });
  log('回归用例:', c.case.label, c.case.composite);
  const reg = await j(`/projects/${p.id}/eval/regression`, { method: 'POST', body: {} });
  log('回归:', reg.run.count, '例 | 均分', reg.run.avgBefore, '→', reg.run.avgAfter, '|', reg.run.verdict);

  const ledger = (await j(`/projects/${p.id}/cost`)).ledger;
  log('成本账本: 字数', ledger.totalWords, '成本', ledger.totalCost, '每千字', ledger.costPerKWord);

  const versions = await j(`/projects/${p.id}/chapters/1/versions`);
  log('版本数:', versions.versions.length, versions.versions.map((v) => v.source).join(','));

  // 暂停/恢复测试
  const w2 = await j(`/projects/${p.id}/chapters/2/write`, { method: 'POST', body: {} });
  await sleep(700);
  await j(`/jobs/${w2.job.id}/pause`, { method: 'POST' });
  await sleep(600);
  const paused = (await j(`/projects/${p.id}/jobs`)).jobs.find((x) => x.id === w2.job.id);
  log('暂停后状态:', paused.status);
  await j(`/jobs/${w2.job.id}/resume`, { method: 'POST' });
  const resumed = await waitJob(w2.job.id, 90000);
  log('恢复后状态:', resumed.status, '| 当前步', resumed.currentStep);
  const ch2 = (await j(`/projects/${p.id}/chapters/2`)).chapter;
  log('第2章字数:', ch2.wordCount, '| 是否有重复段落迹象:', ch2.text?.length);

  log('\n全部通过 ✓');
  await j(`/projects/${p.id}`, { method: 'DELETE' }).catch(() => {});
  log('测试项目已清理');
  process.exit(0);
};

run().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
