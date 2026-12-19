import { api } from './api.js';
import { toast } from './ui.js';

export const S = {
  projects: [],
  project: null,
  chapters: [],
  chapter: null,
  memory: null,
  templates: null,
  config: null,
  jobs: [],
  view: 'concept',
  n: 1,
  selTab: 'concept',
  canonTab: 'characters',
  writeTab: 'review',
  streaming: null,
  activeJobId: null,
  pending: null,
  ready: false,
};

const handlers = {};
export function on(ev, fn) { (handlers[ev] ||= []).push(fn); }
export function emit(ev, data) { (handlers[ev] || []).forEach((f) => { try { f(data); } catch (e) { console.error(e); } }); }

export function genreLabel(id) {
  return S.templates?.genres?.find((g) => g.id === id)?.label || id;
}
export function styleLabels(ids = []) {
  return ids.map((id) => S.templates?.styles?.find((s) => s.id === id)?.label || id);
}

export async function bootstrap() {
  const [tpl, cfg, proj] = await Promise.all([api.templates(), api.config(), api.projects()]);
  S.templates = tpl;
  S.config = cfg;
  S.projects = proj.projects;
  parseRoute();
  const id = S.project?.id || S.projects[0]?.id;
  if (id) await loadProject(id);
  S.ready = true;
  emit('ready');
}

export function parseRoute() {
  const hash = location.hash.replace(/^#\/?/, '');
  const [view, n] = hash.split('/');
  const views = ['studio', 'library', 'concept', 'intro', 'outline', 'write', 'canon', 'timeline', 'materials', 'eval', 'reviewrules'];
  S.view = views.includes(view) ? view : 'concept';
  if (n) S.n = Number(n) || 1;
}

export async function loadProject(id) {
  const data = await api.project(id);
  S.project = data.project;
  S.chapters = data.project.chapters || [];
  S.jobs = (await api.jobs(id).catch(() => ({ jobs: [] }))).jobs;
  S.memory = (await api.memory(id).catch(() => null))?.memory || null;
  if (!S.chapters.find((c) => c.n === S.n)) S.n = S.chapters[0]?.n || 1;
  await loadChapter(S.n);
  emit('project');
}

export async function refreshProject(keepChapter = true) {
  if (!S.project) return;
  const data = await api.project(S.project.id);
  S.project = data.project;
  S.chapters = data.project.chapters || [];
  emit('project');
  if (keepChapter && S.chapter) {
    try { S.chapter = (await api.chapter(S.project.id, S.chapter.n)).chapter; emit('chapter'); } catch {}
  }
}

export async function loadChapter(n) {
  if (!S.project) return null;
  try {
    const r = await api.chapter(S.project.id, n);
    S.chapter = r.chapter;
    S.n = n;
    emit('chapter');
    return S.chapter;
  } catch (e) {
    S.chapter = null;
    return null;
  }
}

export async function refreshJobs() {
  if (!S.project) return;
  try {
    S.jobs = (await api.jobs(S.project.id)).jobs;
    emit('jobs');
  } catch {}
}

export async function refreshMemory() {
  if (!S.project) return;
  const r = await api.memory(S.project.id);
  S.memory = r.memory;
  emit('memory');
}

export function navigate(view, n) {
  const suffix = view === 'write' ? `/${n ?? S.n}` : '';
  location.hash = `#${view}${suffix}`;
}

/** 试用模式：载入随包示例作品（静态项目包，不调用模型），并跳到写作页展示。 */
export async function startTrial() {
  const r = await api.trialSeed();
  S.projects = (await api.projects()).projects;
  await loadProject(r.project.id);
  emit('project');
  navigate('write', 1);
  return r;
}

export async function createProject(fields) {
  const r = await api.createProject(fields);
  S.projects = (await api.projects()).projects;
  await loadProject(r.project.id);
  emit('project');
  return r.project;
}

export async function deleteProject(id) {
  await api.deleteProject(id);
  S.projects = (await api.projects()).projects;
  if (S.project?.id === id) {
    const next = S.projects[0];
    if (next) await loadProject(next.id);
    else {
      S.project = null; S.chapters = []; S.chapter = null;
      S.memory = null; S.jobs = []; S.streaming = null; S.activeJobId = null; S.pending = 0;
    }
    emit('project');
  }
}

export function activeJobFor(n) {
  return S.jobs.find((j) => j.status === 'running' && j.steps.some((s) => s.status === 'running' && s.params?.n === n));
}

export function volumesStale(p = S.project) {
  return !!(p?.volumes?.length && p.bibleHash && p.volumesBibleHash && p.bibleHash !== p.volumesBibleHash);
}

export function chapterMeta(n) {
  return S.chapters.find((c) => c.n === n) || null;
}
