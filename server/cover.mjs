/**
 * 封面生成：纯本地 SVG 模板，不出网、不调模型。
 * 输出符合平台 3:4 竖版规格（1200×1600），可直接转 PNG 或提交。
 * 设计原则：留白 + 墨色 + 印章，与工作台气质一致；标题自动折行，避免压字。
 */

const PALETTES = {
  ink: { bg: '#f6f3ec', ink: '#1d1b18', accent: '#b0442c', soft: '#e8e2d6' },
  night: { bg: '#1b1c21', ink: '#f2eee6', accent: '#c9613f', soft: '#2b2d34' },
  paper: { bg: '#fbf7ee', ink: '#2f2a24', accent: '#3c5a66', soft: '#ece3d5' },
  rust: { bg: '#efe2d6', ink: '#2b1f19', accent: '#8f3b25', soft: '#ddc8b7' },
  jade: { bg: '#e9efe9', ink: '#1e2a24', accent: '#3e6b52', soft: '#d3e0d5' },
};

const GENRE_PALETTE = {
  xuanhuan: 'night', xianxia: 'paper', urban: 'ink', mystery: 'night',
  scifi: 'night', romance: 'rust', history: 'paper', infinite: 'night',
  cthulhu: 'night', farming: 'jade', palace: 'rust',
};

const GENRE_TAGLINE = {
  xuanhuan: '境界 · 逆命', xianxia: '问道 · 因果', urban: '欲望 · 反击',
  mystery: '线索 · 误导', scifi: '设定 · 代价', romance: '推拉 · 成长',
  history: '制度 · 人心', infinite: '副本 · 规则', cthulhu: '认知 · 崩塌',
  farming: '一砖一瓦', palace: '礼制 · 生存',
};

const esc = (s = '') => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** 按字数折行：中文标点不落行首 */
function wrapTitle(title = '', maxChars = 6, maxLines = 4) {
  const clean = String(title).replace(/[《》]/g, '').trim();
  const lines = [];
  const chars = [...clean];
  const noStart = '，。、；：？！）」』】…';
  let buf = '';
  for (const ch of chars) {
    if (buf.length >= maxChars && !noStart.includes(ch)) {
      lines.push(buf);
      buf = ch;
    } else {
      buf += ch;
    }
  }
  if (buf) lines.push(buf);
  return lines.slice(0, maxLines);
}

function authorLine(author = '') {
  return String(author || '').trim().slice(0, 12);
}

/**
 * @param {object} opts
 * @param {string} opts.title 书名
 * @param {string} opts.author 作者名（可空）
 * @param {string} opts.genre 题材 id
 * @param {string} opts.palette ink|night|paper|rust|jade
 * @param {string} opts.tagline 副标题/卖点
 * @param {number} opts.width 默认 1200
 * @param {number} opts.height 默认 1600
 */
export function buildCoverSvg(opts = {}) {
  const width = Number(opts.width) || 1200;
  const height = Number(opts.height) || 1600;
  const paletteId = PALETTES[opts.palette] ? opts.palette : (GENRE_PALETTE[opts.genre] || 'ink');
  const p = PALETTES[paletteId];
  const title = String(opts.title || '未命名长篇');
  const lines = wrapTitle(title, title.length <= 4 ? 4 : 6, 4);
  const author = authorLine(opts.author);
  const tagline = String(opts.tagline || GENRE_TAGLINE[opts.genre] || '').slice(0, 18);

  const pad = Math.round(width * 0.1);
  const maxTextWidth = width - pad * 2;
  const titleTop = Math.round(height * 0.26);
  const titleSize = lines.length >= 4 ? Math.round(width * 0.105) : lines.length === 3 ? Math.round(width * 0.12) : Math.round(width * 0.145);
  const lineGap = Math.round(titleSize * 1.34);

  // 印章：取书名首字，红底白字
  const sealChar = [...title.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '')][0] || '墨';
  const sealSize = Math.round(width * 0.105);
  const sealX = width - pad - sealSize;
  const sealY = height - pad - sealSize;

  const titleSvg = lines.map((line, i) =>
    `<text x="${pad}" y="${titleTop + i * lineGap}" fill="${p.ink}"
       font-family="'Noto Serif SC','Source Han Serif SC','Songti SC',serif"
       font-size="${titleSize}" font-weight="600" letter-spacing="${Math.round(titleSize * 0.03)}"
       textLength="${Math.min(maxTextWidth, Math.round([...line].length * titleSize * 1.04))}" lengthAdjust="spacingAndGlyphs">${esc(line)}</text>`
  ).join('\n');

  const taglineY = titleTop + lines.length * lineGap + Math.round(width * 0.03);
  const taglineSvg = tagline
    ? `<text x="${pad}" y="${taglineY}" fill="${p.accent}"
        font-family="'PingFang SC','Microsoft YaHei',sans-serif"
        font-size="${Math.round(width * 0.030)}" letter-spacing="${Math.round(width * 0.004)}">${esc(tagline)}</text>`
    : '';

  const authorSvg = author
    ? `<text x="${pad}" y="${height - pad}" fill="${p.ink}" opacity="0.78"
        font-family="'PingFang SC','Microsoft YaHei',sans-serif"
        font-size="${Math.round(width * 0.034)}" letter-spacing="${Math.round(width * 0.006)}">${esc(author)}</text>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <radialGradient id="glow" cx="18%" cy="6%" r="62%">
      <stop offset="0%" stop-color="${p.ink}" stop-opacity="0.08"/>
      <stop offset="100%" stop-color="${p.ink}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="${p.bg}"/>
  <rect width="${width}" height="${height}" fill="url(#glow)"/>
  <rect x="${pad}" y="${Math.round(height * 0.13)}" width="${Math.round(width * 0.11)}" height="3" fill="${p.accent}"/>
  ${titleSvg}
  ${taglineSvg}
  <rect x="${sealX}" y="${sealY}" width="${sealSize}" height="${sealSize}" rx="${Math.round(sealSize * 0.14)}" fill="${p.accent}"/>
  <text x="${sealX + sealSize / 2}" y="${sealY + sealSize * 0.70}" text-anchor="middle" fill="#fff8f2"
    font-family="'Noto Serif SC','Songti SC',serif" font-size="${Math.round(sealSize * 0.58)}" font-weight="600">${esc(sealChar)}</text>
  ${authorSvg}
</svg>`;
}

export const COVER_PALETTES = Object.keys(PALETTES);
