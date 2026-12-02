import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { uid, nowISO, countWords } from './util.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const DATA = path.join(ROOT, 'data');
const PROJECTS = path.join(DATA, 'projects');

for (const d of [DATA, PROJECTS]) fs.mkdirSync(d, { recursive: true });

function readJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJSON(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

const projectDir = (id) => path.join(PROJECTS, id);
const projectFile = (id) => path.join(projectDir(id), 'project.json');
const chapterFile = (id, n) => path.join(projectDir(id), 'chapters', `${n}.json`);
const memoryFile = (id) => path.join(projectDir(id), 'memory.json');
const jobsFile = (id) => path.join(projectDir(id), 'jobs.json');
const materialsFile = (id) => path.join(projectDir(id), 'materials.json');
const evalFile = (id) => path.join(projectDir(id), 'evals.json');

/* ---------------- config ---------------- */

const CONFIG_FILE = path.join(DATA, 'config.json');

export const DEFAULT_CONFIG = {
  provider: 'mock',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  models: {
    writer: 'gpt-4o-mini',
    outliner: 'gpt-4o-mini',
    critic: 'gpt-4o-mini',
    chronicler: 'gpt-4o-mini',
    utility: 'gpt-4o-mini',
  },
  temperature: 0.85,
  maxTokens: 2200,
  contextBudgetRatio: 0.55,
  contextWindow: 64000,
  pricing: { inputPerM: 0.15, outputPerM: 0.6, currency: 'USD' },
  streamDelayMs: 12,
};

export function getConfig() {
  const saved = readJSON(CONFIG_FILE, {});
  return {
    ...DEFAULT_CONFIG,
    ...saved,
    models: { ...DEFAULT_CONFIG.models, ...(saved.models || {}) },
    pricing: { ...DEFAULT_CONFIG.pricing, ...(saved.pricing || {}) },
  };
}

export function saveConfig(patch) {
  const next = { ...getConfig(), ...patch };
  writeJSON(CONFIG_FILE, next);
  return next;
}

/* ---------------- memory skeleton ---------------- */

export function emptyMemory() {
  return {
    version: 1,
    canon: [],          // {id, kind: world|place|item|org|term|rule, title, body, tags[], anchors[], status}
    characters: [],     // {id, name, role, desire, fear, secret, voice, tags[], traits[], relationships[], arc, state, anchors[]}
    locations: [],      // {id, name, senses:{sound,smell,light}, tags[], body, anchors[]}
    timeline: [],       // {id, storyTime, chapter, event, cause, effect}
    foreshadows: [],    // {id, clue, plantedCh, dueCh, status, paidCh}
    summaries: [],      // {n, summary, beatsDone[], cast[], stateDelta[], hook, words, updatedAt}
    dependencies: {},   // chapterN -> [entityId]
    revisions: [],
  };
}

export function emptyProject(fields = {}) {
  return {
    id: uid('p'),
    title: fields.title || '未命名长篇',
    createdAt: nowISO(),
    updatedAt: nowISO(),
    premise: fields.premise || '',
    genre: fields.genre || 'xuanhuan',
    styles: fields.styles || ['cold'],
    pov: fields.pov || 'third-limited',
    tense: fields.tense || 'past',
    platform: fields.platform || 'qidian',
    archetypes: fields.archetypes || [],
    lengthPlan: fields.lengthPlan || { targetChapters: 40, wordsPerChapter: 2600, volumes: 4 },
    bible: null,
    volumes: [],
    chapters: [],
    status: 'new', // new | bible | outlined | writing | done
    stats: { words: 0, cost: 0, calls: 0, chapters: 0, approved: 0 },
    settings: {
      autoReview: true,
      reviewThreshold: 3.6,
      autoRepair: true,
      autoRepairThreshold: 3.2,
      autoRepairPause: true,
      autoRebuildOutline: true,
      lockOnApprove: true,
      streamCheckpointChars: 200,
    },
    materialTags: [],
  };
}

/* ---------------- projects ---------------- */

export function listProjects() {
  const ids = fs.existsSync(PROJECTS) ? fs.readdirSync(PROJECTS) : [];
  const out = [];
  for (const id of ids) {
    const p = readJSON(projectFile(id), null);
    if (p) {
      out.push({
        id: p.id, title: p.title, genre: p.genre, styles: p.styles,
        status: p.status, createdAt: p.createdAt, updatedAt: p.updatedAt,
        stats: p.stats,
        chapterCount: p.chapters.length,
        approved: p.chapters.filter((c) => c.status === 'approved').length,
        bibleReady: !!p.bible,
      });
    }
  }
  return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

export function getProject(id) {
  return readJSON(projectFile(id), null);
}

export function saveProject(project) {
  project.updatedAt = nowISO();
  project.stats = recalcStats(project);
  writeJSON(projectFile(project.id), project);
  return project;
}

function recalcStats(p) {
  let words = 0, approved = 0;
  for (const c of p.chapters) {
    words += c.wordCount || 0;
    if (c.status === 'approved') approved++;
  }
  return {
    ...p.stats,
    words,
    chapters: p.chapters.length,
    approved,
  };
}

export function createProject(fields) {
  const p = emptyProject(fields);
  fs.mkdirSync(path.join(projectDir(p.id), 'chapters'), { recursive: true });
  saveProject(p);
  saveMemory(p.id, emptyMemory());
  writeJSON(materialsFile(p.id), []);
  writeJSON(jobsFile(p.id), []);
  writeJSON(evalFile(p.id), { cases: [], runs: [] });
  return p;
}

export function deleteProject(id) {
  fs.rmSync(projectDir(id), { recursive: true, force: true });
}

/* ---------------- chapters ---------------- */

export function getChapter(id, n) {
  return readJSON(chapterFile(id, n), null);
}

export function saveChapter(id, chapter) {
  chapter.updatedAt = nowISO();
  chapter.wordCount = countWords(chapter.text || '');
  writeJSON(chapterFile(id, chapter.n), chapter);
  return chapter;
}

export function listChapters(id) {
  const p = getProject(id);
  if (!p) return [];
  return p.chapters.map((meta) => {
    const full = getChapter(id, meta.n);
    return {
      ...meta,
      wordCount: full?.wordCount || 0,
      versionCount: full?.versions?.length || 0,
      hasDraft: !!full?.text,
    };
  });
}

/* ---------------- memory ---------------- */

export function getMemory(id) {
  return readJSON(memoryFile(id), emptyMemory());
}

export function saveMemory(id, memory) {
  writeJSON(memoryFile(id), memory);
  return memory;
}

/* ---------------- materials ---------------- */

export function getMaterials(id) {
  return readJSON(materialsFile(id), []);
}

export function saveMaterials(id, list) {
  writeJSON(materialsFile(id), list);
  return list;
}

/* ---------------- jobs ---------------- */

export function getJobs(id) {
  return readJSON(jobsFile(id), []);
}

export function saveJobs(id, jobs) {
  writeJSON(jobsFile(id), jobs.slice(-80));
  return jobs;
}

/* ---------------- evals ---------------- */

export function getEvals(id) {
  return readJSON(evalFile(id), { cases: [], runs: [] });
}

export function saveEvals(id, data) {
  writeJSON(evalFile(id), data);
  return data;
}

export { writeJSON, readJSON };
