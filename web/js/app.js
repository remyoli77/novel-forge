import { api } from './api.js';
import { $, $$, esc, toast, openModal, closeModal, confirmDialog, fmt, statusOf, timeAgo } from './ui.js';
import {
  S, on, emit, bootstrap, parseRoute, loadProject, loadChapter, refreshJobs, refreshProject,
  genreLabel, styleLabels, navigate, createProject, deleteProject, startTrial,
} from './store.js';
import * as concept from './views/concept.js';
import * as intro from './views/intro.js';
import * as outline from './views/outline.js';
import * as write from './views/write.js';
import * as canon from './views/canon.js';
import * as timeline from './views/timeline.js';
import * as materials from './views/materials.js';
import * as evalView from './views/eval.js';
import * as reviewrules from './views/reviewrules.js';
import * as studio from './views/studio.js';
import * as libraryView from './views/library.js';
import * as progress from './progress.js';
import * as sound from './sound.js';
import * as notify from './notify.js';
import { drawThemes } from './themes.js';
import { initAppearance } from './appearance.js';
import { openAppearance } from './appearance-panel.js';
import { initFx } from './fx.js';

const VIEWS = { concept, intro, outline, write, canon, timeline, materials, eval: evalView, reviewrules, studio, library: libraryView };
const NO_PROJECT_VIEWS = new Set(['studio', 'library']);

/* ---------------- 壳层渲染 ---------------- */

function renderNav() {
  $$('.nav-item').forEach((a) => a.classList.toggle('active', a.dataset.view === S.view));
  moveNavIndicator();
}

/**
 * 导航指示器滑动：只改 transform，读一次 offsetTop 后缓存。
 * 用 requestAnimationFrame 合并多次调用，避免布局抖动。
 */
let navIndicatorEl = null;
let navMoveTimer = 0;
function moveNavIndicator() {
  const nav = $('.nav');
  if (!nav) return;
  if (!navIndicatorEl || !nav.contains(navIndicatorEl)) {
    navIndicatorEl = document.createElement('div');
    navIndicatorEl.className = 'nav-indicator';
    nav.prepend(navIndicatorEl);
  }
  const place = () => {
    const el = $('.nav-item.active');
    if (!el || !navIndicatorEl) return;
    navIndicatorEl.style.transform = `translate3d(0, ${el.offsetTop}px, 0)`;
  };
  // 不用 rAF：后台标签页/无头环境会暂停 rAF，导致指示器永不定位。
  // 这里读 offsetTop 会触发一次布局，但只在切换导航时发生（低频）。
  place();
  // 兜底：字体加载或布局变化后再校准一次
  clearTimeout(navMoveTimer);
  navMoveTimer = setTimeout(place, 120);
}

/* ---------------- 链条体检 ---------------- */

/**
 * 拉取链条状态并渲染横幅。
 * 只在项目/章节数据变化后调用，不跟随每次流式输出（避免频繁请求）。
 */
let chainTimer = 0;
let chainDismissed = false;
async function refreshChain({ immediate = false } = {}) {
  if (!S.project) { renderChainBar(null); return; }
  const pid = S.project.id;
  clearTimeout(chainTimer);
  const run = async () => {
    if (!S.project || S.project.id !== pid) { renderChainBar(null); return; }
    let audit;
    try { audit = await api.chain(pid); } catch { return; }
    if (!S.project || S.project.id !== pid) return;
    renderChainBar(audit);
  };
  if (immediate) return run();
  chainTimer = setTimeout(run, 600); // 合并短时间内的多次触发
}

function renderChainBar(audit) {
  const bar = $('#chain-bar');
  if (!bar) return;
  if (!audit || audit.ok || chainDismissed) {
    bar.classList.add('hidden');
    bar.innerHTML = '';
    return;
  }
  const icon = '<span class="cb-icon">!</span>';
  const steps = (audit.breaks || []).map((b, i) => {
    const isNext = i === 0;
    const count = b.counts?.count || b.counts?.chapters?.length || b.counts?.outlines || b.counts?.volumes || '';
    return `<button class="cb-step${isNext ? ' next' : ''}" data-chain-level="${esc(b.level)}" title="${esc(b.detail)}">${esc(b.levelLabel)}${count ? ` ${count}` : ''}${isNext ? ' ← 先修这里' : ''}</button>`;
  }).join('');
  bar.className = 'chain-bar';
  bar.innerHTML = `
    ${icon}
    <div class="cb-text"><b>链条断了 ${audit.breaks.length} 处</b>：${esc(audit.breaks.map((b) => b.levelLabel).join(' → '))}。改完上游要同步下游，否则后面会越写越乱。</div>
    <div class="cb-steps">${steps}</div>
    <button class="cb-close" id="chain-dismiss" title="本次不再提示">×</button>`;
  $('#chain-dismiss')?.addEventListener('click', () => {
    chainDismissed = true;
    bar.classList.add('hidden');
  });
  $$('[data-chain-level]', bar).forEach((btn) => btn.addEventListener('click', () => {
    goFixChain(btn.dataset.chainLevel);
  }));
}

/** 跳转到该关卡对应的修复位置，并高亮目标字段 */
function goFixChain(level) {
  const route = {
    bible: { view: 'concept', anchor: '[data-b="logline"]', tip: '圣经基于旧设定：改完这里，要看下游 60 章大纲是否需要重排' },
    volumes: { view: 'outline', anchor: '#vol-list', tip: '圣经已更新：点「重排分卷并重生成前 3 章」让分卷跟上' },
    outlines: { view: 'outline', anchor: '#vol-list', tip: '分卷变了：这些章的大纲要重新生成，正文会跟着失效' },
    text: { view: 'outline', anchor: '#outline-editor', tip: '大纲改过：正文还是按旧大纲写的，需要重写这一章' },
    memory: { view: 'write', anchor: '#editor', tip: '正文改过：重新定稿会自动重算摘要与事实账本' },
  }[level];
  if (!route) return;
  location.hash = `#${route.view}`;
  // 等视图渲染完再定位
  setTimeout(() => {
    const el = document.querySelector(route.anchor);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('field-alert');
    showChainTip(el, route.tip);
    setTimeout(() => el.classList.remove('field-alert'), 3600);
  }, 260);
}

function showChainTip(el, text) {
  const old = document.querySelector('.chain-tip');
  if (old) old.remove();
  const tip = document.createElement('div');
  tip.className = 'chain-tip';
  tip.textContent = text;
  document.body.appendChild(tip);
  const r = el.getBoundingClientRect();
  // 优先放在目标上方；空间不足时放到下方，避免遮住页面标题
  const spaceAbove = r.top;
  const h = tip.offsetHeight;
  const placeBelow = spaceAbove < h + 24;
  tip.style.left = `${Math.max(12, Math.min(r.left, window.innerWidth - 280))}px`;
  tip.style.top = placeBelow
    ? `${r.top + window.scrollY + 12}px`
    : `${r.top + window.scrollY - h - 8}px`;
  tip.classList.toggle('below', placeBelow);
  setTimeout(() => tip.remove(), 6000);
}

function renderTopbar() {
  const p = S.project;
  $('#project-title').textContent = p?.title || '未命名长篇';
  const chips = [];
  if (S.config?.config?.provider === 'mock') chips.push('<span class="chip warn">Mock 演练</span>');
  if (p) {
    if (p.genre) chips.push(`<span class="chip plain">${esc(genreLabel(p.genre))}</span>`);
    const sl = styleLabels(p.styles || []);
    if (sl.length) chips.push(`<span class="chip plain">${esc(sl.join(' · '))}</span>`);
    chips.push(statusOf(p.status));
    const words = p.stats?.words || 0;
    chips.push(`<span class="chip">${fmt(words)} 字</span>`);
    if (p.stats?.cost) chips.push(`<span class="chip">${(p.stats.cost).toFixed(4)} 元</span>`);
  }
  $('#project-chips').innerHTML = chips.join('');
  const running = S.jobs.filter((j) => ['running', 'queued', 'paused'].includes(j.status));
  const badge = $('#job-badge');
  if (running.length) {
    const next = String(running.length);
    const changed = badge.textContent !== next;
    badge.textContent = next;
    badge.classList.remove('hidden');
    // 只在数字真变化时弹一下，避免每次 renderTopbar 都重播
    if (changed && !badge.classList.contains('pulse')) {
      badge.classList.add('pulse');
      badge.addEventListener('animationend', () => badge.classList.remove('pulse'), { once: true });
    }
  } else badge.classList.add('hidden');
  const soundBtn = $('#btn-sound');
  if (soundBtn) {
    soundBtn.textContent = sound.isEnabled() ? '提示音' : '静音';
    soundBtn.title = sound.isEnabled() ? '提示音已开启，点击关闭' : '提示音已关闭，点击开启';
  }
  const notifyBtn = $('#btn-notify');
  if (notifyBtn) {
    const on = notify.isEnabled() && notify.permission() === 'granted';
    notifyBtn.textContent = on ? '通知' : notify.supported() ? '通知关' : '无通知';
    notifyBtn.title = on ? '桌面通知已开启，点击关闭' : '桌面通知已关闭，点击开启';
  }
}

let lastRenderedView = null;
function renderView() {
  if (!S.ready) return;
  renderNav();
  renderTopbar();
  const root = $('#view');
  const viewChanged = lastRenderedView !== S.view;
  lastRenderedView = S.view;
  const viewClass = { write: 'view write-view', outline: 'view outline-view' }[S.view] || 'view';
  root.className = viewClass;
  if (viewChanged) {
    root.classList.remove('view-enter');
    void root.offsetWidth;
    root.classList.add('view-enter');
  }
  if (!S.project && !NO_PROJECT_VIEWS.has(S.view)) {
    root.innerHTML = `<div class="empty" style="margin-top:12vh">
      <div class="e-icon">卷</div><h3>还没有作品</h3>
      <p>一句话开书，或导入已有作品。</p>
      <div class="btn-row" style="justify-content:center">
        <button class="btn primary" id="empty-studio">对话开书</button>
        <button class="btn" id="empty-trial">先看试用示例</button>
        <button class="btn" id="empty-new">新建长篇</button>
        <button class="btn" id="empty-import">导入作品</button>
      </div>
      <div class="tiny muted" style="margin-top:10px">试用示例不需要 API Key，载入一部完整的示例作品（内置演示数据，不调用模型）。</div></div>`;
    $('#empty-studio')?.addEventListener('click', () => navigate('studio'));
    $('#empty-trial')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true; btn.textContent = '载入示例中…';
      try {
        const r = await startTrial();
        toast(`已载入示例作品《${r.project.title}》，这是第 1 章`, 'ok');
      } catch (err) {
        toast(err.message, 'err');
        btn.disabled = false; btn.textContent = '先看试用示例';
      }
    });
    $('#empty-new').addEventListener('click', openLibrary);
    $('#empty-import').addEventListener('click', openImport);
    return;
  }
  root.innerHTML = '';
  const mod = VIEWS[S.view] || concept;
  mod.render(root);
  $('#btn-primary').onclick = () => (mod.primary ? mod.primary() : toast('此页暂无主动作'));
}

/* ---------------- 任务抽屉 ---------------- */

function renderJobs() {
  S.jobs = [...S.jobs];
  const box = $('#job-list');
  if (!S.jobs.length) {
    box.innerHTML = `<div class="empty" style="padding:40px 12px">
      <div class="e-icon">候</div><p>暂无任务。生成大纲、正文或批量写作时会出现在这里。</p></div>`;
    return;
  }
  const sorted = [...S.jobs].reverse();
  // 记录已渲染过的任务 id，只有新任务才播进场动画（避免每次重绘都重播）
  if (!renderJobs.seen) renderJobs.seen = new Set();
  const seen = renderJobs.seen;
  box.innerHTML = sorted.map((j) => {
    const isNew = !seen.has(j.id);
    seen.add(j.id);
    const done = j.steps.filter((s) => s.status === 'done').length;
    const progress = Math.round((done / j.steps.length) * 100);
    const canPause = ['running', 'queued'].includes(j.status);
    const canResume = ['paused', 'failed', 'interrupted', 'cancelled'].includes(j.status);
    const canCancel = ['running', 'queued', 'paused'].includes(j.status);
    const stepList = j.steps.map((s, i) => `
      <div class="j-step ${s.status}">
        <span class="s-dot"></span>
        <span>${esc(s.label)}</span>
        ${s.status === 'failed' ? `<span class="tiny" style="color:var(--bad)">${esc((s.error || '').slice(0, 60))}</span>` : ''}
      </div>`).join('');
    return `<div class="job ${j.status}${isNew ? ' enter' : ''}" data-job="${j.id}">
      <div class="j-head">
        <div class="j-title">${esc(j.title)}</div>
        ${statusOf(j.status)}
      </div>
      <div class="j-bar"><i style="width:${progress}%"></i></div>
      <div class="j-steps">${stepList}</div>
      <div class="j-foot row wrap">
        ${canPause ? `<button class="btn sm" data-act="pause" data-id="${j.id}">暂停</button>` : ''}
        ${canResume ? `<button class="btn sm primary" data-act="resume" data-id="${j.id}">恢复</button>` : ''}
        ${canCancel ? `<button class="btn sm danger" data-act="cancel" data-id="${j.id}">取消</button>` : ''}
        <span class="tiny muted" style="margin-left:auto">${done}/${j.steps.length} 步 · ${j.tokens || 0} tok · $${(j.cost || 0).toFixed(4)}</span>
      </div>
      ${j.error ? `<div class="j-log">${esc(j.error)}</div>` : ''}
    </div>`;
  }).join('');

  $$('[data-act]', box).forEach((b) => {
    b.addEventListener('click', async () => {
      const id = b.dataset.id;
      try {
        if (b.dataset.act === 'pause') { await api.pauseJob(id); toast('已请求暂停'); }
        if (b.dataset.act === 'resume') {
          await api.resumeJob(id);
          const j = S.jobs.find((x) => x.id === id);
          const n = j?.steps?.find((st) => st.params?.n)?.params?.n;
          if (n && S.streaming && S.streaming.n === n) S.streaming = null;
          toast('已恢复');
          S.activeJobId = id;
        }
        if (b.dataset.act === 'cancel') { await api.cancelJob(id); toast('已取消'); }
        await refreshJobs();
        renderJobs();
        renderTopbar();
      } catch (e) { toast(e.message, 'err'); }
    });
  });
}

function toggleDrawer(force) {
  const d = $('#drawer');
  const open = force ?? !d.classList.contains('open');
  d.classList.toggle('open', open);
  if (open) { renderJobs(); refreshJobs(); }
}

/* ---------------- 项目库 ---------------- */

async function openLibrary() {
  const rows = S.projects.length
    ? S.projects.map((p) => `
      <div class="canon-item" data-open="${p.id}" style="cursor:pointer">
        <div class="ci-head">
          <span class="ci-title">${esc(p.title)}</span>
          ${statusOf(p.bibleReady ? (p.approved ? 'approved' : 'drafted') : 'new')}
          <span class="chip plain">${esc(genreLabel(p.genre))}</span>
          <span class="tiny muted" style="margin-left:auto">定稿 ${p.approved}/${p.chapterCount} 章 · ${timeAgo(p.updatedAt)}</span>
          <button class="btn tiny ghost" data-rename-project="${p.id}" data-current-title="${esc(p.title)}">改名</button>
          <button class="btn tiny ghost" data-del-project="${p.id}" data-del-name="${esc(p.title)}" style="color:var(--bad)">删除</button>
        </div>
        <div class="ci-body muted small">${esc((p.premise || '暂无一句话设定').slice(0, 90))}</div>
      </div>`).join('')
    : `<div class="empty" style="padding:24px"><p>还没有作品</p></div>`;

  openModal(`
    <div class="row" style="justify-content:space-between;align-items:flex-start">
      <div><h2>项目库</h2><div class="m-sub">选择一部作品，或从一句话开始新的长篇。</div></div>
      <div class="btn-row">
        <button class="btn ghost" data-close>关闭</button>
        <button class="btn" id="trial-proj">试用示例</button>
        <button class="btn" id="import-proj">导入</button>
        <button class="btn primary" id="new-proj">新建长篇</button>
      </div>
    </div>
    <div class="canon-list">${rows}</div>
  `, {
    onMount(m) {
      $('#trial-proj', m)?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true; btn.textContent = '载入中…';
        try {
          const r = await startTrial();
          closeModal();
          toast(`已载入示例作品《${r.project.title}》，这是第 1 章`, 'ok');
        } catch (err) {
          toast(err.message, 'err');
          btn.disabled = false; btn.textContent = '试用示例';
        }
      });
      $$('[data-open]', m).forEach((r) => r.addEventListener('click', async () => {
        closeModal();
        await loadProject(r.dataset.open);
        navigate('concept');
        renderView();
      }));
      $$('[data-rename-project]', m).forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        openRenameProject(b.dataset.renameProject, b.dataset.currentTitle || '');
      }));
      $$('[data-del-project]', m).forEach((b) => b.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = b.dataset.delProject;
        const name = b.dataset.delName || '这部作品';
        const ok = await confirmDialog('删除作品？', `《${name}》的全部章节、记忆、任务与版本都会被删除，不可恢复。`, { danger: true, okText: '删除' });
        if (!ok) { openLibrary(); return; }
        try {
          await deleteProject(id);
          toast(`已删除《${name}》`);
          await openLibrary();
          renderView();
        } catch (err) {
          toast(err.message, 'err');
          openLibrary();
        }
      }));

      $('#new-proj', m).addEventListener('click', () => { closeModal(); openNewProject(); });
      $('#import-proj', m).addEventListener('click', () => { closeModal(); openImport(); });
    },
  });
}

function openRenameProject(id, current = '') {
  openModal(`
    <h2>修改书名</h2>
    <div class="m-sub">只改项目名，不会改章节标题或正文。</div>
    <div class="field mt"><label>书名</label><input class="input" id="rename-title" value="${esc(current)}" /></div>
    <div class="modal-foot">
      <button class="btn ghost" data-close>取消</button>
      <button class="btn primary" id="rename-save">保存</button>
    </div>
  `, {
    onMount(m) {
      const input = $('#rename-title', m);
      input.focus();
      input.select();
      $('#rename-save', m).addEventListener('click', async () => {
        const title = input.value.trim();
        if (!title) return toast('书名不能为空', 'err');
        try {
          await api.patchProject(id, { title });
          S.projects = (await api.projects()).projects;
          if (S.project?.id === id) S.project.title = title;
          renderTopbar();
          closeModal();
          await openLibrary();
          toast('书名已更新');
        } catch (e) { toast(e.message, 'err'); }
      });
    },
  });
}

function openNewProject() {
  const genres = S.templates.genres.map((g) => `<button class="genre-card" data-genre="${g.id}">
      <span class="g-top"><span class="g-icon">${g.icon}</span><span class="g-name">${g.label}</span></span>
      <span class="g-tag">${g.tagline}</span></button>`).join('');
  const styles = S.templates.styles.map((s) => `<button class="style-chip" data-style="${s.id}"><span class="s-icon">${s.icon}</span>${s.label}</button>`).join('');

  openModal(`
    <h2>新建长篇</h2>
    <div class="m-sub">按 1→2→3 走：先定基础设定，再抽主题候选，最后确认书名与设定。基础设定会决定候选的题材、文风、视角和平台腔调。</div>
    <div class="card flat" style="padding:12px;margin-bottom:10px">
      <div class="row" style="justify-content:space-between;align-items:center">
        <div class="serif" style="font-weight:600">1. 基础设定（必选）</div>
        <span class="tiny muted" id="np-base-summary"></span>
      </div>
      <div class="field mt"><label>题材（必选）</label><div class="genre-grid" id="np-genres">${genres}</div></div>
      <div class="field"><label>文风（必选，可多选）</label><div class="style-chips" id="np-styles">${styles}</div></div>
      <div class="field"><label>命名风格</label>
        <div class="style-chips" id="np-title-styles">
          <button class="style-chip" type="button" data-title-style="classic">古典克制</button>
          <button class="style-chip on" type="button" data-title-style="hybrid">混合偏短剧</button>
          <button class="style-chip" type="button" data-title-style="shortdrama">短剧爆点</button>
        </div>
        <div class="tiny muted mt">短剧档 10–16 字：一个具体处境 + 一个反差结果，最多一个逗号或冒号，读一遍 3 秒内能复述；古典档 4–12 字；混合档约 2 个短剧名 + 1 个古典名。</div>
      </div>
      <div class="grid-3">
        <div class="field"><label>视角（必选）</label><select class="select" id="np-pov">
          ${S.templates.povs.map((p) => `<option value="${p.id}">${p.label}</option>`).join('')}</select></div>
        <div class="field"><label>发布平台（必选）</label><select class="select" id="np-platform">
          ${S.templates.platforms.map((p) => `<option value="${p.id}">${p.label}</option>`).join('')}</select></div>
        <div class="field"><label>计划章数（必选）</label><input class="input" id="np-chapters" type="number" value="40" min="1" /></div>
      </div>
      <div class="tiny muted">题材/文风/视角/平台/命名风格决定抽题方向；改动后，已抽候选会标记为“旧设定”。计划章数只影响分卷，不影响命名。</div>
    </div>
    <div class="card flat" style="padding:12px;margin-bottom:10px">
      <div class="row" style="justify-content:space-between;align-items:center">
        <div class="serif" style="font-weight:600">2. 抽主题候选</div>
        <span class="tiny muted" id="np-gen-status"></span>
      </div>
      <div class="row wrap mt" style="gap:8px;align-items:center">
        <button class="btn primary" type="button" id="np-theme">AI 抽 3 个主题</button>
        <button class="btn ghost" type="button" id="np-theme-fresh">跳过旧池现想</button>
        <span class="tiny muted">每张卡包含主题句、书名和一句话设定；通常 10–40 秒，超过 100 秒会自动停止等待。</span>
      </div>
    </div>
    <div class="card flat" style="padding:12px">
      <div class="serif" style="font-weight:600">3. 确认书名与一句话设定</div>
      <div class="flag-row" id="np-stale" style="display:none;margin-top:8px">
        <span class="chip warn tiny">旧设定</span>
        <span class="small">基础设定已变，当前候选基于旧设定；建议按新设定重抽。直接创建会保留当前书名/设定。</span>
        <button class="btn tiny primary" type="button" id="np-stale-regen">按新设定重抽</button>
      </div>
      <div class="field mt" id="np-theme-panel" style="display:none">
        <label>主题候选 <span class="tiny muted" id="np-theme-lib"></span></label>
        <div class="grid-3" id="np-theme-cards" style="gap:8px"></div>
        <div class="row wrap mt" style="gap:6px">
          <button class="btn tiny" type="button" id="np-theme-more">换一批</button>
          <button class="btn tiny ghost" type="button" id="np-theme-more-fresh">AI 现想一批</button>
          <button class="btn tiny ghost" type="button" id="np-theme-title">只换书名</button>
          <button class="btn tiny ghost" type="button" id="np-theme-premise">只换设定</button>
          <span class="tiny muted">点候选卡填入；库会记住最近用过的书名/设定，下一批自动避开。</span>
        </div>
      </div>
      <div class="field mt"><label>书名</label>
        <input class="input" id="np-title" placeholder="例如：临街旧铺" />
      </div>
      <div class="field"><label>一句话设定</label>
        <textarea class="textarea" id="np-premise" rows="3" placeholder="一个能典当记忆的当铺，掌柜每晚只做三笔生意。"></textarea>
        <div class="tiny muted" id="np-theme-reason" style="min-height:18px;margin-top:4px"></div>
      </div>
    </div>
    <div class="modal-foot">
      <button class="btn ghost" data-close>取消</button>
      <button class="btn primary" id="np-create">创建并开始构思</button>
    </div>
  `, {
    wide: true,
    dismissible: false,
    escapeClose: false,
    onMount(m) {
      let genre = 'xuanhuan';
      const stylesSel = new Set(['cold']);
      let titleStyle = 'hybrid';
      const TITLE_STYLE_LABEL = { classic: '古典克制', hybrid: '混合偏短剧', shortdrama: '短剧爆点' };
      let candidates = [];
      let candidateMode = 'full';
      let selectedCandidateIdx = -1;
      let selectedTheme = '';
      let candidatesStale = false;
      const recentKey = 'novel.naming.recent';
      const titleEl = $('#np-title', m);
      const premiseEl = $('#np-premise', m);
      const reasonEl = $('#np-theme-reason', m);
      const panel = $('#np-theme-panel', m);
      const cardsEl = $('#np-theme-cards', m);
      const libEl = $('#np-theme-lib', m);
      const staleEl = $('#np-stale', m);
      const baseSummaryEl = $('#np-base-summary', m);
      const genStatusEl = $('#np-gen-status', m);
      const povEl = $('#np-pov', m);
      const platformEl = $('#np-platform', m);
      const readRecent = () => {
        try {
          const list = JSON.parse(localStorage.getItem(recentKey) || '[]');
          return Array.isArray(list) ? list.slice(0, 20) : [];
        } catch { return []; }
      };
      const rememberRecent = (c) => {
        const title = String(c?.title || '').trim();
        if (!title) return;
        const list = readRecent().filter((x) => x.title !== title);
        list.unshift({
          id: c.seedId || '',
          theme: String(c.theme || '').slice(0, 100),
          title,
          premise: String(c.premise || '').slice(0, 100),
        });
        try { localStorage.setItem(recentKey, JSON.stringify(list.slice(0, 20))); } catch {}
      };
      const setReason = (c, extra = '') => {
        if (!reasonEl) return;
        const parts = [];
        if (c?.theme) parts.push(`主题：${c.theme}`);
        if (c?.reason) parts.push(c.reason);
        if (extra) parts.push(extra);
        reasonEl.textContent = parts.join(' ｜ ');
      };
      const updateBaseSummary = () => {
        const pov = S.templates.povs.find((p) => p.id === povEl.value)?.label || povEl.value;
        const platform = S.templates.platforms.find((p) => p.id === platformEl.value)?.label || platformEl.value;
        const stylesText = styleLabels([...stylesSel]).join(' + ') || '未选文风';
        const text = `${genreLabel(genre)} · ${stylesText} · ${pov} · ${platform} · 命名：${TITLE_STYLE_LABEL[titleStyle]}`;
        if (baseSummaryEl) baseSummaryEl.textContent = text;
        if (genStatusEl) {
          genStatusEl.textContent = candidates.length
            ? (candidatesStale ? '候选基于旧设定，建议重抽' : `候选基于：${text}`)
            : `将基于：${text}`;
        }
      };
      const markStale = () => {
        if (candidates.length) {
          candidatesStale = true;
          if (staleEl) staleEl.style.display = '';
        }
        updateBaseSummary();
      };
      const GENRE_LABELS = {
        xuanhuan: '玄幻', xianxia: '仙侠', urban: '都市', scifi: '科幻', suspense: '悬疑',
        mystery: '推理', history: '历史', palace: '宫斗', farming: '种田', infinite: '无限流',
        cthulhu: '克苏鲁', romance: '言情',
      };
      const renderCards = (r, mode) => {
        candidates = Array.isArray(r.candidates) ? r.candidates : [];
        candidateMode = mode;
        if (!candidates.length) return;
        candidatesStale = false;
        if (staleEl) staleEl.style.display = 'none';
        updateBaseSummary();
        cardsEl.innerHTML = candidates.map((c, i) => {
          const genreId = c.genre || (c.gene?.affinity?.genres || [])[0] || '';
          const genreLabel = GENRE_LABELS[genreId] || (genreId && !/^[a-z]+$/.test(genreId) ? genreId : '');
          return `
          <div class="card flat" data-np-cand="${i}" role="button" tabindex="0"
            style="text-align:left;padding:10px;border:1px solid ${i === 0 ? 'var(--accent)' : 'var(--line)'};background:transparent;cursor:pointer;position:relative">
            <div class="row" style="justify-content:space-between;align-items:flex-start;gap:6px">
              <div class="tiny muted">${mode === 'full' ? esc(c.theme || '') : mode === 'title' ? '新书名' : '新设定'}</div>
              ${mode === 'full' ? `<button class="btn tiny ghost" type="button" data-np-reject="${i}" title="从卡池删除并降权这类风格" style="padding:1px 6px;font-size:11px;flex-shrink:0">× 不合适</button>` : ''}
            </div>
            <div style="font-weight:600;margin-top:3px">${esc(c.title || '')}</div>
            ${mode !== 'title' ? `<div class="tiny muted mt">${esc(c.premise || '')}</div>` : ''}
            ${c.reason ? `<div class="tiny muted mt">${esc(String(c.reason).slice(0, 60))}</div>` : ''}
            <div class="row wrap mt" style="gap:4px">${genreLabel ? `<span class="chip tiny" style="border-color:var(--accent);color:var(--accent)">${esc(genreLabel)}</span>` : ''}${(c.tags || []).map((t) => `<span class="chip tiny">${esc(t)}</span>`).join('')}</div>
          </div>`;
        }).join('');
        panel.style.display = '';
        const themes = r.library?.themes || {};
        libEl.textContent = `碎片 ${r.library?.total ?? '—'}/${r.library?.max ?? 500} · 主题池 ${themes.total ?? 0}（未用 ${themes.fresh ?? 0}） · ${r.fallback ? '本地兜底' : (r.fromPool ? '主题池抽取' : '碎片组合')}`;
        $$('[data-np-cand]', cardsEl).forEach((el) => el.addEventListener('click', (e) => {
          if (e.target.closest('[data-np-reject]')) return;
          applyCandidate(Number(el.dataset.npCand));
        }));
        $$('[data-np-reject]', cardsEl).forEach((btn) => btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const idx = Number(btn.dataset.npReject);
          const c = candidates[idx];
          if (!c) return;
          btn.disabled = true;
          try {
            await api.namingThemeFeedback({
              action: 'reject',
              id: c.id || '',
              seedIds: [...(c.seedIds || []), c.seedId].filter(Boolean),
            });
            const cardEl = btn.closest('[data-np-cand]');
            if (cardEl) cardEl.remove();
            candidates[idx] = null;
            toast(`已从卡池淘汰「${c.title || '该候选'}」并降权同类风格`, 'ok');
          } catch (err) {
            btn.disabled = false;
            toast(err.message, 'err');
          }
        }));
      };
      const applyCandidate = (idx) => {
        const c = candidates[idx];
        if (!c) return;
        selectedCandidateIdx = idx;
        if (candidateMode === 'full') {
          titleEl.value = c.title || '';
          premiseEl.value = c.premise || '';
          selectedTheme = c.theme || '';
        } else if (candidateMode === 'title') {
          titleEl.value = c.title || '';
        } else {
          premiseEl.value = c.premise || '';
        }
        setReason(c);
        rememberRecent(c);
        $$('[data-np-cand]', cardsEl).forEach((el) => {
          el.style.borderColor = Number(el.dataset.npCand) === idx ? 'var(--accent)' : 'var(--line)';
        });
      };
      const legacyFallback = async (err) => {
        const theme = drawThemes({ count: 1, platform: $('#np-platform', m).value, genre })[0];
        if (!theme) throw err;
        try {
          const r = await api.themeInstant({
            theme: theme.theme, genre, platform: $('#np-platform', m).value,
            themeGenre: theme.genre || '', tags: theme.tags || [], titleStyle,
          });
          titleEl.value = r.title;
          premiseEl.value = r.premise;
          setReason({ theme: theme.theme, reason: r.reason }, r.warning ? `⚠ ${r.warning}` : '');
        } catch {
          titleEl.value = theme.title;
          premiseEl.value = theme.premise;
          setReason({ theme: theme.theme, reason: 'AI 起名失败，已用本地主题兜底' });
        }
      };
      const drawNaming = async (mode = 'full', { skipPool = false } = {}) => {
        const btn = $('#np-theme', m);
        const freshBtn = $('#np-theme-fresh', m);
        const oldText = btn.textContent;
        if (candidatesStale && mode !== 'full') return toast('基础设定已变，请先按新设定重抽，再只换书名/设定', 'err');
        if (mode === 'title' && !premiseEl.value.trim()) return toast('先有一句话设定，再只换书名', 'err');
        if (mode === 'premise' && !titleEl.value.trim()) return toast('先有书名，再只换设定', 'err');
        btn.disabled = true;
        if (freshBtn) freshBtn.disabled = true;
        const startedAt = Date.now();
        const busyLabel = skipPool ? 'AI 现想中' : (mode === 'full' ? 'AI 抽题中' : '生成候选中');
        btn.textContent = `${busyLabel}…`;
        const tick = setInterval(() => {
          if (!btn.isConnected) return;
          btn.textContent = `${busyLabel}… ${Math.round((Date.now() - startedAt) / 1000)}s`;
        }, 500);
        const ctl = new AbortController();
        let abortTimer = null;
        try {
          abortTimer = setTimeout(() => ctl.abort(), 100000);
          const r = await api.namingInstant({
            genre,
            platform: platformEl.value,
            pov: povEl.value,
            style: [...stylesSel],
            titleStyle,
            count: 3,
            mode,
            skipPool,
            current: {
              theme: selectedTheme || '',
              title: titleEl.value.trim(),
              premise: premiseEl.value.trim(),
            },
            recent: readRecent(),
          }, { signal: ctl.signal });
          if (r.hardError) {
            toast(r.warning || '抽题失败：没有生成可用主题卡', 'err');
            return;
          }
          if (!r.candidates?.length) throw new Error(r.warning || '没有生成可用候选');
          renderCards(r, mode);
          if (mode === 'full') applyCandidate(0);
          toast(r.warning || (mode === 'full' ? `已抽到 ${r.candidates.length} 个候选` : (mode === 'title' ? '已生成书名候选' : '已生成设定候选')), r.warning ? 'err' : '');
        } catch (e) {
          const timedOut = e?.name === 'AbortError' || e?.budgetExceeded
            || /超过总等待预算|停止等待|超时/.test(String(e?.message || ''));
          if (timedOut) {
            toast('等待超过 100 秒，已停止等待。主题池可能已生成部分卡片，可以再点一次，或在模型设置里换一个更快的起名模型。', 'err');
            return;
          }
          if (mode === 'full') {
            try {
              await legacyFallback(e);
              toast('AI 多候选失败，已退回单主题兜底', 'err');
            } catch (e2) { toast(e2.message || e.message, 'err'); }
          } else {
            toast(e.message, 'err');
          }
        } finally {
          clearInterval(tick);
          clearTimeout(abortTimer);
          btn.disabled = false;
          if (freshBtn) freshBtn.disabled = false;
          btn.textContent = oldText;
        }
      };
      const sync = () => {
        $$('[data-genre]', m).forEach((b) => b.classList.toggle('on', b.dataset.genre === genre));
        $$('[data-style]', m).forEach((b) => b.classList.toggle('on', stylesSel.has(b.dataset.style)));
        $$('[data-title-style]', m).forEach((b) => b.classList.toggle('on', b.dataset.titleStyle === titleStyle));
      };
      $$('[data-genre]', m).forEach((b) => b.addEventListener('click', () => {
        genre = b.dataset.genre; sync(); markStale();
      }));
      $$('[data-style]', m).forEach((b) => b.addEventListener('click', () => {
        const id = b.dataset.style;
        if (stylesSel.has(id)) stylesSel.delete(id); else stylesSel.add(id);
        if (!stylesSel.size) stylesSel.add(id);
        sync(); markStale();
      }));
      $$('[data-title-style]', m).forEach((b) => b.addEventListener('click', () => {
        titleStyle = b.dataset.titleStyle;
        sync(); markStale();
      }));
      povEl.addEventListener('change', markStale);
      platformEl.addEventListener('change', markStale);
      const demoteSkipped = () => {
        if (candidateMode !== 'full' || !candidates.length) return;
        const skipped = candidates.filter((c) => c && c.id);
        if (!skipped.length) return;
        const ids = skipped.map((c) => c.id);
        const seedIds = skipped.flatMap((c) => [...(c.seedIds || []), c.seedId].filter(Boolean));
        api.namingThemeFeedback({ action: 'skip', ids, seedIds }).catch(() => {});
      };
      $('#np-theme', m).addEventListener('click', () => drawNaming('full'));
      $('#np-theme-fresh', m)?.addEventListener('click', () => { demoteSkipped(); drawNaming('full', { skipPool: true }); });
      $('#np-theme-more', m).addEventListener('click', () => { demoteSkipped(); drawNaming('full'); });
      $('#np-theme-more-fresh', m)?.addEventListener('click', () => { demoteSkipped(); drawNaming('full', { skipPool: true }); });
      $('#np-theme-title', m).addEventListener('click', () => drawNaming('title'));
      $('#np-theme-premise', m).addEventListener('click', () => drawNaming('premise'));
      $('#np-stale-regen', m).addEventListener('click', () => drawNaming('full'));
      sync();
      updateBaseSummary();
      $('#np-create', m).addEventListener('click', async () => {
        const premise = $('#np-premise', m).value.trim();
        const title = $('#np-title', m).value.trim() || '未命名长篇';
        if (!premise) return toast('请先写一句话设定', 'err');
        if (candidatesStale) {
          const ok = await confirmDialog(
            '基础设定已变',
            '当前书名/设定是基于旧题材、文风、视角或平台生成的。继续创建会保留当前内容，但可能和基础设定不一致。',
            { okText: '仍然创建' },
          );
          if (!ok) return;
        }
        rememberRecent({ title, premise });
        try {
          const pickedCand = selectedCandidateIdx >= 0 ? candidates[selectedCandidateIdx] : null;
          const p = await createProject({
            title, premise, genre, styles: [...stylesSel],
            pov: $('#np-pov', m).value, platform: $('#np-platform', m).value,
            namingStyle: titleStyle,
            lengthPlan: { targetChapters: Number($('#np-chapters', m).value) || 40, wordsPerChapter: 2400, volumes: 4 },
          });
          // 正反馈闭环：把最终采用（含润色后）的好书名与来源基因反馈给卡池
          api.namingAdopt({
            title, premise, genre, platform: $('#np-platform', m).value,
            themeId: pickedCand?.id || '',
            seedIds: pickedCand ? [...(pickedCand.seedIds || []), pickedCand.seedId].filter(Boolean) : [],
          }).catch(() => {});
          closeModal();
          S.n = 1;
          navigate('concept');
          renderView();
          toast('作品已创建');
        } catch (e) { toast(e.message, 'err'); }
      });
    },
  });
}

/* ---------------- 导入 / 迁移 ---------------- */

async function readFileText(file, { json = false } = {}) {
  const buf = await file.arrayBuffer();
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buf).replace(/^\uFEFF/, '');
  if (json) return utf8;
  const bad = (utf8.match(/\uFFFD/g) || []).length;
  // 中文小说常见 GBK/GB18030 编码：乱码比例高时回退解码
  if (bad > Math.max(2, utf8.length * 0.002)) {
    try { return new TextDecoder('gb18030').decode(buf); } catch {}
  }
  return utf8;
}

async function openImport() {
  const genres = S.templates.genres.map((g) => `<option value="${g.id}">${g.label}</option>`).join('');
  openModal(`
    <h2>导入作品</h2>
    <div class="m-sub">已有正文可以一键变成项目：自动切章、自动建人物卡与摘要；项目包用于整机迁移。</div>
    <div class="tabs">
      <button class="tab on" data-itab="text">正文导入（txt / md）</button>
      <button class="tab" data-itab="migrate">项目包迁移</button>
    </div>

    <div id="imp-text">
      <div class="card flat center" id="drop-zone" style="cursor:pointer;padding:24px 16px">
        <div class="serif" style="font-size:15px">把 .txt / .md 文件拖到这里</div>
        <div class="small muted mt">或点击选择文件，可一次选多个，每个文件生成一部作品</div>
        <input type="file" id="imp-files" accept=".txt,.md,text/plain,text/markdown" multiple class="hidden" />
      </div>
      <div class="mt" id="imp-list"></div>
      <div class="grid-2 mt">
        <div class="field"><label>题材（可之后再改）</label><select class="select" id="imp-genre">${genres}</select></div>
        <div class="field"><label>导入后</label>
          <label class="small" style="display:flex;gap:6px;align-items:center;height:34px">
            <input type="checkbox" id="imp-memory" checked /> 自动建立人物卡、摘要与时间线（后台任务）
          </label>
        </div>
      </div>
      <div class="small muted mt">章节识别：优先识别「第X章 / Chapter N」；识别不到时按约 3000 字自动切分。</div>
      <div class="modal-foot">
        <button class="btn ghost" data-close>取消</button>
        <button class="btn primary" id="imp-start">开始导入</button>
      </div>
    </div>

    <div id="imp-migrate" class="hidden">
      <div class="card flat center" style="padding:24px 16px;cursor:pointer" id="mig-drop">
        <div class="serif" style="font-size:15px">选择 .json 项目包 / 迁移包</div>
        <div class="small muted mt">支持单项目包与含多项目的迁移包。</div>
        <input type="file" id="mig-files" accept=".json,application/json" multiple class="hidden" />
      </div>
      <div class="mt" id="mig-list"></div>
      <div class="btn-row mt">
        <a class="btn" href="${api.exportAllUrl()}" download>导出全部项目（迁移包）</a>
        <span class="small muted">导出后在另一台机器用左侧选择文件导入即可。</span>
      </div>
      <div class="modal-foot">
        <button class="btn ghost" data-close>关闭</button>
        <button class="btn primary" id="mig-start">导入项目包</button>
      </div>
    </div>
  `, {
    onMount(m) {
      let textFiles = [];
      let jsonFiles = [];

      const setTab = (k) => {
        $$('[data-itab]', m).forEach((b) => b.classList.toggle('on', b.dataset.itab === k));
        $('#imp-text', m).classList.toggle('hidden', k !== 'text');
        $('#imp-migrate', m).classList.toggle('hidden', k !== 'migrate');
      };
      $$('[data-itab]', m).forEach((b) => b.addEventListener('click', () => setTab(b.dataset.itab)));

      const zone = $('#drop-zone', m);
      const input = $('#imp-files', m);
      zone.addEventListener('click', () => input.click());
      zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.style.borderColor = 'var(--accent)'; });
      zone.addEventListener('dragleave', () => { zone.style.borderColor = ''; });
      zone.addEventListener('drop', async (e) => {
        e.preventDefault();
        zone.style.borderColor = '';
        await addFiles([...e.dataTransfer.files]);
      });
      input.addEventListener('change', async () => {
        await addFiles([...input.files]);
        input.value = '';
      });

      async function addFiles(list) {
        const accept = list.filter((f) => /\.(txt|md|markdown)$/i.test(f.name));
        if (!accept.length) return toast('请选择 .txt 或 .md 文件', 'err');
        for (const f of accept) {
          const content = await readFileText(f);
          let preview = { chapters: [], detected: 'empty' };
          try { preview = await api.importPreview({ filename: f.name, content }); } catch {}
          textFiles.push({ file: f, content, preview });
        }
        renderList();
      }

      function renderList() {
        const box = $('#imp-list', m);
        if (!textFiles.length) { box.innerHTML = ''; return; }
        box.innerHTML = textFiles.map((f, i) => `
          <div class="canon-item" style="margin-bottom:7px">
            <div class="ci-head">
              <span class="ci-title">${esc(f.preview.title || f.file.name)}</span>
              <span class="chip plain tiny">${f.preview.chapters.length} 章</span>
              <span class="chip ${f.preview.detected === 'heading' ? 'ok' : 'warn'} tiny">${f.preview.detected === 'heading' ? '已识别章节' : '自动切分'}</span>
              <span class="tiny muted" style="margin-left:auto">${fmt(f.preview.totalChars)} 字</span>
              <button class="btn tiny ghost" data-rm="${i}">移除</button>
            </div>
          </div>`).join('');
        $$('[data-rm]', box).forEach((b) => b.addEventListener('click', () => {
          textFiles.splice(Number(b.dataset.rm), 1);
          renderList();
        }));
      }

      $('#imp-start', m).addEventListener('click', async () => {
        if (!textFiles.length) return toast('先选择文件', 'err');
        const genre = $('#imp-genre', m).value;
        const autoMemory = $('#imp-memory', m).checked;
        const btn = $('#imp-start', m);
        btn.disabled = true;
        let last = null;
        let jobCount = 0;
        for (const f of textFiles) {
          btn.textContent = `导入中… ${f.file.name}`;
          try {
            const r = await progress.track(`导入《${f.preview.title || f.file.name}》`, () => api.importText({
              filename: f.file.name, title: f.preview.title, content: f.content,
              genre, autoMemory,
            }), { detail: `${textFiles.indexOf(f) + 1}/${textFiles.length} · 解析章节并建项目` });
            last = r.project;
            jobCount += r.jobs?.length || (r.job ? 1 : 0);
            if (r.jobs?.length) {
              const lastJob = r.jobs[r.jobs.length - 1];
              progress.begin('导入后建立记忆', {
                jobId: lastJob.id,
                detail: `${r.jobs.length} 个后台任务排队`,
                onCancel: () => api.cancelJob(lastJob.id),
              });
            }
          } catch (e) {
            toast(`${f.file.name} 导入失败：${e.message}`, 'err');
          }
        }
        btn.disabled = false;
        S.projects = (await api.projects()).projects;
        if (last) await loadProject(last.id);
        closeModal();
        renderView();
        if (jobCount) { emit('open-drawer'); toast(`导入完成，正在后台建立记忆（${jobCount} 个任务）`); }
        else toast('导入完成');
      });

      const migZone = $('#mig-drop', m);
      const migInput = $('#mig-files', m);
      migZone.addEventListener('click', () => migInput.click());
      migInput.addEventListener('change', async () => {
        for (const f of [...migInput.files]) {
          try {
            const data = JSON.parse(await readFileText(f, { json: true }));
            jsonFiles.push({ name: f.name, data });
          } catch { toast(`${f.name} 不是有效 JSON`, 'err'); }
        }
        migInput.value = '';
        $('#mig-list', m).innerHTML = jsonFiles.map((f) => `
          <div class="canon-item" style="margin-bottom:7px">
            <div class="ci-head">
              <span class="ci-title">${esc(f.name)}</span>
              <span class="chip plain tiny">${f.data.format === 'novel-forge-archive' ? `${f.data.projects?.length || 0} 个项目` : '单项目包'}</span>
            </div>
          </div>`).join('');
      });

      $('#mig-start', m).addEventListener('click', async () => {
        if (!jsonFiles.length) return toast('先选择项目包', 'err');
        let last = null;
        let total = 0;
        for (const f of jsonFiles) {
          try {
            if (f.data.format === 'novel-forge-archive') {
              const r = await progress.track(`导入迁移包 ${f.name}`, () => api.importArchive({ archive: f.data }), { detail: '逐个恢复项目' });
              total += r.projects.length;
              last = r.projects[r.projects.length - 1] || last;
            } else if (f.data.format === 'novel-forge-bundle') {
              const r = await progress.track(`导入项目包 ${f.name}`, () => api.importBundle({ bundle: f.data }), { detail: '恢复项目与记忆' });
              total++;
              last = r.project;
            } else {
              throw new Error('未知格式');
            }
          } catch (e) { toast(`${f.name}：${e.message}`, 'err'); }
        }
        S.projects = (await api.projects()).projects;
        if (last) await loadProject(last.id);
        closeModal();
        renderView();
        toast(`已导入 ${total} 个项目`);
      });
    },
  });
}

/* ---------------- 配置 ---------------- */

async function openConfig() {
  const cfg = await api.models();
  const c = cfg.current;
  const presets = cfg.presets || [];
  const roles = cfg.roles || [];
  const TIERS = [['auto', '自动'], ['low', '低档'], ['medium', '中档'], ['high', '高档'], ['max', '最高档']];
  const tierLabel = (id) => (TIERS.find((t) => t[0] === id) || TIERS[0])[1];
  let modelList = [...(c.modelList || [])];
  let activePresetId = (presets.find((p) => p.baseUrl === c.baseUrl) || {}).id || null;
  let activeHeaders = { ...(c.headers || {}) };
  const headerText = (h) => (h && Object.keys(h).length ? `额外请求头：${Object.keys(h).join('、')}` : '无额外请求头');
  const ap = c.authorProfile || {};
  const apPovs = S.templates?.povs || [];
  const apTenses = S.templates?.tenses || [];
  const apPlatforms = S.templates?.platforms || [];
  const fallbackConn = {
    id: 'conn_default', name: '默认接入', provider: c.provider, baseUrl: c.baseUrl,
    headers: c.headers || {}, modelList: c.modelList || [], models: c.models || {},
    defaultModel: c.defaultModel || '', fallbackMode: c.fallbackMode || 'off',
    fallbackRole: c.fallbackRole || 'writer', fallbackModel: c.fallbackModel || '',
    writerBMode: c.writerBMode || 'off', writerBRole: c.writerBRole || 'critic',
    writerB: c.writerB || '', pricing: c.pricing || {}, hasKey: !!cfg.hasKey,
  };
  const connSeed = (Array.isArray(cfg.connections) && cfg.connections.length)
    ? cfg.connections
    : (Array.isArray(c.connections) && c.connections.length ? c.connections : [fallbackConn]);
  let connections = connSeed.map((x) => JSON.parse(JSON.stringify(x)));
  let activeId = c.activeConnectionId || connections[0]?.id || 'conn_default';
  if (!connections.some((x) => x.id === activeId)) activeId = connections[0]?.id || 'conn_default';
  const activeConn = () => connections.find((x) => x.id === activeId) || connections[0];

  const presetFor = (conn = activeConn()) => presets.find((x) => x.baseUrl === conn?.baseUrl)
    || presets.find((x) => x.id === activePresetId);
  // 平台目录优先；内置预设补免费标记/价格（远端没有这些字段时）
  const modelMetaOf = (conn, id) => {
    const remote = (conn?.modelCatalog || []).find((x) => x.id === id) || {};
    const preset = (presetFor(conn)?.models || []).find((x) => x.id === id) || {};
    return { ...preset, ...remote };
  };
  const isFreeModel = (conn, id) => {
    const meta = modelMetaOf(conn, id);
    if (meta.free === true) return true;
    const pin = meta?.pricing?.inputPerM;
    const pout = meta?.pricing?.outputPerM;
    if (pin === 0 && pout === 0) return true;
    return /\bfree\b/i.test(String(id)) || /免费/.test(String(meta.label || ''));
  };
  // 只列当前接入的模型；若用户勾选过，只返回勾选项
  const catalogFor = (conn = activeConn()) => {
    const set = new Map();
    const p = presetFor(conn);
    if (p) for (const m of p.models) set.set(m.id, m.label || m.id);
    for (const m of (conn?.modelCatalog || [])) if (m?.id) set.set(m.id, m.label || m.id);
    for (const m of modelList) if (m?.id) set.set(m.id, m.label || m.id);
    for (const id of Object.values(conn?.models || {})) if (id) set.set(id, set.get(id) || id);
    return [...set.entries()];
  };
  const known = () => {
    const conn = activeConn();
    const enabled = Array.isArray(conn?.enabledModels) ? new Set(conn.enabledModels) : null;
    return catalogFor(conn).filter(([id]) => !enabled || enabled.has(id));
  };
  let currentDefault = c.defaultModel || c.models?.writer || '';
  const fallbackMode = c.fallbackMode || (c.fallbackModel ? 'custom' : 'off');
  const writerBMode = c.writerBMode || (c.writerB ? 'custom' : 'off');
  const roleLabel = (id) => (roles.find((r) => r.id === id) || {}).label || id;
  const freeSuffix = (conn, id) => (isFreeModel(conn, id) ? '（免费）' : '');
  const modelOptions = (selected = '', { follow = false } = {}) => {
    const list = known();
    if (selected && !list.some(([id]) => id === selected)) list.push([selected, selected]);
    return `${follow ? `<option value="">跟随默认（${esc(currentDefault || '—')}）</option>` : ''}`
      + list.map(([id, label]) => `<option value="${esc(id)}" ${selected === id ? 'selected' : ''}>${esc(label + freeSuffix(activeConn(), id))}</option>`).join('');
  };
  const parseRef = (value) => {
    const s = String(value || '').trim();
    const i = s.indexOf('::');
    return i > 0 ? { connectionId: s.slice(0, i), model: s.slice(i + 2) } : { connectionId: '', model: s };
  };
  const connById = (id) => connections.find((x) => x.id === id) || null;
  // 只把“指向其他接入”的 ref 视为跨接入分配；同接入交给上面的角色下拉
  const crossRefsState = {};
  for (const r of roles) {
    const p = parseRef(c.modelRefs?.[r.id]);
    if (p.connectionId && p.connectionId !== activeId && connById(p.connectionId)) {
      crossRefsState[r.id] = { connectionId: p.connectionId, model: p.model };
    }
  }
  const crossModelOptions = (connectionId, selected = '') => {
    const conn = connById(connectionId);
    if (!conn) return '<option value="">先选接入</option>';
    const enabled = Array.isArray(conn.enabledModels) ? new Set(conn.enabledModels) : null;
    const list = catalogFor(conn).filter(([id]) => !enabled || enabled.has(id));
    if (selected && !list.some(([id]) => id === selected)) list.push([selected, selected]);
    return list.map(([id, label]) => `<option value="${esc(id)}" ${selected === id ? 'selected' : ''}>${esc(label + freeSuffix(conn, id))}</option>`).join('')
      || '<option value="">该接入没有可用模型</option>';
  };

  openModal(`
    <h2>模型与成本</h2>
    <div class="m-sub">常用模型一键套用；每个角色单独选模型；Mock 模式无需 Key 即可演练。</div>

    <div class="card mb" style="padding:14px">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:10px">
        <div>
          <strong class="serif">模型接入</strong>
          <div class="tiny muted" style="margin-top:2px">每个接入独立保存接口地址、Key、可用模型与角色分配；切换后整套角色模型跟着切换。</div>
        </div>
        <span class="tiny muted" id="cfg-conn-active"></span>
      </div>
      <div class="tiny muted hidden" id="cfg-conn-compat" style="margin-top:4px"></div>
      <div class="style-chips mt" id="cfg-conn-list"></div>
      <div class="row mt">
        <input class="input" id="cfg-conn-name" value="${esc(activeConn()?.name || '')}" placeholder="接入名称，例如 OpenCode Go" />
        <button class="btn tiny ghost" type="button" id="cfg-conn-del">删除当前接入</button>
      </div>
    </div>

    <div class="row mb" style="gap:18px">
      <label class="small" style="display:flex;gap:6px;align-items:center">
        <input type="radio" name="cfg-prov" value="mock" ${c.provider === 'mock' ? 'checked' : ''} /> Mock 演练（不需要 Key）
      </label>
      <label class="small" style="display:flex;gap:6px;align-items:center">
        <input type="radio" name="cfg-prov" value="openai" ${c.provider !== 'mock' ? 'checked' : ''} /> 真实接口（OpenAI 兼容）
      </label>
    </div>

    <div class="field mb"><label>服务商预设</label>
      <div class="style-chips" id="preset-chips">
        ${presets.map((p) => `<button class="style-chip" data-preset="${p.id}">${esc(p.label)}</button>`).join('')}
      </div>
    </div>

    <div class="grid-2 mb">
      <div class="field"><label>接口地址（OpenAI 兼容）</label>
        <input class="input" id="cfg-base" value="${esc(c.baseUrl || '')}" /></div>
      <div class="field"><label>API Key ${S.config.hasKey ? '（已保存，留空不修改）' : ''}</label>
        <input class="input" id="cfg-key" type="password" placeholder="sk-..." /></div>
    </div>
    <div class="row mb" style="gap:10px">
      <span class="tiny muted" id="cfg-headers-hint">${esc(headerText(activeHeaders))}</span>
      <button class="btn tiny ghost" id="cfg-clear-headers">清空额外请求头</button>
    </div>

    <div class="card mb" style="padding:14px">
      <div class="row" style="justify-content:space-between;gap:10px;align-items:flex-start">
        <div>
          <strong class="serif">可用模型</strong>
          <div class="tiny muted" style="margin-top:2px">角色下拉只显示勾选的模型；没勾选过则使用平台内置清单。带「免费」标记的不计费；带 $ 的是平台标价（每百万 token），套餐内按套餐额度结算。</div>
        </div>
        <div class="row" style="gap:6px;align-items:center">
          <span class="tiny muted" id="cfg-model-count"></span>
          <button class="btn sm" type="button" id="cfg-fetch-models">拉取该平台全部模型</button>
        </div>
      </div>
      <div class="style-chips mt" id="model-chips">
        ${known().map(([id, label]) => `<span class="chip plain">${esc(label)}</span>`).join('')}
      </div>
      <div class="row mt">
        <input class="input" id="cfg-custom" placeholder="自定义模型 id，例如 gpt-6.1-sol" />
        <button class="btn" id="cfg-add-model">添加</button>
      </div>
      <div id="cfg-model-catalog" class="hidden" style="margin-top:10px;border-top:1px dashed var(--line);padding-top:10px">
        <div class="row" style="gap:6px">
          <input class="input" id="cfg-model-filter" placeholder="筛选模型名或 id…" />
          <label class="small" style="display:flex;gap:4px;align-items:center;white-space:nowrap">
            <input type="checkbox" id="cfg-model-free-only" /> 只看免费
          </label>
          <button class="btn tiny" type="button" data-model-all>全选</button>
          <button class="btn tiny ghost" type="button" data-model-none>清空</button>
        </div>
        <div class="col" id="cfg-model-checks" style="max-height:240px;overflow:auto;gap:4px;margin-top:8px"></div>
        <div class="row mt" style="gap:8px;align-items:center">
          <button class="btn sm primary" type="button" id="cfg-model-apply">应用勾选</button>
          <span class="tiny muted" id="cfg-model-hint"></span>
        </div>
      </div>
    </div>

    <div class="card mb" style="padding:14px">
      <div class="row" style="justify-content:space-between">
        <strong class="serif">角色分配</strong>
        <label class="small" style="display:flex;align-items:center;gap:6px">
          <input type="checkbox" id="cfg-dual" ${c.dualReview !== false ? 'checked' : ''} />
          双审校（主审 + 对抗审）
        </label>
        <label class="small" style="display:flex;align-items:center;gap:6px">
          <input type="checkbox" id="cfg-third" ${c.thirdVote !== false ? 'checked' : ''} />
          分歧时第三票
        </label>
      </div>
      <div class="grid-2 mt">
        <div class="field"><label>第三票触发：维度分差 ≥</label>
          <input class="input" id="cfg-third-dim" type="number" step="0.1" value="${c.thirdVoteDimThreshold ?? 1}" /></div>
        <div class="field"><label>第三票触发：综合分差 ≥</label>
          <input class="input" id="cfg-third-total" type="number" step="0.1" value="${c.thirdVoteThreshold ?? 0.8}" /></div>
      </div>
      <div class="tiny muted" style="margin-top:4px">只有双审在维度或综合分上分歧超阈值时才加第三票；只复核争议维度，不整章重审。</div>
      <div class="grid-2 mt">
        <div class="field"><label>默认模型（未单独配置的角色都用它）</label>
          <select class="select" id="cfg-default-model">${modelOptions(currentDefault)}</select></div>
        <div class="tiny muted" style="align-self:end;padding-bottom:6px">角色下拉选「跟随默认」即继承这个模型；修改默认模型会同步所有跟随项。</div>
      </div>
      <datalist id="cfg-model-options">${known().map(([id, label]) => `<option value="${esc(id)}">${esc(label + freeSuffix(activeConn(), id))}</option>`).join('')}</datalist>
      <div class="grid-2 mt">
        <div class="field">
          <label>备用模型 <span class="tiny muted">主模型超时/5xx 后自动切一次</span></label>
          <div class="row" style="gap:6px">
            <select class="select" id="cfg-fallback-mode">
              <option value="off" ${fallbackMode === 'off' ? 'selected' : ''}>关闭</option>
              <option value="default" ${fallbackMode === 'default' ? 'selected' : ''}>跟随默认</option>
              <option value="role" ${fallbackMode === 'role' ? 'selected' : ''}>跟随角色</option>
              <option value="custom" ${fallbackMode === 'custom' ? 'selected' : ''}>独立模型</option>
            </select>
            <select class="select" id="cfg-fallback-role" ${fallbackMode === 'role' ? '' : 'hidden'}>
              ${roles.map((r) => `<option value="${esc(r.id)}" ${(c.fallbackRole || 'writer') === r.id ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}
            </select>
          </div>
          <input class="input mt" id="cfg-fallback" list="cfg-model-options" value="${esc(c.fallbackModel || '')}" placeholder="独立模型 id，例如 gpt-5.4-mini" ${fallbackMode === 'custom' ? '' : 'hidden'} />
          <div class="tiny muted" id="cfg-fallback-effective"></div>
        </div>
        <div class="field">
          <label>B 组执笔模型 <span class="tiny muted">真双模型 A/B 用</span></label>
          <div class="row" style="gap:6px">
            <select class="select" id="cfg-writerb-mode">
              <option value="off" ${writerBMode === 'off' ? 'selected' : ''}>关闭</option>
              <option value="default" ${writerBMode === 'default' ? 'selected' : ''}>跟随默认</option>
              <option value="role" ${writerBMode === 'role' ? 'selected' : ''}>跟随角色</option>
              <option value="custom" ${writerBMode === 'custom' ? 'selected' : ''}>独立模型</option>
            </select>
            <select class="select" id="cfg-writerb-role" ${writerBMode === 'role' ? '' : 'hidden'}>
              ${roles.map((r) => `<option value="${esc(r.id)}" ${(c.writerBRole || 'critic') === r.id ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}
            </select>
          </div>
          <input class="input mt" id="cfg-writerb" list="cfg-model-options" value="${esc(c.writerB || '')}" placeholder="独立模型 id，例如另一个强模型" ${writerBMode === 'custom' ? '' : 'hidden'} />
          <div class="tiny muted" id="cfg-writerb-effective"></div>
        </div>
      </div>
      <div class="grid-2 mt" id="role-grid">        ${roles.map((r) => `          <div class="field" style="margin-bottom:8px">
            <label>${esc(r.label)} · ${esc(tierLabel(c.tiers?.[r.id] || 'auto'))} <span class="tiny muted">${esc(r.desc || '')}</span></label>
            <div class="row" style="gap:6px">
              <select class="select" data-role="${r.id}" style="flex:2">
                ${modelOptions(c.models?.[r.id] || '', { follow: true })}
              </select>
              <select class="select" data-tier="${r.id}" style="flex:1" title="推理档位：越高越慢越贵，适合终稿">
                ${TIERS.map(([id, label]) => `<option value="${id}" ${(c.tiers?.[r.id] || 'auto') === id ? 'selected' : ''}>${label}</option>`).join('')}
              </select>
            </div>
          </div>`).join('')}
      </div>
      <div class="small muted mt">档位越高越慢越贵：日常生成用低/中档，终稿与长段稳定用高档。自动=不传档位参数。</div>
      <div class="card flat mt hidden" id="cross-role-card" style="padding:12px">
        <div class="row" style="justify-content:space-between;align-items:flex-start;gap:10px">
          <div>
            <strong class="serif">跨接入分配（可选）</strong>
            <div class="tiny muted">让不同角色使用不同平台；设为「跟随当前接入」时，用上面的角色模型。跨接入项优先于当前接入的角色下拉。</div>
          </div>
          <span class="chip plain tiny" id="cross-role-count"></span>
        </div>
        <div class="grid-2 mt" id="cross-role-grid"></div>
      </div>
    </div>

    <div class="card mb" style="padding:14px" id="mcp-card">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:10px">
        <div>
          <strong class="serif">只读 MCP（外部 Agent 查询）</strong>
          <div class="tiny muted" style="margin-top:2px">默认关闭。开启后外部 Agent 可读取作品/章节/记忆，<b>不能写入、不能生成、不能删除</b>。仅本机 127.0.0.1 + Bearer token。</div>
        </div>
        <label class="small" style="display:flex;gap:6px;align-items:center;white-space:nowrap">
          <input type="checkbox" id="mcp-enabled" /> 启用
        </label>
      </div>
      <div class="mt" id="mcp-body"><div class="tiny muted">读取状态中…</div></div>
    </div>

    <div class="card mb" style="padding:14px" id="author-profile-card">
      <div class="row" style="justify-content:space-between">
        <strong class="serif">作者偏好（跨项目）</strong>
        <button class="btn tiny ghost" id="ap-suggest">从现有作品生成建议</button>
      </div>
      <div class="tiny muted" style="margin-top:2px">只写长期稳定的偏好；与单本书圣经冲突时以书为准。建议值需你确认后保存。</div>
      <div class="grid-2 mt">
        <div class="field"><label>常写题材</label>
          <input class="input" id="ap-genres" value="${esc(ap.genres || '')}" placeholder="例如：悬疑、志怪、都市异能" /></div>
        <div class="field"><label>文风偏好</label>
          <input class="input" id="ap-style" value="${esc(ap.style || '')}" placeholder="例如：冷峻克制，短句，少形容词" /></div>
      </div>
      <div class="grid-4 mt">
        <div class="field"><label>叙事视角</label>
          <select class="select" id="ap-pov">
            <option value="">跟随项目</option>
            ${apPovs.map((p) => `<option value="${esc(p.id)}" ${ap.pov === p.id ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
          </select></div>
        <div class="field"><label>时态</label>
          <select class="select" id="ap-tense">
            <option value="">跟随项目</option>
            ${apTenses.map((p) => `<option value="${esc(p.id)}" ${ap.tense === p.id ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
          </select></div>
        <div class="field"><label>常用章长（字）</label>
          <input class="input" id="ap-words" type="number" step="100" value="${Number(ap.wordsPerChapter) || ''}" placeholder="2600" /></div>
        <div class="field"><label>目标平台</label>
          <select class="select" id="ap-platform">
            <option value="">跟随项目</option>
            ${apPlatforms.map((p) => `<option value="${esc(p.id)}" ${ap.platform === p.id ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
          </select></div>
      </div>
      <div class="field mt"><label>禁忌 / 雷点</label>
        <textarea class="input" id="ap-taboos" rows="2" placeholder="例如：不写虐待儿童、不写无代价复活、不写主角滥杀">${esc(ap.taboos || '')}</textarea></div>
      <div class="field mt"><label>写作备注</label>
        <textarea class="input" id="ap-notes" rows="2" placeholder="例如：每章至少一次具体动作；避免大段设定说明">${esc(ap.notes || '')}</textarea></div>
    </div>

    <div class="card mb" style="padding:14px" id="library-card">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:10px">
        <div>
          <strong class="serif">作品库</strong>
          <div class="tiny muted" style="margin-top:2px">生成完成的正文写到这个目录（book.md + 分章 md + book.json）。<b>指到 OneDrive / 坚果云 / iCloud 的同步文件夹，就由网盘客户端完成“云端同步”</b>；服务端只写本地文件，不接账号。</div>
        </div>
        <div class="btn-row">
          <button class="btn sm ghost" id="lib-check">保存并检查</button>
          <button class="btn sm ghost" id="lib-open">打开目录</button>
        </div>
      </div>
      <div class="grid-2 mt">
        <div class="field"><label>存储目录（绝对路径，留空=默认）</label>
          <input class="input" id="lib-root" value="${esc(c.library?.root || '')}" placeholder="例如 D:/小说/墨炉作品 或 C:/Users/你/Nutstore/墨炉" /></div>
        <div class="field"><label>自动落盘</label>
          <label class="small" style="display:flex;gap:6px;align-items:center;margin-top:6px">
            <input type="checkbox" id="lib-autowrite" ${c.library?.autoWrite !== false ? 'checked' : ''} /> 写完一章 / 定稿后自动写入作品库
          </label>
          <div class="tiny muted">关闭后只能在作品库页点「重新写入」。</div>
        </div>
      </div>
    </div>

    <details class="card mb" style="padding:14px">
      <summary class="serif" style="cursor:pointer">高级参数与存储</summary>
      <div class="grid-4 mt">
        <div class="field"><label>温度</label><input class="input" id="cfg-temp" type="number" step="0.05" value="${c.temperature}" /></div>
        <div class="field"><label>单次最大 tokens（圣经自动 6000+）</label><input class="input" id="cfg-max" type="number" value="${c.maxTokens}" /></div>
        <div class="field"><label>上下文窗口</label><input class="input" id="cfg-win" type="number" value="${c.contextWindow}" /></div>
        <div class="field"><label>上下文占比</label><input class="input" id="cfg-ratio" type="number" step="0.05" value="${c.contextBudgetRatio}" /></div>
      </div>
      <div class="tiny muted" style="margin-top:4px">这里是通用预算；圣经生成会自动取 6000 起，起名/审校/正文各自还有独立的最低预算，不会被这里的 2200 卡住。</div>
      <div class="grid-3 mt">
        <div class="field"><label>结构化任务总预算（秒）</label><input class="input" id="cfg-total" type="number" value="${Math.round((c.callTotalTimeoutMs || 360000) / 1000)}" /></div>
        <div class="field"><label>正文单次上限（秒）</label><input class="input" id="cfg-prose-call" type="number" value="${Math.round((c.proseRequestTimeoutMs || 420000) / 1000)}" /></div>
        <div class="field"><label>正文总预算（秒）</label><input class="input" id="cfg-prose-total" type="number" value="${Math.round((c.proseTotalTimeoutMs || 900000) / 1000)}" /></div>
      </div>
      <div class="tiny muted" style="margin-top:4px">正文（整章生成、闭环重写、定点修复）单独计预算。推理型网关写 2400 字常要 5–8 分钟，正文预算小于结构化预算会导致重写中途被掐断、闭环暂停。</div>
      <div class="grid-2 mt">
        <div class="field"><label>输入价 / 百万 tokens</label><input class="input" id="cfg-pin" type="number" step="0.01" value="${c.pricing?.inputPerM ?? 0}" /></div>
        <div class="field"><label>输出价 / 百万 tokens</label><input class="input" id="cfg-pout" type="number" step="0.01" value="${c.pricing?.outputPerM ?? 0}" /></div>
      </div>
      <label class="small mt" style="display:flex;gap:6px;align-items:center">
        <input type="checkbox" id="cfg-json-noreason" ${c.jsonNoReasoning !== false ? 'checked' : ''} />
        结构化任务关闭推理（更快；避免 JSON 被推理 token 截断）
      </label>
      <div class="hr"></div>
      <div class="row" style="justify-content:space-between">
        <strong class="serif">外部 AI 检测器</strong>
        <label class="small" style="display:flex;gap:6px;align-items:center">
          <input type="checkbox" id="cfg-det-enabled" ${c.detector?.enabled ? 'checked' : ''} /> 启用
        </label>
      </div>
      <div class="grid-3 mt">
        <div class="field"><label>检测接口 URL</label><input class="input" id="cfg-det-url" value="${esc(c.detector?.url || '')}" placeholder="https://..." /></div>
        <div class="field"><label>Key（可选）</label><input class="input" id="cfg-det-key" type="password" placeholder="留空不改" /></div>
        <div class="field"><label>判定阈值（0–1）</label><input class="input" id="cfg-det-threshold" type="number" step="0.05" value="${c.detector?.threshold ?? 0.5}" /></div>
      </div>
      <div class="tiny muted mt">接口约定：POST JSON {text}，返回含 score / ai_score / probability 的 JSON。检测结果只作参考，不自动改写。</div>
      <div class="hr"></div>
      <div class="row" style="justify-content:space-between">
        <div class="small muted" id="db-stats">存储：读取中…</div>
        <div class="btn-row">
          <button class="btn sm" id="db-vacuum">压缩数据库</button>
          <button class="btn sm" id="db-backup">备份数据库</button>
        </div>
      </div>
    </details>

    <div class="modal-foot">
      <button class="btn ghost" id="cfg-test">测试连接</button>
      <button class="btn ghost" data-close>取消</button>
      <button class="btn primary" id="cfg-save">保存</button>
    </div>
  `, {
    onMount(m) {
      const effectiveDefault = () => ($('#cfg-default-model', m)?.value || currentDefault || '').trim();
      const roleModel = (role) => {
        const sel = $(`[data-role="${role}"]`, m);
        return (sel?.value || effectiveDefault()).trim();
      };
      const updateAux = () => {
        const def = effectiveDefault();
        const apply = (modeId, roleId, inputId, effId) => {
          const mode = ($(modeId, m) || {}).value || 'off';
          const roleSel = $(roleId, m);
          const input = $(inputId, m);
          const eff = $(effId, m);
          if (roleSel) roleSel.hidden = mode !== 'role';
          if (input) input.hidden = mode !== 'custom';
          let model = '';
          let source = '关闭';
          if (mode === 'default') {
            model = def;
            source = '跟随默认';
          } else if (mode === 'role') {
            const role = roleSel?.value || (modeId.includes('writerb') ? 'critic' : 'writer');
            model = roleModel(role);
            source = `跟随${roleLabel(role)}`;
          } else if (mode === 'custom') {
            model = (input?.value || '').trim();
            source = '独立模型';
          }
          if (eff) eff.textContent = model ? `当前生效：${model}（${source}）` : `当前：${source}`;
        };
        apply('#cfg-fallback-mode', '#cfg-fallback-role', '#cfg-fallback', '#cfg-fallback-effective');
        apply('#cfg-writerb-mode', '#cfg-writerb-role', '#cfg-writerb', '#cfg-writerb-effective');
      };
      const refreshDefaultOptions = () => {
        const sel = $('#cfg-default-model', m);
        if (!sel) return;
        const cur = sel.value || currentDefault;
        sel.innerHTML = modelOptions(cur);
        const has = [...sel.options].some((o) => o.value === cur);
        sel.value = has ? cur : (sel.options[0]?.value || '');
        currentDefault = sel.value || currentDefault;
      };
      const selectAll = () => {
        $$('[data-role]', m).forEach((sel) => {
          const cur = sel.value;
          sel.innerHTML = modelOptions(cur, { follow: true });
          sel.value = cur;
        });
        updateAux();
      };
      const firstModelFor = (connId) => {
        const conn = connById(connId);
        if (!conn) return '';
        const enabled = Array.isArray(conn.enabledModels) ? new Set(conn.enabledModels) : null;
        const hit = catalogFor(conn).find(([id]) => !enabled || enabled.has(id));
        return hit?.[0] || '';
      };
      const renderCrossAssignments = () => {
        const card = $('#cross-role-card', m);
        if (!card) return;
        const multiple = connections.length > 1;
        card.classList.toggle('hidden', !multiple);
        if (!multiple) return;
        const count = $('#cross-role-count', m);
        if (count) count.textContent = `${connections.length} 个接入`;
        const grid = $('#cross-role-grid', m);
        if (!grid) return;
        grid.innerHTML = roles.map((r) => {
          const st = crossRefsState[r.id] || { connectionId: '', model: '' };
          return `<div class="field" style="margin-bottom:6px">
            <label>${esc(r.label)}</label>
            <div class="row" style="gap:6px">
              <select class="select" data-cross-conn="${r.id}" style="flex:1">
                <option value="">跟随当前接入</option>
                ${connections.map((cn) => `<option value="${esc(cn.id)}" ${st.connectionId === cn.id ? 'selected' : ''}>${esc(cn.name || cn.id)}</option>`).join('')}
              </select>
              <select class="select" data-cross-model="${r.id}" style="flex:1.4" ${st.connectionId ? '' : 'disabled'}>
                ${st.connectionId ? crossModelOptions(st.connectionId, st.model) : '<option value="">—</option>'}
              </select>
            </div>
          </div>`;
        }).join('');
        $$('[data-cross-conn]', grid).forEach((sel) => sel.addEventListener('change', () => {
          const role = sel.dataset.crossConn;
          if (!sel.value) delete crossRefsState[role];
          else crossRefsState[role] = { connectionId: sel.value, model: firstModelFor(sel.value) };
          renderCrossAssignments();
        }));
        $$('[data-cross-model]', grid).forEach((sel) => sel.addEventListener('change', () => {
          const st = crossRefsState[sel.dataset.crossModel];
          if (st && sel.value) st.model = sel.value;
        }));
      };
      const refreshChips = () => {
        $('#model-chips', m).innerHTML = known().map(([id, label]) => `<span class="chip plain">${esc(label)}${isFreeModel(activeConn(), id) ? '<span class="chip ok" style="font-size:9px;padding:0 5px;margin-left:4px">免费</span>' : ''}</span>`).join('');
        const dl = $('#cfg-model-options', m);
        if (dl) dl.innerHTML = known().map(([id, label]) => `<option value="${esc(id)}">${esc(label + freeSuffix(activeConn(), id))}</option>`).join('');
        refreshDefaultOptions();
        selectAll();
        renderModelCatalog();
        renderCrossAssignments();
      };

      const fmtPrice = (n) => {
        const v = Number(n);
        if (!Number.isFinite(v)) return '—';
        if (v === 0) return '$0';
        if (v >= 1) return `$${String(Number(v.toFixed(2)))}`;
        return `$${String(Number(v.toFixed(3)))}`;
      };
      const priceText = (pricing) => {
        if (!pricing || (pricing.inputPerM == null && pricing.outputPerM == null)) return '';
        return `${fmtPrice(pricing.inputPerM ?? 0)}/${fmtPrice(pricing.outputPerM ?? 0)} 每百万 token`;
      };
      const freeBadge = '<span class="chip ok" style="font-size:10px;padding:1px 7px;margin-left:5px">免费</span>';
      const updateModelCheckCount = () => {
        const conn = activeConn();
        const checks = $$('#cfg-model-checks input[type="checkbox"]', m);
        const checked = checks.filter((x) => x.checked);
        const free = checked.filter((x) => isFreeModel(conn, x.dataset.modelId)).length;
        const countEl = $('#cfg-model-count', m);
        if (countEl) countEl.textContent = `已勾选 ${checked.length}/${checks.length}${free ? ` · 免费 ${free}` : ''}`;
        const hint = $('#cfg-model-hint', m);
        if (hint) hint.textContent = `共 ${checks.length} 个${free ? `，已勾选免费 ${free} 个` : ''}；勾选后点「应用勾选」，再保存`;
      };
      const renderModelCatalog = () => {
        const panel = $('#cfg-model-catalog', m);
        if (!panel) return;
        const conn = activeConn();
        const catalog = catalogFor(conn);
        const enabled = Array.isArray(conn.enabledModels) ? new Set(conn.enabledModels) : null;
        const count = enabled ? [...enabled].filter((id) => catalog.some(([x]) => x === id)).length : catalog.length;
        const freeCount = catalog.filter(([id]) => isFreeModel(conn, id)).length;
        const countEl = $('#cfg-model-count', m);
        if (countEl) countEl.textContent = `已勾选 ${count}/${catalog.length}${freeCount ? ` · 免费 ${freeCount}` : ''}`;
        if (!(Array.isArray(conn.modelCatalog) && conn.modelCatalog.length) && !Array.isArray(conn.enabledModels)) {
          panel.classList.add('hidden');
          return;
        }
        panel.classList.remove('hidden');
        const q = String($('#cfg-model-filter', m)?.value || '').trim().toLowerCase();
        const freeOnly = !!$('#cfg-model-free-only', m)?.checked;
        const checks = $('#cfg-model-checks', m);
        if (!checks) return;
        checks.innerHTML = catalog.map(([id, label]) => {
          const meta = modelMetaOf(conn, id);
          const free = isFreeModel(conn, id);
          const hit = (!q || id.toLowerCase().includes(q) || String(label).toLowerCase().includes(q))
            && (!freeOnly || free);
          const checked = !enabled || enabled.has(id);
          const price = free ? '' : priceText(meta.pricing);
          return `<label class="row" data-model-row style="display:${hit ? 'flex' : 'none'};gap:6px;align-items:flex-start;padding:4px 2px;border-radius:6px">
            <input type="checkbox" data-model-id="${esc(id)}" ${checked ? 'checked' : ''} style="margin-top:3px" />
            <span style="min-width:0;line-height:1.45"><span style="font-weight:600">${esc(label)}</span>${free ? freeBadge : ''}
              <span class="tiny muted">${esc(id)}${meta.contextLength ? ` · ${fmt(meta.contextLength)} ctx` : ''}${meta.ownedBy ? ` · ${esc(meta.ownedBy)}` : ''}${price ? ` · ${price}` : ''}</span>
            </span>
          </label>`;
        }).join('') || '<div class="tiny muted">没有匹配的模型；换个关键词，或取消「只看免费」。</div>';
        updateModelCheckCount();
        const hint = $('#cfg-model-hint', m);
        const visible = catalog.filter(([id, label]) => (!q || id.toLowerCase().includes(q) || String(label).toLowerCase().includes(q)) && (!freeOnly || isFreeModel(conn, id))).length;
        if (hint) hint.textContent = (q || freeOnly)
          ? `筛选 ${visible}/${catalog.length}${freeCount ? `（免费 ${freeCount}）` : ''}`
          : `共 ${catalog.length} 个${freeCount ? `，其中免费 ${freeCount} 个` : ''}；勾选后点「应用勾选」，再保存`;
      };
      const applyModelSelection = () => {
        const conn = activeConn();
        const ids = $$('#cfg-model-checks input[type="checkbox"]', m).filter((x) => x.checked).map((x) => x.dataset.modelId).filter(Boolean);
        if (!ids.length) return toast('至少勾选一个模型', 'err');
        conn.enabledModels = ids;
        const first = ids[0];
        if (!ids.includes(conn.defaultModel)) conn.defaultModel = first;
        conn.models = conn.models || {};
        for (const role of roles.map((r) => r.id)) {
          if (conn.models[role] && !ids.includes(conn.models[role])) conn.models[role] = '';
        }
        currentDefault = conn.defaultModel || first;
        const key = $('#cfg-key', m).value;
        applyConnToForm();
        $('#cfg-key', m).value = key;
        renderModelCatalog();
        toast(`已启用 ${ids.length} 个模型`);
      };
      const fetchModels = async () => {
        const btn = $('#cfg-fetch-models', m);
        const old = btn.textContent;
        btn.disabled = true;
        btn.textContent = '拉取中…';
        try {
          captureActive();
          const conn = activeConn();
          const key = $('#cfg-key', m).value.trim();
          const r = await api.fetchModels({
            connectionId: conn.id,
            provider: conn.provider,
            baseUrl: conn.baseUrl,
            headers: conn.headers,
            apiKey: key || undefined,
          });
          const models = (r.models || []).map((x) => ({
            id: String(x.id || ''), label: String(x.label || x.id || ''),
            ...(x.contextLength ? { contextLength: x.contextLength } : {}),
            ...(x.ownedBy ? { ownedBy: x.ownedBy } : {}),
            ...(x.description ? { description: String(x.description).slice(0, 160) } : {}),
            ...(x.pricing && typeof x.pricing === 'object' ? { pricing: x.pricing } : {}),
            ...(x.free === true ? { free: true } : {}),
            ...(x.freeSource ? { freeSource: x.freeSource } : {}),
          })).filter((x) => x.id);
          if (!models.length) throw new Error('没有拉取到模型');
          conn.modelCatalog = models;
          const existing = Array.isArray(conn.enabledModels)
            ? conn.enabledModels.filter((id) => models.some((x) => x.id === id)) : [];
          conn.enabledModels = existing.length ? existing : models.map((x) => x.id);
          if (!conn.enabledModels.includes(conn.defaultModel)) conn.defaultModel = conn.enabledModels[0];
          conn.models = conn.models || {};
          for (const role of roles.map((r) => r.id)) {
            if (conn.models[role] && !conn.enabledModels.includes(conn.models[role])) conn.models[role] = '';
          }
          currentDefault = conn.defaultModel || conn.enabledModels[0];
          const keyValue = $('#cfg-key', m).value;
          applyConnToForm();
          $('#cfg-key', m).value = keyValue;
          renderModelCatalog();
          const freeN = models.filter((x) => x.free === true || /(^|[:_/\-.\s])free($|[:_/\-.\s])/i.test(x.id)).length;
          toast(r.warning || `已拉取 ${models.length} 个模型${freeN ? `（免费 ${freeN} 个）` : ''}；取消勾选不需要的，再点应用`, r.warning ? 'err' : '');
        } catch (e) {
          toast(e.message, 'err');
        } finally {
          btn.disabled = false;
          btn.textContent = old;
        }
      };

      const captureActive = () => {
        const conn = activeConn();
        if (!conn) return conn;
        conn.name = $('#cfg-conn-name', m)?.value.trim() || conn.name;
        conn.provider = ($('input[name="cfg-prov"]:checked', m) || {}).value || 'mock';
        conn.baseUrl = $('#cfg-base', m).value.trim();
        const key = $('#cfg-key', m).value.trim();
        if (key) { conn.apiKey = key; conn.hasKey = true; }
        conn.headers = { ...activeHeaders };
        conn.modelList = modelList.map((x) => ({ ...x }));
        conn.models = {};
        $$('[data-role]', m).forEach((sel) => { conn.models[sel.dataset.role] = sel.value; });
        conn.defaultModel = ($('#cfg-default-model', m).value || currentDefault || '').trim();
        conn.pricing = {
          inputPerM: Number($('#cfg-pin', m).value) || 0,
          outputPerM: Number($('#cfg-pout', m).value) || 0,
        };
        conn.fallbackMode = $('#cfg-fallback-mode', m).value;
        conn.fallbackRole = $('#cfg-fallback-role', m).value;
        conn.fallbackModel = $('#cfg-fallback', m).value.trim();
        conn.writerBMode = $('#cfg-writerb-mode', m).value;
        conn.writerBRole = $('#cfg-writerb-role', m).value;
        conn.writerB = $('#cfg-writerb', m).value.trim();
        return conn;
      };
      const applyConnToForm = () => {
        const conn = activeConn();
        if (!conn) return;
        $('#cfg-conn-name', m).value = conn.name || '';
        const prov = conn.provider === 'mock' ? 'mock' : 'openai';
        $$('input[name="cfg-prov"]', m).forEach((r) => { r.checked = r.value === prov; });
        $('#cfg-base', m).value = conn.baseUrl || '';
        $('#cfg-key', m).value = '';
        $('#cfg-key', m).placeholder = (conn.hasKey || conn.apiKey) ? '已保存，留空不修改' : 'sk-...';
        modelList = (conn.modelList || []).map((x) => ({ ...x }));
        activeHeaders = { ...(conn.headers || {}) };
        $('#cfg-headers-hint', m).textContent = headerText(activeHeaders);
        activePresetId = (presets.find((p) => p.baseUrl === conn.baseUrl) || {}).id || null;
        $('#cfg-pin', m).value = conn.pricing?.inputPerM ?? 0;
        $('#cfg-pout', m).value = conn.pricing?.outputPerM ?? 0;
        currentDefault = String(conn.defaultModel || conn.models?.writer || '').trim();
        refreshChips();
        const defaultSel = $('#cfg-default-model', m);
        if (defaultSel) {
          const has = [...defaultSel.options].some((o) => o.value === currentDefault);
          defaultSel.value = has ? currentDefault : (defaultSel.options[0]?.value || '');
          currentDefault = defaultSel.value || currentDefault;
        }
        $$('[data-role]', m).forEach((sel) => {
          const value = conn.models?.[sel.dataset.role] || '';
          sel.innerHTML = modelOptions(value, { follow: true });
          sel.value = value;
        });
        $('#cfg-fallback-mode', m).value = conn.fallbackMode || 'off';
        $('#cfg-fallback-role', m).value = conn.fallbackRole || 'writer';
        $('#cfg-fallback', m).value = conn.fallbackModel || '';
        $('#cfg-writerb-mode', m).value = conn.writerBMode || 'off';
        $('#cfg-writerb-role', m).value = conn.writerBRole || 'critic';
        $('#cfg-writerb', m).value = conn.writerB || '';
        updateAux();
        renderConnList();
        renderModelCatalog();
      };
      const switchConn = (id) => {
        if (!id || id === activeId) return;
        captureActive();
        activeId = id;
        applyConnToForm();
        toast(`已切换到 ${activeConn()?.name || '接入'}，点保存后生效`);
      };
      const addConn = () => {
        if (connections.length >= 2) return toast('最多接入两个平台；先删除一个再新增', 'err');
        captureActive();
        const preset = presets.find((x) => x.id === 'openai') || presets[0] || {};
        const strong = (preset.models?.find((x) => x.recommended) || preset.models?.[0] || {}).id
          || currentDefault || c.defaultModel || 'gpt-6.1-sol';
        const cheap = (preset.models?.find((x) => x.cheap) || {}).id
          || preset.models?.[preset.models.length - 1]?.id || strong;
        const id = `conn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        connections.push({
          id,
          name: `接入 ${connections.length + 1}`,
          provider: 'openai',
          baseUrl: preset.baseUrl || c.baseUrl,
          headers: { ...(preset.headers || {}) },
          modelList: [],
          models: {
            writer: strong, outliner: strong, critic: strong, adversary: strong,
            chronicler: cheap, utility: cheap, theme: cheap,
          },
          defaultModel: strong,
          fallbackMode: 'off', fallbackRole: 'writer', fallbackModel: '',
          writerBMode: 'off', writerBRole: 'critic', writerB: '',
          pricing: { ...(preset.pricing || c.pricing || {}) },
          hasKey: false,
        });
        activeId = id;
        applyConnToForm();
        toast('已新增接入，填好接口与 Key 后保存');
      };
      const deleteConn = () => {
        if (connections.length <= 1) return toast('至少保留一个接入', 'err');
        captureActive();
        const idx = connections.findIndex((x) => x.id === activeId);
        if (idx < 0) return;
        connections.splice(idx, 1);
        for (const role of Object.keys(crossRefsState)) {
          if (!connections.some((x) => x.id === crossRefsState[role].connectionId)) delete crossRefsState[role];
        }
        activeId = connections[Math.max(0, idx - 1)].id;
        applyConnToForm();
        toast('已移除当前接入，保存后生效');
      };
      const renderConnList = () => {
        const list = $('#cfg-conn-list', m);
        if (!list) return;
        const current = activeConn();
        const label = $('#cfg-conn-active', m);
        if (label) label.textContent = `当前：${current?.name || '—'}`;
        // 平台能力：来自后端识别，给用户一个“换平台会掉什么能力”的提示
        const platformInfo = (conn) => {
          const hit = (cfg.platforms || []).find((x) => x.id === conn.id);
          return hit || null;
        };
        list.innerHTML = connections.map((conn) => {
          const prov = conn.provider === 'mock'
            ? 'Mock'
            : ((presets.find((p) => p.baseUrl === conn.baseUrl) || {}).label || '自定义');
          const key = (conn.hasKey || conn.apiKey) ? ' · 已配 Key' : '';
          const info = platformInfo(conn);
          const caps = info?.compat ? `<span class="tiny muted" title="${esc(info.compat)}"> · ${esc((info.compat || '').split('：')[0])}</span>` : '';
          return `<button class="style-chip ${conn.id === activeId ? 'on' : ''}" type="button" data-conn="${esc(conn.id)}">${esc(conn.name || '未命名')}<span class="tiny muted"> · ${esc(prov)}${key}</span>${caps}</button>`;
        }).join('') + (connections.length < 2
          ? '<button class="style-chip" type="button" data-conn-add>＋ 新增接入</button>'
          : '<span class="chip plain tiny">已达上限 · 最多 2 个接入</span>');
        const activeInfo = platformInfo(current);
        const compatEl = $('#cfg-conn-compat', m);
        if (compatEl) {
          compatEl.textContent = activeInfo?.compat || '';
          compatEl.classList.toggle('hidden', !activeInfo?.compat);
        }
        $$('[data-conn]', list).forEach((b) => b.addEventListener('click', () => switchConn(b.dataset.conn)));
        $('[data-conn-add]', list)?.addEventListener('click', addConn);
      };
      renderConnList();
      renderModelCatalog();
      renderCrossAssignments();
      $('#cfg-conn-del', m)?.addEventListener('click', deleteConn);
      $('#cfg-fetch-models', m)?.addEventListener('click', fetchModels);
      $('#cfg-model-filter', m)?.addEventListener('input', renderModelCatalog);
      $('#cfg-model-free-only', m)?.addEventListener('change', renderModelCatalog);
      $('[data-model-all]', m)?.addEventListener('click', () => {
        $$('#cfg-model-checks input[type="checkbox"]', m).forEach((x) => { x.checked = true; });
        updateModelCheckCount();
      });
      $('[data-model-none]', m)?.addEventListener('click', () => {
        $$('#cfg-model-checks input[type="checkbox"]', m).forEach((x) => { x.checked = false; });
        updateModelCheckCount();
      });
      $('#cfg-model-apply', m)?.addEventListener('click', applyModelSelection);
      $('#cfg-model-checks', m)?.addEventListener('change', updateModelCheckCount);

      $('#cfg-default-model', m)?.addEventListener('change', () => {
        currentDefault = $('#cfg-default-model', m).value || currentDefault;
        selectAll();
      });
      $('#role-grid', m)?.addEventListener('change', updateAux);
      ['cfg-fallback-mode', 'cfg-fallback-role', 'cfg-fallback', 'cfg-writerb-mode', 'cfg-writerb-role', 'cfg-writerb']
        .forEach((id) => {
          const el = $('#' + id, m);
          if (!el) return;
          el.addEventListener('change', updateAux);
          el.addEventListener('input', updateAux);
        });
      updateAux();

      $$('[data-preset]', m).forEach((b) => b.addEventListener('click', () => {
        const p = presets.find((x) => x.id === b.dataset.preset);
        if (!p) return;
        activePresetId = p.id;
        activeHeaders = { ...(p.headers || {}) };
        const hint = $('#cfg-headers-hint', m);
        if (hint) hint.textContent = headerText(activeHeaders);
        $('#cfg-base', m).value = p.baseUrl;
        const realRadio = $('input[name="cfg-prov"][value="openai"]', m);
        if (realRadio) realRadio.checked = true;
        $('#cfg-pin', m).value = p.pricing?.inputPerM ?? 0;
        $('#cfg-pout', m).value = p.pricing?.outputPerM ?? 0;
        const ids = p.models.map((x) => x.id);
        const strong = (p.models.find((x) => x.recommended) || p.models[0]).id;
        const cheap = (p.models.find((x) => x.cheap) || {}).id || ids[ids.length - 1];
        const connNow = activeConn();
        if (connNow) { connNow.modelCatalog = []; connNow.enabledModels = null; }
        const defaultSel = $('#cfg-default-model', m);
        if (defaultSel) { defaultSel.value = strong; currentDefault = strong; }
        refreshChips();
        selectAll();
        const assign = { writer: strong, outliner: strong, critic: strong, adversary: strong, chronicler: cheap, utility: cheap };
        $$('[data-role]', m).forEach((sel) => { if (assign[sel.dataset.role]) sel.value = assign[sel.dataset.role]; });
        updateAux();
        toast(`已套用 ${p.label} 的接口与模型，可再微调`);
      }));

      $('#cfg-clear-headers', m).addEventListener('click', () => {
        activeHeaders = {};
        const hint = $('#cfg-headers-hint', m);
        if (hint) hint.textContent = headerText(activeHeaders);
      });

      $('#cfg-add-model', m).addEventListener('click', () => {
        const id = $('#cfg-custom', m).value.trim();
        if (!id) return;
        if (!modelList.find((x) => x.id === id)) modelList.push({ id, label: id });
        const connAdd = activeConn();
        if (connAdd && Array.isArray(connAdd.enabledModels) && !connAdd.enabledModels.includes(id)) connAdd.enabledModels.push(id);
        $('#cfg-custom', m).value = '';
        refreshChips();
        selectAll();
        toast(`已添加模型 ${id}`);
      });

      $('#db-vacuum', m).addEventListener('click', async () => {
        try { const r = await api.vacuum(); $('#db-stats', m).textContent = fmtDb(r.stats); toast('数据库已压缩'); }
        catch (e) { toast(e.message, 'err'); }
      });
      $('#db-backup', m).addEventListener('click', async () => {
        try { const r = await api.backup(); toast('已备份到 ' + r.file); }
        catch (e) { toast(e.message, 'err'); }
      });

      // ---- 只读 MCP ----
      const mcpBody = $('#mcp-body', m);
      const renderMcp = (st) => {
        const audit = st.audit || [];
        mcpBody.innerHTML = `
          <div class="row wrap" style="gap:6px">
            <span class="chip ${st.enabled ? 'ok' : 'plain'} tiny">${st.enabled ? '已启用' : '未启用'}</span>
            <span class="chip plain tiny">端点 POST /mcp</span>
            <span class="chip plain tiny">工具 ${st.tools?.length || 0} 个</span>
            <span class="chip plain tiny">协议 ${esc(st.protocolVersion || '')}</span>
          </div>
          <div class="field mt"><label>访问令牌（Bearer）</label>
            <div class="row" style="gap:6px">
              <input class="input" id="mcp-token" readonly value="${esc(st.token || st.tokenMasked || '')}" placeholder="点击「显示」查看完整令牌" style="flex:1;font-family:var(--mono);font-size:11.5px" />
              <button class="btn sm ghost" id="mcp-reveal">显示</button>
              <button class="btn sm ghost" id="mcp-copy">复制</button>
              <button class="btn sm ghost" id="mcp-rotate">换一个</button>
            </div>
          </div>
          <div class="tiny muted mt">工具：${esc((st.tools || []).join('、'))}</div>
          <div class="tiny muted" style="margin-top:2px">只读边界：没有写入/生成/删除工具；调用会记审计，保留最近 200 条。</div>
          ${audit.length ? `<details class="mt"><summary class="tiny muted" style="cursor:pointer">最近调用（${audit.length}）</summary>
            <div class="col mt" style="gap:2px;max-height:150px;overflow:auto">
              ${audit.map((a) => `<div class="tiny muted">${esc((a.at || '').slice(5, 19).replace('T', ' '))} · ${esc(a.action || '')}${a.tool ? ` · ${esc(a.tool)}` : ''}${a.projectId ? ` · ${esc(a.projectId)}` : ''}${a.message ? ` · ${esc(a.message)}` : ''}</div>`).join('')}
            </div></details>` : ''}
        `;
        $('#mcp-enabled', m).checked = !!st.enabled;
        $('#mcp-copy', m)?.addEventListener('click', async () => {
          const field = $('#mcp-token', m);
          let value = field.value.trim();
          if (!value || value.includes('…')) {
            try { value = (await api.mcpReveal()).token; field.value = value; }
            catch (e) { return toast(e.message, 'err'); }
          }
          try { await navigator.clipboard.writeText(value); toast('令牌已复制'); }
          catch { toast('复制失败，请手动选中复制', 'err'); }
        });
        $('#mcp-reveal', m)?.addEventListener('click', async () => {
          try {
            const r = await api.mcpReveal();
            $('#mcp-token', m).value = r.token || '';
            toast('已显示完整令牌，注意不要外传');
          } catch (e) { toast(e.message, 'err'); }
        });
        $('#mcp-rotate', m)?.addEventListener('click', async () => {
          const ok = await confirmDialog('更换访问令牌？', '旧令牌立即失效，已接入的外部 Agent 需要更新。', { okText: '更换' });
          if (!ok) return;
          try {
            await api.mcpRotate();
            await refreshMcp();
            toast('令牌已更换');
          } catch (e) { toast(e.message, 'err'); }
        });
      };
      const refreshMcp = async () => {
        try {
          const [st, au] = await Promise.all([api.mcpStatus(), api.mcpAudit().catch(() => ({ audit: [] }))]);
          renderMcp({ ...st, audit: au.audit || [] });
        } catch { mcpBody.innerHTML = '<div class="tiny muted">MCP 状态读取失败</div>'; }
      };
      $('#mcp-enabled', m)?.addEventListener('change', async (e) => {
        try {
          await api.mcpEnable(e.target.checked);
          await refreshMcp();
          toast(e.target.checked ? '只读 MCP 已启用（仅本机 + 令牌）' : '只读 MCP 已关闭');
        } catch (err) { toast(err.message, 'err'); e.target.checked = !e.target.checked; }
      });
      refreshMcp();

      $('#ap-suggest', m)?.addEventListener('click', async () => {        try {
          const r = await api.authorSuggest();
          const s = r.suggestion || {};
          const set = (id, value) => { if (value) $('#' + id, m).value = value; };
          set('ap-genres', s.genres);
          set('ap-style', s.style);
          set('ap-pov', s.pov);
          set('ap-tense', s.tense);
          set('ap-platform', s.platform);
          if (Number(s.wordsPerChapter) > 0) $('#ap-words', m).value = Number(s.wordsPerChapter);
          toast(`已根据 ${r.evidence?.projects || 0} 部作品填入建议；确认后点保存`, '');
        } catch (e) { toast(e.message, 'err'); }
      });

      $('#lib-check', m)?.addEventListener('click', async () => {
        try {
          await api.saveConfig({ library: { root: $('#lib-root', m).value.trim(), autoWrite: $('#lib-autowrite', m).checked } });
          const r = await api.libraryCheck();
          toast(`目录可用：${r.root}${r.custom ? '' : '（默认）'}`);
        } catch (e) { toast(e.message, 'err'); }
      });
      $('#lib-open', m)?.addEventListener('click', async () => {
        try {
          await api.saveConfig({ library: { root: $('#lib-root', m).value.trim(), autoWrite: $('#lib-autowrite', m).checked } });
          await api.libraryOpenRoot();
        } catch (e) { toast(e.message, 'err'); }
      });

      api.systemStats().then((r) => { $('#db-stats', m).textContent = fmtDb(r.stats); }).catch(() => {});

      $('#cfg-test', m).addEventListener('click', async () => {
        toast('正在测试…');
        try {
          const utility = ($('[data-role="utility"]', m) || {}).value || $('#cfg-default-model', m).value || '';
          const r = await progress.track('测试模型连接', () => api.pingDraft({
            provider: ($( 'input[name="cfg-prov"]:checked', m) || {}).value || 'mock',
            baseUrl: $('#cfg-base', m).value.trim(),
            apiKey: $('#cfg-key', m).value.trim() || undefined,
            model: utility,
            headers: activeHeaders,
          }), { detail: '发送一条最小请求' });
          toast(r.ok ? `连接正常 · ${r.model || r.provider}` : `失败：${r.error}`, r.ok ? '' : 'err');
        } catch (e) { toast(e.message, 'err'); }
      });

      $('#cfg-save', m).addEventListener('click', async () => {
        const active = captureActive();
        if (!active) return toast('没有可保存的接入', 'err');
        const models = active.models;
        const tiers = {};
        $$('[data-tier]', m).forEach((sel) => { tiers[sel.dataset.tier] = sel.value; });
        const provider = active.provider;
        const baseUrl = active.baseUrl;
        if (provider !== 'mock' && !baseUrl) return toast('真实接口需要填写接口地址', 'err');
        const defaultModel = active.defaultModel;
        if (!defaultModel) return toast('请选择默认模型', 'err');
        const fallbackMode = active.fallbackMode;
        const fallbackRole = active.fallbackRole;
        const fallbackModel = active.fallbackModel;
        if (fallbackMode === 'custom' && !fallbackModel) return toast('备用模型选择「独立模型」时，请填写模型 id', 'err');
        if (fallbackMode === 'role' && !fallbackRole) return toast('备用模型选择「跟随角色」时，请选择角色', 'err');
        const writerBMode = active.writerBMode;
        const writerBRole = active.writerBRole;
        const writerB = active.writerB;
        if (writerBMode === 'custom' && !writerB) return toast('B 组执笔选择「独立模型」时，请填写模型 id', 'err');
        if (writerBMode === 'role' && !writerBRole) return toast('B 组执笔选择「跟随角色」时，请选择角色', 'err');
        const patch = {
          provider,
          baseUrl,
          temperature: Number($('#cfg-temp', m).value),
          maxTokens: Number($('#cfg-max', m).value),
          contextWindow: Number($('#cfg-win', m).value),
          contextBudgetRatio: Number($('#cfg-ratio', m).value),
          callTotalTimeoutMs: Math.max(60, Number($('#cfg-total', m).value) || 360) * 1000,
          proseRequestTimeoutMs: Math.max(120, Number($('#cfg-prose-call', m).value) || 420) * 1000,
          proseTotalTimeoutMs: Math.max(120, Number($('#cfg-prose-total', m).value) || 900) * 1000,
          models,
          defaultModel,
          tiers,
          modelList: active.modelList,
          headers: active.headers,
          fallbackMode,
          fallbackRole,
          fallbackModel,
          writerBMode,
          writerBRole,
          writerB,
          connections: connections.map((c) => ({ ...c })),
          activeConnectionId: activeId,
          dualReview: $('#cfg-dual', m).checked,
          thirdVote: $('#cfg-third', m).checked,
          thirdVoteDimThreshold: Number($('#cfg-third-dim', m).value) || 1,
          thirdVoteThreshold: Number($('#cfg-third-total', m).value) || 0.8,
          authorProfile: {
            genres: $('#ap-genres', m).value.trim(),
            style: $('#ap-style', m).value.trim(),
            pov: $('#ap-pov', m).value,
            tense: $('#ap-tense', m).value,
            platform: $('#ap-platform', m).value,
            wordsPerChapter: Number($('#ap-words', m).value) || 0,
            taboos: $('#ap-taboos', m).value.trim(),
            notes: $('#ap-notes', m).value.trim(),
          },
          library: {
            root: $('#lib-root', m).value.trim(),
            autoWrite: $('#lib-autowrite', m).checked,
          },
          pricing: active.pricing,
          jsonNoReasoning: $('#cfg-json-noreason', m).checked,
          detector: {
            enabled: $('#cfg-det-enabled', m).checked,
            url: $('#cfg-det-url', m).value.trim(),
            threshold: Number($('#cfg-det-threshold', m).value) || 0.5,
            ...($('#cfg-det-key', m).value.trim() ? { apiKey: $('#cfg-det-key', m).value.trim() } : {}),
          },
        };
        const modelRefs = {};
        for (const r of roles) {
          const st = crossRefsState[r.id];
          if (st?.connectionId) {
            if (!st.model) return toast(`跨接入：${r.label} 还没选模型`, 'err');
            modelRefs[r.id] = `${st.connectionId}::${st.model}`;
          } else {
            const picked = models[r.id] || defaultModel;
            modelRefs[r.id] = picked ? `${activeId}::${picked}` : '';
          }
        }
        patch.modelRefs = modelRefs;
        patch.defaultModelRef = defaultModel ? `${activeId}::${defaultModel}` : '';
        const key = $('#cfg-key', m).value.trim();
        if (key) patch.apiKey = key;
        try {
          S.config = await api.saveConfig(patch);
          closeModal();
          renderTopbar();
          toast('已保存');
        } catch (e) { toast(e.message, 'err'); }
      });
    },
  });
}

function fmtDb(s) {
  if (!s) return '存储：—';
  const mb = (s.sizeBytes / 1024 / 1024).toFixed(1);
  return `存储：SQLite ${mb} MB · ${s.projects} 部作品 · ${s.chapters} 章 · ${fmt(s.words)} 字`;
}

/* ---------------- SSE ---------------- */

let lastStreamPaint = 0;
function connectSSE() {
  const es = new EventSource('/api/events');
  es.addEventListener('delta', (ev) => {
    const d = JSON.parse(ev.data);
    if (!S.project || d.projectId !== S.project.id) return;
    if (!S.streaming || S.streaming.n !== d.n) {
      const onThisChapter = S.chapter && S.chapter.n === d.n;
      S.streaming = { n: d.n, text: '', base: onThisChapter ? (S.chapter.text || '') : '', jobId: d.jobId };
    }
    S.streaming.text += d.text;
    progress.stream(d.jobId, S.streaming.text.length);
    // 用时间片节流而不是 rAF：后台/未聚焦标签页会暂停 rAF，导致正文不刷新
    const now = Date.now();
    if (now - lastStreamPaint < 50) return;
    lastStreamPaint = now;
    emit('stream-delta');
  });
  es.addEventListener('chapter_text', (ev) => {
    const d = JSON.parse(ev.data);
    if (!S.project || d.projectId !== S.project.id) return;
    if (S.chapter && S.chapter.n === d.n) S.chapter.text = d.text;
    emit('chapter-text', d);
  });
  es.addEventListener('job', async (ev) => {
    const d = JSON.parse(ev.data);
    sound.jobEvent(d.job);
    notify.jobEvent(d.job);
    if (!S.project || d.projectId !== S.project.id) return;
    await refreshJobs();
    renderJobs();
    renderTopbar();
    progress.jobEvent(d.job);
    if (d.job.status === 'done') {
      toast(`任务完成：${d.job.title}`);
      await refreshProject(true);
      emit('job-done', d.job);
    } else if (d.job.status === 'failed') {
      toast(`任务失败：${d.job.error || ''}`, 'err');
    } else if (d.job.status === 'paused') {
      toast('任务已暂停，进度已保存');
    }
  });
  es.addEventListener('auto_resume', async (ev) => {
    let d = {};
    try { d = JSON.parse(ev.data); } catch {}
    if (d.count) { sound.play('info'); notify.autoResume(d.count); toast(`检测到 ${d.count} 个未完成任务，已自动续跑`); }
    await refreshJobs();
    renderJobs();
    renderTopbar();
  });
  es.addEventListener('job_step_done', async (ev) => {
    const d = JSON.parse(ev.data);
    sound.stepEvent(d.step);
    notify.stepEvent(d.step);
    if (!S.project || d.projectId !== S.project.id) return;
    await refreshJobs();
    renderJobs();
    const job = S.jobs.find((x) => x.id === d.jobId);
    if (job) progress.jobEvent(job);
    emit('step-done', d);
  });
  es.addEventListener('job_log', (ev) => {
    const d = JSON.parse(ev.data);
    if (d.level === 'warn') toast(d.message, 'err');
  });
  es.onerror = () => {};
}

/* ---------------- 启动 ---------------- */

on('project', () => { renderView(); renderJobs(); refreshChain(); });
on('jobs', () => { renderTopbar(); renderJobs(); });
on('chapter', () => { if (S.view === 'write') renderView(); });
on('open-drawer', () => toggleDrawer(true));
document.addEventListener('forge:open-jobs', () => toggleDrawer(true));

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast('已复制');
}

async function openPlatformExport() {
  if (!S.project) return toast('还没有作品', 'err');
  let platforms = [];
  try { platforms = (await api.platforms()).platforms || []; }
  catch (e) { return toast(e.message, 'err'); }
  if (!platforms.length) return toast('没有平台规则数据', 'err');

  const maxN = Math.max(1, ...S.chapters.map((c) => Number(c.n) || 1));
  const current = platforms.find((x) => x.id === S.project.platform) || platforms[0];
  const intro = S.project.intro || {};
  const opt = (x) => `<option value="${esc(x.id)}" ${x.id === current.id ? 'selected' : ''}>${esc(x.label)}</option>`;

  openModal(`
    <div class="row" style="justify-content:space-between;align-items:flex-start;gap:12px">
      <div><h2>导出 / 平台发布包</h2><div class="m-sub">按平台规则整理成可上传的 ZIP，并复制书名、简介、标签和避雷说明。</div></div>
      <span class="chip warn tiny">不自动登录平台</span>
    </div>
    <div class="grid-2 mt">
      <div class="card flat" style="padding:12px">
        <div class="field"><label>目标平台</label><select class="select" id="pex-platform">${platforms.map(opt).join('')}</select></div>
        <div class="grid-2 mt">
          <div class="field"><label>起始章</label><input class="input" id="pex-from" type="number" min="1" value="1" /></div>
          <div class="field"><label>结束章</label><input class="input" id="pex-to" type="number" min="1" value="${maxN}" /></div>
        </div>
        <div class="btn-row mt">
          <button class="btn" id="pex-check">发布前检查</button>
          <button class="btn primary" id="pex-download">下载平台 ZIP</button>
        </div>
        <div class="tiny muted mt" id="pex-rule-note"></div>
      </div>
      <div class="card flat" style="padding:12px">
        <div class="card-title">一键复制</div>
        <div class="row wrap">
          <button class="btn tiny" data-copy="title">书名</button>
          <button class="btn tiny" data-copy="tags">标签</button>
          <button class="btn tiny" data-copy="intro">简介</button>
          <button class="btn tiny" data-copy="blessing">书友祝福</button>
          <button class="btn tiny" data-copy="warnings">避雷说明</button>
        </div>
        <div class="flag-row mt"><span class="chip tiny">简介字数</span><span class="small">${esc(String(intro.synopsis || '').length)}</span></div>
        <div class="flag-row"><span class="chip tiny">标签数</span><span class="small">${esc(String((intro.tags || []).length))}</span></div>
        <div class="btn-row mt">
          <a class="btn tiny ghost" href="${api.exportUrl(S.project.id, 'epub')}" download>EPUB</a>
          <a class="btn tiny ghost" href="${api.exportUrl(S.project.id, 'docx')}" download>Word</a>
          <a class="btn tiny ghost" href="${api.exportUrl(S.project.id, 'md')}" download>Markdown</a>
          <a class="btn tiny ghost" href="${api.exportUrl(S.project.id, 'txt')}" download>TXT</a>
        </div>
      </div>
    </div>
    <div class="card flat mt" style="padding:12px"><div class="card-title">发布前检查</div><div id="pex-check-result" class="small muted">选平台后点「发布前检查」。</div></div>
    <div class="small muted mt">规则为本地整理，平台会调整；上传前请以作者后台当前规则为准。本工具不会自动登录、提交审核或绕过风控。</div>
    <div class="modal-foot"><button class="btn ghost" data-close>关闭</button></div>
  `, {
    wide: true,
    onMount(m) {
      const platformEl = $('#pex-platform', m);
      const fromEl = $('#pex-from', m);
      const toEl = $('#pex-to', m);
      const note = $('#pex-rule-note', m);
      const result = $('#pex-check-result', m);

      const profile = () => platforms.find((x) => x.id === platformEl.value) || platforms[0];
      const syncNote = () => {
        const p = profile();
        note.innerHTML = `<b>${esc(p.label)}</b> · 建议 ${p.minWords}–${p.maxWords} 字/章 · ${esc(p.bodyFormat)} · 封面 ${esc(p.cover)}<br/>${(p.notes || []).map((x) => `· ${esc(x)}`).join('<br/>')}`;
      };
      const range = () => ({ from: Number(fromEl.value) || 1, to: Number(toEl.value) || maxN });

      platformEl.addEventListener('change', () => { syncNote(); result.textContent = '平台已切换，重新检查。'; });
      syncNote();

      $('#pex-check', m).addEventListener('click', async () => {
        const { from, to } = range();
        try {
          const r = await api.platformCheck(S.project.id, { platform: platformEl.value, from, to });
          const issues = r.issues || [];
          result.innerHTML = `<div class="row wrap mb"><span class="chip ${r.ok ? 'ok' : 'bad'} tiny">${r.ok ? '通过' : '有硬错误'}</span><span class="small">${r.chapters} 章 · ${r.words} 字</span></div>${issues.map((x) => `<div class="flag-row"><span class="chip ${x.level === 'error' ? 'bad' : x.level === 'warning' ? 'warn' : 'plain'} tiny">${esc(x.level)}</span><span class="small"><b>${esc(x.where)}</b>：${esc(x.message)}</span></div>`).join('')}`;
        } catch (e) { toast(e.message, 'err'); }
      });

      $('#pex-download', m).addEventListener('click', () => {
        const { from, to } = range();
        const a = document.createElement('a');
        a.href = api.platformExportUrl(S.project.id, { platform: platformEl.value, from, to });
        a.download = `${S.project.title}-${profile().label}.zip`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        toast(`开始下载：${profile().label} 发布包`);
      });

      m.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => {
        const key = b.dataset.copy;
        const texts = {
          title: S.project.title || '',
          tags: (intro.tags || []).join('、'),
          intro: intro.synopsis || '',
          blessing: intro.blessing || '',
          warnings: (intro.warnings || []).map((x) => `· ${x}`).join('\n'),
        };
        copyText(texts[key] || '');
      }));
    },
  });
}

async function init() {
  // 外观先于一切渲染，避免首屏闪一下默认配色
  initAppearance();
  initFx();
  $('#brand').addEventListener('click', openLibrary);
  $('#btn-config').addEventListener('click', openConfig);
  $('#btn-appearance')?.addEventListener('click', openAppearance);
  $('#btn-jobs').addEventListener('click', () => toggleDrawer());
  $('#drawer-close').addEventListener('click', () => toggleDrawer(false));
  const soundBtn = $('#btn-sound');
  if (soundBtn) soundBtn.addEventListener('click', () => {
    sound.toggle();
    renderTopbar();
    if (sound.isEnabled()) sound.play('info');
    toast(sound.isEnabled() ? '提示音已开启' : '提示音已关闭');
  });
  const notifyBtn = $('#btn-notify');
  if (notifyBtn) notifyBtn.addEventListener('click', async () => {
    if (!notify.supported()) return toast('当前浏览器不支持桌面通知', 'err');
    if (notify.isEnabled() && notify.permission() === 'granted') {
      notify.setEnabled(false);
      renderTopbar();
      return toast('桌面通知已关闭');
    }
    const p = await notify.requestPermission();
    if (p === 'granted') {
      notify.setEnabled(true);
      renderTopbar();
      notify.test();
      toast('桌面通知已开启');
    } else {
      toast('通知权限被拒绝，请在浏览器设置里允许', 'err');
    }
  });
  $('#btn-export').addEventListener('click', () => openPlatformExport());
  window.addEventListener('hashchange', async () => {
    parseRoute();
    if (S.view === 'write' && S.n !== S.chapter?.n) await loadChapter(S.n);
    renderView();
  });
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      const mod = VIEWS[S.view];
      mod?.primary?.();
    }
  });

  try {
    await bootstrap();
    connectSSE();
    renderView();
    renderJobs();
    renderTopbar();
    if (!S.project) setTimeout(() => { if (!S.project) openLibrary(); }, 300);
    else refreshChain({ immediate: true });
  } catch (e) {
    $('#view').innerHTML = `<div class="empty"><h3>无法连接服务</h3><p>${esc(e.message)}</p></div>`;
  }
}

init();
