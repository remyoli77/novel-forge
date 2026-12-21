import { api } from '../api.js';
import * as progress from '../progress.js';
import { $, $$, esc, toast, openModal, closeModal, emptyState, confirmDialog } from '../ui.js';
import { S, on, refreshProject, navigate, genreLabel, styleLabels, volumesStale } from '../store.js';
import { openThemePicker } from '../theme-picker.js';

let directions = [];
let chosen = null;
let busy = false;
let selectedAngles = ['concept', 'emotion', 'subversion'];
let bibleDirty = false;
let lastConceptPid = null;

on('project', () => {
  const pid = S.project?.id || null;
  if (pid !== lastConceptPid) {
    lastConceptPid = pid;
    directions = [];
    chosen = null;
    bibleDirty = false;
  }
});

const NAME_POOLS = {
  ancient: {
    sur: ['林', '沈', '苏', '裴', '陆', '谢', '顾', '江', '萧', '温', '晏', '许', '薛', '宋'],
    given: ['砚', '渡', '晚', '照', '箬', '停舟', '蘅', '无咎', '知微', '见山', '听雪', '长宁', '含章', '青梧', '既明', '照野', '疏影', '拾遗'],
  },
  modern: {
    sur: ['林', '沈', '苏', '陆', '顾', '江', '程', '许', '周', '陈', '叶', '宋'],
    given: ['砚川', '晚舟', '知夏', '屿宁', '一鸣', '思远', '清和', '南枝', '望舒', '若谷', '时雨', '嘉树', '言蹊', '星野'],
  },
};
const ANCIENT_GENRES = ['xuanhuan', 'xianxia', 'history', 'palace', 'farming'];

function voiceCardText(vc) {
  if (!vc) return '';
  return [
    vc.rhythm || '', vc.lexicon || '', vc.address || '',
    (vc.tics || []).join('、'), vc.taboo || '', vc.subtext || '', vc.sample || '',
  ].join('｜');
}

function parseVoiceCardText(text) {
  const parts = String(text || '').split(/[｜|]/).map((s) => s.trim());
  if (!parts.some(Boolean)) return null;
  return {
    rhythm: parts[0] || '', lexicon: parts[1] || '', address: parts[2] || '',
    tics: (parts[3] || '').split(/[、，,]/).map((s) => s.trim()).filter(Boolean),
    taboo: parts[4] || '', subtext: parts[5] || '', sample: parts[6] || '',
  };
}

function castRowHtml(i, c = {}) {
  return `<div class="cast-row">
    <input class="input" data-cast="${i}" data-field="name" value="${esc(c.name || '')}" placeholder="姓名" />
    <div class="col" style="gap:5px">
      <input class="input" data-cast="${i}" data-field="role" value="${esc(c.role || '')}" placeholder="身份/作用" />
      <input class="input" data-cast="${i}" data-field="desire" value="${esc(c.desire || '')}" placeholder="他想要什么" />
      <input class="input" data-cast="${i}" data-field="flaw" value="${esc(c.flaw || '')}" placeholder="缺陷" />
      <input class="input" data-cast="${i}" data-field="voice" value="${esc(c.voice || '')}" placeholder="说话方式" />
      <input class="input" data-vc="${i}" value="${esc(voiceCardText(c.voiceCard))}" placeholder="声线卡：句长｜用词｜称呼｜口癖｜禁忌｜潜台词｜示例句" />
    </div>
  </div>`;
}

function randomName(used) {
  const pool = ANCIENT_GENRES.includes(S.project?.genre) ? NAME_POOLS.ancient : NAME_POOLS.modern;
  for (let i = 0; i < 80; i++) {
    const name = pool.sur[Math.floor(Math.random() * pool.sur.length)]
      + pool.given[Math.floor(Math.random() * pool.given.length)];
    if (!used.has(name)) { used.add(name); return name; }
  }
  return `${pool.sur[0]}${pool.given[0]}${Math.floor(Math.random() * 9)}`;
}

export function render(root) {
  const p = S.project;
  if (!p) return;
  root.innerHTML = `
    <div class="section">
      ${heroHtml()}
    </div>
    ${resumeBannerHtml()}
    ${templateSummaryHtml()}
    <div class="section" id="tpl-section" style="display:none">${templateHtml()}</div>
    <div class="section" id="dir-section">${directionsHtml()}</div>
    <div class="section" id="bible-section">${bibleHtml()}</div>
  `;
  bind(root);
}

export function primary() {
  const p = S.project;
  if (!p) return;
  if (!p.bible) return generateDirections();
  if (p.bibleStale || !p.volumes?.length || volumesStale(p) || missingOpeningOutlines().length) return bootstrapWrite();
  return navigate('outline');
}

/** 前 3 章里还没有实际大纲的章节号（meta.hasOutline 由后端按章节行统计） */
function missingOpeningOutlines() {
  if (S.project?.source === 'imported') return [];
  return [1, 2, 3].filter((n) => {
    const meta = (S.chapters || []).find((c) => Number(c.n) === n);
    return meta && !meta.hasOutline;
  });
}

function resumeBannerHtml() {
  const p = S.project;
  if (!p || p.source === 'imported' || !p.bible || p.bibleStale) return '';
  if (!p.volumes?.length || volumesStale(p)) return '';
  const missing = missingOpeningOutlines();
  if (!missing.length) return '';
  const label = missing.length === 3 ? '前 3 章' : `第 ${missing.join('、')} 章`;
  return `<div class="flag-row" style="margin-bottom:14px">
    <span class="chip warn tiny">断点</span>
    <span>开书流程还差章节大纲：圣经和分卷已就绪，${label}还没有大纲。接着补不会重做前面的步骤。</span>
    <button class="btn tiny primary" id="resume-bootstrap">继续生成${label}大纲</button>
  </div>`;
}

function oneClickLabel() {
  const p = S.project;
  if (!p?.bible) return '先生成圣经';
  if (p.bibleStale || !p.volumes?.length || volumesStale(p)) return '一键开书（圣经→分卷→前 3 章大纲）';
  const missing = missingOpeningOutlines();
  if (missing.length === 3) return '继续生成前 3 章大纲';
  if (missing.length) return `继续生成第 ${missing.join('、')} 章大纲`;
  return '查看分卷大纲';
}

function heroHtml() {
  const p = S.project;
  if (p.source === 'imported') {
    return `<div class="hero">
      <h2>已导入 ${p.chapters?.length || 0} 章</h2>
      <p>${esc(p.note || '存量作品导入')}。可以直接续写；建议先反推全书圣经，让后续章节与已有正文一致。</p>
      <input class="premise-input" id="premise" value="${esc(p.premise || '')}" placeholder="一句话概括这部作品（可留空）" />
      <div class="btn-row mt-lg">
        <button class="btn primary" id="gen-bible-from-text">${p.bible ? '重新反推圣经' : '从正文反推全书圣经'}</button>
        <button class="btn" id="save-premise">只保存设定</button>
        <button class="btn" id="go-write">去写作 →</button>
        ${p.bible ? '<span class="chip ok">全书圣经已就绪</span>' : '<span class="chip warn">尚未建立圣经</span>'}
      </div>
    </div>`;
  }
  const angles = S.templates?.directionAngles || [];
  const hasSetup = !!(p.premise || p.title);
  return `<div class="hero">
    <h2>${hasSetup ? `继续构思《${esc(p.title || '未命名长篇')}》` : '从一句话开始'}</h2>
    <p>${hasSetup
      ? '新建时已带入下面的书名和一句话设定；这里是在同一部作品上继续生成方向与圣经，不会新建第二部。'
      : '这一句会被拆成世界观、冲突、人物与主线。方向类型可自选，不满意直接换一批。'}</p>
    <div class="tiny muted" style="margin-top:10px">一句话设定${hasSetup ? '（已带入，可修改）' : '（必填）'}</div>
    <input class="premise-input" id="premise" value="${esc(p.premise || '')}"
      placeholder="例如：一个能典当记忆的当铺，掌柜每晚只做三笔生意。" />
    <div class="field mt-lg mb" style="gap:8px">
      <label>方向类型（可多选，建议 3 个）</label>
      <div class="style-chips" id="dir-angles">
        ${angles.map((a) => `<button class="style-chip ${selectedAngles.includes(a.id) ? 'on' : ''}" data-angle="${a.id}" title="${esc(a.desc)}">${esc(a.label)}</button>`).join('')}
      </div>
    </div>
    <div class="btn-row">
      <button class="btn primary" id="gen-dir">生成方向</button>
      <button class="btn" id="gen-more">换一批</button>
      <button class="btn" id="save-premise">只保存设定</button>
      ${p.bible ? `<span class="chip ok">全书圣经已就绪</span>` : ''}
    </div>
    ${p.bibleStale ? `<div class="flag-row mt"><span class="chip warn tiny">链条</span>
      <span>一句话/题材/文风/视角已修改，圣经还是旧版；继续开书会用旧设定。</span>
      <button class="btn tiny primary" id="rebuild-bible">按当前设定重建圣经</button></div>` : ''}
    ${!p.bibleStale && volumesStale(p) ? `<div class="flag-row mt"><span class="chip warn tiny">链条</span>
      <span>圣经已修改，现有分卷仍是旧版，大纲会跟着旧分卷走。</span>
      <button class="btn tiny primary" id="replan-inline">重新规划分卷</button></div>` : ''}
  </div>`;
}

function templateSummaryHtml() {
  const p = S.project;
  const t = S.templates;
  const pov = t.povs.find((x) => x.id === p.pov)?.label || p.pov || '未选视角';
  const platform = t.platforms.find((x) => x.id === p.platform)?.label || p.platform || '未选平台';
  const stylesText = (p.styles || []).length ? styleLabels(p.styles).join(' + ') : '未选文风';
  const chips = [
    `书名《${p.title || '未命名长篇'}》`,
    genreLabel(p.genre),
    stylesText,
    pov,
    platform,
    `${p.lengthPlan?.targetChapters || 40} 章`,
  ];
  return `<div class="card flat" style="padding:12px;margin-bottom:10px">
    <div class="row" style="justify-content:space-between;align-items:flex-start;gap:12px">
      <div>
        <b>基础设定（已从新建带入）</b>
        <div class="tiny muted mt">这是同一部作品的当前设定，不是重新开书。修改题材/文风/视角/平台会重建圣经；计划章数只影响分卷。</div>
        <div class="row wrap mt" style="gap:6px">${chips.map((x) => `<span class="chip plain tiny">${esc(x)}</span>`).join('')}</div>
        <div class="tiny muted mt">一句话：${esc((p.premise || '').slice(0, 90) || '未填写')}</div>
      </div>
      <button class="btn tiny" type="button" id="edit-template">修改基础设定</button>
    </div>
  </div>`;
}

function templateHtml() {
  const p = S.project;
  const t = S.templates;
  const genres = t.genres.map((g) => `
    <button class="genre-card ${p.genre === g.id ? 'on' : ''}" data-genre="${g.id}">
      <span class="g-top"><span class="g-icon">${g.icon}</span><span class="g-name">${g.label}</span></span>
      <span class="g-tag">${esc(g.tagline)}</span>
    </button>`).join('');
  const styles = t.styles.map((s) => `
    <button class="style-chip ${(p.styles || []).includes(s.id) ? 'on' : ''}" data-style="${s.id}">
      <span class="s-icon">${s.icon}</span>${s.label}</button>`).join('');
  const arcs = t.archetypes.map((a) => `
    <button class="style-chip ${(p.archetypes || []).includes(a.id) ? 'on' : ''}" data-arch="${a.id}" title="${esc(a.want)} / ${esc(a.flaw)}">${a.label}</button>`).join('');

  return `<div class="card">
    <div class="card-title">模板与选型搭配 <span class="hint">题材 × 文风 × 视角 × 平台 × 角色原型，可自由叠加</span></div>
    <div class="field mb"><label>题材包</label><div class="genre-grid" id="genre-grid">${genres}</div></div>
    <div class="field mb"><label>文风包（可多选，冲突时按加权均值解析）</label><div class="style-chips" id="style-chips">${styles}</div></div>
    <div class="grid-4 mb">
      <div class="field"><label>视角</label><select class="select" id="tp-pov">
        ${t.povs.map((x) => `<option value="${x.id}" ${p.pov === x.id ? 'selected' : ''}>${x.label}</option>`).join('')}</select></div>
      <div class="field"><label>时态</label><select class="select" id="tp-tense">
        <option value="past" ${p.tense === 'past' ? 'selected' : ''}>过去时</option>
        <option value="present" ${p.tense === 'present' ? 'selected' : ''}>现在时</option></select></div>
      <div class="field"><label>平台腔调</label><select class="select" id="tp-platform">
        ${t.platforms.map((x) => `<option value="${x.id}" ${p.platform === x.id ? 'selected' : ''}>${x.label}</option>`).join('')}</select></div>
      <div class="field"><label>计划章数</label><input class="input" id="tp-chapters" type="number" value="${p.lengthPlan?.targetChapters || 40}" /></div>
    </div>
    <div class="field mb"><label>角色原型锚点（影响性格渲染一致性）</label><div class="style-chips" id="arch-chips">${arcs}</div></div>
    <div class="row">
      <button class="btn" id="save-tpl">保存模板搭配</button>
      <label class="small" style="display:flex;gap:6px;align-items:center;margin-left:8px">
        <input type="checkbox" id="tp-golden" ${S.project.settings?.goldenThree !== false ? 'checked' : ''} />
        黄金三章（前三章强制开篇节奏）
      </label>
      <label class="small" style="display:flex;gap:6px;align-items:center;margin-left:8px">
        <input type="checkbox" id="tp-autoloop" ${S.project.settings?.autoLoop !== false ? 'checked' : ''} />
        自动闭环（写→审→修→再审，通过才停）
      </label>
      <label class="small" style="display:flex;gap:6px;align-items:center;margin-left:8px">
        <input type="checkbox" id="tp-prefer-polish" ${S.project.settings?.autoLoopPreferPolish !== false ? 'checked' : ''} />
        硬伤可定位时先定点修（少整章重写）
      </label>
      <label class="small" style="display:flex;gap:6px;align-items:center;margin-left:8px">
        <input type="checkbox" id="tp-autorepair" ${S.project.settings?.autoRepair === true ? 'checked' : ''} />
        低分自动修一轮（仍低分暂停）
      </label>
      <label class="small" style="display:flex;gap:6px;align-items:center;margin-left:8px">
        <input type="checkbox" id="tp-autorepair-high" ${S.project.settings?.autoRepairOnHigh !== false ? 'checked' : ''} />
        高危/阻断自动修（仅已核验 high）
      </label>
      <label class="small" style="display:flex;gap:6px;align-items:center;margin-left:8px">
        <input type="checkbox" id="tp-autorebuild" ${S.project.settings?.autoRebuildOutline !== false ? 'checked' : ''} />
        规则冲突自动重建大纲
      </label>
      <label class="small" style="display:flex;gap:6px;align-items:center;margin-left:8px">
        <input type="checkbox" id="tp-compact" ${(S.project.settings?.compactContext === true || (S.project.settings?.compactContext !== false && (S.project.lengthPlan?.targetChapters || 0) >= 120)) ? 'checked' : ''} />
        长书压缩记忆（800–1200 token）
      </label>
      <label class="small" style="display:flex;gap:6px;align-items:center;margin-left:8px">
        <input type="checkbox" id="tp-techniques" ${S.project.settings?.techniques !== false ? 'checked' : ''} />
        内置技法库（大纲/正文自动注入）
      </label>
      <span class="small muted" id="tpl-hint"></span>
    </div>
  </div>`;
}

function directionsHtml() {
  if (!directions.length) {
    if (S.project?.source === 'imported' || S.project?.bible) return '';
    return `<div class="card flat"><div class="row" style="justify-content:space-between">
      <div><strong class="serif">还没有方向</strong><div class="small muted">写上一句话，点「生成三个方向」。</div></div>
      <span class="chip plain">等待输入</span>
    </div></div>`;
  }
  return `<div class="section-head"><h2>方向卡片</h2>
    <div class="row"><span class="sub">选定一个作为全书基调；会在当前作品上重建圣经，不会新建第二部</span>
      <button class="btn sm" id="dir-more">换一批</button></div></div>
    <div class="direction-grid">${directions.map((d, i) => `
      <div class="direction-card">
        <h3>${esc(d.name)}</h3>
        <div class="logline">${esc(d.logline)}</div>
        <div class="hook">${esc(d.hook)}</div>
        <div class="row wrap"><span class="chip plain">${esc(d.tone)}</span></div>
        <div class="why">${esc(d.why)}</div>
        <button class="btn primary sm pick" data-pick="${i}">${chosen === i ? '已选用 · 重新生成圣经' : '选用此方向'}</button>
      </div>`).join('')}</div>`;
}

function bibleHtml() {
  const b = S.project?.bible;
  if (!b) return '';
  const rb = b.rulebook || {};
  const tc = b.themeCard || {};
  const motifsText = (tc.motifs || []).map((m) => `${m.name || ''}｜${m.setup || ''}｜${(m.recurrences || []).join('、')}｜${m.payoff || ''}｜${m.meaning || ''}`).join('\n');
  const principlesText = (rb.principles || []).join('\n');
  const stateText = (rb.state || []).map((s) => `${s.key || ''}｜${s.label || ''}｜${s.initial || ''}｜${s.notes || ''}｜${s.type || ''}｜${s.unit || ''}｜${s.min ?? ''}｜${(s.cues || []).join('、')}`).join('\n');
  const termsText = (rb.terms || []).map((t) => `${t.name || ''}｜${t.definition || ''}｜${t.cost || ''}｜${t.exception || ''}｜${effectsText(t.effects)}`).join('\n');
  const openText = (rb.open || []).join('\n');
  return `<div class="section-head"><h2>全书圣经</h2>
    <div class="row">
      <span class="chip plain">方向：${esc(b.direction?.name || '未指定')}</span>
      <span class="sub">会注入每一次生成，建议控制在 900 字内</span>
    </div></div>
  <div class="card">
    <div class="grid-2 mb">
      <div class="field"><label>一句话卖点</label><input class="input" data-b="logline" value="${esc(b.logline || '')}" /></div>
      <div class="field"><label>主题</label>
        <div class="row" style="gap:6px">
          <input class="input" data-b="theme" style="flex:1" value="${esc(b.theme || '')}" />
          <button class="btn tiny" type="button" id="theme-roulette">随机器</button>
        </div>
      </div>
    </div>
    <div class="field mb"><label>核心冲突</label><input class="input" data-b="conflict" value="${esc(b.conflict || '')}" /></div>
    <div class="bible-grid scroll-panes">
      <div>
        <div class="field mb"><label>世界规则（硬约束，可被剧情违反并产生后果）</label>
          <div class="rule-list">${(b.worldRules || []).map((r, i) => `
            <div class="rule-item"><span class="idx">${i + 1}</span>
              <input class="input" data-rule="${i}" value="${esc(r)}" /></div>`).join('')}</div>
        </div>
        <div class="field mb"><label>主线（四幕）</label>
          <div class="rule-list">${(b.mainline || []).map((r, i) => `
            <div class="rule-item"><span class="idx">${i + 1}</span>
              <input class="input" data-main="${i}" value="${esc(r)}" /></div>`).join('')}</div>
        </div>
        <div class="field mb"><label>禁忌清单（本书绝对不写）</label>
          <input class="input" data-b="taboosText" value="${esc((b.taboos || []).join('；'))}" />
        </div>
        <div class="field"><label>结尾意象</label>
          <input class="input" data-b="endingImage" value="${esc(b.endingImage || '')}" /></div>
      </div>
      <div>
        <div class="field mb">
          <div class="row" style="justify-content:space-between;margin-bottom:4px">
            <label class="small muted">主角</label>
            <button class="btn tiny ghost" type="button" id="roll-proto">抽名字</button>
          </div>
          <div class="card" style="padding:12px">
            <div class="grid-2">
              <input class="input" data-p="name" value="${esc(b.protagonist?.name || '')}" placeholder="姓名" />
              <input class="input" data-p="desire" value="${esc(b.protagonist?.desire || '')}" placeholder="欲望" />
              <input class="input" data-p="flaw" value="${esc(b.protagonist?.flaw || '')}" placeholder="缺陷" />
              <input class="input" data-p="voice" value="${esc(b.protagonist?.voice || '')}" placeholder="说话方式" />
            </div>
            <input class="input mt" data-p="arc" value="${esc(b.protagonist?.arc || '')}" placeholder="弧光：从什么变成什么" />
            <input class="input mt" data-vc="protagonist" value="${esc(voiceCardText(b.protagonist?.voiceCard))}" placeholder="声线卡：句长｜用词｜称呼｜口癖｜禁忌｜潜台词｜示例句" />
          </div>
        </div>
        <div class="field">
          <div class="row" style="justify-content:space-between;margin-bottom:4px">
            <label class="small muted">主要人物</label>
            <div class="row" style="gap:4px">
              <button class="btn tiny ghost" type="button" id="gen-voice-cards">生成声线卡</button>
              <button class="btn tiny ghost" type="button" id="voice-test">对话盲测</button>
              <button class="btn tiny ghost" type="button" id="add-cast">＋ 人物</button>
              <button class="btn tiny ghost" type="button" id="roll-cast">全部重抽</button>
            </div>
          </div>
          <div class="cast-mini">${(b.cast || []).map((c, i) => castRowHtml(i, c)).join('')}</div>
        </div>
      </div>
    </div>
    <div class="card flat" style="padding:12px;margin-top:10px">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:12px">
        <div>
          <b>主题卡（主题操作层）</b>
          <div class="tiny muted">主题不是一句道理：写完“谎言 → 选择 → 代价 → 真相”，章节才有可执行的主题动作。</div>
        </div>
        <button class="btn tiny" type="button" id="gen-theme-card">从圣经生成主题卡</button>
      </div>
      <div class="grid-2 mt">
        <div class="field"><label>主题问题（可争论）</label>
          <textarea class="input" id="theme-question" rows="2" placeholder="为了不再失去，人是否必须放弃自由？">${esc(tc.question || '')}</textarea></div>
        <div class="field"><label>主角相信的谎言</label>
          <textarea class="input" id="theme-lie" rows="2" placeholder="只要我足够强，就不会再失去任何人。">${esc(tc.lie || '')}</textarea></div>
      </div>
      <div class="grid-2">
        <div class="field"><label>故事要逼他接受的真相</label>
          <textarea class="input" id="theme-truth" rows="2" placeholder="失去不可避免，选择如何面对才是自由。">${esc(tc.truth || '')}</textarea></div>
        <div class="field"><label>反题（必须有说服力）</label>
          <textarea class="input" id="theme-counter" rows="2" placeholder="控制一切才能保护所爱。">${esc(tc.counter || '')}</textarea></div>
      </div>
      <div class="field mt"><label>接受真相的代价</label>
        <input class="input" id="theme-cost" value="${esc(tc.cost || '')}" placeholder="必须放弃对一个人的控制。" /></div>
      <div class="field mt"><label>母题（名称｜首次埋设｜重复章节｜回收｜每次含义）</label>
        <textarea class="input" id="theme-motifs" rows="3" placeholder="停摆的钟｜第1章｜第7、19章｜第40章｜从失控到主动停下">${esc(motifsText)}</textarea></div>
    </div>
    <div class="card flat" style="padding:12px;margin-top:10px">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:12px">
        <div>
          <b>规则系统（操作层）</b>
          <div class="tiny muted">把世界规则拆成公理、操作、状态与转机；只约束“怎么算”，不写死剧情。</div>
        </div>
        <div class="row" style="gap:6px;flex-shrink:0">
          <button class="btn tiny" type="button" id="gen-rulebook">从圣经生成规则卡</button>
          <button class="btn tiny ghost" type="button" id="relabel-rulebook" title="把状态标签压成 2–5 字、程度类状态补表现词；不改数值与操作">整理标签/表现词</button>
          <button class="btn tiny ghost" type="button" id="check-rulebook">校验规则</button>
        </div>
      </div>
      ${(b.rulebookAudit && !b.rulebookAudit.ok) ? `<div class="flag-row mt" style="align-items:flex-start">
        <span class="chip bad tiny">规则卡待修</span>
        <span class="small">生成章节时会卡住：${(b.rulebookAudit.issues || []).filter((x) => x.level === 'error').slice(0, 3).map((x) => esc(x.message)).join('；') || '存在结构错误'}</span>
      </div>` : ''}
      <div class="grid-2 mt">
        <div class="field"><label>公理（一行一条，真正不可违背）</label>
          <textarea class="input" id="rule-principles" rows="4" placeholder="规则必须以文字张贴，朗读才生效">${esc(principlesText)}</textarea></div>
        <div class="field"><label>状态（key｜标签｜初始值｜备注｜type｜unit｜下限｜表现词）</label>
          <textarea class="input" id="rule-state" rows="4" placeholder="years｜岁数｜20｜每破一条 -1｜number｜年｜0｜；抽象状态如：sisterHealth｜妹妹病情档｜2｜押一件增一档｜number｜档｜0｜咳、药、脸色">${esc(stateText)}</textarea></div>
      </div>
      <div class="field mt"><label>操作（名称｜定义｜代价｜例外｜effects，如 years:-1；gold:+1）</label>
        <textarea class="input" id="rule-terms" rows="4" placeholder="破｜读全并违反｜-1岁、掉对应部位｜补全可阻止本次扣除｜years:-1">${esc(termsText)}</textarea></div>
      <div class="grid-2">
        <div class="field"><label>转机规则（条件 → 结果 → 代价 → 次数）</label>
          <textarea class="input" id="rule-turn" rows="3" placeholder="岁数归零 → 被抹去而非死亡；有人记得她时可回归，代价是失去一段记忆；每卷一次">${esc(rb.turnRule || '')}</textarea></div>
        <div class="field"><label>允许发散（一行一条，不要把后续写死）</label>
          <textarea class="input" id="rule-open" rows="3" placeholder="主角如何利用规则漏洞，允许有多种解法">${esc(openText)}</textarea></div>
      </div>
    </div>
    <div class="btn-row mt-lg">
      <button class="btn primary" id="save-bible">保存圣经</button>
      ${S.project.volumes?.length
        ? `<button class="btn" id="go-outline">查看分卷大纲 →</button>`
        : `<button class="btn" id="plan-vol">规划分卷</button>`}
      <button class="btn ghost" id="oneclick">${oneClickLabel()}</button>
    </div>
  </div>`;
}

/* ---------------- 绑定 ---------------- */

function bind(root) {
  const editTpl = $('#edit-template', root);
  if (editTpl) editTpl.addEventListener('click', () => {
    const section = $('#tpl-section', root);
    if (!section) return;
    const open = section.style.display !== 'none';
    section.style.display = open ? 'none' : '';
    editTpl.textContent = open ? '修改基础设定' : '收起基础设定';
    if (!open) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  $('#premise', root).addEventListener('change', async (e) => {
    await api.patchProject(S.project.id, { premise: e.target.value.trim() });
    await refreshProject();
  });

  $('#save-premise', root).addEventListener('click', async () => {
    const premise = $('#premise', root).value.trim();
    await api.patchProject(S.project.id, { premise });
    await refreshProject();
    toast('已保存');
  });

  $('#gen-dir', root).addEventListener('click', () => generateDirections());
  const more = $('#gen-more', root);
  if (more) more.addEventListener('click', () => generateDirections());
  $$('[data-angle]', root).forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.angle;
    if (selectedAngles.includes(id)) {
      if (selectedAngles.length === 1) return toast('至少保留一个方向类型', 'err');
      selectedAngles = selectedAngles.filter((x) => x !== id);
    } else {
      if (selectedAngles.length >= 6) return toast('最多六个方向', 'err');
      selectedAngles.push(id);
    }
    b.classList.toggle('on');
  }));
  const gbt = $('#gen-bible-from-text', root);
  if (gbt) gbt.addEventListener('click', generateBibleFromText);
  const gw = $('#go-write', root);
  if (gw) gw.addEventListener('click', () => navigate('write', 1));

  $$('[data-genre]', root).forEach((b) => b.addEventListener('click', async () => {
    const genre = b.dataset.genre;
    try {
      // 模板变更会整页重渲染；先把未保存的圣经（含抽名字）落盘，避免被旧数据覆盖
      if (bibleDirty) await saveBibleEdits();
      await api.patchProject(S.project.id, { genre });
      S.project.genre = genre;
      await refreshProject();
      toast(`题材：${genreLabel(genre)}`);
    } catch (e) { toast(e.message, 'err'); }
  }));

  $$('[data-style]', root).forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.style;
    const set = new Set(S.project.styles || []);
    if (set.has(id)) set.delete(id); else set.add(id);
    if (!set.size) set.add(id);
    try {
      if (bibleDirty) await saveBibleEdits();
      S.project.styles = [...set];
      await api.patchProject(S.project.id, { styles: S.project.styles });
      await refreshProject();
    } catch (e) { toast(e.message, 'err'); }
  }));

  $$('[data-arch]', root).forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.arch;
    const set = new Set(S.project.archetypes || []);
    if (set.has(id)) set.delete(id); else set.add(id);
    try {
      if (bibleDirty) await saveBibleEdits();
      S.project.archetypes = [...set];
      await api.patchProject(S.project.id, { archetypes: S.project.archetypes });
      await refreshProject();
    } catch (e) { toast(e.message, 'err'); }
  }));

  $('#save-tpl', root).addEventListener('click', async () => {
    // 先在重渲染前把表单值读出来
    const patch = {
      pov: $('#tp-pov', root).value,
      tense: $('#tp-tense', root).value,
      platform: $('#tp-platform', root).value,
      lengthPlan: { ...(S.project.lengthPlan || {}), targetChapters: Number($('#tp-chapters', root).value) || 40 },
      settings: {
        ...(S.project.settings || {}),
        goldenThree: $('#tp-golden', root).checked,
        autoLoop: $('#tp-autoloop', root)?.checked !== false,
        autoLoopPreferPolish: $('#tp-prefer-polish', root)?.checked !== false,
        autoRepair: $('#tp-autorepair', root).checked,
        autoRepairOnHigh: $('#tp-autorepair-high', root)?.checked !== false,
        autoRebuildOutline: $('#tp-autorebuild', root).checked,
        compactContext: $('#tp-compact', root).checked,
        techniques: $('#tp-techniques', root).checked,
      },
    };
    try {
      if (bibleDirty) await saveBibleEdits();
      Object.assign(S.project, patch);
      await api.patchProject(S.project.id, patch);
      await refreshProject();
      toast('模板搭配已保存');
    } catch (e) { toast(e.message, 'err'); }
  });

  bindDirections(root);

  const saveBible = $('#save-bible', root);
  if (saveBible) saveBible.addEventListener('click', saveBibleEdits);

  const themeRoulette = $('#theme-roulette', root);
  if (themeRoulette) themeRoulette.addEventListener('click', async () => {
    if (!S.project?.bible) return toast('先生成全书圣经，再挑主题', 'err');
    if (bibleDirty) await saveBibleEdits();
    openThemePicker({
      project: S.project,
      onApply: async ({ theme, title, premise }) => {
        const bible = { ...(S.project.bible || {}), theme };
        if (premise) bible.logline = premise;
        const res = await api.patchProject(S.project.id, { title, bible });
        S.project.title = res.project?.title || title;
        S.project.bible = bible;
        S.projects = (await api.projects()).projects;
        bibleDirty = false;
        await refreshProject();
        toast(`主题与设定已应用，书名改为《${S.project.title}》`);
      },
    });
  });

  const genTheme = $('#gen-theme-card', root);
  if (genTheme) genTheme.addEventListener('click', async () => {
    if (!S.project?.bible) return toast('先生成全书圣经', 'err');
    if (bibleDirty) await saveBibleEdits();
    try {
      const r = await progress.track('生成主题卡', () => api.generateThemeCard(S.project.id), {
        detail: '从圣经抽问题、谎言、真相、反题、代价与母题',
      });
      S.project.bible.themeCard = r.themeCard;
      fillThemeCardFields(root, r.themeCard);
      bibleDirty = true;
      toast('主题卡已生成，检查后记得保存圣经');
    } catch (e) { toast(e.message, 'err'); }
  });

  const voiceTest = $('#voice-test', root);
  if (voiceTest) voiceTest.addEventListener('click', async () => {
    if (!S.project?.bible) return toast('先生成全书圣经', 'err');
    if (bibleDirty) await saveBibleEdits();
    try {
      const r = await progress.track('对话盲测', () => api.voiceTest(S.project.id, S.n || 0), {
        detail: '去掉人名，只按声线卡判断每句是谁说的',
      });
      showVoiceResult(r.voiceTest, root);
    } catch (e) { toast(e.message, 'err'); }
  });

  const genVoice = $('#gen-voice-cards', root);
  if (genVoice) genVoice.addEventListener('click', async () => {
    if (!S.project?.bible) return toast('先生成全书圣经', 'err');
    if (bibleDirty) await saveBibleEdits();
    try {
      const r = await progress.track('生成声线卡', () => api.generateVoiceCards(S.project.id), {
        detail: '从圣经与前几章对白归纳句长、称呼、口癖与潜台词',
      });
      S.project.bible = r.bible;
      bibleDirty = false;
      await refreshProject();
      render($('#view'));
      toast(`已为 ${r.updated} 个角色补声线卡`);
    } catch (e) { toast(e.message, 'err'); }
  });

  const genRule = $('#gen-rulebook', root);
  if (genRule) genRule.addEventListener('click', async () => {
    if (bibleDirty) await saveBibleEdits();
    try {
      const r = await progress.track('生成规则卡', () => api.generateRulebook(S.project.id), {
        detail: '从现有圣经抽取公理、操作、状态与转机',
      });
      S.project.bible.rulebook = r.rulebook;
      fillRulebookFields(root, r.rulebook);
      bibleDirty = true;
      toast('规则卡已生成，检查后记得保存圣经');
    } catch (e) { toast(e.message, 'err'); }
  });

  const relabelRule = $('#relabel-rulebook', root);
  if (relabelRule) relabelRule.addEventListener('click', async () => {
    if (bibleDirty) await saveBibleEdits();
    if (!S.project.bible?.rulebook?.state?.length) return toast('还没有规则卡，先生成规则卡', 'warn');
    try {
      const r = await progress.track('整理规则卡标签', () => api.relabelRulebook(S.project.id), {
        detail: '短标签 + 表现词；不改 key、初始值、下限与操作',
      });
      S.project.bible.rulebook = r.rulebook;
      fillRulebookFields(root, r.rulebook);
      const cueCount = (r.cues || []).length;
      toast(`已整理 ${(r.changed || []).length} 个状态标签${cueCount ? `，${cueCount} 个状态加了表现词` : ''}（已保存）`);
    } catch (e) { toast(e.message, 'err'); }
  });

  const checkRule = $('#check-rulebook', root);
  if (checkRule) checkRule.addEventListener('click', async () => {
    const rb = parseRulebookFields(root);
    try {
      const r = await progress.track('校验规则系统', () => api.checkRulebook(S.project.id, { rulebook: rb, n: S.n }), {
        detail: '检查公理、操作、状态、转机与当前章数值账本',
      });
      const issues = r.issues || [];
      openModal(`
        <h2>规则系统校验</h2>
        <div class="m-sub">${r.ok ? '结构通过。以下为提示项，不阻断保存。' : '存在硬错误，建议先修复再生成。'}</div>
        ${issues.length ? `<div class="col" style="gap:8px;margin-top:12px">${issues.map((x) => `
          <div class="flag-row">
            <span class="chip ${x.level === 'error' ? 'bad' : 'warn'} tiny">${x.level === 'error' ? '错误' : '提示'}</span>
            <span class="small"><b>${esc(x.scope === 'outline' ? '大纲' : x.scope === 'math' ? '数值账本' : x.scope === 'continuity' ? '连续性' : '圣经')}</b> · ${esc(x.where)}：${esc(x.message)}</span>
          </div>`).join('')}</div>` : '<div class="flag-row"><span class="chip ok tiny">通过</span><span class="small">没有发现结构问题。</span></div>'}
        <div class="modal-foot"><button class="btn primary" data-close>知道了</button></div>
      `);
    } catch (e) { toast(e.message, 'err'); }
  });
  const plan = $('#plan-vol', root);
  if (plan) plan.addEventListener('click', planVolumes);
  const goOut = $('#go-outline', root);
  if (goOut) goOut.addEventListener('click', async () => {
    await maybeSaveBible();
    navigate('outline');
  });
  const one = $('#oneclick', root);
  if (one) one.addEventListener('click', bootstrapWrite);
  const resume = $('#resume-bootstrap', root);
  if (resume) resume.addEventListener('click', bootstrapWrite);
  const replan = $('#replan-inline', root);
  if (replan) replan.addEventListener('click', planVolumes);
  const rebuild = $('#rebuild-bible', root);
  if (rebuild) rebuild.addEventListener('click', rebuildBible);

  const rollProto = $('#roll-proto', root);
  if (rollProto) rollProto.addEventListener('click', () => rollNames('proto'));
  const rollCast = $('#roll-cast', root);
  if (rollCast) rollCast.addEventListener('click', () => rollNames('cast'));
  const addCast = $('#add-cast', root);
  if (addCast) addCast.addEventListener('click', () => {
    const box = document.querySelector('#bible-section .cast-mini');
    if (!box) return;
    const idx = box.querySelectorAll('.cast-row').length;
    box.insertAdjacentHTML('beforeend', castRowHtml(idx, {}));
    bibleDirty = true;
    const row = box.lastElementChild;
    row?.querySelector('input')?.focus();
    row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  const bibleBox = $('#bible-section', root);
  if (bibleBox) {
    bibleBox.addEventListener('input', () => { bibleDirty = true; });
    bibleBox.addEventListener('change', () => { bibleDirty = true; });
  }
}

function bindDirections(scope) {
  $$('[data-pick]', scope).forEach((b) => b.addEventListener('click', () => chooseDirection(Number(b.dataset.pick))));
  const more = $('#dir-more', scope);
  if (more) more.addEventListener('click', () => generateDirections());
}

/* ---------------- 动作 ---------------- */

async function generateDirections() {
  if (busy) return;
  const prem = $('#premise')?.value.trim();
  if (!prem) return toast('先写一句话设定', 'err');
  busy = true;
  toast('正在生成方向…');
  try {
    await api.patchProject(S.project.id, { premise: prem });
    S.project.premise = prem;
    const r = await progress.track('生成方向', () => api.directions(S.project.id, prem, {
      angles: selectedAngles,
      variation: Date.now(),
    }), { detail: '按题材与模板生成，通常需要几秒' });
    directions = r.directions || [];
    chosen = null;
    $('#dir-section').innerHTML = directionsHtml();
    bindDirections($('#dir-section'));
    toast(`已生成 ${directions.length} 个方向`);
  } catch (e) { toast(e.message, 'err'); }
  finally { busy = false; }
}

async function chooseDirection(i) {
  chosen = i;
  const d = directions[i];
  const hasText = (S.chapters || []).some((c) => c.wordCount > 0);
  if (hasText) {
    const ok = await confirmDialog(
      '切换方向会重建圣经',
      '已有正文不会自动改名；若主角/配角名字变了，正文与大纲会暂时不一致。你可以之后在圣经里手动改主角/配角名来触发全链改名。继续？',
      { danger: true, okText: '继续重建' },
    );
    if (!ok) return;
  }
  toast('正在建立全书圣经…');
  try {
    const r = await progress.track('生成全书圣经', () => api.bible(S.project.id, d), { detail: `方向：${d.name || ''}` });
    S.project.bible = r.bible;
    S.project.status = 'bible';
    await refreshProject();
    render($('#view'));
    if (r.unchanged?.length >= 3) {
      toast(`圣经已重建，但 ${r.unchanged.length} 个字段仍与上一版相同；可换一个方向或重试`, 'err');
    } else if (r.rename?.textsTouched) {
      toast(`圣经已按「${d.name}」重建；${r.rename.textsTouched} 章正文已同步改名`);
    } else {
      toast(`圣经已按「${d.name}」重建${r.retried ? '（自动重试过）' : ''}`);
    }
  } catch (e) { toast(e.message, 'err'); }
}

function rollNames(scope) {
  const used = new Set([...document.querySelectorAll('[data-p="name"], [data-cast][data-field="name"]')]
    .map((i) => i.value.trim()).filter(Boolean));
  if (scope === 'proto' || scope === 'all') {
    const input = document.querySelector('[data-p="name"]');
    if (input) {
      input.value = randomName(used);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  if (scope === 'cast' || scope === 'all') {
    document.querySelectorAll('[data-cast][data-field="name"]').forEach((input) => {
      input.value = randomName(used);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  toast(scope === 'proto'
    ? `主角抽到：${document.querySelector('[data-p="name"]')?.value || '—'}`
    : '主要人物已重抽，保存圣经后会同步到正文');
}

function parseThemeCardFields(root) {
  const val = (sel) => ($(sel, root)?.value || '').trim();
  const motifs = ($('#theme-motifs', root)?.value || '').split(/\n/).map((line) => {
    const [name, setup, recurrences, payoff, meaning] = line.split(/[｜|]/).map((s) => s.trim());
    return { name: name || '', setup: setup || '', recurrences: (recurrences || '').split(/[、,，;；]/).map((s) => s.trim()).filter(Boolean), payoff: payoff || '', meaning: meaning || '' };
  }).filter((x) => x.name || x.meaning);
  const card = {
    question: val('#theme-question'), lie: val('#theme-lie'), truth: val('#theme-truth'),
    counter: val('#theme-counter'), cost: val('#theme-cost'), motifs,
  };
  if (!card.question && !card.lie && !card.truth && !card.counter && !card.cost && !card.motifs.length) return null;
  return card;
}

function effectsText(effects = []) {
  return (effects || []).map((e) => `${e.key}:${e.dynamic || e.delta == null ? '*' : e.delta}`).join('；');
}

function parseEffects(text = '') {
  return String(text || '').split(/[；;]/).map((part) => part.trim()).filter(Boolean).map((part) => {
    const [key, val] = part.split(/[：:=]/).map((s) => s.trim());
    if (!key) return null;
    if (!val || val === '*') return { key, delta: null, dynamic: true };
    const n = Number(val.replace(/[^\d.+-]/g, ''));
    return { key, delta: Number.isFinite(n) ? n : null, dynamic: !Number.isFinite(n) };
  }).filter(Boolean);
}

function parseRulebookFields(root) {
  const lines = (sel) => {
    const v = $(sel, root)?.value || '';
    return v.split(/\n/).map((s) => s.trim()).filter(Boolean);
  };
  const split = (line) => line.split(/[｜|]/).map((s) => s.trim());
  const principles = lines('#rule-principles');
  const terms = lines('#rule-terms').map((line) => {
    const [name, definition, cost, exception, effects] = split(line);
    return { name: name || '', definition: definition || '', cost: cost || '', exception: exception || '', effects: parseEffects(effects) };
  }).filter((t) => t.name || t.definition);
  const state = lines('#rule-state').map((line) => {
    const [key, label, initial, notes, type, unit, min, cues] = split(line);
    const floor = min !== '' && min != null && Number.isFinite(Number(min)) ? { min: Number(min) } : {};
    const cueList = String(cues || '').split(/[、，,；;\s]+/).map((c) => c.trim()).filter(Boolean).slice(0, 8);
    return { key: key || '', label: label || '', initial: initial || '', notes: notes || '', type: type || '', unit: unit || '', ...floor, cues: cueList };
  }).filter((s) => s.key || s.label);
  const turnRule = ($('#rule-turn', root)?.value || '').trim();
  const open = lines('#rule-open');
  if (!principles.length && !terms.length && !state.length && !turnRule && !open.length) return null;
  return { principles, terms, state, turnRule, open };
}

function fillThemeCardFields(root, tc = {}) {
  const set = (sel, val) => { const el = $(sel, root); if (el) el.value = val || ''; };
  set('#theme-question', tc.question);
  set('#theme-lie', tc.lie);
  set('#theme-truth', tc.truth);
  set('#theme-counter', tc.counter);
  set('#theme-cost', tc.cost);
  set('#theme-motifs', (tc.motifs || []).map((m) => `${m.name || ''}｜${m.setup || ''}｜${(m.recurrences || []).join('、')}｜${m.payoff || ''}｜${m.meaning || ''}`).join('\n'));
}

function fillRulebookFields(root, rb = {}) {
  const set = (sel, val) => { const el = $(sel, root); if (el) el.value = val; };
  set('#rule-principles', (rb.principles || []).join('\n'));
  set('#rule-state', (rb.state || []).map((s) => `${s.key || ''}｜${s.label || ''}｜${s.initial || ''}｜${s.notes || ''}｜${s.type || ''}｜${s.unit || ''}｜${s.min ?? ''}｜${(s.cues || []).join('、')}`).join('\n'));
  set('#rule-terms', (rb.terms || []).map((t) => `${t.name || ''}｜${t.definition || ''}｜${t.cost || ''}｜${t.exception || ''}｜${effectsText(t.effects)}`).join('\n'));
  set('#rule-turn', rb.turnRule || '');
  set('#rule-open', (rb.open || []).join('\n'));
}

async function maybeSaveBible() {
  if (bibleDirty && $('#bible-section')) await saveBibleEdits();
}

async function saveBibleEdits() {
  const root = $('#bible-section');
  const b = JSON.parse(JSON.stringify(S.project.bible || {}));
  $$('[data-b]', root).forEach((i) => {
    if (i.dataset.b === 'taboosText') b.taboos = i.value.split(/[；;]/).map((s) => s.trim()).filter(Boolean);
    else b[i.dataset.b] = i.value;
  });
  b.worldRules = $$('[data-rule]', root).map((i) => i.value);
  b.mainline = $$('[data-main]', root).map((i) => i.value);
  b.protagonist = { ...(b.protagonist || {}) };
  $$('[data-p]', root).forEach((i) => { b.protagonist[i.dataset.p] = i.value; });
  const protoVc = parseVoiceCardText($('[data-vc="protagonist"]', root)?.value);
  if (protoVc) b.protagonist.voiceCard = protoVc;
  else delete b.protagonist.voiceCard;
  const castMap = {};
  $$('[data-cast]', root).forEach((i) => {
    const idx = Number(i.dataset.cast);
    castMap[idx] = castMap[idx] || {};
    castMap[idx][i.dataset.field] = i.value;
  });
  $$('[data-vc]', root).forEach((i) => {
    if (i.dataset.vc === 'protagonist') return;
    const idx = Number(i.dataset.vc);
    castMap[idx] = castMap[idx] || {};
    const vc = parseVoiceCardText(i.value);
    if (vc) castMap[idx].voiceCard = vc;
  });
  b.cast = Object.keys(castMap).sort((a, b2) => a - b2)
    .map((k) => castMap[k])
    .filter((c) => (c.name || '').trim());
  const tc = parseThemeCardFields(root);
  if (tc) b.themeCard = tc;
  else delete b.themeCard;
  const rb = parseRulebookFields(root);
  if (rb) b.rulebook = rb;
  else delete b.rulebook;
  try {
    const res = await progress.track('保存圣经', () => api.patchProject(S.project.id, { bible: b }), { detail: '同步改名、人物卡与大纲' });
    S.project.bible = b;
    bibleDirty = false;
    await refreshProject();
    if (res.rename?.pairs?.length) {
      const pairs = res.rename.pairs.map((x) => `${x.from}→${x.to}`).join('、');
      const extra = res.rename.textsTouched ? `；正文 ${res.rename.textsTouched} 章已生成新版本` : '';
      toast(`改名已同步：${pairs}${extra}`);
    } else {
      toast('圣经已保存');
    }
  } catch (e) { toast(e.message, 'err'); }
}

async function rebuildBible() {
  const ok = await confirmDialog(
    '按当前设定重建圣经？',
    '会用一句话设定/题材/文风重新生成卖点、冲突、规则、主线和人物；手改内容会被覆盖。分卷随后会标记为旧版。',
    { danger: true, okText: '重建' },
  );
  if (!ok) return;
  toast('正在按当前设定重建圣经…');
  try {
    await progress.track('按当前设定重建圣经', () => api.bible(S.project.id), { detail: '重建冲突、规则、主线与人物' });
    await refreshProject();
    toast('圣经已重建，分卷需要重排');
  } catch (e) { toast(e.message, 'err'); }
}

async function generateBibleFromText() {
  toast('正在从已有正文归纳设定…');
  try {
    const r = await progress.track('从正文反推圣经', () => api.bibleFromText(S.project.id), { detail: '读取前几章归纳设定' });
    S.project.bible = r.bible;
    await refreshProject();
    render($('#view'));
    toast('全书圣经已从正文反推完成');
  } catch (e) { toast(e.message, 'err'); }
}

async function planVolumes() {
  await maybeSaveBible();
  toast('正在规划分卷…');
  try {
    const r = await progress.track('规划分卷', () => api.volumes(S.project.id), { detail: '按圣经四幕拆分章节区间' });
    S.project.volumes = r.volumes;
    S.chapters = r.chapters || [];
    toast(`${r.volumes.length} 卷规划完成`);
    await refreshProject();
    navigate('outline');
  } catch (e) { toast(e.message, 'err'); }
}

async function bootstrapWrite() {
  if (!S.project.bible) return toast('先生成全书圣经', 'err');
  await maybeSaveBible();
  let forceOpening = false;
  if (S.project.bibleStale) {
    const ok = await confirmDialog(
      '设定与圣经不一致',
      '一句话设定/题材/文风/视角已修改，但圣经还是旧版。是否按当前设定重建圣经？手改过的圣经内容会被覆盖。',
      { danger: true, okText: '重建并继续' },
    );
    if (!ok) return;
    try {
      await progress.track('按当前设定重建圣经', () => api.bible(S.project.id), { detail: '重建后再重排分卷' });
      await refreshProject();
      forceOpening = true;
      toast('圣经已按当前设定重建');
    } catch (e) { return toast(e.message, 'err'); }
  }
  const stale = volumesStale(S.project);
  if (!S.project.volumes?.length || stale) {
    toast(stale ? '圣经已更新，正在重新规划分卷…' : '正在规划分卷…');
    try {
      const r = await progress.track('重新规划分卷', () => api.volumes(S.project.id), { detail: '按新圣经重排卷目标' });
      S.project.volumes = r.volumes;
      S.chapters = r.chapters || [];
      await refreshProject();
      forceOpening = true;
    } catch (e) { return toast(e.message, 'err'); }
  }
  // 圣经/分卷重建后，旧的前 3 章大纲也基于旧版，必须一起重生成；
  // 普通中断只补缺，不覆盖已经生成好的章节。
  const missing = forceOpening ? [1, 2, 3] : missingOpeningOutlines();
  if (!missing.length) {
    navigate('outline');
    toast('前 3 章大纲已就绪');
    return;
  }
  const label = missing.length === 3 ? '前 3 章' : `第 ${missing.join('、')} 章`;
  const h = progress.begin(`补齐${label}大纲`, {
    detail: `共 ${missing.length} 章；按顺序生成，保证规则账本接得上`,
  });
  try {
    for (let i = 0; i < missing.length; i++) {
      const n = missing[i];
      h.update({
        label: `生成第${n}章大纲`,
        detail: `第 ${i + 1}/${missing.length} 章 · 读取圣经、分卷、规则账本与已用事件`,
      });
      await api.outline(S.project.id, n);
      await refreshProject();
    }
    h.end();
    await refreshProject();
    navigate('outline');
    toast(`${label}大纲已补齐`);
  } catch (e) {
    h.end('已中断');
    await refreshProject().catch(() => {});
    toast(`补大纲中断：${e.message}；已完成的章节保留，可再点“继续生成”`, 'err');
  }
}

function showVoiceResult(vt, root) {
  if (!vt) return;
  const rows = (vt.lines || []).map((l, i) => `
    <div class="canon-item">
      <div class="ci-head">
        <span class="chip ${l.ok ? 'teal' : 'bad'} tiny">${l.ok ? '可辨' : '误判'}</span>
        <span class="ci-title">第${i + 1}句</span>
        <span class="tiny muted" style="margin-left:auto">实际：${esc(l.actual || '—')} · 判断：${esc(l.guess || '—')}（${l.confidence}/5）</span>
      </div>
      <div class="ci-body">“${esc(l.text)}”</div>
      ${l.reason ? `<div class="tiny muted mt">依据：${esc(l.reason)}</div>` : ''}
    </div>`).join('');
  openModal(`
    <h2>对话盲测 · ${vt.accuracy}%</h2>
    <div class="m-sub">${vt.mode === 'chapter' ? `取自第${vt.chapter}章对白` : '圣经声线样本'} · ${vt.correct}/${vt.total} 句可分辨</div>
    <div class="flag-row" style="margin:10px 0"><span class="chip ${vt.accuracy >= 80 ? 'teal' : vt.accuracy >= 50 ? 'warn' : 'bad'} tiny">${vt.accuracy >= 80 ? '声线清晰' : vt.accuracy >= 50 ? '部分可分' : '需要补卡'}</span><span>${esc(vt.note || '')}</span></div>
    <div class="canon-list">${rows}</div>
    <div class="modal-foot">
      <button class="btn ghost" data-close>关闭</button>
      <button class="btn primary" id="vt-again">重新测一次</button>
    </div>`, {
    onMount(m) {
      $('#vt-again', m).addEventListener('click', async () => {
        closeModal();
        try {
          const r = await progress.track('对话盲测', () => api.voiceTest(S.project.id, S.n || 0), { detail: '重测声线辨识度' });
          showVoiceResult(r.voiceTest, root);
        } catch (e) { toast(e.message, 'err'); }
      });
    },
  });
}
