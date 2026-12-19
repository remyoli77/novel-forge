/**
 * 审校规范页面：规则列表 + 编辑 + 全书文体统计。
 */
import { api } from '../api.js';
import { $, $$, esc, toast, openModal, closeModal, confirmDialog } from '../ui.js';
import { S } from '../store.js';

const SEVERITY_LABEL = { high: '高', medium: '中', low: '低' };
const MODE_LABEL = { deterministic: '确定性', semantic: '语义' };
const SCOPE_LABEL = { chapter: '章', volume: '卷', book: '全书' };

let cache = null;

export async function loadReviewRules() {
  if (!S.project) return null;
  const r = await api.reviewRules(S.project.id);
  cache = r;
  return r;
}

export function render(root) {
  return renderReviewRules(root);
}

export function primary() {
  if (!cache?.rules) { toast('先加载审校规范', 'err'); return; }
  addRule();
}

export function renderReviewRules(root) {
  const pid = S.project?.id;
  if (!pid) return;
  root.innerHTML = `<div class="empty"><p>加载审校规范…</p></div>`;
  loadReviewRules().then((data) => {
    if (!data || S.view !== 'reviewrules' || S.project?.id !== pid) return;
    root.innerHTML = pageHtml(data);
    bind(root);
  }).catch((e) => {
    if (S.view !== 'reviewrules' || S.project?.id !== pid) return;
    root.innerHTML = `<div class="empty"><p>读取失败：${esc(e.message)}</p><button class="btn" id="rr-retry">重试</button></div>`;
    $('#rr-retry', root)?.addEventListener('click', () => renderReviewRules(root));
  });
}

function pageHtml({ rules = [], styleStats }) {
  const det = rules.filter((r) => r.mode === 'deterministic');
  const sem = rules.filter((r) => r.mode === 'semantic');
  const enabled = rules.filter((r) => r.enabled).length;
  return `
    <div class="section-head">
      <div>
        <h2>审校规范</h2>
        <span class="sub">确定性规则由程序判定，语义规则由模型引用原文举证；共 ${rules.length} 条，启用 ${enabled} 条。</span>
      </div>
      <div class="btn-row">
        <button class="btn" id="rr-stats">刷新文体统计</button>
        <button class="btn" id="rr-add">＋ 新增规则</button>
        <button class="btn primary" id="rr-save">保存规范</button>
      </div>
    </div>
    <div class="card flat mb" style="padding:12px">
      <div class="row wrap" style="gap:8px;align-items:center">
        <span class="chip plain">确定性 ${det.length}</span>
        <span class="chip plain">语义 ${sem.length}</span>
        <span class="chip plain">高严重度 ${rules.filter((r) => r.severity === 'high').length}</span>
        <span class="tiny muted">关闭的规则不参与判定，也不会注入审校提示词。</span>
      </div>
    </div>
    <div class="grid-2" style="gap:14px">
      <div>
        <div class="section-head" style="margin-top:0"><h2 style="font-size:14px">确定性规则</h2></div>
        <div class="col" id="rr-det" style="gap:8px">${det.map(ruleCard).join('') || '<div class="small muted">暂无</div>'}</div>
      </div>
      <div>
        <div class="section-head" style="margin-top:0"><h2 style="font-size:14px">语义规则</h2></div>
        <div class="col" id="rr-sem" style="gap:8px">${sem.map(ruleCard).join('') || '<div class="small muted">暂无</div>'}</div>
      </div>
    </div>
    <div class="section-head" style="margin-top:18px"><h2 style="font-size:14px">全书文体统计</h2></div>
    ${statsHtml(styleStats)}
  `;
}

function ruleCard(r) {
  return `<div class="card flat" data-rule="${esc(r.id)}" style="padding:10px;${r.enabled ? '' : 'opacity:.55'}">
    <div class="row" style="justify-content:space-between;gap:8px;align-items:flex-start">
      <div style="min-width:0">
        <div class="row" style="gap:6px;align-items:center">
          <strong style="font-size:13px">${esc(r.name)}</strong>
          <span class="chip ${r.severity === 'high' ? 'bad' : r.severity === 'medium' ? 'warn' : 'plain'} tiny">${SEVERITY_LABEL[r.severity] || r.severity}</span>
          <span class="chip plain tiny">${MODE_LABEL[r.mode] || r.mode}</span>
          <span class="chip plain tiny">${SCOPE_LABEL[r.scope] || r.scope}</span>
        </div>
        <div class="tiny muted mt" style="line-height:1.5">${esc(r.criteria || '（未填写判定标准）')}</div>
      </div>
      <div class="row" style="gap:4px">
        <button class="btn tiny ghost" data-rr-edit="${esc(r.id)}">编辑</button>
        <label class="small" style="display:flex;gap:4px;align-items:center;white-space:nowrap">
          <input type="checkbox" data-rr-on="${esc(r.id)}" ${r.enabled ? 'checked' : ''} /> 启用
        </label>
      </div>
    </div>
  </div>`;
}

function statsHtml(stats) {
  if (!stats) {
    return `<div class="small muted">还没有足够章节（至少 5 章有正文）可做全书统计。继续写几章后再看。</div>`;
  }
  const pat = (stats.patterns || []).map((p) => `<tr><td>${esc(p.name)}</td><td style="text-align:right">${p.total}</td><td style="text-align:right">${p.perChapter}</td></tr>`).join('');
  const phrases = (stats.topPhrases || []).map((p) => `<span class="chip plain tiny">${esc(p.text)} ×${p.count}</span>`).join('') || '<span class="tiny muted">无</span>';
  const repeats = (stats.repeatedSentences || []).map((s) => `<div class="tiny" style="margin-bottom:4px">「${esc(s.text)}」出现在 ${s.chapters} 章</div>`).join('') || '<div class="tiny muted">无</div>';
  return `<div class="grid-2" style="gap:14px">
    <div class="card flat" style="padding:12px">
      <strong class="serif">固定句式</strong>
      <table class="table tiny mt" style="width:100%">
        <thead><tr><th>模式</th><th style="text-align:right">合计</th><th style="text-align:right">章均</th></tr></thead>
        <tbody>${pat || '<tr><td colspan="3" class="muted">无</td></tr>'}</tbody>
      </table>
    </div>
    <div class="col" style="gap:12px">
      <div class="card flat" style="padding:12px">
        <strong class="serif">高频短语</strong>
        <div class="row wrap mt" style="gap:5px">${phrases}</div>
      </div>
      <div class="card flat" style="padding:12px">
        <strong class="serif">跨章复读</strong>
        <div class="mt">${repeats}</div>
      </div>
      <div class="card flat" style="padding:12px">
        <strong class="serif">形态</strong>
        <div class="tiny mt" style="line-height:1.7">
          章末短句收尾占比 ${Math.round((stats.ending?.shortRatio || 0) * 100)}%（中位 ${stats.ending?.medianRunes || 0} 字）<br />
          开篇时间词率 ${Math.round((stats.openingTimeRate || 0) * 100)}%<br />
          ${stats.titleFormats?.mixed ? `标题格式混用：带「第N章」${stats.titleFormats.withPrefix} 章、不带 ${stats.titleFormats.withoutPrefix} 章` : '标题格式统一'}
        </div>
      </div>
    </div>
  </div>`;
}

function collect() {
  const rules = [];
  $$('[data-rule]').forEach((card) => {
    const id = card.dataset.rule;
    const base = cache?.rules?.find((r) => r.id === id);
    if (!base) return;
    const on = $(`[data-rr-on="${id}"]`, card);
    rules.push({ ...base, enabled: on ? on.checked : base.enabled });
  });
  return rules;
}

function addRule() {
  openModal(`
    <h2>新增审校规则</h2>
    <div class="m-sub">规则是数据，不是提示词；保存后会进入本书的审校规范。</div>
    <div class="field"><label>规则名</label><input class="input" id="nr-name" placeholder="例如：对话占比" /></div>
    <div class="grid-2">
      <div class="field"><label>判定方式</label><select class="select" id="nr-mode">
        <option value="semantic">语义（模型引用原文）</option>
        <option value="deterministic">确定性（程序判定）</option>
      </select></div>
      <div class="field"><label>严重度</label><select class="select" id="nr-sev">
        <option value="high">高（阻断）</option><option value="medium" selected>中</option><option value="low">低</option>
      </select></div>
    </div>
    <div class="field"><label>范围</label><select class="select" id="nr-scope">
      <option value="chapter">章</option><option value="volume">卷</option><option value="book">全书</option>
    </select></div>
    <div class="field"><label>判定标准</label><textarea class="textarea" id="nr-criteria" rows="4" placeholder="写清“什么算不合格”，不要写“怎么改”"></textarea></div>
    <div class="modal-foot">
      <button class="btn ghost" data-close>取消</button>
      <button class="btn primary" id="nr-ok">添加</button>
    </div>
  `, {
    onMount(m) {
      $('#nr-ok', m).addEventListener('click', () => {
        const name = $('#nr-name', m).value.trim();
        const criteria = $('#nr-criteria', m).value.trim();
        if (!name) return toast('先写规则名', 'err');
        const id = 'custom_' + name.replace(/[^\w\u4e00-\u9fff-]/g, '').slice(0, 24) + '_' + Math.random().toString(36).slice(2, 5);
        const rule = {
          id, name, criteria,
          mode: $('#nr-mode', m).value,
          severity: $('#nr-sev', m).value,
          scope: $('#nr-scope', m).value,
          enabled: true,
        };
        cache.rules.push(rule);
        closeModal();
        renderInto();
      });
    },
  });
}

function editRule(id) {
  const rule = cache?.rules?.find((r) => r.id === id);
  if (!rule) return;
  openModal(`
    <h2>编辑「${esc(rule.name)}」</h2>
    <div class="field"><label>规则名</label><input class="input" id="er-name" value="${esc(rule.name)}" /></div>
    <div class="grid-2">
      <div class="field"><label>判定方式</label><select class="select" id="er-mode">
        <option value="semantic" ${rule.mode === 'semantic' ? 'selected' : ''}>语义</option>
        <option value="deterministic" ${rule.mode === 'deterministic' ? 'selected' : ''}>确定性</option>
      </select></div>
      <div class="field"><label>严重度</label><select class="select" id="er-sev">
        ${['high', 'medium', 'low'].map((s) => `<option value="${s}" ${rule.severity === s ? 'selected' : ''}>${SEVERITY_LABEL[s]}</option>`).join('')}
      </select></div>
    </div>
    <div class="field"><label>范围</label><select class="select" id="er-scope">
      ${['chapter', 'volume', 'book'].map((s) => `<option value="${s}" ${rule.scope === s ? 'selected' : ''}>${SCOPE_LABEL[s]}</option>`).join('')}
    </select></div>
    <div class="field"><label>判定标准</label><textarea class="textarea" id="er-criteria" rows="4">${esc(rule.criteria || '')}</textarea></div>
    <div class="modal-foot">
      <button class="btn ghost" data-close>取消</button>
      <button class="btn danger" id="er-del">删除规则</button>
      <button class="btn primary" id="er-ok">保存</button>
    </div>
  `, {
    onMount(m) {
      $('#er-ok', m).addEventListener('click', () => {
        rule.name = $('#er-name', m).value.trim() || rule.name;
        rule.mode = $('#er-mode', m).value;
        rule.severity = $('#er-sev', m).value;
        rule.scope = $('#er-scope', m).value;
        rule.criteria = $('#er-criteria', m).value.trim();
        closeModal();
        renderInto();
      });
      $('#er-del', m).addEventListener('click', async () => {
        const ok = await confirmDialog('删除这条规则？', '删除后保存才会生效；默认规则可以删除，但重新加载后会按内置默认恢复。', { danger: true, okText: '删除' });
        if (!ok) return;
        cache.rules = cache.rules.filter((r) => r.id !== id);
        closeModal();
        renderInto();
      });
    },
  });
}

function renderInto() {
  const root = $('#view');
  if (!root) return;
  root.innerHTML = pageHtml(cache || { rules: [], styleStats: null });
  bind(root);
}

function bind(root) {
  $('#rr-add', root)?.addEventListener('click', addRule);
  $('#rr-save', root)?.addEventListener('click', async () => {
    const rules = collect();
    try {
      const r = await api.saveReviewRules(S.project.id, rules);
      cache = { ...(cache || {}), ...r };
      renderInto();
      toast('审校规范已保存');
    } catch (e) { toast(e.message, 'err'); }
  });
  $('#rr-stats', root)?.addEventListener('click', async () => {
    try {
      const r = await api.styleStats(S.project.id);
      cache = { ...(cache || {}), styleStats: r.styleStats };
      renderInto();
      toast(r.styleStats ? '文体统计已更新' : '至少 5 章正文后才能统计');
    } catch (e) { toast(e.message, 'err'); }
  });
  $$('[data-rr-edit]', root).forEach((b) => b.addEventListener('click', () => editRule(b.dataset.rrEdit)));
  $$('[data-rr-on]', root).forEach((cb) => cb.addEventListener('change', () => {
    const r = (cache?.rules || []).find((x) => x.id === cb.dataset.rrOn);
    if (r) r.enabled = cb.checked;
  }));
}
