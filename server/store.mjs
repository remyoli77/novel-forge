/**
 * SQLite 存储层（Node 内置 node:sqlite，零依赖）。
 * - 章节正文与版本、记忆、任务、素材、评估全部入库
 * - 首次启动自动从旧版 data/projects/*.json 迁移，旧文件保留作备份
 * - 列表查询只读索引列，不解析大 JSON，支撑大规模章节
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { uid, nowISO, countWords, shortHash, sha256, normalizeOutline, normalizeRulebook, normalizeIntro, normalizeThemeCard, normalizeVoiceCard, cleanBookTitle } from './util.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const DATA = process.env.NOVEL_DATA_DIR || path.join(ROOT, 'data');
export const DB_FILE = process.env.NOVEL_DB || path.join(DATA, 'novel-forge.db');
export const SECRETS_FILE = process.env.NOVEL_SECRETS || path.join(ROOT, '.local-secrets.json');

function readSecrets() {
  try {
    const data = JSON.parse(fs.readFileSync(SECRETS_FILE, 'utf8'));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch { return {}; }
}

function writeSecrets(secrets) {
  fs.writeFileSync(SECRETS_FILE, JSON.stringify(secrets, null, 2), { mode: 0o600 });
}

fs.mkdirSync(DATA, { recursive: true });

const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA synchronous = NORMAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS config (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  genre TEXT,
  status TEXT,
  words INTEGER DEFAULT 0,
  chapter_count INTEGER DEFAULT 0,
  approved_count INTEGER DEFAULT 0,
  created_at TEXT,
  updated_at TEXT,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chapters (
  project_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  title TEXT,
  status TEXT,
  word_count INTEGER DEFAULT 0,
  version_count INTEGER DEFAULT 0,
  flag_count INTEGER DEFAULT 0,
  purpose TEXT,
  has_outline INTEGER DEFAULT 0,
  updated_at TEXT,
  data TEXT NOT NULL,
  PRIMARY KEY (project_id, n)
);
CREATE INDEX IF NOT EXISTS idx_chapters_project ON chapters(project_id, n);
CREATE INDEX IF NOT EXISTS idx_projects_updated ON projects(updated_at DESC);
CREATE TABLE IF NOT EXISTS memories (project_id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS materials (
  project_id TEXT NOT NULL,
  id TEXT NOT NULL,
  created_at TEXT,
  data TEXT NOT NULL,
  PRIMARY KEY (project_id, id)
);
CREATE TABLE IF NOT EXISTS jobs (
  project_id TEXT NOT NULL,
  id TEXT NOT NULL,
  status TEXT,
  created_at TEXT,
  updated_at TEXT,
  data TEXT NOT NULL,
  PRIMARY KEY (project_id, id)
);
CREATE INDEX IF NOT EXISTS idx_jobs_project ON jobs(project_id, created_at DESC);
CREATE TABLE IF NOT EXISTS evals (project_id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS theme_pool (
  id TEXT PRIMARY KEY,
  source TEXT,
  created_at TEXT,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_theme_pool_source ON theme_pool(source, created_at DESC);
CREATE TABLE IF NOT EXISTS naming_patterns (
  id TEXT PRIMARY KEY,
  source TEXT,
  kind TEXT,
  score REAL DEFAULT 0,
  created_at TEXT,
  updated_at TEXT,
  last_used_at TEXT,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_naming_source ON naming_patterns(source, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_naming_score ON naming_patterns(score DESC, last_used_at ASC);
CREATE TABLE IF NOT EXISTS naming_themes (
  id TEXT PRIMARY KEY,
  genre TEXT,
  platform TEXT,
  title_style TEXT,
  status TEXT DEFAULT 'fresh',
  score REAL DEFAULT 0.6,
  created_at TEXT,
  last_used_at TEXT,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_naming_theme_pick ON naming_themes(genre, title_style, last_used_at, created_at);
CREATE INDEX IF NOT EXISTS idx_naming_theme_used ON naming_themes(last_used_at);
CREATE TABLE IF NOT EXISTS chapter_commits (
  project_id TEXT NOT NULL,
  id TEXT NOT NULL,
  n INTEGER NOT NULL,
  created_at TEXT,
  data TEXT NOT NULL,
  PRIMARY KEY (project_id, id)
);
CREATE INDEX IF NOT EXISTS idx_commits_chapter ON chapter_commits(project_id, n, created_at DESC);
CREATE TABLE IF NOT EXISTS chapter_trash (
  project_id TEXT NOT NULL,
  id TEXT NOT NULL,
  n INTEGER NOT NULL,
  deleted_at TEXT,
  data TEXT NOT NULL,
  PRIMARY KEY (project_id, id)
);
CREATE INDEX IF NOT EXISTS idx_trash_project ON chapter_trash(project_id, deleted_at DESC);
CREATE TABLE IF NOT EXISTS rankings (
  id TEXT PRIMARY KEY,
  created_at TEXT,
  data TEXT NOT NULL
);
`);

/* ---------------- 配置 ---------------- */

export const DEFAULT_CONFIG = {
  provider: 'mock',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  models: {
    writer: 'gpt-6.1-sol',
    outliner: 'gpt-6.1-sol',
    critic: 'gpt-6.1-sol',
    adversary: 'gpt-6.1-sol',
    chronicler: 'gpt-5.4-mini',
    utility: 'gpt-5.4-mini',
    theme: 'gpt-5.4-mini',
  },
  modelList: [],
  defaultModel: '',
  headers: {},
  tiers: {
    writer: 'high', outliner: 'low', critic: 'medium',
    adversary: 'high', chronicler: 'low', utility: 'low', theme: 'low',
  },
  requestTimeoutMs: 120000,
  fallbackModel: '',
  fallbackMode: 'off',
  fallbackRole: 'writer',
  writerB: '',
  writerBMode: 'off',
  writerBRole: 'critic',
  jsonNoReasoning: true,
  detector: { enabled: false, url: '', apiKey: '', threshold: 0.5 },
  dualReview: true,
  thirdVote: true,
  sensitiveWords: [],
  mcpReadonly: { enabled: false, token: '' },
  mcpAudit: [],
  thirdVoteThreshold: 0.8,
  thirdVoteDimThreshold: 1,
  authorProfile: {
    genres: '', style: '', pov: '', tense: '', wordsPerChapter: 0, platform: '',
    taboos: '', notes: '',
  },
  temperature: 0.85,
  maxTokens: 2200,
  contextBudgetRatio: 0.55,
  contextWindow: 64000,
  pricing: { inputPerM: 0.15, outputPerM: 0.6, currency: 'USD' },
  streamDelayMs: 12,
};

const LEGACY_MODELS = new Set([
  'gpt-4o', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4.1-mini', 'o3-mini', 'o1', 'o4-mini',
  'deepseek-chat', 'deepseek-reasoner',
  'qwen-plus', 'qwen-max', 'qwen-long', 'qwen-turbo',
  'glm-4-plus', 'glm-4-air', 'glm-4-flash',
  'moonshot-v1-8k', 'moonshot-v1-32k', 'moonshot-v1-128k',
  'deepseek-ai/DeepSeek-V3', 'Qwen/Qwen2.5-72B-Instruct',
  'qwen2.5:14b', 'qwen2.5:7b', 'llama3.1:8b',
]);

export function getConfig() {
  const row = db.prepare('SELECT data FROM config WHERE id = 1').get();
  let saved = row ? JSON.parse(row.data) : {};
  const secrets = readSecrets();

  // 旧版本把 Key 存在 config 表里：迁移到本地 secrets 文件，并从库里抹掉
  let migrated = false;
  if (saved.apiKey && !secrets.apiKey) { secrets.apiKey = saved.apiKey; migrated = true; }
  if (saved.detector?.apiKey && !secrets.detectorApiKey) { secrets.detectorApiKey = saved.detector.apiKey; migrated = true; }
  if (migrated) {
    try { writeSecrets(secrets); } catch {}
  }
  if (saved.apiKey || saved.detector?.apiKey) {
    saved = { ...saved, apiKey: '', detector: { ...(saved.detector || {}), apiKey: '' } };
    try { db.prepare('UPDATE config SET data = ? WHERE id = 1').run(JSON.stringify(saved)); } catch {}
  }

  const models = { ...DEFAULT_CONFIG.models, ...(saved.models || {}) };
  // 老配置没有 theme 角色时跟随 utility，避免默认落到当前服务商不认识的模型。
  // 用户显式把 theme 设为空字符串时表示“跟随默认”，不要覆盖。
  if (!saved.models || !Object.prototype.hasOwnProperty.call(saved.models, 'theme')) {
    models.theme = models.utility || models.writer;
  }
  for (const [role, id] of Object.entries(models)) {
    if (LEGACY_MODELS.has(id)) models[role] = DEFAULT_CONFIG.models[role] || id;
  }
  const defaultModel = String(saved.defaultModel || models.writer || DEFAULT_CONFIG.models.writer || '').trim();
  const fallbackMode = ['off', 'default', 'role', 'custom'].includes(saved.fallbackMode)
    ? saved.fallbackMode
    : (saved.fallbackModel ? 'custom' : 'off');
  const writerBMode = ['off', 'default', 'role', 'custom'].includes(saved.writerBMode)
    ? saved.writerBMode
    : (saved.writerB ? 'custom' : 'off');
  const cfg = {
    ...DEFAULT_CONFIG,
    ...saved,
    models,
    defaultModel,
    fallbackMode,
    fallbackRole: saved.fallbackRole || 'writer',
    writerBMode,
    writerBRole: saved.writerBRole || 'critic',
    pricing: { ...DEFAULT_CONFIG.pricing, ...(saved.pricing || {}) },
    modelList: Array.isArray(saved.modelList) ? saved.modelList : [],
    headers: { ...DEFAULT_CONFIG.headers, ...(saved.headers || {}) },
    tiers: { ...DEFAULT_CONFIG.tiers, ...(saved.tiers || {}) },
    detector: { ...DEFAULT_CONFIG.detector, ...(saved.detector || {}) },
    authorProfile: { ...DEFAULT_CONFIG.authorProfile, ...(saved.authorProfile || {}) },
  };

  // 优先级：环境变量 > 本地 secrets 文件 > 空
  if (process.env.NOVEL_API_KEY) cfg.apiKey = process.env.NOVEL_API_KEY;
  else if (secrets.apiKey) cfg.apiKey = secrets.apiKey;
  else cfg.apiKey = '';
  if (process.env.NOVEL_DETECTOR_KEY) cfg.detector = { ...cfg.detector, apiKey: process.env.NOVEL_DETECTOR_KEY };
  else if (secrets.detectorApiKey) cfg.detector = { ...cfg.detector, apiKey: secrets.detectorApiKey };
  else cfg.detector = { ...cfg.detector, apiKey: '' };
  return cfg;
}

export const MODEL_ROLES = ['writer', 'outliner', 'critic', 'adversary', 'chronicler', 'utility', 'theme'];

/**
 * 角色实际使用的模型：
 * - 角色显式配置优先
 * - 否则跟随 defaultModel
 * - defaultModel 为空时跟随 writer
 * - 最后回落到内置默认，保证真实接口不会拿到空模型名
 */
export function resolveRoleModel(config = {}, role = 'writer') {
  const direct = String(config.models?.[role] || '').trim();
  if (direct) return direct;
  const def = String(config.defaultModel || '').trim();
  if (def) return def;
  const writer = String(config.models?.writer || '').trim();
  if (writer) return writer;
  return DEFAULT_CONFIG.models[role] || DEFAULT_CONFIG.models.writer || '';
}

/** 备用模型 / B 组执笔：off | default | role | custom */
export function resolveAuxModel(config = {}, key = 'fallback') {
  const isB = key === 'writerB';
  const modeKey = isB ? 'writerBMode' : 'fallbackMode';
  const roleKey = isB ? 'writerBRole' : 'fallbackRole';
  const modelKey = isB ? 'writerB' : 'fallbackModel';
  const legacy = String(config[modelKey] || '').trim();
  const mode = String(config[modeKey] || (legacy ? 'custom' : 'off'));
  if (mode === 'off') return '';
  if (mode === 'default') return resolveRoleModel(config, 'writer');
  if (mode === 'role') return resolveRoleModel(config, config[roleKey] || (isB ? 'critic' : 'writer'));
  if (mode === 'custom') return legacy;
  return '';
}

export function resolvedModelMap(config = {}) {
  const models = {};
  for (const role of MODEL_ROLES) models[role] = resolveRoleModel(config, role);
  return {
    defaultModel: String(config.defaultModel || resolveRoleModel(config, 'writer') || '').trim(),
    models,
    fallback: resolveAuxModel(config, 'fallback'),
    writerB: resolveAuxModel(config, 'writerB'),
  };
}

export function saveConfig(patch = {}) {
  const current = getConfig();
  const secrets = readSecrets();
  let secretsChanged = false;

  // 密钥只写入本地 secrets 文件，不进 config 表
  if (patch.apiKey !== undefined) {
    if (patch.apiKey) secrets.apiKey = patch.apiKey;
    else delete secrets.apiKey;
    secretsChanged = true;
  }
  if (patch.detector && patch.detector.apiKey !== undefined) {
    if (patch.detector.apiKey) secrets.detectorApiKey = patch.detector.apiKey;
    else delete secrets.detectorApiKey;
    secretsChanged = true;
  }
  if (secretsChanged) writeSecrets(secrets);

  const next = { ...current, ...patch };
  if (patch.detector) {
    next.detector = { ...current.detector, ...patch.detector };
  }
  if (patch.authorProfile) {
    next.authorProfile = { ...current.authorProfile, ...patch.authorProfile };
  }
  // 落库前清空密钥字段；读取时由 getConfig 从 env/secrets 回填
  next.apiKey = '';
  if (next.detector) next.detector = { ...next.detector, apiKey: '' };
  db.prepare('INSERT INTO config (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data')
    .run(JSON.stringify(next));
  return getConfig();
}

/* ---------------- 记忆骨架 ---------------- */

export function emptyMemory() {
  return {
    version: 1,
    canon: [],
    characters: [],
    locations: [],
    timeline: [],
    facts: [],
    fingerprints: {},
    foreshadows: [],
    promises: [],
    summaries: [],
    dependencies: {},
    revisions: [],
  };
}

export function emptyProject(fields = {}) {
  return {
    id: uid('p'),
    title: cleanBookTitle(fields.title) || '未命名长篇',
    createdAt: nowISO(),
    updatedAt: nowISO(),
    premise: fields.premise || '',
    genre: fields.genre || 'xuanhuan',
    styles: fields.styles || ['cold'],
    namingStyle: fields.namingStyle || 'hybrid',
    pov: fields.pov || 'third-limited',
    tense: fields.tense || 'past',
    platform: fields.platform || 'qidian',
    archetypes: fields.archetypes || [],
    lengthPlan: fields.lengthPlan || { targetChapters: 40, wordsPerChapter: 2600, volumes: 4 },
    bible: null,
    styleProfile: null,
    bibleHash: null,
    bibleUpdatedAt: null,
    volumes: [],
    volumesBibleHash: null,
    chapters: [],
    status: 'new',
    stats: { words: 0, cost: 0, calls: 0, chapters: 0, approved: 0 },
    settings: {
      goldenThree: true,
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
    intro: {
      tags: [],
      synopsis: '',
      audience: 'general',
      blessing: '',
      warnings: [],
    },
    references: [],
    craftCards: [],
    source: fields.source || 'original',
  };
}

/* ---------------- 项目 ---------------- */

export function listProjects() {
  const rows = db.prepare(`
    SELECT id, title, genre, status, words, chapter_count, approved_count, created_at, updated_at, data
    FROM projects ORDER BY updated_at DESC
  `).all();
  return rows.map((r) => {
    const p = JSON.parse(r.data);
    return {
      id: r.id,
      title: r.title,
      genre: r.genre,
      styles: p.styles || [],
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      stats: { ...(p.stats || {}), words: r.words, chapters: r.chapter_count, approved: r.approved_count },
      chapterCount: r.chapter_count,
      approved: r.approved_count,
      bibleReady: !!p.bible,
      premise: p.premise || '',
    };
  });
}

export function getProject(id) {
  const row = db.prepare('SELECT data FROM projects WHERE id = ?').get(id);
  if (!row) return null;
  const project = JSON.parse(row.data);
  if (project.intro) {
    const intro = normalizeIntro(project.intro);
    if (intro) project.intro = intro;
    else delete project.intro;
  }
  if (project.bible?.themeCard) {
    const tc = normalizeThemeCard(project.bible.themeCard);
    if (tc) project.bible.themeCard = tc;
    else delete project.bible.themeCard;
  }
  if (project.bible?.rulebook) {
    const rb = normalizeRulebook(project.bible.rulebook);
    if (rb) project.bible.rulebook = rb;
    else delete project.bible.rulebook;
  }
  normalizeBibleVoices(project);
  return project;
}

function normalizeBibleVoices(project) {
  if (!project.bible) return;
  const cast = Array.isArray(project.bible.cast) ? project.bible.cast : [];
  for (const person of [project.bible.protagonist, ...cast]) {
    if (!person || typeof person !== 'object') continue;
    if (person.voiceCard) {
      const vc = normalizeVoiceCard(person.voiceCard);
      if (vc) person.voiceCard = vc;
      else delete person.voiceCard;
    }
  }
}

export function saveProject(project) {
  if (project.intro) {
    const intro = normalizeIntro(project.intro);
    if (intro) project.intro = intro;
    else delete project.intro;
  }
  if (project.bible?.themeCard) {
    const tc = normalizeThemeCard(project.bible.themeCard);
    if (tc) project.bible.themeCard = tc;
    else delete project.bible.themeCard;
  }
  if (project.bible?.rulebook) {
    const rb = normalizeRulebook(project.bible.rulebook);
    if (rb) project.bible.rulebook = rb;
    else delete project.bible.rulebook;
  }
  normalizeBibleVoices(project);
  project.updatedAt = nowISO();
  project.stats = recalcStats(project);
  db.prepare(`
    INSERT INTO projects (id, title, genre, status, words, chapter_count, approved_count, created_at, updated_at, data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title, genre = excluded.genre, status = excluded.status,
      words = excluded.words, chapter_count = excluded.chapter_count,
      approved_count = excluded.approved_count, updated_at = excluded.updated_at, data = excluded.data
  `).run(
    project.id, project.title || '', project.genre || '', project.status || 'new',
    project.stats.words || 0, project.stats.chapters || 0, project.stats.approved || 0,
    project.createdAt || nowISO(), project.updatedAt, JSON.stringify(project),
  );
  return project;
}

function recalcStats(project) {
  const row = db.prepare(`
    SELECT COALESCE(SUM(word_count), 0) AS words,
           COUNT(*) AS chapters,
           COALESCE(SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END), 0) AS approved
    FROM chapters WHERE project_id = ?
  `).get(project.id);
  return { ...project.stats, words: Number(row.words), chapters: Number(row.chapters), approved: Number(row.approved) };
}

export function createProject(fields = {}) {
  const input = { ...fields };
  const ap = getConfig().authorProfile || {};
  // 作者偏好只补空缺，不覆盖用户本次的明确选择
  if (!input.pov && ap.pov) input.pov = ap.pov;
  if (!input.tense && ap.tense) input.tense = ap.tense;
  if (!input.platform && ap.platform) input.platform = ap.platform;
  const lengthPlan = {
    targetChapters: 40, wordsPerChapter: 2600, volumes: 4,
    ...(fields.lengthPlan || {}),
  };
  if (Number(ap.wordsPerChapter) > 0 && fields.lengthPlan?.wordsPerChapter == null) {
    lengthPlan.wordsPerChapter = Number(ap.wordsPerChapter);
  }
  input.lengthPlan = lengthPlan;
  const p = emptyProject(input);
  saveProject(p);
  db.prepare('INSERT INTO memories (project_id, data) VALUES (?, ?) ON CONFLICT(project_id) DO UPDATE SET data = excluded.data')
    .run(p.id, JSON.stringify(emptyMemory()));
  db.prepare('INSERT INTO evals (project_id, data) VALUES (?, ?) ON CONFLICT(project_id) DO UPDATE SET data = excluded.data')
    .run(p.id, JSON.stringify({ cases: [], runs: [] }));
  return p;
}

export function settingsFingerprint(p) {
  return shortHash(JSON.stringify({
    premise: p?.premise || '',
    genre: p?.genre || '',
    styles: p?.styles || [],
    pov: p?.pov || '',
    tense: p?.tense || '',
    platform: p?.platform || '',
    archetypes: p?.archetypes || [],
  }));
}

/* ---------------- 全局主题池 ---------------- */

const POOL_SOURCES = new Set(['curated', 'materials', 'llm', 'import']);

function normalizePoolItem(raw = {}) {
  const theme = String(raw.theme || '').replace(/\s+/g, ' ').trim();
  if (!theme || theme.length < 6 || theme.length > 80) return null;
  return {
    id: raw.id || uid('tp'),
    theme,
    title: String(raw.title || '').replace(/\s+/g, '').slice(0, 12),
    premise: String(raw.premise || '').replace(/\s+/g, ' ').trim().slice(0, 140),
    tags: (Array.isArray(raw.tags) ? raw.tags : []).map((t) => String(t).trim()).filter(Boolean).slice(0, 4),
    genre: String(raw.genre || '').trim(),
    platforms: (Array.isArray(raw.platforms) ? raw.platforms : []).map((p) => String(p)).filter(Boolean),
    source: POOL_SOURCES.has(raw.source) ? raw.source : 'curated',
    refTitle: String(raw.refTitle || '').slice(0, 80),
    createdAt: raw.createdAt || nowISO(),
  };
}

function themeKey(text) {
  return String(text || '').toLowerCase()
    .replace(/[\s，。！？、；：“”"'‘’（）()\[\]【】—\-·.,;:?!]/g, '');
}

export function listThemePool({ source = '', limit = 0 } = {}) {
  const rows = source
    ? db.prepare('SELECT id, data FROM theme_pool WHERE source = ? ORDER BY created_at DESC').all(source)
    : db.prepare('SELECT id, data FROM theme_pool ORDER BY created_at DESC').all();
  const items = rows.map((r) => ({ id: r.id, ...JSON.parse(r.data) }));
  return limit > 0 ? items.slice(0, limit) : items;
}

export function themePoolCounts() {
  const counts = { curated: 0, materials: 0, llm: 0, import: 0 };
  for (const r of db.prepare('SELECT source, COUNT(*) AS c FROM theme_pool GROUP BY source').all()) {
    counts[r.source] = r.c;
  }
  return counts;
}

export function addThemePoolItems(items = []) {
  const existing = new Set(listThemePool().map((x) => themeKey(x.theme)));
  const added = [];
  let skipped = 0;
  for (const raw of items) {
    const item = normalizePoolItem(raw);
    if (!item) { skipped++; continue; }
    const key = themeKey(item.theme);
    if (!key || existing.has(key)) { skipped++; continue; }
    existing.add(key);
    db.prepare('INSERT INTO theme_pool (id, source, created_at, data) VALUES (?, ?, ?, ?)')
      .run(item.id, item.source, item.createdAt, JSON.stringify(item));
    added.push(item);
  }
  return { added, skipped, counts: themePoolCounts() };
}

export function deleteThemePool({ ids = [], source = '' } = {}) {
  if (ids.length) {
    const stmt = db.prepare('DELETE FROM theme_pool WHERE id = ?');
    let n = 0;
    for (const id of ids) n += stmt.run(id).changes;
    return { deleted: n };
  }
  if (source) return { deleted: db.prepare('DELETE FROM theme_pool WHERE source = ?').run(source).changes };
  return { deleted: db.prepare('DELETE FROM theme_pool').run().changes };
}

export function bibleSettingsStale(p) {
  if (!p?.bible) return false;
  return !p.bibleSourceHash || p.bibleSourceHash !== settingsFingerprint(p);
}

export function deleteProject(id) {
  const tx = () => {
    for (const t of ['chapters', 'materials', 'jobs', 'memories', 'evals', 'projects']) {
      db.prepare(`DELETE FROM ${t} WHERE ${t === 'projects' ? 'id' : 'project_id'} = ?`).run(id);
    }
  };
  db.exec('BEGIN');
  try { tx(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
}

/* ---------------- 章节 ---------------- */

export function getChapter(projectId, n) {
  const row = db.prepare('SELECT data FROM chapters WHERE project_id = ? AND n = ?').get(projectId, n);
  if (!row) return null;
  const chapter = JSON.parse(row.data);
  if (chapter?.outline) chapter.outline = normalizeOutline(chapter.outline);
  return chapter;
}

export function saveChapter(projectId, chapter) {
  if (chapter?.outline) chapter.outline = normalizeOutline(chapter.outline);
  chapter.updatedAt = nowISO();
  chapter.wordCount = countWords(chapter.text || '');
  db.prepare(`
    INSERT INTO chapters (project_id, n, title, status, word_count, version_count, flag_count, purpose, has_outline, updated_at, data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(project_id, n) DO UPDATE SET
      title = excluded.title, status = excluded.status, word_count = excluded.word_count,
      version_count = excluded.version_count, flag_count = excluded.flag_count,
      purpose = excluded.purpose, has_outline = excluded.has_outline,
      updated_at = excluded.updated_at, data = excluded.data
  `).run(
    projectId, chapter.n, chapter.title || '', chapter.status || 'planned',
    chapter.wordCount, (chapter.versions || []).length, (chapter.flags || []).length,
    chapter.outline?.purpose || '', chapter.outline ? 1 : 0,
    chapter.updatedAt, JSON.stringify(chapter),
  );
  return chapter;
}

export function listChapters(projectId) {
  const project = getProject(projectId);
  if (!project) return [];
  const rows = db.prepare('SELECT n, word_count, version_count, flag_count FROM chapters WHERE project_id = ?').all(projectId);
  const map = new Map(rows.map((r) => [r.n, r]));
  return project.chapters.map((meta) => {
    const r = map.get(meta.n) || {};
    return {
      ...meta,
      wordCount: Number(r.word_count || 0),
      versionCount: Number(r.version_count || 0),
      flags: Number(r.flag_count || 0),
      hasDraft: Number(r.word_count || 0) > 0,
    };
  });
}

export function chapterStats(projectId) {
  const rows = db.prepare('SELECT n, word_count, version_count, flag_count, title, status, purpose, has_outline FROM chapters WHERE project_id = ?').all(projectId);
  return new Map(rows.map((r) => [r.n, {
    n: r.n, wordCount: Number(r.word_count), versionCount: Number(r.version_count),
    flags: Number(r.flag_count), title: r.title, status: r.status,
    purpose: r.purpose || '', hasOutline: !!r.has_outline,
  }]));
}

export function deleteChapter(projectId, n) {
  const chapter = getChapter(projectId, n);
  if (chapter) {
    db.prepare('INSERT INTO chapter_trash (project_id, id, n, deleted_at, data) VALUES (?, ?, ?, ?, ?)')
      .run(projectId, uid('ct'), n, nowISO(), JSON.stringify({
        ...chapter,
        meta: getProject(projectId)?.chapters?.find((x) => x.n === n) || null,
      }));
  }
  db.prepare('DELETE FROM chapters WHERE project_id = ? AND n = ?').run(projectId, n);
  db.prepare('DELETE FROM chapter_commits WHERE project_id = ? AND n = ?').run(projectId, n);
}

/* ---------------- 市场扫榜（全局，跨项目） ---------------- */

export function listRankings() {
  return db.prepare('SELECT data FROM rankings ORDER BY created_at DESC').all().map((r) => JSON.parse(r.data));
}

export function saveRanking(entry) {
  db.prepare('INSERT INTO rankings (id, created_at, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data')
    .run(entry.id, entry.at || nowISO(), JSON.stringify(entry));
  // 只保留最近 30 份榜单
  const extra = db.prepare('SELECT id FROM rankings ORDER BY created_at DESC LIMIT -1 OFFSET 30').all();
  for (const r of extra) db.prepare('DELETE FROM rankings WHERE id = ?').run(r.id);
  return entry;
}

export function deleteRanking(id) {
  return db.prepare('DELETE FROM rankings WHERE id = ?').run(id).changes;
}

/* ---------------- 章节回收站 ---------------- */

export function listChapterTrash(projectId) {
  return db.prepare('SELECT id, n, deleted_at, data FROM chapter_trash WHERE project_id = ? ORDER BY deleted_at DESC')
    .all(projectId)
    .map((r) => ({ id: r.id, n: r.n, deletedAt: r.deleted_at, chapter: JSON.parse(r.data) }));
}

export function getChapterTrash(projectId, trashId) {
  const r = db.prepare('SELECT id, n, deleted_at, data FROM chapter_trash WHERE project_id = ? AND id = ?')
    .get(projectId, trashId);
  return r ? { id: r.id, n: r.n, deletedAt: r.deleted_at, chapter: JSON.parse(r.data) } : null;
}

export function restoreChapterTrash(projectId, trashId) {
  const item = getChapterTrash(projectId, trashId);
  if (!item) return { ok: false, error: '回收站里没有这条记录' };
  const p = getProject(projectId);
  if (!p) return { ok: false, error: '项目不存在' };
  const n = Number(item.chapter.n || item.n);
  const occupied = p.chapters.find((x) => x.n === n);
  if (occupied) return { ok: false, error: `第 ${n} 章位置已被占用；请先删除或移走现有章节` };
  saveChapter(projectId, { ...item.chapter, n });
  if (item.chapter.meta) {
    p.chapters.push(item.chapter.meta);
    p.chapters.sort((a, b) => a.n - b.n);
    saveProject(p);
  }
  db.prepare('DELETE FROM chapter_trash WHERE project_id = ? AND id = ?').run(projectId, trashId);
  return { ok: true, n, title: item.chapter.title || `第${n}章` };
}

export function purgeChapterTrash(projectId, { trashId = '', all = false } = {}) {
  if (all) return { deleted: db.prepare('DELETE FROM chapter_trash WHERE project_id = ?').run(projectId).changes };
  if (trashId) return { deleted: db.prepare('DELETE FROM chapter_trash WHERE project_id = ? AND id = ?').run(projectId, trashId).changes };
  return { deleted: 0 };
}

/** 重开第 n 章前的影响面预览：会降级哪些下游登记 */
export function reopenPreview(projectId, n) {
  const p = getProject(projectId);
  const mem = getMemory(projectId);
  const approvedAfter = p.chapters.filter((x) => x.n >= n && ['approved', 'reviewed'].includes(x.status)).length;
  return {
    n,
    approvedAfter,
    summariesAfter: (mem.summaries || []).filter((s) => Number(s.n) >= n).length,
    factsAfter: (mem.facts || []).filter((f) => Number(f.chapter) >= n && f.status !== 'retired').length,
    foreshadows: (mem.foreshadows || []).filter((f) => Number(f.plantedCh) >= n).length,
    ruleStates: (mem.ruleStates || []).filter((x) => Number(x.n) >= n).length,
  };
}

/* ---------------- 章节提交账本 ---------------- */

export function listChapterCommits(projectId, n) {
  return db.prepare('SELECT data FROM chapter_commits WHERE project_id = ? AND n = ? ORDER BY created_at DESC, rowid DESC')
    .all(projectId, n).map((r) => JSON.parse(r.data));
}

export function latestChapterCommit(projectId, n) {
  const row = db.prepare('SELECT data FROM chapter_commits WHERE project_id = ? AND n = ? ORDER BY created_at DESC, rowid DESC LIMIT 1')
    .get(projectId, n);
  return row ? JSON.parse(row.data) : null;
}

export function addChapterCommit(projectId, chapter, { source = 'approve' } = {}) {
  if (!chapter?.text) return null;
  const n = Number(chapter.n);
  const memory = getMemory(projectId);
  const summary = (memory.summaries || []).find((s) => Number(s.n) === n);
  const facts = (memory.facts || []).filter((f) => Number(f.chapter) === n).slice(0, 60);
  const ruleState = (memory.ruleStates || []).find((x) => Number(x.n) === n) || null;
  const data = {
    id: uid('cm'),
    projectId,
    n,
    at: nowISO(),
    source,
    version: chapter.currentVersion || null,
    words: chapter.wordCount || countWords(chapter.text),
    textHash: sha256(chapter.text),
    reviewHash: sha256(JSON.stringify(chapter.review ? {
      scores: chapter.review.scores, issues: chapter.review.issues,
      verdict: chapter.review.verdict, autoRepair: chapter.review.autoRepair,
    } : null)),
    outlineHash: sha256(JSON.stringify(chapter.outline || null)),
    summaryHash: sha256(summary?.summary || ''),
    summary: summary?.summary || '',
    factsHash: sha256(JSON.stringify(facts)),
    facts,
    ruleStateHash: sha256(JSON.stringify(ruleState)),
    ruleState,
    factsCount: facts.length,
  };
  const latest = latestChapterCommit(projectId, n);
  const same = latest && ['textHash', 'reviewHash', 'outlineHash', 'summaryHash', 'factsHash', 'ruleStateHash']
    .every((k) => latest[k] === data[k]);
  if (same) return latest;
  db.prepare('INSERT INTO chapter_commits (project_id, id, n, created_at, data) VALUES (?, ?, ?, ?, ?)')
    .run(projectId, data.id, n, data.at, JSON.stringify(data));
  return data;
}

export function chapterSyncStatus(projectId, chapter) {
  if (!chapter?.text) return { memoryStale: false, commitStale: false, commit: null };
  const memory = getMemory(projectId);
  const summary = (memory.summaries || []).find((s) => Number(s.n) === Number(chapter.n));
  const commit = latestChapterCommit(projectId, Number(chapter.n));
  const currentHash = sha256(chapter.text);
  return {
    summaryTextHash: summary?.textHash || null,
    memoryStale: summary?.textHash ? summary.textHash !== currentHash : null,
    commitStale: commit ? commit.textHash !== currentHash : null,
    commit,
  };
}

/* ---------------- 记忆 ---------------- */

export function getMemory(id) {
  const row = db.prepare('SELECT data FROM memories WHERE project_id = ?').get(id);
  if (!row) return emptyMemory();
  const memory = JSON.parse(row.data);
  memory.promises = memory.promises || [];
  return memory;
}

export function saveMemory(id, memory) {
  db.prepare('INSERT INTO memories (project_id, data) VALUES (?, ?) ON CONFLICT(project_id) DO UPDATE SET data = excluded.data')
    .run(id, JSON.stringify(memory));
  return memory;
}

/* ---------------- 素材 ---------------- */

export function getMaterials(id) {
  return db.prepare('SELECT data FROM materials WHERE project_id = ? ORDER BY created_at ASC').all(id).map((r) => JSON.parse(r.data));
}

export function saveMaterials(id, list) {
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM materials WHERE project_id = ?').run(id);
    const stmt = db.prepare('INSERT INTO materials (project_id, id, created_at, data) VALUES (?, ?, ?, ?)');
    for (const m of list) stmt.run(id, m.id, m.createdAt || nowISO(), JSON.stringify(m));
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return list;
}

/* ---------------- 任务 ---------------- */

export function getJobs(id) {
  return db.prepare('SELECT data FROM jobs WHERE project_id = ? ORDER BY created_at ASC').all(id).map((r) => JSON.parse(r.data));
}

export function saveJobs(id, jobs) {
  const kept = jobs.slice(-80);
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM jobs WHERE project_id = ?').run(id);
    const stmt = db.prepare('INSERT INTO jobs (project_id, id, status, created_at, updated_at, data) VALUES (?, ?, ?, ?, ?, ?)');
    for (const j of kept) {
      stmt.run(id, j.id, j.status || '', j.createdAt || nowISO(), j.updatedAt || j.createdAt || nowISO(), JSON.stringify(j));
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return kept;
}

/* ---------------- 评估 ---------------- */

export function getEvals(id) {
  const row = db.prepare('SELECT data FROM evals WHERE project_id = ?').get(id);
  return row ? JSON.parse(row.data) : { cases: [], runs: [] };
}

export function saveEvals(id, data) {
  db.prepare('INSERT INTO evals (project_id, data) VALUES (?, ?) ON CONFLICT(project_id) DO UPDATE SET data = excluded.data')
    .run(id, JSON.stringify(data));
  return data;
}

/* ---------------- 迁移：旧 JSON → SQLite ---------------- */

function migrateLegacyJSON() {
  const flag = db.prepare("SELECT value FROM meta WHERE key = 'json_migrated'").get();
  if (flag) return;
  // 使用自定义 DB（测试/多实例）时不迁移主库旧 JSON，避免把真实作品复制进隔离库
  if (process.env.NOVEL_DB) {
    db.prepare("INSERT INTO meta (key, value) VALUES ('json_migrated', '0') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
    return;
  }
  const configFile = path.join(DATA, 'config.json');
  const projectsDir = path.join(DATA, 'projects');
  let migrated = 0;
  try {
    if (fs.existsSync(configFile)) {
      const cfg = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      if (!db.prepare('SELECT 1 FROM config WHERE id = 1').get()) {
        db.prepare('INSERT INTO config (id, data) VALUES (1, ?)').run(JSON.stringify(cfg));
      }
    }
    if (fs.existsSync(projectsDir)) {
      for (const id of fs.readdirSync(projectsDir)) {
        const dir = path.join(projectsDir, id);
        const pfile = path.join(dir, 'project.json');
        if (!fs.existsSync(pfile)) continue;
        if (db.prepare('SELECT 1 FROM projects WHERE id = ?').get(id)) continue;
        const project = JSON.parse(fs.readFileSync(pfile, 'utf8'));
        saveProject(project);
        const chDir = path.join(dir, 'chapters');
        if (fs.existsSync(chDir)) {
          for (const f of fs.readdirSync(chDir)) {
            if (!f.endsWith('.json')) continue;
            try {
              const ch = JSON.parse(fs.readFileSync(path.join(chDir, f), 'utf8'));
              if (ch && ch.n != null) saveChapter(id, ch);
            } catch {}
          }
        }
        const mem = readIf(path.join(dir, 'memory.json'));
        if (mem) saveMemory(id, mem); else saveMemory(id, emptyMemory());
        const mats = readIf(path.join(dir, 'materials.json'));
        if (Array.isArray(mats)) saveMaterials(id, mats);
        const jobs = readIf(path.join(dir, 'jobs.json'));
        if (Array.isArray(jobs)) saveJobs(id, jobs);
        const ev = readIf(path.join(dir, 'evals.json'));
        if (ev) saveEvals(id, ev);
        saveProject(project); // 章节入库后重算字数/章数
        migrated++;
      }
    }
  } catch (e) {
    console.error('[store] 旧数据迁移失败：', e.message);
  }
  db.prepare("INSERT INTO meta (key, value) VALUES ('json_migrated', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(String(migrated));
  if (migrated) console.log(`[store] 已从 JSON 迁移 ${migrated} 个项目到 SQLite`);
}

function readIf(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

migrateLegacyJSON();
backfillHashes();
repairStatuses();

function repairStatuses() {
  try {
    const projects = db.prepare('SELECT id, data FROM projects').all();
    for (const row of projects) {
      const p = JSON.parse(row.data);
      let changed = false;
      for (const meta of p.chapters || []) {
        const cRow = db.prepare('SELECT data, word_count FROM chapters WHERE project_id = ? AND n = ?').get(p.id, meta.n);
        if (!cRow) continue;
        const ch = JSON.parse(cRow.data);
        let st = ch.status || 'planned';
        if (Number(cRow.word_count) > 0 && (st === 'planned' || !st)) {
          st = ch.review ? 'reviewed' : 'drafted';
        }
        if (st !== ch.status) {
          ch.status = st;
          saveChapter(p.id, ch);
        }
        if ((!meta.status || meta.status === 'planned') && meta.status !== st) {
          meta.status = st;
          changed = true;
        }
        if (Number(meta.wordCount || 0) !== Number(cRow.word_count || 0)) {
          meta.wordCount = Number(cRow.word_count || 0);
          changed = true;
        }
      }
      if (['new', 'bible', 'outlined'].includes(p.status) && Number(p.stats?.words || 0) > 0) {
        p.status = 'writing';
        changed = true;
      }
      if (changed) saveProject(p);
    }
  } catch (e) {
    console.error('[store] 状态修复失败：', e.message);
  }
}

function backfillHashes() {
  try {
    const rows = db.prepare('SELECT id, data FROM projects').all();
    for (const row of rows) {
      const p = JSON.parse(row.data);
      if (!p.bible) continue;
      let dirty = false;
      if (!p.bibleHash) {
        p.bibleHash = shortHash(JSON.stringify(p.bible));
        dirty = true;
      }
      if (p.volumes?.length && !p.volumesBibleHash) {
        p.volumesBibleHash = p.bibleHash;
        dirty = true;
      }
      if (dirty) saveProject(p);
    }
  } catch (e) {
    console.error('[store] 圣经版本回填失败：', e.message);
  }
}

/* ---------------- 迁移包（项目级导入导出） ---------------- */

export function exportBundle(id) {
  const project = getProject(id);
  if (!project) throw new Error('项目不存在');
  const chapters = project.chapters.map((m) => getChapter(id, m.n)).filter(Boolean);
  return {
    format: 'novel-forge-bundle',
    version: 1,
    exportedAt: nowISO(),
    project,
    chapters,
    memory: getMemory(id),
    materials: getMaterials(id),
    evals: getEvals(id),
  };
}

export function importBundle(bundle, { titleSuffix = '' } = {}) {
  if (!bundle || bundle.format !== 'novel-forge-bundle') throw new Error('不是有效的墨炉项目包');
  const base = emptyProject({ title: bundle.project?.title || '导入作品' });
  const project = {
    ...base,
    ...bundle.project,
    id: uid('p'),
    title: `${bundle.project?.title || '导入作品'}${titleSuffix}`,
    createdAt: nowISO(),
    updatedAt: nowISO(),
    chapters: [],
    settings: { ...base.settings, ...(bundle.project?.settings || {}) },
    lengthPlan: { ...base.lengthPlan, ...(bundle.project?.lengthPlan || {}) },
    intro: normalizeIntro(bundle.project?.intro) || base.intro,
    references: Array.isArray(bundle.project?.references) ? bundle.project.references : [],
    craftCards: Array.isArray(bundle.project?.craftCards) ? bundle.project.craftCards : [],
    stats: { words: 0, cost: 0, calls: 0, chapters: 0, approved: 0 },
    status: bundle.project?.status === 'new' ? 'writing' : (bundle.project?.status || 'writing'),
    source: bundle.project?.source || 'imported',
  };
  saveProject(project);

  for (const ch of bundle.chapters || []) {
    if (ch?.n == null) continue;
    saveChapter(project.id, { ...ch });
    project.chapters.push({
      n: ch.n, title: ch.title || `第${ch.n}章`, volumeN: ch.volumeN || 1,
      status: ch.status || 'drafted', stale: false, fingerprint: ch.fingerprint || [],
      scores: ch.review?.scores || null, composite: ch.review?.composite ?? null,
      purpose: ch.outline?.purpose || '', createdAt: ch.createdAt || nowISO(),
    });
  }
  project.chapters.sort((a, b) => a.n - b.n);
  if (project.chapters.length && !(project.volumes || []).length) {
    const maxN = Math.max(...project.chapters.map((x) => x.n));
    project.volumes = [{
      n: 1, title: '已导入', goal: '承接已有正文与设定，保持人物与文风连续',
      ladder: [], keyEvents: [], endHook: '',
      fromChapter: 1, toChapter: maxN, plannedChapters: maxN,
    }];
    project.lengthPlan = { ...project.lengthPlan, targetChapters: Math.max(project.lengthPlan?.targetChapters || 0, maxN) };
    project.chapters.forEach((c) => { c.volumeN = 1; });
  }
  saveProject(project);
  saveMemory(project.id, bundle.memory || emptyMemory());
  saveMaterials(project.id, bundle.materials || []);
  saveEvals(project.id, bundle.evals || { cases: [], runs: [] });
  return getProject(project.id);
}

/* ---------------- 统计 / 维护 ---------------- */

export function dbStats() {
  const sizeOf = (f) => (fs.existsSync(f) ? fs.statSync(f).size : 0);
  const size = sizeOf(DB_FILE) + sizeOf(`${DB_FILE}-wal`) + sizeOf(`${DB_FILE}-shm`);
  const q = (sql) => Number(db.prepare(sql).get()?.c || 0);
  return {
    file: DB_FILE,
    sizeBytes: size,
    projects: q('SELECT COUNT(*) c FROM projects'),
    chapters: q('SELECT COUNT(*) c FROM chapters'),
    jobs: q('SELECT COUNT(*) c FROM jobs'),
    words: Number(db.prepare('SELECT COALESCE(SUM(word_count),0) c FROM chapters').get().c || 0),
  };
}

export function vacuum() {
  db.exec('VACUUM');
  return dbStats();
}

export function backupTo(file) {
  try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch {}
  const buf = fs.readFileSync(DB_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  return { file, sizeBytes: buf.length };
}

export { db };
