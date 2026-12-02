/**
 * 桌面通知：浏览器 Notification API。
 * 仅在有权限且用户开启时发送；与提示音相互独立。
 */
const KEY = 'novel-forge-notify';

let enabled = (() => {
  try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; }
})();

export function supported() { return typeof window !== 'undefined' && 'Notification' in window; }

export function permission() { return supported() ? Notification.permission : 'unsupported'; }

export function isEnabled() { return enabled; }

export function setEnabled(v) {
  enabled = !!v;
  try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch {}
  return enabled;
}

export function toggle() { return setEnabled(!enabled); }

export async function requestPermission() {
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try { return await Notification.requestPermission(); }
  catch { return 'denied'; }
}

function show(title, body, tag = 'novel-forge') {
  if (!enabled || !supported() || Notification.permission !== 'granted') return;
  try {
    const n = new Notification(title, { body, tag, silent: true });
    n.onclick = () => { try { window.focus(); n.close(); } catch {} };
    setTimeout(() => { try { n.close(); } catch {} }, 12000);
  } catch {}
}

export function jobEvent(job) {
  if (!job) return;
  if (job.status === 'done') show('墨炉 · 任务完成', job.title || '任务已完成', `job-${job.id}`);
  else if (job.status === 'failed') show('墨炉 · 任务失败', job.error || job.title || '任务失败', `job-${job.id}`);
  else if (job.status === 'paused') show('墨炉 · 任务暂停', job.error || `${job.title || '任务'}已暂停，进度已保存`, `job-${job.id}`);
  else if (job.status === 'cancelled') show('墨炉 · 任务取消', job.title || '任务已取消', `job-${job.id}`);
}

export function stepEvent(step) {
  if (!step) return;
  if (step.id === 'write' && step.status === 'done') {
    show('墨炉 · 本章写完', step.label || '正文已生成', `step-${step.id}-${step.label}`);
  }
}

export function autoResume(count) {
  if (count) show('墨炉 · 自动续跑', `检测到 ${count} 个未完成任务，已继续处理`, 'auto-resume');
}

export function test() {
  show('墨炉 · 桌面通知', '通知已开启，任务完成/失败/暂停时会在这里提醒。', 'notify-test');
}
