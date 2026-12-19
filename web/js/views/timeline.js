import { api } from '../api.js';
import { $, $$, esc, toast, openModal, closeModal, confirmDialog, emptyState } from '../ui.js';
import { S, refreshMemory } from '../store.js';

export function render(root) {
  const m = S.memory;
  if (!m) return;
  const events = [...(m.timeline || [])].sort((a, b) => (a.chapter || 0) - (b.chapter || 0));
  root.innerHTML = `
    <div class="section-head">
      <div><h2>时间线</h2><span class="sub">故事内时间 · 因果链 · 对应章节</span></div>
      <button class="btn primary" id="tl-add">＋ 记录事件</button>
    </div>
    ${ruleLedgerHtml(m)}
    ${events.length ? `<div class="timeline">${events.map((e) => `
      <div class="tl-item">
        <div class="tl-time">${esc(e.storyTime || '时间未记')}</div>
        <div class="tl-event">${esc(e.event)}</div>
        <div class="tl-detail">${e.cause ? `因：${esc(e.cause)}　` : ''}${e.effect ? `果：${esc(e.effect)}` : ''}</div>
        <div class="row" style="justify-content:space-between;align-items:center">
          <div class="tl-ch">第 ${esc(e.chapter)} 章</div>
          ${e.id ? `<button class="btn tiny danger" data-tl-del="${esc(e.id)}">删除</button>` : ''}
        </div>
      </div>`).join('')}</div>`
      : emptyState('时', '时间线还是空的', '定稿每一章后，编年史官会自动登记本章的时间与因果。')}
  `;
  $('#tl-add', root).addEventListener('click', addEvent);
  $$('[data-tl-del]', root).forEach((b) => b.addEventListener('click', async () => {
    const ok = await confirmDialog('删除这条时间线事件？', '删除后无法恢复。', { danger: true, okText: '删除' });
    if (!ok) return;
    try {
      await api.memoryAction(S.project.id, { action: 'delete', kind: 'timeline', id: b.dataset.tlDel });
      await refreshMemory();
      render($('#view'));
      toast('已删除');
    } catch (e) { toast(e.message, 'err'); }
  }));
}

export function primary() { addEvent(); }

function ruleLedgerHtml(m) {
  const rb = S.project?.bible?.rulebook;
  if (!rb || !(rb.state || []).length) return '';
  const labels = new Map((rb.state || []).map((s) => [s.key, s.label || s.key]));
  const cur = m.ruleState || {};
  const entries = [...(m.ruleStates || [])].sort((a, b) => Number(b.n) - Number(a.n)).slice(0, 8);
  const chips = Object.entries(cur).map(([k, v]) => `<span class="chip plain tiny">${esc(labels.get(k) || k)}：${esc(v)}</span>`).join('');
  return `<div class="card" style="padding:14px 16px;margin-bottom:16px">
    <div class="row" style="justify-content:space-between;align-items:flex-start">
      <div><b>规则数值账本</b><div class="tiny muted">按已定稿章节的 ruleOps 推演；写前若与 stateDelta 对不上会直接拦截。</div></div>
      <span class="chip ${entries.length ? 'teal' : 'plain'} tiny">${entries.length ? `已登记 ${entries.length} 章` : '尚未登记'}</span>
    </div>
    <div class="row wrap mt" style="gap:6px">${chips || '<span class="small muted">还没有数值状态</span>'}</div>
    ${entries.length ? `<div class="col mt" style="gap:4px">${entries.map((e) => `<div class="tiny muted">第${esc(e.n)}章：${Object.entries(e.values || {}).map(([k, v]) => `${esc(labels.get(k) || k)}=${esc(v)}`).join('，')}</div>`).join('')}</div>` : ''}
  </div>`;
}

function addEvent() {
  openModal(`<h2>记录时间线事件</h2>
    <div class="m-sub">写清"什么时间、发生了什么、因为什么、导致什么"。</div>
    <div class="grid-2 mb">
      <div class="field"><label>故事内时间</label><input class="input" id="tl-time" placeholder="第三日夜 / 十年后" /></div>
      <div class="field"><label>对应章节</label><input class="input" id="tl-ch" type="number" value="${S.n}" /></div>
    </div>
    <div class="field mb"><label>事件</label><input class="input" id="tl-event" /></div>
    <div class="grid-2">
      <div class="field"><label>原因</label><input class="input" id="tl-cause" /></div>
      <div class="field"><label>结果</label><input class="input" id="tl-effect" /></div>
    </div>
    <div class="modal-foot"><button class="btn ghost" data-close>取消</button>
      <button class="btn primary" id="tl-save">保存</button></div>`, {
    onMount(m) {
      $('#tl-save', m).addEventListener('click', async () => {
        const event = $('#tl-event', m).value.trim();
        if (!event) return toast('事件不能为空', 'err');
        await api.memoryAction(S.project.id, {
          action: 'add', kind: 'timeline',
          item: {
            storyTime: $('#tl-time', m).value.trim(),
            chapter: Number($('#tl-ch', m).value) || S.n,
            event, cause: $('#tl-cause', m).value.trim(), effect: $('#tl-effect', m).value.trim(),
          },
        });
        await refreshMemory();
        closeModal();
        render($('#view'));
        toast('已记录');
      });
    },
  });
}
