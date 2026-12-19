import { api } from '../api.js';
import * as progress from '../progress.js';
import { $, $$, esc, toast, openModal, closeModal, confirmDialog, emptyState, timeAgo } from '../ui.js';
import { S, refreshMemory, emit } from '../store.js';

const TABS = [
  ['characters', '人物卡'],
  ['canon', '世界设定'],
  ['locations', '地点'],
  ['foreshadows', '伏笔'],
  ['promises', '承诺账本'],
  ['facts', '事实账本'],
  ['props', '物证账本'],
  ['relations', '关系图谱'],
];

export function render(root) {
  if (!S.project) return;
  if (!S.memory) { root.innerHTML = `<div class="empty"><p>记忆尚未加载</p></div>`; return; }
  const m = S.memory;
  root.innerHTML = `
    <div class="section-head">
      <div><h2>设定库</h2><span class="sub">这里的条目是硬约束，生成时会强制注入</span></div>
      <div class="btn-row">
        <button class="btn" id="btn-impact">影响面分析</button>
        ${['props', 'facts', 'relations'].includes(S.canonTab) ? '' : `<button class="btn primary" id="btn-add">＋ 新增${tabLabel()}</button>`}
      </div>
    </div>
    <div class="tabs">${TABS.map(([k, l]) => `<button class="tab ${S.canonTab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="canon-body">${bodyHtml(m)}</div>
  `;
  bind(root);
}

export function primary() { openEditor(null); }

function tabLabel() {
  if (S.canonTab === 'promises') return '承诺';
  return (TABS.find(([k]) => k === S.canonTab) || TABS[0])[1].replace('卡', '');
}

function bodyHtml(m) {
  if (S.canonTab === 'characters') return charsHtml(m);
  if (S.canonTab === 'canon') return canonHtml(m);
  if (S.canonTab === 'locations') return locationsHtml(m);
  if (S.canonTab === 'promises') return promisesHtml(m);
  if (S.canonTab === 'facts') return factsHtml(m);
  if (S.canonTab === 'props') return propsHtml(m);
  if (S.canonTab === 'relations') return relationsHtml(m);
  return foreshadowHtml(m);
}

function charsHtml(m) {
  if (!m.characters.length) {
    return emptyState('人', '还没有人物卡', '生成全书圣经时会自动建立主角与配角的卡片。', `<button class="btn primary" id="empty-add">手动添加</button>`);
  }
  return `<div class="char-grid">${m.characters.map((c) => `
    <div class="char-card" data-id="${c.id}">
      <div class="cc-head">
        <div><div class="cc-name">${esc(c.name)}</div><div class="cc-role">${esc(c.role || '角色')}</div></div>
        <div class="row" style="gap:4px">
          <button class="btn tiny" data-edit="${c.id}">编辑</button>
          <button class="btn tiny ghost" data-impact-one="${c.id}" data-term="${esc(c.name)}">影响</button>
          <button class="btn tiny ghost" data-del="${c.id}" style="color:var(--bad)">删除</button>
        </div>
      </div>
      ${c.desire ? `<div class="cc-line"><b>欲望</b><span>${esc(c.desire)}</span></div>` : ''}
      ${c.flaw ? `<div class="cc-line"><b>缺陷</b><span>${esc(c.flaw)}</span></div>` : ''}
      ${c.voice ? `<div class="cc-line"><b>口吻</b><span>${esc(c.voice)}</span></div>` : ''}
      ${c.secret ? `<div class="cc-line"><b>秘密</b><span>${esc(c.secret)}</span></div>` : ''}
      ${stateText(c) ? `<div class="cc-state">${esc(stateText(c))}</div>` : ''}
    </div>`).join('')}</div>`;
}

function stateText(c) {
  const s = c.state || {};
  return [
    s.location ? `位置 ${s.location}` : '',
    s.condition ? s.condition : '',
    s.holding ? `持有 ${s.holding}` : '',
    s.knows?.length ? `已知 ${s.knows.slice(-2).join('、')}` : '',
  ].filter(Boolean).join(' · ');
}

function canonHtml(m) {
  if (!m.canon.length) return emptyState('设', '还没有世界设定', '规则、物品、组织、术语都可以登记在这里。');
  return `<div class="canon-list">${m.canon.map((c) => `
    <div class="canon-item">
      <div class="ci-head">
        <span class="chip plain tiny">${kindLabel(c.kind)}</span>
        <span class="ci-title">${esc(c.title)}</span>
        ${c.anchors?.length ? `<span class="tiny muted">第${c.anchors.slice(0, 3).join('、')}章</span>` : ''}
        <span class="ci-actions">
          <button class="btn tiny ghost" data-impact-one="${c.id}" data-term="${esc(c.title)}">影响</button>
          <button class="btn tiny ghost" data-edit="${c.id}">编辑</button>
          <button class="btn tiny ghost" data-del="${c.id}">删除</button>
        </span>
      </div>
      <div class="ci-body">${esc(c.body || '')}</div>
    </div>`).join('')}</div>`;
}

function locationsHtml(m) {
  const list = m.locations || [];
  if (!list.length) return emptyState('境', '还没有地点卡', '常驻场景建议记录"声音 / 气味 / 光线"，保证每次描写一致。');
  return `<div class="canon-list">${list.map((l) => `
    <div class="canon-item">
      <div class="ci-head">
        <span class="ci-title">${esc(l.name)}</span>
        <span class="ci-actions">
          <button class="btn tiny ghost" data-impact-one="${l.id}" data-term="${esc(l.name)}">影响</button>
          <button class="btn tiny ghost" data-edit="${l.id}">编辑</button>
          <button class="btn tiny ghost" data-del="${l.id}">删除</button>
        </span>
      </div>
      <div class="ci-body">${esc(l.body || '')}</div>
      ${l.senses ? `<div class="row wrap small muted mt" style="gap:14px">
        <span>声：${esc(l.senses.sound || '—')}</span>
        <span>味：${esc(l.senses.smell || '—')}</span>
        <span>光：${esc(l.senses.light || '—')}</span></div>` : ''}
    </div>`).join('')}</div>`;
}

function factsHtml(m) {
  const list = m.facts || [];
  const active = list.filter((f) => f.status === 'active');
  const retired = list.filter((f) => f.status !== 'active');
  const row = (f) => `<div class="canon-item">
    <div class="ci-head">
      <span class="ci-title">${esc(f.subject)}</span>
      <span class="chip plain tiny">${esc(f.predicate)}</span>
      <span class="small">${esc(f.object)}</span>
      <span class="tiny muted" style="margin-left:auto">第${f.chapter}章${f.retiredChapter ? ` · 第${f.retiredChapter}章失效` : ''}</span>
      <button class="btn tiny ghost" data-del-fact="${f.id}">删除</button>
    </div>
  </div>`;
  return `<div class="small muted mb">事实由编年史官在定稿后抽取；单值事实（生死/位置/身份/状态）自动失效，多值事实（持有/关系/知情）需要明确失去时才会失效。</div>
    <div class="section-head" style="margin-top:8px"><h2 style="font-size:14px">生效中（${active.length}）</h2></div>
    <div class="canon-list">${active.length ? active.map(row).join('') : '<div class="small muted">暂无</div>'}</div>
    <div class="section-head" style="margin-top:18px"><h2 style="font-size:14px">已失效（${retired.length}）</h2></div>
    <div class="canon-list">${retired.length ? retired.map(row).join('') : '<div class="small muted">暂无</div>'}</div>`;
}


function propsHtml(m) {
  const list = m.props || [];
  if (!list.length) {
    return emptyState('物', '还没有物证记录', '写完章节后，编年史会记录关键物件的持有者、位置和状态（锁起 / 遗失 / 已毁 / 被夺）；写前会检查“锁起的物件不能直接拿来用”。');
  }
  const stateLabel = { held: '在手', locked: '锁起', lost: '遗失', destroyed: '已毁', taken: '被夺', unknown: '不明' };
  const stateClass = { held: 'ok', locked: 'warn', lost: 'bad', destroyed: 'bad', taken: 'bad', unknown: 'plain' };
  return `<div class="small muted mb">物证由编年史在定稿后抽取；写正文前会拿这份账本做连续性检查，标记为「锁起 / 遗失 / 已毁 / 被夺」的物件必须写明取回过程才能使用。</div>
    <div class="canon-list">${list.map((p) => `
      <div class="canon-item">
        <div class="ci-head">
          <span class="ci-title">${esc(p.name)}</span>
          <span class="chip ${stateClass[p.state] || 'plain'} tiny">${stateLabel[p.state] || esc(p.state || '不明')}</span>
          ${p.holder ? `<span class="tiny muted">持有：${esc(p.holder)}</span>` : ''}
          ${p.place ? `<span class="tiny muted">位置：${esc(p.place)}</span>` : ''}
          <span class="tiny muted" style="margin-left:auto">第${p.chapter || '?'}章</span>
          <button class="btn tiny ghost" data-del-prop="${esc(p.id || p.name || '')}">删除</button>
        </div>
        ${p.note ? `<div class="ci-body">${esc(p.note)}</div>` : ''}
        ${p.knownBy?.length ? `<div class="tiny muted">知情：${p.knownBy.map(esc).join('、')}</div>` : ''}
        ${(p.history || []).length > 1 ? `<div class="tiny muted" style="margin-top:4px">履历：${p.history.map((h) => `第${esc(h.ch)}章 ${esc(stateLabel[h.state] || h.state)}${h.holder ? ` ${esc(h.holder)}` : ''}${h.place ? ` 在${esc(h.place)}` : ''}`).join(' → ')}</div>` : ''}
      </div>`).join('')}</div>`;
}

function relationsHtml(m) {
  const list = m.relations || [];
  const active = list.filter((r) => !r.retiredChapter || r.status === 'active');
  const retired = list.filter((r) => r.retiredChapter || r.status === 'retired');
  const row = (r) => `<div class="canon-item">
    <div class="ci-head">
      <span class="ci-title">${esc(r.from)} → ${esc(r.to)}</span>
      <span class="chip plain tiny">${esc(r.type || '关系')}</span>
      <span class="tiny muted" style="margin-left:auto">第${r.chapter || '?'}章${r.retiredChapter ? ` · 第${r.retiredChapter}章结束` : ''}</span>
      <button class="btn tiny ghost" data-del-rel="${esc(r.id || `${r.from || ''}->${r.to || ''}:${r.chapter || ''}`)}">删除</button>
    </div>
    ${r.note ? `<div class="ci-body">${esc(r.note)}</div>` : ''}
  </div>`;
  return `<div class="small muted mb">关系由编年史官在定稿后抽取；只记录正文明确发生的关系变化，生成正文时会按“已发生关系”注入。</div>
    <div class="section-head" style="margin-top:8px"><h2 style="font-size:14px">生效中（${active.length}）</h2></div>
    <div class="canon-list">${active.length ? active.map(row).join('') : '<div class="small muted">暂无</div>'}</div>
    <div class="section-head" style="margin-top:18px"><h2 style="font-size:14px">已结束（${retired.length}）</h2></div>
    <div class="canon-list">${retired.length ? retired.map(row).join('') : '<div class="small muted">暂无</div>'}</div>`;
}

function foreshadowHtml(m) {
  const all = m.foreshadows || [];
  const open = all.filter((f) => f.status === 'open');
  const paid = all.filter((f) => f.status === 'paid');
  const overdue = open.filter((f) => f.dueCh && S.n > f.dueCh + 3);
  const col = (title, items, cls) => `<div class="fs-col">
    <h4>${title}（${items.length}）</h4>
    ${items.length ? items.map((f) => `<div class="fs-item">
      <div class="fs-clue">${esc(f.clue)}</div>
      <div class="fs-meta"><span>埋于第${f.plantedCh}章</span><span>${f.dueCh ? `计划第${f.dueCh}章收` : ''}</span></div>
      ${f.status === 'open' ? `<div class="row" style="margin-top:6px;gap:5px">
        <button class="btn tiny primary" data-pay="${f.id}">标记回收</button>
        <button class="btn tiny ghost" data-del-fs="${f.id}">删除</button></div>` : `<div class="tiny muted" style="margin-top:4px">已回收于第${f.paidCh || '—'}章</div>`}
    </div>`).join('') : `<div class="tiny muted" style="padding:8px">暂无</div>`}
  </div>`;
  return `<div class="foreshadow-cols scroll-panes">
    ${col('待回收', open, '')}
    ${col('超期未收', overdue, '')}
    ${col('已回收', paid, '')}
  </div>`;
}

function promisesHtml(m) {
  const all = m.promises || [];
  const kindLabel2 = { goal: '目标', relationship: '关系', debt: '欠账', foreshadow: '伏笔' };
  const open = all.filter((p) => p.status === 'open')
    .sort((a, b) => (a.dueCh || 9999) - (b.dueCh || 9999));
  const closed = all.filter((p) => p.status !== 'open');
  const overdue = open.filter((p) => p.dueCh && p.dueCh < S.n - 2);
  const row = (p) => `<div class="canon-item">
    <div class="ci-head">
      <span class="chip plain tiny">${kindLabel2[p.kind] || '承诺'}</span>
      <span class="ci-title">${esc(p.text)}</span>
      <span class="chip ${p.status === 'paid' ? 'teal' : p.status === 'broken' ? 'bad' : p.dueCh && p.dueCh < S.n ? 'warn' : 'plain'} tiny">
        ${p.status === 'paid' ? '已兑现' : p.status === 'broken' ? '已违背' : p.dueCh ? `第${p.dueCh}章到期` : '未定期限'}
      </span>
      <span class="tiny muted">第${p.openedCh || '?'}章许下</span>
      <span class="ci-actions">
        ${p.status === 'open' ? `<button class="btn tiny primary" data-pay-promise="${p.id}">兑现</button>
          <button class="btn tiny ghost" data-break-promise="${p.id}">违背</button>` : `<span class="tiny muted">${p.closedCh ? `第${p.closedCh}章结束` : ''}</span>`}
        <button class="btn tiny ghost" data-del-promise="${p.id}">删除</button>
      </span>
    </div>
    ${p.cost ? `<div class="ci-body">代价：${esc(p.cost)}</div>` : ''}
  </div>`;
  return `<div class="small muted mb">承诺不是伏笔：它必须有“谁答应谁什么、何时兑现、兑现或违背要付什么代价”。编年史官会在定稿后自动登记；超期会在审校里告警。</div>
    <div class="section-head" style="margin-top:8px"><h2 style="font-size:14px">待兑现（${open.length}）</h2></div>
    <div class="canon-list">${open.length ? open.map(row).join('') : '<div class="small muted">暂无</div>'}</div>
    ${overdue.length ? `<div class="flag-row mt"><span class="chip warn tiny">超期</span><span>${overdue.length} 条承诺已超过计划章节，建议尽快兑现或在正文里明确延期。</span></div>` : ''}
    <div class="section-head" style="margin-top:18px"><h2 style="font-size:14px">已结束（${closed.length}）</h2></div>
    <div class="canon-list">${closed.length ? closed.slice(-20).map(row).join('') : '<div class="small muted">暂无</div>'}</div>`;
}

function kindLabel(k) {
  return { world: '世界', place: '地点', item: '物品', org: '组织', rule: '规则', term: '术语' }[k] || k || '设定';
}

/* ---------------- 绑定 ---------------- */

function bind(root) {
  $$('[data-tab]', root).forEach((b) => b.addEventListener('click', () => {
    S.canonTab = b.dataset.tab;
    render(root);
  }));
  $('#btn-add', root)?.addEventListener('click', () => openEditor(null));
  $('#btn-impact', root).addEventListener('click', openImpactDialog);
  const ea = $('#empty-add', root);
  if (ea) ea.addEventListener('click', () => openEditor(null));

  $$('[data-edit]', root).forEach((b) => b.addEventListener('click', () => {
    const item = findItem(b.dataset.edit);
    openEditor(item);
  }));
  $$('[data-del]', root).forEach((b) => b.addEventListener('click', async () => {
    const item = findItem(b.dataset.del);
    if (!item) return;
    const isChar = S.canonTab === 'characters';
    const ok = await confirmDialog(
      isChar ? '删除这张人物卡？' : '删除这条设定？',
      isChar
        ? '人物卡会从记忆里移除（状态/关系/声音档案一并删除）；圣经与已写正文不会被改写，下次保存圣经时可能按圣经重新补回。'
        : '删除会影响后续生成。已有章节不会被自动改写。',
      { danger: true, okText: '删除' },
    );
    if (!ok) return;
    const kind = S.canonTab === 'canon' ? 'canon' : S.canonTab === 'locations' ? 'location' : S.canonTab === 'promises' ? 'promise' : 'character';
    await api.memoryAction(S.project.id, { action: 'delete', kind, id: item.id });
    await refreshMemory();
    render(root);
    toast('已删除');
  }));
  $$('[data-impact-one]', root).forEach((b) => b.addEventListener('click', () => runImpact(b.dataset.term)));
  $$('[data-pay]', root).forEach((b) => b.addEventListener('click', () => payForeshadow(b.dataset.pay)));
  $$('[data-del-fact]', root).forEach((b) => b.addEventListener('click', async () => {
    const ok = await confirmDialog('删除这条事实？', '删除后矛盾审计不再检查它；正文不受影响。', { danger: true, okText: '删除' });
    if (!ok) return;
    await api.memoryAction(S.project.id, { action: 'delete', kind: 'fact', id: b.dataset.delFact });
    await refreshMemory();
    render($('#view'));
  }));
  $$('[data-del-fs]', root).forEach((b) => b.addEventListener('click', async () => {
    await api.memoryAction(S.project.id, { action: 'delete', kind: 'foreshadow', id: b.dataset.delFs });
    await refreshMemory();
    render(root);
  }));
  $$('[data-pay-promise]', root).forEach((b) => b.addEventListener('click', () => closePromise(b.dataset.payPromise, 'paid')));
  $$('[data-break-promise]', root).forEach((b) => b.addEventListener('click', () => closePromise(b.dataset.breakPromise, 'broken')));
  $$('[data-del-promise]', root).forEach((b) => b.addEventListener('click', async () => {
    await api.memoryAction(S.project.id, { action: 'delete', kind: 'promise', id: b.dataset.delPromise });
    await refreshMemory();
    render(root);
  }));
  $$('[data-del-prop]', root).forEach((b) => b.addEventListener('click', async () => {
    const ok = await confirmDialog('删除这条物证记录？', '删除后不再参与物件连续性检查；正文不受影响。', { danger: true, okText: '删除' });
    if (!ok) return;
    await api.memoryAction(S.project.id, { action: 'delete', kind: 'prop', id: b.dataset.delProp });
    await refreshMemory();
    render($('#view'));
    toast('已删除物证');
  }));
  $$('[data-del-rel]', root).forEach((b) => b.addEventListener('click', async () => {
    const ok = await confirmDialog('删除这条关系记录？', '删除后不再注入后续章节上下文；正文不受影响。', { danger: true, okText: '删除' });
    if (!ok) return;
    await api.memoryAction(S.project.id, { action: 'delete', kind: 'relation', id: b.dataset.delRel });
    await refreshMemory();
    render($('#view'));
    toast('已删除关系');
  }));
  $$('[data-fs-del]', root).forEach(() => {});
}

async function closePromise(id, status) {
  const p = (S.memory.promises || []).find((x) => x.id === id);
  if (!p) return;
  const verb = status === 'paid' ? '兑现' : '违背';
  openModal(`<h2>${verb}承诺</h2><div class="m-sub">${esc(p.text)}</div>
    <div class="field"><label>${verb}章节</label><input class="input" id="pr-n" type="number" value="${S.n}" /></div>
    <div class="field mt"><label>代价 / 后果</label><input class="input" id="pr-cost" value="${esc(p.cost || '')}" placeholder="兑现或违背要付出什么" /></div>
    <div class="modal-foot"><button class="btn ghost" data-close>取消</button>
      <button class="btn primary" id="pr-ok">确认${verb}</button></div>`, {
    onMount(m) {
      $('#pr-ok', m).addEventListener('click', async () => {
        await api.memoryAction(S.project.id, {
          action: 'update', kind: 'promise', id,
          item: { status, closedCh: Number($('#pr-n', m).value) || S.n, cost: $('#pr-cost', m).value.trim() },
        });
        await refreshMemory();
        closeModal();
        render($('#view'));
        toast(status === 'paid' ? '已标记兑现' : '已标记违背');
      });
    },
  });
}

function findItem(id) {
  const m = S.memory;
  if (S.canonTab === 'characters') return m.characters.find((x) => x.id === id);
  if (S.canonTab === 'canon') return m.canon.find((x) => x.id === id);
  if (S.canonTab === 'locations') return m.locations.find((x) => x.id === id);
  if (S.canonTab === 'promises') return (m.promises || []).find((x) => x.id === id);
  return (m.foreshadows || []).find((x) => x.id === id);
}

function openEditor(item) {
  const kind = S.canonTab === 'canon' ? 'canon' : S.canonTab === 'locations' ? 'location' : S.canonTab === 'foreshadows' ? 'foreshadow' : S.canonTab === 'promises' ? 'promise' : 'character';
  const editing = !!item;
  const forms = {
    character: `
      <div class="grid-2 mb">
        <div class="field"><label>姓名</label><input class="input" id="f-name" value="${esc(item?.name || '')}" /></div>
        <div class="field"><label>身份/作用</label><input class="input" id="f-role" value="${esc(item?.role || '')}" /></div>
      </div>
      <div class="grid-2 mb">
        <div class="field"><label>欲望</label><input class="input" id="f-desire" value="${esc(item?.desire || '')}" /></div>
        <div class="field"><label>缺陷</label><input class="input" id="f-flaw" value="${esc(item?.flaw || '')}" /></div>
      </div>
      <div class="grid-2 mb">
        <div class="field"><label>恐惧</label><input class="input" id="f-fear" value="${esc(item?.fear || '')}" /></div>
        <div class="field"><label>秘密（其他角色不应知道）</label><input class="input" id="f-secret" value="${esc(item?.secret || '')}" /></div>
      </div>
      <div class="field mb"><label>说话方式（口吻锚点）</label><input class="input" id="f-voice" value="${esc(item?.voice || '')}" placeholder="话少，句短，习惯用反问收尾" /></div>
      <div class="grid-2">
        <div class="field"><label>性格锚点（逗号分隔）</label><input class="input" id="f-traits" value="${esc((item?.traits || []).join('，'))}" /></div>
        <div class="field"><label>关系（逗号分隔）</label><input class="input" id="f-rel" value="${esc((item?.relationships || []).join('，'))}" /></div>
      </div>
      <div class="field mt"><label>弧光进度</label><input class="input" id="f-arc" value="${esc(item?.arc || '')}" /></div>`,
    canon: `
      <div class="grid-2 mb">
        <div class="field"><label>类型</label><select class="select" id="f-kind">
          ${['world', 'rule', 'item', 'org', 'term', 'place'].map((k) => `<option value="${k}" ${item?.kind === k ? 'selected' : ''}>${kindLabel(k)}</option>`).join('')}
        </select></div>
        <div class="field"><label>标题</label><input class="input" id="f-title" value="${esc(item?.title || '')}" /></div>
      </div>
      <div class="field mb"><label>内容</label><textarea class="textarea" id="f-body" rows="4">${esc(item?.body || '')}</textarea></div>
      <div class="field"><label>标签（逗号分隔）</label><input class="input" id="f-tags" value="${esc((item?.tags || []).join('，'))}" /></div>`,
    location: `
      <div class="field mb"><label>地点名</label><input class="input" id="f-name" value="${esc(item?.name || '')}" /></div>
      <div class="field mb"><label>环境描述</label><textarea class="textarea" id="f-body" rows="3">${esc(item?.body || '')}</textarea></div>
      <div class="grid-3">
        <div class="field"><label>声音</label><input class="input" id="f-sound" value="${esc(item?.senses?.sound || '')}" /></div>
        <div class="field"><label>气味</label><input class="input" id="f-smell" value="${esc(item?.senses?.smell || '')}" /></div>
        <div class="field"><label>光线</label><input class="input" id="f-light" value="${esc(item?.senses?.light || '')}" /></div>
      </div>`,
    foreshadow: `
      <div class="field mb"><label>伏笔内容（要具体到可回收的物件或话）</label><input class="input" id="f-clue" value="${esc(item?.clue || '')}" /></div>
      <div class="grid-2">
        <div class="field"><label>埋设章</label><input class="input" id="f-planted" type="number" value="${item?.plantedCh || S.n}" /></div>
        <div class="field"><label>计划回收章</label><input class="input" id="f-due" type="number" value="${item?.dueCh || ''}" /></div>
      </div>`,
    promise: `
      <div class="field mb"><label>承诺内容（谁答应谁什么，一句话）</label><input class="input" id="f-promise" value="${esc(item?.text || '')}" placeholder="沈渡答应替掌柜找回当票" /></div>
      <div class="grid-2">
        <div class="field"><label>类型</label><select class="select" id="f-pkind">
          ${['goal', 'relationship', 'debt', 'foreshadow'].map((k) => `<option value="${k}" ${item?.kind === k ? 'selected' : ''}>${({ goal: '目标', relationship: '关系', debt: '欠账', foreshadow: '伏笔' })[k]}</option>`).join('')}
        </select></div>
        <div class="field"><label>计划兑现章</label><input class="input" id="f-pdue" type="number" value="${item?.dueCh || ''}" /></div>
      </div>
      <div class="field"><label>兑现 / 违背的代价</label><input class="input" id="f-pcost" value="${esc(item?.cost || '')}" /></div>`,
  };

  openModal(`
    <h2>${editing ? '编辑' : '新增'}${tabLabel()}</h2>
    <div class="m-sub">${kind === 'character' ? '人物卡越具体，跨章言行越稳定。' : kind === 'foreshadow' ? '伏笔会在到期前自动进入"活跃伏笔"注入。' : '这些条目会作为硬约束注入上下文。'}</div>
    ${forms[kind]}
    <div class="modal-foot">
      <button class="btn ghost" data-close>取消</button>
      <button class="btn primary" id="f-save">保存</button>
    </div>`, {
    onMount(m) {
      $('#f-save', m).addEventListener('click', async () => {
        const item2 = collect(kind, m, editing);
        if (!item2) return;
        try {
          await api.memoryAction(S.project.id, {
            action: editing ? 'update' : 'add', kind, id: item?.id, item: item2,
          });
          await refreshMemory();
          closeModal();
          render($('#view'));
          toast('已保存');
        } catch (e) { toast(e.message, 'err'); }
      });
    },
  });
}

function collect(kind, m, editing = false) {
  const v = (id) => $(id, m)?.value.trim() || '';
  if (kind === 'character') {
    const name = v('#f-name');
    if (!name) { toast('姓名不能为空', 'err'); return null; }
    const payload = {
      name, role: v('#f-role'), desire: v('#f-desire'), flaw: v('#f-flaw'),
      fear: v('#f-fear'), secret: v('#f-secret'), voice: v('#f-voice'),
      traits: v('#f-traits').split(/[，,]/).map((s) => s.trim()).filter(Boolean),
      relationships: v('#f-rel').split(/[，,]/).map((s) => s.trim()).filter(Boolean),
      arc: v('#f-arc'),
    };
    // 编辑态不覆盖 state，保留角色已累计的位置/持有/已知状态
    if (!editing) payload.state = {};
    return payload;
  }
  if (kind === 'canon') {
    const title = v('#f-title');
    if (!title) { toast('标题不能为空', 'err'); return null; }
    return {
      kind: v('#f-kind'), title, body: v('#f-body'),
      tags: v('#f-tags').split(/[，,]/).map((s) => s.trim()).filter(Boolean),
    };
  }
  if (kind === 'location') {
    const name = v('#f-name');
    if (!name) { toast('地点名不能为空', 'err'); return null; }
    return { name, body: v('#f-body'), senses: { sound: v('#f-sound'), smell: v('#f-smell'), light: v('#f-light') } };
  }
  if (kind === 'promise') {
    const text = v('#f-promise');
    if (!text) { toast('承诺内容不能为空', 'err'); return null; }
    return {
      kind: v('#f-pkind') || 'goal', text,
      openedCh: S.n, dueCh: Number(v('#f-pdue')) || null,
      cost: v('#f-pcost'), status: 'open', closedCh: null,
    };
  }
  const clue = v('#f-clue');
  if (!clue) { toast('伏笔内容不能为空', 'err'); return null; }
  return { clue, plantedCh: Number(v('#f-planted')) || S.n, dueCh: Number(v('#f-due')) || null, status: 'open' };
}

async function payForeshadow(id) {
  const f = (S.memory.foreshadows || []).find((x) => x.id === id);
  openModal(`<h2>标记回收</h2><div class="m-sub">${esc(f?.clue || '')}</div>
    <div class="field"><label>回收章节</label><input class="input" id="pay-n" type="number" value="${S.n}" /></div>
    <div class="modal-foot"><button class="btn ghost" data-close>取消</button>
    <button class="btn primary" id="pay-ok">确认回收</button></div>`, {
    onMount(m) {
      $('#pay-ok', m).addEventListener('click', async () => {
        await api.memoryAction(S.project.id, { action: 'pay', kind: 'foreshadow', id, n: Number($('#pay-n', m).value) || S.n });
        await refreshMemory();
        closeModal();
        render($('#view'));
        toast('已标记回收');
      });
    },
  });
}

/* ---------------- 影响面 ---------------- */

function openImpactDialog() {
  openModal(`<h2>影响面分析</h2>
    <div class="m-sub">修改设定或前文之前，先看哪些章节依赖它。</div>
    <div class="field mb"><label>要检查的设定 / 人物 / 关键词</label>
      <input class="input" id="imp-term" placeholder="例如：林砚 或 旧印上的纹样" /></div>
    <div id="imp-body"></div>
    <div class="modal-foot"><button class="btn ghost" data-close>关闭</button>
      <button class="btn primary" id="imp-run">开始分析</button></div>`, {
    onMount(m) {
      $('#imp-run', m).addEventListener('click', () => runImpact($('#imp-term', m).value.trim(), $('#imp-body', m)));
    },
  });
}

async function runImpact(term, container) {
  if (!term) return toast('请输入关键词', 'err');
  const body = container || (() => {
    openModal(`<h2>影响面分析</h2><div class="m-sub">「${esc(term)}」</div><div id="imp-body"></div>
      <div class="modal-foot"><button class="btn ghost" data-close>关闭</button></div>`, {
      onMount(m) { runImpact(term, $('#imp-body', m)); },
    });
    return null;
  })();
  if (!body) return;
  body.innerHTML = `<div class="loading-line"></div>`;
  try {
    const r = await progress.track('影响面分析', () => api.impact(S.project.id, { type: 'term', term }), { detail: `检查「${term}」的依赖章节` });
    body.innerHTML = `
      <div class="small" style="margin-bottom:10px">${esc(r.summary)}</div>
      ${r.affected.length ? `<div class="canon-list">${r.affected.map((a) => `
        <div class="canon-item">
          <div class="ci-head">
            <span class="chip ${a.severity === 'high' ? 'bad' : 'warn'} tiny">${a.severity === 'high' ? '高' : '中'}</span>
            <span class="ci-title">第${a.n}章 ${esc(a.title || '')}</span>
            <span class="tiny muted" style="margin-left:auto">${esc(a.reasons.join(' / '))}</span>
          </div>
        </div>`).join('')}</div>` : ''}
      ${r.affected.length ? `<div class="btn-row mt">
        <button class="btn sm" id="imp-mark">仅标记需复核</button>
        <button class="btn sm" id="imp-recompute">重算摘要</button>
        <button class="btn sm danger" id="imp-cascade">级联重写</button>
      </div>
      <div class="small muted mt">标记最安全；重算摘要不重写正文；级联重写消耗最大，需二次确认。</div>` : '<div class="small muted mt">没有受影响章节，无需重算或重写。</div>'}`;
    const chapters = r.affected.map((a) => a.n);
    if (!chapters.length) return;
    $('#imp-mark', body).addEventListener('click', async () => {
      await progress.track('标记需复核', () => api.post(`/projects/${S.project.id}/impact/apply`, { action: 'mark', chapters }), { detail: `${chapters.length} 章` });
      await refreshMemory();
      closeModal();
      emit('project');
      toast('已标记为需复核');
    });
    $('#imp-recompute', body).addEventListener('click', async () => {
      const job = await api.createJob(S.project.id, { type: 'recompute', from: Math.min(...chapters), to: Math.max(...chapters) });
      progress.begin('重算摘要与状态', {
        jobId: job.job.id, detail: '不重写正文', onCancel: () => api.cancelJob(job.job.id),
      });
      closeModal();
      emit('open-drawer');
      toast('已开始重算摘要');
    });
    $('#imp-cascade', body).addEventListener('click', async () => {
      const ok = await confirmDialog('级联重写？', `将从第${Math.min(...chapters)}章起重写全部受影响章节，消耗最大。建议先复制项目备份。`, { danger: true, okText: '确认重写' });
      if (!ok) return;
      const job = await api.createJob(S.project.id, { type: 'cascade', from: Math.min(...chapters), to: Math.max(...chapters) });
      progress.begin('级联重写', {
        jobId: job.job.id, detail: '从最早受影响章开始', onCancel: () => api.cancelJob(job.job.id),
      });
      closeModal();
      emit('open-drawer');
      toast('已开始级联重写');
    });
  } catch (e) { body.innerHTML = `<div class="small" style="color:var(--bad)">${esc(e.message)}</div>`; }
}
