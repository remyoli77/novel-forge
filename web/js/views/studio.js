/**
 * 对话 / 书稿助手：
 * - 新书上下文：说一句想法 → 可编辑设定卡 → 复用 bootstrap / batch-write 开书；
 * - 当前书上下文：挂在当前作品上，能诊断问题、改设定与圣经、列大纲、写/修章节、
 *   处理暂停/冲突任务并继续——不会把当前书的话当成新书。
 * 门禁不变：所有动作由后端助手调用现有 agents/pipeline，不跳过校验。
 */
import { api } from '../api.js';
import { $, $$, esc, toast, confirmDialog } from '../ui.js';
import { S, on, createProject, navigate, loadProject, startTrial } from '../store.js';
import * as progress from '../progress.js';
import { openWorkReader } from './library.js';

const LS_KEY = 'novel-forge-studio';
const NEW_KEY = '__new__';
const EXAMPLES = [
  '穿书后我成了反派的账房，每天替他平账',
  '都市：被裁当天，我替对门公司背了个锅',
  '无限流：每层楼都要交房租，我成了楼管',
];
const BOOK_EXAMPLES = [
  '诊断这本书：现在有什么问题？',
  '写下一章',
  '生成下一章大纲',
  '帮我把暂停的任务处理掉并继续',
  '检查规则卡和账本',
];
const TIERS = [
  { id: 'skeleton', label: '只到骨架', desc: '圣经+分卷+前3章大纲（约 3–5 分钟）' },
  { id: 'chapter1', label: '骨架+第1章', desc: '自动写完第 1 章正文（约 6–10 分钟）' },
  { id: 'chapter3', label: '骨架+前3章', desc: '连写 3 章，较慢、较贵（约 20–35 分钟）' },
];

const ACTION_LABELS = {
  none: '组织回答', diagnose: '体检当前作品', new_book: '切换到新书开书',
  patch_project: '更新作品设定', update_bible: '更新设定圣经', generate_directions: '换一批构思方向',
  generate_bible: '生成全书圣经', generate_volumes: '生成分卷规划', generate_rulebook: '生成规则卡', relabel_rulebook: '整理规则卡标签',
  check_rules: '检查规则卡与账本', outline_one: '生成章节大纲', outline_batch: '批量生成大纲',
  outline_repair: '修复章节大纲冲突', write_chapter: '写章节正文', next_chapter: '写下一章',
  batch_write: '批量写章节', repair_chapter: '定点修复章节', review_chapter: '重新审校章节',
  resume_job: '继续任务', resolve_conflict: '自动处理冲突并继续', cancel_job: '取消任务',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fresh = () => ({
  mode: null, pid: null, lastGlobalPid: null, messages: [], histories: {}, brief: null, busy: false,
  producing: null, dirIndex: 0, tier: 'chapter1', busyProduce: false,
  diagnosis: null, diagnosisPid: null, jobs: [], live: null,
  autoLoopActive: false, abortAuto: false,
});
const state = fresh();
let loaded = false;
let liveTimer = null;
state.following = new Set();

const ctxKey = () => (state.mode === 'book' && state.pid ? state.pid : NEW_KEY);

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return;
    state.mode = raw.mode === 'new' || raw.mode === 'book' ? raw.mode : null;
    state.pid = raw.pid || null;
    state.lastGlobalPid = raw.lastGlobalPid || null;
    state.brief = raw.brief || null;
    state.dirIndex = Number(raw.dirIndex) || 0;
    state.tier = TIERS.some((t) => t.id === raw.tier) ? raw.tier : 'chapter1';
    const histories = {};
    if (raw.histories && typeof raw.histories === 'object') {
      for (const [k, v] of Object.entries(raw.histories)) if (Array.isArray(v)) histories[k] = v.slice(-40);
    }
    if (Array.isArray(raw.messages) && raw.messages.length) {
      const k = raw.pid || NEW_KEY;
      if (!histories[k]?.length) histories[k] = raw.messages.slice(-40);
    }
    Object.assign(state, { histories, messages: (histories[ctxKey()] || []).slice(-40) });
  } catch {}
}

function saveSession() {
  try {
    state.histories[ctxKey()] = state.messages.slice(-40);
    const keys = Object.keys(state.histories);
    if (keys.length > 8) for (const k of keys.slice(0, keys.length - 8)) delete state.histories[k];
    localStorage.setItem(LS_KEY, JSON.stringify({
      mode: state.mode, pid: state.pid, lastGlobalPid: state.lastGlobalPid, messages: state.messages.slice(-40),
      histories: state.histories, brief: state.brief, dirIndex: state.dirIndex, tier: state.tier,
    }));
  } catch {}
}

/** 进入页面时决定上下文：若全局当前作品发生了新建/切换，自动解除“新开一本”锁定并绑定到新作品。 */
function resolveContext() {
  if (!loaded) { load(); loaded = true; }
  const globalPid = S.project?.id || null;
  const globalChanged = !!globalPid && globalPid !== state.lastGlobalPid;
  if (state.mode === 'new' && !globalChanged) { state.pid = null; return; }
  if (S.project) {
    if (state.mode === 'book' && state.pid === S.project.id) {
      state.lastGlobalPid = globalPid;
      return;
    }
    if (state.mode === 'book' && state.pid) state.histories[state.pid] = state.messages.slice(-40);
    else if (state.mode === 'new') state.histories[NEW_KEY] = state.messages.slice(-40);
    state.mode = 'book';
    state.pid = S.project.id;
    state.lastGlobalPid = globalPid;
    state.messages = (state.histories[state.pid] || []).slice(-40);
    state.diagnosis = null; state.diagnosisPid = null; state.producing = null;
    saveSession();
  } else if (state.mode !== 'new') {
    if (state.mode === 'book' && state.pid) state.histories[state.pid] = state.messages.slice(-40);
    state.mode = 'new'; state.pid = null; state.lastGlobalPid = null;
    state.messages = (state.histories[NEW_KEY] || []).slice(-40);
    state.producing = null; state.diagnosis = null; state.diagnosisPid = null;
  }
}

// 监听全局项目新建/切换：人工新建长篇或从项目库切换作品后，对话页自动同步到新作品
on('project', () => {
  const globalPid = S.project?.id || null;
  if (!globalPid || globalPid === state.lastGlobalPid) return;
  if (!loaded) { load(); loaded = true; }
  if (state.mode === 'book' && state.pid) state.histories[state.pid] = state.messages.slice(-40);
  else if (state.mode === 'new') state.histories[NEW_KEY] = state.messages.slice(-40);
  state.mode = 'book';
  state.pid = globalPid;
  state.lastGlobalPid = globalPid;
  state.messages = (state.histories[globalPid] || []).slice(-40);
  state.diagnosis = null; state.diagnosisPid = null; state.producing = null;
  saveSession();
  if (S.view === 'studio') {
    const viewEl = $('#view');
    if (viewEl) render(viewEl);
  }
});

function pushMessage(pid, msg) {
  const key = pid || NEW_KEY;
  if ((state.mode === 'book' && state.pid === pid) || (state.mode === 'new' && !pid)) {
    state.messages.push(msg);
    state.messages = state.messages.slice(-40);
    saveSession();
    paintChat();
    return;
  }
  const arr = (state.histories[key] || []).slice(-40);
  arr.push(msg);
  state.histories[key] = arr.slice(-40);
  saveSession();
}

/* ---------------- 对话里的实时处理进度（规划 / 同步动作 / 任务） ---------------- */

const fmtSecs = (start) => Math.max(0, Math.floor((Date.now() - start) / 1000));

function liveVisible() {
  const L = state.live;
  if (!L) return null;
  if (L.pid && state.mode === 'book' && state.pid !== L.pid) return null;
  if (!L.pid && state.mode !== 'new') return null;
  return L;
}

function liveHtml() {
  const L = liveVisible();
  if (!L) return '';
  const secs = fmtSecs(L.startedAt);
  const stopBtn = state.autoLoopActive
    ? `<button class="btn sm ghost" id="st-stop-auto" ${state.abortAuto ? 'disabled' : ''}>${state.abortAuto ? '本轮结束后停止' : '停止自动继续'}</button>`
    : '';
  if (L.kind === 'job') {
    const chips = { running: '进行中', queued: '排队中', done: '已完成', paused: '已暂停', failed: '失败', cancelled: '已取消', interrupted: '已中断' };
    const steps = L.steps || [];
    const done = steps.filter((s) => ['done', 'skipped'].includes(s.status)).length;
    const total = steps.length;
    const pct = total ? Math.round((done / total) * 100) : null;
    const active = ['queued', 'running'].includes(L.status);
    const spinner = active ? '<span class="live-spin"></span>' : '';
    const meta = total
      ? `${done}/${total} 步${L.status === 'running' ? ` · 正在执行${steps.find((s) => s.status === 'running') ? `：${steps.find((s) => s.status === 'running').label}` : ''}` : ''}`
      : (L.detail || (L.status === 'queued' ? '任务已提交，正在排队…' : '正在读取任务状态…'));
    return `<div class="chat-msg assistant">
      <div class="chat-who">墨</div>
      <div class="chat-bubble live job ${esc(L.status || 'running')}">
        <div class="live-head">${spinner}<strong>${esc(L.title || '任务')}</strong><span class="chip ${L.status === 'done' ? 'ok' : L.status === 'paused' ? 'warn' : L.status === 'failed' ? 'bad' : 'plain'} tiny">${esc(chips[L.status] || L.status || '')}</span><span class="live-time">${secs}s</span>${stopBtn}</div>
        <div class="live-bar ${pct == null || L.status === 'queued' ? 'indeterminate' : ''}"><i style="${pct == null || L.status === 'queued' ? '' : `width:${pct}%`}"></i></div>
        <div class="live-meta tiny muted">${esc(meta)}</div>
        ${total ? `<div class="live-steps">${steps.slice(0, 8).map((s) => `<div class="live-step ${esc(s.status || 'pending')}"><span class="dot ${esc(s.status || 'pending')}"></span><span class="live-step-label">${esc(s.label || s.id)}</span><span class="tiny muted">${esc(chips[s.status] || s.status || '')}</span></div>`).join('')}${steps.length > 8 ? `<div class="tiny muted">还有 ${steps.length - 8} 步…</div>` : ''}</div>` : ''}
        ${L.error ? `<div class="live-error tiny">${esc(String(L.error).slice(0, 240))}</div>` : ''}
      </div>
    </div>`;
  }
  return `<div class="chat-msg assistant">
    <div class="chat-who">墨</div>
    <div class="chat-bubble live plan">
      <div class="live-head"><span class="live-spin"></span><strong>${esc(L.stage || '正在理解你的请求…')}</strong><span class="live-time">${secs}s</span>${stopBtn}</div>
      <div class="live-bar indeterminate"><i></i></div>
      <div class="live-meta tiny muted">${esc(L.detail || '助手正在处理，请稍候；完成、暂停或失败都会显示在这里')}</div>
    </div>
  </div>`;
}

function bindLiveActions() {
  const btn = $('#st-stop-auto');
  if (!btn || btn.dataset.bound) return;
  btn.dataset.bound = '1';
  btn.addEventListener('click', () => {
    state.abortAuto = true;
    btn.disabled = true;
    btn.textContent = '本轮结束后停止';
    toast('已收到停止请求，本轮动作结束后将停止自动继续', '');
  });
}

function paintLive() {
  const slot = $('#st-live-slot');
  if (slot) {
    slot.innerHTML = liveHtml();
    bindLiveActions();
    const list = $('#st-list');
    if (list) list.scrollTop = list.scrollHeight;
  }
}

function ensureLiveTick() {
  if (liveTimer) return;
  liveTimer = setInterval(() => {
    if (!state.live) { clearInterval(liveTimer); liveTimer = null; return; }
    $$('.chat-bubble.live .live-time').forEach((el) => { el.textContent = `${fmtSecs(state.live.startedAt)}s`; });
  }, 500);
}

function startLive(pid, stage, detail = '') {
  state.live = { pid: pid || null, kind: 'plan', stage, detail, startedAt: Date.now() };
  ensureLiveTick();
  paintChat();
}

function updateLive(stage, detail) {
  if (!state.live || state.live.kind !== 'plan') return;
  if (stage) state.live.stage = stage;
  if (detail !== undefined) state.live.detail = detail;
  paintLive();
}

function setLiveJob(pid, job, tag) {
  const prev = state.live && state.live.kind === 'job' && state.live.jobId === job.id ? state.live : null;
  state.live = {
    pid: pid || null, kind: 'job', jobId: job.id,
    title: tag || job.title || job.type || '任务',
    status: job.status || 'queued',
    steps: (job.steps || []).map((s) => ({ id: s.id, label: s.label || s.id, status: s.status })),
    error: job.error || '',
    startedAt: prev?.startedAt || Date.now(),
  };
  ensureLiveTick();
  paintLive();
}

function syncLiveJob(job) {
  if (!state.live || state.live.kind !== 'job' || state.live.jobId !== job.id) return;
  const steps = (job.steps || []).map((s) => ({ id: s.id, label: s.label || s.id, status: s.status }));
  if (steps.length) state.live.steps = steps;
  if (job.status) state.live.status = job.status;
  state.live.error = job.error || '';
  paintLive();
}

function clearLive() {
  if (!state.live) return;
  state.live = null;
  paintLive();
}

function clearLiveJob(jobId) {
  if (state.live && state.live.kind === 'job' && state.live.jobId === jobId) {
    state.live = null;
    paintLive();
  }
}

function chatHtml() {
  const live = liveVisible();
  if (!state.messages.length && !live) {
    const isBook = state.mode === 'book';
    const examples = isBook ? BOOK_EXAMPLES : EXAMPLES;
    const title = isBook ? `正在处理《${esc(S.project?.title || '当前作品')}》` : '说一句话，我来整理设定';
    const desc = isBook
      ? '可以直接说：第 2 章为什么被拦下？ / 帮我把暂停的任务修好并继续 / 写下一章 / 把主题改成……'
      : '不用填表：把“谁、在什么处境、要付什么代价”说出来就行。我会回你一张设定卡，你改完点生成。';
    return `<div class="empty" style="padding:22px 10px">
      <div class="e-icon">墨</div>
      <h3>${title}</h3>
      <p>${desc}</p>
      <div class="chat-examples">${examples.map((e) => `<button class="chip tiny btn-chip" data-example="${esc(e)}">${esc(e)}</button>`).join('')}</div>
    </div>`;
  }
  return state.messages.map((m) => `
    <div class="chat-msg ${m.role === 'user' ? 'user' : 'assistant'}">
      <div class="chat-who">${m.role === 'user' ? '你' : '墨'}</div>
      <div class="chat-bubble">${esc(m.content)}</div>
    </div>`).join('') + `<div id="st-live-slot">${liveHtml()}</div>`;
}

function contextHtml() {
  const isBook = state.mode === 'book' && !!state.pid;
  const opts = (S.projects || []).map((p) => `<option value="${esc(p.id)}" ${isBook && state.pid === p.id ? 'selected' : ''}>${esc(p.title)}</option>`).join('');
  const cur = isBook && S.project?.id === state.pid ? S.project : null;
  const meta = cur ? `${esc(cur.genre || '')} · ${cur.lengthPlan?.targetChapters || 0} 章计划` : '';
  return `<div class="studio-ctx">
    <div class="row wrap" style="gap:8px;align-items:center">
      <span class="tiny muted">处理对象</span>
      <select class="select" id="st-ctx-select" style="max-width:300px;padding:5px 8px;font-size:12px">
        ${opts}
        <option value="${NEW_KEY}" ${!isBook ? 'selected' : ''}>＋ 新开一本</option>
      </select>
      ${isBook ? `<span class="chip acc tiny">当前书</span>${meta ? `<span class="tiny muted">${meta}</span>` : ''}` : '<span class="tiny muted">说一句想法，先出设定卡</span>'}
    </div>
    <div class="tiny muted" style="margin-top:4px">${isBook
      ? '对话只作用于当前这本：改设定、列大纲、修冲突、写/修章节；不会另开一本。要新书请在左边选「＋ 新开一本」。'
      : '新书对话：说一句想法 → 设定卡 → 开书。生成过一本后，回到这里会自动接着那本书聊。'}</div>
  </div>`;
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
      <div class="field">
        <div class="row" style="justify-content:space-between;align-items:center">
          <label style="margin:0">书名</label>
          <button class="btn tiny ghost" type="button" id="st-reroll-title" style="padding:1px 6px;font-size:11px">换个顺口书名</button>
        </div>
        <input class="input" id="st-title" value="${esc(b.title)}" />
      </div>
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

/* ---------------- 当前书右侧面板 ---------------- */

function buildQuickPrompts(d) {
  if (!d) return [];
  const stats = d.stats || {};
  const issues = d.issues || [];
  const list = [];
  const find = (code) => issues.find((x) => x.code === code);
  const paused = find('job_paused') || find('job_failed');
  if (paused) list.push({ label: '自动处理冲突并继续', prompt: '帮我把暂停的任务处理掉并继续' });
  if (!stats.hasBible) list.push({ label: '生成全书圣经', prompt: '生成全书圣经' });
  else if (!stats.hasRulebook) list.push({ label: '生成规则卡', prompt: '生成规则卡' });
  const missing = find('missing_outline');
  if (missing) list.push({ label: `列第${missing.chapter}章大纲`, prompt: `生成第${missing.chapter}章大纲` });
  const conflict = find('outline_rule_conflict') || find('outline_logic_high');
  if (conflict) list.push({ label: `重建第${conflict.chapter}章大纲`, prompt: `重建第${conflict.chapter}章大纲` });
  const low = find('chapter_low_score') || find('chapter_high_issues');
  if (low) list.push({ label: `修复第${low.chapter}章`, prompt: `修一下第${low.chapter}章` });
  if (stats.writtenChapters < stats.targetChapters) list.push({ label: '写下一章', prompt: '写下一章' });
  list.push({ label: '检查规则卡', prompt: '检查规则卡和账本' });
  list.push({ label: '诊断全书', prompt: '诊断这本书：现在有什么问题？' });
  return list.slice(0, 6);
}

function bookPanelHtml() {
  const d = state.diagnosis && state.diagnosis.projectId === state.pid ? state.diagnosis : null;
  const cur = S.project && S.project.id === state.pid ? S.project : null;
  const title = d?.title || cur?.title || '当前作品';
  const premise = d?.premise || cur?.premise || '';
  const stats = d?.stats;
  const issues = d?.issues || [];
  const quick = buildQuickPrompts(d);
  const chipCls = { error: 'bad', warn: 'warn', info: 'plain' };
  const label = { error: '冲突', warn: '提醒', info: '信息' };
  const issueHtml = !d
    ? '<div class="tiny muted">正在体检当前作品…</div>'
    : issues.length
      ? `<div class="issue-list">${issues.slice(0, 5).map((x) => `<div class="issue-row ${esc(x.severity || 'warn')}">
          <div class="row" style="gap:6px;align-items:center"><span class="chip ${chipCls[x.severity] || 'plain'} tiny">${label[x.severity] || '提醒'}</span><strong class="small">${esc(x.title)}</strong></div>
          ${x.detail ? `<div class="tiny muted mt2">${esc(String(x.detail).slice(0, 200))}</div>` : ''}
        </div>`).join('')}${issues.length > 5 ? `<div class="tiny muted">还有 ${issues.length - 5} 项…</div>` : ''}</div>`
      : '<div class="tiny muted">目前没有发现规则冲突、低分章节或暂停任务。</div>';
  return `<div class="book-panel">
    <div class="row" style="justify-content:space-between;align-items:flex-start;gap:8px">
      <div style="min-width:0"><strong class="serif" style="font-size:15px">${esc(title)}</strong>
        <div class="tiny muted" style="margin-top:2px">${esc(String(premise).slice(0, 80))}</div></div>
      ${d?.trial ? '<span class="chip plain tiny">示例书</span>' : ''}
    </div>
    ${stats ? `<div class="row wrap" style="gap:6px;margin-top:8px">
      <span class="chip tiny">已写 ${stats.writtenChapters}/${stats.targetChapters} 章</span>
      <span class="chip tiny">${stats.words} 字</span>
      <span class="chip tiny ${stats.hasBible ? 'ok' : 'warn'}">圣经${stats.hasBible ? '✓' : '缺'}</span>
      <span class="chip tiny ${stats.hasRulebook ? 'ok' : 'warn'}">规则卡${stats.hasRulebook ? '✓' : '缺'}</span>
      ${stats.volumes ? `<span class="chip tiny">${stats.volumes} 卷</span>` : ''}
    </div>` : ''}
    <div class="hr"></div>
    <div class="row" style="justify-content:space-between"><strong class="serif">需要处理</strong><span class="tiny muted">${d ? `${issues.length} 项` : ''}</span></div>
    <div id="st-issues" style="margin-top:6px">${issueHtml}</div>
    <div id="st-quick" class="row wrap" style="gap:6px;margin-top:10px">
      ${quick.map((q) => `<button class="chip tiny btn-chip" data-st-prompt="${esc(q.prompt)}">${esc(q.label)}</button>`).join('')}
    </div>
  </div>`;
}

function paintBookPanel() {
  const box = $('#st-book');
  if (!box) return;
  box.innerHTML = bookPanelHtml();
  $$('[data-st-prompt]', box).forEach((b) => b.addEventListener('click', () => sendPreset(b.dataset.stPrompt)));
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
      : '<div class="tiny muted">还没有落盘作品；生成完会自动出现在这里。</div>';
    $$('.recent-work', box).forEach((b) => b.addEventListener('click', () => openWorkReader(b.dataset.open)));
  } catch {
    box.innerHTML = '<div class="tiny muted">作品库目录不可用，去设置里检查。</div>';
  }
}

function jobToProducing(job, diag) {
  return {
    pid: job.projectId || state.pid,
    jobId: job.id,
    tag: job.title || job.type || '任务',
    status: job.status,
    steps: (job.steps || []).map((s) => ({ id: s.id, label: s.label || s.id, status: s.status })),
    error: job.error || '',
    cost: job.cost || 0,
  };
}

function progressHtml() {
  const p = state.producing;
  if (!p) return '';
  if (p.pid && state.mode === 'book' && state.pid && p.pid !== state.pid) return '';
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
      <button class="btn primary" id="st-resolve">让助手处理并继续</button>
      <button class="btn" id="st-resume">直接继续任务</button>
      <button class="btn ghost" id="st-jobs">打开任务</button>
    </div>` : p.status === 'failed' ? `<div class="btn-row mt">
      <button class="btn primary" id="st-resolve">让助手诊断处理</button>
      <button class="btn" id="st-jobs">查看任务</button>
      <button class="btn ghost" id="st-retry">关闭提示</button>
    </div>` : '';
  return `<div class="card flat" style="padding:12px">${head}${list}${error}${actions}</div>`;
}

function paintProgress() {
  const box = $('#st-progress');
  if (!box) return;
  box.innerHTML = progressHtml();
  bindProgress();
}

function bindProgress() {
  $('#st-resolve')?.addEventListener('click', () => {
    const paused = state.producing?.status === 'paused';
    sendPreset(paused ? '帮我把暂停的任务处理掉并继续' : '诊断这本书：现在有什么问题？');
  });
  $('#st-resume')?.addEventListener('click', resumeTask);
  $('#st-jobs')?.addEventListener('click', () => $('#btn-jobs')?.click());
  $('#st-retry')?.addEventListener('click', () => { state.producing = null; paintProgress(); });
  $('#st-read')?.addEventListener('click', () => { if (state.pid) openWorkReader(state.pid); });
  $('#st-next')?.addEventListener('click', nextChapter);
  $('#st-open-folder')?.addEventListener('click', async () => {
    if (!state.pid) return;
    try { await api.libraryOpen(state.pid); } catch (e) { toast(e.message, 'err'); }
  });
  $('#st-library')?.addEventListener('click', () => { location.hash = '#library'; });
}

function paintChat() {
  const list = $('#st-list');
  if (list) list.innerHTML = chatHtml();
  bindLiveActions();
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

/* ---------------- 上下文切换 ---------------- */

async function switchContext(key) {
  saveSession();
  state.producing = null;
  state.diagnosis = null; state.diagnosisPid = null; state.jobs = [];
  if (key === NEW_KEY) {
    state.mode = 'new'; state.pid = null; state.lastGlobalPid = S.project?.id || null;
    state.messages = (state.histories[NEW_KEY] || []).slice(-40);
    saveSession();
    render($('#view'));
    return;
  }
  state.mode = 'book'; state.pid = key;
  state.messages = (state.histories[key] || []).slice(-40);
  saveSession();
  try {
    await loadProject(key);
    // loadProject 的 project 事件会触发 renderView；保证上下文已经切换完
    if (S.project?.id === key && !$('#st-ctx-select')) render($('#view'));
  } catch (e) { toast(e.message, 'err'); }
}

/* ---------------- 任务轮询 ---------------- */

async function poll(pid, jobId, tag, limitMs = 45 * 60 * 1000) {
  const t0 = Date.now();
  while (Date.now() - t0 < limitMs) {
    await sleep(1200);
    let job;
    try { job = (await api.jobs(pid)).jobs.find((x) => x.id === jobId); } catch { continue; }
    if (!job) continue;
    if (state.mode === 'book' && state.pid === pid) {
      state.producing = { ...jobToProducing(job, state.diagnosis), tag: tag || job.title || '任务' };
      paintProgress();
      syncLiveJob(job);
    }
    if (['done', 'failed', 'paused', 'cancelled', 'interrupted'].includes(job.status)) return job;
  }
  throw new Error(`${tag || '任务'}超时`);
}

async function runJob(pid, jobId, tag) {
  if (state.following.has(jobId)) return null;
  state.following.add(jobId);
  if (state.mode === 'book' && state.pid === pid && !(state.live?.kind === 'job' && state.live.jobId === jobId)) {
    setLiveJob(pid, { id: jobId, title: tag || '任务', status: 'running', steps: [] }, tag);
  }
  try {
    let job = null;
    let heals = 0;
    for (;;) {
      job = await poll(pid, jobId, tag);
      if (state.mode === 'book' && state.pid === pid) {
        state.producing = { ...jobToProducing(job, state.diagnosis), tag: tag || job.title || '任务' };
        paintProgress();
        syncLiveJob(job);
      }
      const userPaused = /^已暂停/.test(String(job.error || '').trim());
      const healable = job.status === 'paused' && !userPaused && heals < 2;
      if (!healable) break;
      heals += 1;
      if (state.mode === 'book' && state.pid === pid) {
        state.live = { pid, kind: 'plan', stage: `任务暂停 · 正在自动处理并继续（第 ${heals} 次）…`, detail: String(job.error || '等待处理').slice(0, 220), startedAt: Date.now() };
        ensureLiveTick(); paintLive();
      }
      let healed = false;
      try {
        const r = await api.chatTurnStream({ projectId: pid, action: { type: 'resolve_conflict', jobId }, messages: [] }, (ev) => {
          if (ev.type === 'progress') updateLive(`正在${ev.label || '处理'}…`, ev.detail || '自动处理冲突中');
        });
        if (r.ok && r.job) {
          clearLive();
          pushMessage(pid, { role: 'assistant', content: `【自动处理】检测到任务暂停，已处理原因并继续：${r.reply || '任务已恢复'}` });
          healed = true;
        } else {
          clearLive();
          pushMessage(pid, { role: 'assistant', content: `【自动处理未完成】${r.reply || r.error || '需要人工处理'}` });
        }
      } catch (e) {
        clearLive();
        pushMessage(pid, { role: 'assistant', content: `【自动处理失败】${e.message}` });
      }
      if (!healed) break;
      if (state.mode === 'book' && state.pid === pid) {
        state.producing = { ...(state.producing || {}), status: 'running', error: '' };
        paintProgress();
        setLiveJob(pid, { id: jobId, title: tag || job.title || '任务', status: 'running', steps: job.steps || [] }, tag);
      }
    }
    const outStep = [...(job.steps || [])].reverse().find((s) => ['postprocess', 'write', 'outline', 'outline_batch', 'outline_repair', 'repair_chapter', 'review', 'chronicle', 'bible', 'volumes', 'rulebook'].includes(s.id) && typeof s.output === 'string' && s.output.trim());
    const lastOut = outStep?.output || [...(job.steps || [])].reverse().map((s) => s.output).find((x) => typeof x === 'string' && x.trim());
    clearLiveJob(jobId);
    if (job.status === 'done') {
      pushMessage(pid, { role: 'assistant', content: `【任务完成】${tag || job.title}${lastOut ? `：${String(lastOut).slice(0, 160)}` : ''}。可以继续说“写下一章”“诊断这本书”或“修一下有问题的章节”。` });
    } else if (job.status === 'paused') {
      pushMessage(pid, { role: 'assistant', content: `【任务暂停】${tag || job.title}：${job.error || '等待处理'}。\n自动处理没有解决，需要人工确认：你可以直接说「帮我把暂停的任务处理掉并继续」，或到对应页面手工修正后说「继续任务」。` });
    } else if (job.status === 'failed' || job.status === 'interrupted') {
      pushMessage(pid, { role: 'assistant', content: `【任务${job.status === 'failed' ? '失败' : '中断'}】${tag || job.title}：${job.error || '没有完成'}。\n可以说「诊断这本书」看原因，或「继续任务」重试。` });
    } else if (job.status === 'cancelled') {
      pushMessage(pid, { role: 'assistant', content: `【任务取消】${tag || job.title} 已取消。` });
    }
    if (S.project?.id === pid) { try { await loadProject(pid); } catch {} }
    if (state.mode === 'book' && state.pid === pid) await loadBookPanel(pid);
    return job;
  } catch (e) {
    clearLiveJob(jobId);
    pushMessage(pid, { role: 'assistant', content: `【任务追踪失败】${e.message}` });
    return null;
  } finally {
    state.following.delete(jobId);
  }
}

async function loadBookPanel(pid) {
  if (!pid) return null;
  try {
    const [d, jr] = await Promise.all([api.diagnose(pid), api.jobs(pid).catch(() => ({ jobs: [] }))]);
    if (!(state.mode === 'book' && state.pid === pid)) return d;
    state.diagnosis = d; state.diagnosisPid = pid; state.jobs = jr.jobs || [];
    paintBookPanel();
    const cur = state.producing && state.producing.pid === pid ? state.producing : null;
    const active = state.jobs.find((j) => ['running', 'queued'].includes(j.status));
    const latest = [...state.jobs].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''))).pop();
    if (active) {
      if (!cur || cur.jobId !== active.id) {
        state.producing = jobToProducing(active, d);
        paintProgress();
        setLiveJob(pid, active);
        runJob(pid, active.id, active.title);
      }
    } else if (latest && latest.status === 'paused' && (!cur || cur.jobId !== latest.id || cur.status !== 'paused')) {
      state.producing = jobToProducing(latest, d);
      paintProgress();
    } else if (!cur) {
      state.producing = null;
      paintProgress();
    }
    return d;
  } catch (e) {
    if (state.mode === 'book' && state.pid === pid) {
      const box = $('#st-book');
      if (box) box.innerHTML = `<div class="tiny muted">体检失败：${esc(e.message)}</div>`;
    }
    return null;
  }
}

/* ---------------- 设定卡 / 新书 ---------------- */

function readBriefForm(root) {
  const title = $('#st-title', root)?.value.trim() || '';
  const premise = $('#st-premise', root)?.value.trim() || '';
  if (!title) { toast('书名不能为空', 'err'); return null; }
  if (!premise) { toast('一句话设定不能为空', 'err'); return null; }
  const styles = $$('[data-style].on', root).map((b) => b.dataset.style);
  const b = state.brief || {};
  return {
    ...b, title, premise,
    genre: $('#st-genre', root)?.value || b.genre,
    styles: styles.length ? styles : b.styles,
    pov: $('#st-pov', root)?.value || b.pov,
    platform: $('#st-platform', root)?.value || b.platform,
    chapterCount: Math.max(6, Math.min(120, Number($('#st-chapters', root)?.value) || 12)),
    wordsPerChapter: Math.max(800, Math.min(4000, Number($('#st-words', root)?.value) || 1400)),
    directions: b.directions || [],
  };
}

async function produce(root) {
  if (state.busyProduce) return;
  if (state.mode === 'book' && state.pid && state.producing?.status === 'done') {
    const ok = await confirmDialog('再生成一本？', '当前设定已经生成过一本；再点会新建一部同名作品（不会覆盖已有的）。', { okText: '再生成一本' });
    if (!ok) return;
  }
  const b = readBriefForm(root);
  if (!b) return;
  state.busyProduce = true;
  try {
    const p = await createProject({
      title: b.title, premise: b.premise, genre: b.genre, styles: b.styles, pov: b.pov, tense: b.tense || 'past',
      platform: b.platform, namingStyle: 'shortdrama',
      lengthPlan: { targetChapters: b.chapterCount, wordsPerChapter: b.wordsPerChapter, volumes: 1 },
      settings: { ...(b.settings || {}), autoLoop: b.settings?.autoLoop !== false, goldenThree: true },
    });
    api.namingAdopt({ title: b.title, premise: b.premise, genre: b.genre, platform: b.platform }).catch(() => {});
    // 切到这本书的上下文，后面的任务与对话都留在当前书上
    state.histories[NEW_KEY] = state.messages.slice(-40);
    state.mode = 'book'; state.pid = p.id; state.messages = [];
    state.brief = { ...b };
    state.diagnosis = null; state.diagnosisPid = null;
    state.producing = { pid: p.id, tag: '一键开书', status: 'running', steps: [], error: '' };
    pushMessage(p.id, { role: 'assistant', content: `已创建《${p.title}》。我来开书：圣经 → 分卷 → 前 3 章大纲${state.tier !== 'skeleton' ? ' → 正文' : ''}。完成后我会在这里告诉你；期间可以随时问我“进度怎么样”。` });
    saveSession();
    render($('#view'));
    const dir = (b.directions || [])[state.dirIndex] || (b.directions || [])[0] || { name: '按设定开书', angle: b.premise };
    const bs = await api.createJob(p.id, { type: 'bootstrap', direction: dir, outlineCount: 3 });
    state.producing = jobToProducing({ ...bs.job, projectId: p.id });
    state.producing.tag = '一键开书';
    paintProgress();
    const boot = await runJob(p.id, bs.job.id, '一键开书');
    if (boot?.status !== 'done') return;
    if (state.tier !== 'skeleton') {
      const to = state.tier === 'chapter3' ? 3 : 1;
      const bw = await api.createJob(p.id, { type: 'batch-write', from: 1, to, options: { drafts: 1, review: true, chronicle: true } });
      state.producing = jobToProducing({ ...bw.job, projectId: p.id });
      state.producing.tag = `批量写第 1–${to} 章`;
      paintProgress();
      const w = await runJob(p.id, bw.job.id, `批量写第 1–${to} 章`);
      if (w?.status === 'done') toast('生成完成');
    } else {
      toast('骨架已生成');
    }
  } catch (e) {
    state.producing = { ...(state.producing || {}), status: 'failed', error: e.message };
    paintProgress();
    toast(e.message, 'err');
    if (state.mode === 'book' && state.pid) {
      pushMessage(state.pid, { role: 'assistant', content: `过程中出错：${e.message}。可以在这个对话框里说“诊断这本书”，我来看看卡在哪。` });
    }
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
    if (state.mode === 'book' && state.pid === (p.pid || state.pid)) {
      state.producing = { ...p, status: 'running', error: '' };
      paintProgress();
    }
    await runJob(p.pid || state.pid, p.jobId, p.tag || '继续任务');
  } catch (e) { toast(e.message, 'err'); }
}

async function nextChapter() {
  const pid = state.pid;
  if (!pid) return;
  try {
    const meta = await api.chapters(pid);
    const written = (meta.chapters || []).filter((c) => c.wordCount > 0);
    const next = Math.max(0, ...written.map((c) => c.n)) + 1;
    const target = Number(state.diagnosis?.stats?.targetChapters) || Number(S.project?.lengthPlan?.targetChapters) || Number(state.brief?.chapterCount) || 0;
    if (target && next > target) return toast('已经写到计划章数上限', '');
    const bw = await api.createJob(pid, { type: 'batch-write', from: next, to: next, options: { drafts: 1, review: true, chronicle: true } });
    state.producing = jobToProducing({ ...bw.job, projectId: pid });
    state.producing.tag = `第 ${next} 章`;
    paintProgress();
    const job = await runJob(pid, bw.job.id, `第 ${next} 章`);
    if (job?.status === 'done') toast(`第 ${next} 章完成`);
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
  $('#st-reroll-title', root)?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const b = readBriefForm(root);
    if (!b) return;
    const oldText = btn.textContent;
    btn.disabled = true;
    btn.textContent = '换名中…';
    try {
      const r = await api.namingInstant({
        genre: b.genre, platform: b.platform, pov: b.pov, style: b.styles || [],
        titleStyle: 'shortdrama', count: 3, mode: 'title',
        current: { title: b.title, premise: b.premise },
        recent: [{ title: b.title, premise: b.premise }],
      });
      const cand = (r.candidates || []).find((c) => c?.title && c.title !== b.title) || r.candidates?.[0];
      if (!cand?.title) return toast(r.warning || '暂时没刷出新书名，再点一次试试', 'err');
      const titleInput = $('#st-title', root);
      if (titleInput) titleInput.value = cand.title;
      if (state.brief) state.brief.title = cand.title;
      saveSession();
      toast(`已换书名：${cand.title}`, 'ok');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = oldText;
    }
  });
  $('#st-produce', root)?.addEventListener('click', () => produce(root));
  $('#st-full', root)?.addEventListener('click', openFullForm);
  $('#st-full-empty')?.addEventListener('click', openFullForm);
  $('#st-trial-empty')?.addEventListener('click', (e) => loadTrial(e.currentTarget));
  $('#st-clear', root)?.addEventListener('click', () => {
    state.brief = null; state.messages = []; state.histories[NEW_KEY] = [];
    state.mode = 'new'; state.pid = null;
    saveSession();
    render($('#view'));
  });
}

async function openFullForm() {
  try {
    if (state.mode === 'book' && state.pid) {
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
    api.namingAdopt({ title: b.title, premise: b.premise, genre: b.genre, platform: b.platform }).catch(() => {});
    state.histories[NEW_KEY] = state.messages.slice(-40);
    state.mode = 'book'; state.pid = p.id; state.messages = [];
    saveSession();
    toast('已按设定卡建好作品，去构思页继续');
    location.hash = '#concept';
  } catch (e) { toast(e.message, 'err'); }
}

/* ---------------- 对话发送 ---------------- */

function diagSignature(d) {
  const issues = Array.isArray(d?.issues) ? d.issues : [];
  const sig = issues.map((x) => `${x.code || ''}:${x.chapter ?? x.jobId ?? ''}:${x.title || ''}`).sort().join('|');
  return { count: issues.length, sig };
}

function actionSignature(a) {
  if (!a || typeof a !== 'object') return 'none';
  return `${a.type || 'none'}:${a.chapter ?? ''}:${a.from ?? ''}-${a.to ?? ''}:${a.jobId ?? ''}`;
}

function getBookHistory(pid) {
  if (state.mode === 'book' && state.pid === pid) return state.messages;
  return state.histories[pid] || [];
}

async function send() {
  if (state.busy) return;
  const input = $('#st-input');
  const text = String(input?.value || '').trim();
  if (!text) return;
  input.value = '';
  state.messages.push({ role: 'user', content: text });
  const bookMode = state.mode === 'book' && !!state.pid;
  const pid = bookMode ? state.pid : null;
  state.busy = true;
  state.abortAuto = false;
  state.autoLoopActive = false;
  saveSession();
  paintChat();
  startLive(pid, bookMode ? '正在理解你的请求…' : '正在理解你的想法…', bookMode ? '助手正在读取当前作品状态并选择动作' : '开书策划正在整理设定卡');
  try {
    if (!bookMode) {
      const r = await progress.track('开书策划', () => api.chatTurn({ messages: state.messages }), { detail: '整理设定卡' });
      clearLive();
      pushMessage(null, { role: 'assistant', content: r.reply || '（没听清，再说一句？）' });
      if (r.ready && r.brief) {
        state.brief = r.brief;
        state.dirIndex = 0;
        if (!state.pid) state.tier = state.tier || 'chapter1';
        toast('设定卡整理好了，可以在右边改');
      }
      if (r.warnings?.length) toast(r.warnings[0], '');
      return;
    }

    // 书稿助手：单轮 → 若用户要求“全部处理完/自动处理”或服务端计划 autoContinue=true，
    // 则自动进入下一轮（重读诊断 → 选下一个动作 → 等任务完成/自动修复冲突 → 继续），
    // 并带无进展/重复动作熔断与手动停止控制，直到清零或交回人工。
    const MAX_ROUNDS = 12;
    let round = 0;
    let lastActionKey = '';
    let stagnantRounds = 0;
    let prevDiag = state.diagnosisPid === pid ? state.diagnosis : null;
    for (;;) {
      const isAuto = round > 0;
      if (isAuto) {
        state.autoLoopActive = true;
        if (state.mode === 'book' && state.pid === pid) {
          state.live = { pid, kind: 'plan', stage: `继续处理剩余问题（第 ${round + 1} 轮）…`, detail: '助手正在重新体检当前作品并选择下一步', startedAt: Date.now() };
          ensureLiveTick(); paintLive();
        }
      }
      const beforeDiag = prevDiag || (await api.diagnose(pid).catch(() => null));
      const beforeInfo = diagSignature(beforeDiag);
      const recentMsgs = getBookHistory(pid).slice(-12);
      const sendMessages = isAuto
        ? [...recentMsgs, { role: 'user', content: '（自动继续）请根据当前诊断继续处理剩余问题，直到全部处理完或只剩需要人工决定的事；如果已经没有可自动处理的问题，请选 none，并总结已经处理了什么、还需要人工做什么。' }]
        : recentMsgs;
      const r = await progress.track('书稿助手', () => api.chatTurnStream({ projectId: pid, messages: sendMessages }, (ev) => {
        if (ev.type === 'plan') {
          const label = ev.action?.type && ev.action.type !== 'none'
            ? `已理解指令 · 准备「${ACTION_LABELS[ev.action.type] || '处理'}」`
            : '正在组织回答…';
          updateLive(label, ev.reply ? `助手：${ev.reply}` : '');
        } else if (ev.type === 'progress') {
          updateLive(`正在${ev.label || '处理'}…`, ev.detail || '需要一点时间，请稍候');
        }
      }), { detail: isAuto ? `自动继续第 ${round + 1} 轮` : '理解意图并执行' });
      if (r.contextSwitch === 'new') {
        clearLive();
        const bookMsgs = getBookHistory(pid).slice();
        if (bookMsgs.length && bookMsgs[bookMsgs.length - 1].role === 'user' && bookMsgs[bookMsgs.length - 1].content === text) bookMsgs.pop();
        state.histories[pid] = bookMsgs.slice(-40);
        state.mode = 'new'; state.pid = null; state.lastGlobalPid = S.project?.id || null;
        state.messages = [
          { role: 'user', content: text },
          { role: 'assistant', content: r.reply || '好，我们新开一本。先说说想写什么故事？' },
        ];
        state.brief = r.brief || null;
        if (r.brief) state.dirIndex = 0;
        state.producing = null; state.diagnosis = null; state.diagnosisPid = null;
        saveSession();
        toast('已切到新书对话，右边是设定卡', 'ok');
        render($('#view'));
        return;
      }
      if (r.autoContinue === true) state.autoLoopActive = true;
      clearLive();
      pushMessage(pid, { role: 'assistant', content: r.reply || '（没听清，再说一句？）' });
      let jobFinal = null;
      if (r.job?.id) {
        if (state.mode === 'book' && state.pid === pid) {
          state.producing = jobToProducing({ ...r.job, projectId: pid }, state.diagnosis);
          state.producing.tag = r.job.title || r.action?.type || '任务';
          paintProgress();
          setLiveJob(pid, { ...r.job, projectId: pid }, r.job.title || '任务');
        }
        jobFinal = await runJob(pid, r.job.id, r.job.title || '任务');
      }
      if (r.action?.type && r.action.type !== 'none') {
        if (S.project?.id === pid) { try { await loadProject(pid); } catch {} }
      }
      const afterDiag = await loadBookPanel(pid);
      prevDiag = afterDiag;
      const afterInfo = diagSignature(afterDiag);
      const curActionKey = actionSignature(r.action);
      const jobOk = !jobFinal || jobFinal.status === 'done';
      const jobNoProgress = Boolean(jobFinal?.steps?.some((s) => s.noProgress));
      const noProgress = Boolean(r.result?.noProgress || jobNoProgress);
      const shouldContinue = r.autoContinue === true && r.action?.type !== 'none' && r.ok !== false && jobOk && !noProgress;
      if (!shouldContinue) {
        if (r.autoContinue === true && noProgress) {
          pushMessage(pid, { role: 'assistant', content: '【自动处理已停止】本轮修复未产生有效改进，已自动停止继续循环，请到对应页面人工查看。' });
        }
        break;
      }
      if (state.abortAuto) {
        pushMessage(pid, { role: 'assistant', content: '【自动处理已停止】已按你的要求在本轮结束后停止继续处理。' });
        break;
      }
      const noDiagProgress = beforeDiag && afterDiag && afterInfo.sig === beforeInfo.sig && afterInfo.count >= beforeInfo.count;
      stagnantRounds = noDiagProgress ? stagnantRounds + 1 : 0;
      if ((round > 0 && curActionKey === lastActionKey && noDiagProgress) || stagnantRounds >= 2) {
        const actName = ACTION_LABELS[r.action?.type] || r.action?.type || '该操作';
        pushMessage(pid, { role: 'assistant', content: `【自动处理已熔断】连续尝试「${actName}」后诊断问题未减少（剩余 ${afterInfo.count} 项），为避免重复消耗已自动停止；请到对应页面人工处理。` });
        break;
      }
      if (round + 1 >= MAX_ROUNDS) {
        pushMessage(pid, { role: 'assistant', content: `【自动处理】已连续处理 ${MAX_ROUNDS} 轮，还有未处理完的事项；你再说一句「继续处理剩余问题」我就接着往下做，或先看右侧「需要处理」。` });
        break;
      }
      lastActionKey = curActionKey;
      round += 1;
    }
  } catch (e) {
    clearLive();
    pushMessage(pid, { role: 'assistant', content: `（助手暂时没接上：${e.message}）` });
    toast(e.message, 'err');
  } finally {
    state.busy = false;
    state.autoLoopActive = false;
    state.abortAuto = false;
    saveSession();
    paintChat();
    if (state.mode !== 'book') paintBrief();
  }
}

function sendPreset(text) {
  if (state.busy) return;
  if (state.mode !== 'book' || !state.pid) {
    const input = $('#st-input');
    if (input) { input.value = text; input.focus(); }
    return;
  }
  const input = $('#st-input');
  if (input) input.value = text;
  send();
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
  resolveContext();
  const isMock = S.config?.config?.provider === 'mock';
  const trialBanner = isMock ? `<div class="trial-banner">
    <div><strong>试用模式</strong> · 当前用内置演示模型（不调用真实 API），正文是演练模板；想看真实文笔，去设置里切真实接口。</div>
    <div class="btn-row">
      <button class="btn sm" id="st-trial-seed">载入示例作品</button>
      <button class="btn sm ghost" id="st-trial-settings">切真实模型</button>
    </div>
  </div>` : '';
  const bookMode = state.mode === 'book' && !!state.pid;
  const title = bookMode ? (S.project?.id === state.pid ? S.project.title : (state.diagnosis?.title || '当前作品')) : '';
  root.innerHTML = `${trialBanner}
    ${contextHtml()}
    <div class="studio-layout">
      <section class="card studio-chat">
        <div class="section-head">
          <div><h2>${bookMode ? '书稿助手' : '对话开书'}</h2><div class="sub">${bookMode
            ? `当前书：《${esc(title)}》—— 改设定、列大纲、修冲突、写/修章节都可以直接说。`
            : '说一句想法，Agent 回你一张设定卡；确认后走现有开书流水线。'}</div></div>
          <span class="chip plain tiny">${bookMode ? '守门禁' : '门禁照旧'}</span>
        </div>
        <div class="chat-list" id="st-list">${chatHtml()}</div>
        <div class="chat-composer">
          <textarea class="input" id="st-input" rows="1" placeholder="${bookMode
            ? '例如：第 2 章为什么被拦下？ / 帮我把暂停的任务修好并继续 / 写下一章（Enter 发送）'
            : '例如：穿书后我成了反派的账房，每天替他平账（Enter 发送）'}"></textarea>
          <button class="btn primary" id="st-send">发送</button>
        </div>
        <div class="tiny muted" style="margin-top:6px">${bookMode
          ? '助手只调度现有流水线与修复器；门禁、账本、审校仍按原规则执行，不跳过校验。'
          : 'Agent 只会整理设定；生成、审校、门禁都在后端按原规则执行。'}</div>
      </section>
      <aside class="card studio-side">
        ${bookMode ? `
          <div class="section-head" style="margin-bottom:8px">
            <strong class="serif">当前作品</strong>
            <span class="chip tiny plain">${state.diagnosisPid === state.pid ? '已体检' : '体检中'}</span>
          </div>
          <div id="st-book">${bookPanelHtml()}</div>
          <div id="st-progress" class="mt"></div>
          <div class="hr"></div>
          <div class="row" style="justify-content:space-between"><strong class="serif">最近生成</strong><a class="tiny muted" href="#library">作品库 →</a></div>
          ${recentHtml()}
        ` : `
          <div class="section-head" style="margin-bottom:8px">
            <strong class="serif">设定卡</strong>
            <span class="chip tiny plain" id="st-status">${state.brief ? '可编辑' : '待生成'}</span>
          </div>
          <div id="st-brief">${briefHtml()}</div>
          <div class="hr"></div>
          <div class="row" style="justify-content:space-between"><strong class="serif">最近生成</strong><a class="tiny muted" href="#library">作品库 →</a></div>
          ${recentHtml()}
        `}
      </aside>
    </div>`;
  paintChat();
  if (bookMode) {
    paintBookPanel();
    paintProgress();
    loadBookPanel(state.pid);
  } else {
    bindBrief($('#st-brief'));
    paintProgress();
  }
  paintRecent();
  $('#st-send')?.addEventListener('click', send);
  $('#st-ctx-select')?.addEventListener('change', (e) => switchContext(e.target.value));
  $('#st-trial-seed')?.addEventListener('click', (e) => loadTrial(e.currentTarget));
  $('#st-trial-settings')?.addEventListener('click', () => $('#btn-config')?.click());
  const input = $('#st-input');
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  });
  input?.focus();
}

export function primary() {
  if (state.mode === 'book' && state.pid && state.producing?.status === 'done') return openWorkReader(state.pid);
  if (state.mode !== 'book' && state.brief) return produce($('#view'));
  $('#st-input')?.focus();
  toast(state.mode === 'book' ? '直接说要处理什么，例如“写下一章”或“处理冲突”' : '先说说想写的故事，再点生成', '');
}
