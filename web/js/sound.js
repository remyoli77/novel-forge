/**
 * 轻量提示音：Web Audio 合成，不依赖音频文件。
 * 四种主音色：error（错误）、chapter（单章完成）、complete（全部完成）、paused/cancelled。
 */
const STORAGE_KEY = 'novel-forge-sound';

let enabled = (() => {
  try { return localStorage.getItem(STORAGE_KEY) !== 'off'; } catch { return true; }
})();
let ctx = null;
let lastAt = 0;
const lastByKind = new Map();

function ensureCtx() {
  if (!enabled) return null;
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

export function isEnabled() { return enabled; }

export function setEnabled(v) {
  enabled = !!v;
  try { localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off'); } catch {}
  if (enabled) unlock();
  return enabled;
}

export function toggle() { return setEnabled(!enabled); }

/** 必须在用户手势里调用一次，浏览器才允许后续自动播放 */
export function unlock() {
  const c = ensureCtx();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

function tone(c, { freq, at = 0, dur = 0.16, type = 'sine', gain = 0.045, endFreq = null }) {
  const t0 = c.currentTime + at;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function playKind(kind) {
  const c = ensureCtx();
  if (!c) return;
  if (c.state === 'suspended') {
    c.resume().then(() => playKind(kind)).catch(() => {});
    return;
  }
  const now = Date.now();
  const last = lastByKind.get(kind) || 0;
  // 同一类提示音 700ms 内不重复，避免 toast + job 双触发
  if (now - last < 700) return;
  if (now - lastAt < 120) return;
  lastByKind.set(kind, now);
  lastAt = now;

  if (kind === 'error') {
    tone(c, { freq: 220, dur: 0.18, type: 'triangle', gain: 0.055, endFreq: 180 });
    tone(c, { freq: 180, at: 0.20, dur: 0.22, type: 'triangle', gain: 0.05, endFreq: 140 });
  } else if (kind === 'chapter') {
    tone(c, { freq: 523.25, dur: 0.15, gain: 0.045 });
    tone(c, { freq: 659.25, at: 0.16, dur: 0.20, gain: 0.045 });
  } else if (kind === 'complete') {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      tone(c, { freq: f, at: i * 0.13, dur: 0.24, gain: 0.042 });
    });
  } else if (kind === 'paused') {
    tone(c, { freq: 440, dur: 0.22, type: 'triangle', gain: 0.05, endFreq: 330 });
  } else if (kind === 'cancelled') {
    tone(c, { freq: 330, dur: 0.18, type: 'triangle', gain: 0.045, endFreq: 220 });
    tone(c, { freq: 220, at: 0.20, dur: 0.20, type: 'triangle', gain: 0.04 });
  } else if (kind === 'warning') {
    tone(c, { freq: 440, dur: 0.12, type: 'square', gain: 0.035 });
    tone(c, { freq: 440, at: 0.18, dur: 0.12, type: 'square', gain: 0.035 });
  } else if (kind === 'success') {
    tone(c, { freq: 660, dur: 0.14, gain: 0.04 });
    tone(c, { freq: 880, at: 0.15, dur: 0.18, gain: 0.04 });
  } else if (kind === 'info') {
    tone(c, { freq: 880, dur: 0.14, gain: 0.035 });
  }
}

export function play(kind) {
  if (!enabled) return;
  try { playKind(kind); } catch {}
}

/** 任务终态：失败/暂停/取消/完成使用不同音色 */
export function jobEvent(job) {
  if (!job) return;
  if (job.status === 'failed') return play('error');
  if (job.status === 'paused') return play('paused');
  if (job.status === 'cancelled') return play('cancelled');
  if (job.status === 'done') {
    if (job.type === 'chapter') return; // 单章完成由 write step 触发，避免双响
    if (['batch-write', 'bootstrap', 'outline-batch', 'import'].includes(job.type)) return play('complete');
    return play('success');
  }
}

/** 步骤完成：单章正文写完 → chapter 提示音 */
export function stepEvent(step) {
  if (step?.id === 'write') return play('chapter');
  if (step?.id === 'continue') return play('success');
}

// 首次点击/按键时解锁音频；不必等用户点开关
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => { if (enabled) unlock(); }, { once: true });
  window.addEventListener('keydown', () => { if (enabled) unlock(); }, { once: true });
}
