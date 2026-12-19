/**
 * 存量作品导入：把 .txt/.md 正文切成章节，构造项目与记忆。
 * 目标是"一键导入、自动建记忆"，尽量少让用户做选择。
 */
import { countWords, nowISO, uid, sentences } from './util.mjs';

const CJK_NUM = '零一二三四五六七八九十百千万两';
const CH_RE = new RegExp(`^\\s*第\\s*[0-9${CJK_NUM}]+\\s*[章节回卷部篇集]\\s*(?:[：:、.．\\-—]\\s*)?(.*)$`);
const EN_RE = /^\s*(?:chapter|chap\.?)\s+(\d{1,4})\s*(?:[：:.\-—]\s*)?(.*)$/i;

export function normalizeText(raw = '') {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

/** 返回 {chapters:[{n,title,text}], detected:'heading'|'chunk', totalChars} */
export function splitChapters(raw, { fallbackTitle = '正文', chunkSize = 3000 } = {}) {
  const text = normalizeText(raw);
  if (!text) return { chapters: [], detected: 'empty', totalChars: 0 };

  const lines = text.split('\n');
  const marks = [];
  lines.forEach((line, idx) => {
    const t = line.trim();
    if (!t || t.length > 60) return;
    const cm = t.match(CH_RE);
    const em = cm ? null : t.match(EN_RE);
    const m = cm || em;
    if (m) {
      const rest = (cm ? m[1] : m[2]) || '';
      marks.push({ idx, title: (rest.trim() || t).slice(0, 40) });
    }
  });

  if (marks.length >= 1) {
    const chapters = [];
    if (marks[0].idx > 0) {
      const preface = lines.slice(0, marks[0].idx).join('\n').trim();
      if (countWords(preface) > 120) chapters.push({ title: '序', text: preface });
    }
    for (let i = 0; i < marks.length; i++) {
      const start = marks[i].idx + 1;
      const end = i + 1 < marks.length ? marks[i + 1].idx : lines.length;
      const body = lines.slice(start, end).join('\n').trim();
      if (!body && i === marks.length - 1) continue;
      chapters.push({ title: marks[i].title.replace(/\s+/g, ' '), text: body });
    }
    if (chapters.length) {
      return {
        chapters: chapters.map((c, i) => ({ ...c, n: i + 1 })),
        detected: 'heading',
        totalChars: text.length,
      };
    }
  }

  // 无标题：优先按空行分段；若文本只有单换行导致整本挤成一段且超长，则回退按单换行切分
  let paras = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (paras.length === 1 && paras[0].length > chunkSize * 1.5 && paras[0].includes('\n')) {
    paras = text.split('\n').map((p) => p.trim()).filter(Boolean);
  }
  const chapters = [];
  let buf = [];
  let len = 0;
  for (const p of paras) {
    buf.push(p);
    len += p.length;
    if (len >= chunkSize) {
      chapters.push(buf.join('\n\n'));
      buf = [];
      len = 0;
    }
  }
  if (buf.length) chapters.push(buf.join('\n\n'));
  return {
    chapters: chapters.map((body, i) => ({ n: i + 1, title: `${fallbackTitle} ${i + 1}`, text: body })),
    detected: 'chunk',
    totalChars: text.length,
  };
}

export function guessTitle({ filename = '', chapters = [], raw = '' }) {
  const base = filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  if (base && !/^(chapter|正文|全文|未命名|document|新建)/i.test(base)) return base;
  const first = chapters[0]?.title || '';
  if (first && !/^第.章/.test(first)) return first;
  const firstLine = normalizeText(raw).split('\n').find((l) => l.trim());
  return (firstLine || '导入作品').slice(0, 24);
}

export function guessPremise(chapters = []) {
  const first = (chapters[0]?.text || '').replace(/\s+/g, '');
  const s = sentences(first)[0] || first.slice(0, 60);
  return s.slice(0, 80);
}

/** 把抽取到的人物合并进记忆，保留已有卡片 */
export function mergeCharacters(memory, characters = []) {
  const mem = JSON.parse(JSON.stringify(memory));
  mem.characters = mem.characters || [];
  for (const c of characters) {
    if (!c?.name) continue;
    const exist = mem.characters.find((x) => x.name === c.name);
    if (exist) {
      exist.role = exist.role || c.role || '角色';
      exist.desire = exist.desire || c.desire || '';
      exist.flaw = exist.flaw || c.flaw || '';
      exist.voice = exist.voice || c.voice || '';
      exist.traits = [...new Set([...(exist.traits || []), ...(c.traits || [])])];
    } else {
      mem.characters.push({
        id: uid('ch'), name: c.name, role: c.role || '角色',
        desire: c.desire || '', flaw: c.flaw || '', voice: c.voice || '',
        traits: c.traits || [], relationships: [], state: {}, anchors: [],
      });
    }
  }
  return mem;
}

/** 从文本里猜人物名（mock / 无模型时的兜底） */
export function guessNames(text = '', limit = 6) {
  const counts = new Map();
  const re = /(?:^|[。！？…\n“”"』」\s])([\u4e00-\u9fa5]{2,3})(?=说|问|道|笑|低声|抬头|点头|摇头|看|走|站)/g;
  let m;
  while ((m = re.exec(text))) counts.set(m[1], (counts.get(m[1]) || 0) + 1);
  const stop = new Set(['有人', '那人', '这人', '对方', '自己', '大家', '众人', '什么', '怎么', '忽然', '于是', '然后', '接着', '片刻', '半晌']);
  return [...counts.entries()]
    .filter(([n, c]) => c >= 3 && !stop.has(n) && !/^[他她它我你]/.test(n))
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name]) => name);
}

export function buildImportedProjectFields({ title, premise, genre, styles, pov, platform, chapterCount, filename }) {
  return {
    title: title || '导入作品',
    premise: premise || '',
    genre: genre || 'xuanhuan',
    styles: styles || ['cold'],
    pov: pov || 'third-limited',
    platform: platform || 'general',
    lengthPlan: { targetChapters: chapterCount, wordsPerChapter: 2600, volumes: 1 },
    source: 'imported',
    note: filename ? `从 ${filename} 导入` : '存量作品导入',
  };
}
