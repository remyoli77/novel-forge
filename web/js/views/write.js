import { api } from '../api.js';
import { previewBatch } from '../batch.js';
import * as progress from '../progress.js';
import { $, $$, esc, toast, confirmDialog, scoreBars, statusOf, fmt, openModal, closeModal } from '../ui.js';
import { S, emit, on, refreshProject, refreshJobs, refreshMemory, loadChapter, navigate } from '../store.js';

let dirty = false;
let saveTimer = null;
let curTab = 'review';
let noteDraft = { quote: '' };
let ctxData = null;
let versions = [];
let selRange = null;
let detectorResults = {};
let lastWritePid = null;
const detKey = () => `${S.project?.id || ''}:${S.n}`;
on('project', () => {
  const pid = S.project?.id || null;
  if (pid !== lastWritePid) {
    lastWritePid = pid;
    detectorResults = {};
  }
});

export function render(root) {
  const p = S.project;
  if (!p) return;
  if (!S.chapters.length) {
    root.innerHTML = `<div class="empty" style="margin-top:10vh"><div class="e-icon">笔</div>
      <h3>还没有章节</h3><p>先去大纲页规划分卷与章节。</p>
      <button class="btn primary" id="to-outline">去大纲</button></div>`;
    $('#to-outline').addEventListener('click', () => navigate('outline'));
    return;
  }

  root.innerHTML = `
    <div class="write-shell">
      <div class="col-left">
        <div class="row" style="justify-content:space-between;padding:0 4px 8px">
          <span class="tiny muted">章节</span>
          <button class="btn tiny ghost" id="to-outline">大纲</button>
        </div>
        <div id="side-chapters">${sidebarChapters()}</div>
      </div>
      <div class="col-mid">
        <div class="editor-wrap">${editorHtml()}</div>
      </div>
      <div class="col-right">
        <div class="aside-tabs">
          <button class="aside-tab ${curTab === 'review' ? 'on' : ''}" data-tab="review">审校</button>
          <button class="aside-tab ${curTab === 'notes' ? 'on' : ''}" data-tab="notes">批注</button>
          <button class="aside-tab ${curTab === 'context' ? 'on' : ''}" data-tab="context">上下文</button>
          <button class="aside-tab ${curTab === 'style' ? 'on' : ''}" data-tab="style">文风</button>
          <button class="aside-tab ${curTab === 'reader' ? 'on' : ''}" data-tab="reader">读者</button>
          <button class="aside-tab ${curTab === 'versions' ? 'on' : ''}" data-tab="versions">版本</button>
          <button class="aside-tab ${curTab === 'trace' ? 'on' : ''}" data-tab="trace">Trace</button>
        </div>
        <div id="aside-body"></div>
      </div>
    </div>`;

  bind(root);
  renderAside();
}

export function primary() {
  return startWrite(false);
}

function chapterRow(c) {
  return `<div class="side-chapter ${c.n === S.n ? 'on' : ''}" data-n="${c.n}">
    <span class="sc-n">${c.n}</span>
    <div style="min-width:0">
      <div class="sc-t"><span class="dot ${c.stale ? 'stale' : c.status}" style="display:inline-block;margin-right:5px"></span>${esc(c.title || `第${c.n}章`)}</div>
      <div class="sc-m">${c.wordCount ? fmt(c.wordCount) + ' 字' : '未写'}${c.stale ? ' · 需复核' : ''}</div>
    </div>
  </div>`;
}

/**
 * 长书侧栏分页：500 章一次性渲染会卡（每行还有状态点/字数）。
 * 每次渲染一个批次，点“显示更多”再加一批；当前章所在批次自动包含当前章。
 */
const SIDE_PAGE = 80;
const sideLimits = {}; // key: 'all' 或卷号，value: 已渲染上限

function pagedRows(rows, key) {
  const limit = Math.max(SIDE_PAGE, sideLimits[key] || 0);
  const shown = rows.slice(0, limit);
  const rest = rows.length - shown.length;
  const more = rest > 0
    ? `<button class="btn tiny ghost" data-side-more="${key}" style="width:100%;margin:2px 0">显示更多（还有 ${rest} 章）</button>`
    : '';
  return shown.map(chapterRow).join('') + more;
}

function sidebarChapters() {
  const vols = S.project?.volumes || [];
  if (!vols.length) return pagedRows(S.chapters, 'all');
  const longBook = S.chapters.length > 120;
  if (!S.expandedWriteVols) S.expandedWriteVols = {};
  return vols.map((v) => {
    const rows = S.chapters.filter((c) => c.n >= v.fromChapter && c.n <= v.toChapter);
    if (!rows.length) return '';
    const containsCurrent = S.n >= v.fromChapter && S.n <= v.toChapter;
    const collapsed = longBook && !containsCurrent && !S.expandedWriteVols[v.n];
    // 当前章所在卷：保证当前章落在首批里，避免展开后还得翻半天
    const ordered = containsCurrent
      ? [...rows.filter((c) => c.n <= S.n).slice(-SIDE_PAGE), ...rows.filter((c) => c.n > S.n)]
      : rows;
    return `<div class="side-vol"><span>${esc(v.title || `第${v.n}卷`)}</span><span>${v.fromChapter}–${v.toChapter}${longBook ? ` · ${rows.length}章` : ''}</span></div>`
      + (collapsed
        ? `<button class="btn tiny ghost" data-expand-side-vol="${v.n}" style="width:100%;margin:2px 0">展开本卷 ${rows.length} 章</button>`
        : pagedRows(ordered, v.n) + (longBook && !containsCurrent ? `<button class="btn tiny ghost" data-expand-side-vol="${v.n}" style="width:100%;margin:2px 0">收起本卷</button>` : ''));
  }).join('');
}

function bindSideChapters(root) {
  $$('.side-chapter', root).forEach((el) => el.addEventListener('click', async () => {
    await flushSave();
    await loadChapter(Number(el.dataset.n));
    render(root);
  }));
  $$('[data-expand-side-vol]', root).forEach((b) => b.addEventListener('click', () => {
    if (!S.expandedWriteVols) S.expandedWriteVols = {};
    const n = Number(b.dataset.expandSideVol);
    S.expandedWriteVols[n] = !S.expandedWriteVols[n];
    const box = $('#side-chapters', root);
    if (box) { box.innerHTML = sidebarChapters(); bindSideChapters(root); }
  }));
  $$('[data-side-more]', root).forEach((b) => b.addEventListener('click', () => {
    const key = b.dataset.sideMore;
    sideLimits[key] = (sideLimits[key] || 0) + SIDE_PAGE * 2;
    const box = $('#side-chapters', root);
    if (box) { box.innerHTML = sidebarChapters(); bindSideChapters(root); }
  }));
}

function currentVolume() {
  const vols = S.project?.volumes || [];
  return vols.find((v) => S.n >= v.fromChapter && S.n <= v.toChapter) || null;
}

function syncChip(ch) {
  if (!ch) return '';
  if (ch.memoryStale) return '<span class="chip warn">记忆待重算</span>';
  if (ch.commitStale) return '<span class="chip warn">已偏离定稿提交</span>';
  if (ch.commit) return '<span class="chip ok">已提交</span>';
  return '';
}

function editorHtml() {
  const ch = S.chapter;
  const meta = S.chapters.find((c) => c.n === S.n);
  const vol = currentVolume();
  const streaming = S.streaming?.n === S.n;
  const mock = S.config?.config?.provider === 'mock';
  return `
    ${mock ? `<div class="flag-row" style="margin-bottom:12px">
      <span class="chip warn tiny">Mock</span>
      <span>当前是模板演练：正文由固定句式拼接，出现大量重复是预期现象。设置里接入真实接口后，才会真正按人物与上下文创作。</span>
    </div>` : ''}
    <div class="editor-head">
      <input class="ch-title" id="ch-title" value="${esc(ch?.title || meta?.title || `第${S.n}章`)}" placeholder="章节标题" />
      <div class="row">${statusOf(meta?.status || 'planned')}</div>
    </div>
    <div class="editor-meta">
      <span>${vol ? `${esc(vol.title || '第' + vol.n + '卷')} · ` : ''}第 ${S.n} 章</span>
      <span id="wc">${fmt(ch?.wordCount || 0)} 字</span>
      <span id="save-state" class="muted">${dirty ? '未保存' : '已保存'}</span>
      ${streaming ? '<span class="chip acc">生成中…</span>' : ''}
      ${S.n <= 3 && S.project?.settings?.goldenThree !== false ? '<span class="chip warn">黄金三章</span>' : ''}
      <span id="sync-chip">${syncChip(ch)}</span>
    </div>
    <div class="editor-toolbar">
      <button class="btn primary sm" id="btn-write">${streaming ? '生成中…' : '生成本章'}</button>
      <button class="btn sm" id="btn-continue">续写</button>
      <button class="btn sm" id="btn-review">审校</button>
      <button class="btn sm" id="btn-approve">定稿</button>
      <button class="btn sm ghost" id="btn-reopen">重开</button>
      <button class="btn sm" id="btn-auto">自动写 3 章</button>
      <button class="btn sm" id="btn-multi">多稿选优</button>
      <button class="btn sm" id="btn-ab">双模型 A/B</button>
      <span class="spacer"></span>
      <button class="btn sm ghost" id="btn-tts">朗读</button>
      <button class="btn sm ghost" id="btn-snapshot">存版本</button>
      <button class="btn sm ghost" id="btn-outline">分镜</button>
      <button class="btn sm ghost" id="btn-del-ch" style="color:var(--bad)">删除</button>
    </div>
    <div id="sel-bar" class="hidden" style="margin-bottom:8px">
      <div class="row wrap" style="background:#fffdf8;border:1px solid var(--line);padding:7px 9px;border-radius:8px">
        <span class="tiny muted">选段：</span>
        <button class="btn tiny" data-rw="更有张力">更有张力</button>
        <button class="btn tiny" data-rw="更克制">更克制</button>
        <button class="btn tiny" data-rw="扩写">扩写</button>
        <button class="btn tiny" data-rw="精简">精简</button>
        <button class="btn tiny" data-rw="更口语">更口语</button>
        <input class="input" id="rw-custom" placeholder="自定义要求…" style="width:140px;padding:4px 8px;font-size:11.5px" />
        <button class="btn tiny primary" id="rw-go">重写选段</button>
        <button class="btn tiny" id="sel-note">加批注</button>
      </div>
    </div>
    <textarea class="prose-editor" id="editor" spellcheck="false"
      placeholder="从第一句开始。也可以先「生成本章」，让执笔者按分镜写。">${esc(ch?.text || '')}</textarea>
  `;
}

/* ---------------- 绑定 ---------------- */

function bind(root) {
  bindSideChapters(root);

  const ta = $('#editor', root);
  ta.addEventListener('input', () => {
    dirty = true;
    $('#save-state').textContent = '未保存';
    autoSize(ta);
    const wc = (ta.value.match(/[\u4e00-\u9fa5]/g) || []).length + (ta.value.match(/[A-Za-z0-9]+/g) || []).length;
    $('#wc').textContent = `${fmt(wc)} 字`;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => flushSave(), 1800);
  });
  ta.addEventListener('blur', () => flushSave());
  ta.addEventListener('select', onSelect);
  ta.addEventListener('keyup', onSelect);
  ta.addEventListener('mouseup', onSelect);
  autoSize(ta);
  if (S.streaming?.n === S.n) {
    const base = S.streaming.base || '';
    const sep = base && !base.endsWith('\n') ? '\n\n' : '';
    ta.value = base + sep + S.streaming.text;
    ta.readOnly = true;
    autoSize(ta);
  }

  $('#ch-title', root).addEventListener('change', async (e) => {
    await api.saveChapter(S.project.id, S.n, { title: e.target.value.trim() });
    await refreshProject(true);
    toast('标题已保存');
  });

  $('#btn-write', root).addEventListener('click', () => startWrite(false));
  $('#btn-continue', root).addEventListener('click', () => startWrite(true));
  $('#btn-review', root).addEventListener('click', doReview);
  $('#btn-approve', root).addEventListener('click', doApprove);
  $('#btn-snapshot', root).addEventListener('click', snapshot);
  $('#btn-tts', root).addEventListener('click', toggleTTS);
  $('#btn-auto', root).addEventListener('click', autoWrite);
  $('#btn-multi', root).addEventListener('click', multiDraft);

  $('#btn-ab', root)?.addEventListener('click', async () => {
    if (!S.chapter?.text?.trim()) return toast('先有当前稿再对比', 'err');
    const curV = S.chapter.currentVersion || (S.chapter.versions || []).slice(-1)[0]?.v;
    if (!curV) return toast('没有当前版本可对比', 'err');
    try {
      const draft = await progress.track('B 组模型写稿', () => api.abWrite(S.project.id, S.n), { detail: '用 B 组执笔模型另写一版，不动当前稿' });
      const cmp = await progress.track('双版本盲评', () => api.abCompare(S.project.id, S.n, curV, draft.v), { detail: '匿名对比，评审不知道哪个是 B 组' });
      const label = (w) => (w === 'A' ? '当前稿胜' : w === 'B' ? 'B 组稿胜' : '平局');
      const s = (x) => Object.entries(x || {}).map(([k, v]) => `${k} ${v}`).join(' / ');
      let adopt = false;
      if (cmp.winner === 'B') {
        adopt = await confirmDialog('B 组稿胜出', `${cmp.reason || ''}\n\n当前稿：${cmp.a.words} 字（${s(cmp.scoresA)}）\nB 组稿：第 ${draft.v} 版 · ${draft.words} 字（${s(cmp.scoresB)}）\n\n是否把 B 组稿设为当前稿？（原稿保留在版本里）`, { okText: '应用 B 稿' });
      }
      if (adopt) {
        await api.restore(S.project.id, S.n, draft.v);
      } else {
        toast(`${label(cmp.winner)}：${cmp.reason || ''}`);
      }
      const userWinner = cmp.winner === 'B' ? (adopt ? 'B' : 'A') : cmp.winner;
      const fb = await api.abFeedback(S.project.id, S.n, { userWinner, modelWinner: cmp.winner });
      await loadChapter(S.n);
      render($('#view'));
      toast(`双模型 A/B 完成：${label(cmp.winner)}${fb.agreeRate != null ? ` · 盲评一致率 ${fb.agreeRate}%（${fb.agree}/${fb.total}）` : ''}`);
    } catch (e) { toast(e.message, 'err'); }
  });
  $('#btn-outline', root).addEventListener('click', () => navigate('outline', S.n));

  $('#btn-reopen', root)?.addEventListener('click', async () => {
    try {
      const { preview } = await api.reopenPreview(S.project.id, S.n);
      const ok = await confirmDialog(`重开第 ${S.n} 章？`,
        `本章会退回草稿（正文不动）。下游需要复核：已定稿/已审章节 ${preview.approvedAfter} 章、摘要 ${preview.summariesAfter} 条、有效事实 ${preview.factsAfter} 条、伏笔 ${preview.foreshadows} 条、规则登记 ${preview.ruleStates} 条。记忆会在重新定稿时重算。`,
        { okText: '重开' });
      if (!ok) return;
      const r = await api.reopen(S.project.id, S.n);
      if (r.meta) {
        const m = S.chapters.find((x) => x.n === S.n);
        if (m) Object.assign(m, r.meta);
      }
      S.chapter = { ...S.chapter, status: r.chapter.status, memoryStale: r.chapter.memoryStale, commitStale: r.chapter.commitStale };
      render($('#view'));
      toast(`第 ${S.n} 章已重开为草稿`);
    } catch (e) { toast(e.message, 'err'); }
  });

  $('#btn-del-ch', root)?.addEventListener('click', async () => {
    const ok = await confirmDialog('删除本章？', `第 ${S.n} 章会进入回收站，可随时恢复；记忆登记与提交账本同步清除。`, { danger: true, okText: '删除' });
    if (!ok) return;
    try {
      await api.delChapter(S.project.id, S.n);
      S.chapters = S.chapters.filter((x) => x.n !== S.n);
      const next = S.chapters.find((x) => x.n < S.n) || S.chapters[0];
      toast(`第 ${S.n} 章已进回收站`);
      await refreshProject();
      navigate('write', next ? next.n : 1);
    } catch (e) { toast(e.message, 'err'); }
  });
  $('#to-outline', root).addEventListener('click', () => navigate('outline'));

  $$('[data-tab]', root).forEach((b) => b.addEventListener('click', () => {
    curTab = b.dataset.tab;
    $$('[data-tab]', root).forEach((x) => x.classList.toggle('on', x === b));
    renderAside();
  }));

  $$('[data-rw]', root).forEach((b) => b.addEventListener('click', () => rewriteSel(b.dataset.rw)));
  $('#sel-note', root)?.addEventListener('click', () => {
    const ta = $('#editor', root);
    const [a, b] = selRange || [];
    if (!ta || !selRange || b - a < 2) return toast('先在正文里选中一段', 'err');
    noteDraft.quote = ta.value.slice(a, b).slice(0, 120);
    curTab = 'notes';
    $$('[data-tab]', root).forEach((x) => x.classList.toggle('on', x.dataset.tab === 'notes'));
    renderAside();
  });
  $('#rw-go', root).addEventListener('click', () => {
    const custom = $('#rw-custom', root).value.trim();
    rewriteSel(custom || '保持信息不变，提升张力与准确度');
  });
}

function onSelect() {
  const ta = $('#editor');
  if (!ta) return;
  const { selectionStart: a, selectionEnd: b } = ta;
  const bar = $('#sel-bar');
  if (b - a > 5) {
    selRange = [a, b];
    bar.classList.remove('hidden');
  } else {
    bar.classList.add('hidden');
  }
}

async function rewriteSel(instruction) {
  if (!selRange || selRange[1] - selRange[0] < 2) return toast('先在正文里选中一段', 'err');
  const ta = $('#editor');
  const [a, b] = selRange;
  const selection = ta.value.slice(a, b);
  const before = ta.value.slice(Math.max(0, a - 400), a);
  const after = ta.value.slice(b, b + 400);
  toast('正在重写选段…');
  try {
    const r = await progress.track('重写选段', () => api.rewrite(S.project.id, S.n, { selection, instruction, before, after }), { detail: instruction });
    if (!r.text) return toast('模型未返回内容', 'err');
    ta.value = ta.value.slice(0, a) + r.text + ta.value.slice(b);
    dirty = true;
    $('#save-state').textContent = '未保存';
    $('#sel-bar').classList.add('hidden');
    await flushSave();
    toast(r.note || '已替换选段');
    curTab = 'review';
    renderAside();
  } catch (e) { toast(e.message, 'err'); }
}

function autoSize(ta) {
  ta.style.height = 'auto';
  ta.style.height = Math.max(ta.scrollHeight, 420) + 'px';
}

async function flushSave() {
  if (!dirty || !S.project) return;
  const ta = $('#editor');
  if (!ta) return;
  dirty = false;
  try {
    const r = await api.saveChapter(S.project.id, S.n, { text: ta.value, snapshot: false });
    S.chapter = r.chapter;
    $('#save-state').textContent = '已保存';
    const sc = $('#sync-chip');
    if (sc) sc.innerHTML = syncChip(r.chapter);
    // 只更新本地元数据，避免整页重渲染导致光标跳动
    if (r.meta) {
      const idx = S.chapters.findIndex((c) => c.n === S.n);
      if (idx >= 0) S.chapters[idx] = { ...S.chapters[idx], ...r.meta };
      const chip = $('.editor-head .row');
      if (chip) chip.innerHTML = statusOf(r.meta.status);
    }
  } catch (e) {
    dirty = true;
    toast(`保存失败：${e.message}`, 'err');
  }
}

async function snapshot() {
  const ta = $('#editor');
  if (!ta?.value.trim()) return toast('没有内容可存版本', 'err');
  const r = await api.saveChapter(S.project.id, S.n, { text: ta.value, snapshot: true });
  S.chapter = r.chapter;
  const sc2 = $('#sync-chip');
  if (sc2) sc2.innerHTML = syncChip(r.chapter);
  if (r.meta) {
    const idx = S.chapters.findIndex((c) => c.n === S.n);
    if (idx >= 0) S.chapters[idx] = { ...S.chapters[idx], ...r.meta };
    const chip = $('.editor-head .row');
    if (chip) chip.innerHTML = statusOf(r.meta.status);
  }
  await loadVersions();
  toast('已保存为新版本');
  curTab = 'versions';
  renderAside();
}

let ttsBtn = null;
function toggleTTS() {
  if (!('speechSynthesis' in window)) return toast('当前浏览器不支持朗读', 'err');
  const btn = $('#btn-tts');
  ttsBtn = btn;
  if (window.speechSynthesis.speaking) {
    window.speechSynthesis.cancel();
    btn.textContent = '朗读';
    return;
  }
  const text = (S.chapter?.text || '').trim();
  if (!text) return toast('没有正文可朗读', 'err');
  const u = new SpeechSynthesisUtterance(text.slice(0, 20000));
  u.lang = 'zh-CN';
  u.rate = 0.95;
  u.onend = () => { if (ttsBtn) ttsBtn.textContent = '朗读'; };
  u.onerror = () => { if (ttsBtn) ttsBtn.textContent = '朗读'; };
  window.speechSynthesis.speak(u);
  btn.textContent = '停止';
}

async function multiDraft() {
  await flushSave();
  const n = S.n;
  let plan;
  try {
    plan = (await api.batchPlan(S.project.id, { type: 'write', from: n, to: n, options: { drafts: 2 } })).plan;
  } catch (e) { return toast(e.message, 'err'); }
  previewBatch({
    title: `多稿选优：第${n}章`,
    plan,
    showOptions: true,
    defaultDrafts: 2,
    onStart: async ({ review, chronicle, drafts, stopOn }) => {
      try {
        const r = await api.createJob(S.project.id, {
          type: 'batch-write', from: n, to: n,
          options: { review, chronicle, drift: true, drafts },
          stopOn,
        });
        progress.begin(`多稿选优：第${n}章`, {
          jobId: r.job.id, detail: '生成多稿后比较选优',
          onCancel: () => api.cancelJob(r.job.id),
        });
        emit('open-drawer');
        await refreshJobs();
        toast(`第${n}章开始生成 ${drafts} 稿`);
      } catch (e) { toast(e.message, 'err'); }
    },
  });
}

async function autoWrite() {
  await flushSave();
  const maxN = Math.max(...S.chapters.map((c) => c.n));
  const from = S.n;
  const to = Math.min(S.n + 2, maxN);
  if (to <= from) return toast('后面没有已规划的章节了', 'err');
  let plan;
  try {
    plan = (await api.batchPlan(S.project.id, { type: 'write', from, to })).plan;
  } catch (e) { return toast(e.message, 'err'); }
  previewBatch({
    title: `自动连写第${from}–${to}章`,
    plan,
    showOptions: true,
    onStart: async ({ review, chronicle, drafts, stopOn }) => {
      try {
        const r = await api.createJob(S.project.id, {
          type: 'batch-write', from, to,
          options: { review, chronicle, drift: true, drafts },
          stopOn,
        });
        progress.begin(`自动连写第${from}–${to}章`, {
          jobId: r.job.id, detail: '已排队，可在任务面板暂停',
          onCancel: () => api.cancelJob(r.job.id),
        });
        emit('open-drawer');
        await refreshJobs();
        toast(`已开始自动写第${from}–${to}章`);
      } catch (e) { toast(e.message, 'err'); }
    },
  });
}

/* ---------------- 生成 ---------------- */

async function startWrite(isContinue) {
  await flushSave();
  const meta0 = S.chapters.find((c) => c.n === S.n);
  if (meta0?.status === 'approved') {
    const ok = await confirmDialog(
      '本章已定稿',
      isContinue
        ? '续写会改动已定稿正文，状态将降级为草稿，旧内容保留为历史版本。继续？'
        : '重新生成会覆盖当前正文（旧内容保留为历史版本），状态将降级为草稿。继续？',
      { danger: true, okText: '继续' },
    );
    if (!ok) return;
  }
  try {
    const r = isContinue
      ? await api.continue(S.project.id, S.n, { words: 700 })
      : await api.write(S.project.id, S.n, {});
    progress.begin(`${isContinue ? '续写' : '生成'}第${S.n}章`, {
      jobId: r.job.id, detail: '已排队：大纲 → 正文 → 审校 → 记忆',
      onCancel: () => api.cancelJob(r.job.id),
    });
    S.streaming = { n: S.n, text: '', base: S.chapter?.text || '', jobId: r.job.id };
    S.activeJobId = r.job.id;
    emit('open-drawer');
    await refreshJobs();
    const ta = $('#editor');
    if (ta) { ta.readOnly = true; }
    toast(isContinue ? '正在续写…' : '正在生成正文…');
  } catch (e) { toast(e.message, 'err'); }
}

on('stream-delta', () => {
  const ta = $('#editor');
  if (!ta || !S.streaming || S.streaming.n !== S.n) return;
  const base = S.streaming.base || '';
  ta.value = base + (base && !base.endsWith('\n') ? '\n\n' : '') + S.streaming.text;
  autoSize(ta);
  ta.scrollTop = ta.scrollHeight;
  const wc = (ta.value.match(/[\u4e00-\u9fa5]/g) || []).length;
  $('#wc').textContent = `${fmt(wc)} 字`;
});

on('chapter-text', async (d) => {
  if (d.n !== S.n) return;
  const ta = $('#editor');
  if (ta) {
    ta.readOnly = false;
    ta.value = d.text;
    autoSize(ta);
  }
  S.streaming = null;
  S.chapter = { ...(S.chapter || {}), text: d.text };
  await refreshProject(true);
  renderAside();
});

on('job-done', async (job) => {
  if (S.streaming && job.steps?.some((s) => s.params?.n === S.streaming.n)) {
    const pid = S.project?.id;
    S.streaming = null;
    const ta = $('#editor');
    if (ta) ta.readOnly = false;
    if (!pid || S.view !== 'write') return;
    await loadChapter(S.n);
    if (S.view === 'write' && S.project?.id === pid) render($('#view'));
  }
});

async function doReview() {
  if (!S.chapter?.text?.trim()) return toast('先写点正文再审校', 'err');
  await flushSave();
  toast('审校中…');
  try {
    const r = await progress.track(`审校第${S.n}章`, () => api.review(S.project.id, S.n), { detail: '主审 + 对抗审并行' });
    S.chapter.review = r.review;
    S.chapter.flags = r.flags;
    const meta = S.chapters.find((c) => c.n === S.n);
    if (meta) {
      if (meta.status !== 'approved') meta.status = 'reviewed';
      meta.scores = r.review.scores;
      meta.composite = r.review.composite;
      S.chapter.status = meta.status;
      const chip = $('.editor-head .row');
      if (chip) chip.innerHTML = statusOf(meta.status);
    }
    curTab = 'review';
    renderAside();
    toast(`审校完成：${r.review.composite}/5`);
  } catch (e) { toast(e.message, 'err'); }
}

async function repairReview() {
  if (!S.chapter?.text?.trim()) return toast('没有正文可修复', 'err');
  const issues = (S.chapter.review?.issues || []).filter((it) => it.quote && it.quoteVerified && ['high', 'medium'].includes(it.severity));
  const flagCount = (S.chapter.flags || []).filter((f) =>
    ['state_not_shown', 'must_regex', 'fact', 'promise', 'beat', 'banned'].includes(f.type)).length;
  if (!issues.length && !flagCount) return toast('没有可修复的审校问题或缺失告警', 'err');
  const parts = [];
  if (issues.length) parts.push(`审校问题 ${issues.length} 条`);
  if (flagCount) parts.push(`确定性缺失 ${flagCount} 条`);
  const scope = parts.join('，') || '全部问题';
  const ok = await confirmDialog(
    '全量修复全部问题？',
    `将一次处理${scope}：先做全局修复计划，再逐条替换/补写；修完先跑确定性检查，再带原问题清单复评。分数持平不会回退，只有告警增加、high 问题增加或明显变差才回退。`,
    { okText: '全量修复' },
  );
  if (!ok) return;
  await flushSave();
  try {
    const r = await progress.track(`修复第${S.n}章`, () => api.repair(S.project.id, S.n, {}), {
      detail: '覆盖全部问题 → 确定性检查 → 带原问题复评',
    });
    await refreshProject(true);
    curTab = 'review';
    renderAside();
    if (r.reverted) {
      toast(`修复已回退：${r.revertReason || '出现真实回归'}`, 'err');
    } else {
      const remain = r.remaining == null ? '未标注' : r.remaining;
      const extra = r.reviewError ? `；复审失败：${r.reviewError}` : '';
      toast(`修复完成：分数 ${r.before ?? '—'} → ${r.after ?? '—'}；已修 ${r.fixed ?? 0}；旧问题剩余 ${remain}；新问题 ${r.newIssues ?? 0}；应用 ${r.applied?.length || 0} 处${extra}`, r.reviewError ? 'err' : '');
    }
    if (r.skipped?.length) console.warn('repair skipped', r.skipped);
  } catch (e) { toast(e.message, 'err'); }
}

async function doApprove() {
  if (!S.chapter?.text?.trim()) return toast('没有正文可定稿', 'err');
  if (dirty) await flushSave();
  const ok = await confirmDialog('定稿本章？', '定稿后会写入长期记忆（摘要/状态/伏笔），并锁定为已定稿版本。之后仍可回滚。', { okText: '定稿' });
  if (!ok) return;
  try {
    const r = await progress.track(`定稿第${S.n}章`, () => api.approve(S.project.id, S.n), { detail: '保存版本并登记记忆' });
    if (r.job) {
      progress.begin(`更新第${S.n}章记忆`, {
        jobId: r.job.id, detail: '摘要 / 状态 / 时间线',
        onCancel: () => api.cancelJob(r.job.id),
      });
    }
    await refreshProject(true);
    await refreshMemory();
    toast('已定稿，记忆开始登记');
    render($('#view'));
  } catch (e) { toast(e.message, 'err'); }
}

/* ---------------- 侧栏 ---------------- */

async function renderAside() {
  const box = $('#aside-body');
  if (!box) return;
  if (curTab === 'review') box.innerHTML = reviewHtml();
  else if (curTab === 'notes') renderNotes(box);
  else if (curTab === 'context') await renderContext(box);
  else if (curTab === 'style') await renderStyle(box);
  else if (curTab === 'reader') await renderReader(box);
  else if (curTab === 'trace') renderTrace(box);
  else await renderVersions(box, true);
}

function reviewHtml() {
  const r = S.chapter?.review;
  const flags = S.chapter?.flags || [];
  const m = S.chapter?.metrics;
  const issueHtml = (r?.issues || []).map((it, i) => `
    <div class="issue" data-issue="${i}">
      <div class="i-head">
        <span class="chip ${it.severity === 'high' ? 'bad' : it.severity === 'low' ? 'plain' : 'warn'} tiny">${esc(it.type)}</span>
        <span class="tiny muted">${esc(it.severity)}</span>
        ${it.status === 'remaining' ? '<span class="chip warn tiny">旧问题未修完</span>' : (it.status === 'new' && r?.repairAudit ? '<span class="chip bad tiny">新问题</span>' : '')}
        ${it.quote ? (it.quoteVerified
          ? '<span class="chip ok tiny">引文已核验</span>'
          : '<span class="chip bad tiny">引文未核验</span>') : ''}
        ${it.votes > 1 ? `<span class="chip teal tiny">${it.votes} 票</span>` : ''}
      </div>
      ${it.quote ? `<div class="i-quote">${esc(it.quote)}</div>` : ''}
      <div class="i-why">${esc(it.why || '')}</div>
      ${it.fix ? `<div class="i-fix">改法：${esc(it.fix)}</div>` : ''}
      ${it.quote && !it.quoteVerified ? '<div class="tiny muted">这条引文在正文中找不到，已排除出自动修复；可能模型记错了原文。</div>' : ''}
      <div class="i-actions">
        <button class="btn tiny" data-locate="${i}">定位原文</button>
        <button class="btn tiny primary" data-fix="${i}">重写此段</button>
      </div>
    </div>`).join('');

  const flagHtml = flags.map((f) => `
    <div class="flag-row">
      <span class="chip ${f.severity === 'high' ? 'bad' : f.severity === 'low' ? 'plain' : 'warn'} f-type tiny">${esc(f.type)}</span>
      <span>${esc(f.detail)}</span>
    </div>`).join('');

  setTimeout(() => {
    $$('[data-locate]').forEach((b) => b.addEventListener('click', () => locateIssue(Number(b.dataset.locate))));
    $$('[data-fix]').forEach((b) => b.addEventListener('click', () => { locateIssue(Number(b.dataset.fix)); rewriteSel('按审校建议修正，保持上下文连贯'); }));
  }, 0);

  if (!r && !flags.length) {
    return `<div class="empty" style="padding:26px 10px">
      <div class="e-icon">校</div><p>还没有审校结果。<br/>写完本章后点「审校」。</p>
      <button class="btn sm primary" id="aside-review">立即审校</button></div>`;
  }
  const flagFixable = (S.chapter?.flags || []).some((f) =>
    ['state_not_shown', 'must_regex', 'fact', 'promise', 'beat', 'banned', 'must_avoid'].includes(f.type));
  const fixable = flagFixable || (r?.issues || []).some((it) => it.quote && it.quoteVerified && ['high', 'medium'].includes(it.severity));

  const loop = S.chapter?.loopAudit;
  const loopHtml = loop ? `<div class="card" style="padding:10px;margin-bottom:10px">
    <div class="row" style="justify-content:space-between">
      <span class="serif" style="font-size:13px">自动闭环</span>
      <span class="row" style="gap:4px">
        ${loop.restored ? `<span class="chip teal tiny">已回滚到第 ${loop.bestRound ?? '—'} 轮</span>` : ''}
        <span class="chip ${loop.ok ? 'ok' : 'warn'} tiny">${loop.ok ? '通过' : '未通过'} · ${loop.rounds} 轮</span>
      </span>
    </div>
    <div class="tiny muted mt">${esc(loop.stopReason || '')}</div>
    ${(loop.history || []).length ? `<div class="tiny mt" style="line-height:1.7">
      ${loop.history.map((h) => `第 ${h.round} 轮：${h.verdict === 'accept' ? '通过' : h.verdict === 'rewrite' ? '整章重写' : '定点修复'} · 综合 ${h.composite ?? '—'} · high ${h.highCount ?? 0}${h.words ? ` · ${h.words} 字` : ''}`).join('<br />')}
    </div>` : ''}
  </div>` : '';

  return `
    ${loopHtml}
    ${r ? `<div class="card" style="padding:12px;margin-bottom:10px">
      <div class="row" style="justify-content:space-between;margin-bottom:8px">
        <span class="serif" style="font-size:15px">综合 ${r.composite ?? '—'}<span class="small muted"> / 5</span>
          ${r.dual ? '<span class="chip teal tiny" style="margin-left:6px">双审</span>' : ''}</span>
        <span class="tiny muted">${esc(r.at ? r.at.slice(0, 10) : '')}</span>
      </div>
      ${scoreBars(r.scores)}
      ${r.autoRepair ? `<div class="flag-row" style="margin-top:8px"><span class="chip warn tiny">自动修复</span><span class="small">低分后自动修了 ${r.autoRepair.applied} 处：${r.autoRepair.before} → ${r.autoRepair.after}</span></div>` : ''}
      ${r.repairAudit ? `<div class="flag-row" style="margin-top:8px">
        <span class="chip teal tiny">全量修复</span>
        <span class="small">已修 ${r.repairAudit.fixed ?? 0} 处 · 旧问题剩余 ${r.repairAudit.remaining == null ? '未标注' : r.repairAudit.remaining} · 新问题 ${r.repairAudit.newIssues ?? 0} · 分数 ${r.repairAudit.before ?? '—'} → ${r.repairAudit.after ?? '—'}</span>
      </div>` : ''}
      ${r.thirdVote?.resolved ? `<div class="flag-row" style="margin-top:8px"><span class="chip teal tiny">三审裁决</span><span class="small">分歧维度：${esc((r.thirdVote.dims || []).join('、'))}${r.thirdVote.verdict ? `；${esc(r.thirdVote.verdict)}` : ''}</span></div>` : ''}
      ${r.thirdVote && !r.thirdVote.resolved ? `<div class="flag-row" style="margin-top:8px"><span class="chip warn tiny">第三票失败</span><span class="small">${esc(r.thirdVote.error || '未返回可用结果')}；保留双审平均分</span></div>` : ''}
      ${r.quoteAudit?.total ? `<div class="tiny muted" style="margin-top:4px">引文核验：${r.quoteAudit.verified}/${r.quoteAudit.total} 条可在正文中逐字找到${r.quoteAudit.unverified ? `，${r.quoteAudit.unverified} 条未核验` : ''}</div>` : ''}
      ${r.ruleAudit?.results?.length ? `<div class="tiny muted" style="margin-top:6px">审校规范</div>
        <div class="row wrap" style="gap:4px;margin-top:4px">
          ${r.ruleAudit.results.map((x) => `<span class="chip ${x.pass ? 'ok' : (x.blocking ? 'bad' : 'warn')} tiny" title="${esc((x.hits || []).map((h) => h.detail).concat((x.modelHits || []).map((h) => h.detail)).join('；').slice(0, 300))}">${esc(x.name)}</span>`).join('')}
        </div>
        ${r.ruleAudit.failed?.length ? `<div class="tiny" style="margin-top:4px;color:var(--bad)">未通过 ${r.ruleAudit.failed.length} 条${r.ruleAudit.failed.some((x) => x.blocking) ? '（含阻断项）' : ''}</div>` : '<div class="tiny" style="margin-top:4px;color:var(--ok)">全部通过</div>'}
      ` : ''}
      ${r.verdict && r.verdict !== 'accept' ? `<div class="flag-row" style="margin-top:8px"><span class="chip ${r.verdict === 'rewrite' ? 'bad' : 'warn'} tiny">${r.verdict === 'rewrite' ? '整章重写' : '定点修复'}</span><span class="small">审校结论未通过，会自动进入下一轮</span></div>` : ''}
      ${r.verdict ? `<div class="small muted" style="margin-top:8px;line-height:1.6">${esc(r.verdict)}</div>` : ''}
      ${r.dual && r.models ? `<div class="tiny muted" style="margin-top:4px">主审 ${esc(r.models.critic || '')} · 对抗审 ${esc(r.models.adversary || '')}${r.models.third ? ` · 第三票 ${esc(r.models.third)}` : ''}</div>` : ''}
    </div>` : ''}
    ${m ? `<div class="row wrap small muted" style="margin-bottom:10px">
      <span>${m.chars} 字</span><span>句均 ${m.avgSentence}</span>
      <span>对话 ${Math.round((m.dialogueRatio || 0) * 100)}%</span>
      <span>段 ${m.paragraphs}</span></div>` : ''}
    ${r?.issues?.length ? `<div class="tiny muted" style="margin:10px 0 6px">审校问题</div>${issueHtml}` : ''}
    ${flags.length ? `<div class="tiny muted" style="margin:12px 0 6px">确定性检查</div>${flagHtml}` : ''}
    <div class="btn-row mt">
      <button class="btn sm" id="aside-review">重新审校</button>
      ${fixable ? '<button class="btn sm primary" id="aside-repair">修复全部问题</button>' : ''}
    </div>
  `;
}

/** Trace：本章的任务步骤回放 + 版本历史 + 影响生成的开关，排查"为什么写歪" */
function renderTrace(box) {
  const n = S.n;
  const chapterJobs = (S.jobs || []).filter((j) => (j.steps || []).some((s) => s.params?.n === n || new RegExp(`第\\s*${n}\\s*章`).test(s.label || '')));
  const jobHtml = chapterJobs.slice(0, 8).map((j) => {
    const steps = (j.steps || []).filter((s) => s.params?.n === n || new RegExp(`第\\s*${n}\\s*章`).test(s.label || ''));
    return `<div class="job ${j.status}">
      <div class="j-head"><div class="j-title">${esc(j.title)}</div>${statusOf(j.status)}</div>
      <div class="j-steps">${steps.map((s) => `
        <div class="j-step ${s.status}">
          <span class="s-dot"></span>
          <span>${esc(s.label)}</span>
          ${s.output ? `<span class="tiny muted">${esc(String(s.output).slice(0, 80))}</span>` : ''}
          ${s.error ? `<span class="tiny" style="color:var(--bad)">${esc(String(s.error).slice(0, 80))}</span>` : ''}
        </div>`).join('')}</div>
      <div class="j-foot row wrap"><span class="tiny muted" style="margin-left:auto">${j.tokens || 0} tok · $${(j.cost || 0).toFixed(4)} · ${esc((j.startedAt || '').slice(5, 16).replace('T', ' '))}</span></div>
    </div>`;
  }).join('');

  const versions = (S.chapter?.versions || []).slice(-8).reverse();  const vHtml = versions.map((v) => `<div class="canon-item">
    <div class="ci-head">
      <span class="chip plain tiny">v${v.v}</span>
      <span class="ci-title">${esc(v.source || '')}</span>
      <span class="tiny muted" style="margin-left:auto">${v.words || 0} 字 · ${esc((v.at || '').slice(5, 16).replace('T', ' '))}</span>
    </div>
    ${v.note ? `<div class="ci-body muted small">${esc(v.note)}</div>` : ''}
  </div>`).join('');

  const sv = S.chapter?.styleVariance;
  const varianceHtml = sv
    ? `<div class="card" style="padding:12px;margin-bottom:10px">
        <div class="row" style="justify-content:space-between">
          <strong class="serif" style="font-size:14px">文风方差</strong>
          <span class="chip ${sv.homogeneous ? 'warn' : 'ok'} tiny">${sv.homogeneous ? '几稿同质化' : '有区分度'}</span>
        </div>
        <div class="tiny muted" style="margin-top:4px">${esc(sv.advice || '')}</div>
        ${(sv.pairs || []).length ? `<div class="row wrap mt" style="gap:4px">${sv.pairs.map((p) => `<span class="chip plain tiny">#${p.a} vs #${p.b} ${Math.round(p.similarity * 100)}%</span>`).join('')}</div>` : ''}
      </div>`
    : '';

  const st = S.project?.settings || {};
  const chips = [
    st.techniques === false ? '<span class="chip warn tiny">技法库关</span>' : '<span class="chip ok tiny">技法库开</span>',
    st.goldenThree === false ? '' : '<span class="chip ok tiny">黄金三章</span>',
    st.autoRepair ? '<span class="chip ok tiny">自动修复</span>' : '',
    st.autoRebuildOutline !== false ? '<span class="chip ok tiny">规则自动重建</span>' : '',
    (S.project?.abCalibration?.length) ? `<span class="chip teal tiny">盲评一致率 ${Math.round((S.project.abCalibration.filter((x) => x.agree).length / S.project.abCalibration.length) * 100)}%</span>` : '',
  ].filter(Boolean).join(' ');

  const r = S.chapter?.review;
  const sync = [
    S.chapter?.memoryStale ? '<span class="chip bad tiny">记忆待重算</span>' : '',
    S.chapter?.commitStale ? '<span class="chip bad tiny">偏离定稿提交</span>' : '',
    S.chapter?.commit ? '<span class="chip ok tiny">已提交</span>' : '',
  ].filter(Boolean).join(' ');

  box.innerHTML = `
    <div class="card" style="padding:12px;margin-bottom:10px">
      <div class="row wrap" style="gap:4px">${chips || '<span class="tiny muted">默认设置</span>'}</div>
      ${r ? `<div class="tiny muted" style="margin-top:6px">最近审校：综合 ${r.composite ?? '—'}/5 · 引文核验 ${r.quoteAudit?.verified ?? 0}/${r.quoteAudit?.total ?? 0}${r.thirdVote?.resolved ? ' · 三审裁决' : ''}</div>` : ''}
      ${sync ? `<div style="margin-top:6px">${sync}</div>` : ''}
    </div>
    ${varianceHtml}
    <div class="tiny muted" style="margin:8px 0 6px">本章相关任务（最近 ${Math.min(chapterJobs.length, 8)} 个）</div>
    ${jobHtml || '<div class="empty" style="padding:18px 8px"><p>本章还没有任务记录。</p></div>'}
    <div class="tiny muted" style="margin:12px 0 6px">版本历史（最近 ${versions.length} 个）</div>
    <div class="col" style="gap:8px">${vHtml || '<div class="tiny muted">还没有版本。</div>'}</div>
    <div class="small muted mt">注入了哪些上下文块 → 见「上下文」页；正文被谁改动 → 看上面版本与任务。</div>`;
}

function renderNotes(box) {  const list = S.chapter?.annotations || [];
  const item = (a) => `<div class="canon-item" style="${a.resolved ? 'opacity:.55' : ''}">
    <div class="ci-head">
      ${a.resolved ? '<span class="chip ok tiny">已解决</span>' : '<span class="chip warn tiny">待落实</span>'}
      <span class="tiny muted">${esc((a.at || '').slice(0, 10))}</span>
      <span style="flex:1"></span>
      <button class="btn tiny ghost" data-note-toggle="${a.id}">${a.resolved ? '重开' : '解决'}</button>
      <button class="btn tiny ghost" data-note-del="${a.id}" style="color:var(--bad)">删除</button>
    </div>
    ${a.quote ? `<div class="i-quote" style="margin-top:4px">${esc(a.quote)}</div>` : ''}
    <div class="small" style="margin-top:4px;line-height:1.6">${esc(a.text)}</div>
  </div>`;
  box.innerHTML = `
    <div class="card" style="padding:12px;margin-bottom:10px">
      <div class="field"><label>新批注（未解决的批注会注入本章写作 / 修订提示词）</label>
        <textarea class="input" id="note-text" rows="3" placeholder="例如：这里主角动机不足，改成主动选择"></textarea></div>
      <div class="field mt"><label>针对原文（可选）</label>
        <input class="input" id="note-quote" value="${esc(noteDraft.quote || '')}" placeholder="选中正文后点「加批注」自动带入" /></div>
      <div class="btn-row mt">
        <button class="btn sm primary" id="note-add">添加批注</button>
        ${noteDraft.quote ? '<button class="btn sm ghost" id="note-clear">清除选段</button>' : ''}
      </div>
    </div>
    ${list.length ? `<div class="tiny muted" style="margin:6px 0">共 ${list.length} 条（未解决 ${list.filter((a) => !a.resolved).length}）</div>` : ''}
    <div class="col" style="gap:8px">${list.map(item).join('') || '<div class="empty" style="padding:20px 8px"><p>还没有批注。</p><p class="tiny muted">选中正文 → 「加批注」，或直接在上方输入。</p></div>'}</div>`;

  setTimeout(() => {
    $('#note-add', box)?.addEventListener('click', async () => {
      const text = $('#note-text', box).value.trim();
      if (!text) return toast('批注内容不能为空', 'err');
      try {
        const r = await api.addAnnotation(S.project.id, S.n, { text, quote: $('#note-quote', box).value.trim() });
        S.chapter.annotations = r.annotations;
        noteDraft = { quote: '' };
        renderAside();
        toast('批注已添加，会注入本章生成');
      } catch (e) { toast(e.message, 'err'); }
    });
    $('#note-clear', box)?.addEventListener('click', () => { noteDraft = { quote: '' }; renderAside(); });
    $$('[data-note-toggle]', box).forEach((b) => b.addEventListener('click', async () => {
      const a = (S.chapter.annotations || []).find((x) => x.id === b.dataset.noteToggle);
      if (!a) return;
      try {
        const r = await api.patchAnnotation(S.project.id, S.n, a.id, { resolved: !a.resolved });
        S.chapter.annotations = r.annotations;
        renderAside();
      } catch (e) { toast(e.message, 'err'); }
    }));
    $$('[data-note-del]', box).forEach((b) => b.addEventListener('click', async () => {
      try {
        const r = await api.delAnnotation(S.project.id, S.n, b.dataset.noteDel);
        S.chapter.annotations = r.annotations;
        renderAside();
      } catch (e) { toast(e.message, 'err'); }
    }));
  }, 0);
}

function locateIssue(i) {  const it = S.chapter?.review?.issues?.[i];
  if (!it?.quote) return;
  const ta = $('#editor');
  let idx = ta.value.indexOf(it.quote);
  if (idx < 0 && Number.isFinite(it.quoteOffset) && it.quoteVerified) {
    const at = Number(it.quoteOffset);
    const may = ta.value.slice(at, at + it.quote.length);
    if (may && may.replace(/\s+/g, '') === it.quote.replace(/\s+/g, '')) idx = at;
  }
  if (idx < 0) return toast('原文已变化，找不到该句', 'err');
  ta.focus();
  ta.setSelectionRange(idx, idx + it.quote.length);
  const ratio = idx / Math.max(1, ta.value.length);
  ta.parentElement.scrollTo({ top: ta.offsetTop + ta.scrollHeight * ratio - 120, behavior: 'smooth' });
  selRange = [idx, idx + it.quote.length];
  $('#sel-bar').classList.remove('hidden');
}

async function renderContext(box) {
  box.innerHTML = `<div class="loading-line"></div>`;
  try {
    ctxData = await api.context(S.project.id, S.n);
  } catch (e) {
    box.innerHTML = `<div class="small" style="color:var(--bad)">${esc(e.message)}</div>`;
    return;
  }
  const d = ctxData;
  const pct = Math.min(100, Math.round((d.totalTokens / Math.max(1, d.budget)) * 100));
  box.innerHTML = `
    <div class="tiny muted">本次注入 ${fmt(d.totalTokens)} / ${fmt(d.budget)} tokens（${pct}%）</div>
    <div class="ctx-meter"><i style="width:${pct}%"></i></div>
    ${d.template?.conflicts?.length ? `<div class="flag-row" style="margin-bottom:10px"><span class="chip warn tiny">模板</span><span>${esc(d.template.conflicts.join('；'))}</span></div>` : ''}
    ${d.dropped?.length ? `<div class="small muted" style="margin-bottom:8px">因预算被裁：${esc(d.dropped.join('、'))}</div>` : ''}
    ${d.blocks.map((b, i) => `
      <div class="ctx-block">
        <div class="ctx-head" data-ctx="${i}">
          <span>${esc(b.label)}</span><span class="num">${b.tokens} tok</span>
        </div>
        <div class="ctx-body hidden">${esc(b.text)}</div>
      </div>`).join('')}
    <div class="small muted mt">按"必选 → 近邻 → 检索"优先级裁剪；点击标题展开原文。</div>`;
  $$('[data-ctx]', box).forEach((h) => h.addEventListener('click', () => {
    h.nextElementSibling.classList.toggle('hidden');
  }));
}

async function renderReader(box) {
  const r = S.chapter?.readerReview;
  const list = (v) => (Array.isArray(v) ? v : (v ? [String(v)] : []));
  if (!r) {
    box.innerHTML = `<div class="empty" style="padding:26px 8px">
      <div class="e-icon">读</div><p>用目标读者的视角读一遍，<br/>看代入感、追读意愿和哪里想跳读。</p>
      <button class="btn sm primary" id="reader-run">开始读者评分</button></div>`;
  } else {
    const row = (label, v, hint = '') => `<div class="score-row"><span class="s-label">${label}</span>
      <span class="score-bar"><i style="width:${(v / 5) * 100}%"></i></span>
      <span class="s-val">${v}</span><span class="tiny muted" style="width:54px">${hint}</span></div>`;
    box.innerHTML = `
      <div class="card" style="padding:12px;margin-bottom:10px">
        <div class="serif" style="font-size:14px;margin-bottom:6px">目标读者反馈</div>
        ${row('代入感', r.immersion ?? 0)}
        ${row('追读意愿', r.continueReading ?? 0)}
        ${row('跳读风险', r.skimRisk ?? 0, '越低越好')}
        ${row('情绪兑现', r.payoff ?? 0)}
        ${r.verdict ? `<div class="small muted" style="margin-top:8px;line-height:1.6">${esc(r.verdict)}</div>` : ''}
        ${r.themeRecall ? `<div class="intro-block" style="margin-top:10px">
          <div class="intro-block-title">读者读到的主题</div>
          <div class="small" style="line-height:1.65">${esc(r.themeRecall)}</div>
          ${r.themeQuestion ? `<div class="tiny muted" style="margin-top:4px">TA 觉得这本书在问：${esc(r.themeQuestion)}</div>` : ''}
        </div>` : ''}
      </div>
      ${list(r.skimAt).length ? `<div class="tiny muted" style="margin:8px 0 4px">最想跳读</div>
        ${list(r.skimAt).map((q) => `<div class="i-quote">${esc(q)}</div>`).join('')}` : ''}
      ${list(r.advice).length ? `<div class="tiny muted" style="margin:10px 0 4px">改法</div>
        ${list(r.advice).map((x) => `<div class="small" style="line-height:1.65">· ${esc(x)}</div>`).join('')}` : ''}
      ${list(r.liked).length ? `<div class="tiny muted" style="margin:10px 0 4px">读者喜欢</div>
        ${list(r.liked).map((x) => `<div class="small" style="line-height:1.65">· ${esc(x)}</div>`).join('')}` : ''}
      <div class="btn-row" style="margin-top:12px">
        <button class="btn sm" id="reader-run">重新评分</button>
      </div>
      <div class="card" style="padding:12px;margin-top:12px">
        <div class="serif" style="font-size:13.5px">外部 AI 检测</div>
        ${S.config?.config?.detector?.url
          ? `<div class="tiny muted" style="margin-top:3px">已配置：${esc(S.config.config.detector.url)}</div>`
          : `<div class="tiny muted" style="margin-top:3px">未配置检测接口（设置 → 高级参数）</div>`}
        ${detectorResults[detKey()] ? `<div class="row wrap" style="margin-top:8px">
          <span class="chip ${detectorResults[detKey()].flagged ? 'bad' : 'ok'}">AI 概率 ${Math.round(detectorResults[detKey()].score * 100)}%</span>
          <span class="tiny muted">阈值 ${Math.round(detectorResults[detKey()].threshold * 100)}%</span>
        </div>` : ''}
        <button class="btn sm" id="reader-detect" style="margin-top:10px">检测本章</button>
        <div class="tiny muted mt">正文会发送到该外部接口；结果只作参考，不自动改写、不阻断定稿。</div>
      </div>`;
  }
  const detectBtn = $('#reader-detect', box);
  if (detectBtn) detectBtn.addEventListener('click', async () => {
    const det = S.config?.config?.detector;
    if (!det?.url) return toast('先在设置里配置外部检测器 URL', 'err');
    const ok = await confirmDialog('发送正文到外部检测器？', `本章正文会发送到：${det.url}。只返回 AI 概率，不会存储正文。`, { okText: '检测' });
    if (!ok) return;
    try {
      const r = await progress.track('外部 AI 检测', () => api.detect(S.project.id, S.n), { detail: '发送正文到检测接口' });
      detectorResults[detKey()] = r;
      renderReader(box);
      toast(`AI 概率 ${Math.round(r.score * 100)}%`);
    } catch (e) { toast(e.message, 'err'); }
  });

  const runBtn = $('#reader-run', box);
  if (runBtn) runBtn.addEventListener('click', async () => {
    try {
      const res = await progress.track('读者视角评分', () => api.reader(S.project.id, S.n), { detail: '按目标读者阅读' });
      S.chapter.readerReview = res.readerReview;
      renderReader(box);
      toast('读者评分已生成');
    } catch (e) { toast(e.message, 'err'); }
  });
}

async function renderStyle(box) {
  box.innerHTML = `<div class="loading-line"></div>`;
  let d;
  try { d = await api.style(S.project.id, S.n); }
  catch (e) { box.innerHTML = `<div class="small" style="color:var(--bad)">${esc(e.message)}</div>`; return; }
  const m = d.metrics || {};
  const p = d.profile;
  const row = (label, value, hint = '') => `<div class="score-row">
    <span class="s-label">${label}</span>
    <span class="small" style="flex:1">${value}</span>
    <span class="tiny muted">${hint}</span>
  </div>`;
  box.innerHTML = `
    ${p ? `<div class="card" style="padding:12px;margin-bottom:10px">
      <div class="row" style="justify-content:space-between">
        <span class="serif" style="font-size:14px">作者文风指纹</span>
        <span class="chip teal tiny">${esc(p.source || '')}</span>
      </div>
      <div class="tiny muted" style="margin-top:4px">平均句长 ${p.avgSentence} · 短句 ${Math.round(p.shortRatio * 100)}% · 对话 ${Math.round(p.dialogueRatio * 100)}% · 逗号/句号 ${p.commaRatio} · 段长 ${p.paragraphAvg}</div>
    </div>` : `<div class="flag-row"><span class="chip warn tiny">文风</span><span>还没有文风指纹。用一章认可的文字建立后，后续生成会按它的句长/对话/节奏约束。</span></div>`}
    <div class="small muted" style="margin:10px 0 6px">本章指标</div>
    ${row('平均句长', m.avgSentence, '字')}
    ${row('句长标准差', m.sentenceSd, '越大越有起伏')}
    ${row('短句比例', `${Math.round((m.shortRatio || 0) * 100)}%`, '≤10 字')}
    ${row('对话占比', `${Math.round((m.dialogueRatio || 0) * 100)}%`, '')}
    ${row('逗号/句号', m.commaRatio, '参考 1.2–1.6')}
    ${row('平均段长', m.paragraphAvg, '字')}
    ${row('AI 腔命中', m.clicheTotal || 0, '处')}
    ${row('直接情绪词', m.emotionTotal || 0, '处')}
    ${d.rhythm?.length ? `<div class="flag-row" style="margin-top:8px"><span class="chip warn tiny">节奏</span><span>${d.rhythm.map(esc).join('；')}</span></div>` : ''}
    ${d.deviations?.length ? `<div class="flag-row" style="margin-top:8px"><span class="chip warn tiny">偏差</span><span>${d.deviations.map(esc).join('；')}</span></div>` : ''}
    ${m.clicheHits?.length ? `<div class="row wrap" style="margin-top:8px">${m.clicheHits.map((h) => `<span class="chip plain tiny">${esc(h.word)}×${h.count}</span>`).join('')}</div>` : ''}
    <div class="btn-row" style="margin-top:12px">
      <button class="btn sm primary" id="style-analyze">用本章建立文风指纹</button>
      <button class="btn sm" id="style-deai">去 AI 化润色</button>
      <button class="btn sm" id="style-refresh">重新分析</button>
    </div>
    <div class="tiny muted mt">指纹只影响后续生成；不会自动改写已写章节。</div>`;
  $('#style-analyze', box).addEventListener('click', async () => {
    try {
      const r = await api.analyzeStyle(S.project.id, { n: S.n });
      S.project.styleProfile = r.profile;
      toast('文风指纹已建立');
      renderStyle(box);
    } catch (e) { toast(e.message, 'err'); }
  });
  $('#style-refresh', box).addEventListener('click', () => renderStyle(box));
  $('#style-deai', box).addEventListener('click', async () => {
    const ok = await confirmDialog('去 AI 化润色？', '只改写命中的段落，保留事实与因果；会生成 deai 版本并降级为草稿。', { okText: '开始' });
    if (!ok) return;
    try {
      const r = await progress.track('去 AI 化润色', () => api.deai(S.project.id, S.n), { detail: '只改写命中段落' });
      if (!r.changed) return toast(r.note || '没有检测到明显 AI 腔');
      await loadChapter(S.n);
      render($('#view'));
      toast(`已改写 ${r.count} 段，已生成新版本`);
    } catch (e) { toast(e.message, 'err'); }
  });
}

async function loadVersions() {
  try { versions = (await api.versions(S.project.id, S.n)).versions || []; }
  catch { versions = []; }
}

async function renderVersions(box) {
  await loadVersions();
  if (!versions.length) {
    box.innerHTML = `<div class="empty" style="padding:26px 8px"><div class="e-icon">卷</div>
      <p>还没有历史版本。<br/>生成、重写、定稿都会自动留档。</p></div>`;
    return;
  }
  const sorted = [...versions].sort((a, b) => a.v - b.v);
  const options = sorted.map((v) => `<option value="${v.v}">v${v.v} · ${esc(v.source)} · ${v.words} 字</option>`).join('');
  const current = S.chapter?.currentVersion || sorted[sorted.length - 1]?.v;
  const prev = sorted.length > 1 ? sorted[sorted.length - 2].v : current;
  box.innerHTML = `
    <div class="card flat" style="padding:10px;margin-bottom:10px">
      <div class="row wrap" style="gap:6px">
        <select class="select" id="ver-a" style="flex:1;min-width:110px">${options}</select>
        <select class="select" id="ver-b" style="flex:1;min-width:110px">${options}</select>
      </div>
      <div class="btn-row mt">
        <button class="btn sm" id="ver-diff">对比</button>
        <button class="btn sm primary" id="ver-ab">盲评两版</button>
        <button class="btn sm ghost" id="ver-commits">提交账本</button>
      </div>
    </div>
    ${sorted.slice().reverse().map((v) => `
    <div class="ctx-block">
      <div class="ctx-head" style="cursor:default">
        <span>v${v.v} · ${esc(v.source)}</span>
        <span class="row" style="gap:6px">
          <span class="num">${v.words} 字</span>
          ${v.v === current ? '<span class="chip ok tiny">当前</span>' : `<button class="btn tiny" data-restore="${v.v}">恢复</button>`}
        </span>
      </div>
      <div style="padding:8px 10px;font-size:11px;color:var(--ink-3);border-top:1px dashed var(--line)">${esc(v.note || '')}<br/>${esc((v.at || '').replace('T', ' ').slice(0, 16))}</div>
    </div>`).join('')}`;
  const aSel = $('#ver-a', box);
  const bSel = $('#ver-b', box);
  if (aSel) aSel.value = String(prev);
  if (bSel) bSel.value = String(current);
  $('#ver-diff', box)?.addEventListener('click', () => openDiff(Number(aSel.value), Number(bSel.value)));
  $('#ver-ab', box)?.addEventListener('click', () => openAb(Number(aSel.value), Number(bSel.value)));
  $('#ver-commits', box)?.addEventListener('click', openCommits);
  $$('[data-restore]', box).forEach((b) => b.addEventListener('click', async () => {
    const ok = await confirmDialog('恢复此版本？', '当前内容会保留为历史版本，不会丢失。');
    if (!ok) return;
    await progress.track('恢复版本', () => api.restore(S.project.id, S.n, Number(b.dataset.restore)));
    await loadChapter(S.n);
    render($('#view'));
    toast('已恢复该版本');
  }));
}

function diffParagraphs(aText = '', bText = '') {
  const A = String(aText).split(/\n+/).map((s) => s.trim()).filter(Boolean).slice(0, 240);
  const B = String(bText).split(/\n+/).map((s) => s.trim()).filter(Boolean).slice(0, 240);
  const n = A.length, m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const rows = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { rows.push({ type: 'eq', a: A[i], b: B[j] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { rows.push({ type: 'del', a: A[i], b: '' }); i++; }
    else { rows.push({ type: 'add', a: '', b: B[j] }); j++; }
  }
  while (i < n) rows.push({ type: 'del', a: A[i++], b: '' });
  while (j < m) rows.push({ type: 'add', a: '', b: B[j++] });
  return rows;
}

function openCommits() {
  openModal(`<h2>提交账本</h2>
    <div class="m-sub">每次定稿并完成记忆登记会生成一个不可变提交；正文改动后，提交会被标记为偏离。</div>
    <div id="commit-body" class="mt"><div class="loading-line"></div></div>
    <div class="modal-foot"><button class="btn ghost" data-close>关闭</button></div>`, {
    wide: true,
    onMount(m) {
      const body = $('#commit-body', m);
      api.commits(S.project.id, S.n).then((r) => {
        const list = r.commits || [];
        if (!list.length) {
          body.innerHTML = '<div class="small muted">还没有提交。定稿并等待记忆登记完成后会出现。</div>';
          return;
        }
        body.innerHTML = `<div class="canon-list">${list.map((c) => `<div class="canon-item">
          <div class="ci-head">
            <span class="chip ${r.sync?.commitStale && r.sync?.commit?.id === c.id ? 'warn' : 'teal'} tiny">${r.sync?.commitStale && r.sync?.commit?.id === c.id ? '当前正文已偏离' : '提交'}</span>
            <span class="ci-title">v${c.version ?? '—'} · ${esc(c.source || '')}</span>
            <span class="tiny muted">${esc((c.at || '').replace('T', ' ').slice(0, 16))}</span>
          </div>
          <div class="small muted">${c.words || 0} 字 · ${c.factsCount || 0} 条事实 · 摘要 hash ${esc((c.summaryHash || '').slice(0, 10))} …</div>
          <div class="tiny" style="font-family:var(--mono);color:var(--ink-3)">正文 ${esc((c.textHash || '').slice(0, 12))}… · 审校 ${esc((c.reviewHash || '').slice(0, 12))}…</div>
          ${c.summary ? `<div class="small mt">${esc(c.summary)}</div>` : ''}
        </div>`).join('')}</div>`;
      }).catch((e) => { body.innerHTML = `<div class="small" style="color:var(--bad)">${esc(e.message)}</div>`; });
    },
  });
}

async function openDiff(aV, bV) {
  if (aV === bV) return toast('请选择两个不同版本', 'err');
  try {
    const [ra, rb] = await Promise.all([
      api.versionText(S.project.id, S.n, aV),
      api.versionText(S.project.id, S.n, bV),
    ]);
    const rows = diffParagraphs(ra.version.text, rb.version.text);
    const added = rows.filter((r) => r.type === 'add').reduce((s, r) => s + r.b.length, 0);
    const removed = rows.filter((r) => r.type === 'del').reduce((s, r) => s + r.a.length, 0);
    openModal(`<h2>版本对比 v${aV} → v${bV}</h2>
      <div class="m-sub">左：v${aV} · 右：v${bV}。新增约 ${added} 字，删除约 ${removed} 字。</div>
      <div class="diff-grid mt">
        ${rows.map((r) => `<div class="diff-cell ${r.type === 'del' || r.type === 'add' ? 'diff-changed' : ''} ${r.type === 'del' ? 'diff-del' : r.type === 'add' ? 'diff-add' : ''}">${esc(r.a || '')}</div><div class="diff-cell ${r.type === 'add' ? 'diff-add' : ''}">${esc(r.b || '')}</div>`).join('')}
      </div>
      <div class="modal-foot"><button class="btn primary" data-close>知道了</button></div>`);
  } catch (e) { toast(e.message, 'err'); }
}

function openAb(aV, bV) {
  if (aV === bV) return toast('请选择两个不同版本', 'err');
  openModal(`<h2>版本盲评 A/B</h2>
    <div class="m-sub">模型不知道两版分别是谁写的，只按主题、声线、可读性打分。</div>
    <div class="card flat mt" style="padding:12px">
      <div class="small">A = v${aV}　B = v${bV}</div>
      <div class="btn-row mt"><button class="btn primary" id="ab-run">开始盲评</button></div>
    </div>
    <div id="ab-body" class="mt"></div>
    <div class="modal-foot"><button class="btn ghost" data-close>关闭</button></div>`, {
    onMount(m) {
      $('#ab-run', m).addEventListener('click', async () => {
        const body = $('#ab-body', m);
        body.innerHTML = '<div class="loading-line"></div>';
        try {
          const r = await progress.track('版本盲评 A/B', () => api.abCompare(S.project.id, S.n, aV, bV), { detail: '盲评主题/声线/可读性' });
          const row = (label, s) => `<tr><td>${label}</td><td>${s.theme ?? '—'}</td><td>${s.voice ?? '—'}</td><td>${s.readability ?? '—'}</td></tr>`;
          body.innerHTML = `<div class="flag-row"><span class="chip ${r.winner === 'tie' ? 'warn' : 'teal'} tiny">${r.winner === 'tie' ? '平局' : `${r.winner} 胜`}</span><span class="small">${esc(r.reason || '')}</span></div>
            <table class="table mt"><thead><tr><th>版本</th><th>主题</th><th>声线</th><th>可读性</th></tr></thead>
            <tbody>${row(`A · v${r.a.v}`, r.scoresA || {})}${row(`B · v${r.b.v}`, r.scoresB || {})}</tbody></table>`;
        } catch (e) { body.innerHTML = `<div class="small" style="color:var(--bad)">${esc(e.message)}</div>`; }
      });
    },
  });
}

// 侧栏审校按钮（动态渲染后绑定）
document.addEventListener('click', async (e) => {
  if (e.target.id === 'aside-review') doReview();
  if (e.target.id === 'aside-repair') repairReview();
});
