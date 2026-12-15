/**
 * 试用模式：不配置 API Key 也能看到一套完整的作品（圣经/分卷/大纲/正文/审校/记忆/作品库）。
 * 示例书是随包携带的静态项目包 demo/seed-bundle.json，载入时不调用任何模型接口；
 * 想继续写/让模型生成，需要自己的 API Key（设置里切真实接口）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importBundle, listProjects, getProject, saveProject } from './store.mjs';
import * as Library from './library.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BUNDLE_FILE = path.resolve(__dirname, '..', 'demo', 'seed-bundle.json');
export const TRIAL_SOURCE = 'trial-demo';

export function trialAvailable() {
  return fs.existsSync(BUNDLE_FILE);
}

export function findTrialProject() {
  for (const item of listProjects()) {
    const p = getProject(item.id);
    if (p?.source === TRIAL_SOURCE) return p;
  }
  return null;
}

export function trialStatus() {
  const p = findTrialProject();
  return {
    available: trialAvailable(),
    loaded: !!p,
    projectId: p?.id || null,
    title: p?.title || '',
  };
}

/**
 * 载入示例书：已载入过就直接返回（并确保作品库有落盘），不会重复创建。
 * 纯本地文件 + SQLite 写入，不消耗 token。
 */
export function seedTrial() {
  if (!trialAvailable()) throw new Error('缺少演示数据包 demo/seed-bundle.json');
  const existing = findTrialProject();
  if (existing) {
    let library = null;
    try { library = Library.writeWork(existing.id); } catch {}
    return { project: existing, created: false, library };
  }
  const bundle = JSON.parse(fs.readFileSync(BUNDLE_FILE, 'utf8'));
  const project = importBundle(bundle, { titleSuffix: '' });
  if (project.source !== TRIAL_SOURCE) { project.source = TRIAL_SOURCE; saveProject(project); }
  let library = null;
  try { library = Library.writeWork(project.id); } catch {}
  return { project, created: true, library };
}
