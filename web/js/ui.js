import { play as playSound } from './sound.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s = '') {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let toastTimer;
export function toast(msg, type = '') {
  const el = $('#toast');
  el.textContent = msg;
  el.className = `toast show ${type}`;
  if (type === 'err') playSound('error');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, type === 'err' ? 4200 : 2400);
}

let modalDismissible = false;
let modalEscClose = false;

/**
 * 打开通用弹框。
 * 默认必须点弹框内的关闭/取消按钮才关闭：点遮罩、按 Esc 都不关闭，避免表单内容误触丢失。
 * dismissible=true / escapeClose=true 仅用于确实可以快捷关闭的轻量弹框。
 */
export function openModal(html, { onMount, wide = false, dismissible = false, escapeClose = false } = {}) {
  const mask = $('#modal-mask');
  const modal = $('#modal');
  modal.style.width = wide ? 'min(980px, 96vw)' : '';
  modal.innerHTML = html;
  mask.classList.remove('hidden');
  const close = () => closeModal();
  $$('[data-close]', modal).forEach((b) => b.addEventListener('click', close));
  modalDismissible = dismissible;
  modalEscClose = escapeClose;
  mask.onclick = (e) => { if (modalDismissible && e.target === mask) close(); };
  document.removeEventListener('keydown', escClose);
  document.addEventListener('keydown', escClose);
  if (onMount) onMount(modal);
  return modal;
}

function escClose(e) { if (e.key === 'Escape' && modalEscClose) closeModal(); }

export function closeModal() {
  $('#modal-mask').classList.add('hidden');
  $('#modal').innerHTML = '';
  document.removeEventListener('keydown', escClose);
  modalDismissible = false;
  modalEscClose = false;
}

/** 独立顶层二次确认框：不覆写单例 #modal，在任何已有弹窗内弹出都不会销毁父表单 */
export function confirmDialog(title, desc, { okText = '确定', danger = false } = {}) {
  return new Promise((resolve) => {
    const old = $('#confirm-mask');
    if (old) old.remove();
    const mask = document.createElement('div');
    mask.id = 'confirm-mask';
    mask.className = 'modal-mask';
    mask.style.zIndex = '2100';
    mask.innerHTML = `<div class="modal" style="max-width:460px">
      <h2>${esc(title)}</h2>
      <div class="m-sub">${esc(desc)}</div>
      <div class="modal-foot">
        <button class="btn ghost" id="cf-cancel">取消</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" id="cf-ok">${esc(okText)}</button>
      </div>
    </div>`;
    document.body.appendChild(mask);
    const done = (val) => {
      mask.remove();
      resolve(val);
    };
    $('#cf-ok', mask).addEventListener('click', () => done(true));
    $('#cf-cancel', mask).addEventListener('click', () => done(false));
  });
}

const STATUS = {
  new: ['刚建立', 'plain'],
  bible: ['圣经就绪', 'teal'],
  outlined: ['大纲就绪', 'teal'],
  writing: ['连载中', 'acc'],
  done: ['已完结', 'ok'],
  planned: ['未写', 'plain'],
  drafted: ['草稿', 'warn'],
  reviewed: ['待定稿', 'teal'],
  approved: ['已定稿', 'ok'],
  failed: ['失败', 'bad'],
  stale: ['需复核', 'acc'],
  done: ['完成', 'ok'],
  running: ['进行中', 'acc'],
  paused: ['已暂停', 'warn'],
  cancelled: ['已取消', 'plain'],
  interrupted: ['已中断', 'bad'],
  queued: ['排队中', 'plain'],
};

export function statusOf(s) {
  const v = STATUS[s] || [s || '—', 'plain'];
  return `<span class="chip ${v[1]}">${esc(v[0])}</span>`;
}

export const fmt = (n) => (n == null ? '—' : new Intl.NumberFormat('zh-CN').format(Math.round(n)));
export const money = (n) => (n == null ? '—' : `$${(Math.round(n * 1e6) / 1e6).toFixed(4)}`);
export const pct = (v) => `${Math.round((v || 0) * 100)}%`;

export function timeAgo(iso) {
  if (!iso) return '';
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 60) return '刚刚';
  if (d < 3600) return `${Math.floor(d / 60)} 分钟前`;
  if (d < 86400) return `${Math.floor(d / 3600)} 小时前`;
  return `${Math.floor(d / 86400)} 天前`;
}

export function debounce(fn, ms = 300) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function emptyState(icon, title, desc, actionHtml = '') {
  return `<div class="empty"><div class="e-icon">${icon}</div><h3>${esc(title)}</h3><p>${esc(desc)}</p>${actionHtml}</div>`;
}

export function scoreBars(scores = {}) {
  const labels = { coherence: '情节连贯', character: '人物一致', style: '文风贴合', instruction: '指令遵循', readability: '可读性', ...(typeof scores.theme === 'number' ? { theme: '主题落地' } : {}) };
  return Object.entries(labels).map(([k, label]) => {
    const v = scores[k] ?? 0;
    return `<div class="score-row"><span class="s-label">${label}</span>
      <span class="score-bar"><i style="width:${(v / 5) * 100}%"></i></span>
      <span class="s-val">${v}</span></div>`;
  }).join('');
}
