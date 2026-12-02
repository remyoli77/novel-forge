/**
 * 链条体检：检测「设定 → 圣经 → 分卷 → 大纲 → 正文 → 记忆」每一环是否过期。
 *
 * 设计原则：
 * - 只读，绝不自动改任何内容；
 * - 只做 hash 字符串比较，不解析正文（500 章也不卡）；
 * - 每道关卡都能回答三个问题：断了吗、影响哪些、从哪开始修。
 */
import { shortHash, sha256 } from './util.mjs';

/** 章节大纲指纹：只取影响正文的字段，避免无关字段变动误判 */
export function outlineFingerprint(outline) {
  if (!outline || typeof outline !== 'object') return '';
  const pick = {
    title: outline.title || '',
    purpose: outline.purpose || '',
    cast: outline.cast || [],
    mustInclude: outline.mustInclude || [],
    mustAvoid: outline.mustAvoid || [],
    mustRegex: outline.mustRegex || [],
    targetWords: outline.targetWords || 0,
    themeMove: outline.themeMove || null,
    ruleOps: outline.ruleOps || [],
    stateDelta: outline.stateDelta || [],
    beats: (outline.beats || []).map((b) => ({
      pov: b.pov, place: b.place, time: b.time, goal: b.goal,
      obstacle: b.obstacle, turn: b.turn, exit_hook: b.exit_hook,
      valueBefore: b.valueBefore, valueAfter: b.valueAfter,
    })),
  };
  return shortHash(JSON.stringify(pick));
}

/** 卷指纹：卷目标/阶梯/关键事件变了，该卷下的大纲应复核 */
export function volumeFingerprint(volume) {
  if (!volume) return '';
  return shortHash(JSON.stringify({
    title: volume.title || '',
    goal: volume.goal || '',
    ladder: volume.ladder || [],
    keyEvents: volume.keyEvents || [],
    endHook: volume.endHook || '',
    themeStage: volume.themeStage || '',
    fromChapter: volume.fromChapter,
    toChapter: volume.toChapter,
  }));
}

export function bibleFingerprint(bible) {
  if (!bible) return '';
  return shortHash(JSON.stringify(bible));
}

const LEVEL_LABEL = {
  settings: '一句话设定 / 题材 / 文风 / 视角',
  bible: '全书圣经',
  volumes: '分卷规划',
  outlines: '章节大纲',
  text: '正文',
  memory: '记忆与审校',
};

const FIX_TARGET = {
  settings: { view: 'concept', label: '去构思页改设定' },
  bible: { view: 'concept', label: '去构思页重建圣经' },
  volumes: { view: 'outline', label: '去大纲页重排分卷' },
  outlines: { view: 'outline', label: '去大纲页重生成大纲' },
  text: { view: 'write', label: '去写作页重写正文' },
  memory: { view: 'write', label: '去写作页重新定稿' },
};

/**
 * 体检整条链。
 * @param {object} project 项目
 * @param {object} memory 记忆
 * @param {Array} chapters 章节数据（含 text/outline/status/hashes），调用方按需传入
 * @param {object} opts { settingsFingerprint 当前设定指纹 }
 */
export function auditChain(project, memory, chapters, { currentSettingsHash } = {}) {
  const breaks = [];
  const push = (level, detail, counts = {}, extra = {}) => {
    breaks.push({
      level,
      levelLabel: LEVEL_LABEL[level],
      detail,
      counts,
      fix: FIX_TARGET[level],
      ...extra,
    });
  };

  // ① 设定 → 圣经
  const settingsChanged = project?.bible
    && currentSettingsHash
    && project.bibleSourceHash
    && project.bibleSourceHash !== currentSettingsHash;
  if (settingsChanged) {
    push('bible', '设定（题材/文风/视角/平台等）已修改，但圣经仍是旧版；下游大纲会沿用旧设定', {
      volumes: (project.volumes || []).length,
      outlines: (project.chapters || []).filter((c) => c.hasOutline).length,
    });
  }

  // ② 圣经 → 分卷
  const bibleHash = project?.bibleHash || bibleFingerprint(project?.bible);
  const volumesStale = !!(project?.volumes?.length && bibleHash && project.volumesBibleHash && project.volumesBibleHash !== bibleHash);
  if (volumesStale) {
    push('volumes', '圣经已更新，分卷规划基于旧圣经；卷目标/关键事件可能与新设定不符', {
      volumes: (project.volumes || []).length,
      outlines: (project.chapters || []).filter((c) => c.hasOutline).length,
    });
  }

  // ③ 分卷 → 大纲（该卷的 volHash 与当前卷指纹不一致）
  const volByN = new Map((project?.volumes || []).map((v) => [v.n, v]));
  const volFpCache = new Map();
  const volFp = (n) => {
    if (!volFpCache.has(n)) volFpCache.set(n, volumeFingerprint(volByN.get(n)));
    return volFpCache.get(n);
  };
  const outlinesStaleVol = [];
  for (const ch of chapters || []) {
    const o = ch.outline;
    if (!o || !ch.hasOutline) continue;
    const vn = ch.volumeN || (project?.volumes || []).find((v) => ch.n >= v.fromChapter && ch.n <= v.toChapter)?.n;
    if (!vn || !volByN.has(vn)) continue;
    const stored = o.volHash;
    if (stored && stored !== volFp(vn)) outlinesStaleVol.push(ch.n);
  }
  if (outlinesStaleVol.length) {
    push('outlines', `分卷已改，${outlinesStaleVol.length} 章大纲仍基于旧卷目标`, {
      chapters: outlinesStaleVol,
      count: outlinesStaleVol.length,
    });
  }

  // ④ 大纲 → 正文（正文写完后大纲又改过）
  const outlinesStaleText = [];
  for (const ch of chapters || []) {
    if (!ch.wordCount || !ch.outline) continue;
    const stored = ch.outlineHashAtWrite;
    if (!stored) continue;
    const now = outlineFingerprint(ch.outline);
    if (stored !== now) outlinesStaleText.push(ch.n);
  }
  if (outlinesStaleText.length) {
    push('text', `${outlinesStaleText.length} 章的大纲在正文写完后被修改，正文可能没跟上`, {
      chapters: outlinesStaleText,
      count: outlinesStaleText.length,
    });
  }

  // ⑤ 正文 → 记忆/审校
  const memStale = [];
  const memByN = new Map();
  for (const s of memory?.summaries || []) memByN.set(Number(s.n), s);
  for (const ch of chapters || []) {
    if (!ch.text) continue;
    const sum = memByN.get(ch.n);
    if (sum?.textHash) {
      // 摘要里的 textHash 由 memory.mjs 用 sha256 写入，这里必须同算法，否则全量误报
      const now = sha256(ch.text);
      if (sum.textHash !== now) memStale.push(ch.n);
    }
  }
  if (memStale.length) {
    push('memory', `${memStale.length} 章正文改过但记忆/审校没重算`, {
      chapters: memStale,
      count: memStale.length,
    });
  }

  // 汇总：断在哪一环、下一步从哪开始
  const order = ['bible', 'volumes', 'outlines', 'text', 'memory'];
  const sorted = [...breaks].sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
  const first = sorted[0] || null;
  return {
    ok: sorted.length === 0,
    breaks: sorted,
    firstBreak: first,
    nextStep: first ? first.fix : null,
    summary: sorted.length
      ? `链条断了 ${sorted.length} 处，先从「${first.levelLabel}」开始修`
      : '链条完整',
  };
}
