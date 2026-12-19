/**
 * 墨炉 · 轻量交互特效层（零依赖、纯 GPU 合成、全主题自适应）
 * 1. 点击水墨涟漪（按钮 / 方向卡 / 题材卡 / 风格标签）
 * 2. 卡片温润纸面追光（单事件委托 + rAF 节流，无额外监听器开销）
 * 3. 完整尊重系统 prefers-reduced-motion
 */

const RIPPLE_SEL = '.btn, .dir-option, .genre-card, .appearance-swatch, .style-chip, .cb-step';
const SPOT_SEL = '.card, .hero, .stat, .direction-card, .char-card, .dir-option';

function reducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function spawnRipple(target, clientX, clientY) {
  if (!target || target.disabled || reducedMotion()) return;
  const rect = target.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const size = Math.max(rect.width, rect.height) * 1.45;
  const x = (clientX ? clientX - rect.left : rect.width / 2) - size / 2;
  const y = (clientY ? clientY - rect.top : rect.height / 2) - size / 2;

  const prevPos = getComputedStyle(target).position;
  if (prevPos === 'static') target.style.position = 'relative';

  const host = document.createElement('span');
  host.className = 'fx-ripple-host';
  const ring = document.createElement('span');
  ring.className = 'fx-ripple';
  ring.style.width = `${size}px`;
  ring.style.height = `${size}px`;
  ring.style.left = `${x}px`;
  ring.style.top = `${y}px`;
  host.appendChild(ring);
  target.appendChild(host);

  const cleanup = () => host.remove();
  ring.addEventListener('animationend', cleanup, { once: true });
  setTimeout(cleanup, 650);
}

export function initFx() {
  if (initFx._done) return;
  initFx._done = true;

  // 1) 点击水墨涟漪（事件委托，兼容动态重绘）
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || reducedMotion()) return;
    const target = e.target?.closest?.(RIPPLE_SEL);
    if (!target) return;
    spawnRipple(target, e.clientX, e.clientY);
  }, { passive: true });

  // 2) 卡片温润纸面追光（rAF 节流）
  let pending = null;
  let lastCard = null;
  document.addEventListener('pointermove', (e) => {
    if (reducedMotion()) return;
    const card = e.target?.closest?.(SPOT_SEL) || null;
    if (lastCard && lastCard !== card) {
      lastCard.classList.remove('fx-spot-on');
    }
    lastCard = card;
    if (!card) return;
    pending = { card, x: e.clientX, y: e.clientY };
    if (initFx._raf) return;
    initFx._raf = requestAnimationFrame(() => {
      initFx._raf = 0;
      if (!pending) return;
      const { card: el, x, y } = pending;
      pending = null;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--fx-x', `${Math.round(x - r.left)}px`);
      el.style.setProperty('--fx-y', `${Math.round(y - r.top)}px`);
      el.classList.add('fx-spot-on');
    });
  }, { passive: true });

  document.addEventListener('pointerleave', () => {
    if (lastCard) {
      lastCard.classList.remove('fx-spot-on');
      lastCard = null;
    }
  }, { passive: true });
}
