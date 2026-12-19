import { api } from '../api.js';
import { $, $$, esc, toast, confirmDialog, emptyState, openModal, closeModal } from '../ui.js';
import { S, genreLabel } from '../store.js';
import * as progress from '../progress.js';

let materials = [];
let references = [];
let craftCards = [];
let techniques = [];
let techTypes = {};
let techFilter = 'all';
let sourceUsage = new Map();
let rankings = [];
let rankingPreview = null;
let namingPreview = null;
let namingSearch = null; // { q, items } 上次搜索结果
let hits = [];
let pasteHandler = null;
let craftFilter = 'all';

export async function render(root) {
  const pid = S.project?.id;
  if (!pid) return;
  const [r, rr, cc, tk, su, rk] = await Promise.all([
    api.materials(pid).catch(() => ({ materials: [] })),
    api.references(pid).catch(() => ({ references: [] })),
    api.craftCards(pid).catch(() => ({ craftCards: [] })),
    api.techniques().catch(() => ({ techniques: [], types: {} })),
    api.sourceUsage(pid).catch(() => ({ items: [] })),
    api.rankings().catch(() => ({ entries: [] })),
  ]);
  if (S.view !== 'materials' || S.project?.id !== pid) return;
  materials = r.materials || [];
  references = rr.references || [];
  craftCards = cc.craftCards || [];
  techniques = tk.techniques || [];
  techTypes = tk.types || {};
  sourceUsage = new Map((su.items || []).map((x) => [`${x.kind}:${x.id}`, x]));
  rankings = rk.entries || [];
  const projectGenre = genreLabel(S.project.genre || '');
  root.innerHTML = `
    <div class="section-head">
      <div><h2>题材素材库</h2><span class="sub">考据、设定参考、片段素材。生成时按标签与关键词检索注入，不会整篇塞进上下文</span></div>
      <button class="btn primary" id="mat-add">＋ 添加素材</button>
    </div>
    <div class="card flat mb" style="padding:12px">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:12px">
        <div>
          <b>参考拆书</b>
          <div class="tiny muted">抓取公开网页或粘贴正文，提炼核心内容、核心观点、核心爆点；只保存分析，不保存原文。</div>
        </div>
        <span class="chip warn tiny">仅限公开内容 / 请勿洗稿</span>
      </div>
      <div class="grid-3 mt">
        <div class="field"><label>公开小说 URL</label><input class="input" id="ref-url" placeholder="https://…（公开可访问的章节页）" /></div>
        <div class="field"><label>参考书名（可选）</label><input class="input" id="ref-title" placeholder="自动读取网页标题" /></div>
        <div class="field"><label>类型路由</label>
          <select class="select" id="ref-genre">
            ${['通用', '悬疑', '言情', '无限流', '玄幻仙侠', '历史', '都市', '科幻'].map((g) => `<option value="${g}" ${(projectGenre && g !== '通用' && (projectGenre.includes(g) || g.includes(projectGenre))) ? 'selected' : ''}>${g}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="field mt"><label>或粘贴正文（优先使用）</label>
        <textarea class="textarea" id="ref-text" rows="4" placeholder="把要拆解的公开章节/片段粘贴到这里"></textarea></div>
      <div class="row wrap mt" style="gap:10px;align-items:center">
        <label class="small">阅读范围
          <select class="select" id="ref-chunks" style="width:170px;padding:4px 8px">
            <option value="2">取样 2 段</option><option value="4" selected>取样 4 段</option><option value="6">取样 6 段</option><option value="8">取样 8 段</option><option value="0">全篇精读（≤120 段）</option>
          </select>
        </label>
        <button class="btn primary" id="ref-analyze">抓取并拆解</button>
        <span class="tiny muted">全篇精读会逐段分析、分组汇总，耗时和费用更高；不登录、不绕过付费墙。</span>
      </div>
    </div>
    <div class="card flat mb shot-zone" id="shot-zone" tabindex="0">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:12px">
        <div>
          <b>截图收录</b>
          <div class="tiny muted">上传截图、Ctrl+V 粘贴，或截取屏幕；本机 OCR 识别后可编辑并存入素材库。</div>
        </div>
        <span class="chip ok tiny">本机识别 / 不上传云端</span>
      </div>
      <div class="row wrap mt" style="gap:8px">
        <button class="btn" id="shot-upload" type="button">上传截图</button>
        <button class="btn" id="shot-capture" type="button">截取屏幕</button>
        <input id="shot-file" type="file" accept="image/png,image/jpeg" hidden />
        <span class="tiny muted">也可以把图片直接拖到这里。</span>
      </div>
    </div>
    <div class="grid-2 scroll-panes mb">
      <div class="card">
        <div class="card-title">检索预览 <span class="hint">模拟生成时的 BM25 召回</span></div>
        <div class="row"><input class="input" id="mat-q" placeholder="输入本章关键词，例如：典当 记忆 代价" />
          <button class="btn" id="mat-search">检索</button></div>
        <div id="mat-hits" class="mt">${hits.length ? hitsHtml() : '<div class="small muted">输入关键词看看会召回哪些素材块。</div>'}</div>
      </div>
      <div class="card flat">
        <div class="card-title">使用规则</div>
        <ul class="small muted" style="margin:0;padding-left:18px;line-height:1.9">
          <li>素材按段落切块（默认 600 字），检索命中的是"块"而不是整篇。</li>
          <li>标签会提高召回权重；题材考据建议打 <span class="chip plain tiny">考据</span> 标签。</li>
          <li>注入时标注来源，正文不会照抄，只作为细节与逻辑依据。</li>
          <li>参考拆解是学习资料，不自动注入正文；请勿用于复制或洗稿。</li>
        </ul>
      </div>
    </div>
    <div id="tech-lib">${techniquesHtml()}</div>
    <div id="rk-lib">${rankingHtml()}</div>
    <div id="naming-search">${namingSearchHtml()}</div>
    <div class="section-head"><h2 style="font-size:15px">参考拆解</h2><span class="sub">${references.length} 本</span></div>
    ${references.length ? `<div class="mat-list">${references.map(referenceHtml).join('')}</div>`
      : emptyState('拆', '还没有参考拆解', '输入公开小说 URL 或粘贴正文，提炼核心内容、观点和爆点。')}
    <div class="section-head">
      <div><h2 style="font-size:15px">灵感卡库</h2><span class="sub">${craftCards.length} 张 · 写正文时按本章关键词实时召回</span></div>
      <div class="btn-row">
        <button class="btn tiny" id="craft-add">＋ 新增卡</button>
        <button class="btn tiny ghost" id="craft-dedupe">合并重复</button>
      </div>
    </div>
    ${craftCards.length ? `<div class="row wrap mb" style="gap:4px">
      ${[['all', '全部'], ...Object.entries(CRAFT_LABELS)].map(([k, l]) => `<button class="btn tiny ${craftFilter === k ? 'primary' : 'ghost'}" data-craft-filter="${k}">${l}</button>`).join('')}
    </div>
    <div class="craft-grid" id="craft-grid">${filteredCards().map(craftCardHtml).join('') || '<div class="small muted">这个分类下还没有卡片。</div>'}</div>`
      : emptyState('卡', '还没有灵感卡', '参考拆解完成后会自动把核心能力、叙事、叙事片段、观点片段和爆点存成卡片。')}
    <div class="section-head"><h2 style="font-size:15px">全部素材</h2><span class="sub">${materials.length} 篇 / ${materials.reduce((a, m) => a + m.chunks.length, 0)} 块</span></div>
    ${materials.length ? `<div class="mat-list">${materials.map((m) => `
      <div class="mat-item">
        <div class="m-head">
          <span class="m-title">${esc(m.title)}</span>
          ${(m.tags || []).map((t) => `<span class="chip plain tiny">${esc(t)}</span>`).join('')}
          <span class="tiny muted" style="margin-left:auto">${m.chunks.length} 块</span>
          ${usageChip('material', m.id, m.title)}
          <button class="btn tiny ghost" data-del="${m.id}">删除</button>
        </div>
        <div class="m-preview">${esc(m.chunks[0]?.text || '')}</div>
      </div>`).join('')}</div>`
      : emptyState('材', '还没有素材', '把设定集、考据笔记、喜欢的段落贴进来，生成时会被按需召回。')}
  `;
  bind(root);
}

export function primary() { return addMaterial(); }

const CRAFT_LABELS = { ability: '核心能力', narrative: '叙事手法', fragment: '叙事片段', viewpoint: '观点片段', style: '样式精华', structure: '故事结构', character: '人物塑造', meme: '用梗时机', hook: '爆点切入', foreshadow: '埋点规则' };

function filteredCards() {
  return craftFilter === 'all' ? craftCards : craftCards.filter((c) => c.type === craftFilter);
}

function craftCardHtml(c) {
  return `<div class="craft-card">
    <div class="row" style="justify-content:space-between;gap:6px">
      <span class="chip ${c.type === 'ability' ? 'ok' : 'plain'} tiny">${esc(CRAFT_LABELS[c.type] || '技法')}</span>
      <button class="btn tiny ghost" data-del-craft="${c.id}" style="color:var(--bad)">删除</button>
    </div>
    <div class="craft-title">${esc(c.title || '未命名卡')}</div>
    <div class="craft-summary">${esc(c.summary || '')}</div>
    ${c.usage ? `<div class="craft-use">${esc(c.usage)}</div>` : ''}
    <div class="row wrap mt" style="gap:4px">${usageChip('craft', c.id, c.title)}${(c.tags || []).map((t) => `<span class="chip plain tiny">${esc(t)}</span>`).join('')}</div>
    ${c.sourceTitle ? `<div class="tiny muted mt">来源：${esc(c.sourceTitle)}</div>` : ''}
  </div>`;
}

function listHtml(items = []) {
  return items.length ? `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<div class="small muted">—</div>';
}

function ruleHtml(items = [], nameKey = 'name', lines = () => []) {
  if (!items.length) return '<div class="small muted">—</div>';
  return `<div class="col" style="gap:6px">${items.map((x) => {
    const out = lines(x).filter(Boolean);
    return `<div class="ref-char"><b>${esc(x[nameKey] || '规则')}</b>${out.map((s) => `<div class="small">${esc(s)}</div>`).join('')}</div>`;
  }).join('')}</div>`;
}

function qualityHtml(ref) {
  const q = ref.quality;
  if (!q) return '';
  return `<div class="row wrap mt" style="gap:6px">
    <span class="chip plain tiny">${q.chapters || 0} 章结构</span>
    <span class="chip ${q.evidenceRatio >= 0.6 ? 'teal' : 'warn'} tiny">证据 ${q.evidenceVerified}/${q.evidenceTotal}</span>
    <span class="chip plain tiny">新增 ${q.cardCount} 卡${q.mergedCount ? ` · 合并 ${q.mergedCount}` : ''}</span>
    <span class="chip plain tiny">覆盖 ${Math.round((q.readRatio || 0) * 100)}%</span>
  </div>
  ${(q.warnings || []).length ? `<div class="flag-row mt"><span class="chip warn tiny">质量提示</span><span class="small">${q.warnings.map(esc).join('；')}</span></div>` : ''}`;
}

function structureHtml(ref) {
  const s = ref.structure;
  const list = ref.chapters || [];
  if (!s) return '';
  const hooks = Object.entries(s.hookCounts || {}).map(([k, v]) => `${k}${v}`).join('、') || '—';
  return `<details class="ref-details">
    <summary>结构与章节量化</summary>
    <div class="ref-analysis">
      <div class="row wrap" style="gap:14px">
        <span class="small">章节 <b>${s.chapterCount}</b></span>
        <span class="small">平均句长 <b>${s.avgSentence}</b> 字</span>
        <span class="small">平均段长 <b>${s.avgParagraph}</b> 字</span>
        <span class="small">对话占比 <b>${Math.round((s.dialogueRatio || 0) * 100)}%</b></span>
      </div>
      <div class="small muted mt">章末钩子分布：${esc(hooks)}${s.longest ? ` · 最长 ${esc(s.longest.title)} ${s.longest.chars} 字` : ''}${s.shortest ? ` · 最短 ${esc(s.shortest.title)} ${s.shortest.chars} 字` : ''}</div>
      ${list.length ? `<div class="canon-list mt">${list.slice(0, 60).map((c) => `<div class="canon-item">
        <div class="ci-head"><span class="ci-title">第${c.n}章 ${esc(c.title)}</span>
          <span class="chip plain tiny">${c.chars} 字</span>
          <span class="chip plain tiny">句均 ${c.avgSentence}</span>
          <span class="chip plain tiny">对话 ${Math.round((c.dialogueRatio || 0) * 100)}%</span>
          <span class="chip ${c.hookType === '陈述' ? 'plain' : 'warn'} tiny">章末 ${esc(c.hookType)}</span>
        </div>
        ${c.lastLine ? `<div class="tiny muted">${esc(c.lastLine)}</div>` : ''}
      </div>`).join('')}${list.length > 60 ? `<div class="tiny muted mt">只展示前 60 章，共 ${list.length} 章。</div>` : ''}</div>` : ''}
    </div>
  </details>`;
}

function evidenceHtml(ref) {
  const list = ref.evidence || [];
  if (!list.length) return '';
  const verified = list.filter((e) => e.verified).length;
  return `<details class="ref-details">
    <summary>证据锚点（${verified}/${list.length} 已核验）</summary>
    <div class="ref-analysis">
      <div class="tiny muted">引文逐字回查原文；未核验的只作线索，不要当成事实。</div>
      <div class="canon-list mt">${list.slice(0, 40).map((e) => `<div class="canon-item">
        <div class="ci-head">
          <span class="chip ${e.verified ? 'teal' : 'warn'} tiny">${e.verified ? '已核验' : '未核验'}</span>
          <span class="ci-title">${esc(e.claim || '证据')}</span>
          <span class="tiny muted">第 ${e.chunk} 段</span>
        </div>
        ${e.quote ? `<div class="ci-body">“${esc(e.quote)}”</div>` : ''}
      </div>`).join('')}</div>
    </div>
  </details>`;
}

function usageChip(kind, id, title) {
  const rec = sourceUsage.get(`${kind}:${id}`);
  if (!rec?.count) return '';
  return `<button class="btn tiny ghost" data-usage-kind="${esc(kind)}" data-usage-id="${esc(id)}" data-usage-title="${esc(title || '')}" title="被 ${rec.count} 章引用">被 ${rec.count} 章引用</button>`;
}

function openUsage(kind, id, title) {
  const rec = sourceUsage.get(`${kind}:${id}`);
  if (!rec) return toast('还没有引用记录');
  openModal(`
    <h2>引用记录</h2>
    <div class="m-sub">${esc(title || rec.title)} · 共 ${rec.count} 章引用了这块内容。</div>
    <div class="row wrap" style="gap:6px">${rec.chapters.map((n) => `<button class="btn sm" data-usage-jump="${n}">第 ${n} 章</button>`).join('')}</div>
    <div class="tiny muted mt">只统计写入时实际注入上下文的素材/技法卡；重写选段不会重复计数。</div>
    <div class="modal-foot"><button class="btn ghost" data-close>关闭</button></div>
  `, {
    onMount(m) {
      $$('[data-usage-jump]', m).forEach((b) => b.addEventListener('click', () => {
        closeModal();
        location.hash = `#write/${b.dataset.usageJump}`;
      }));
    },
  });
}

function rankingHtml() {
  const preview = rankingPreview;
  const genreLabelOf = { mystery: '悬疑', xuanhuan: '玄幻', xianxia: '仙侠', urban: '都市', scifi: '科幻', romance: '言情', history: '历史', infinite: '无限流', cthulhu: '克苏鲁', farming: '种田', palace: '宫斗' };
  return `<details class="card mb" style="padding:12px" ${rankings.length ? '' : 'open'}>
    <summary class="serif" style="cursor:pointer">市场扫榜（手动导入 · 已存 ${rankings.length} 份）</summary>
    <div class="tiny muted mt">把平台榜单复制粘贴进来，每行一条，例如「书名 | 标签 | 字数 | 评分」。只做本地解析，不抓页面、不登录平台。</div>
    <div class="field mt"><label>榜单文本</label>
      <textarea class="input" id="rk-text" rows="5" placeholder="番茄小说 男频热榜&#10;1. 我在末世开超市 | 末世 系统 | 128万 | 9.2&#10;2. 《示例作品》 | 悬疑 诡计 | 86.5万 | 8.9"></textarea></div>
    <div class="row wrap mt" style="gap:6px">
      <input class="input" id="rk-label" placeholder="榜单名称（可选）" style="flex:1;min-width:160px" />
      <button class="btn sm" id="rk-parse">解析预览</button>
      <button class="btn sm primary" id="rk-save">保存榜单</button>
      <button class="btn sm ghost" id="rk-genes" title="只抽象命名模式，不保存原书名">提炼命名基因</button>
    </div>
    ${namingPreview?.length ? `<div class="card flat mt" style="padding:10px">
      <div class="row wrap" style="gap:6px;align-items:center">
        <span class="chip ok tiny">命名基因 +${namingPreview.length}</span>
        <span class="tiny muted">已入库，新建长篇会优先避开最近用过的书名/设定</span>
      </div>
      <div class="grid-3 mt" style="gap:8px">
        ${namingPreview.map((g) => `<div class="card flat" style="padding:8px">
          <div class="tiny muted">${esc(g.shape || '命名基因')}</div>
          <div class="small mt">${esc((g.examples?.[0]?.title) || '—')}</div>
          <div class="tiny muted mt">${esc((g.examples?.[0]?.premise) || '')}</div>
          <div class="row wrap mt" style="gap:4px">${(g.motifs || []).slice(0, 3).map((m) => `<span class="chip tiny">${esc(m)}</span>`).join('')}</div>
        </div>`).join('')}
      </div>
    </div>` : ''}
    ${preview ? `<div class="mt">
      <div class="row wrap" style="gap:6px">
        <span class="chip ${preview.items.length ? 'ok' : 'warn'} tiny">${preview.items.length} 条</span>
        ${preview.platform ? `<span class="chip plain tiny">识别平台：${esc(preview.platform)}</span>` : ''}
        ${preview.summary?.medianWords ? `<span class="chip plain tiny">字数中位 ${Math.round(preview.summary.medianWords / 10000 * 10) / 10} 万</span>` : ''}
        ${(preview.summary?.byGenre || []).slice(0, 4).map((g) => `<span class="chip plain tiny">${esc(genreLabelOf[g.id] || g.id)} ${g.count}</span>`).join('')}
      </div>
      ${preview.warnings?.length ? `<div class="tiny muted mt">${esc(preview.warnings.join('；'))}</div>` : ''}
      <div class="col mt" style="gap:4px;max-height:220px;overflow:auto">
        ${preview.items.slice(0, 40).map((x, i) => `<div class="row small" style="gap:8px">
          <span class="tiny muted" style="width:22px">${i + 1}</span>
          <span style="flex:1">${esc(x.title)}</span>
          ${x.genre ? `<span class="chip plain tiny">${esc(genreLabelOf[x.genre] || x.genre)}</span>` : ''}
          ${x.words ? `<span class="tiny muted">${Math.round(x.words / 1000) / 10} 万</span>` : ''}
        </div>`).join('')}
      </div>
    </div>` : ''}
    ${rankings.length ? `<div class="hr"></div>
      <div class="col" style="gap:6px">${rankings.map((e) => `<div class="canon-item">
        <div class="ci-head">
          <span class="ci-title">${esc(e.label)}</span>
          <span class="chip plain tiny">${e.items?.length || 0} 条</span>
          ${e.platform ? `<span class="chip plain tiny">${esc(e.platform)}</span>` : ''}
          <span class="tiny muted" style="margin-left:auto">${esc((e.at || '').slice(0, 10))}</span>
          <button class="btn tiny ghost" data-rk-del="${e.id}" style="color:var(--bad)">删除</button>
        </div>
        <div class="ci-body muted small">${esc((e.items || []).slice(0, 6).map((x) => x.title).join('、'))}${(e.items || []).length > 6 ? ' 等' : ''}</div>
      </div>`).join('')}</div>` : ''}
  </details>`;
}

function namingSearchHtml() {
  const r = namingSearch;
  const genreLabelOf = { mystery: '悬疑', xuanhuan: '玄幻', xianxia: '仙侠', urban: '都市', scifi: '科幻', romance: '言情', history: '历史', infinite: '无限流', cthulhu: '克苏鲁', farming: '种田', palace: '宫斗' };
  const sourceLabel = { classic: '经典', llm: 'AI', trend: '趋势', material: '素材', import: '导入' };
  return `<details class="card mb" style="padding:12px" ${r ? 'open' : ''}>
    <summary class="serif" style="cursor:pointer">命名库搜索（本地字面匹配 · 不调模型）</summary>
    <div class="tiny muted mt">搜书名、设定、主题、骨架、意象、标签。写新书卡壳时先来这里翻已有基因，比重新抽一遍省额度。</div>
    <div class="row wrap mt" style="gap:6px">
      <input class="input" id="ns-q" placeholder="例如：当铺 记忆 代价" style="flex:2;min-width:200px" value="${esc(r?.q || '')}" />
      <select class="input" id="ns-genre" style="flex:0 0 120px">
        <option value="">全部题材</option>
        ${Object.entries(genreLabelOf).map(([k, l]) => `<option value="${k}" ${r?.genre === k ? 'selected' : ''}>${l}</option>`).join('')}
      </select>
      <button class="btn sm" id="ns-search">搜索</button>
      <button class="btn sm ghost" id="ns-clear">清空</button>
    </div>
    ${r ? (r.items?.length ? `<div class="col mt" style="gap:6px">
      <div class="tiny muted">命中 ${r.total} 条${r.total > r.items.length ? `，显示前 ${r.items.length} 条` : ''}</div>
      ${r.items.map((x) => `<div class="canon-item">
        <div class="ci-head">
          <span class="ci-title">${esc(x.examples?.[0]?.title || x.theme || '未命名基因')}</span>
          <span class="chip plain tiny">${esc(sourceLabel[x.source] || x.source || '')}</span>
          ${x.match ? `<span class="chip ok tiny">命中${esc(x.match)}</span>` : ''}
          <span class="tiny muted" style="margin-left:auto">相关度 ${x.score}</span>
          <button class="btn tiny ghost" data-ns-fb="good" data-ns-id="${esc(x.id)}" title="这个基因合适，提高再抽到的概率">合适</button>
          <button class="btn tiny ghost" data-ns-fb="bad" data-ns-id="${esc(x.id)}" title="这个基因不合适，降低权重" style="color:var(--bad)">不合适</button>
        </div>
        <div class="ci-body muted small">
          ${esc(x.shape || x.theme || '')}
          ${(x.motifs || []).slice(0, 4).map((m) => `<span class="chip plain tiny">${esc(m)}</span>`).join('')}
          ${(x.tags || []).slice(0, 3).map((t) => `<span class="chip plain tiny">${esc(genreLabelOf[t] || t)}</span>`).join('')}
        </div>
        ${x.examples?.[0]?.premise ? `<div class="tiny muted" style="padding:0 2px 4px">${esc(x.examples[0].premise)}</div>` : ''}
      </div>`).join('')}
    </div>` : '<div class="small muted mt">没有命中。换个更短的词，或先到「市场扫榜」提炼一批命名基因。</div>') : ''}
  </details>`;
}

function bindNamingSearch(root) {
  const box = $('#naming-search', root);
  if (!box) return;
  const rerender = () => { box.innerHTML = namingSearchHtml(); bindNamingSearch(root); };
  const run = async () => {
    const q = $('#ns-q', box)?.value.trim() || '';
    const genre = $('#ns-genre', box)?.value || '';
    try {
      const r = await api.namingSearch({ q, genre, limit: 30 });
      namingSearch = { ...r, genre };
      rerender();
    } catch (e) { toast(e.message, 'err'); }
  };
  $('#ns-search', box)?.addEventListener('click', run);
  $('#ns-q', box)?.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
  $('#ns-clear', box)?.addEventListener('click', () => { namingSearch = null; rerender(); });
  $$('[data-ns-fb]', box).forEach((b) => b.addEventListener('click', async () => {
    try {
      const r = await api.namingFeedback({ id: b.dataset.nsId, verdict: b.dataset.nsFb });
      toast(b.dataset.nsFb === 'good' ? `已记下：合适（质量分 ${r.score}）` : `已记下：不合适（质量分 ${r.score}）`);
      await run(); // 重新搜索，分数/排序立即反映
    } catch (e) { toast(e.message, 'err'); }
  }));
}

function bindRanking(root) {
  const rerender = () => { $('#rk-lib', root).innerHTML = rankingHtml(); bindRanking(root); };
  $('#rk-parse', root)?.addEventListener('click', async () => {
    const text = $('#rk-text', root).value.trim();
    if (!text) return toast('先粘贴榜单文本', 'err');
    try {
      rankingPreview = await api.rankingParse({ text });
      rerender();
      toast(`解析到 ${rankingPreview.items.length} 条`);
    } catch (e) { toast(e.message, 'err'); }
  });
  $('#rk-save', root)?.addEventListener('click', async () => {
    const text = $('#rk-text', root).value.trim();
    if (!text) return toast('先粘贴榜单文本', 'err');
    try {
      const r = await api.rankingSave({ text, label: $('#rk-label', root)?.value.trim() || '' });
      rankings = (await api.rankings()).entries || [];
      rankingPreview = null;
      rerender();
      toast(`榜单已保存（共 ${r.total} 份）`);
    } catch (e) { toast(e.message, 'err'); }
  });
  $('#rk-genes', root)?.addEventListener('click', async () => {
    const text = $('#rk-text', root).value.trim();
    if (!text) return toast('先粘贴榜单文本', 'err');
    const btn = $('#rk-genes', root);
    const old = btn.textContent;
    btn.disabled = true;
    btn.textContent = '提炼中…';
    try {
      const r = await api.namingTrend({ text, label: $('#rk-label', root)?.value.trim() || '' });
      namingPreview = r.genes || [];
      rerender();
      toast(`命名库 +${r.added} 张（${r.total}/${r.max}），跳过 ${r.skipped} 张`);
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = old;
    }
  });
  $$('[data-rk-del]', root).forEach((b) => b.addEventListener('click', async () => {
    try {
      await api.delRanking(b.dataset.rkDel);
      rankings = (await api.rankings()).entries || [];
      rerender();
      toast('榜单已删除');
    } catch (e) { toast(e.message, 'err'); }
  }));
}

function techniquesHtml() {
  if (!techniques.length) return '';
  const filtered = techFilter === 'all' ? techniques : techniques.filter((t) => t.type === techFilter);
  const stageLabel = (t) => ((t.stage || []).includes('golden3') ? '黄金三章' : (t.stage || []).includes('ending') ? '卷末/高潮' : '常用');
  return `<details class="card mb" style="padding:12px">
    <summary class="serif" style="cursor:pointer">内置技法库（${techniques.length} 条 · 写作/大纲自动注入；构思页可整库关闭）</summary>
    <div class="row wrap mt" style="gap:4px">
      ${[['all', '全部'], ...Object.entries(techTypes)].map(([k, l]) => `<button class="btn tiny ${techFilter === k ? 'primary' : 'ghost'}" data-tech-filter="${k}">${esc(l)}</button>`).join('')}
    </div>
    <div class="col mt" style="gap:6px">
      ${filtered.map((t) => `<div class="canon-item">
        <div class="ci-head">
          <span class="chip plain tiny">${esc(techTypes[t.type] || t.type)}</span>
          <span class="ci-title">${esc(t.title)}</span>
          ${usageChip('technique', t.id, t.title)}
          <span class="tiny muted" style="margin-left:auto">${stageLabel(t)}</span>
        </div>
        <div class="ci-body muted small">${esc(t.summary)}<br/><span class="tiny">用法：${esc(t.usage)}</span>${t.genres?.length ? ` <span class="chip teal tiny">${esc(t.genres.join('/'))}</span>` : ''}</div>
      </div>`).join('') || '<div class="small muted">该类型暂无卡片</div>'}
    </div>
  </details>`;
}

function referenceHtml(ref) {
  const a = ref.analysis || {};
  const hooks = (a.hooks || []).map((h) => `<div class="ref-hook"><span class="chip plain tiny">${esc(h.type || '爆点')}</span><span>${esc(h.desc || '')}</span>${h.why ? `<span class="tiny muted">为什么有效：${esc(h.why)}</span>` : ''}</div>`).join('');
  const chars = (a.characters || []).map((c) => `<div class="ref-char"><b>${esc(c.name || '未命名')}</b> <span class="tiny muted">${esc(c.role || '')}</span><br/><span class="small">想要：${esc(c.want || '—')}；缺陷：${esc(c.flaw || '—')}；弧光：${esc(c.arc || '—')}</span></div>`).join('');
  const cov = ref.coverage || {};
  const coverage = `${cov.mode === 'full' ? '全篇' : '取样'} 已读 ${cov.readChunks || ref.chunkCount || 0}/${cov.totalChunks || ref.chunkCount || 0} 段${cov.truncated ? '（超上限均匀取样）' : ''}`;
  return `<div class="mat-item ref-item">
    <div class="m-head">
      <span class="m-title">${esc(ref.title)}</span>
      <span class="chip ok tiny">参考拆解</span>
      <span class="tiny muted">${ref.chars || 0} 字 · ${coverage}</span>
      <button class="btn tiny ghost" data-ref-themes="${esc(ref.title || '')}" title="把这本参考的爆点/观点提炼成主题种子">转主题种子</button>
      <button class="btn tiny ghost" data-del-ref="${ref.id}" style="margin-left:auto;color:var(--bad)">删除</button>
    </div>
    ${ref.sourceUrl ? `<a class="tiny muted" href="${esc(ref.sourceUrl)}" target="_blank" rel="noreferrer">${esc(ref.sourceUrl)}</a>` : ''}
    <div class="m-preview">${esc(a.premise || '')}</div>
    ${qualityHtml(ref)}
    ${structureHtml(ref)}
    ${evidenceHtml(ref)}
    <details class="ref-details">
      <summary>查看拆解</summary>
      <div class="ref-analysis">
        <h4>核心内容</h4><div class="ref-text">${esc(a.core || '—')}</div>
        <h4>核心观点</h4>${listHtml(a.themes || [])}
        <h4>核心能力</h4>${(a.abilities || []).length ? `<div class="col" style="gap:6px">${a.abilities.map((x) => `<div class="ref-char"><b>${esc(x.name || '核心能力')}</b><div class="small">${esc(x.summary || '')}</div>${x.why ? `<div class="tiny muted">为什么有效：${esc(x.why)}</div>` : ''}</div>`).join('')}</div>` : '<div class="small muted">—</div>'}
        <h4>叙事手法</h4>${(a.narrative || []).length ? `<div class="col" style="gap:6px">${a.narrative.map((x) => `<div class="ref-char"><b>${esc(x.name || '叙事手法')}</b><div class="small">${esc(x.pattern || '')}</div>${x.effect ? `<div class="tiny muted">作用：${esc(x.effect)}</div>` : ''}</div>`).join('')}</div>` : '<div class="small muted">—</div>'}
        <h4>叙事片段</h4>${(a.narrativeFragments || []).length ? `<div class="col" style="gap:6px">${a.narrativeFragments.map((x) => `<div class="ref-char"><b>${esc(x.name || '叙事片段')}</b><div class="small">${esc(x.pattern || '')}</div>${x.effect ? `<div class="tiny muted">适合位置：${esc(x.effect)}</div>` : ''}</div>`).join('')}</div>` : '<div class="small muted">—</div>'}
        <h4>观点片段</h4>${(a.viewpointFragments || []).length ? `<div class="col" style="gap:6px">${a.viewpointFragments.map((x) => `<div class="ref-char"><b>${esc(x.idea || '观点')}</b>${x.use ? `<div class="tiny muted">适用：${esc(x.use)}</div>` : ''}</div>`).join('')}</div>` : '<div class="small muted">—</div>'}
        <h4>样式精华</h4>${ruleHtml(a.styleEssence, 'name', (x) => [x.pattern, x.effect])}
        <h4>故事结构</h4>${ruleHtml(a.structureRules, 'name', (x) => [x.pattern, x.effect])}
        <h4>人物塑造</h4>${ruleHtml(a.characterRules, 'name', (x) => [x.pattern, x.effect])}
        <h4>用梗时机</h4>${ruleHtml(a.memeRules, 'name', (x) => [x.timing, x.effect, x.risk ? `失效：${x.risk}` : ''])}
        <h4>爆点切入</h4>${ruleHtml(a.hookRules, 'type', (x) => [x.entry, x.why, x.when ? `适合：${x.when}` : ''])}
        <h4>埋点规则</h4>${ruleHtml(a.foreshadowRules, 'rule', (x) => [x.setup, x.payoff ? `回收：${x.payoff}` : '', x.risk ? `风险：${x.risk}` : ''])}
        <h4>核心爆点</h4>${hooks || '<div class="small muted">—</div>'}
        <h4>结构</h4>${listHtml(a.structure || [])}
        <h4>人物</h4>${chars || '<div class="small muted">—</div>'}
        <h4>文风</h4><div class="ref-text">${esc(a.style || '—')}</div>
        <h4>可借鉴</h4>${listHtml(a.lessons || [])}
        <h4>注意</h4>${listHtml(a.avoid || [])}
        <div class="row wrap mt">${(a.tags || []).map((t) => `<span class="chip tiny">${esc(t)}</span>`).join('')}</div>
      </div>
    </details>
  </div>`;
}

function hitsHtml() {
  return hits.map((h) => `<div class="hit">
    <div class="h-top"><span class="chip plain tiny">${esc(h.kind)}</span>
      <span class="small">${esc(h.title)}</span><span class="h-score" style="margin-left:auto">${h.score}</span></div>
    <div class="h-text">${esc(h.text)}</div>
  </div>`).join('') || '<div class="small muted">没有命中。</div>';
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ''));
    fr.onerror = () => reject(new Error('读取图片失败'));
    fr.readAsDataURL(file);
  });
}

async function compressImage(file, max = 1800) {
  const raw = await readFileAsDataUrl(file);
  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error('图片格式无法解析'));
    img.src = raw;
  });
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/png');
}

function openOcrPreview(text, defaultTitle = '') {
  openModal(`
    <div class="row" style="justify-content:space-between;align-items:flex-start;gap:12px">
      <div><h2>截图收录</h2><div class="m-sub">本机 OCR 识别结果，可修改后存入素材库。</div></div>
      <span class="chip ok tiny">本机识别</span>
    </div>
    <div class="field mt"><label>标题</label><input class="input" id="ocr-title" value="${esc(defaultTitle)}" /></div>
    <div class="field mt"><label>识别文字（可编辑）</label><textarea class="textarea" id="ocr-text" rows="12">${esc(text)}</textarea></div>
    <div class="field mt"><label>标签（逗号分隔）</label><input class="input" id="ocr-tags" value="截图, OCR, 素材" /></div>
    <div class="modal-foot">
      <button class="btn ghost" data-close>取消</button>
      <button class="btn primary" id="ocr-save">保存到素材库</button>
    </div>
  `, {
    wide: true,
    onMount(m) {
      $('#ocr-save', m).addEventListener('click', async () => {
        const title = $('#ocr-title', m).value.trim() || '截图素材';
        const content = $('#ocr-text', m).value.trim();
        if (!content) return toast('识别文字为空', 'err');
        try {
          await api.addMaterial(S.project.id, {
            title, content,
            tags: $('#ocr-tags', m).value.split(/[，,]/).map((s) => s.trim()).filter(Boolean),
          });
          closeModal();
          await render($('#view'));
          toast('截图已收录到素材库');
        } catch (e) { toast(e.message, 'err'); }
      });
    },
  });
}

async function handleImageFile(file) {
  if (!file?.type?.startsWith('image/')) return toast('请选择图片文件', 'err');
  try {
    const image = await compressImage(file);
    const r = await progress.track('识别截图', () => api.ocr(S.project.id, image), {
      detail: 'Windows 本机 OCR · 图片不上传云端',
    });
    const title = (file.name || '').replace(/\.[^.]+$/, '') || `截图素材 ${new Date().toLocaleDateString('zh-CN')}`;
    openOcrPreview(r.text, title);
  } catch (e) { toast(e.message, 'err'); }
}

async function captureScreen() {
  if (!navigator.mediaDevices?.getDisplayMedia) return toast('当前浏览器不支持截屏，请用上传/粘贴', 'err');
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    const video = document.createElement('video');
    video.srcObject = stream;
    await video.play();
    await new Promise((r) => setTimeout(r, 180));
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL('image/png');
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
    const r = await progress.track('识别截图', () => api.ocr(S.project.id, image), {
      detail: 'Windows 本机 OCR · 图片不上传云端',
    });
    openOcrPreview(r.text, `屏幕截图 ${new Date().toLocaleString('zh-CN')}`);
  } catch (e) {
    if (e?.name === 'NotAllowedError') toast('未授权截屏', 'err');
    else toast(e.message || '截屏失败', 'err');
  } finally {
    try { stream?.getTracks().forEach((t) => t.stop()); } catch {}
  }
}

function bind(root) {
  const shotFile = $('#shot-file', root);
  $('#shot-upload', root)?.addEventListener('click', () => shotFile?.click());
  shotFile?.addEventListener('change', () => {
    const f = shotFile.files?.[0];
    if (f) handleImageFile(f);
    shotFile.value = '';
  });
  $('#shot-capture', root)?.addEventListener('click', captureScreen);
  const zone = $('#shot-zone', root);
  if (zone) {
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag'));
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('drag');
      const f = e.dataTransfer?.files?.[0];
      if (f) handleImageFile(f);
    });
  }
  if (pasteHandler) document.removeEventListener('paste', pasteHandler);
  pasteHandler = (e) => {
    if (S.view !== 'materials' || !document.querySelector('#shot-zone')) return;
    const item = [...(e.clipboardData?.items || [])].find((x) => x.type.startsWith('image/'));
    if (!item) return;
    const f = item.getAsFile();
    if (f) { e.preventDefault(); handleImageFile(f); }
  };
  document.addEventListener('paste', pasteHandler);

  $('#mat-add', root).addEventListener('click', addMaterial);
  $('#mat-search', root).addEventListener('click', doSearch);
  $('#mat-q', root).addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });
  $('#ref-analyze', root)?.addEventListener('click', async () => {
    const url = $('#ref-url', root).value.trim();
    const text = $('#ref-text', root).value.trim();
    const title = $('#ref-title', root).value.trim();
    if (!url && !text) return toast('请输入公开 URL，或粘贴正文', 'err');
    const btn = $('#ref-analyze', root);
    btn.disabled = true;
    try {
      const r = await progress.track('拆解参考小说', () => api.analyzeReference(S.project.id, {
        url, text, title,
        genre: $('#ref-genre', root)?.value || '',
        maxChunks: Number($('#ref-chunks', root).value) || 4,
      }), { detail: '抓取/分块 → 结构量化 → 证据核验 → 卡片去重' });
      const q = r.reference?.quality || {};
      toast(`拆解完成：新增 ${r.cards?.length || 0} 张卡${r.merged ? `，合并 ${r.merged}` : ''} · 证据 ${q.evidenceVerified || 0}/${q.evidenceTotal || 0}`);
      await render(root);
    } catch (e) { toast(e.message, 'err'); }
    finally { btn.disabled = false; }
  });
  $$('[data-del]', root).forEach((b) => b.addEventListener('click', async () => {
    const ok = await confirmDialog('删除这篇素材？', '已注入过的章节不受影响。', { danger: true, okText: '删除' });
    if (!ok) return;
    await api.delMaterial(S.project.id, b.dataset.del);
    render($('#view'));
  }));
  $$('[data-del-ref]', root).forEach((b) => b.addEventListener('click', async () => {
    const ok = await confirmDialog('删除这份参考拆解？', '只删除分析结果，不会影响你的作品。', { danger: true, okText: '删除' });
    if (!ok) return;
    try {
      await api.delReference(S.project.id, b.dataset.delRef);
      await render(root);
      toast('参考拆解已删除');
    } catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-del-craft]', root).forEach((b) => b.addEventListener('click', async () => {
    try {
      await api.delCraftCard(S.project.id, b.dataset.delCraft);
      await render(root);
      toast('灵感卡已删除');
    } catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-ref-themes]', root).forEach((b) => b.addEventListener('click', async () => {
    try {
      const r = await api.themePoolMaterials({ projectId: S.project.id, refTitle: b.dataset.refThemes });
      toast(r.added?.length
        ? `已把《${b.dataset.refThemes}》提炼成 ${r.added.length} 条主题种子${r.skipped ? `，跳过重复 ${r.skipped} 条` : ''}（随机器可查）`
        : '这本参考没有可提炼的爆点/观点卡', r.added?.length ? '' : 'err');
    } catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-craft-filter]', root).forEach((b) => b.addEventListener('click', () => {
    craftFilter = b.dataset.craftFilter;
    render(root);
  }));
  const bindTechFilters = () => {
    $$('[data-tech-filter]', root).forEach((b) => b.addEventListener('click', () => {
      techFilter = b.dataset.techFilter;
      $('#tech-lib', root).innerHTML = techniquesHtml();
      bindTechFilters();
      bindUsage();
    }));
  };
  bindTechFilters();
  bindRanking(root);
  bindNamingSearch(root);
  const bindUsage = () => {
    $$('[data-usage-id]', root).forEach((b) => b.addEventListener('click', () => {
      openUsage(b.dataset.usageKind, b.dataset.usageId, b.dataset.usageTitle);
    }));
  };
  bindUsage();
  $('#craft-add', root)?.addEventListener('click', openCraftEditor);
  $('#craft-dedupe', root)?.addEventListener('click', async () => {
    try {
      const r = await api.dedupeCraftCards(S.project.id);
      await render(root);
      toast(r.merged ? `已合并 ${r.merged} 张重复卡（${r.before}→${r.after}）` : '没有发现重复卡');
    } catch (e) { toast(e.message, 'err'); }
  });
}

function openCraftEditor() {
  openModal(`<h2>新增灵感卡</h2>
    <div class="m-sub">手动补一条可复用的写法、观点或爆点；只写模式，不抄原文。</div>
    <div class="grid-2 mt">
      <div class="field"><label>类型</label><select class="select" id="cc-type">${Object.entries(CRAFT_LABELS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
      <div class="field"><label>标题</label><input class="input" id="cc-title" placeholder="例如：用物件承担情绪转折" /></div>
    </div>
    <div class="field mt"><label>模式 / 摘要</label><textarea class="input" id="cc-summary" rows="4" placeholder="怎么用，什么情况下有效"></textarea></div>
    <div class="field mt"><label>适用位置 / 用法</label><input class="input" id="cc-usage" placeholder="例如：章节中段，人物不肯直说时" /></div>
    <div class="field mt"><label>标签（逗号分隔）</label><input class="input" id="cc-tags" placeholder="情绪，物件，留白" /></div>
    <div class="modal-foot"><button class="btn ghost" data-close>取消</button><button class="btn primary" id="cc-save">保存</button></div>`, {
    onMount(m) {
      $('#cc-save', m).addEventListener('click', async () => {
        const title = $('#cc-title', m).value.trim();
        if (!title) return toast('标题不能为空', 'err');
        try {
          await api.addCraftCard(S.project.id, {
            type: $('#cc-type', m).value,
            title,
            summary: $('#cc-summary', m).value.trim(),
            usage: $('#cc-usage', m).value.trim(),
            tags: $('#cc-tags', m).value.split(/[，,]/).map((s) => s.trim()).filter(Boolean),
          });
          closeModal();
          await render($('#view'));
          toast('灵感卡已添加');
        } catch (e) { toast(e.message, 'err'); }
      });
    },
  });
}

async function doSearch() {
  const q = $('#mat-q').value.trim();
  if (!q) return;
  try {
    const r = await api.search(S.project.id, q);
    hits = r.hits || [];
    $('#mat-hits').innerHTML = hitsHtml();
  } catch (e) { toast(e.message, 'err'); }
}

function addMaterial() {
  const modal = document.createElement('div');
  modal.className = 'modal-mask';
  modal.innerHTML = `<div class="modal">
    <h2>添加素材</h2>
    <div class="m-sub">长文会自动按段落切成约 600 字的块，生成时按关键词召回。</div>
    <div class="field mb"><label>标题</label><input class="input" id="ma-title" placeholder="例如：民国当铺的行规与器物" /></div>
    <div class="field mb"><label>标签（逗号分隔）</label><input class="input" id="ma-tags" placeholder="考据，当铺，民俗" /></div>
    <div class="field mb"><label>内容</label><textarea class="textarea" id="ma-content" rows="10" placeholder="粘贴文本…"></textarea></div>
    <div class="modal-foot"><button class="btn ghost" id="ma-cancel">取消</button>
      <button class="btn primary" id="ma-save">保存</button></div>
  </div>`;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  $('#ma-cancel', modal).addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  $('#ma-save', modal).addEventListener('click', async () => {
    const title = $('#ma-title', modal).value.trim();
    const content = $('#ma-content', modal).value.trim();
    if (!title || !content) return toast('标题和内容都要填', 'err');
    try {
      await api.addMaterial(S.project.id, {
        title, content,
        tags: $('#ma-tags', modal).value.split(/[，,]/).map((s) => s.trim()).filter(Boolean),
      });
      close();
      render($('#view'));
      toast('素材已加入');
    } catch (e) { toast(e.message, 'err'); }
  });
}
