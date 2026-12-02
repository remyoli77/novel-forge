/**
 * 外观：主题切换 + 自定义背景图。
 * 全部存 localStorage，不写项目数据；换主题不影响任何作品内容。
 */

const THEME_KEY = 'minglu.theme';
const BG_KEY = 'minglu.bg';          // dataURL
const BG_DIM_KEY = 'minglu.bgDim';   // '1' | '0'
const BG_SIZE_KEY = 'minglu.bgSize'; // 'cover' | 'contain'

export const THEMES = [
  {
    id: 'paper', name: '纸墨', desc: '暖白宣纸 · 朱砂', group: '经典',
    swatch: ['#f6f3ec', '#fffdf8', '#b0442c'],
  },
  {
    id: 'ink', name: '夜墨', desc: '深夜 · 赭石', group: '经典',
    swatch: ['#17181c', '#1f2127', '#c9613f'],
  },
  {
    id: 'bamboo', name: '青竹', desc: '竹青 · 素雅', group: '古风',
    swatch: ['#f1f4ef', '#fbfdf8', '#4a7c59'],
  },
  {
    id: 'celadon', name: '天青', desc: '宋瓷 · 雨过天青', group: '古风',
    swatch: ['#eef2f3', '#fafcfd', '#3f6f82'],
  },
  {
    id: 'vermilion', name: '朱砂', desc: '仿古绢本 · 朱红', group: '古风',
    swatch: ['#f3e8dd', '#fdf6ee', '#a63b28'],
  },
  {
    id: 'moon', name: '月白', desc: '月夜 · 黛蓝', group: '古风',
    swatch: ['#eef0f5', '#fbfcfe', '#4a5580'],
  },
];

const DEFAULT_THEME = 'paper';

function safeGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
function safeSet(key, value) {
  try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch {}
}

export function currentTheme() {
  const id = safeGet(THEME_KEY);
  return THEMES.some((t) => t.id === id) ? id : DEFAULT_THEME;
}

export function applyTheme(id) {
  const theme = THEMES.some((t) => t.id === id) ? id : DEFAULT_THEME;
  document.documentElement.dataset.theme = theme;
  safeSet(THEME_KEY, theme);
  return theme;
}

export function bgSettings() {
  return {
    image: safeGet(BG_KEY) || '',
    dim: safeGet(BG_DIM_KEY) !== '0',
    size: safeGet(BG_SIZE_KEY) === 'contain' ? 'contain' : 'cover',
  };
}

export function applyBackground(patch = {}) {
  const cur = bgSettings();
  const next = { ...cur, ...patch };
  safeSet(BG_KEY, next.image || null);
  safeSet(BG_DIM_KEY, next.dim ? '1' : '0');
  safeSet(BG_SIZE_KEY, next.size === 'contain' ? 'contain' : 'cover');

  const body = document.body;
  if (next.image) {
    body.classList.add('has-bg');
    body.classList.toggle('bg-dim', !!next.dim);
    body.style.setProperty('--custom-bg', `url("${next.image}")`);
    body.style.backgroundSize = next.size;
  } else {
    body.classList.remove('has-bg', 'bg-dim');
    body.style.removeProperty('--custom-bg');
    body.style.removeProperty('background-size');
  }
  return next;
}

/** 把用户选的图片压到合适尺寸再存 localStorage，避免爆配额 */
export function readImageFile(file, { maxWidth = 2400, quality = 0.82 } = {}) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('没有选择文件'));
    if (!/^image\//.test(file.type)) return reject(new Error('请选择图片文件（JPG/PNG/WebP）'));
    if (file.size > 20 * 1024 * 1024) return reject(new Error('图片过大（上限 20MB）'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片无法解析'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(1, img.width));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        let data;
        try { data = canvas.toDataURL('image/jpeg', quality); }
        catch { return reject(new Error('图片转换失败')); }
        // localStorage 通常 5MB；超 3.2MB 就降质再压一次
        if (data.length > 3.2 * 1024 * 1024) {
          data = canvas.toDataURL('image/jpeg', 0.6);
        }
        if (data.length > 4.2 * 1024 * 1024) {
          return reject(new Error('图片压缩后仍过大，请换一张更小的'));
        }
        resolve(data);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function initAppearance() {
  applyTheme(currentTheme());
  applyBackground();
}
