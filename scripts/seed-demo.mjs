/**
 * 生成一份可直接演示的数据：一部已开书、已有两章正文与记忆的作品。
 * 用法：node scripts/seed-demo.mjs
 * 换端口：NOVEL_API=http://127.0.0.1:4485/api node scripts/seed-demo.mjs
 */
const API = String(process.env.NOVEL_API || 'http://127.0.0.1:4477/api').replace(/\/+$/, '');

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

async function waitJob(projectId, jobId, timeout = 180000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    await sleep(500);
    const { jobs } = await j(`/projects/${projectId}/jobs`);
    const job = jobs.find((x) => x.id === jobId);
    if (job && ['done', 'failed', 'cancelled', 'paused'].includes(job.status)) return job;
  }
  throw new Error('任务超时');
}

const main = async () => {
  // 清理旧演示项目
  const { projects } = await j('/projects');
  for (const p of projects) {
    if (['示例长篇', '未命名长篇'].includes(p.title)) await j(`/projects/${p.id}`, { method: 'DELETE' });
  }

  const { project } = await j('/projects', {
    method: 'POST',
    body: {
      title: '示例长篇',
      premise: '一个能典当记忆的当铺，掌柜每晚只做三笔生意。',
      genre: 'mystery',
      styles: ['cold', 'cinematic'],
      pov: 'third-limited',
      platform: 'zhihu',
      archetypes: ['survivor', 'schemer'],
      lengthPlan: { targetChapters: 12, wordsPerChapter: 1800, volumes: 3 },
      // Mock 演练数据过不了自动闭环的评分门槛；演示项目固定单轮审校，避免中途暂停
      settings: { autoLoop: false },
    },
  });
  console.log('项目:', project.title, project.id);

  const dirs = await j(`/projects/${project.id}/directions`, {
    method: 'POST',
    body: { premise: project.premise },
  });
  console.log('方向:', dirs.directions.map((d) => d.name).join(' / '));

  const { job } = await j(`/projects/${project.id}/jobs`, {
    method: 'POST',
    body: { type: 'bootstrap', direction: dirs.directions[0], outlineCount: 3 },
  });
  const boot = await waitJob(project.id, job.id);
  if (boot.status !== 'done') throw new Error('开书失败: ' + JSON.stringify(boot.steps));
  console.log('开书完成，成本', boot.cost);

  for (const n of [1, 2]) {
    const w = await j(`/projects/${project.id}/chapters/${n}/write`, { method: 'POST', body: {} });
    const wj = await waitJob(project.id, w.job.id);
    if (wj.status !== 'done') throw new Error(`第${n}章失败: ` + JSON.stringify(wj.steps));
    console.log(`第${n}章完成`);
  }

  // 第 1 章定稿 → 触发记忆登记
  const ap = await j(`/projects/${project.id}/chapters/1/approve`, { method: 'POST' });
  if (ap.job) await waitJob(project.id, ap.job.id);
  console.log('第1章已定稿');

  // 素材
  await j(`/projects/${project.id}/materials`, {
    method: 'POST',
    body: {
      title: '民国当铺的行规与器物',
      tags: ['考据', '当铺', '民俗'],
      content: `当铺的柜台比寻常店铺高出一截，叫"高柜"，客人须仰头说话，这是压价的第一步。\n\n当票用特制的"当字"书写，笔画草率，外行看不懂，防止伪造与泄底。\n\n值钱物件叫"当头"，活当可赎，死当由铺子自行处置。当期一般为十八个月，逾期不赎即为死当。\n\n夜间接当是忌讳，除非是熟客或身不由己的人。掌柜夜里只做三笔生意，第三笔往往不为赚钱。`,
    },
  });

  // 回归基线
  await j(`/projects/${project.id}/eval/cases`, { method: 'POST', body: { n: 1, label: '第1章 · 基准' } });
  console.log('素材与回归基线已就绪');

  const full = (await j(`/projects/${project.id}`)).project;
  console.log('\n完成：', full.title, '| 章', full.chapters.length, '| 字数', full.stats.words, '| 成本', full.stats.cost);
  console.log(`打开 ${API.replace(/\/api$/, '')}/#write/1`);
};

main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
