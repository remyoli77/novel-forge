import { api } from '../api.js';
import { $, $$, esc, toast, confirmDialog } from '../ui.js';
import { S, refreshProject, genreLabel, styleLabels } from '../store.js';

const CMP_PLATFORMS = [
  ['fanqie', '番茄小说'], ['qidian', '起点 / 阅文'], ['qimao', '七猫'],
  ['jiangjin', '晋江'], ['zhihu', '知乎盐选'], ['publish', '出版向'], ['general', '通用'],
];

const AUDIENCES = [
  { id: 'general', label: '通用读者' },
  { id: 'male', label: '男频热血读者' },
  { id: 'female', label: '女频情感读者' },
  { id: 'mystery', label: '悬疑推理读者' },
  { id: 'infinite', label: '无限流与规则怪谈玩家' },
  { id: 'healing', label: '治愈向读者' },
  { id: 'history', label: '历史与年代文读者' },
  { id: 'youth', label: '青年成长向读者' },
];

const WARNING_TEXT = {
  '第一人称叙述': '这个故事用第一人称来讲，很多心事只能从“我”的眼睛里看见；如果你更习惯全知视角，可能需要一点时间适应。',
  '第一人称': '这个故事用第一人称来讲，很多心事只能从“我”的眼睛里看见；如果你更习惯全知视角，可能需要一点时间适应。',
  '意识流 / 非线性叙述': '叙述会有一点意识流的味道，时间线不总是一路向前；如果你更喜欢一条线讲到底，读的时候可能要留意前后呼应。',
  '意识流/非线性叙述': '叙述会有一点意识流的味道，时间线不总是一路向前；如果你更喜欢一条线讲到底，读的时候可能要留意前后呼应。',
  '意识流、非线性叙述': '叙述会有一点意识流的味道，时间线不总是一路向前；如果你更喜欢一条线讲到底，读的时候可能要留意前后呼应。',
  '冷峻白描，节奏偏慢': '文风偏冷，句子短，留白多，有些段落会像雨夜一样安静；如果你喜欢热闹、快节奏的叙事，建议先读前三章再决定。',
  '含悬疑、死亡与心理压迫': '故事里会有死亡、失踪和心理压迫的描写，但我不想靠血腥吓人；如果你最近状态不太好，可以先跳过那些章节，等心情稳一点再读。',
  '含悬疑/死亡/心理压迫': '故事里会有死亡、失踪和心理压迫的描写，但我不想靠血腥吓人；如果你最近状态不太好，可以先跳过那些章节，等心情稳一点再读。',
  '含死亡/心理压迫': '故事里会有死亡、失踪和心理压迫的描写，但我不想靠血腥吓人；如果你最近状态不太好，可以先跳过那些章节，等心情稳一点再读。',
  '规则怪谈、副本循环': '书里有规则怪谈和副本循环，人物会在一次次试错里找出口；如果你只想看轻松的日常，这本可能不太适合。',
  '规则怪谈/副本循环': '书里有规则怪谈和副本循环，人物会在一次次试错里找出口；如果你只想看轻松的日常，这本可能不太适合。',
  '宫斗权谋，人物关系复杂': '这是一本宫斗权谋文，人物关系比较复杂，很多话不会明说；如果你不喜欢猜人心，可能会读得有点累。',
  '感情线慢热，非纯甜宠': '感情线会慢一些，更多是两个人在沉默里试探，不是一路撒糖的甜宠；如果你想看轻松恋爱，可能会觉得它有点克制。',
  '含修炼 / 力量体系与战斗描写': '书里有修炼、力量体系和战斗，但我不想把它写成单纯的升级打怪；如果你只想看爽点密集的爽文，可能会觉得它不够直给。',
  '含修炼/力量体系与战斗描写': '书里有修炼、力量体系和战斗，但我不想把它写成单纯的升级打怪；如果你只想看爽点密集的爽文，可能会觉得它不够直给。',
  '含修炼、力量体系与战斗描写': '书里有修炼、力量体系和战斗，但我不想把它写成单纯的升级打怪；如果你只想看爽点密集的爽文，可能会觉得它不够直给。',
  '开篇偏慢热，建议先读前三章': '这本书开头会慢一点，我想先把人物和处境铺稳，再让故事真正动起来；如果你习惯第一章就开大，建议先读三章再决定。',
  '慢热': '这本书开头会慢一点，我想先把人物和处境铺稳，再让故事真正动起来；如果你习惯第一章就开大，建议先读三章再决定。',
};

function humanizeWarnings(list = []) {
  return list.map((raw) => {
    const key = String(raw || '').replace(/\s*\/\s*/g, '、').trim();
    if (!key) return '';
    if (WARNING_TEXT[key]) return WARNING_TEXT[key];
    if (!/[。！？；]/.test(key) && key.length < 24) {
      return `作者想提前说一句：${key}。如果你读到相关段落觉得不舒服，可以先跳过去，等状态好一点再回来。`;
    }
    return key;
  }).filter(Boolean);
}

function introOf(p) {
  const i = p?.intro || {};
  return {
    tags: Array.isArray(i.tags) ? i.tags.filter(Boolean) : [],
    synopsis: String(i.synopsis || ''),
    audience: i.audience || 'general',
    blessing: String(i.blessing || ''),
    warnings: humanizeWarnings(Array.isArray(i.warnings) ? i.warnings.filter(Boolean) : []),
  };
}

function splitList(value, re = /[、,，;；\n]/) {
  return [...new Set(String(value || '').split(re).map((s) => s.trim()).filter(Boolean))];
}

function audienceLabel(id) {
  return AUDIENCES.find((a) => a.id === id)?.label || '通用读者';
}

function stripAct(s = '') {
  return String(s).replace(/^第[一二三四五六七八九十]+幕[：:]\s*/, '');
}

function cleanClause(s = '') {
  return String(s).replace(/[。；;，,]+$/, '').trim();
}

function draftIntro(p) {
  const b = p?.bible || {};
  const tags = [...new Set([
    genreLabel(p.genre),
    ...styleLabels(p.styles || []),
    ...(p.archetypes || []).map((id) => S.templates?.archetypes?.find((a) => a.id === id)?.label).filter(Boolean),
  ])].slice(0, 6);

  const synopsisParts = [];
  if (b.logline) synopsisParts.push(b.logline);
  else if (p.premise) synopsisParts.push(p.premise);
  if (b.conflict) synopsisParts.push(`故事的核心冲突是：${cleanClause(b.conflict)}。`);
  if (b.protagonist?.name) {
    const desire = cleanClause(b.protagonist.desire || '改变自己的处境');
    const flaw = cleanClause(b.protagonist.flaw || '自己的缺陷');
    synopsisParts.push(`${b.protagonist.name}想要${desire}，却受困于${flaw}。`);
  }
  if (b.mainline?.length) {
    const acts = b.mainline.map((x) => cleanClause(stripAct(x))).filter(Boolean);
    synopsisParts.push(`全书沿着四幕推进：${acts.slice(0, 4).join('；')}。`);
  }
  if (b.endingImage) synopsisParts.push(`当故事走到最后，会停在一个这样的画面里：${cleanClause(b.endingImage)}。`);

  let audience = 'general';
  if (p.genre === 'mystery') audience = 'mystery';
  else if (p.genre === 'infinite') audience = 'infinite';
  else if (p.genre === 'romance' || p.genre === 'palace') audience = 'female';
  else if (p.genre === 'history' || p.genre === 'farming') audience = 'history';
  else if (p.genre === 'urban') audience = 'youth';
  else if (['xuanhuan', 'xianxia', 'scifi'].includes(p.genre)) audience = 'male';

  const title = p.title || '这本书';
  const theme = b.theme ? `它想认真问一句：${b.theme}` : '';
  const blessings = {
    general: `愿你在《${title}》里，遇见一个值得陪他走完长路的人。${theme} 愿你合上书时，心里多留一盏灯。`,
    male: `愿你在《${title}》里，看到一个人如何把“不可能”拆成一步步能走的路。${theme} 愿你关掉页面时，也还有再试一次的力气。`,
    female: `愿你在《${title}》里，被那些说不出口的心事轻轻接住。${theme} 愿你被理解，也有勇气去理解别人。`,
    mystery: `愿你在《${title}》的每一处伏笔里，都找到“原来如此”的一瞬。${theme} 愿你猜中时尽兴，猜错时也甘心。`,
    infinite: `愿你在《${title}》的规则与副本之间，始终保持清醒，也保留一点不肯认输的任性。${theme} 愿你每次读档，都能走得更远。`,
    healing: `愿《${title}》在你很累的时候，给你一小块可以坐下来的地方。${theme} 愿你不急着变好，也能被好好对待。`,
    history: `愿你在《${title}》的旧时光里，看见人被时代推着走时，仍然做过的那点选择。${theme} 愿你读完，更懂来路。`,
    youth: `愿你在《${title}》里，看见成长不是突然变强，而是一次次仍然选择往前走。${theme} 愿你在自己的故事里，也不轻易退场。`,
  };

  const warnings = [];
  if (p.pov === 'first') warnings.push('第一人称叙述');
  if ((p.styles || []).includes('stream')) warnings.push('意识流 / 非线性叙述');
  if ((p.styles || []).includes('cold')) warnings.push('冷峻白描，节奏偏慢');
  if (p.genre === 'mystery') warnings.push('含悬疑、死亡与心理压迫');
  if (p.genre === 'infinite') warnings.push('规则怪谈、副本循环');
  if (p.genre === 'palace') warnings.push('宫斗权谋，人物关系复杂');
  if (p.genre === 'romance') warnings.push('感情线慢热，非纯甜宠');
  if (['xuanhuan', 'xianxia'].includes(p.genre)) warnings.push('含修炼 / 力量体系与战斗描写');
  if (!warnings.length) warnings.push('开篇偏慢热，建议先读前三章');

  return {
    tags,
    synopsis: synopsisParts.join('\n\n'),
    audience,
    blessing: blessings[audience] || blessings.general,
    warnings: humanizeWarnings(warnings),
  };
}

export function render(root) {
  const p = S.project;
  if (!p) {
    root.innerHTML = `<div class="empty" style="margin-top:12vh"><div class="e-icon">介</div><h3>还没有作品</h3><p>先创建一部作品，再写简介。</p></div>`;
    return;
  }
  const intro = introOf(p);
  const tagsText = intro.tags.join('、');
  const warningsText = intro.warnings.join('\n');
  const audienceOptions = AUDIENCES.map((a) =>
    `<option value="${a.id}" ${a.id === intro.audience ? 'selected' : ''}>${a.label}</option>`).join('');

  root.innerHTML = `
    <div class="section-head">
      <div>
        <h2>作品简介</h2>
        <div class="sub">给读者看的第一页：标签、全书大意、受众祝福和作者避雷说明。</div>
      </div>
      <div class="row">
        <button class="btn" id="intro-generate">生成草稿</button>
        <button class="btn" id="intro-copy">复制简介</button>
        <button class="btn primary" id="intro-save">保存简介</button>
      </div>
    </div>
    <div class="intro-layout">
      <div class="card intro-preview" id="intro-preview">
        <div class="tiny muted">读者视角预览</div>
        <h2 class="serif" style="margin:8px 0 10px">${esc(p.title)}</h2>
        <div class="row wrap" id="intro-tags-preview" style="gap:4px"></div>
        <div class="intro-synopsis mt" id="intro-synopsis-preview"></div>
        <div class="intro-block mt">
          <div class="intro-block-title">写给书友</div>
          <div class="small" id="intro-blessing-preview"></div>
        </div>
        <div class="intro-warn mt">
          <div class="intro-block-title">作者避雷说明</div>
          <ul class="small" id="intro-warnings-preview"></ul>
        </div>
      </div>
      <div class="card intro-editor">
        <div class="field mb"><label>标签（用、或逗号分隔）</label>
          <input class="input" id="intro-tags" value="${esc(tagsText)}" placeholder="都市、冷峻白描、悬疑、群像" /></div>
        <div class="field mb"><label>目标读者 / 祝福对象</label>
          <select class="select" id="intro-audience">${audienceOptions}</select></div>
        <div class="field mb"><label>整部小说的大意</label>
          <textarea class="textarea" id="intro-synopsis" rows="9" placeholder="用 3–6 段介绍故事的核心冲突、主角、世界和走向；不要写成流水账。">${esc(intro.synopsis)}</textarea></div>
        <div class="field mb"><label>写给书友的祝福（按受众）</label>
          <textarea class="textarea" id="intro-blessing" rows="4" placeholder="写给正在追更的读者的一句话或一小段祝福。">${esc(intro.blessing)}</textarea></div>
        <div class="field"><label>作者避雷说明（一行一条，每条一两句话，不用斜杠）</label>
          <textarea class="textarea" id="intro-warnings" rows="5" placeholder="这本书开头会慢一点，我想先把人物和处境铺稳；如果你习惯第一章就开大，建议先读三章再决定。&#10;故事里会有死亡和心理压迫的描写，但我不想靠血腥吓人；如果你最近状态不太好，可以先跳过相关章节。">${esc(warningsText)}</textarea></div>
      </div>
    </div>
    <div class="card mt-lg" id="cover-card">
      <div class="row wrap" style="justify-content:space-between;align-items:flex-start;gap:10px">
        <div>
          <b>封面生成</b>
          <div class="tiny muted">本地 SVG 出图，1200×1600（3:4 竖版），不出网、不调模型。下载后可按平台要求转 PNG 上传。</div>
        </div>
        <div class="row" style="gap:6px">
          <select class="select" id="cover-palette" style="width:110px">
            <option value="">跟题材</option>
            <option value="ink">纸墨</option>
            <option value="night">夜色</option>
            <option value="paper">宣纸</option>
            <option value="rust">赭石</option>
            <option value="jade">青竹</option>
          </select>
          <a class="btn sm primary" id="cover-download" download>下载 SVG</a>
        </div>
      </div>
      <div class="row wrap mt" style="gap:8px">
        <input class="input" id="cover-tagline" placeholder="封面副标题（可空，默认按题材）" style="flex:1;min-width:200px" />
        <button class="btn sm ghost" id="cover-refresh">刷新预览</button>
      </div>
      <div class="mt" style="display:flex;justify-content:center">
        <img id="cover-preview" alt="封面预览" style="width:230px;border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow)" />
      </div>
    </div>
    <div class="card mt-lg" id="cmp-card">
      <div class="row wrap" style="justify-content:space-between;align-items:flex-start;gap:10px">
        <div>
          <b>平台合规体检</b>
          <div class="tiny muted">按目标平台检查字数、标题、简介、移动端段落与高风险词。只做提示，最终以平台审核为准。</div>
        </div>
        <div class="row" style="gap:6px">
          <select class="select" id="cmp-platform" style="width:130px">
            ${CMP_PLATFORMS.map(([id, label]) => `<option value="${id}" ${id === (p.platform || 'general') ? 'selected' : ''}>${label}</option>`).join('')}
          </select>
          <button class="btn sm primary" id="cmp-run">开始体检</button>
        </div>
      </div>
      <div id="cmp-result" class="mt"><div class="small muted">选择平台后点「开始体检」；体检不会修改任何正文。</div></div>
      <div class="hr"></div>
      <details>
        <summary class="serif" style="cursor:pointer;font-size:13px">AI 声明与自定义敏感词</summary>
        <div class="field mt"><label>AI 辅助声明（发布时按此口径填写平台后台）</label>
          <textarea class="input" id="cmp-ai-statement" rows="2" placeholder="本书创作过程中使用了 AI 辅助生成与润色，人物设定、情节走向与最终定稿由作者本人确定。"></textarea></div>
        <div class="row wrap mt" style="gap:6px;align-items:center">
          <label class="small" style="display:flex;gap:6px;align-items:center">
            <input type="checkbox" id="cmp-ai-used" checked /> 使用了 AI 辅助
          </label>
          <input class="input" id="cmp-ai-scope" placeholder="范围说明，例如：正文初稿与润色" style="flex:1;min-width:200px" />
          <button class="btn sm" id="cmp-ai-save">保存声明</button>
        </div>
        <div class="field mt"><label>自定义敏感词（一行一个；只做提示，不改正文）</label>
          <textarea class="input" id="cmp-words" rows="3" placeholder="例如：作者所在平台特别在意的词"></textarea></div>
        <div class="row mt"><button class="btn sm" id="cmp-words-save">保存词库</button>
          <button class="btn sm ghost" id="cmp-words-reset">恢复默认</button>
          <span class="tiny muted" id="cmp-words-hint"></span></div>
      </details>
    </div>`;

  bind(root);
  renderPreview(root);
  loadDisclosure(root);
  bindCover(root);
}

function bindCover(root) {
  const img = $('#cover-preview', root);
  const link = $('#cover-download', root);
  const palette = $('#cover-palette', root);
  const tagline = $('#cover-tagline', root);
  if (!img || !link) return;

  const buildUrl = () => api.coverUrl(S.project.id, {
    title: S.project.title || '',
    author: S.project.author || '',
    palette: palette?.value || '',
    tagline: tagline?.value?.trim() || '',
  });

  const refresh = () => {
    const url = buildUrl();
    img.src = url;
    link.href = url;
    link.setAttribute('download', `${S.project.title || 'cover'}-cover.svg`);
  };

  palette?.addEventListener('change', refresh);
  $('#cover-refresh', root)?.addEventListener('click', refresh);
  tagline?.addEventListener('keydown', (e) => { if (e.key === 'Enter') refresh(); });
  refresh();
}

async function loadDisclosure(root) {
  try {
    const [d, w] = await Promise.all([
      api.aiDisclosure(S.project.id).catch(() => ({ disclosure: null })),
      api.sensitiveWords().catch(() => ({ words: [], defaults: [] })),
    ]);
    const disc = d.disclosure || {};
    const stmt = $('#cmp-ai-statement', root);
    const used = $('#cmp-ai-used', root);
    const scope = $('#cmp-ai-scope', root);
    if (stmt) stmt.value = disc.statement || '本书创作过程中使用了 AI 辅助生成与润色，人物设定、情节走向与最终定稿由作者本人确定。';
    if (used) used.checked = disc.used !== false;
    if (scope) scope.value = disc.scope || '';
    const words = $('#cmp-words', root);
    if (words) words.value = (w.words || []).join('\n');
    const hint = $('#cmp-words-hint', root);
    if (hint) hint.textContent = `默认风险词 ${w.defaults?.length || 0} 条（始终生效）`;
  } catch {}
}

function readFields(root) {
  return {
    tags: splitList($('#intro-tags', root)?.value || ''),
    synopsis: $('#intro-synopsis', root)?.value.trim() || '',
    audience: $('#intro-audience', root)?.value || 'general',
    blessing: $('#intro-blessing', root)?.value.trim() || '',
    warnings: splitList($('#intro-warnings', root)?.value || '', /\n/),
  };
}

function renderPreview(root) {
  const intro = readFields(root);
  const tags = intro.tags.length
    ? intro.tags.map((t) => `<span class="chip tiny">${esc(t)}</span>`).join('')
    : '<span class="tiny muted">（还没有标签）</span>';
  const warnings = intro.warnings.length
    ? intro.warnings.map((w) => `<li>${esc(w)}</li>`).join('')
    : '<li>（还没有作者避雷说明）</li>';
  $('#intro-tags-preview', root).innerHTML = tags;
  $('#intro-synopsis-preview', root).textContent = intro.synopsis || '（还没有简介）';
  $('#intro-blessing-preview', root).textContent = intro.blessing || '（还没有写祝福）';
  $('#intro-warnings-preview', root).innerHTML = warnings;
  const label = $('#intro-audience', root)?.selectedOptions?.[0]?.textContent || audienceLabel(intro.audience);
  $('#intro-blessing-preview', root).dataset.audience = label;
}

function bind(root) {
  ['#intro-tags', '#intro-synopsis', '#intro-audience', '#intro-blessing', '#intro-warnings'].forEach((sel) => {
    const el = $(sel, root);
    el?.addEventListener('input', () => renderPreview(root));
    el?.addEventListener('change', () => renderPreview(root));
  });

  $('#cmp-ai-save', root)?.addEventListener('click', async () => {
    try {
      await api.saveAiDisclosure(S.project.id, {
        used: $('#cmp-ai-used', root).checked,
        scope: $('#cmp-ai-scope', root).value.trim(),
        statement: $('#cmp-ai-statement', root).value.trim(),
      });
      toast('AI 声明已保存（导出发布包时会附带）');
    } catch (e) { toast(e.message, 'err'); }
  });
  $('#cmp-words-save', root)?.addEventListener('click', async () => {
    try {
      const words = $('#cmp-words', root).value.split(/\n/).map((x) => x.trim()).filter(Boolean);
      const r = await api.saveSensitiveWords(words);
      toast(`自定义敏感词已保存（${(r.words || []).length} 条）`);
    } catch (e) { toast(e.message, 'err'); }
  });
  $('#cmp-words-reset', root)?.addEventListener('click', async () => {
    try {
      await api.saveSensitiveWords([]);
      $('#cmp-words', root).value = '';
      toast('已清空自定义词库，默认风险词仍生效');
    } catch (e) { toast(e.message, 'err'); }
  });

  $('#cmp-run', root)?.addEventListener('click', async () => {
    const platform = $('#cmp-platform', root).value;
    const box = $('#cmp-result', root);
    box.innerHTML = '<div class="loading-line"></div>';
    try {
      const r = await api.compliance(S.project.id, platform);
      const levelChip = (n, label, cls) => `<span class="chip ${cls} tiny">${label} ${n}</span>`;
      const issues = (r.issues || []).map((it) => `<div class="flag-row">
        <span class="chip ${it.level === 'error' ? 'bad' : it.level === 'warning' ? 'warn' : 'plain'} f-type tiny">${esc(it.level === 'error' ? '错误' : it.level === 'warning' ? '警告' : '提示')}</span>
        <span class="tiny muted">${esc(it.where)}</span>
        <span class="small">${esc(it.message)}</span>
      </div>`).join('');
      const risks = (r.risks || []).length ? `<div class="mt"><div class="tiny muted">高风险词命中（需人工复核，不代表违规）</div>${r.risks.map((x) =>
        `<div class="flag-row"><span class="chip warn tiny">第${x.n}章 · ${esc(x.tag)}</span><span class="small">${esc((x.samples || []).join('、'))} ×${x.count}</span></div>`).join('')}</div>` : '';
      box.innerHTML = `
        <div class="row wrap" style="gap:6px">
          <span class="chip ${r.ok ? 'ok' : 'bad'} tiny">${r.ok ? '结构检查通过' : '有阻断项'}</span>
          ${levelChip(r.summary.error, '错误', 'bad')}
          ${levelChip(r.summary.warning, '警告', 'warn')}
          ${levelChip(r.summary.info, '提示', 'plain')}
          ${levelChip(r.summary.risks, '高风险词', 'warn')}
          <span class="tiny muted">${r.label} · ${r.chapters} 章 · ${r.words} 字</span>
        </div>
        <div class="col mt" style="gap:2px">${issues || '<div class="small muted">没有发现结构问题。</div>'}</div>
        ${risks}
        <div class="tiny muted mt">${esc(r.disclaimer || '')}</div>`;
    } catch (e) {
      box.innerHTML = `<div class="small" style="color:var(--bad)">${esc(e.message)}</div>`;
    }
  });

  $('#intro-generate', root)?.addEventListener('click', async () => {
    const current = readFields(root);
    if (current.synopsis || current.blessing || current.tags.length) {
      const ok = await confirmDialog('重新生成简介草稿？', '会用当前圣经覆盖标签、大意、祝福和作者避雷说明；还没保存的修改会被覆盖。', { danger: true, okText: '生成草稿' });
      if (!ok) return;
    }
    const draft = draftIntro(S.project);
    $('#intro-tags', root).value = draft.tags.join('、');
    $('#intro-audience', root).value = draft.audience;
    $('#intro-synopsis', root).value = draft.synopsis;
    $('#intro-blessing', root).value = draft.blessing;
    $('#intro-warnings', root).value = draft.warnings.join('\n');
    renderPreview(root);
    toast('简介草稿已生成，可继续修改后保存');
  });

  $('#intro-save', root)?.addEventListener('click', async () => {
    const intro = readFields(root);
    if (!intro.tags.length) return toast('至少加一个标签', 'err');
    if (!intro.synopsis) return toast('请写一段全书大意', 'err');
    if (!intro.blessing) return toast('请写一句给书友的祝福', 'err');
    try {
      await api.patchProject(S.project.id, { intro });
      S.project.intro = intro;
      await refreshProject();
      toast('简介已保存');
    } catch (e) { toast(e.message, 'err'); }
  });

  $('#intro-copy', root)?.addEventListener('click', async () => {
    const intro = readFields(root);
    const text = `《${S.project.title}》\n\n标签：${intro.tags.join('、') || '—'}\n\n${intro.synopsis || ''}\n\n【写给书友】\n${intro.blessing || ''}\n\n【作者避雷说明】\n${(intro.warnings || []).map((w) => `· ${w}`).join('\n') || '—'}`;
    try {
      await navigator.clipboard.writeText(text);
      toast('简介已复制');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      toast('简介已复制');
    }
  });
}

export function primary() {
  document.querySelector('#intro-save')?.click();
}
