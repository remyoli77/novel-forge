/**
 * 市场扫榜：手动导入榜单文本 → 结构化条目 → 可作选型/题材参考。
 * 不抓取任何平台页面；用户自己复制榜单（书名、作者、简介、标签）粘进来。
 */

const PLATFORM_HINTS = [
  { re: /番茄|fanqie/i, id: 'fanqie' },
  { re: /起点|阅文|qidian/i, id: 'qidian' },
  { re: /七猫|qimao/i, id: 'qimao' },
  { re: /晋江|jiangjin/i, id: 'jiangjin' },
  { re: /知乎|盐选|zhihu/i, id: 'zhihu' },
];

const GENRE_HINTS = [
  { re: /悬疑|推理|刑侦|诡计|探案/, id: 'mystery' },
  { re: /无限流|副本|规则怪谈/, id: 'infinite' },
  { re: /克苏鲁|怪谈|灵异|恐怖/, id: 'cthulhu' },
  { re: /宫斗|宅斗|权谋|后宫/, id: 'palace' },
  { re: /玄幻|异世|斗气|大陆/, id: 'xuanhuan' },
  { re: /仙侠|修仙|修真|飞升/, id: 'xianxia' },
  { re: /种田|田园|基建|经营/, id: 'farming' },
  { re: /科幻|星际|机甲|末世|废土/, id: 'scifi' },
  { re: /言情|甜宠|虐恋|婚恋/, id: 'romance' },
  { re: /穿越|朝堂|历史|古代|王朝/, id: 'history' },
  { re: /都市|职场|神豪|娱乐|校园/, id: 'urban' },
];

/** 榜单标题行：含"榜/排行/热销/月票"且没有分隔结构 */
const HEADER_RE = /^[^\n]{0,30}(榜|排行|热销|新书|月票|畅销|完本)[^\n]{0,20}$/;

const NUM_RE = /(\d+(?:\.\d+)?)\s*(万|亿|w|W|k|K)?/;

function parseNumber(text) {
  const m = String(text).match(NUM_RE);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = (m[2] || '').toLowerCase();
  if (unit === '亿') return n * 100000000;
  if (unit === '万' || unit === 'w') return n * 10000;
  if (unit === 'k') return n * 1000;
  return n;
}

/** 从一行里抽出"书名 + 可选指标"；支持《书名》、序号前缀、Tab/|/逗号分隔 */
function parseLooseLine(line) {
  let s = String(line).replace(/\u3000/g, ' ').trim();
  if (!s) return null;
  // 去掉排名序号：1. / 1、/ #1 / 01 
  s = s.replace(/^\s*(?:#|no\.?|第)?\s*\d{1,3}\s*[.、)．]\s*/i, '');
  s = s.replace(/^\s*\d{1,3}\s*[|｜\t]\s*/, '');
  const cols = s.split(/[|｜\t]+/).map((x) => x.trim()).filter(Boolean);
  let title = '';
  let rest = cols.slice(1).join(' ');
  const bracketed = s.match(/《([^》]{1,30})》/);
  if (bracketed) {
    title = bracketed[1];
    rest = s.replace(bracketed[0], ' ').trim();
  } else if (cols.length >= 2) {
    title = cols[0].replace(/《|》/g, '').trim();
  } else {
    // 单行：取第一个逗号/空格前的内容作为书名
    const cut = s.split(/[,，:：\s]+/).filter(Boolean);
    title = cut[0] || '';
    rest = cut.slice(1).join(' ');
  }
  title = title.replace(/[《》]/g, '').trim();
  if (!title || title.length > 30) return null;
  return { title, rest: rest || '' };
}

/**
 * 解析榜单文本
 * @returns {{ items: object[], platform: string, warnings: string[] }}
 */
export function parseRanking(text = '', { platformHint = '' } = {}) {
  const lines = String(text).split(/\r?\n/);
  const items = [];
  const warnings = [];
  let platform = '';
  const head = lines.slice(0, 5).join(' ');
  for (const h of PLATFORM_HINTS) {
    if (h.re.test(platformHint) || h.re.test(head)) { platform = h.id; break; }
  }

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.length < 2) continue;
    if (/^(书名|排名|榜单|序号|作品|作者|简介|标签|字数|收藏)/.test(line) && line.length < 20) continue;
    // 榜单标题行（"番茄小说 男频热榜"）不是条目
    if (HEADER_RE.test(line) && !/[|｜\t]/.test(line) && !/《/.test(line)) continue;
    const parsed = parseLooseLine(line);
    if (!parsed) continue;
    if (items.some((x) => x.title === parsed.title)) continue;

    const body = `${parsed.title} ${parsed.rest}`;
    let genre = '';
    for (const g of GENRE_HINTS) {
      if (g.re.test(body)) { genre = g.id; break; }
    }
    const nums = [...parsed.rest.matchAll(new RegExp(NUM_RE.source, 'g'))].map((m) => parseNumber(m[0])).filter((n) => n != null);
    const words = nums.find((n) => n >= 10000) || null;
    const score = nums.find((n) => n > 0 && n < 10) || null;

    items.push({
      title: parsed.title,
      note: parsed.rest.slice(0, 120),
      genre,
      words,
      score,
      tags: (parsed.rest.match(/[【\[]([^】\]]{1,20})[】\]]/g) || []).map((x) => x.replace(/[【\[\]]/g, '')).slice(0, 4),
    });
    if (items.length >= 200) { warnings.push('单次最多解析 200 条'); break; }
  }
  if (!items.length) warnings.push('没有识别到条目：请每行一条，格式如「书名 | 标签 | 字数 | 成绩」或《书名》简介');
  return { items, platform, warnings };
}

/** 汇总：题材分布、字数中位数、高频标签，作为选型参考 */
export function summarizeRanking(items = []) {
  const byGenre = new Map();
  const tagCount = new Map();
  const words = [];
  for (const it of items) {
    if (it.genre) byGenre.set(it.genre, (byGenre.get(it.genre) || 0) + 1);
    for (const t of it.tags || []) tagCount.set(t, (tagCount.get(t) || 0) + 1);
    if (it.words) words.push(it.words);
  }
  words.sort((a, b) => a - b);
  const median = words.length
    ? (words.length % 2 ? words[(words.length - 1) / 2] : Math.round((words[words.length / 2 - 1] + words[words.length / 2]) / 2))
    : null;
  return {
    total: items.length,
    byGenre: [...byGenre.entries()].sort((a, b) => b[1] - a[1]).map(([id, count]) => ({ id, count })),
    topTags: [...tagCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([tag, count]) => ({ tag, count })),
    medianWords: median,
    withGenre: [...byGenre.values()].reduce((a, b) => a + b, 0),
  };
}
