import { api } from '../api.js';
import * as progress from '../progress.js';
import { $, $$, esc, toast, emptyState, fmt, money, statusOf } from '../ui.js';
import { S, refreshProject, emit } from '../store.js';

let data = null;

export async function render(root) {
  const pid = S.project?.id;
  if (!pid) return;
  root.innerHTML = `<div class="loading-line"></div>`;
  try {
    data = await api.eval(pid);
  } catch (e) {
    if (S.view !== 'eval' || S.project?.id !== pid) return;
    root.innerHTML = `<div class="empty"><p>${esc(e.message)}</p></div>`;
    return;
  }
  if (S.view !== 'eval' || S.project?.id !== pid) return;
  const L = data.ledger;
  const Q = data.quality || { summary: {}, trend: [], chapters: [], byModel: [], byTask: [] };
  const cases = data.cases || [];
  const runs = data.runs || [];
  const scored = L.chapters.filter((c) => c.composite != null);
  const qs = Q.summary || {};
  const abList = data.abCalibration || [];
  const abAgree = abList.filter((x) => x.agree).length;
  const abRate = abList.length ? Math.round((abAgree / abList.length) * 100) : null;

  root.innerHTML = `
    <div class="section-head">
      <div><h2>评估与成本</h2><span class="sub">先跑确定性检查（0 token），再做五维评审，最后用回归用例对比</span></div>
      <button class="btn" id="ev-refresh">刷新</button>
    </div>

    <div class="stat-grid">
      <div class="stat"><div class="st-label">总字数</div><div class="st-value">${fmt(L.totalWords)}</div><div class="st-sub">${L.byStatus.approved || 0} 章已定稿</div></div>
      <div class="stat"><div class="st-label">累计成本</div><div class="st-value">${L.totalCost.toFixed(3)}</div><div class="st-sub">${fmt(L.totalTokens)} tokens · ${L.calls} 次调用</div></div>
      <div class="stat"><div class="st-label">每千字成本</div><div class="st-value">${L.costPerKWord.toFixed(3)}</div><div class="st-sub">按当前定价估算</div></div>
      <div class="stat"><div class="st-label">平均评分</div><div class="st-value">${L.avgScore || '—'}<span class="small muted"> /5</span></div><div class="st-sub">${scored.length} 章已评审</div></div>
      <div class="stat"><div class="st-label">主线贴合</div><div class="st-value">${L.avgDrift || '—'}<span class="small muted"> /5</span></div><div class="st-sub">低于 3 需回看卷目标</div></div>
      <div class="stat"><div class="st-label">主题均分</div><div class="st-value">${qs.avgTheme || '—'}<span class="small muted"> /5</span></div><div class="st-sub">章节主题落地</div></div>
      <div class="stat"><div class="st-label">人物/声线</div><div class="st-value">${qs.avgVoice || '—'}<span class="small muted"> /5</span></div><div class="st-sub">对白与人物一致</div></div>
      <div class="stat"><div class="st-label">场景质感</div><div class="st-value">${qs.avgScene || '—'}<span class="small muted"> /5</span></div><div class="st-sub">感官密度/对话/段长</div></div>
      <div class="stat"><div class="st-label">承诺健康</div><div class="st-value">${qs.openPromises ?? 0}<span class="small muted"> 待兑现</span></div><div class="st-sub">${qs.overduePromises ? `<span style="color:var(--bad)">${qs.overduePromises} 条超期</span>` : '无超期'}</div></div>
      <div class="stat"><div class="st-label">平均延迟</div><div class="st-value">${qs.avgLatencyMs ? (qs.avgLatencyMs / 1000).toFixed(1) : '—'}<span class="small muted"> s</span></div><div class="st-sub">${qs.calls || 0} 次调用</div></div>
      <div class="stat"><div class="st-label">盲评校准</div><div class="st-value">${abRate != null ? `${abRate}%` : '—'}</div><div class="st-sub">${abList.length ? `模型与你的裁决一致 ${abAgree}/${abList.length}` : '双模型 A/B 后累计'}</div></div>
    </div>

    <div class="section">
      <div class="section-head"><h2 style="font-size:15px">质量趋势</h2><span class="sub">综合 / 主题 / 人物声线 / 场景质感</span></div>
      <div class="card" style="padding:14px">
        ${trendChart(Q.trend || [])}
      </div>
    </div>

    <div class="section">
      <div class="section-head"><h2 style="font-size:15px">章节质量</h2><span class="sub">告警数来自确定性检查</span></div>
      <div class="card" style="padding:6px 14px">
        <table class="table">
          <thead><tr><th>章</th><th>标题</th><th>状态</th><th>字数</th><th>评分</th><th>主题</th><th>声线</th><th>场景</th><th>告警</th><th>主线</th></tr></thead>
          <tbody>${L.chapters.length ? L.chapters.map((c) => {
            const q = (Q.chapters || []).find((x) => x.n === c.n) || {};
            return `
            <tr>
              <td class="mono">${c.n}</td>
              <td>${esc(c.title || '')}</td>
              <td>${statusOf(c.status)}</td>
              <td>${fmt(c.words)}</td>
              <td>${c.composite != null ? `<span class="chip teal tiny">${c.composite}</span>` : '<span class="muted">—</span>'}</td>
              <td>${q.theme != null ? q.theme : '—'}</td>
              <td>${q.voice != null ? q.voice : '—'}</td>
              <td>${q.scene != null ? q.scene : '—'}</td>
              <td>${c.flags ? `<span class="chip ${c.flags > 2 ? 'warn' : 'plain'} tiny">${c.flags}</span>` : '0'}</td>
              <td>${c.drift?.score != null ? `<span class="chip ${c.drift.score < 3 ? 'bad' : 'ok'} tiny">${c.drift.score}</span>` : '<span class="muted">—</span>'}</td>
            </tr>`;
          }).join('') : `<tr><td colspan="10" class="muted small" style="padding:18px">还没有章节</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    <div class="grid-2 scroll-panes">
      <div class="section">
        <div class="section-head"><h2 style="font-size:15px">回归用例</h2>
          <span class="sub">把认可的章节存为基线，改 prompt/换模型后重跑</span></div>
        <div class="card" style="padding:14px">
          <div class="btn-row mb">
            <input class="input" id="case-n" type="number" value="${S.n}" style="width:76px" />
            <input class="input" id="case-label" placeholder="用例说明（可选）" style="flex:1" />
            <button class="btn sm primary" id="case-add">加入基线</button>
          </div>
          ${cases.length ? cases.map((c) => `
            <div class="canon-item" style="margin-bottom:7px">
              <div class="ci-head">
                <span class="ci-title">${esc(c.label)}</span>
                <span class="chip teal tiny">${c.composite ?? '—'}</span>
                <span class="tiny muted">${c.flags?.length || 0} 告警</span>
                <button class="btn tiny ghost" data-case-del="${c.id}" style="margin-left:auto">移除</button>
              </div>
              <div class="ci-body muted small">第${c.n}章 · ${esc((c.metrics?.chars || 0) + ' 字')} · ${esc((c.createdAt || '').slice(0, 10))}</div>
            </div>`).join('') : `<div class="small muted" style="padding:8px 0">还没有基线用例。</div>`}
          <div class="btn-row mt">
            <button class="btn primary" id="run-reg" ${cases.length ? '' : 'disabled'}>运行回归</button>
            <span class="small muted">对每条用例重跑评审，输出前后对比</span>
          </div>
        </div>
      </div>

      <div class="section">
        <div class="section-head"><h2 style="font-size:15px">回归记录</h2><span class="sub">最近 ${runs.length} 次</span></div>
        <div class="card" style="padding:14px">
          ${runs.length ? [...runs].reverse().map((r) => `
            <div class="canon-item" style="margin-bottom:8px">
              <div class="ci-head">
                <span class="ci-title">${r.avgBefore} → ${r.avgAfter}</span>
                <span class="chip ${r.avgAfter >= r.avgBefore - 0.05 ? 'ok' : 'bad'} tiny">${esc(r.verdict)}</span>
                <span class="tiny muted" style="margin-left:auto">${(r.at || '').replace('T', ' ').slice(5, 16)}</span>
              </div>
              <div class="ci-body small muted">${r.count} 条用例 · 逐维变化：${Object.entries(r.results?.[0]?.delta?.perDimension || {}).map(([k, v]) => `${dimLabel(k)} ${v >= 0 ? '+' : ''}${v}`).join('，')}</div>
            </div>`).join('') : `<div class="small muted" style="padding:8px 0">还没有回归记录。</div>`}
        </div>
      </div>
    </div>

    <div class="section">
      <div class="section-head"><h2 style="font-size:15px">旧章回填</h2><span class="sub">只补 facts/摘要/状态与文风指纹，不改正文</span></div>
      <div class="card" style="padding:14px">
        <div class="row wrap" style="gap:8px;align-items:center">
          <span class="small">回填范围</span>
          <input class="input" id="bf-from" type="number" value="1" style="width:72px" />
          <span class="muted small">–</span>
          <input class="input" id="bf-to" type="number" value="${S.chapters.length || 1}" style="width:72px" />
          <button class="btn primary sm" id="bf-run">开始回填</button>
          <span class="small muted">会逐章重跑编年史，消耗模型调用；已有摘要会被覆盖。</span>
        </div>
      </div>
    </div>

    <div class="grid-2 scroll-panes">
      <div class="section">
        <div class="section-head"><h2 style="font-size:15px">按模型成本</h2><span class="sub">来自最近 500 次调用</span></div>
        <div class="card" style="padding:6px 14px">
          <table class="table">
            <thead><tr><th>模型</th><th>调用</th><th>tokens</th><th>成本</th><th>均延迟</th></tr></thead>
            <tbody>${(Q.byModel || []).length ? Q.byModel.map((x) => `<tr><td class="small">${esc(x.key)}</td><td>${x.calls}</td><td>${fmt(x.tokens)}</td><td>${x.cost.toFixed(3)}</td><td>${x.avgMs ? (x.avgMs / 1000).toFixed(1) + 's' : '—'}</td></tr>`).join('') : '<tr><td colspan="5" class="muted small" style="padding:14px">还没有调用记录</td></tr>'}</tbody>
          </table>
        </div>
      </div>
      <div class="section">
        <div class="section-head"><h2 style="font-size:15px">按任务成本</h2><span class="sub">正文/大纲/审校/编年史等</span></div>
        <div class="card" style="padding:6px 14px">
          <table class="table">
            <thead><tr><th>任务</th><th>调用</th><th>tokens</th><th>成本</th><th>均延迟</th></tr></thead>
            <tbody>${(Q.byTask || []).length ? Q.byTask.map((x) => `<tr><td class="small">${esc(x.key)}</td><td>${x.calls}</td><td>${fmt(x.tokens)}</td><td>${x.cost.toFixed(3)}</td><td>${x.avgMs ? (x.avgMs / 1000).toFixed(1) + 's' : '—'}</td></tr>`).join('') : '<tr><td colspan="5" class="muted small" style="padding:14px">还没有调用记录</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="section">
      <div class="section-head"><h2 style="font-size:15px">失败归因表</h2><span class="sub">现象 → 先查哪一层</span></div>
      <div class="card" style="padding:6px 14px">
        <table class="table">
          <thead><tr><th>现象</th><th>优先归因</th><th>改法</th></tr></thead>
          <tbody>
            <tr><td>文风逐章漂移</td><td>提示词</td><td>固化文风契约、加示例句、把契约提到注入顺序前部</td></tr>
            <tr><td>忘了人物设定</td><td>上下文 / 检索</td><td>查上下文透视 → 改必选注入项 / 加素材 / 补人物卡</td></tr>
            <tr><td>长线逻辑崩、节奏散</td><td>模型 / 大纲</td><td>细化 beat、缩短单次生成、换强模型</td></tr>
            <tr><td>摘要丢了关键状态</td><td>程序</td><td>改摘要 schema（强制 stateDelta）</td></tr>
            <tr><td>设定改了后文没变</td><td>程序</td><td>补依赖图、跑影响面分析、标记 stale</td></tr>
            <tr><td>重复桥段</td><td>程序</td><td>更新指纹库、扩大黑名单窗口</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;
  bind(root);
}

export function primary() { runRegression(); }

function trendChart(trend = []) {
  if (!trend.length) return '<div class="small muted">还没有章节评分，先审校几章再回来看趋势。</div>';
  const W = 760, H = 170, padX = 34, padY = 18;
  const maxN = Math.max(...trend.map((x) => x.n)) || 1;
  const x = (n) => padX + (maxN <= 1 ? 0 : ((n - 1) / (maxN - 1)) * (W - padX * 2));
  const y = (v) => H - padY - (Math.max(0, Math.min(5, v)) / 5) * (H - padY * 2);
  const series = [
    { key: 'composite', label: '综合', color: '#8f3f35' },
    { key: 'theme', label: '主题', color: '#b98a3d' },
    { key: 'voice', label: '声线', color: '#3f7f74' },
    { key: 'scene', label: '场景', color: '#6b6f9a' },
  ];
  const grid = [0, 1, 2, 3, 4, 5].map((v) => `<line x1="${padX}" x2="${W - padX}" y1="${y(v)}" y2="${y(v)}" stroke="#e8e1d5" stroke-width="1"/><text x="8" y="${y(v) + 4}" font-size="10" fill="#8a8177">${v}</text>`).join('');
  const paths = series.map((s) => {
    const pts = trend.filter((t) => t[s.key] != null).map((t) => `${x(t.n)},${y(t[s.key])}`);
    if (!pts.length) return '';
    return `<polyline points="${pts.join(' ')}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>`
      + trend.filter((t) => t[s.key] != null).map((t) => `<circle cx="${x(t.n)}" cy="${y(t[s.key])}" r="2.6" fill="${s.color}"><title>第${t.n}章 ${s.label} ${t[s.key]}</title></circle>`).join('');
  }).join('');
  return `<div style="overflow:auto"><svg viewBox="0 0 ${W} ${H}" style="min-width:560px;width:100%;height:170px">${grid}${paths}</svg></div>
    <div class="row wrap mt" style="gap:14px">${series.map((s) => `<span class="tiny muted"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${s.color};margin-right:4px"></span>${s.label}</span>`).join('')}</div>`;
}

function dimLabel(k) {
  return { coherence: '连贯', character: '人物', style: '文风', instruction: '指令', readability: '可读' }[k] || k;
}

function bind(root) {
  $('#ev-refresh', root).addEventListener('click', () => render(root));
  $('#case-add', root).addEventListener('click', async () => {
    try {
      await api.addCase(S.project.id, { n: Number($('#case-n', root).value) || S.n, label: $('#case-label', root).value.trim() });
      toast('已加入基线');
      render(root);
    } catch (e) { toast(e.message, 'err'); }
  });
  $$('[data-case-del]', root).forEach((b) => b.addEventListener('click', async () => {
    await api.delCase(S.project.id, b.dataset.caseDel);
    render(root);
  }));
  $('#run-reg', root)?.addEventListener('click', runRegression);
  $('#bf-run', root)?.addEventListener('click', async () => {
    const from = Number($('#bf-from', root).value) || 1;
    const to = Number($('#bf-to', root).value) || from;
    if (to < from) return toast('区间不正确', 'err');
    try {
      const r = await api.createJob(S.project.id, { type: 'backfill', from, to });
      progress.begin(`回填旧章 ${from}–${to}`, {
        jobId: r.job.id, detail: '文风指纹 + 逐章 facts/摘要/状态',
        onCancel: () => api.cancelJob(r.job.id),
      });
      emit('open-drawer');
      toast(`已开始回填 ${from}–${to} 章`);
    } catch (e) { toast(e.message, 'err'); }
  });
}

async function runRegression() {
  if (!data?.cases?.length) return toast('先加入至少一条基线用例', 'err');
  toast('正在跑回归…');
  try {
    const r = await progress.track('运行回归', () => api.regression(S.project.id, {}), { detail: '逐条重评基线用例' });
    toast(`${r.run.count} 条用例：${r.run.avgBefore} → ${r.run.avgAfter}`);
    await refreshProject(true);
    render($('#view'));
  } catch (e) { toast(e.message, 'err'); }
}
