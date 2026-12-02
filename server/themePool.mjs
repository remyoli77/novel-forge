/**
 * 全局主题池：素材库灵感卡 → 主题种子的确定性合成。
 * 只提炼"模式"，不复制参考原文；产物带来源标注，可整批删除。
 */
import { addThemePoolItems } from './store.mjs';

const clamp = (s, max = 18) => {
  const text = String(s || '').replace(/\s+/g, '').trim();
  return text.slice(0, max);
};

const firstClause = (text, max = 18) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
    .replace(/[。！？.!?；;]/g, '；');
  const clause = clean.split(/[；;，,]/)[0].trim();
  return clause.replace(/[。！？.!?]$/, '');
};

const SEED_TYPES = new Set(['hook', 'viewpoint', 'meme', 'structure']);

/** 灵感卡池 → 主题种子（确定性模板，不调模型） */
export function synthesizeThemeSeeds(project, { refTitle = '', limit = 12 } = {}) {
  const cards = (project?.craftCards || []).filter((c) => {
    if (!SEED_TYPES.has(c.type)) return false;
    if (refTitle && c.sourceTitle !== refTitle) return false;
    return true;
  });

  const hooks = cards.filter((c) => c.type === 'hook' && firstClause(c.summary, 24).length >= 6);
  const views = cards.filter((c) => c.type === 'viewpoint' && firstClause(c.summary, 24).length >= 6);
  const memes = cards.filter((c) => c.type === 'meme' && firstClause(c.summary, 24).length >= 6);
  const structs = cards.filter((c) => c.type === 'structure' && firstClause(c.title, 12).length >= 2);

  const items = [];
  const usedKey = new Set();
  const push = (item) => {
    const key = item.theme;
    if (!key || usedKey.has(key)) return;
    usedKey.add(key);
    items.push(item);
  };

  // hook × viewpoint：开场钩子 × 可争论观点
  let vi = 0;
  for (const h of hooks) {
    const v = views[vi % Math.max(1, views.length)];
    vi++;
    const hookText = firstClause(h.summary, 18);
    if (v) {
      const idea = firstClause(v.summary, 20);
      push({
        theme: `如果${hookText}，"${idea}"还成立吗？`,
        title: clamp(h.title, 8) || '素材种子',
        premise: `提炼自《${h.sourceTitle || '素材库'}》：开场用「${hookText}」，核心观点是「${idea}」。`,
        tags: [...new Set([...(h.tags || []), ...(v.tags || []), '素材'])].slice(0, 4),
        genre: '',
        platforms: [],
        source: refTitle ? 'import' : 'materials',
        refTitle: h.sourceTitle || refTitle || '',
      });
    } else {
      push({
        theme: `${hookText}的开场，读者凭什么关心后面的人？`,
        title: clamp(h.title, 8) || '素材种子',
        premise: `提炼自《${h.sourceTitle || '素材库'}》的爆点切入：${firstClause(h.summary, 26)}。`,
        tags: [...new Set([...(h.tags || []), '素材'])].slice(0, 4),
        genre: '',
        platforms: [],
        source: refTitle ? 'import' : 'materials',
        refTitle: h.sourceTitle || refTitle || '',
      });
    }
  }

  // viewpoint 单卡：观点 → 代价追问
  for (const v of views.slice(0, Math.max(0, limit - items.length))) {
    const idea = firstClause(v.summary, 20);
    push({
      theme: `"${idea}"是对的——那谁在为它付代价？`,
      title: clamp(v.title, 8) || '素材种子',
      premise: `提炼自《${v.sourceTitle || '素材库'}》的观点片段：${firstClause(v.summary, 26)}。`,
      tags: [...new Set([...(v.tags || []), '素材'])].slice(0, 4),
      genre: '',
      platforms: [],
      source: refTitle ? 'import' : 'materials',
      refTitle: v.sourceTitle || refTitle || '',
    });
  }

  // structure × meme：结构规则 × 用梗时机
  if (structs.length && memes.length && items.length < limit) {
    for (const s of structs) {
      const m = memes[structs.indexOf(s) % memes.length];
      const pattern = firstClause(s.title, 12);
      const timing = firstClause(m.summary, 16);
      if (!pattern || !timing) continue;
      push({
        theme: `按"${pattern}"推进的故事，在${timing}时最容易露馅，怎么藏？`,
        title: clamp(pattern, 8) || '素材种子',
        premise: `提炼自《${s.sourceTitle || '素材库'}》：结构是「${pattern}」，用梗时机是「${timing}」。`,
        tags: ['素材', '结构'],
        genre: '',
        platforms: [],
        source: refTitle ? 'import' : 'materials',
        refTitle: s.sourceTitle || refTitle || '',
      });
      if (items.length >= limit) break;
    }
  }

  if (refTitle) for (const it of items) { it.source = 'import'; it.refTitle = refTitle; }
  const r = addThemePoolItems(items.slice(0, Math.max(1, limit)));
  return { ...r, seeds: items.length };
}
