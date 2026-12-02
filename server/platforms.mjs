/**
 * 平台发布规则（本地整理，规则会变，发布前请以平台作者后台为准）。
 * 不包含登录、上传或风控逻辑，只用于导出格式与发布前检查。
 */
export const PLATFORM_PROFILES = [
  {
    id: 'fanqie',
    label: '番茄小说',
    bodyFormat: 'html-p',
    titlePrefix: true,
    minWords: 1000,
    maxWords: 3000,
    volume: true,
    introLimit: 500,
    cover: '3:4 竖版封面',
    notes: [
      '章节标题必须带「第N章」前缀；导出会自动补齐。',
      '正文导出为逐段 <p> HTML，粘贴后台富文本更稳。',
      '网页端一次通常只能发一章；建议先存草稿再批量排期。',
      'AI 辅助内容请按平台后台要求完成声明。',
    ],
    source: '番茄作者后台与公开帮助整理',
    checkedAt: '2026-11-19',
    confidence: '参考规则，非官方接口',
  },
  {
    id: 'qidian',
    label: '起点 / 阅文',
    bodyFormat: 'txt',
    titlePrefix: true,
    minWords: 2000,
    maxWords: 4000,
    volume: true,
    introLimit: 500,
    cover: '3:4 竖版封面',
    notes: [
      '章节标题建议「第N章 标题」，按卷组织。',
      '正文按 TXT/DOCX 导出，单章字数以平台后台提示为准。',
      '发布前需在作家后台完成审核、签约与 AI 声明（如适用）。',
      '没有公开作者发布 API；请手动上传。',
    ],
    source: '阅文作家专区公开页面整理',
    checkedAt: '2026-11-19',
    confidence: '参考规则，非官方接口',
  },
  {
    id: 'qimao',
    label: '七猫中文网',
    bodyFormat: 'txt',
    titlePrefix: true,
    minWords: 1500,
    maxWords: 3000,
    volume: true,
    introLimit: 500,
    cover: '3:4 竖版封面',
    notes: [
      '章节标题带「第N章」前缀，按卷组织。',
      '正文建议短段、少长句，导出为 TXT。',
      '具体字数、审核与 AI 声明以七猫作者后台为准。',
      '未发现公开作者上传 API。',
    ],
    source: '七猫作者后台公开页面整理',
    checkedAt: '2026-11-19',
    confidence: '参考规则，非官方接口',
  },
  {
    id: 'jiangjin',
    label: '晋江文学城',
    bodyFormat: 'txt',
    titlePrefix: true,
    minWords: 2000,
    maxWords: 5000,
    volume: false,
    introLimit: 600,
    cover: '3:4 竖版封面',
    notes: [
      '章节标题带「第N章」前缀，按章节顺序导出。',
      '正文导出 TXT；平台对内容与题材有额外审核规则。',
      '文案/简介与标签请在后台单独确认。',
      '未发现公开作者上传 API。',
    ],
    source: '晋江作者后台公开页面整理',
    checkedAt: '2026-11-19',
    confidence: '参考规则，非官方接口',
  },
  {
    id: 'zhihu',
    label: '知乎盐选',
    bodyFormat: 'txt',
    titlePrefix: true,
    minWords: 3000,
    maxWords: 5000,
    volume: false,
    introLimit: 400,
    cover: '盐选专栏/电子书封面以编辑要求为准',
    notes: [
      '更偏第一人称、强情境开场；导出为 TXT 方便粘贴。',
      '章节可合并为盐选小节；按平台编辑要求拆分。',
      'AI 辅助内容请按知乎/盐选要求声明。',
      '没有公开的个人作者发布 API。',
    ],
    source: '知乎盐选公开投稿说明整理',
    checkedAt: '2026-11-19',
    confidence: '参考规则，非官方接口',
  },
  {
    id: 'publish',
    label: '传统出版 / 通用',
    bodyFormat: 'docx',
    titlePrefix: true,
    minWords: 2000,
    maxWords: 5000,
    volume: true,
    introLimit: 800,
    cover: '出版社/平台另行要求',
    notes: [
      '按章导出 DOCX，保留卷结构与章节标题。',
      '简介、作者简介、目录、样章可单独复制。',
      '出版社会按选题、字数、题材另行评估。',
    ],
    source: '通用出版整理',
    checkedAt: '2026-11-19',
    confidence: '参考规则',
  },
  {
    id: 'general',
    label: '通用 TXT',
    bodyFormat: 'txt',
    titlePrefix: true,
    minWords: 1000,
    maxWords: 5000,
    volume: true,
    introLimit: 800,
    cover: '按目标平台要求',
    notes: ['不针对具体平台，按章节顺序导出 TXT。'],
    source: '通用',
    checkedAt: '2026-11-19',
    confidence: '参考规则',
  },
];

export function getPlatformProfile(id) {
  return PLATFORM_PROFILES.find((p) => p.id === id) || PLATFORM_PROFILES[PLATFORM_PROFILES.length - 1];
}

/* ---------------- 平台合规体检（提示，不替代平台审核） ---------------- */

const RISK_PATTERNS = [
  { tag: '轻生/自伤', re: /自杀|自尽|轻生/g },
  { tag: '毒品', re: /毒品|吸毒|贩毒/g },
  { tag: '赌博', re: /赌博|赌场|开赌/g },
  { tag: '血腥暴力', re: /肢解|碎尸|血腥/g },
  { tag: '性暴力', re: /强奸|猥亵/g },
];
const MOBILE_PLATFORMS = new Set(['fanqie', 'qimao']);

/** 默认高风险词（可被作者自定义词库覆盖/追加） */
export const DEFAULT_SENSITIVE_WORDS = ['自杀', '自尽', '轻生', '毒品', '吸毒', '贩毒', '赌博', '开赌', '肢解', '碎尸', '血腥', '强奸', '猥亵'];

/** 结构合规 + 移动端排版 + 高风险词复核清单；只提示，不代表平台判定 */
export function complianceReport(project, chapters, profile, { customWords = [] } = {}) {
  const base = checkPlatformExport(project, chapters, profile);
  const issues = [...base.issues];
  const risks = [];
  for (const ch of chapters) {
    const text = ch.text || '';
    const paras = text.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    if (MOBILE_PLATFORMS.has(profile.id)) {
      const longParas = paras.filter((p) => p.length > 150);
      if (longParas.length) {
        issues.push({ level: 'info', where: `第${ch.n}章`, message: `${longParas.length} 个段落超过 150 字，移动端阅读建议拆短` });
      }
      const avg = paras.length ? Math.round(paras.reduce((a, p) => a + p.length, 0) / paras.length) : 0;
      if (avg > 90) {
        issues.push({ level: 'info', where: `第${ch.n}章`, message: `平均段长 ${avg} 字，${profile.label}建议短段（<90 字）` });
      }
    }
    for (const r of RISK_PATTERNS) {
      const matches = text.match(r.re);
      if (matches?.length) {
        risks.push({ n: ch.n, tag: r.tag, count: matches.length, samples: [...new Set(matches)].slice(0, 3) });
      }
    }
    for (const word of customWords) {
      if (!word) continue;
      const count = text.split(word).length - 1;
      if (count > 0) risks.push({ n: ch.n, tag: '自定义', count, samples: [word] });
    }
  }
  const intro = project.intro || {};
  if (!String(intro.synopsis || '').trim()) {
    issues.push({ level: 'warning', where: '简介', message: '简介为空，发布前建议补齐' });
  }
  if (!(Array.isArray(intro.warnings) ? intro.warnings : []).length) {
    issues.push({ level: 'info', where: '避雷说明', message: '避雷说明为空；有死亡/压迫等内容的书建议补上' });
  }
  if (!project.aiDisclosure?.statement) {
    issues.push({ level: 'warning', where: 'AI 声明', message: '尚未填写 AI 辅助声明；导出发布包时 checklist 会提示缺失' });
  }
  const summary = {
    error: issues.filter((x) => x.level === 'error').length,
    warning: issues.filter((x) => x.level === 'warning').length,
    info: issues.filter((x) => x.level === 'info').length,
    risks: risks.reduce((a, r) => a + r.count, 0),
  };
  return {
    ok: summary.error === 0,
    platform: profile.id,
    label: profile.label,
    chapters: chapters.length,
    words: base.words,
    summary,
    issues: issues.slice(0, 80),
    risks,
    disclaimer: '本体检只做结构与用词提示，不替代平台审核；规则会变，发布前请以平台作者后台为准。',
  };
}

export function platformChapterTitle(n, title) {
  const base = String(title || '').trim();
  if (/^第\s*\d+\s*章/.test(base)) return base;
  return `第${n}章${base ? ` ${base}` : ''}`;
}

export function checkPlatformExport(project, chapters, profile) {  const issues = [];
  const push = (level, where, message) => issues.push({ level, where, message });
  if (!chapters.length) push('error', 'chapters', '没有可导出的正文');
  const seen = new Map();
  let totalWords = 0;
  for (const ch of chapters) {
    const words = Number(ch.wordCount) || 0;
    totalWords += words;
    const title = platformChapterTitle(ch.n, ch.title);
    if (!ch.text?.trim()) push('error', `第${ch.n}章`, '正文为空');
    if (words < profile.minWords) push('warning', `第${ch.n}章`, `${words} 字，低于建议下限 ${profile.minWords}`);
    if (words > profile.maxWords) push('warning', `第${ch.n}章`, `${words} 字，高于建议上限 ${profile.maxWords}`);
    if (seen.has(title)) push('warning', `第${ch.n}章`, `标题与第${seen.get(title)}章重复：${title}`);
    else seen.set(title, ch.n);
    if (!/^第\s*\d+\s*章/.test(title)) push('warning', `第${ch.n}章`, '标题缺少「第N章」前缀，导出会补齐');
  }
  for (let i = 1; i < chapters.length; i++) {
    if (chapters[i].n !== chapters[i - 1].n + 1) {
      push('warning', `第${chapters[i - 1].n}–${chapters[i].n}章`, '章节号不连续；确认是否漏章');
    }
  }
  const intro = project.intro || {};
  if (intro.synopsis && intro.synopsis.length > profile.introLimit) {
    push('warning', '简介', `简介 ${intro.synopsis.length} 字，超过建议 ${profile.introLimit} 字`);
  }
  if ((intro.tags || []).length > 10) push('warning', '标签', '标签超过 10 个，平台后台可能需要精简');
  push('info', 'AI 声明', '发布时请按平台后台要求完成 AI 辅助内容声明');
  push('info', '上传方式', '本工具只导出发布包，不自动登录平台；请手动上传并复核审核规则');
  return {
    ok: !issues.some((x) => x.level === 'error'),
    profile,
    chapters: chapters.length,
    words: totalWords,
    issues,
  };
}
