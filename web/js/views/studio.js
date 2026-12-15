/**
 * 对话开书：和 Agent 聊几句，拿到一张可编辑的设定卡，然后交给现有开书流水线。
 * 说明：这里只做“收集需求 + 调任务”，规则卡硬门禁、大纲闸门、审校/闭环全部沿用现有实现。
 */
import { api } from '../api.js';
import { $, $$, esc, toast, emptyState, confirmDialog } from '../ui.js';
import { S, createProject, navigate, loadProject, startTrial } from '../store.js';
import * as progress from '../progress.js';
import { openWorkReader } from './library.js';

const LS_KEY = 'novel-forge-studio';
const EXAMPLES = [
  '穿书后我成了反派的账房，每天替他平账',
  '都市：被裁当天，我替对门公司背了个锅',
  '无限流：每层楼都要交房租，我成了楼管',
];
const TIERS = [
  { id: 'skeleton', label: '只到骨架', desc: '圣经+分卷+前3章大纲（约 3–5 分钟）' },
  { id: 'chapter1', label: '骨架+第1章', desc: '自动写完第 1 章正文（约 6–10 分钟）' },
  { id: 'chapter3', label: '骨架+前3章', desc: '连写 3 章，较慢、较贵（约 20–35 分钟）' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fresh = () => ({ messages: [], brief: null, busy: false, producing: null, pid: null, dirIndex: 0, tier: 'chapter1', busyProduce: false });

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return fresh();
    return {
      ...fresh(),
      messages: Array.isArray(raw.messages) ? raw.messages.slice(-30) : [],
      brief: raw.brief || null,
      pid: raw.pid || null,
      dirIndex: Number(raw.dirIndex) || 0,
      tier: TIERS.some((t) => t.id === raw.tier) ? raw.tier : 'chapter1',
    };
  } catch { return fresh(); }
}

let state = load();
const saveSession = () => {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({ messages: state.messages.slice(-30), brief: state.brief, pid: state.pid || null, dirIndex: state.dirIndex, tier: state.tier }));
  } catch {}
};

function chatHtml() {
  if (!state.messages.length) {
    return `<div class="empty" style="padding:22px 10px">
      <div class="e-icon">墨</div>
      <h3>说一句话，我来整理设定</h3>
      <p>不用填表：把“谁、在什么处境、要付什么代价”说出来就行。我会回你一张设定卡，你改完点生成。</p>
      <div class="chat-examples">${EXAMPLES.map((e) => `<button class="chip tiny btn-chip" data-example="${esc(e)}">${esc(e)}</button>`).join('')}</div>
    </div>`;
  }
  return state.messages.map((m) => `
    <div class="chat-msg ${m.role === 'user' ? 'user' : 'assistant'}">
      <div class="chat-who">${m.role === 'user' ? '你' : '墨'}</div>
      <div class="chat-bubble">${esc(m.content)}</div>
    </div>`).join('') + (state.busy ? `
    <div class="chat-msg assistant"><div class="chat-who">墨</div><div class="chat-bubble typing"><span class="loading-dots">···</span> 正在想</div></div>` : '');
}

function briefHtml() {
  if (!state.brief) {
    return `<div class="empty" style="padding:20px 8px">
      <div class="e-icon">卡</div>
      <p>还没有设定卡。先在左边说一句想写的故事；也可以直接去完整表单。</p>
      <div class="btn-row" style="justify-content:center">
        <button class="btn sm ghost" id="st-full-empty">去完整填写</button>
        <button class="btn sm ghost" id="st-trial-empty">先看示例作品</button>
      </div>
    </div>`;
  }
  const b = state.brief;
  const genres = S.templates?.genres || [];
  const styles = S.templates?.styles || [];
  const povs = S.templates?.povs || [];
  const platforms = S.templates?.platforms || [];
  return `
    <div class="grid-2">
      <div class="field"><label>书名</label><input class="input" id="st-title" value="${esc(b.title)}" /></div>
      <div class="field"><label>计划章数</label><input class="input" id="st-chapters" type="number" step="1" min="6" max="120" value="${esc(b.chapterCount)}" /></div>
    </div>
    <div class="field"><label>一句话设定（主角+处境+代价）</label>
      <textarea class="input" id="st-premise" rows="3">${esc(b.premise)}</textarea></div>
    <div class="grid-2">
      <div class="field"><label>题材</label><select class="select" id="st-genre">
        ${genres.map((g) => `<option value="${esc(g.id)}" ${b.genre === g.id ? 'selected' : ''}>${esc(g.label)}</option>`).join('')}
      </select></div>
      <div class="field"><label>每章字数</label><input class="input" id="st-words" type="number" step="100" min="800" max="4000" value="${esc(b.wordsPerChapter)}" /></div>
    </div>
    <div class="field"><label>文风（1–2 个）</label>
      <div class="row wrap" style="gap:6px">${styles.map((s) => `<button type="button" class="chip tiny btn-chip ${b.styles.includes(s.id) ? 'on' : ''}" data-style="${esc(s.id)}">${esc(s.label)}</button>`).join('')}</div>
    </div>
    <div class="grid-2">
      <div class="field"><label>视角</label><select class="select" id="st-pov">
        ${povs.map((p) => `<option value="${esc(p.id)}" ${b.pov === p.id ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
      </select></div>
      <div class="field"><label>平台</label><select class="select" id="st-platform">
        ${platforms.map((p) => `<option value="${esc(p.id)}" ${b.platform === p.id ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
      </select></div>
    </div>
    <div class="field"><label>方向卡（决定全书往哪推）</label>
      <div class="col" style="gap:6px">
        ${(b.directions || []).map((d, i) => `
          <label class="dir-option ${state.dirIndex === i ? 'on' : ''}">
            <input type="radio" name="st-dir" value="${i}" ${state.dirIndex === i ? 'checked' : ''} style="margin-right:6px" />
            <b>${esc(d.name)}</b><span class="small muted">　${esc(d.angle || '')}</span>
            ${d.hook ? `<div class="tiny muted">${esc(d.hook)}</div>` : ''}
          </label>`).join('')}
      </div>
    </div>
    <div class="field"><label>产出到哪一步</label>
      <div class="col" style="gap:4px">
        ${TIERS.map((t) => `<label class="small" style="display:flex;gap:6px;align-items:center">
          <input type="radio" name="st-tier" value="${t.id}" ${state.tier === t.id ? 'checked' : ''} />
          <b>${esc(t.label)}</b><span class="muted">${esc(t.desc)}</span>
        </label>`).join('')}
      </div>
    </div>
    <div class="row wrap" style="gap:8px;margin-top:6px">
      <button class="btn primary" id="st-produce">按这个设定开始生成</button>
      <button class="btn ghost" id="st-full">去完整填写</button>
      <button class="btn ghost tiny" id="st-clear">重开一局</button>
    </div>
    <div class="tiny muted" style="margin-top:4px">门禁照旧：规则卡不可执行会暂停；写前大纲冲突会停下等处理，不会跳过。</div>
    <div id="st-progress" class="mt"></div>`;
}

function progressHtml() {
  const p = state.producing;
  if (!p) return '';
  const steps = p.steps || [];
  const chips = { running: '进行中', queued: '排队中', done: '已完成', failed: '失败', paused: '已暂停', cancelled: '已取消', interrupted: '已中断' };
  const stage = p.tag || '';
  const head = `<div class="row" style="justify-content:space-between;align-items:center">
    <strong class="serif">${esc(stage)}</strong>
    <span class="chip ${p.status === 'done' ? 'ok' : p.status === 'failed' ? 'bad' : p.status === 'paused' ? 'warn' : 'plain'} tiny">${esc(chips[p.status] || p.status || '')}</span>
  </div>`;
  const list = steps.length ? `<div class="job-steps mt">${steps.map((s) => `
    <div class="job-step ${s.status}">
      <span class="dot ${s.status}"></span>
      <span class="small">${esc(s.label || s.id)}</span>
      <span class="tiny muted" style="margin-left:auto">${esc(chips[s.status] || s.status)}</span>
    </div>`).join('')}</div>` : '';
  const error = p.error ? `<div class="flag-row mt" style="align-items:flex-start"><span class="chip bad tiny">需要处理</span><div class="small">${esc(String(p.error).slice(0, 600))}</div></div>` : '';
  const actions = p.status === 'done' ? `<div class="btn-row mt">
      <button class="btn primary" id="st-read">阅读</button>
      <button class="btn" id="st-next">再写一章</button>
      <button class="btn ghost" id="st-open-folder">打开目录</button>
      <button class="btn ghost" id="st-library">作品库</button>
    </div>` : p.status === 'paused' ? `<div class="btn-row mt">
      <button class="btn primary" id="st-resume">继续任务</button>
      <button class="btn" id="st-fix">去构思页处理</button>
      <button class="btn ghost" id="st-jobs">打开任务</button>
    </div>` : p.status === 'failed' ? `<div class="btn-row mt">
      <button class="btn" id="st-jobs">查看任务</button>
      <button class="btn ghost" id="st-retry">重新开始</button>
    </div>` : '';
  return `<div class="card flat" style="padding:12px">${head}${list}${error}${actions}</div>`;
}

function recentHtml() {
  return `<div id="st-recent" class="col" style="gap:4px"><div class="tiny muted">读取中…</div></div>`;
}

async function paintRecent() {
  const box = $('#st-recent');
  if (!box) return;
  try {
    const d = await api.library();
    const works = (d.works || []).slice(0, 5);
    box.innerHTML = works.length
      ? works.map((w) => `<button class="recent-work" data-open="${esc(w.pid)}">
          <span class="rw-title">${esc(w.title)}</span>
          <span class="tiny muted">${w.writtenChapters} 章 · ${w.words} 字</span>
        </button>`).join('')
      : `<div class="tiny muted">还没有落盘作品；生成完会自动出现在这里。</div>`;
    $$('.recent-work', box).forEach((b) => b.addEventListener('click', () => openWorkReader(b.dataset.open)));
  } catch {
    box.innerHTML = '<div class="tiny muted">作品库目录不可用，去设置里检查。</div>';
  }
}

function paintChat() {
  const list = $('#st-list');
  if (list) list.innerHTML = chatHtml();
  $$('[data-example]', list || document).forEach((b) => b.addEventListener('click', () => {
    const input = $('#st-input');
    if (input) { input.value = b.dataset.example; input.focus(); }
  }));
  if (list) list.scrollTop = list.scrollHeight;
}

function paintBrief() {
  const box = $('#st-brief');
  if (!box) return;
  box.innerHTML = briefHtml();
  bindBrief(box);
}

function paintProgress() {
  const box = $('#st-progress');
  if (box) box.innerHTML = progressHtml();
  bindProgress();
}

function readBriefForm(root) {
  const title = $('#st-title', root)?.value.trim() || '';
  const premise = $('#st-premise', root)?.value.trim() || '';
  if (!title) { toast('书名不能为空', 'err'); return null; }
  if (!premise) { toast('一句话设定不能为空', 'err'); return null; }
  const styles = $$('[data-style].on', root).map((b) => b.dataset.style);
  const b = state.brief || {};
  return {
    ...b,
    title,
    premise,
    genre: $('#st-genre', root)?.value || b.genre,
    styles: styles.length ? styles : b.styles,
    pov: $('#st-pov', root)?.value || b.pov,
    platform: $('#st-platform', root)?.value || b.platform,
    chapterCount: Math.max(6, Math.min(120, Number($('#st-chapters', root)?.value) || 12)),
    wordsPerChapter: Math.max(800, Math.min(4000, Number($('#st-words', root)?.value) || 1400)),
    directions: b.directions || [],
  };
}

async function poll(pid, jobId, tag, limitMs = 45 * 60 * 1000) {
  state.producing = { pid, jobId, tag, status: 'running', steps: [], error: '' };
  paintProgress();
  const t0 = Date.now();
  while (Date.now() - t0 < limitMs) {
    await sleep(1200);
    let job;
    try { job = (await api.jobs(pid)).jobs.find((x) => x.id === jobId); } catch { continue; }
    if (!job) continue;
    state.producing = {
      ...state.producing,
      status: job.status,
      steps: (job.steps || []).map((s) => ({ id: s.id, label: s.label, status: s.status })),
      error: job.error || '',
      cost: job.cost || 0,
    };
    paintProgress();
    if (['done', 'failed', 'paused', 'cancelled', 'interrupted'].includes(job.status)) return job;
  }
  throw new Error(`${tag}超时`);
}

async function produce(root) {
  if (state.busyProduce) return;
  if (state.pid && state.producing?.status === 'done') {
    const ok = await confirmDialog('再生成一本？', '当前设定已经生成过一本；再点会新建一部同名作品（不会覆盖已有的）。', { okText: '再生成一本' });
    if (!ok) return;
  }
  const b = readBriefForm(root);
  if (!b) return;
  state.busyProduce = true;
  state.producing = { tag: '创建项目', status: 'running', steps: [], error: '' };
  paintProgress();
  try {
    const p = await createProject({
      title: b.title, premise: b.premise, genre: b.genre, styles: b.styles, pov: b.pov, tense: b.tense || 'past',
      platform: b.platform, namingStyle: 'shortdrama',
      lengthPlan: { targetChapters: b.chapterCount, wordsPerChapter: b.wordsPerChapter, volumes: 1 },
      settings: { ...(b.settings || {}), autoLoop: b.settings?.autoLoop !== false, goldenThree: true },
    });
    state.pid = p.id;
    state.brief = { ...b, chapterCount: b.chapterCount, wordsPerChapter: b.wordsPerChapter };
    saveSession();
    const dir = (b.directions || [])[state.dirIndex] || (b.directions || [])[0] || { name: '按设定开书', angle: b.premise };
    const bs = await api.createJob(p.id, { type: 'bootstrap', direction: dir, outlineCount: 3 });
    const boot = await poll(p.id, bs.job.id, '一键开书');
    if (boot.status !== 'done') return;
    if (state.tier !== 'skeleton') {
      const to = state.tier === 'chapter3' ? 3 : 1;
      const bw = await api.createJob(p.id, { type: 'batch-write', from: 1, to, options: { drafts: 1, review: true, chronicle: true } });
      await poll(p.id, bw.job.id, `批量写第 1–${to} 章`);
    } else {
      state.producing = { ...state.producing, status: 'done', error: '', steps: state.producing.steps || [] };
      paintProgress();
    }
    toast('生成完成');
  } catch (e) {
    state.producing = { ...(state.producing || {}), status: 'failed', error: e.message };
    paintProgress();
    toast(e.message, 'err');
  } finally {
    state.busyProduce = false;
    paintRecent();
  }
}

async function resumeTask() {
  const p = state.producing;
  if (!p?.jobId) return;
  try {
    await api.resumeJob(p.jobId);
    const job = await poll(p.pid, p.jobId, p.tag || '继续任务');
    if (job.status === 'done') { toast('任务已完成'); paintRecent(); }
  } catch (e) { toast(e.message, 'err'); }
}

async function nextChapter() {
  const pid = state.pid;
  if (!pid) return;
  try {
    const meta = await api.chapters(pid);
    const written = (meta.chapters || []).filter((c) => c.wordCount > 0);
    const next = Math.max(0, ...written.map((c) => c.n)) + 1;
    const target = Number(state.brief?.chapterCount) || 12;
    if (next > target) return toast('已经写到计划章数上限', '');
    const bw = await api.createJob(pid, { type: 'batch-write', from: next, to: next, options: { drafts: 1, review: true, chronicle: true } });
    const job = await poll(pid, bw.job.id, `第 ${next} 章`);
    if (job.status === 'done') { toast(`第 ${next} 章完成`); paintRecent(); }
  } catch (e) { toast(e.message, 'err'); }
}

function bindProgress() {
  $('#st-resume')?.addEventListener('click', resumeTask);
  $('#st-fix')?.addEventListener('click', () => { location.hash = '#concept'; });
  $('#st-jobs')?.addEventListener('click', () => { toggleJobsDrawer(); });
  $('#st-retry')?.addEventListener('click', () => { state.producing = null; paintProgress(); });
  $('#st-read')?.addEventListener('click', () => { if (state.pid) openWorkReader(state.pid); });
  $('#st-next')?.addEventListener('click', nextChapter);
  $('#st-open-folder')?.addEventListener('click', async () => {
    if (!state.pid) return;
    try { await api.libraryOpen(state.pid); } catch (e) { toast(e.message, 'err'); }
  });
  $('#st-library')?.addEventListener('click', () => { location.hash = '#library'; });
}

function toggleJobsDrawer() {
  $('#btn-jobs')?.click();
}

async function openFullForm() {
  try {
    if (state.pid) {
      await loadProject(state.pid);
      location.hash = '#concept';
      return;
    }
    const root = $('#view');
    const b = state.brief ? readBriefForm(root) : null;
    if (!b) { location.hash = '#concept'; return; }
    const p = await createProject({
      title: b.title, premise: b.premise, genre: b.genre, styles: b.styles, pov: b.pov, tense: b.tense || 'past',
      platform: b.platform, namingStyle: 'shortdrama',
      lengthPlan: { targetChapters: b.chapterCount, wordsPerChapter: b.wordsPerChapter, volumes: 1 },
      settings: { ...(b.settings || {}), goldenThree: true },
    });
    state.pid = p.id;
    toast('已按设定卡建好作品，去构思页继续');
    location.hash = '#concept';
  } catch (e) { toast(e.message, 'err'); }
}

function bindBrief(root) {
  $$('[data-style]', root).forEach((b) => b.addEventListener('click', () => {
    const on = b.classList.contains('on');
    const count = $$('[data-style].on', root).length;
    if (!on && count >= 2) return toast('文风最多选 2 个', '');
    b.classList.toggle('on', !on);
  }));
  $$('input[name="st-dir"]', root).forEach((r) => r.addEventListener('change', () => {
    state.dirIndex = Number(r.value) || 0;
    saveSession();
    paintBrief();
  }));
  $$('input[name="st-tier"]', root).forEach((r) => r.addEventListener('change', () => {
    state.tier = r.value;
    saveSession();
  }));
  $('#st-produce', root)?.addEventListener('click', () => produce(root));
  $('#st-full', root)?.addEventListener('click', openFullForm);
  $('#st-full-empty')?.addEventListener('click', openFullForm);
  $('#st-trial-empty')?.addEventListener('click', (e) => loadTrial(e.currentTarget));
  $('#st-clear', root)?.addEventListener('click', () => {
    state = fresh();
    saveSession();
    render($('#view'));
  });
}

async function send() {
  if (state.busy) return;
  const input = $('#st-input');
  const text = String(input?.value || '').trim();
  if (!text) return;
  input.value = '';
  state.messages.push({ role: 'user', content: text });
  state.busy = true;
  saveSession();
  paintChat();
  try {
    const r = await progress.track('开书策划', () => api.chatTurn({ messages: state.messages }), { detail: '整理设定卡' });
    state.messages.push({ role: 'assistant', content: r.reply || '（没听清，再说一句？）' });
    if (r.ready && r.brief) {
      state.brief = r.brief;
      state.dirIndex = 0;
      if (!state.pid) state.tier = state.tier || 'chapter1';
      toast('设定卡整理好了，可以在右边改');
    }
    if (r.warnings?.length) toast(r.warnings[0], '');
  } catch (e) {
    state.messages.push({ role: 'assistant', content: `（Agent 暂时没接上：${e.message}）` });
    toast(e.message, 'err');
  } finally {
    state.busy = false;
    saveSession();
    paintChat();
    paintBrief();
  }
}

async function loadTrial(btn) {
  const old = btn?.textContent || '';
  if (btn) { btn.disabled = true; btn.textContent = '载入示例中…'; }
  try {
    const r = await startTrial();
    toast(`已载入示例作品《${r.project.title}》，这是第 1 章`, 'ok');
  } catch (e) {
    toast(e.message, 'err');
    if (btn) { btn.disabled = false; btn.textContent = old; }
  }
}

export function render(root) {
  const isMock = S.config?.config?.provider === 'mock';
  const trialBanner = isMock ? `<div class="trial-banner">
    <div><strong>试用模式</strong> · 当前用内置演示模型（不调用真实 API），正文是演练模板；想看真实文笔，去设置里切真实接口。</div>
    <div class="btn-row">
      <button class="btn sm" id="st-trial-seed">载入示例作品</button>
      <button class="btn sm ghost" id="st-trial-settings">切真实模型</button>
    </div>
  </div>` : '';
  root.innerHTML = `${trialBanner}
    <div class="studio-layout">
      <section class="card studio-chat">
        <div class="section-head">
          <div><h2>对话开书</h2><div class="sub">说一句想法，Agent 回你一张设定卡；确认后走现有开书流水线。</div></div>
          <span class="chip plain tiny">门禁照旧</span>
        </div>
        <div class="chat-list" id="st-list">${chatHtml()}</div>
        <div class="chat-composer">
          <textarea class="input" id="st-input" rows="1" placeholder="例如：穿书后我成了反派的账房，每天替他平账（Enter 发送）"></textarea>
          <button class="btn primary" id="st-send">发送</button>
        </div>
        <div class="tiny muted" style="margin-top:6px">Agent 只会整理设定；生成、审校、门禁都在后端按原规则执行。</div>
      </section>
      <aside class="card studio-side">
        <div class="section-head" style="margin-bottom:8px">
          <strong class="serif">设定卡</strong>
          <span class="chip tiny plain" id="st-status">${state.brief ? '可编辑' : '待生成'}</span>
        </div>
        <div id="st-brief">${briefHtml()}</div>
        <div class="hr"></div>
        <div class="row" style="justify-content:space-between">
          <strong class="serif">最近生成</strong>
          <a class="tiny muted" href="#library">作品库 →</a>
        </div>
        ${recentHtml()}
      </aside>
    </div>`;
  paintChat();
  bindBrief($('#st-brief'));
  paintProgress();
  paintRecent();
  $('#st-send')?.addEventListener('click', send);
  $('#st-trial-seed')?.addEventListener('click', (e) => loadTrial(e.currentTarget));
  $('#st-trial-settings')?.addEventListener('click', () => $('#btn-config')?.click());
  const input = $('#st-input');
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  });
  input?.focus();
}

export function primary() {
  if (state.producing?.status === 'done' && state.pid) return openWorkReader(state.pid);
  if (state.brief) return produce($('#view'));
  $('#st-input')?.focus();
  toast('先说说想写的故事，再点生成', '');
}
