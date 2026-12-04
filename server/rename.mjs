/**
 * 角色改名级联：圣经里改主角/配角名字后，把旧名同步到
 * 圣经文本、设定库、分卷、章节大纲、已写正文、摘要与评估用例。
 * 正文改动会生成新版本，可回滚。
 */
import { getChapter, saveChapter, getMemory, saveMemory, getEvals, saveEvals } from './store.mjs';
import { countWords, nowISO } from './util.mjs';
import { runChecks } from './checks.mjs';

export function buildRenameMap(oldBible, newBible) {
  const map = new Map();
  // 只用"真正的角色名"判断旧名是否仍存在；castNames 是缓存，可能是旧值
  const newNames = new Set([
    newBible?.protagonist?.name,
    ...(newBible?.cast || []).map((c) => c.name),
  ].filter(Boolean));

  const add = (from, to) => {
    if (!from || !to || from === to) return;
    if (newNames.has(from)) return; // 旧名仍存在：属于换位而不是改名
    map.set(from, to);
  };

  add(oldBible?.protagonist?.name, newBible?.protagonist?.name);
  const oldCast = oldBible?.cast || [];
  const newCast = newBible?.cast || [];
  for (let i = 0; i < Math.max(oldCast.length, newCast.length); i++) {
    add(oldCast[i]?.name, newCast[i]?.name);
  }
  const oldNames = oldBible?.castNames || [];
  const newNameList = newBible?.castNames || [];
  for (let i = 0; i < Math.max(oldNames.length, newNameList.length); i++) {
    add(oldNames[i], newNameList[i]);
  }
  return map;
}

export function renameString(text, map) {
  if (!text || typeof text !== 'string' || !map.size) return text;
  let out = text;
  const entries = [...map.entries()].sort((a, b) => b[0].length - a[0].length);
  const tokens = [];
  entries.forEach(([from, to], i) => {
    const token = `\u0000R${i}\u0000`;
    tokens.push([token, to]);
    out = out.split(from).join(token);
  });
  for (const [token, to] of tokens) out = out.split(token).join(to);
  return out;
}

export function deepRename(value, map) {
  if (!map.size) return value;
  if (typeof value === 'string') return renameString(value, map);
  if (Array.isArray(value)) return value.map((v) => deepRename(v, map));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = deepRename(v, map);
    return out;
  }
  return value;
}

export function applyCharacterRename(project, map) {
  if (!map || !map.size) return null;
  const pairs = [...map.entries()].map(([from, to]) => ({ from, to }));
  const note = `角色改名：${pairs.map((p) => `${p.from}→${p.to}`).join('、')}`;

  project.bible = deepRename(project.bible, map);
  project.premise = renameString(project.premise || '', map);
  project.volumes = deepRename(project.volumes || [], map);
  project.materialTags = deepRename(project.materialTags || [], map);

  const memory = deepRename(getMemory(project.id), map);
  saveMemory(project.id, memory);

  let chaptersTouched = 0;
  let textsTouched = 0;
  let wordsDelta = 0;

  for (const meta of project.chapters || []) {
    const chapter = getChapter(project.id, meta.n);
    if (!chapter) continue;
    const beforeWords = Number(chapter.wordCount || 0);
    let touched = false;
    let textChanged = false;

    const newTitle = renameString(chapter.title || '', map);
    if (newTitle !== chapter.title) { chapter.title = newTitle; touched = true; }

    if (chapter.outline) {
      const next = deepRename(chapter.outline, map);
      if (JSON.stringify(next) !== JSON.stringify(chapter.outline)) { chapter.outline = next; touched = true; }
    }

    if (chapter.review) {
      const next = deepRename(chapter.review, map);
      if (JSON.stringify(next) !== JSON.stringify(chapter.review)) { chapter.review = next; touched = true; }
    }

    const nextText = renameString(chapter.text || '', map);
    if (nextText !== chapter.text) {
      chapter.text = nextText;
      textChanged = true;
      touched = true;
      chapter.versions = chapter.versions || [];
      const v = chapter.versions.length + 1;
      chapter.versions.push({
        v, at: nowISO(), source: 'rename', note,
        text: chapter.text, words: countWords(chapter.text),
      });
      chapter.currentVersion = v;
      const check = runChecks({ project, chapter, text: chapter.text, memory });
      chapter.flags = check.flags;
      chapter.metrics = check.metrics;
    }

    if (touched) {
      saveChapter(project.id, chapter);
      chaptersTouched++;
      if (textChanged) {
        textsTouched++;
        wordsDelta += countWords(chapter.text) - beforeWords;
      }
    }

    if (meta.title) meta.title = renameString(meta.title, map);
    if (meta.purpose) meta.purpose = renameString(meta.purpose, map);
    if (meta.fingerprint) meta.fingerprint = meta.fingerprint.map((f) => renameString(f, map));
    meta.wordCount = chapter.wordCount;
  }

  try {
    const evals = getEvals(project.id);
    let dirty = false;
    for (const c of evals.cases || []) {
      const nextText = renameString(c.text || '', map);
      if (nextText !== c.text) { c.text = nextText; dirty = true; }
      if (c.outline) { c.outline = deepRename(c.outline, map); dirty = true; }
      if (c.bible) { c.bible = deepRename(c.bible, map); dirty = true; }
      if (c.label) c.label = renameString(c.label, map);
    }
    if (dirty) saveEvals(project.id, evals);
  } catch {}

  return {
    changed: true,
    pairs,
    chaptersTouched,
    textsTouched,
    wordsDelta,
    note,
  };
}
