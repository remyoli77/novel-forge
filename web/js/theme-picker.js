import { $, openModal, closeModal, esc, toast } from './ui.js';
import { THEME_SOURCES, THEME_POOL, titleCandidates } from './themes.js';
import { api } from './api.js';

const SOURCE_LABEL = { curated: '本地策展', materials: '素材库', llm: 'AI 生成', import: '导入' };
const normKey = (s) => String(s || '').toLowerCase()
  .replace(/[\s，。！？、；：“”"'‘’（）()【】—\-·.,;:?!]/g, '');

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 主题随机器。
 * 池子 = 服务器主题池（素材库种子 / AI 生成 / 导入）+ 本地策展 120 条。
 * onApply({ theme, title, premise }) 可以是异步；成功后关闭。
 */
export function openThemePicker({ project = {}, onApply } = {}) {
  let platform = THEME_SOURCES.some((s) => s.id === project.platform) ? project.platform : 'all';
  let filter = 'all';
  let serverItems = [];
  let counts = { curated: 0, materials: 0, llm: 0, import: 0 };
  let batch = [];
  let titleIndex = 0;
  let selectedIdx = 0;
  let loaded = false;

  const combinedPool = () => {
    const seen = new Set();
    const local = THEME_POOL.map((t) => ({ ...t, source: 'curated' }));
    const all = [...serverItems, ...local].filter((t) => {
      const key = normKey(t.theme);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    let pool = filter === 'all' ? all : all.filter((t) => (t.source || 'curated') === filter);
    if (platform && platform !== 'all') {
      const filtered = pool.filter((t) => (t.platforms || []).includes(platform));
      if (filtered.length) pool = filtered;
    }
    if (project.genre) {
      const same = pool.filter((t) => t.genre === project.genre);
      const rest = pool.filter((t) => t.genre !== project.genre);
      if (same.length) pool = [...shuffle(same), ...shuffle(rest)];
      else pool = shuffle(pool);
    } else pool = shuffle(pool);
    return pool;
  };

  const pickBatch = () => {
    batch = combinedPool().slice(0, 3);
    selectedIdx = 0;
    titleIndex = 0;
  };

  const countsText = () => {
    const localN = THEME_POOL.length;
    const matN = (counts.materials || 0) + (counts.import || 0);
    return `本地策展 ${localN} · 素材 ${matN} · AI ${counts.llm || 0}`;
  };

  const refreshServer = async () => {
    const r = await api.themePool().catch(() => ({ items: [], counts: {} }));
    serverItems = r.items || [];
    counts = { curated: 0, materials: 0, llm: 0, import: 0, ...(r.counts || {}) };
    loaded = true;
  };

  const render = () => {
    if (!batch.length) pickBatch();
    const cards = batch.map((t, i) => `
      <button class="card flat theme-card" data-pick="${i}" type="button"
        style="text-align:left;padding:12px;border:1px solid var(--line);background:transparent;cursor:pointer;${i === 0 ? 'border-color:var(--accent)' : ''}">
        <div class="row" style="justify-content:space-between;gap:8px">
          <span class="chip plain tiny">${esc(SOURCE_LABEL[t.source] || t.source || '本地策展')}</span>
          <span class="tiny muted">${esc((t.platforms || []).map((p) => THEME_SOURCES.find((s) => s.id === p)?.label || p).join(' / '))}</span>
        </div>
        <div class="mt" style="font-weight:600;line-height:1.5">${esc(t.theme)}</div>
        <div class="small muted mt">建议书名：${esc(t.title)}</div>
        ${t.premise ? `<div class="tiny muted mt" style="line-height:1.6">${esc(String(t.premise).slice(0, 90))}</div>` : ''}
        <div class="row wrap mt" style="gap:4px">${(t.tags || []).map((x) => `<span class="chip tiny">${esc(x)}</span>`).join('')}</div>
      </button>`).join('');

    openModal(`
      <div class="row" style="justify-content:space-between;align-items:flex-start">
        <div>
          <h2>主题随机器</h2>
          <div class="m-sub">池子 = 本地策展 + 素材库种子 + AI 生成；应用时会同步修改圣经主题和项目书名。</div>
        </div>
      </div>
      <div class="row wrap mt" style="gap:6px;align-items:center">
        <select class="select" id="theme-source" style="width:110px">
          <option value="all" ${filter === 'all' ? 'selected' : ''}>全部来源</option>
          <option value="curated" ${filter === 'curated' ? 'selected' : ''}>本地策展</option>
          <option value="materials" ${filter === 'materials' ? 'selected' : ''}>素材库</option>
          <option value="llm" ${filter === 'llm' ? 'selected' : ''}>AI 生成</option>
        </select>
        <select class="select" id="theme-platform" style="width:110px">
          ${THEME_SOURCES.map((s) => `<option value="${s.id}" ${s.id === platform ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
        </select>
        <button class="btn tiny" id="theme-reroll" type="button">换一批</button>
        ${project.id ? `
          <span style="flex:1"></span>
          <button class="btn tiny ghost" id="theme-from-materials" type="button" title="从灵感卡的爆点/观点/结构提炼主题种子">素材库补种子</button>
          <button class="btn tiny ghost" id="theme-ai-generate" type="button" title="用配置的模型批量生成 20 条（走工具角色）">AI 补充</button>` : ''}
      </div>
      <div class="tiny muted mt" id="theme-pool-counts">主题池：${countsText()}${loaded ? '' : ' · 服务器池加载中…'}</div>
      <div class="grid-3 mt" style="gap:8px">${cards}</div>
      <div class="card flat" style="padding:12px;margin-top:12px">
        <div class="field"><label>主题（可改）</label>
          <textarea class="input" id="theme-value" rows="2">${esc(batch[0]?.theme || '')}</textarea></div>
        <div class="field mt"><label>一句话设定（跟随所选主题；应用时同步到圣经卖点）</label>
          <textarea class="input" id="theme-premise" rows="2" placeholder="谁 + 想要什么 + 代价是什么">${esc(batch[0]?.premise || '')}</textarea></div>
        <div class="field mt"><label>书名（应用时同步到项目库）</label>
          <div class="row" style="gap:6px">
            <input class="input" id="theme-title" style="flex:1" value="${esc(batch[0]?.title || '')}" />
            <button class="btn tiny ghost" id="theme-title-alt" type="button">换个书名</button>
          </div>
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn ghost" data-close>取消</button>
        <button class="btn primary" id="theme-apply">应用主题和书名</button>
      </div>
    `, {
      wide: true,
      onMount(m) {
        const themeEl = $('#theme-value', m);
        const premiseEl = $('#theme-premise', m);
        const titleEl = $('#theme-title', m);
        const sourceSelect = $('#theme-source', m);
        const select = $('#theme-platform', m);

        const selectCard = (idx) => {
          const t = batch[idx];
          if (!t) return;
          selectedIdx = idx;
          titleIndex = 0;
          themeEl.value = t.theme;
          premiseEl.value = t.premise || '';
          titleEl.value = t.title;
          m.querySelectorAll('[data-pick]').forEach((el) => {
            el.style.borderColor = Number(el.dataset.pick) === idx ? 'var(--accent)' : 'var(--line)';
          });
        };

        m.querySelectorAll('[data-pick]').forEach((el) => {
          el.addEventListener('click', () => selectCard(Number(el.dataset.pick)));
        });

        const reroll = () => { pickBatch(); render(); };
        $('#theme-reroll', m).addEventListener('click', reroll);
        select.addEventListener('change', () => { platform = select.value; reroll(); });
        sourceSelect.addEventListener('change', () => { filter = sourceSelect.value; reroll(); });

        $('#theme-title-alt', m).addEventListener('click', () => {
          const list = titleCandidates(themeEl.value, project.genre || '');
          titleIndex = (titleIndex + 1) % list.length;
          titleEl.value = list[titleIndex];
        });

        $('#theme-from-materials', m)?.addEventListener('click', async () => {
          try {
            const r = await api.themePoolMaterials({ projectId: project.id });
            await refreshServer();
            pickBatch();
            render();
            toast(r.added?.length ? `已提炼 ${r.added.length} 条主题种子${r.skipped ? `，跳过重复 ${r.skipped} 条` : ''}` : '灵感卡里没有可提炼的爆点/观点（需要先做参考拆解）', r.added?.length ? '' : 'err');
          } catch (e) { toast(e.message, 'err'); }
        });

        $('#theme-ai-generate', m)?.addEventListener('click', async () => {
          try {
            const before = await api.themePool();
            const baseLlm = (before.counts || {}).llm || 0;
            await api.themePoolGenerate({
              projectId: project.id,
              genres: project.genre ? [project.genre] : [],
              platforms: project.platform ? [project.platform] : [],
              count: 20,
            });
            toast('AI 生成已在后台开始（走工具角色，成本入账本）');
            const timer = setInterval(async () => {
              try {
                const r = await api.themePool();
                counts = { curated: 0, materials: 0, llm: 0, import: 0, ...(r.counts || {}) };
                serverItems = r.items || [];
                if ((r.counts || {}).llm > baseLlm) {
                  clearInterval(timer);
                  pickBatch();
                  render();
                  toast(`AI 已补充 ${r.counts.llm - baseLlm} 条主题`);
                }
              } catch { clearInterval(timer); }
            }, 2500);
            setTimeout(() => clearInterval(timer), 120000);
          } catch (e) { toast(e.message, 'err'); }
        });

        $('#theme-apply', m).addEventListener('click', async () => {
          const theme = themeEl.value.trim();
          const title = titleEl.value.trim();
          const premise = premiseEl.value.trim();
          if (!theme) return toast('主题不能为空', 'err');
          if (!title) return toast('书名不能为空', 'err');
          if (!premise) return toast('一句话设定不能为空；可手动补一句（谁+想要什么+代价）', 'err');
          try {
            await onApply?.({ theme, title, premise });
            closeModal();
          } catch (e) { toast(e.message, 'err'); }
        });
      },
    });
  };

  (async () => {
    try { await refreshServer(); } catch {}
    render();
    if (loaded && serverItems.length) pickBatch();
    render();
  })();
}
