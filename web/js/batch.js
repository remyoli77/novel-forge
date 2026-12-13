import { $, openModal, closeModal, esc, fmt } from './ui.js';

function estimate(plan, { drafts, review, chronicle }) {
  const u = plan.unit;
  if (!u || !u.draftTokens) return plan;
  const chapters = plan.chapters || 0;
  const reviewCalls = review ? (plan.dualReview ? 2 : 1) : 0;
  const calls = (plan.missingOutlines || 0)
    + chapters * (drafts + (drafts > 1 ? 1 : 0) + reviewCalls + (chronicle ? 1 : 0) + 1);
  const tokens = (plan.missingOutlines || 0) * u.missingOutlineTokens
    + chapters * (
      u.draftTokens * drafts
      + (drafts > 1 ? u.judgeTokens : 0)
      + reviewCalls * u.reviewTokens
      + (chronicle ? u.chronicleTokens : 0)
      + u.fixedTokens
    );
  const inTok = Math.round(tokens * 0.72);
  const outTok = tokens - inTok;
  const cost = (inTok / 1e6) * (plan.pricing?.inputPerM || 0)
    + (outTok / 1e6) * (plan.pricing?.outputPerM || 0);
  // 时长与服务端口径一致：缺大纲也要算时间；双审校并行，墙钟按一次审校计
  const seconds = (plan.missingOutlines || 0) * (u.outlineSeconds || 0) + chapters * (
    u.draftSeconds * drafts
    + (drafts > 1 ? u.judgeSeconds : 0)
    + (review ? u.reviewSeconds : 0)
    + (chronicle ? u.chronicleSeconds : 0)
    + u.fixedSeconds
  );
  return { ...plan, calls, tokens, cost, seconds };
}

export function previewBatch({ title, plan, showOptions = true, onStart, defaultDrafts = 1 }) {
  openModal(`
    <h2>${esc(title)}</h2>
    <div class="m-sub">预演数字为估算，真实消耗以模型计费为准。</div>
    <div class="stat-grid" style="grid-template-columns:repeat(4,1fr)">
      <div class="stat"><div class="st-label">章节</div><div class="st-value">${plan.chapters}</div><div class="st-sub">缺大纲 ${plan.missingOutlines} 章</div></div>
      <div class="stat"><div class="st-label">模型调用</div><div class="st-value" id="bp-calls">${fmt(plan.calls)}</div><div class="st-sub">${plan.dualReview ? '含双审校' : '单审校'}</div></div>
      <div class="stat"><div class="st-label">预计 tokens</div><div class="st-value" id="bp-tokens">${fmt(plan.tokens)}</div><div class="st-sub">输入+输出</div></div>
      <div class="stat"><div class="st-label">预计费用</div><div class="st-value" id="bp-cost">${plan.cost.toFixed(3)}</div><div class="st-sub">${plan.secondsSource === 'history' ? '按本项目实测耗时，' : ''}约 <span id="bp-mins">${Math.max(1, Math.round((plan.seconds || 0) / 60))}</span> 分钟</div></div>
    </div>
    ${plan.written ? `<div class="flag-row"><span class="chip warn tiny">覆盖</span><span>${plan.written} 章已有正文${plan.approved ? `（其中 ${plan.approved} 章已定稿）` : ''}，生成会新增版本并降级为草稿。</span></div>` : ''}
    ${showOptions ? `
      <div class="card flat" style="padding:12px;margin-top:10px">
        <div class="row wrap" style="gap:18px">
          <label class="small" style="display:flex;gap:6px;align-items:center">
            <input type="checkbox" id="bp-review" checked /> 审校（${plan.dualReview ? '主审+对抗审' : '单审'}）
          </label>
          <label class="small" style="display:flex;gap:6px;align-items:center">
            <input type="checkbox" id="bp-chronicle" checked /> 登记摘要/状态/伏笔
          </label>
          <label class="small" style="display:flex;gap:6px;align-items:center">写作档位
            <select class="select" id="bp-drafts" style="width:118px;padding:4px 8px">
              <option value="1" ${defaultDrafts === 1 ? 'selected' : ''}>快速 · 1 稿</option>
              <option value="2" ${defaultDrafts === 2 ? 'selected' : ''}>标准 · 2 稿选优</option>
              <option value="3" ${defaultDrafts === 3 ? 'selected' : ''}>精修 · 3 稿选优</option>
            </select>
          </label>
        </div>
        <div class="tiny muted mt">快速最省时；标准会并行生成 2 稿并选优；精修 3 稿选优最慢。</div>
        <div class="row wrap mt" style="gap:12px">
          <label class="small" style="display:flex;gap:6px;align-items:center">
            <input type="checkbox" id="bp-stop" checked /> 自动止损
          </label>
          <span class="row wrap" id="bp-stop-opts" style="gap:12px">
            <label class="small">评分低于 <input class="input" id="bp-minscore" type="number" step="0.1" value="3.5" style="width:64px;padding:4px 8px" /> 暂停</label>
            <label class="small">主线低于 <input class="input" id="bp-mindrift" type="number" step="0.1" value="3" style="width:64px;padding:4px 8px" /> 暂停</label>
            <label class="small">费用上限 $<input class="input" id="bp-maxcost" type="number" step="0.01" value="0" style="width:70px;padding:4px 8px" />（0=不限）</label>
          </span>
        </div>
        <div class="tiny muted mt">关闭审校/记忆会减少调用和费用，但质量反馈会缺失。关闭自动止损后，低分章节不会暂停任务。</div>
        <div class="tiny muted mt">评分止损开启时，审校会先完成再写下一章；关闭评分止损（或设为 0）时，第 N 章审校转后台，与第 N+1 章正文并行。</div>
      </div>` : ''}
    <div class="modal-foot">
      <button class="btn ghost" data-close>取消</button>
      <button class="btn primary" id="bp-start">开始</button>
    </div>
  `, {
    onMount(m) {
      const draftsEl = $('#bp-drafts', m);
      const reviewEl = $('#bp-review', m);
      const chronicleEl = $('#bp-chronicle', m);
      const stopEl = $('#bp-stop', m);
      const stopOpts = $('#bp-stop-opts', m);

      const recalc = () => {
        if (!plan.unit) return;
        const next = estimate(plan, {
          drafts: Number(draftsEl?.value) || 1,
          review: reviewEl ? reviewEl.checked : plan.review,
          chronicle: chronicleEl ? chronicleEl.checked : plan.chronicle,
        });
        const calls = $('#bp-calls', m);
        const tokens = $('#bp-tokens', m);
        const cost = $('#bp-cost', m);
        const mins = $('#bp-mins', m);
        if (calls) calls.textContent = fmt(next.calls);
        if (tokens) tokens.textContent = fmt(next.tokens);
        if (cost) cost.textContent = next.cost.toFixed(3);
        if (mins) mins.textContent = Math.max(1, Math.round((next.seconds || 0) / 60));
      };

      const syncStop = () => {
        if (!stopEl || !stopOpts) return;
        stopOpts.style.opacity = stopEl.checked ? '1' : '0.45';
        stopOpts.querySelectorAll('input').forEach((el) => { el.disabled = !stopEl.checked; });
        recalc();
      };

      [draftsEl, reviewEl, chronicleEl].forEach((el) => el?.addEventListener('change', recalc));
      stopEl?.addEventListener('change', syncStop);
      syncStop();

      $('#bp-start', m)?.addEventListener('click', () => {
        const review = reviewEl ? reviewEl.checked : true;
        const chronicle = chronicleEl ? chronicleEl.checked : true;
        const drafts = draftsEl ? Number(draftsEl.value) || 1 : 1;
        const stopOn = showOptions && stopEl?.checked ? {
          minScore: Number($('#bp-minscore', m).value) || 0,
          minDrift: Number($('#bp-mindrift', m).value) || 0,
          maxCost: Number($('#bp-maxcost', m).value) || 0,
        } : {};
        closeModal();
        onStart({ review, chronicle, drafts, stopOn });
      });
    },
  });
}
