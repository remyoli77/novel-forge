/** 作品库：生成结果落盘目录的列表与阅读器 */
import { api } from '../api.js';
import { $, $$, esc, toast, openModal, closeModal, confirmDialog, emptyState, fmt, timeAgo } from '../ui.js';
import { S, genreLabel, startTrial } from '../store.js';

let cached = null;
let inflight = null;

function fmtWords(n) {
  const v = Number(n) || 0;
  return v >= 10000 ? `${(v / 10000).toFixed(1)} 万字` : `${v} 字`;
}

function row(w) {
  return `
    <div class="canon-item work-row" data-work="${esc(w.pid)}" style="cursor:pointer">
      <div class="ci-head">
        <span class="ci-title">${esc(w.title)}</span>
        <span class="chip plain tiny">${esc(genreLabel(w.genre) || '未标注')}</span>
        <span class="chip tiny">${w.writtenChapters}/${w.targetChapters || '?'} 章</span>
        <span class="chip tiny">${fmtWords(w.words)}</span>
        ${w.approved ? `<span class="chip ok tiny">定稿 ${w.approved}</span>` : ''}
        <span class="tiny muted" style="margin-left:auto">${esc(String(w.updatedAt || '').slice(5, 16).replace('T', ' '))}</span>
        <span class="ci-actions btn-row">
          <button class="btn tiny ghost" data-read="${esc(w.pid)}">阅读</button>
          <button class="btn tiny ghost" data-write="${esc(w.pid)}">重新写入</button>
          <button class="btn tiny ghost" data-folder="${esc(w.pid)}">文件夹</button>
          <button class="btn tiny danger" data-del="${esc(w.pid)}" data-title="${esc(w.title)}">删除</button>
        </span>
      </div>
      <div class="ci-body muted small">${esc((w.premise || '').slice(0, 120))}</div>
      <div class="tiny muted" style="margin-top:4px">${esc(w.dir || '')}</div>
    </div>`;
}

export async function loadLibrary({ force = false } = {}) {
  if (cached && !force) return cached;
  if (inflight) return inflight;
  inflight = api.library().then((data) => {
    cached = data;
    return data;
  }).finally(() => {
    inflight = null;
  });
  return inflight;
}

export async function render(root) {
  let data;
  try {
    data = await loadLibrary({ force: true });
  } catch (e) {
    if (S.view !== 'library') return;
    data = { ok: false, root: '', custom: false, works: [], error: e.message || '加载作品库失败' };
  }
  // 异步加载期间可能已切走页面（例如载入试用示例后跳到写作页），不要把旧页面盖回去
  if (S.view !== 'library') return;
  const works = data?.works || [];
  root.innerHTML = `
    <div class="section-head">
      <div>
        <h2>作品库</h2>
        <div class="sub">生成完成的正文会落盘到这里，可随时点开阅读；目录指向网盘同步夹即“云端”。</div>
      </div>
      <div class="btn-row">
        <button class="btn ghost" id="lib-refresh">刷新</button>
        <button class="btn ghost" id="lib-settings">设置目录</button>
        <button class="btn ghost" id="lib-trial">试用示例</button>
        <button class="btn" id="lib-studio">对话开书</button>
        <button class="btn primary" id="lib-openroot">打开目录</button>
      </div>
    </div>
    ${data.error ? `<div class="flag-row" style="align-items:flex-start">
      <span class="chip bad tiny">目录不可用</span>
      <div class="small">${esc(data.error)}<div class="muted">去「设置 → 作品库」改一个可写目录。</div></div>
    </div>` : ''}
    <div class="card flat mt" style="padding:10px 14px">
      <div class="row wrap" style="gap:8px">
        <span class="chip plain tiny">${data.custom ? '自定义目录' : '默认目录'}</span>
        <span class="mono tiny muted" style="word-break:break-all">${esc(data.root || '（未配置）')}</span>
        <span class="tiny muted" style="margin-left:auto">共 ${works.length} 部</span>
      </div>
    </div>
    ${works.length
      ? `<div class="canon-list mt">${works.map(row).join('')}</div>`
      : emptyState('书', '作品库还没有作品', '用「对话开书」生成一本，或在写作页点「定稿」后自动写入；也可以先载入一部试用示例。', '<button class="btn primary" id="lib-empty-studio">去对话开书</button><button class="btn" id="lib-empty-trial">试用示例</button>')}
  `;
  const refresh = async () => { cached = null; await render(root); };
  $('#lib-refresh')?.addEventListener('click', refresh);
  $('#lib-studio')?.addEventListener('click', () => { location.hash = '#studio'; });
  $('#lib-empty-studio')?.addEventListener('click', () => { location.hash = '#studio'; });
  const trial = async (e) => {
    const btn = e.currentTarget;
    const old = btn.textContent;
    btn.disabled = true; btn.textContent = '载入中…';
    try {
      const r = await startTrial();
      toast(`已载入示例作品《${r.project.title}》，这是第 1 章`, 'ok');
    } catch (err) {
      toast(err.message, 'err');
      btn.disabled = false; btn.textContent = old;
    }
  };
  $('#lib-trial')?.addEventListener('click', trial);
  $('#lib-empty-trial')?.addEventListener('click', trial);
  $('#lib-settings')?.addEventListener('click', () => { $('#btn-config')?.click(); });
  $('#lib-openroot')?.addEventListener('click', async () => {
    try { await api.libraryOpenRoot(); } catch (e) { toast(e.message, 'err'); }
  });
  $$('[data-work]', root).forEach((rowEl) => rowEl.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    openWorkReader(rowEl.dataset.work);
  }));
  $$('[data-read]', root).forEach((b) => b.addEventListener('click', () => openWorkReader(b.dataset.read)));
  $$('[data-folder]', root).forEach((b) => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    try { await api.libraryOpen(b.dataset.folder); } catch (err) { toast(err.message, 'err'); }
  }));
  $$('[data-write]', root).forEach((b) => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    try {
      const r = await api.libraryWrite(b.dataset.write);
      if (r.skipped) toast(r.reason || '还没有正文', '');
      else toast(`已写入 ${r.chapters} 章 / ${r.words} 字`);
      await refresh();
    } catch (err) { toast(err.message, 'err'); }
  }));
  $$('[data-del]', root).forEach((b) => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    const pid = b.dataset.del;
    const title = b.dataset.title || '这部作品';
    const ok = await confirmDialog(
      `从作品库删除《${title}》？`,
      '只删除作品库目录中已落盘的文件（book.json / book.md / chapters），不会删除墨炉里的项目数据；需要时可随时重新写入。',
      { danger: true, okText: '删除' },
    );
    if (!ok) return;
    try {
      await api.libraryDelete(pid);
      toast(`已从作品库删除《${title}》`, 'ok');
      await refresh();
    } catch (err) { toast(err.message, 'err'); }
  }));
}

/** 阅读器：章节目录 + 原文（纯文本预排版，复用 .work-text） */
export async function openWorkReader(pid) {
  let data;
  try { data = await api.libraryRead(pid); }
  catch (e) {
    toast(e.message, 'err');
    return;
  }
  const chapters = data.chapters || [];
  const work = data.work || {};
  const paint = (n) => {
    const ch = chapters.find((c) => c.n === n) || chapters[0];
    if (!ch) return;
    $$('#wr-toc [data-n]').forEach((b) => b.classList.toggle('on', Number(b.dataset.n) === ch.n));
    const textEl = $('#wr-text');
    if (textEl) {
      textEl.innerHTML = `<div class="work-ch-title">第${ch.n}章　${esc(ch.title)}</div><div class="work-text">${esc(ch.text)}</div>`;
      textEl.scrollTop = 0;
    }
  };
  openModal(`
    <div class="row" style="justify-content:space-between;align-items:flex-start;gap:10px">
      <div>
        <h2>${esc(work.title || '作品')}</h2>
        <div class="m-sub">${esc(genreLabel(work.genre) || '')} · ${chapters.length} 章 · ${fmtWords(work.words || chapters.reduce((s, c) => s + (c.words || 0), 0))} · ${esc(work.pov || '')}</div>
      </div>
      <div class="btn-row">
        <button class="btn ghost" id="wr-open">在文件夹中显示</button>
        <a class="btn ghost" href="${api.exportUrl(pid, 'md')}" download>导出 Markdown</a>
        <button class="btn danger" id="wr-del">删除</button>
        <button class="btn ghost" data-close>关闭</button>
      </div>
    </div>
    <div class="work-reader mt">
      <div class="work-toc" id="wr-toc">
        ${chapters.map((c) => `<button class="work-toc-item" data-n="${c.n}">第${c.n}章　${esc(c.title)}</button>`).join('')}
      </div>
      <div class="work-text-pane" id="wr-text"></div>
    </div>
  `, {
    wide: true,
    onMount(m) {
      $$('#wr-toc [data-n]', m).forEach((b) => b.addEventListener('click', () => paint(Number(b.dataset.n))));
      $('#wr-open', m)?.addEventListener('click', async () => {
        try { await api.libraryOpen(pid); } catch (e) { toast(e.message, 'err'); }
      });
      $('#wr-del', m)?.addEventListener('click', async () => {
        const title = work.title || '这部作品';
        const ok = await confirmDialog(
          `从作品库删除《${title}》？`,
          '只删除作品库目录中已落盘的文件（book.json / book.md / chapters），不会删除墨炉里的项目数据；需要时可随时重新写入。',
          { danger: true, okText: '删除' },
        );
        if (!ok) return;
        try {
          await api.libraryDelete(pid);
          cached = null;
          closeModal();
          toast(`已从作品库删除《${title}》`, 'ok');
          if (S.view === 'library') {
            const viewEl = $('#view');
            if (viewEl) await render(viewEl);
          }
        } catch (e) { toast(e.message, 'err'); }
      });
      paint(chapters[0]?.n);
    },
  });
}

export function primary() {
  location.hash = '#studio';
}
