import { api } from '../api.js';
import { previewBatch } from '../batch.js';
import * as progress from '../progress.js';
import { $, $$, esc, toast, emptyState, confirmDialog, openModal, closeModal } from '../ui.js';
import { S, emit, on, refreshProject, refreshJobs, navigate, loadChapter, volumesStale } from '../store.js';

export function render(root) {
  const p = S.project;
  if (!p) return;
  if (!p.volumes?.length) {
    root.innerHTML = emptyState('卷', '还没有分卷', '先在构思页生成全书圣经，再规划分卷结构。',
      `<button class="btn primary" id="go-concept">去构思</button>`);
    $('#go-concept').addEventListener('click', () => navigate('concept'));
    return;
  }

  root.innerHTML = `
    ${p.source === 'imported' && !p.bible ? `<div class="flag-row" style="margin-bottom:14px">
      <span class="chip warn tiny">链条</span>
      <span>这部作品还没有全书圣经。生成大纲前建议先从正文反推圣经，否则大纲会缺少统一设定。</span>
      <button class="btn tiny primary" id="go-bible">去构思页</button>
    </div>` : ''}
    ${p.bibleStale ? `<div class="flag-row" style="margin-bottom:14px">
      <span class="chip warn tiny">链条</span>
      <span>一句话/题材/文风/视角已修改，圣经还是旧版；此时排出来的大纲会用旧设定。</span>
      <button class="btn tiny primary" id="go-concept-bible">去构思页重建圣经</button>
    </div>` : ''}
    ${!p.bibleStale && volumesStale(p) ? `<div class="flag-row" style="margin-bottom:14px">
      <span class="chip warn tiny">链条</span>
      <span>圣经已修改，当前分卷基于旧版；可一次重排分卷并重生成前 3 章大纲。</span>
      <button class="btn tiny primary" id="replan">重排分卷并重生成前 3 章</button>
    </div>` : ''}
    <div class="section-head">
      <div><h2>分卷与章节大纲</h2><span class="sub">全书 ${p.lengthPlan?.targetChapters || '—'} 章规划 · 点击章节编辑分镜 · 勾选可批量处理</span></div>
      <div class="btn-row">
        <input class="input" id="batch-from" type="number" value="1" style="width:66px" />
        <span class="muted small">–</span>
        <input class="input" id="batch-to" type="number" value="3" style="width:66px" />
        <button class="btn" id="batch-outline">批量生成大纲</button>
        <button class="btn" id="add-chapter">加一章</button>
        <button class="btn ghost" id="dedupe-titles">去重标题</button>
        <button class="btn ghost" id="open-trash">回收站</button>
      </div>
    </div>
    ${batchBarHtml()}
    <div class="outline-wrap">
      <div id="vol-list">${volumesHtml()}</div>
      <div id="outline-editor">${editorHtml()}</div>
    </div>
  `;
  bind(root);

  if (S.pending?.type === 'outline-batch') {
    const { from, to } = S.pending;
    S.pending = null;
    batchOutline(from, to);
  }
}

export function primary() {
  if (!S.project?.volumes?.length) return toast('请先规划分卷', 'err');
  return generateOutline(S.n);
}

const batchSel = new Set();
let lastOutlinePid = null;
on('project', () => {
  const pid = S.project?.id || null;
  if (pid !== lastOutlinePid) {
    lastOutlinePid = pid;
    batchSel.clear();
  }
});

function batchBarHtml() {
  return `<div class="btn-row mb" id="batch-bar" ${batchSel.size ? '' : 'style="display:none"'}>
    <span class="small muted" id="batch-count">已选 ${batchSel.size} 章</span>
    <button class="btn sm" id="batch-review" ${batchSel.size ? '' : 'disabled'}>重新审校</button>
    <button class="btn sm" id="batch-chronicle" ${batchSel.size ? '' : 'disabled'}>重算记忆</button>
    <button class="btn sm ghost" id="batch-clear" ${batchSel.size ? '' : 'disabled'}>取消选择</button>
    <span class="tiny muted">重算记忆会覆盖这些章的摘要/事实（不影响正文）；任务在后台跑，可在任务抽屉看进度。</span>
  </div>`;
}

function volumeKeyEventHint(v) {
  const span = Math.max(1, (Number(v.toChapter) || 0) - (Number(v.fromChapter) || 0) + 1);
  const expected = Math.max(3, Math.min(12, Math.ceil(span / 2)));
  const actual = Array.isArray(v.keyEvents) ? v.keyEvents.length : 0;
  return actual < expected
    ? `关键事件偏少：${actual}/${expected}；章节层容易反复拉伸同一批事件`
    : '';
}

function volumesHtml() {
  const p = S.project;
  const longBook = S.chapters.length > 120;
  if (!S.expandedVolumes) S.expandedVolumes = {};
  return p.volumes.map((v) => {
    const chapters = S.chapters.filter((c) => c.n >= v.fromChapter && c.n <= v.toChapter);
    const containsCurrent = S.n >= v.fromChapter && S.n <= v.toChapter;
    const collapsed = (longBook || chapters.length > 80) && !containsCurrent && !S.expandedVolumes[v.n];
    const hint = volumeKeyEventHint(v);
    // 长卷分批渲染：一次铺 80 章会明显拖慢滚动；当前章所在卷保证渲染到当前章
    const curIdx = chapters.findIndex((c) => c.n === S.n);
    const limit = Math.max(80, outlineLimits[v.n] || 0, containsCurrent ? curIdx + 1 : 0);
    const shown = collapsed ? [] : chapters.slice(0, limit);
    const rest = chapters.length - shown.length;
    return `<div class="volume-block">
      <div class="volume-head">
        <span class="v-name">${esc(v.title || `第${v.n}卷`)}</span>
        ${hint ? `<span class="chip warn tiny" title="${esc(hint)}">事件偏少</span>` : ''}
        <select class="select tiny" data-vstage="${v.n}" title="卷级主题阶段">
          <option value="" ${!v.themeStage ? 'selected' : ''}>主题阶段</option>
          ${['正题', '反题', '合题'].map((s) => `<option value="${s}" ${v.themeStage === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
        <span class="v-goal">${esc(v.goal || '')}</span>
        ${longBook ? `<button class="btn tiny ghost" data-expand-vol="${v.n}">${collapsed ? `展开 ${chapters.length} 章` : '收起'}</button>` : ''}
      </div>
      <div class="chapter-list">
        ${collapsed ? '' : shown.map((c) => `
          <div class="chapter-row ${c.n === S.n ? 'on' : ''}" data-n="${c.n}">
            <span class="c-n">${String(c.n).padStart(2, '0')}</span>
            <div>
              <div class="c-title">
                <input type="checkbox" class="chapter-check" data-check="${c.n}" ${batchSel.has(c.n) ? 'checked' : ''} title="加入批量选择" />
                <span class="dot ${c.stale ? 'stale' : c.status}"></span>
                ${esc(c.title || `第${c.n}章`)}
                ${c.stale ? '<span class="chip acc tiny">需复核</span>' : ''}
              </div>
              <div class="c-purpose">${esc(c.purpose || c.outline?.purpose || '尚未生成大纲')}</div>
            </div>
            <div class="c-meta">
              ${c.wordCount ? `<span class="tiny muted">${c.wordCount} 字</span>` : ''}
              ${c.scores ? `<span class="chip teal tiny">${c.composite?.toFixed?.(1) ?? c.composite}</span>` : ''}
            </div>
          </div>`).join('')}
        ${rest > 0 ? `<button class="btn tiny ghost" data-vol-more="${v.n}" style="width:100%;margin:4px 0">显示更多（还有 ${rest} 章）</button>` : ''}
      </div>
    </div>`;
  }).join('');
}

const outlineLimits = {}; // 卷号 → 已渲染上限

const listText = (v, sep = '；') => (Array.isArray(v) ? v.join(sep) : (v == null ? '' : String(v)));
const castText = (v) => (Array.isArray(v) ? v.join('，') : (v == null ? '' : String(v)));

function editorHtml() {
  const meta = S.chapters.find((c) => c.n === S.n);
  const ch = S.chapter && S.chapter.n === S.n ? S.chapter : null;
  const o = ch?.outline;
  if (!o) {
    return `<div class="card">
      <div class="card-title">第${S.n}章 <span class="hint">${esc(meta?.title || '尚未生成大纲')}</span></div>
      <p class="small muted">还没有本章分镜。生成大纲会读取卷目标、在场人物、活跃伏笔与已用桥段，避免重复。</p>
      <div class="btn-row">
        <button class="btn primary" id="gen-outline">生成本章大纲</button>
        <button class="btn" id="open-write">去写作页</button>
      </div>
    </div>`;
  }
  const beatList = Array.isArray(o.beats) ? o.beats : [];
  const beats = beatList.map((b, i) => `
    <div class="beat-card" data-beat="${i}">
      <div class="beat-head">
        <span class="b-idx">BEAT ${i + 1}</span>
        <button class="btn tiny ghost" data-del-beat="${i}">删除</button>
      </div>
      <div class="beat-grid">
        <div class="field"><label>POV</label><input class="input" data-bf="pov" value="${esc(b.pov || '')}" /></div>
        <div class="field"><label>地点</label><input class="input" data-bf="place" value="${esc(b.place || '')}" /></div>
        <div class="field"><label>时间</label><input class="input" data-bf="time" value="${esc(b.time || '')}" /></div>
        <div class="field"><label>目标</label><input class="input" data-bf="goal" value="${esc(b.goal || '')}" /></div>
        <div class="field full"><label>阻碍</label><input class="input" data-bf="obstacle" value="${esc(b.obstacle || '')}" /></div>
        <div class="field full"><label>转折（必须写出来）</label><input class="input" data-bf="turn" value="${esc(b.turn || '')}" /></div>
        <div class="field"><label>转折前（价值）</label><input class="input" data-bf="valueBefore" value="${esc(b.valueBefore || '')}" placeholder="如：安全、被信任" /></div>
        <div class="field"><label>转折后（价值）</label><input class="input" data-bf="valueAfter" value="${esc(b.valueAfter || '')}" placeholder="如：暴露、失去退路" /></div>
        <div class="field full"><label>出章钩子</label><input class="input" data-bf="exit_hook" value="${esc(b.exit_hook || '')}" /></div>
      </div>
    </div>`).join('');

  const tm = o.themeMove || {};
  const hasTheme = !!S.project?.bible?.themeCard;
  const ruleAudit = o.ruleAudit;
  const contAudit = o.continuityAudit;
  const auditIssues = [
    ...(ruleAudit?.issues || []),
    ...(contAudit?.issues || []),
    ...(o.recapAudit?.issues || []),
    ...(o.looseOpAudit?.issues || []),
  ];
  const audit = { ok: ruleAudit?.ok !== false && contAudit?.ok !== false, issues: auditIssues };
  const breach = ruleAudit?.breach || null;
  const breachN = Number(breach?.n) || 0;
  const breachEarlier = !!breach && breachN > 0 && breachN < S.n;
  const breachCommitted = !!breach?.committed;
  // 兼容旧审计：没有 breach 字段时用 prior 和下限判断
  const legacyBroken = (!breach && ruleAudit?.prior && S.project?.bible?.rulebook?.state)
    ? S.project.bible.rulebook.state
      .filter((s) => s.min != null && Number(ruleAudit.prior[s.key]) < Number(s.min))
      .map((s) => ({ label: s.label || s.key, value: Number(ruleAudit.prior[s.key]), min: Number(s.min) }))
    : [];
  const needsRecompute = breachCommitted || legacyBroken.length > 0;
  const needsEarlierFix = breachEarlier && !breachCommitted;
  const canRepairRules = !!ruleAudit && ruleAudit.ok === false && !needsRecompute && !needsEarlierFix;
  const ledgerHtml = needsRecompute ? `
    <div class="flag-row mt" style="align-items:flex-start">
      <span class="chip bad tiny">前文已登记账本越界</span>
      <div class="small">
        ${(breach?.states || legacyBroken).map((s) => `<div>· ${esc(s.label)} = ${s.value}，低于下限 ${s.min}${breach?.n ? `（第${breach.n}章后）` : ''}</div>`).join('')}
        <div class="muted">这是已登记账本的问题，重建本章大纲无效；先重算账本。</div>
      </div>
    </div>
    <div class="btn-row" style="margin-top:8px"><button class="btn sm primary" id="recompute-ledger">重算规则账本</button><span class="tiny muted">只重放已定稿章节的账本，不改正文</span></div>`
    : needsEarlierFix ? `
    <div class="flag-row mt" style="align-items:flex-start">
      <span class="chip bad tiny">前文大纲越界</span>
      <div class="small">
        ${breach.states.map((s) => `<div>· 第${breach.n}章把「${esc(s.label)}」扣到 ${s.value}，低于下限 ${s.min}</div>`).join('')}
        <div class="muted">问题在第${breach.n}章，不在本章；先修那一章的大纲。</div>
      </div>
    </div>
    <div class="btn-row" style="margin-top:8px"><button class="btn sm primary" id="go-breach-chapter" data-n="${breachN}">去修第${breachN}章</button></div>`
    : '';
  const auditHtml = audit.issues.length ? `
    ${ledgerHtml}
    <div class="flag-row mt" style="align-items:flex-start">
      <span class="chip ${audit.ok ? 'warn' : 'bad'} tiny">${audit.ok ? '规则/连续性提示' : '规则/连续性冲突'}</span>
      <div class="small">${audit.issues.slice(0, 5).map((x) => `<div>· ${esc(x.message)}</div>`).join('')}${audit.issues.length > 5 ? `<div class="muted">还有 ${audit.issues.length - 5} 条…</div>` : ''}</div>
    </div>
    ${canRepairRules ? `<div class="btn-row" style="margin-top:8px"><button class="btn sm primary" id="repair-outline">一键按规则重建大纲</button><span class="tiny muted">保留剧情意图，只修 ruleOps / stateDelta 与不合法动作</span></div>` : ''}` : '';
  // 写前逻辑审校（含场景同构）：首轮通过时也会有 medium 级提示，必须在大纲页可见
  const logicAudit = o.logicAudit;
  const logicIssues = Array.isArray(logicAudit?.issues) ? logicAudit.issues : [];
  const logicHtml = logicIssues.length ? `
    <div class="flag-row mt" style="align-items:flex-start">
      <span class="chip ${logicIssues.some((x) => x.severity === 'high') ? 'bad' : 'warn'} tiny">写前逻辑审校 · ${logicIssues.length} 条</span>
      <div class="small">
        ${logicIssues.slice(0, 4).map((x) => `<div>· [${esc(x.severity || '')}/${esc(x.type || 'logic')}] ${esc(x.where || '')}：${esc(x.why || '')}${x.fix ? `<span class="muted">（改法：${esc(x.fix)}）</span>` : ''}</div>`).join('')}
        ${logicIssues.length > 4 ? `<div class="muted">还有 ${logicIssues.length - 4} 条…</div>` : ''}
      </div>
    </div>` : '';
  const themeBlock = `<div class="card-sub">
    <div class="row" style="justify-content:space-between;align-items:center">
      <div class="sub-title">主题动作</div>
      <span class="chip plain tiny">${hasTheme ? '按主题卡执行' : '尚未设置主题卡'}</span>
    </div>
    ${hasTheme ? '' : `<p class="small muted" style="margin:6px 0 0">没有主题卡时这一组可以留空；去构思页生成主题卡后，大纲会自动补上主题动作。</p>`}
    <div class="grid-2 mt">
      <div class="field full"><label>被检验的信念</label><input class="input" id="o-tm-belief" value="${esc(tm.beliefTested || '')}" placeholder="这一章主角信的东西被什么逼到墙角" /></div>
      <div class="field"><label>选择</label><input class="input" id="o-tm-choice" value="${esc(tm.choice || '')}" /></div>
      <div class="field"><label>代价</label><input class="input" id="o-tm-cost" value="${esc(tm.cost || '')}" /></div>
      <div class="field"><label>母题</label><input class="input" id="o-tm-motif" value="${esc(tm.motif || '')}" /></div>
      <div class="field"><label>留下的问题</label><input class="input" id="o-tm-question" value="${esc(tm.question || '')}" /></div>
    </div>
  </div>`;

  return `<div class="card">
    <div class="row" style="justify-content:space-between;align-items:flex-start">
      <div class="card-title" style="margin:0">第${S.n}章 分镜</div>
      <span class="chip ${audit && !audit.ok ? 'bad' : 'plain'}">${esc(audit && !audit.ok ? '规则/连续性冲突' : o.hookType || '')}</span>
    </div>
    ${auditHtml}
    ${logicHtml}
    <div class="col mt">
      <div class="field"><label>标题</label><input class="input" id="o-title" value="${esc(o.title || '')}" /></div>
      <div class="field"><label>本章作用（如何服务卷目标）</label><input class="input" id="o-purpose" value="${esc(o.purpose || '')}" /></div>
      <div class="grid-2">
        <div class="field"><label>本章新事件（上一章没发生过）</label><input class="input" id="o-new-event" value="${esc(o.newEvent || '')}" placeholder="如：第一次私访窑口摸碎瓷" /></div>
        <div class="field"><label>卷阶梯第几级</label><input class="input" id="o-volume-step" type="number" min="1" max="5" value="${o.volumeStep || ''}" placeholder="1–5" /></div>
      </div>
      <div class="grid-2">
        <div class="field"><label>目标字数</label><input class="input" id="o-words" type="number" value="${o.targetWords || 2400}" /></div>
        <div class="field"><label>在场角色（逗号分隔）</label><input class="input" id="o-cast" value="${esc(castText(o.cast))}" /></div>
      </div>
      <div class="field"><label>必须包含</label><input class="input" id="o-must" value="${esc(listText(o.mustInclude))}" /></div>
      <div class="field"><label>禁止出现</label><input class="input" id="o-avoid" value="${esc(listText(o.mustAvoid))}" /></div>
      <div class="field"><label>正则必须命中（一行一条；写后确定性校验，宁缺毋滥）</label>
        <textarea class="input" id="o-must-regex" rows="2" placeholder="例如：别回头${'\n'}长寿面">${esc((o.mustRegex || []).join('\n'))}</textarea></div>
    </div>
    <div class="hr"></div>
    ${themeBlock}
    <div class="hr"></div>
    <div class="col" id="beats">${beats}</div>
    <div class="btn-row mt">
      <button class="btn" id="add-beat">＋ 加一个 beat</button>
    </div>
    <div class="btn-row mt-lg">
      <button class="btn primary" id="save-outline">保存分镜</button>
      <button class="btn" id="check-outline-rules">核对规则</button>
      <button class="btn" id="regen-outline">重新生成</button>
      <button class="btn" id="write-chapter">生成本章正文</button>
      <button class="btn ghost" id="open-write">去写作页编辑</button>
    </div>
  </div>`;
}

function bindChapterRows(root) {
  $$('.chapter-row', root).forEach((r) => r.addEventListener('click', async (ev) => {
    if (ev.target.closest('.chapter-check')) return;
    await loadChapter(Number(r.dataset.n));
    $$('.chapter-row', root).forEach((x) => x.classList.toggle('on', x === r));
    $('#outline-editor').innerHTML = editorHtml();
    bindEditor(root);
  }));
  $$('.chapter-check', root).forEach((box) => box.addEventListener('click', (ev) => ev.stopPropagation()));
  $$('.chapter-check', root).forEach((box) => box.addEventListener('change', () => {
    const n = Number(box.dataset.check);
    if (box.checked) batchSel.add(n); else batchSel.delete(n);
    updateBatchBar(root);
  }));
}

function updateBatchBar(root) {
  const bar = $('#batch-bar', root);
  if (!bar) return;
  bar.style.display = batchSel.size ? '' : 'none';
  $('#batch-count', root).textContent = `已选 ${batchSel.size} 章`;
  ['#batch-review', '#batch-chronicle', '#batch-clear'].forEach((sel) => { $(sel, root).disabled = !batchSel.size; });
}

async function openTrash() {
  try {
    const r = await api.trash(S.project.id);
    const items = r.trash || [];
    const row = (it) => `<div class="canon-item">
      <div class="ci-head">
        <span class="chip plain tiny">第 ${it.n} 章</span>
        <span class="ci-title">${esc(it.chapter.title || `第${it.n}章`)}</span>
        <span class="tiny muted" style="margin-left:auto">${esc((it.deletedAt || '').slice(0, 16).replace('T', ' '))} · ${it.chapter.wordCount || 0} 字</span>
        <button class="btn tiny primary" data-trash-restore="${it.id}">恢复</button>
        <button class="btn tiny ghost" data-trash-del="${it.id}" style="color:var(--bad)">删除记录</button>
      </div>
      <div class="ci-body muted small">${esc((it.chapter.text || '').slice(0, 60))}…</div>
    </div>`;
    openModal(`
      <h2>章节回收站</h2>
      <div class="m-sub">删除的章节在这里保留，可恢复到原章节号；原号被占用时无法恢复。</div>
      <div class="col" style="gap:8px;max-height:52vh;overflow:auto">
        ${items.length ? items.map(row).join('') : '<div class="empty" style="padding:24px"><p>回收站是空的。</p></div>'}
      </div>
      <div class="modal-foot">
        ${items.length ? '<button class="btn danger" id="trash-purge">清空回收站</button>' : ''}
        <button class="btn ghost" data-close>关闭</button>
      </div>
    `, {
      onMount(m) {
        $$('[data-trash-restore]', m).forEach((b) => b.addEventListener('click', async () => {
          try {
            const res = await api.restoreTrash(S.project.id, b.dataset.trashRestore);
            closeModal();
            toast(`已恢复第 ${res.n} 章《${res.title}》`);
            await refreshProject();
            render($('#view'));
          } catch (e) { toast(e.message, 'err'); }
        }));
        $$('[data-trash-del]', m).forEach((b) => b.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          try {
            await api.purgeTrash(S.project.id, { trashId: b.dataset.trashDel });
            b.closest('.canon-item')?.remove();
            toast('记录已删除（不可恢复）');
          } catch (e) { toast(e.message, 'err'); }
        }));
        $('#trash-purge', m)?.addEventListener('click', async () => {
          const ok = await confirmDialog('清空回收站？', '所有已删除章节将不可恢复。', { danger: true, okText: '清空' });
          if (!ok) return;
          try {
            await api.purgeTrash(S.project.id, { all: true });
            closeModal();
            toast('回收站已清空');
          } catch (e) { toast(e.message, 'err'); }
        });
      },
    });
  } catch (e) { toast(e.message, 'err'); }
}

async function runBatch(root, type, label) {  const ns = [...batchSel].sort((a, b) => a - b);
  if (!ns.length) return;
  const verb = type === 'batch_review' ? '重新审校' : '重算记忆';
  const ok = await confirmDialog(`${verb} ${ns.length} 章？`,
    type === 'batch_review'
      ? `将逐章调用主审+对抗审（${ns.join('、')}），成本随章数增加。`
      : `将逐章重跑编年史并覆盖这些章的摘要与事实登记（${ns.join('、')}），正文不动。`,
    { okText: verb });
  if (!ok) return;
  try {
    await api.batchChapters(S.project.id, { type, ns });
    toast(`${label}任务已开始，可在任务抽屉查看进度`);
    await refreshJobs();
  } catch (e) { toast(e.message, 'err'); }
}

function bindVolumeToggles(root) {
  $$('[data-expand-vol]', root).forEach((b) => b.addEventListener('click', () => {
    if (!S.expandedVolumes) S.expandedVolumes = {};
    const n = Number(b.dataset.expandVol);
    S.expandedVolumes[n] = !S.expandedVolumes[n];
    const list = $('#vol-list', root);
    if (!list) return;
    list.innerHTML = volumesHtml();
    bindChapterRows(root);
    bindVolumeToggles(root);
  }));
  $$('[data-vol-more]', root).forEach((b) => b.addEventListener('click', () => {
    const n = Number(b.dataset.volMore);
    outlineLimits[n] = (outlineLimits[n] || 0) + 160;
    const list = $('#vol-list', root);
    if (!list) return;
    list.innerHTML = volumesHtml();
    bindChapterRows(root);
    bindVolumeToggles(root);
  }));
}

function bind(root) {
  bindChapterRows(root);
  bindVolumeToggles(root);

  $('#batch-review', root)?.addEventListener('click', () => runBatch(root, 'batch_review', '批量重审'));
  $('#batch-chronicle', root)?.addEventListener('click', () => runBatch(root, 'batch_chronicle', '批量重算记忆'));
  $('#batch-clear', root)?.addEventListener('click', () => {
    batchSel.clear();
    $$('.chapter-check', root).forEach((box) => { box.checked = false; });
    updateBatchBar(root);
  });

  $('#open-trash', root)?.addEventListener('click', openTrash);

  $$('[data-vstage]', root).forEach((sel) => sel.addEventListener('change', async () => {
    const v = S.project.volumes.find((x) => x.n === Number(sel.dataset.vstage));
    if (!v) return;
    v.themeStage = sel.value;
    try {
      await api.patchProject(S.project.id, { volumes: S.project.volumes });
      toast(v.themeStage ? `第${v.n}卷主题阶段：${v.themeStage}` : `已清除第${v.n}卷主题阶段`);
    } catch (e) { toast(e.message, 'err'); }
  }));

  const goBible = $('#go-bible', root);
  if (goBible) goBible.addEventListener('click', () => navigate('concept'));  const goConceptBible = $('#go-concept-bible', root);
  if (goConceptBible) goConceptBible.addEventListener('click', () => navigate('concept'));
  const replan = $('#replan', root);
  if (replan) replan.addEventListener('click', async () => {
    try {
      const r = await progress.track('重排分卷', () => api.volumes(S.project.id), { detail: '按新圣经重排卷目标' });
      S.project.volumes = r.volumes;
      S.chapters = r.chapters || S.chapters;
      await refreshProject();
      render($('#view'));
      toast('分卷已按新圣经重排，正在重生成前 3 章大纲');
      const maxN = S.chapters.length ? Math.max(...S.chapters.map((c) => c.n)) : 0;
      await batchOutline(1, Math.min(3, maxN));
    } catch (e) { toast(e.message, 'err'); }
  });

  $('#batch-outline', root).addEventListener('click', () => {
    batchOutline(Number($('#batch-from', root).value) || 1, Number($('#batch-to', root).value) || 3);
  });

  $('#dedupe-titles', root).addEventListener('click', async () => {
    const ok = await confirmDialog('修复重复标题？', '按章节顺序检查全书标题，重复的会自动加上场景前缀或序号；正文不改。', { okText: '开始修复' });
    if (!ok) return;
    try {
      const r = await progress.track('修复重复标题', () => api.post(`/projects/${S.project.id}/titles/dedupe`, {}), { detail: '只改标题，不动正文' });
      await refreshProject();
      render($('#view'));
      toast(r.changed ? `已修复 ${r.changed} 个重复标题` : '没有发现重复标题');
    } catch (e) { toast(e.message, 'err'); }
  });

  $('#add-chapter', root).addEventListener('click', async () => {
    const n = Math.max(0, ...S.chapters.map((c) => c.n)) + 1;
    try {
      await api.post(`/projects/${S.project.id}/chapters`, { n });
      await refreshProject();
      await loadChapter(n);
      render($('#view'));
      toast(`已添加第${n}章`);
    } catch (e) { toast(e.message, 'err'); }
  });

  bindEditor(root);
}

function bindEditor(root) {
  const gen = $('#gen-outline', root);
  if (gen) gen.addEventListener('click', () => generateOutline(S.n));
  const openW = $$('#open-write', root);
  openW.forEach((b) => b.addEventListener('click', () => navigate('write', S.n)));

  const addBeat = $('#add-beat', root);
  if (addBeat) addBeat.addEventListener('click', () => {
    const box = $('#beats', root);
    const idx = $$('.beat-card', box).length;
    box.insertAdjacentHTML('beforeend', beatTemplate(idx, {}));
    bindBeatDelete(root);
  });

  bindBeatDelete(root);

  const save = $('#save-outline', root);
  if (save) save.addEventListener('click', saveOutline);
  const checkRules = $('#check-outline-rules', root);
  if (checkRules) checkRules.addEventListener('click', checkOutlineRules);
  const repairOutline = $('#repair-outline', root);
  if (repairOutline) repairOutline.addEventListener('click', async () => {
    repairOutline.disabled = true;
    try {
      const r = await progress.track('按规则重建大纲', () => api.repairOutline(S.project.id, S.n, { maxAttempts: 3 }), {
        detail: '保留剧情意图，按规则账本修 ruleOps / stateDelta',
      });
      await refreshProject(true);
      await loadChapter(S.n);
      render($('#view'));
      const missing = (r.issues || []).some((x) => /不在规则系统的 terms/.test(x.message));
      toast(r.fixed
        ? `大纲已按规则重建通过（${r.attempts} 次尝试）`
        : (missing ? `仍缺少规则操作定义，请先在规则卡补充（${r.issues?.length || 0} 条冲突）` : `仍存在 ${r.issues?.length || 0} 条规则冲突，已恢复原大纲`),
      r.fixed ? '' : 'err');
    } catch (e) { toast(e.message, 'err'); }
    finally { repairOutline.disabled = false; }
  });
  const regen = $('#regen-outline', root);
  if (regen) regen.addEventListener('click', () => generateOutline(S.n));
  const recompute = $('#recompute-ledger', root);
  if (recompute) recompute.addEventListener('click', async () => {
    recompute.disabled = true;
    try { await recomputeLedger(); }
    catch (e) { toast(e.message, 'err'); }
    finally { recompute.disabled = false; }
  });
  const goBreach = $('#go-breach-chapter', root);
  if (goBreach) goBreach.addEventListener('click', async () => {
    const n = Number(goBreach.dataset.n) || S.n;
    await loadChapter(n);
    render($('#view'));
  });
  const writeBtn = $('#write-chapter', root);
  if (writeBtn) writeBtn.addEventListener('click', startWrite);
}

function bindBeatDelete(root) {
  $$('[data-del-beat]', root).forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.addEventListener('click', () => {
      b.closest('.beat-card').remove();
    });
  });
}

function beatTemplate(i, b) {
  return `<div class="beat-card" data-beat="${i}">
    <div class="beat-head"><span class="b-idx">BEAT ${i + 1}</span>
      <button class="btn tiny ghost" data-del-beat="${i}">删除</button></div>
    <div class="beat-grid">
      <div class="field"><label>POV</label><input class="input" data-bf="pov" value="${esc(b.pov || '')}" /></div>
      <div class="field"><label>地点</label><input class="input" data-bf="place" value="${esc(b.place || '')}" /></div>
      <div class="field"><label>时间</label><input class="input" data-bf="time" value="${esc(b.time || '')}" /></div>
      <div class="field"><label>目标</label><input class="input" data-bf="goal" value="${esc(b.goal || '')}" /></div>
      <div class="field full"><label>阻碍</label><input class="input" data-bf="obstacle" value="${esc(b.obstacle || '')}" /></div>
      <div class="field full"><label>转折（必须写出来）</label><input class="input" data-bf="turn" value="${esc(b.turn || '')}" /></div>
      <div class="field"><label>转折前（价值）</label><input class="input" data-bf="valueBefore" value="${esc(b.valueBefore || '')}" placeholder="如：安全、被信任" /></div>
      <div class="field"><label>转折后（价值）</label><input class="input" data-bf="valueAfter" value="${esc(b.valueAfter || '')}" placeholder="如：暴露、失去退路" /></div>
      <div class="field full"><label>出章钩子</label><input class="input" data-bf="exit_hook" value="${esc(b.exit_hook || '')}" /></div>
    </div></div>`;
}

async function recomputeLedger() {
  const r = await progress.track('重算规则账本', () => api.recomputeRuleStates(S.project.id), {
    detail: '按修正后的算法重放已定稿章节，并刷新大纲审计',
  });
  await refreshProject(true);
  await loadChapter(S.n);
  render($('#view'));
  toast(`账本已重算：${r.changed}/${r.total} 章有变化，${r.audits || 0} 章大纲审计已刷新`);
  return r;
}

async function checkOutlineRules() {
  try {
    const r = await progress.track('核对规则账本', () => api.checkRulebook(S.project.id, { n: S.n }), {
      detail: '按已保存的分镜检查规则操作、数值累计与 stateDelta',
    });
    const issues = r.issues || [];
    const math = r.math || {};
    const broken = r.ledgerBroken || [];
    const breach = r.ledgerBreach || null;
    const breachEarlier = !!breach && !breach.committed && Number(breach.n) < S.n;
    openModal(`
      <h2>第${S.n}章规则核对</h2>
      <div class="m-sub">按已保存的分镜核对；未保存的修改请先保存再查。</div>
      <div class="flag-row" style="margin:10px 0">
        <span class="chip ${r.ok ? 'teal' : 'bad'} tiny">${r.ok ? '通过' : '有冲突'}</span>
        <span>${esc(math.source || '')}${math.prior ? ` · 账本：${Object.entries(math.prior).map(([k, v]) => `${esc(k)}=${esc(v)}`).join('，')}` : ''}</span>
      </div>
      ${(broken.length || breachEarlier) ? `<div class="flag-row" style="margin:8px 0">
        <span class="chip bad tiny">${breachEarlier ? '前文大纲越界' : '前文已登记账本越界'}</span>
        <span class="small">${breachEarlier
          ? `第${breach.n}章把「${esc(breach.states.map((s) => s.label).join('、'))}」扣到下限以下；先修第${breach.n}章。`
          : `${(breach?.states || broken).map((s) => `${esc(s.label)}=${s.value}（下限 ${s.min}）`).join('，')}；先重算账本。`}</span>
      </div>` : ''}
      ${issues.length ? `<div class="canon-list">${issues.map((x) => `
        <div class="canon-item">
          <div class="ci-head">
            <span class="chip ${x.level === 'error' ? 'bad' : 'warn'} tiny">${x.level === 'error' ? '冲突' : '提示'}</span>
            <span class="ci-title">${esc(x.where)}</span>
          </div>
          <div class="ci-body">${esc(x.message)}</div>
        </div>`).join('')}</div>` : '<p class="small muted">规则操作、状态变化与前文累计一致。</p>'}
      <div class="modal-foot">
        ${breachEarlier
          ? `<button class="btn ghost" data-close>取消</button><button class="btn primary" id="modal-go-breach" data-n="${Number(breach.n)}">去修第${Number(breach.n)}章</button>`
          : (broken.length
            ? '<button class="btn ghost" data-close>取消</button><button class="btn primary" id="modal-recompute">重算规则账本</button>'
            : '<button class="btn primary" data-close>知道了</button>')}
      </div>`, {
      onMount(m) {
        $('[data-close]', m)?.addEventListener('click', closeModal);
        const rc = $('#modal-recompute', m);
        if (rc) rc.addEventListener('click', async () => {
          rc.disabled = true;
          try { closeModal(); await recomputeLedger(); }
          catch (e) { toast(e.message, 'err'); }
        });
        const gb = $('#modal-go-breach', m);
        if (gb) gb.addEventListener('click', async () => {
          const n = Number(gb.dataset.n) || S.n;
          closeModal();
          await loadChapter(n);
          render($('#view'));
        });
      },
    });
  } catch (e) { toast(e.message, 'err'); }
}

async function saveOutline() {
  const root = $('#outline-editor');
  const p = S.project;
  const outline = JSON.parse(JSON.stringify(S.chapter?.outline || {}));
  outline.title = $('#o-title', root).value.trim();
  outline.purpose = $('#o-purpose', root).value.trim();
  outline.newEvent = $('#o-new-event', root)?.value.trim() || '';
  outline.volumeStep = Number($('#o-volume-step', root)?.value) || 0;
  outline.targetWords = Number($('#o-words', root).value) || 2400;
  outline.cast = $('#o-cast', root).value.split(/[，,]/).map((s) => s.trim()).filter(Boolean);
  outline.mustInclude = $('#o-must', root).value.split(/[；;]/).map((s) => s.trim()).filter(Boolean);
  outline.mustAvoid = $('#o-avoid', root).value.split(/[；;]/).map((s) => s.trim()).filter(Boolean);
  outline.mustRegex = $('#o-must-regex', root)?.value.split(/\n/).map((s) => s.trim()).filter(Boolean) || [];
  const themeMove = {
    beliefTested: $('#o-tm-belief', root)?.value.trim() || '',
    choice: $('#o-tm-choice', root)?.value.trim() || '',
    cost: $('#o-tm-cost', root)?.value.trim() || '',
    motif: $('#o-tm-motif', root)?.value.trim() || '',
    question: $('#o-tm-question', root)?.value.trim() || '',
  };
  outline.themeMove = Object.values(themeMove).some(Boolean) ? themeMove : null;
  delete outline.ruleAudit;
  outline.beats = $$('.beat-card', root).map((card) => {
    const b = {};
    $$('[data-bf]', card).forEach((i) => { b[i.dataset.bf] = i.value.trim(); });
    return b;
  });
  try {
    const r = await api.saveChapter(p.id, S.n, { outline, title: outline.title });
    S.chapter = r.chapter;
    await refreshProject(true);
    render($('#view'));
    toast('分镜已保存');
  } catch (e) { toast(e.message, 'err'); }
}

async function generateOutline(n) {
  const meta = S.chapters.find((c) => c.n === n);
  if (meta?.wordCount > 0) {
    const ok = await confirmDialog('本章已有正文', '重新生成大纲会让正文与分镜不一致；正文不会自动改写。继续？', { danger: true, okText: '继续' });
    if (!ok) return;
  }
  toast(`正在生成第${n}章大纲…`);
  try {
    await progress.track(`生成第${n}章大纲`, () => api.outline(S.project.id, n), { detail: '读取圣经、分卷、在场人物与已用桥段' });
    await refreshProject(true);
    await loadChapter(n);
    render($('#view'));
    toast('大纲已生成');
  } catch (e) { toast(e.message, 'err'); }
}

async function batchOutline(from, to) {
  if (to < from) return toast('区间不正确', 'err');
  const written = S.chapters.filter((c) => c.n >= from && c.n <= to && c.wordCount > 0).map((c) => `第${c.n}章`);
  if (written.length) {
    const ok = await confirmDialog(
      '目标章节已有正文',
      `${written.join('、')} 已有正文，重新生成大纲会让正文与分镜不一致（正文不会自动改写）。继续？`,
      { danger: true, okText: '继续' },
    );
    if (!ok) return;
  }
  let plan;
  try {
    plan = (await api.batchPlan(S.project.id, { type: 'outline', from, to })).plan;
  } catch (e) { return toast(e.message, 'err'); }
  previewBatch({
    title: `批量生成大纲 ${from}–${to}`,
    plan,
    showOptions: false,
    onStart: async () => {
      try {
        const r = await api.createJob(S.project.id, { type: 'outline-batch', from, to });
        progress.begin(`批量生成大纲 ${from}–${to}`, {
          jobId: r.job.id, detail: '已排队：3 章并行',
          onCancel: () => api.cancelJob(r.job.id),
        });
        toast(`已开始批量生成 ${from}–${to} 章大纲`);
        emit('open-drawer');
        await refreshJobs();
      } catch (e) { toast(e.message, 'err'); }
    },
  });
}

async function startWrite() {
  try {
    const r = await api.write(S.project.id, S.n, {});
    progress.begin(`生成第${S.n}章`, {
      jobId: r.job.id, detail: '已排队：大纲 → 正文 → 审校 → 记忆',
      onCancel: () => api.cancelJob(r.job.id),
    });
    toast(`第${S.n}章开始生成`);
    S.activeJobId = r.job.id;
    emit('open-drawer');
    await refreshJobs();
    navigate('write', S.n);
  } catch (e) { toast(e.message, 'err'); }
}
