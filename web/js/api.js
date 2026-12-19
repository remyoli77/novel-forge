const BASE = '/api';

async function request(path, opts = {}) {
  const res = await fetch(BASE + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!res.ok || (data.ok === false && data.error)) {
    if (data.ok === false && data.error) throw new Error(data.error);
    throw new Error(`${res.status} ${text.slice(0, 200)}`);
  }
  return data;
}

export const api = {
  get: (p) => request(p),
  post: (p, body = {}) => request(p, { method: 'POST', body }),
  patch: (p, body = {}) => request(p, { method: 'PATCH', body }),
  put: (p, body = {}) => request(p, { method: 'PUT', body }),
  del: (p) => request(p, { method: 'DELETE' }),

  projects: () => request('/projects'),
  createProject: (b) => request('/projects', { method: 'POST', body: b }),
  project: (id) => request(`/projects/${id}`),
  patchProject: (id, b) => request(`/projects/${id}`, { method: 'PATCH', body: b }),
  deleteProject: (id) => request(`/projects/${id}`, { method: 'DELETE' }),

  templates: () => request('/templates'),
  themeInstant: (b) => request('/theme/instant', { method: 'POST', body: b }),
  namingInstant: (b, opts = {}) => request('/naming/instant', { method: 'POST', body: b, ...opts }),
  namingTrend: (b) => request('/naming/trend', { method: 'POST', body: b }),
  namingPool: () => request('/naming/pool'),
  namingSearch: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null));
    return request(`/naming/search?${qs.toString()}`);
  },
  namingFeedback: (b) => request('/naming/feedback', { method: 'POST', body: b }),
  platforms: () => request('/platforms'),
  models: () => request('/models'),
  fetchModels: (b) => request('/models/fetch', { method: 'POST', body: b }),
  systemStats: () => request('/system/stats'),
  vacuum: () => request('/system/vacuum', { method: 'POST' }),
  backup: (file) => request('/system/backup', { method: 'POST', body: { file } }),
  importPreview: (b) => request('/import/preview', { method: 'POST', body: b }),
  importText: (b) => request('/import/text', { method: 'POST', body: b }),
  importBundle: (b) => request('/import/bundle', { method: 'POST', body: b }),
  importArchive: (b) => request('/import/archive', { method: 'POST', body: b }),
  exportBundleUrl: (id) => `${BASE}/export/bundle/${id}`,
  exportAllUrl: () => `${BASE}/export/all`,
  config: () => request('/config'),
  saveConfig: (b) => request('/config', { method: 'PUT', body: b }),
  authorSuggest: () => request('/author-profile/suggest'),
  techniques: () => request('/techniques'),
  sourceUsage: (id) => request(`/projects/${id}/source-usage`),
  compliance: (id, platform) => request(`/projects/${id}/compliance${platform ? `?platform=${encodeURIComponent(platform)}` : ''}`),
  sensitiveWords: () => request('/sensitive-words'),
  saveSensitiveWords: (words) => request('/sensitive-words', { method: 'PUT', body: { words } }),
  aiDisclosure: (id) => request(`/projects/${id}/ai-disclosure`),
  saveAiDisclosure: (id, b) => request(`/projects/${id}/ai-disclosure`, { method: 'PUT', body: b }),
  coverUrl: (id, params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
    return `${BASE}/projects/${id}/cover${q ? `?${q}` : ''}`;
  },
  rankingParse: (b) => request('/ranking/parse', { method: 'POST', body: b }),
  rankingSave: (b) => request('/ranking/save', { method: 'POST', body: b }),
  rankings: () => request('/ranking'),
  delRanking: (id) => request(`/ranking/${id}`, { method: 'DELETE' }),
  mcpStatus: () => request('/mcp/status'),
  mcpEnable: (enabled) => request('/mcp/enable', { method: 'POST', body: { enabled } }),
  mcpReveal: () => request('/mcp/reveal-token', { method: 'POST' }),
  mcpRotate: () => request('/mcp/rotate-token', { method: 'POST' }),
  mcpAudit: () => request('/mcp/audit'),
  addAnnotation: (id, n, b) => request(`/projects/${id}/chapters/${n}/annotations`, { method: 'POST', body: b }),
  patchAnnotation: (id, n, annId, b) => request(`/projects/${id}/chapters/${n}/annotations/${annId}`, { method: 'PATCH', body: b }),
  delAnnotation: (id, n, annId) => request(`/projects/${id}/chapters/${n}/annotations/${annId}`, { method: 'DELETE' }),
  batchChapters: (id, b) => request(`/projects/${id}/jobs`, { method: 'POST', body: b }),
  themePool: (source = '') => request(`/themes/pool${source ? `?source=${encodeURIComponent(source)}` : ''}`),
  themePoolMaterials: (b) => request('/themes/pool/materials', { method: 'POST', body: b }),
  themePoolGenerate: (b) => request('/themes/pool/generate', { method: 'POST', body: b }),
  themePoolDelete: (b) => request('/themes/pool', { method: 'DELETE', body: b }),
  namingThemeFeedback: (b) => request('/naming/theme-feedback', { method: 'POST', body: b }),
  namingAdopt: (b) => request('/naming/adopt', { method: 'POST', body: b }),
  ping: () => request('/ping'),
  pingDraft: (b) => request('/ping', { method: 'POST', body: b }),

  directions: (id, premise, opts = {}) => request(`/projects/${id}/directions`, { method: 'POST', body: { premise, ...opts } }),
  chatTurn: (b) => request('/chat', { method: 'POST', body: b }),
  /** 书稿助手流式接口：逐行读取 plan / progress 事件，最后返回 result；兼容非流式返回 */
  chatTurnStream: async (body, onEvent) => {
    const res = await fetch(BASE + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, stream: true }),
    });
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
    const ctype = res.headers.get('content-type') || '';
    if (!ctype.includes('ndjson')) return res.json();
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let result = null;
    const processLine = (raw) => {
      const line = raw.trim();
      if (!line) return;
      let ev;
      try { ev = JSON.parse(line); } catch { return; }
      if (ev.type === 'ping') return;
      if (ev.type === 'result') result = ev;
      else if (ev.type === 'error') throw new Error(ev.error || '助手处理失败');
      else if (onEvent) onEvent(ev);
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 1);
        processLine(line);
      }
    }
    buf += dec.decode();
    if (buf.trim()) {
      for (const line of buf.split('\n')) processLine(line);
    }
    if (!result) throw new Error('助手没有返回结果');
    return result;
  },
  diagnose: (id) => request(`/projects/${id}/diagnose`),
  trial: () => request('/trial'),
  trialSeed: () => request('/trial/seed', { method: 'POST', body: {} }),
  library: () => request('/library'),
  libraryCheck: () => request('/library/check', { method: 'POST', body: {} }),
  libraryOpenRoot: () => request('/library/open-root', { method: 'POST', body: {} }),
  libraryWrite: (id) => request(`/library/${id}/write`, { method: 'POST', body: {} }),
  libraryRead: (id) => request(`/library/${id}`),
  libraryDelete: (id) => request(`/library/${id}`, { method: 'DELETE' }),
  libraryOpen: (id) => request(`/library/${id}/open`, { method: 'POST', body: {} }),
  bible: (id, direction) => request(`/projects/${id}/bible`, { method: 'POST', body: { direction } }),
  bibleFromText: (id) => request(`/projects/${id}/bible/from-text`, { method: 'POST', body: {} }),
  generateRulebook: (id) => request(`/projects/${id}/rulebook/generate`, { method: 'POST', body: {} }),
  generateThemeCard: (id) => request(`/projects/${id}/theme-card/generate`, { method: 'POST', body: {} }),
  voiceTest: (id, n = 0) => request(`/projects/${id}/voice-test`, { method: 'POST', body: { n } }),
  generateVoiceCards: (id) => request(`/projects/${id}/voice-cards/generate`, { method: 'POST', body: {} }),
  checkRulebook: (id, b = {}) => request(`/projects/${id}/rulebook/check`, { method: 'POST', body: b }),
  relabelRulebook: (id) => request(`/projects/${id}/rulebook/relabel`, { method: 'POST', body: {} }),
  recomputeRuleStates: (id) => request(`/projects/${id}/rulebook/recompute`, { method: 'POST', body: {} }),
  volumes: (id) => request(`/projects/${id}/volumes`, { method: 'POST' }),

  chapters: (id) => request(`/projects/${id}/chapters`),
  chapter: (id, n) => request(`/projects/${id}/chapters/${n}`),
  saveChapter: (id, n, b) => request(`/projects/${id}/chapters/${n}`, { method: 'PATCH', body: b }),
  outline: (id, n) => request(`/projects/${id}/chapters/${n}/outline`, { method: 'POST' }),
  repairOutline: (id, n, b = {}) => request(`/projects/${id}/chapters/${n}/outline/repair`, { method: 'POST', body: b }),
  write: (id, n, b = {}) => request(`/projects/${id}/chapters/${n}/write`, { method: 'POST', body: b }),
  continue: (id, n, b = {}) => request(`/projects/${id}/chapters/${n}/continue`, { method: 'POST', body: b }),
  review: (id, n) => request(`/projects/${id}/chapters/${n}/review`, { method: 'POST' }),
  repair: (id, n, b = {}) => request(`/projects/${id}/chapters/${n}/repair`, { method: 'POST', body: b }),
  rewrite: (id, n, b) => request(`/projects/${id}/chapters/${n}/rewrite`, { method: 'POST', body: b }),
  chronicle: (id, n) => request(`/projects/${id}/chapters/${n}/chronicle`, { method: 'POST' }),
  approve: (id, n) => request(`/projects/${id}/chapters/${n}/approve`, { method: 'POST' }),
  reopenPreview: (id, n) => request(`/projects/${id}/chapters/${n}/reopen-preview`),
  reopen: (id, n) => request(`/projects/${id}/chapters/${n}/reopen`, { method: 'POST' }),
  delChapter: (id, n) => request(`/projects/${id}/chapters/${n}`, { method: 'DELETE' }),
  trash: (id) => request(`/projects/${id}/trash`),
  restoreTrash: (id, trashId) => request(`/projects/${id}/trash/${trashId}/restore`, { method: 'POST' }),
  purgeTrash: (id, b = {}) => request(`/projects/${id}/trash`, { method: 'DELETE', body: b }),
  deai: (id, n) => request(`/projects/${id}/chapters/${n}/deai`, { method: 'POST', body: {} }),
  reader: (id, n) => request(`/projects/${id}/chapters/${n}/reader`, { method: 'POST', body: {} }),
  detect: (id, n) => request(`/projects/${id}/chapters/${n}/detect`, { method: 'POST', body: {} }),
  versions: (id, n) => request(`/projects/${id}/chapters/${n}/versions`),
  commits: (id, n) => request(`/projects/${id}/chapters/${n}/commits`),
  versionText: (id, n, v) => request(`/projects/${id}/chapters/${n}/versions?v=${v}`),
  restore: (id, n, v) => request(`/projects/${id}/chapters/${n}/versions`, { method: 'POST', body: { restore: v } }),
  abCompare: (id, n, a, b) => request(`/projects/${id}/chapters/${n}/ab`, { method: 'POST', body: { a, b } }),
  abWrite: (id, n, b = {}) => request(`/projects/${id}/chapters/${n}/ab-write`, { method: 'POST', body: b }),
  abFeedback: (id, n, b) => request(`/projects/${id}/chapters/${n}/ab/feedback`, { method: 'POST', body: b }),

  memory: (id) => request(`/projects/${id}/memory`),
  reviewRules: (id) => request(`/projects/${id}/review-rules`),
  saveReviewRules: (id, rules) => request(`/projects/${id}/review-rules`, { method: 'PUT', body: { rules } }),
  styleStats: (id) => request(`/projects/${id}/style-stats`),
  memoryAction: (id, b) => request(`/projects/${id}/memory`, { method: 'POST', body: b }),
  impact: (id, b) => request(`/projects/${id}/impact`, { method: 'POST', body: b }),
  context: (id, n) => request(`/projects/${id}/context?n=${n}`),
  chain: (id) => request(`/projects/${id}/chain`),
  style: (id, n) => request(`/projects/${id}/style?n=${n}`),
  analyzeStyle: (id, b = {}) => request(`/projects/${id}/style/analyze`, { method: 'POST', body: b }),

  materials: (id) => request(`/projects/${id}/materials`),
  references: (id) => request(`/projects/${id}/references`),
  analyzeReference: (id, b) => request(`/projects/${id}/references/analyze`, { method: 'POST', body: b }),
  delReference: (id, rid) => request(`/projects/${id}/references/${rid}`, { method: 'DELETE' }),
  craftCards: (id) => request(`/projects/${id}/craft-cards`),
  addCraftCard: (id, b) => request(`/projects/${id}/craft-cards`, { method: 'POST', body: b }),
  dedupeCraftCards: (id) => request(`/projects/${id}/craft-cards/dedupe`, { method: 'POST', body: {} }),
  delCraftCard: (id, cid) => request(`/projects/${id}/craft-cards/${cid}`, { method: 'DELETE' }),
  ocr: (id, image) => request(`/projects/${id}/ocr`, { method: 'POST', body: { image } }),
  addMaterial: (id, b) => request(`/projects/${id}/materials`, { method: 'POST', body: b }),
  delMaterial: (id, mid) => request(`/projects/${id}/materials?id=${mid}`, { method: 'DELETE' }),
  search: (id, q) => request(`/projects/${id}/search?q=${encodeURIComponent(q)}`),

  jobs: (id) => request(`/projects/${id}/jobs`),
  batchPlan: (id, b) => request(`/projects/${id}/batch-plan`, { method: 'POST', body: b }),
  createJob: (id, b) => request(`/projects/${id}/jobs`, { method: 'POST', body: b }),
  pauseJob: (jid) => request(`/jobs/${jid}/pause`, { method: 'POST' }),
  resumeJob: (jid) => request(`/jobs/${jid}/resume`, { method: 'POST' }),
  cancelJob: (jid) => request(`/jobs/${jid}/cancel`, { method: 'POST' }),

  eval: (id) => request(`/projects/${id}/eval`),
  addCase: (id, b) => request(`/projects/${id}/eval/cases`, { method: 'POST', body: b }),
  delCase: (id, cid) => request(`/projects/${id}/eval/cases/${cid}`, { method: 'DELETE' }),
  regression: (id, b = {}) => request(`/projects/${id}/eval/regression`, { method: 'POST', body: b }),
  exportUrl: (id, fmt = 'md') => `${BASE}/projects/${id}/export?format=${fmt}`,
  platformCheck: (id, params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/projects/${id}/platform/check?${q}`);
  },
  platformExportUrl: (id, params = {}) => `${BASE}/projects/${id}/platform/export?${new URLSearchParams(params).toString()}`,
};
