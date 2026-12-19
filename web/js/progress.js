/**
 * 全局进度：顶部进度条 + 悬浮进度卡。
 * - 长任务超过 250ms 才显示，避免一闪而过
 * - Job 通过 jobId 绑定，接收 SSE 的步数/状态更新
 * - 非 Job 的请求用 begin/end 包裹
 */
import { api } from './api.js';

let seq = 0;
const items = new Map();
let showTimer = null;
let tickTimer = null;
let dom = null;

function ensureDom() {
  if (dom) return dom;
  const wrap = document.createElement('div');
  wrap.id = 'global-progress';
  wrap.className = 'gprogress';
  wrap.innerHTML = `
    <div class="gprogress-bar"><i></i></div>
    <div class="gprogress-panel">
      <span class="gprogress-spin"></span>
      <div class="gprogress-text">
        <strong class="gprogress-label">处理中…</strong>
        <span class="gprogress-detail"></span>
      </div>
      <div class="gprogress-actions">
        <button class="btn tiny ghost" data-gp-jobs>任务</button>
        <button class="btn tiny danger hidden" data-gp-cancel>取消</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  dom = {
    wrap,
    bar: wrap.querySelector('.gprogress-bar'),
    barFill: wrap.querySelector('.gprogress-bar i'),
    label: wrap.querySelector('.gprogress-label'),
    detail: wrap.querySelector('.gprogress-detail'),
    cancel: wrap.querySelector('[data-gp-cancel]'),
    jobs: wrap.querySelector('[data-gp-jobs]'),
  };
  dom.jobs.addEventListener('click', () => document.dispatchEvent(new CustomEvent('forge:open-jobs')));
  dom.cancel.addEventListener('click', async () => {
    const active = [...items.values()].find((x) => x.jobId || x.onCancel);
    if (!active) return;
    try {
      if (active.onCancel) await active.onCancel();
      else if (active.jobId) await api.cancelJob(active.jobId);
    } catch {}
    end(active.id, '已取消');
  });
  return dom;
}

function fmtElapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`;
}

function render() {
  const d = ensureDom();
  const list = [...items.values()].filter((x) => x.visible);
  if (!list.length) {
    d.wrap.classList.remove('show');
    if (showTimer) { clearTimeout(showTimer); showTimer = null; }
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    return;
  }
  d.wrap.classList.add('show');
  const main = list[0];
  const elapsed = fmtElapsed(Date.now() - main.startedAt);
  d.label.textContent = main.label + (list.length > 1 ? `（+${list.length - 1}）` : '');
  d.detail.textContent = [main.detail, elapsed].filter(Boolean).join(' · ');
  const pct = typeof main.percent === 'number' ? Math.max(0, Math.min(100, main.percent)) : null;
  if (pct == null) {
    d.bar.classList.add('indeterminate');
    d.barFill.style.width = '40%';
  } else {
    d.bar.classList.remove('indeterminate');
    d.barFill.style.width = `${pct}%`;
  }
  d.cancel.classList.toggle('hidden', !(main.jobId || main.onCancel));
}

function scheduleShow() {
  if (showTimer || tickTimer) return;
  showTimer = setTimeout(() => {
    showTimer = null;
    for (const it of items.values()) it.visible = true;
    render();
    tickTimer = setInterval(render, 500);
  }, 250);
}

export function begin(label, { detail = '', jobId = null, onCancel = null, percent = null } = {}) {
  const id = ++seq;
  const immediate = !!tickTimer;
  items.set(id, { id, label, detail, jobId, onCancel, percent, startedAt: Date.now(), visible: immediate });
  if (immediate) render();
  else scheduleShow();
  return {
    id,
    update(patch = {}) { update(id, patch); },
    end(msg) { end(id, msg); },
  };
}

export function update(id, patch = {}) {
  const it = items.get(id);
  if (!it) return;
  Object.assign(it, patch);
  if (it.visible) render();
}

export function end(id, msg = '') {
  const it = items.get(id);
  items.delete(id);
  if (it?.visible) {
    render();
    if (dom && !items.size) {
      dom.detail.textContent = msg || '已完成';
      setTimeout(() => { if (!items.size) dom.wrap.classList.remove('show'); }, 120);
    }
  }
}

export async function track(label, fn, opts = {}) {
  const h = begin(label, opts);
  try {
    return await fn();
  } finally {
    h.end();
  }
}

export function stream(jobId, chars) {
  for (const it of items.values()) {
    if (it.jobId !== jobId) continue;
    it.streamChars = chars;
    update(it.id, { detail: `生成中 · 已写 ${chars} 字` });
  }
}

/** 接收 Job 状态：更新绑定到该 job 的进度项，终态自动结束 */
export function jobEvent(job) {
  if (!job?.id) return;
  const terminal = ['done', 'failed', 'cancelled', 'interrupted', 'paused'].includes(job.status);
  for (const it of [...items.values()]) {
    if (it.jobId !== job.id) continue;
    const total = job.steps?.length || 0;
    const done = (job.steps || []).filter((s) => ['done', 'skipped'].includes(s.status)).length;
    const running = (job.steps || []).find((s) => s.status === 'running');
    const statusText = job.status === 'paused' ? '已暂停' : job.status === 'failed' ? '失败' : job.status === 'cancelled' ? '已取消' : job.status === 'done' ? '已完成' : '进行中';
    update(it.id, {
      detail: `${statusText} · ${done}/${total} 步${running ? ` · ${running.label}` : ''}`,
      percent: total ? Math.round((done / total) * 100) : null,
    });
    if (terminal) end(it.id);
  }
}
