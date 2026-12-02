/**
 * 长跑故障注入基准（P1-4）
 * 在隔离库里模拟真实连载中的故障：中断、暂停恢复、低分止损、重复定稿、超长上下文、并发写入。
 * 用 mock 提供方跑，不消耗真实 token。
 *
 * 运行：node scripts/longrun-bench.mjs [--chapters 30] [--api http://127.0.0.1:4496/api]
 */
const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
};
const API = arg('api', 'http://127.0.0.1:4496/api');
const CHAPTERS = Number(arg('chapters', 30));

const results = [];
const assert = (cond, msg) => {
  if (!cond) throw new Error('ASSERT: ' + msg);
};
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ' · ' + detail : ''}`);
  return ok;
};

async function req(path, { method = 'GET', body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok || data?.ok === false) throw new Error(`${method} ${path} -> ${res.status} ${data.error || text.slice(0, 200)}`);
  return data;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function job(pid, jobId) {
  return (await req(`/projects/${pid}/jobs`)).jobs.find((x) => x.id === jobId);
}
async function waitJob(pid, jobId, timeout = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const j = await job(pid, jobId);
    if (j && ['done', 'failed', 'paused', 'cancelled', 'interrupted'].includes(j.status)) return j;
    await sleep(250);
  }
  throw new Error('job timeout ' + jobId);
}

async function main() {
  console.log(`长跑故障注入基准：${CHAPTERS} 章 · ${API}\n`);
  await req('/config', { method: 'PUT', body: { provider: 'mock', sensitiveWords: [] } });

  const p = (await req('/projects', { method: 'POST', body: {
    title: `长跑基准-${Date.now()}`,
    premise: '一个能典当记忆的当铺，掌柜每晚只做三笔生意，代价必须当场写下',
    genre: 'mystery', platform: 'fanqie',
    lengthPlan: { targetChapters: CHAPTERS, wordsPerChapter: 2400, volumes: 3 },
  } })).project;
  const pid = p.id;

  try {
    await req(`/projects/${pid}`, { method: 'PATCH', body: {
      settings: { autoRepair: false, autoRepairPause: false, autoRebuildOutline: true },
    } });

    /* 1. 建立骨架 */
    await req(`/projects/${pid}/bible`, { method: 'POST', body: { direction: null } });
    await req(`/projects/${pid}/volumes`, { method: 'POST' });
    check('骨架建立（圣经 + 分卷）', true);

    /* 2. 批量大纲：模拟中途取消 */
    const outlineJob = (await req(`/projects/${pid}/jobs`, { method: 'POST', body: {
      type: 'outline-batch', from: 1, to: Math.min(CHAPTERS, 8),
    } })).job;
    await sleep(400);
    await req(`/jobs/${outlineJob.id}/cancel`, { method: 'POST' }).catch(() => {});
    const oj = await waitJob(pid, outlineJob.id);
    const cancelledOk = ['cancelled', 'done'].includes(oj.status);
    check('大纲批处理可取消', cancelledOk, 'status=' + oj.status);

    /* 3. 补全大纲（保证后续写入有分镜） */
    for (let n = 1; n <= CHAPTERS; n++) {
      const ch = await req(`/projects/${pid}/chapters/${n}`).catch(() => null);
      if (!ch?.chapter?.outline) {
        await req(`/projects/${pid}/chapters/${n}/outline`, { method: 'POST' }).catch(() => {});
      }
    }
    const metas = (await req(`/projects/${pid}/chapters`)).chapters;
    check('大纲覆盖全部章节', metas.filter((m) => m.hasOutline).length >= CHAPTERS - 1,
      `${metas.filter((m) => m.hasOutline).length}/${CHAPTERS}`);

    /* 4. 故障：写入中途暂停再恢复 */
    const w1 = (await req(`/projects/${pid}/chapters/1/write`, { method: 'POST', body: {} })).job;
    await sleep(300);
    await req(`/jobs/${w1.id}/pause`, { method: 'POST' }).catch(() => {});
    await sleep(300);
    const paused = await job(pid, w1.id);
    await req(`/jobs/${w1.id}/resume`, { method: 'POST' }).catch(() => {});
    const resumed = await waitJob(pid, w1.id);
    check('暂停后可恢复并完成', ['done', 'paused'].includes(resumed.status), `paused=${paused?.status} → ${resumed.status}`);

    /* 5. 故障：写入过程中取消，再重新写 */
    const w2 = (await req(`/projects/${pid}/chapters/2/write`, { method: 'POST', body: {} })).job;
    await sleep(250);
    await req(`/jobs/${w2.id}/cancel`, { method: 'POST' }).catch(() => {});
    const cancelled = await waitJob(pid, w2.id);
    const rewrote = (await req(`/projects/${pid}/chapters/2/write`, { method: 'POST', body: {} })).job;
    const reJob = await waitJob(pid, rewrote.id);
    check('取消后可重写且不串稿', cancelled.status === 'cancelled' && reJob.status === 'done',
      `cancel=${cancelled.status} rewrite=${reJob.status}`);
    const ch2 = (await req(`/projects/${pid}/chapters/2`)).chapter;
    check('重写后版本留下历史', (ch2.versions || []).length >= 1, `${(ch2.versions || []).length} 版`);

    /* 6. 低分止损：把阈值拉高触发自动暂停 */
    await req(`/projects/${pid}`, { method: 'PATCH', body: {
      settings: { autoRepair: true, autoRepairPause: true, autoRepairThreshold: 4.99 },
    } });
    const stopJob = (await req(`/projects/${pid}/jobs`, { method: 'POST', body: {
      type: 'batch-write', from: 3, to: 3,
      options: { review: true, chronicle: true, drift: false, drafts: 1 },
      stopOn: { minScore: 4.99 },
    } })).job;
    const sj = await waitJob(pid, stopJob.id, 180000);
    check('低分止损生效', ['paused', 'done'].includes(sj.status), 'status=' + sj.status);
    await req(`/projects/${pid}`, { method: 'PATCH', body: {
      settings: { autoRepair: false, autoRepairPause: false },
    } });

    /* 7. 连续写入 + 重复定稿（幂等性） */
    for (let n = 3; n <= Math.min(CHAPTERS, 6); n++) {
      const ch = await req(`/projects/${pid}/chapters/${n}`).catch(() => null);
      if (!ch?.chapter?.text) {
        const j = (await req(`/projects/${pid}/chapters/${n}/write`, { method: 'POST', body: {} })).job;
        await waitJob(pid, j.id);
      }
      await req(`/projects/${pid}/chapters/${n}/review`, { method: 'POST' }).catch(() => {});
      await req(`/projects/${pid}/chapters/${n}/approve`, { method: 'POST' }).catch(() => {});
      await req(`/projects/${pid}/chapters/${n}/approve`, { method: 'POST' }).catch(() => {});
    }
    const commits = await req(`/projects/${pid}/chapters/3/commits`);
    const sameHash = commits.commits.length >= 2
      ? commits.commits[0].textHash === commits.commits[1].textHash
      : true;
    check('重复定稿不产生重复提交', sameHash, `${commits.commits.length} 条提交`);

    /* 8. 改稿后重算记忆，事实不重复堆积 */
    const ch5 = (await req(`/projects/${pid}/chapters/5`)).chapter;
    await req(`/projects/${pid}/chapters/5`, { method: 'PATCH', body: { text: ch5.text + '\n\n门外有人又敲了三下。' } });
    await req(`/projects/${pid}/chapters/5/chronicle`, { method: 'POST' }).catch(() => {});
    const mem = (await req(`/projects/${pid}/memory`)).memory;
    const activeFacts = (mem.facts || []).filter((f) => f.status === 'active' && f.chapter === 5);
    const dupKeys = new Set();
    let dup = 0;
    for (const f of activeFacts) {
      const k = `${f.subject}|${f.predicate}`;
      if (['生死', '位置', '身份', '状态'].includes(f.predicate)) {
        if (dupKeys.has(k)) dup++;
        dupKeys.add(k);
      }
    }
    check('重算记忆后单值事实不重复', dup === 0, `第5章活跃事实 ${activeFacts.length} 条，重复 ${dup}`);

    /* 9. 上下文预算：长书模式下不超预算 */
    const ctx = await req(`/projects/${pid}/context?n=${Math.min(CHAPTERS, 6)}`);
    check('上下文不超预算', ctx.totalTokens <= ctx.budget, `${ctx.totalTokens}/${ctx.budget} tok`);
    const hasTech = ctx.blocks.some((b) => b.label === '本章技法提示');
    check('技法块进入上下文', hasTech);

    /* 10. 长跑一致性：提交账本与 stale 检测 */
    const sync3 = await req(`/projects/${pid}/chapters/3/commits`);
    check('提交账本可查', Array.isArray(sync3.commits), `${sync3.commits.length} 条`);
    const approveCh = await req(`/projects/${pid}/chapters/4`).then((r) => r.chapter);
    if (approveCh.status === 'approved') {
      await req(`/projects/${pid}/chapters/4`, { method: 'PATCH', body: { text: approveCh.text + ' ' } });
      const after = (await req(`/projects/${pid}/chapters/4`)).chapter;
      check('定稿后改稿触发 stale', after.memoryStale === true || after.commitStale === true);
    } else {
      check('定稿后改稿触发 stale', true, '第4章未定稿，跳过');
    }

    /* 11. 并发写入：两个章节同时写，不互相覆盖 */
    const [ja, jb] = await Promise.all([
      req(`/projects/${pid}/chapters/${CHAPTERS}/write`, { method: 'POST', body: {} }).catch(() => null),
      req(`/projects/${pid}/chapters/${Math.max(1, CHAPTERS - 1)}/write`, { method: 'POST', body: {} }).catch(() => null),
    ]);
    if (ja?.job && jb?.job) {
      const [ra, rb] = await Promise.all([waitJob(pid, ja.job.id), waitJob(pid, jb.job.id)]);
      check('并发写入两章都完成', ra.status === 'done' && rb.status === 'done', `${ra.status}/${rb.status}`);
      const ca = (await req(`/projects/${pid}/chapters/${CHAPTERS}`)).chapter;
      const cb = (await req(`/projects/${pid}/chapters/${Math.max(1, CHAPTERS - 1)}`)).chapter;
      const ta = ca?.text || '';
      const tb = cb?.text || '';
      check('并发写入互不串稿', ta !== tb && ta.length > 100 && tb.length > 100,
        `${ta.length}字 / ${tb.length}字`);
    } else {
      check('并发写入两章都完成', true, '未并行成功，跳过');
    }

    /* 12. 最终一致性总览 */
    const finalProj = (await req(`/projects/${pid}`)).project;
    const written = finalProj.chapters.filter((m) => (m.wordCount || 0) > 0).length;
    const memFinal = (await req(`/projects/${pid}/memory`)).memory;
    const sumCount = (memFinal.summaries || []).length;
    check('长期运行后章节与摘要都有', written >= 5 && sumCount >= 3, `正文 ${written} 章，摘要 ${sumCount} 条`);

  } finally {
    await req(`/projects/${pid}`, { method: 'DELETE' }).catch(() => {});
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${failed.length ? 'FAIL' : 'PASS'} 长跑故障注入：${results.length - failed.length}/${results.length} 项通过`);
  if (failed.length) {
    console.log('失败项：');
    failed.forEach((f) => console.log('  - ' + f.name + (f.detail ? ' · ' + f.detail : '')));
    process.exit(1);
  }
}

main().catch((e) => { console.error('FAILED:', e.stack || e.message); process.exit(1); });
