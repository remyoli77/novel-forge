import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ROOT, getConfig, saveConfig, listProjects, getProject, saveProject, createProject, deleteProject,
  getChapter, saveChapter, getMemory, saveMemory, getMaterials, saveMaterials,
  getEvals, saveEvals, getJobs, chapterStats, deleteChapter, exportBundle, importBundle,
  dbStats, vacuum, backupTo, bibleSettingsStale, settingsFingerprint, chapterSyncStatus, listChapterCommits,
  resolvedModelMap,
  listThemePool, themePoolCounts, deleteThemePool,
  listChapterTrash, restoreChapterTrash, purgeChapterTrash, reopenPreview,
  listRankings, saveRanking, deleteRanking,
} from './store.mjs';
import { synthesizeThemeSeeds } from './themePool.mjs';
import { generateNamingCandidates, extractTrendGenes, namingStats, listNamingItems, searchNamingCards, feedbackNaming, rejectThemeCard, recordAdoptedTitle } from './naming.mjs';
import { buildCoverSvg, COVER_PALETTES } from './cover.mjs';
import { parseRanking, summarizeRanking } from './ranking.mjs';
import { TECHNIQUES, TECHNIQUE_TYPES } from './techniques.mjs';
import { handleMcpRequest, mcpStatus, setMcpEnabled, rotateMcpToken, mcpAuditLog, revealMcpToken } from './mcp.mjs';
import { SSEHub, nowISO, uid, countWords, truncate, estimateTokens, shortHash, normalizeRulebook, cleanBookTitle } from './util.mjs';
import { composeTemplate, GENRE_LIST, STYLE_LIST, POV_LIST, TENSE_LIST, PLATFORM_LIST, ARCHETYPE_LIST, GENRES, STYLES, DIRECTION_ANGLES } from './templates.mjs';
import * as A from './agents.mjs';
import { JobRunner, buildBootstrapSteps, buildChapterSteps, buildBatchWriteSteps, buildOutlineSteps } from './pipeline.mjs';
import { assembleContext, search as searchMemory, impactAnalysis, applyChronicle } from './memory.mjs';
import { addCase, listCases, removeCase, runRegression, costReport, evaluateLocally, qualityReport } from './eval.mjs';
import { ping } from './llm.mjs';
import { PROVIDER_PRESETS, ROLE_LIST, allKnownModels, fetchProviderModels } from './models.mjs';
import { splitChapters, guessTitle, guessPremise } from './importer.mjs';
import { buildEpub, buildDocx, buildMarkdown, buildPlain, buildPlatformPackage } from './export.mjs';
import * as Studio from './studio.mjs';
import * as Library from './library.mjs';
import * as Trial from './trial.mjs';
import * as Assistant from './assistant.mjs';
import { PLATFORM_PROFILES, getPlatformProfile, checkPlatformExport, complianceReport, DEFAULT_SENSITIVE_WORDS } from './platforms.mjs';
import { buildRenameMap, applyCharacterRename } from './rename.mjs';
import { analyzeText, buildProfile, compareStyle, rhythmFlags } from './style.mjs';
import { validateRulebook, validateOutlineRules, validateOutlineRuleMath, ledgerBreach, recomputeRuleStates } from './rulebook.mjs';
import { validateOutlineContinuity } from './continuity.mjs';
import { resolveReviewRules, validateReviewRules, compactReviewRules, evaluateDeterministicRules, summarizeRuleResults } from './rules.mjs';
import { computeStyleStats, styleStatsBlock, styleDeviations } from './stylestat.mjs';
import { detectPlatform, platformCompatSummary } from './platforms-llm.mjs';
import { auditChain } from './chain.mjs';
import { analyzeReference, dedupeCraftCards, dedupeExistingCards } from './reference.mjs';
import { ocrDataUrl } from './ocr.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(ROOT, 'web');
const DATA_BACKUP = path.join(ROOT, 'data', 'backups');
fs.mkdirSync(DATA_BACKUP, { recursive: true });
const PORT = Number(process.env.PORT || 4477);

const hub = new SSEHub();
const runner = new JobRunner(hub);

/* ---------------- helpers ---------------- */

function send(res, status, data, headers = {}) {
  const isBuffer = Buffer.isBuffer(data);
  const body = isBuffer ? data : (typeof data === 'string' ? data : JSON.stringify(data));
  res.writeHead(status, {
    'Content-Type': isBuffer
      ? 'application/octet-stream'
      : (typeof data === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8'),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

const ok = (res, data) => send(res, 200, { ok: true, ...data });
const fail = (res, status, message, extra = {}) => send(res, status, { ok: false, error: message, ...extra });

const BODY_LIMIT = 40 * 1024 * 1024;

async function body(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (c) => {
      if (tooBig) return;
      size += c.length;
      if (size > BODY_LIMIT) {
        tooBig = true;
        chunks.length = 0;
        reject(new Error('内容过大（上限 40MB）'));
        // 继续把剩余请求体读掉再回错误，直接 destroy 会让客户端只看到连接重置
        req.resume();
        setTimeout(() => req.destroy(), 2000).unref();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooBig) return;
      if (!chunks.length) return resolve({});
      // 必须整体解码：逐块 toString 会把跨 64KB 边界的中文截成 U+FFFD
      const raw = Buffer.concat(chunks).toString('utf8');
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('JSON 解析失败')); }
    });
    req.on('error', reject);
  });
}

function requireProject(id) {
  const p = getProject(id);
  if (!p) { const e = new Error('项目不存在'); e.status = 404; throw e; }
  return p;
}

function chapterSummaryMeta(p) {
  const stats = chapterStats(p.id);
  return p.chapters.map((m) => {
    const s = stats.get(m.n) || {};
    return {
      ...m,
      purpose: s.purpose || m.purpose || '',
      hasOutline: !!s.hasOutline,
      wordCount: s.wordCount || 0,
      versionCount: s.versionCount || 0,
      currentVersion: m.currentVersion || 0,
      flags: s.flags || 0,
      metrics: m.metrics || null,
    };
  });
}

/* ---------------- static ---------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

function serveStatic(req, res, urlPath) {
  let rel;
  try { rel = decodeURIComponent(urlPath.split('?')[0]); } catch { return fail(res, 400, 'bad path'); }
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.join(WEB, rel);
  if (!file.startsWith(WEB)) return fail(res, 403, 'forbidden');
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (!path.extname(file)) {
      const index = path.join(WEB, 'index.html');
      if (fs.existsSync(index)) {
        res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' });
        return res.end(fs.readFileSync(index));
      }
    }
    return fail(res, 404, 'not found');
  }
  const ext = path.extname(file);
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
  if (ext === '.html' || ext === '.js' || ext === '.css') headers['Cache-Control'] = 'no-store';
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
}

/* ---------------- routes ---------------- */

async function handle(req, res, url) {
  const { pathname } = url;
  const method = req.method;

  if (pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(`event: hello\ndata: ${JSON.stringify({ at: nowISO() })}\n\n`);
    hub.add(res);
    const timer = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 25000);
    req.on('close', () => clearInterval(timer));
    return;
  }

  /* 只读 MCP：标准端点 /mcp（JSON-RPC 2.0 over HTTP） */
  if (pathname === '/mcp') {
    if (method === 'POST') {
      let input = null;
      try { input = await body(req); } catch { input = null; }
      const r = handleMcpRequest({ headers: req.headers, body: input, remote: req.socket?.remoteAddress || '' });
      return send(res, r.status, r.body === null ? '' : JSON.stringify(r.body), {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
    }
    if (method === 'GET') {
      return send(res, 200, JSON.stringify({ ok: true, ...mcpStatus() }), { 'Content-Type': 'application/json; charset=utf-8' });
    }
    return send(res, 405, JSON.stringify({ ok: false, error: '只支持 POST /mcp' }), { 'Content-Type': 'application/json; charset=utf-8' });
  }

  if (!pathname.startsWith('/api/')) return serveStatic(req, res, pathname);

  const seg = pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const [a, b, c, d, e, f] = seg;

  /* --- health / config / templates --- */
  if (a === 'health' && method === 'GET') return ok(res, { at: nowISO(), provider: getConfig().provider });
  if (a === 'ping' && method === 'GET') return ok(res, await ping());
  if (a === 'ping' && method === 'POST') {
    const input = await body(req);
    return ok(res, await ping(input));
  }

  // 新建长篇：随机主题 → AI 判断 + 书名 + 一句话设定（不挂项目，不需要项目 id）
  if (a === 'theme' && b === 'instant' && method === 'POST') {
    const input = await body(req);
    const r = await A.generateThemeInstant({
      theme: input.theme,
      genre: input.genre,
      platform: input.platform,
      themeGenre: input.themeGenre,
      mustWords: Array.isArray(input.tags) ? input.tags : input.mustWords,
      titleStyle: input.titleStyle || input.namingStyle || '',
    });
    return ok(res, r);
  }

  // 命名基因库：3 个候选 / 只换书名 / 只换设定
  if (a === 'naming' && b === 'instant' && method === 'POST') {
    const input = await body(req);
    const r = await generateNamingCandidates({
      genre: input.genre,
      platform: input.platform,
      pov: input.pov,
      style: Array.isArray(input.style) ? input.style : [],
      count: Number(input.count) || 3,
      mode: input.mode || 'full',
      current: input.current || {},
      recent: Array.isArray(input.recent) ? input.recent : [],
      titleStyle: input.titleStyle || input.namingStyle || 'hybrid',
      skipPool: !!input.skipPool,
    });
    return ok(res, r);
  }

  if (a === 'naming' && b === 'trend' && method === 'POST') {
    const input = await body(req);
    const r = await extractTrendGenes({
      text: input.text,
      platform: input.platform,
      label: input.label,
    });
    return ok(res, r);
  }

  if (a === 'naming' && b === 'feedback' && method === 'POST') {
    const input = await body(req);
    return ok(res, feedbackNaming(input));
  }

  if (a === 'naming' && b === 'theme-feedback' && method === 'POST') {
    const input = await body(req);
    return ok(res, rejectThemeCard({
      id: input.id,
      ids: input.ids,
      seedIds: input.seedIds,
      remove: input.action !== 'skip',
    }));
  }

  if (a === 'naming' && b === 'adopt' && method === 'POST') {
    const input = await body(req);
    return ok(res, recordAdoptedTitle({
      title: input.title,
      premise: input.premise,
      genre: input.genre,
      platform: input.platform,
      seedIds: input.seedIds,
      themeId: input.themeId,
    }));
  }

  if (a === 'naming' && b === 'search' && method === 'GET') {
    const url = new URL(req.url, 'http://127.0.0.1');
    return ok(res, searchNamingCards({
      q: url.searchParams.get('q') || '',
      genre: url.searchParams.get('genre') || '',
      platform: url.searchParams.get('platform') || '',
      source: url.searchParams.get('source') || '',
      limit: Number(url.searchParams.get('limit')) || 30,
    }));
  }

  if (a === 'naming' && b === 'pool' && method === 'GET') {
    return ok(res, {
      ...namingStats(),
      items: listNamingItems().slice(0, 80).map((x) => ({
        id: x.id, source: x.source, kind: x.kind, shape: x.shape,
        motifs: x.motifs, conflict: x.conflict, tone: x.tone,
        examples: x.examples?.slice(0, 1) || [], tags: x.tags,
      })),
    });
  }

  if (a === 'config') {
    if (method === 'GET') {
      const cfg = getConfig();
      return ok(res, {
        config: {
          ...cfg,
          apiKey: cfg.apiKey ? '••••' + cfg.apiKey.slice(-4) : '',
          connections: (cfg.connections || []).map(({ apiKey, ...c }) => c),
          detector: { ...cfg.detector, apiKey: cfg.detector?.apiKey ? '••••' + cfg.detector.apiKey.slice(-4) : '' },
        },
        hasKey: !!cfg.apiKey,
        resolved: resolvedModelMap(cfg),
      });
    }
    if (method === 'PUT' || method === 'POST') {
      const patch = await body(req);
      if (patch.apiKey && String(patch.apiKey).startsWith('••••')) delete patch.apiKey;
      if (patch.detector?.apiKey && String(patch.detector.apiKey).startsWith('••••')) delete patch.detector.apiKey;
      const saved = saveConfig(patch);
      return ok(res, {
        config: {
          ...saved,
          apiKey: saved.apiKey ? '••••' + saved.apiKey.slice(-4) : '',
          connections: (saved.connections || []).map(({ apiKey, ...c }) => c),
          detector: { ...saved.detector, apiKey: saved.detector?.apiKey ? '••••' + saved.detector.apiKey.slice(-4) : '' },
        },
        hasKey: !!saved.apiKey,
        resolved: resolvedModelMap(saved),
      });
    }
  }

  if (a === 'author-profile' && b === 'suggest' && method === 'GET') {
    const projects = listProjects().map((p) => getProject(p.id)).filter(Boolean);
    const tally = (values) => {
      const map = new Map();
      for (const v of values) if (v) map.set(v, (map.get(v) || 0) + 1);
      return [...map.entries()].sort((x, y) => y[1] - x[1]);
    };
    const one = (items) => (items.length ? items[0][0] : '');
    const genreRows = tally(projects.map((p) => p.genre));
    const styleRows = tally(projects.flatMap((p) => p.styles || []));
    const povRows = tally(projects.map((p) => p.pov));
    const tenseRows = tally(projects.map((p) => p.tense));
    const platformRows = tally(projects.map((p) => p.platform));
    const words = projects.map((p) => Number(p.lengthPlan?.wordsPerChapter) || 0).filter((n) => n > 0).sort((x, y) => x - y);
    const medianWords = words.length
      ? (words.length % 2 ? words[(words.length - 1) / 2] : Math.round((words[words.length / 2 - 1] + words[words.length / 2]) / 2))
      : 0;
    const label = (list, id) => list.find((x) => x.id === id)?.label || id;
    const suggestion = {
      genres: genreRows.slice(0, 2).map(([id]) => label(GENRE_LIST, id)).join('、'),
      style: styleRows.slice(0, 2).map(([id]) => label(STYLE_LIST, id)).join('、'),
      pov: one(povRows),
      tense: one(tenseRows),
      platform: one(platformRows),
      wordsPerChapter: medianWords,
      taboos: '',
      notes: '',
    };
    return ok(res, {
      suggestion,
      evidence: {
        projects: projects.length,
        genres: genreRows.slice(0, 5).map(([id, count]) => ({ id, label: label(GENRE_LIST, id), count })),
        styles: styleRows.slice(0, 5).map(([id, count]) => ({ id, label: label(STYLE_LIST, id), count })),
        pov: povRows.slice(0, 3).map(([id, count]) => ({ id, label: label(POV_LIST, id), count })),
        tense: tenseRows.slice(0, 3).map(([id, count]) => ({ id, label: label(TENSE_LIST, id), count })),
        platform: platformRows.slice(0, 3).map(([id, count]) => ({ id, label: label(PLATFORM_LIST, id), count })),
        wordsPerChapter: medianWords,
      },
    });
  }

  if (a === 'models' && b === 'fetch' && method === 'POST') {
    const input = await body(req);
    const cfg = getConfig();
    const conn = (cfg.connections || []).find((c) => c.id === input.connectionId)
      || (cfg.connections || []).find((c) => c.id === cfg.activeConnectionId)
      || (cfg.connections || [])[0];
    const baseUrl = input.baseUrl || conn?.baseUrl || cfg.baseUrl;
    const provider = input.provider || conn?.provider || cfg.provider;
    const apiKey = input.apiKey || conn?.apiKey || cfg.apiKey;
    const headers = { ...(conn?.headers || {}), ...(input.headers || {}) };
    if (provider === 'mock') {
      return ok(res, { models: [{ id: 'mock-forge-1', label: 'Mock 演练模型' }], source: 'mock', baseUrl });
    }
    try {
      const fetched = await fetchProviderModels({ baseUrl, apiKey, headers });
      return ok(res, { ...fetched, baseUrl });
    } catch (e) {
      const preset = PROVIDER_PRESETS.find((p) => p.baseUrl === baseUrl)
        || PROVIDER_PRESETS.find((p) => p.id === provider);
      return ok(res, {
        models: (preset?.models || []).map((m) => ({
          id: m.id, label: m.label || m.id,
          ...(m.note ? { description: m.note } : {}),
          ...(m.free ? { free: true, freeSource: 'preset' } : {}),
        })),
        source: 'preset',
        baseUrl,
        warning: `拉取失败，已用内置清单：${e.message}`,
      });
    }
  }

  if (a === 'models' && method === 'GET') {
    const cfg = getConfig();
    // 每个接入附平台能力摘要，设置页可提示“这个平台不支持什么”
    const connections = (cfg.connections || []).map(({ apiKey: _k, ...c }) => ({
      ...c,
      compat: platformCompatSummary({ baseUrl: c.baseUrl, model: c.defaultModel || c.models?.writer || '' }),
      platform: detectPlatform({ baseUrl: c.baseUrl, model: c.defaultModel || c.models?.writer || '' }).id,
    }));
    return ok(res, {
      presets: PROVIDER_PRESETS,
      roles: ROLE_LIST,
      models: allKnownModels(cfg.modelList),
      current: (({ apiKey, connections: _c, ...rest }) => ({ ...rest }))(cfg),
      connections,
      hasKey: !!cfg.apiKey,
      resolved: resolvedModelMap(cfg),
      platforms: connections.map((c) => ({ id: c.id, name: c.name, platform: c.platform, compat: c.compat })),
    });
  }

  if (a === 'system' && b === 'stats' && method === 'GET') {
    return ok(res, { stats: dbStats() });
  }
  if (a === 'system' && b === 'vacuum' && method === 'POST') {
    return ok(res, { stats: vacuum() });
  }
  if (a === 'system' && b === 'backup' && method === 'POST') {
    const input = await body(req);
    let file = path.join(DATA_BACKUP, `novel-forge-${Date.now()}.db`);
    if (input.file) {
      const name = path.basename(String(input.file).trim());
      if (!name || name === '.' || name === '..' || !/^[A-Za-z0-9._-]{1,120}$/.test(name)) {
        return fail(res, 400, '备份文件名不合法（仅允许文件名，禁止路径穿越）');
      }
      const target = path.resolve(DATA_BACKUP, name);
      const rel = path.relative(path.resolve(DATA_BACKUP), target);
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
        return fail(res, 400, '备份路径越界');
      }
      file = target;
    }
    return ok(res, backupTo(file));
  }

  if (a === 'templates' && method === 'GET') {
    return ok(res, {
      genres: GENRE_LIST, styles: STYLE_LIST, povs: POV_LIST, tenses: TENSE_LIST,
      platforms: PLATFORM_LIST, archetypes: ARCHETYPE_LIST, directionAngles: DIRECTION_ANGLES,
      genreDetail: GENRES, styleDetail: STYLES,
    });
  }

  /* --- 全局主题池 --- */
  if (a === 'themes' && b === 'pool') {    if (method === 'GET') {
      const source = String(url.searchParams.get('source') || '');
      return ok(res, { items: listThemePool({ source }), counts: themePoolCounts() });
    }
    if (method === 'DELETE') {
      const input = await body(req);
      return ok(res, deleteThemePool({ ids: Array.isArray(input.ids) ? input.ids : [], source: input.source || '' }));
    }
    if (c === 'materials' && method === 'POST') {
      const input = await body(req);
      const p = input.projectId ? requireProject(input.projectId) : null;
      if (!p) return fail(res, 400, '缺少 projectId（主题种子从素材库灵感卡提炼）');
      const r = synthesizeThemeSeeds(p, { refTitle: input.refTitle || '', limit: Number(input.limit) || 12 });
      return ok(res, r);
    }
    if (c === 'generate' && method === 'POST') {
      const input = await body(req);
      const p = requireProject(input.projectId);
      const job = runner.create(p.id, {
        type: 'theme_pool',
        title: 'AI 补充主题池',
        steps: [{
          id: 'theme_pool', label: '生成主题并去重入池',
          params: { genres: input.genres, platforms: input.platforms, count: input.count },
        }],
      });
      return ok(res, { job });
    }
  }

  if (a === 'platforms' && method === 'GET') {
    return ok(res, { platforms: PLATFORM_PROFILES });
  }

  if (a === 'techniques' && method === 'GET') {
    return ok(res, { techniques: TECHNIQUES, types: TECHNIQUE_TYPES });
  }

  /* 只读 MCP（默认关闭，需显式开启 + Bearer token） */
  if (a === 'mcp') {
    if (method === 'GET' && b === 'status') return ok(res, mcpStatus());
    if (method === 'GET' && b === 'audit') return ok(res, { audit: mcpAuditLog() });
    if (method === 'POST' && b === 'enable') {
      const input = await body(req);
      const st = setMcpEnabled(input.enabled !== false);
      // 开启时顺带返回一次完整 token，方便用户立刻粘贴到外部 Agent
      return ok(res, st.enabled ? { ...st, token: revealMcpToken().token } : st);
    }
    if (method === 'POST' && b === 'reveal-token') return ok(res, revealMcpToken());
    if (method === 'POST' && b === 'rotate-token') {
      const st = rotateMcpToken();
      return ok(res, { ...st, token: revealMcpToken().token });
    }
  }

  /* 敏感词 / 高风险词库（可维护，跨项目） */
  if (a === 'sensitive-words') {
    if (method === 'GET') {
      const cfg = getConfig();
      return ok(res, { words: cfg.sensitiveWords || [], defaults: DEFAULT_SENSITIVE_WORDS });
    }
    if (method === 'PUT' || method === 'POST') {
      const input = await body(req);
      const list = (Array.isArray(input.words) ? input.words : [])
        .map((x) => String(x || '').trim()).filter(Boolean).slice(0, 300);
      const cfg = saveConfig({ sensitiveWords: list });
      return ok(res, { words: cfg.sensitiveWords || [] });
    }
  }


  /* 市场扫榜：只解析用户手动粘贴的榜单文本，不抓页面 */
  if (a === 'ranking') {
    if (method === 'POST' && b === 'parse') {
      const input = await body(req);
      const parsed = parseRanking(input.text || '', { platformHint: input.platform || '' });
      return ok(res, { ...parsed, summary: summarizeRanking(parsed.items) });
    }
    if (method === 'POST' && b === 'save') {
      const input = await body(req);
      const parsed = parseRanking(input.text || '', { platformHint: input.platform || '' });
      if (!parsed.items.length) return fail(res, 400, parsed.warnings[0] || '没有可保存的条目');
      const rows = listRankings();
      const entry = {
        id: uid('rk'),
        at: nowISO(),
        label: String(input.label || `${parsed.platform || '榜单'}-${parsed.items.length}条`).slice(0, 40),
        platform: parsed.platform || '',
        items: parsed.items,
        summary: summarizeRanking(parsed.items),
      };
      saveRanking(entry);
      return ok(res, { entry, total: rows.length + 1 });
    }
    if (method === 'GET') {
      return ok(res, { entries: listRankings() });
    }
    if (method === 'DELETE' && b) {
      return ok(res, { deleted: deleteRanking(b) });
    }
  }

  /* --- 导入与迁移 --- */
  if (a === 'import' && b === 'preview' && method === 'POST') {
    const input = await body(req);
    const sp = splitChapters(input.content || '', { fallbackTitle: input.title || '正文' });
    return ok(res, {
      title: input.title || guessTitle({ filename: input.filename, chapters: sp.chapters, raw: input.content || '' }),
      detected: sp.detected,
      totalChars: sp.totalChars,
      chapters: sp.chapters.map((c) => ({ n: c.n, title: c.title, chars: countWords(c.text) })),
    });
  }

  if (a === 'import' && b === 'text' && method === 'POST') {
    const input = await body(req);
    let chapters = Array.isArray(input.chapters) && input.chapters.length
      ? input.chapters
      : splitChapters(input.content || '', { fallbackTitle: input.title || '正文' }).chapters;
    chapters = chapters.filter((c) => (c.text || '').trim());
    if (!chapters.length) return fail(res, 400, '没有可导入的正文');

    const title = (input.title || '').trim() || guessTitle({ filename: input.filename, chapters, raw: input.content || '' });
    const project = createProject({
      title,
      premise: input.premise || guessPremise(chapters),
      genre: input.genre, styles: input.styles, pov: input.pov, platform: input.platform,
      lengthPlan: { targetChapters: chapters.length, volumes: 1, ...(input.wordsPerChapter ? { wordsPerChapter: input.wordsPerChapter } : {}) },
      source: 'imported',
    });
    project.volumes = [{
      n: 1, title: '已导入', goal: '承接已有正文与设定，保持人物与文风连续',
      ladder: [], keyEvents: [], endHook: '',
      fromChapter: 1, toChapter: chapters.length, plannedChapters: chapters.length,
    }];
    project.status = 'writing';
    project.chapters = [];
    project.note = input.filename ? `从 ${input.filename} 导入` : '存量作品导入';
    saveProject(project);

    let idx = 0;
    for (const c of chapters) {
      idx++;
      const n = Number(c.n) || idx;
      const text = String(c.text || '').trim();
      const chTitle = (c.title || '').trim() || `第${n}章`;
      saveChapter(project.id, {
        n, title: chTitle, text, outline: null, status: 'approved',
        versions: [{ v: 1, at: nowISO(), source: 'import', note: '导入原文', text, words: countWords(text) }],
        currentVersion: 1, flags: [], metrics: null,
      });
      project.chapters.push({
        n, title: chTitle, volumeN: 1, status: 'approved', stale: false,
        fingerprint: [], scores: null, purpose: '', createdAt: nowISO(),
      });
    }
    project.chapters.sort((x, y) => x.n - y.n);
    try {
      const sample = project.chapters.slice(0, 3)
        .map((m) => getChapter(project.id, m.n)?.text || '')
        .filter(Boolean).join('\n\n');
      if (sample.trim()) project.styleProfile = buildProfile(analyzeText(sample), { source: 'import' });
    } catch {}
    saveProject(project);

    const jobs = [];
    if (input.autoMemory !== false) {
      const limit = Number(input.memoryLimit) || 0;
      const list = limit > 0 ? project.chapters.slice(0, limit) : project.chapters;
      const targets = list.map((x) => x.n);
      const CHUNK = 80;
      const chunks = [];
      for (let i = 0; i < targets.length; i += CHUNK) chunks.push(targets.slice(i, i + CHUNK));
      chunks.forEach((chunk, idx) => {
        const steps = [];
        if (idx === 0) {
          steps.push({ id: 'import_characters', label: '识别主要人物并建立人物卡' });
          steps.push({ id: 'import_bible', label: '从正文反推全书圣经' });
        }
        for (const n of chunk) steps.push({ id: 'chronicle', label: `第${n}章：建立摘要与状态`, params: { n } });
        jobs.push(runner.create(project.id, {
          type: 'import-memory',
          title: `导入后建立记忆（${idx + 1}/${chunks.length}）`,
          steps,
          params: { chapterCount: project.chapters.length, from: chunk[0], to: chunk[chunk.length - 1] },
        }));
      });
    }
    return ok(res, {
      project: { id: project.id, title: project.title, chapters: project.chapters.length },
      job: jobs[0] || null,
      jobs: jobs.map((j) => ({ id: j.id, title: j.title })),
    });
  }

  if (a === 'import' && b === 'bundle' && method === 'POST') {
    const input = await body(req);
    if (!input.bundle) return fail(res, 400, '缺少项目包');
    const project = importBundle(input.bundle, { titleSuffix: input.titleSuffix || '' });
    return ok(res, { project: { id: project.id, title: project.title, chapters: project.chapters.length } });
  }

  if (a === 'import' && b === 'archive' && method === 'POST') {
    const input = await body(req);
    const list = input.archive?.projects || input.bundles || [];
    if (!Array.isArray(list) || !list.length) return fail(res, 400, '压缩包中没有项目');
    const imported = [];
    const errors = [];
    for (const bundle of list) {
      try {
        const p = importBundle(bundle, { titleSuffix: input.titleSuffix || '' });
        imported.push({ id: p.id, title: p.title, chapters: p.chapters.length });
      } catch (e) {
        errors.push({ title: bundle?.project?.title || '未知', error: e.message });
      }
    }
    return ok(res, { projects: imported, errors });
  }

  if (a === 'export' && b === 'bundle' && c && method === 'GET') {
    const bundle = exportBundle(c);
    const filename = encodeURIComponent(`${bundle.project.title}.novelforge.json`);
    return send(res, 200, JSON.stringify(bundle), {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename*=UTF-8''${filename}`,
    });
  }

  if (a === 'export' && b === 'all' && method === 'GET') {
    const archive = {
      format: 'novel-forge-archive', version: 1, exportedAt: nowISO(),
      projects: listProjects().map((p) => exportBundle(p.id)),
    };
    return send(res, 200, JSON.stringify(archive), {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': "attachment; filename*=UTF-8''novel-forge-archive.json",
    });
  }

  /* --- 对话：新书=开书策划（设定卡）；带 projectId=书稿助手；带 action=直接执行指定动作（自动处理冲突用） --- */
  if (a === 'chat' && !b && method === 'POST') {
    const input = await body(req);
    if (input.projectId) {
      const pid = String(input.projectId);
      const execute = (onEvent) => input.action
        ? Assistant.assistantActionTurn({ projectId: pid, action: input.action, runner, onEvent })
        : Assistant.assistantTurn({ projectId: pid, messages: input.messages, runner, onEvent });
      if (input.stream) {
        // NDJSON 流：先推 plan / progress（让对话里能看到处理中与当前阶段），定期发 ping 保活，最后推 result
        res.writeHead(200, {
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Accel-Buffering': 'no',
        });
        let closed = false;
        const sendEvent = (obj) => { if (closed) return; try { res.write(`${JSON.stringify({ ok: true, ...obj })}\n`); } catch {} };
        const hb = setInterval(() => sendEvent({ type: 'ping', ts: Date.now() }), 15000);
        req.on('close', () => { closed = true; clearInterval(hb); });
        try {
          const r = await execute(sendEvent);
          sendEvent({ type: 'result', ...r });
        } catch (e) {
          sendEvent({ type: 'error', ok: false, error: e.message || String(e), status: e.status || 500 });
        } finally {
          clearInterval(hb);
        }
        if (!closed) res.end();
        return;
      }
      const r = await execute(null);
      return ok(res, r);
    }
    const r = await Studio.chatBookTurn({ messages: input.messages });
    return ok(res, r);
  }

  /* --- 作品库：落盘目录 --- */
  if (a === 'library') {
    if (!b && method === 'GET') return ok(res, Library.listWorks());
    if (b === 'check' && method === 'POST') return ok(res, Library.checkRoot());
    if (b === 'open-root' && method === 'POST') return ok(res, Library.openRootFolder());
    if (b && method === 'POST' && c === 'write') return ok(res, Library.writeWork(b));
    if (b && method === 'GET' && !c) return ok(res, Library.readWork(b));
    if (b && method === 'DELETE' && !c) return ok(res, Library.deleteWork(b));
    if (b && method === 'POST' && c === 'open') return ok(res, Library.openWorkFolder(b));
  }

  /* --- 试用模式：载入随包示例书（不调用模型） --- */
  if (a === 'trial') {
    if (!b && method === 'GET') return ok(res, Trial.trialStatus());
    if (b === 'seed' && method === 'POST') return ok(res, Trial.seedTrial());
  }

  /* --- projects --- */
  if (a === 'projects' && !b) {
    if (method === 'GET') return ok(res, { projects: listProjects() });
    if (method === 'POST') {
      const input = await body(req);
      if (!input.premise && !input.title) return fail(res, 400, '请至少填写一句话设定或书名');
      const p = createProject(input);
      return ok(res, { project: p });
    }
  }

  if (a === 'projects' && b) {
    const id = b;

    if (!c) {
      if (method === 'GET') {
        const p = requireProject(id);
        return ok(res, { project: { ...p, bibleStale: bibleSettingsStale(p), chapters: chapterSummaryMeta(p) } });
      }
      if (method === 'PATCH' || method === 'PUT') {
        const p = requireProject(id);
        const patch = await body(req);
        const beforeBible = p.bible ? JSON.parse(JSON.stringify(p.bible)) : null;
        const allowed = ['title', 'premise', 'genre', 'styles', 'namingStyle', 'pov', 'tense', 'platform', 'archetypes', 'lengthPlan', 'bible', 'volumes', 'settings', 'materialTags', 'intro', 'status', 'reviewRules'];
        for (const k of allowed) if (patch[k] !== undefined) p[k] = patch[k];
        if (patch.title !== undefined) p.title = cleanBookTitle(p.title) || '未命名长篇';

        let rename = null;
        if (patch.bible !== undefined) {
          if (beforeBible) {
            const map = buildRenameMap(beforeBible, p.bible);
            if (map.size) rename = applyCharacterRename(p, map);
          }
          // 新加入圣经但记忆里没有的角色，补一张最小人物卡
          const mem = getMemory(id);
          const names = [...new Set([
            p.bible?.protagonist?.name,
            ...(p.bible?.cast || []).map((x) => x.name),
            ...(p.bible?.castNames || []),
          ].filter(Boolean))];
          let memDirty = false;
          for (const name of names) {
            if (!mem.characters.find((x) => x.name === name)) {
              mem.characters.push({ id: uid('ch'), name, role: '角色', state: {}, anchors: [] });
              memDirty = true;
            }
          }
          if (memDirty) saveMemory(id, mem);
          p.bibleHash = shortHash(JSON.stringify(p.bible || {}));
          p.bibleSourceHash = settingsFingerprint(p);
          p.bibleUpdatedAt = nowISO();
          if (rename) p.volumesBibleHash = p.bibleHash;
        }
        saveProject(p);
        return ok(res, { project: { ...p, bibleStale: bibleSettingsStale(p) }, rename });
      }
      if (method === 'DELETE') {
        await runner.cancelProject(id);
        deleteProject(id);
        return ok(res, { deleted: true });
      }
    }

    /* 当前作品的只读体检（助手与右侧面板共用）：规则/大纲冲突、低分章节、暂停任务 */
    if (c === 'diagnose' && !d && method === 'GET') {
      requireProject(id);
      return ok(res, Assistant.diagnoseProject(id, { runner }));
    }

    /* chapters */
    if (c === 'chapters' && !d) {
      const p = requireProject(id);
      if (method === 'GET') return ok(res, { chapters: chapterSummaryMeta(p) });
      if (method === 'POST') {
        const input = await body(req);
        const n = Number(input.n) || (p.chapters.length ? Math.max(...p.chapters.map((x) => x.n)) + 1 : 1);
        const meta = A.ensureChapterMeta(p, n);
        if (input.title) meta.title = input.title;
        // 追加章节时把末尾卷与总章数一起延长，避免大纲/写作落在卷区间外
        if (p.volumes?.length) {
          const last = p.volumes[p.volumes.length - 1];
          if (n > last.toChapter) {
            const delta = n - last.toChapter;
            last.toChapter = n;
            last.plannedChapters = (last.plannedChapters || 0) + delta;
            meta.volumeN = last.n;
          }
        }
        p.lengthPlan = { ...(p.lengthPlan || {}), targetChapters: Math.max(Number(p.lengthPlan?.targetChapters) || 0, n) };
        saveProject(p);
        return ok(res, { chapter: getChapter(id, n), meta });
      }
    }

    if (c === 'chapters' && d) {
      const n = Number(d);
      const p = requireProject(id);
      const ch = getChapter(id, n);
      const meta = p.chapters.find((x) => x.n === n);

      if (!e) {
        if (method === 'GET') {
          if (!ch) return fail(res, 404, '章节不存在');
          const sync = chapterSyncStatus(id, ch);
          return ok(res, {
            chapter: { ...ch, commit: sync.commit, memoryStale: sync.memoryStale, commitStale: sync.commitStale },
            meta,
            prevTail: truncate(getChapter(id, n - 1)?.text || '', 700, true),
          });
        }
        if (method === 'PATCH') {
          const input = await body(req);
          if (!ch) return fail(res, 404, '章节不存在');
          const wasApproved = ch.status === 'approved';
          const wasReviewed = ch.status === 'reviewed';
          let textChanged = false;
          if (input.text !== undefined) {
            textChanged = input.text !== ch.text;
            ch.text = input.text;
            ch.wordCount = countWords(ch.text);
            if (textChanged) {
              ch.versions = ch.versions || [];
              if (input.snapshot !== false) {
                const v = ch.versions.length + 1;
                ch.versions.push({ v, at: nowISO(), source: 'manual', note: input.note || '人工编辑', text: ch.text, words: ch.wordCount });
                ch.currentVersion = v;
              }
              const mem = getMemory(id);
              const { flags, metrics } = evaluateLocally({ project: p, chapter: ch, text: ch.text, memory: mem });
              ch.flags = flags;
              ch.metrics = metrics;
            }
          }
          if (input.title !== undefined) { ch.title = input.title; if (meta) meta.title = input.title; }
          if (input.outline !== undefined) {
            ch.outline = input.outline;
            const mem = getMemory(id);
            if (p.bible?.rulebook) {
              const math = validateOutlineRuleMath(p, ch, { memory: mem });
              ch.outline.ruleAudit = {
                ok: math.ok, issues: math.issues, prior: math.prior || null,
                next: math.next || null, source: math.source || '',
              };
            }
            ch.outline.continuityAudit = validateOutlineContinuity(p, ch, { memory: mem });
            ch.outline.recapAudit = { issues: A.recapIssues(p, n, ch.outline, mem) };
            if (meta && wasApproved) meta.stale = true;
          }
          // 正文变了：已定稿/已审校都不再成立，降级为草稿，等重新审校/定稿
          if (textChanged && (wasApproved || wasReviewed)) {
            ch.status = 'drafted';
            ch.review = null;
            if (meta) { meta.scores = null; meta.composite = null; }
          }
          saveChapter(id, ch);
          if (meta) {
            meta.status = ch.status || meta.status;
            meta.wordCount = ch.wordCount;
            if (textChanged && wasApproved) meta.stale = true;
          }
          saveProject(p);
          const sync = chapterSyncStatus(id, ch);
          return ok(res, { chapter: { ...ch, commit: sync.commit, memoryStale: sync.memoryStale, commitStale: sync.commitStale }, meta });
        }
        if (method === 'DELETE') {
          deleteChapter(id, n);
          p.chapters = p.chapters.filter((x) => x.n !== n);
          saveProject(p);
          return ok(res, { deleted: true, trashed: true });
        }
      }

      /* chapter actions */
      if (e === 'outline' && f === 'repair' && method === 'POST') {
        const input = await body(req);
        const r = await A.regenerateOutlineForRuleConflict(p, n, { maxAttempts: Number(input.maxAttempts) || 3 });
        saveProject(p);
        return ok(res, r);
      }

      if (e === 'outline' && !f && method === 'POST') {
        const r = await A.generateOutline(p, n);
        saveProject(p);
        return ok(res, { outline: r.outline, context: r.context, usage: r.usage, cost: r.cost });
      }

      if (e === 'write' && method === 'POST') {
        const input = await body(req);
        const postSteps = [];
        if (input.review !== false && input.chronicle !== false) {
          postSteps.push({ id: 'postprocess', label: `第${n}章：审校并登记记忆`, params: { n } });
        } else {
          if (input.review !== false) postSteps.push({ id: 'review', label: `第${n}章：审校`, params: { n } });
          if (input.chronicle !== false) postSteps.push({ id: 'chronicle', label: `第${n}章：登记记忆`, params: { n } });
        }
        const job = runner.create(id, {
          type: 'chapter', title: `生成第${n}章`,
          steps: [
            ...(ch?.outline ? [] : [{ id: 'outline', label: `第${n}章：生成大纲`, params: { n } }]),
            { id: 'write', label: `第${n}章：生成正文${Number(input.drafts) > 1 ? `（${input.drafts}稿选优）` : ''}`, params: { n, drafts: Number(input.drafts) || 1 } },
            ...postSteps,
            { id: 'drift', label: `第${n}章：主线贴合检测`, params: { n } },
          ],
        });
        return ok(res, { job });
      }

      if (e === 'continue' && method === 'POST') {
        const input = await body(req);
        const job = runner.create(id, {
          type: 'continue', title: `续写第${n}章`,
          steps: [{ id: 'continue', label: `第${n}章：续写`, params: { n, words: input.words || 700 } }],
        });
        return ok(res, { job });
      }

      if (e === 'repair' && method === 'POST') {
        const input = await body(req);
        const p = requireProject(id);
        const r = await A.repairFromReview(p, n, { maxIssues: input.maxIssues || 3 });
        return ok(res, r);
      }

      if (e === 'annotations') {
        const p = requireProject(id);
        const ch = getChapter(id, n);
        if (!ch) return fail(res, 404, '章节不存在');
        ch.annotations = Array.isArray(ch.annotations) ? ch.annotations : [];
        if (method === 'POST' && !f) {
          const input = await body(req);
          const text = String(input.text || '').trim();
          if (!text) return fail(res, 400, '批注内容不能为空');
          const item = { id: uid('an'), at: nowISO(), text: text.slice(0, 300), quote: String(input.quote || '').slice(0, 120), resolved: false };
          ch.annotations.push(item);
          saveChapter(id, ch);
          return ok(res, { annotation: item, annotations: ch.annotations });
        }
        if (f) {
          const idx = ch.annotations.findIndex((a) => a.id === f);
          if (idx < 0) return fail(res, 404, '批注不存在');
          if (method === 'PATCH') {
            const input = await body(req);
            ch.annotations[idx].resolved = input.resolved !== false;
            ch.annotations[idx].resolvedAt = input.resolved !== false ? nowISO() : null;
            saveChapter(id, ch);
            return ok(res, { annotation: ch.annotations[idx], annotations: ch.annotations });
          }
          if (method === 'DELETE') {
            const [removed] = ch.annotations.splice(idx, 1);
            saveChapter(id, ch);
            return ok(res, { removed: removed?.id || '', annotations: ch.annotations });
          }
        }
      }

      if (e === 'reopen-preview' && method === 'GET') {
        return ok(res, { preview: reopenPreview(id, n) });
      }
      if (e === 'reopen' && method === 'POST') {
        const p = requireProject(id);
        const ch = getChapter(id, n);
        if (!ch) return fail(res, 404, '章节不存在');
        const wasApproved = ch.status === 'approved';
        ch.status = 'drafted';
        saveChapter(id, ch);
        const meta = p.chapters.find((x) => x.n === n);
        if (meta) {
          meta.status = 'drafted';
          if (wasApproved) {
            meta.stale = true;
            meta.scores = null;
            meta.composite = null;
          }
        }
        saveProject(p);
        const sync = chapterSyncStatus(id, ch);
        return ok(res, {
          chapter: { ...ch, commit: sync.commit, memoryStale: sync.memoryStale, commitStale: sync.commitStale },
          meta, preview: reopenPreview(id, n),
        });
      }

      if (e === 'review' && method === 'POST') {
        const r = await A.reviewChapter(p, n);
        saveProject(p);
        return ok(res, { review: r.review, flags: r.flags, usage: r.usage, cost: r.cost });
      }

      if (e === 'rewrite' && method === 'POST') {
        const input = await body(req);
        const r = await A.rewriteSelection(p, n, input);
        saveProject(p);
        return ok(res, { text: r.text, note: r.note, usage: r.usage, cost: r.cost });
      }

      if (e === 'chronicle' && method === 'POST') {
        const r = await A.chronicleChapter(p, n, { force: true });
        saveProject(p);
        return ok(res, { memory: r.memory, extracted: r.extracted });
      }

      if (e === 'detect' && method === 'POST') {
        const dcfg = getConfig().detector || {};
        if (!dcfg.url) return fail(res, 400, '未配置外部 AI 检测器：设置 → 高级参数 → 检测器 URL');
        const ch = getChapter(id, n);
        if (!ch?.text) return fail(res, 400, '本章没有正文');
        let payload;
        try {
          const r = await fetch(dcfg.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(dcfg.apiKey ? { Authorization: `Bearer ${dcfg.apiKey}` } : {}) },
            body: JSON.stringify({ text: ch.text }),
            signal: AbortSignal.timeout(30000),
          });
          const text = await r.text();
          if (!r.ok) return fail(res, 502, `检测器返回 ${r.status}：${text.slice(0, 120)}`);
          payload = JSON.parse(text);
        } catch (e) {
          return fail(res, 502, `检测器调用失败：${e.message}`);
        }
        const findScore = (obj, depth = 0) => {
          if (!obj || typeof obj !== 'object' || depth > 4) return null;
          for (const [k, v] of Object.entries(obj)) {
            if (typeof v === 'number' && /score|prob|ai/i.test(k)) return v;
            if (v && typeof v === 'object') {
              const found = findScore(v, depth + 1);
              if (found != null) return found;
            }
          }
          return null;
        };
        let score = findScore(payload);
        if (score == null) return fail(res, 502, '检测器返回中没有找到分数字段（score/ai_score/probability）');
        if (score > 1) score = score / 100;
        score = Math.round(score * 1000) / 1000;
        const threshold = Number(dcfg.threshold) || 0.5;
        return ok(res, {
          score, threshold, flagged: score >= threshold,
          textLength: ch.text.length,
          raw: JSON.stringify(payload).slice(0, 400),
        });
      }

      if (e === 'reader' && method === 'POST') {
        const r = await A.readerReview(p, n);
        saveProject(p);
        return ok(res, r);
      }

      if (e === 'ab' && !f && method === 'POST') {
        const input = await body(req);
        const r = await A.compareVersions(p, n, input.a, input.b);
        saveProject(p);
        return ok(res, r);
      }

      if (e === 'ab-write' && method === 'POST') {
        const input = await body(req);
        const r = await A.abWriteDraft(p, n, { modelB: input.modelB || '', extraInstruction: input.extraInstruction || '' });
        saveProject(p);
        return ok(res, r);
      }

      if (e === 'ab' && f === 'feedback' && method === 'POST') {
        const input = await body(req);
        const r = await A.recordAbFeedback(p, n, { userWinner: input.userWinner, modelWinner: input.modelWinner });
        return ok(res, r);
      }

      if (e === 'deai' && method === 'POST') {
        const r = await A.rewriteAiParagraphs(p, n);
        saveProject(p);
        return ok(res, { ...r, text: undefined });
      }

      if (e === 'approve' && method === 'POST') {
        if (!ch?.text) return fail(res, 400, '没有正文可定稿');
        ch.status = 'approved';
        ch.versions = ch.versions || [];
        const v = ch.versions.length + 1;
        ch.versions.push({ v, at: nowISO(), source: 'approved', note: '定稿', text: ch.text, words: ch.wordCount, scores: ch.review?.scores || null });
        ch.currentVersion = v;
        saveChapter(id, ch);
        if (meta) { meta.status = 'approved'; meta.stale = false; }
        saveProject(p);
        // 定稿后强制重登记记忆：正文可能在审校后被改过，旧摘要会失真
        let job = null;
        const pending = runner.list(id).find((j) =>
          ['running', 'queued'].includes(j.status) &&
          j.steps.some((st) => st.id === 'chronicle' && st.params?.n === n));
        if (!pending) {
          job = runner.create(id, {
            type: 'chronicle', title: `第${n}章：定稿后更新记忆`,
            steps: [{ id: 'chronicle', label: `第${n}章：更新摘要与状态`, params: { n } }],
          });
        }
        // 定稿即落盘作品库（有正文才写；失败不影响定稿）
        try { Library.autoWriteWork(id); } catch {}
        return ok(res, { chapter: ch, meta, job });
      }

      if (e === 'commits' && method === 'GET') {
        return ok(res, { commits: listChapterCommits(id, n), sync: chapterSyncStatus(id, ch) });
      }

      if (e === 'versions') {
        if (method === 'GET') {
          const vNum = Number(url.searchParams.get('v'));
          if (vNum) {
            const one = (ch?.versions || []).find((x) => Number(x.v) === vNum);
            if (!one) return fail(res, 404, '版本不存在');
            return ok(res, { version: one, currentVersion: ch?.currentVersion || 0 });
          }
          const full = url.searchParams.get('full') === '1';
          return ok(res, {
            versions: (ch?.versions || []).map(({ text, ...rest }) => (full ? { ...rest, text } : { ...rest, preview: truncate(text, 120) })),
            currentVersion: ch?.currentVersion || 0,
          });
        }
        if (method === 'POST') {
          const input = await body(req);
          if (input.restore) {
            const updated = A.restoreVersion(p, n, Number(input.restore));
            saveProject(p);
            return ok(res, { chapter: updated });
          }
          if (input.text !== undefined) {
            const r = A.addVersion(p, n, { text: input.text, source: input.source || 'manual', note: input.note || '' });
            saveProject(p);
            return ok(res, { chapter: r.chapter, version: { ...r.version, text: undefined } });
          }
        }
      }
    }

    /* 回收站 */
    if (c === 'trash' && !e) {
      requireProject(id);
      if (method === 'GET') return ok(res, { trash: listChapterTrash(id) });
      if (method === 'DELETE') {
        const input = await body(req);
        return ok(res, purgeChapterTrash(id, { trashId: input.trashId || '', all: input.all === true }));
      }
    }
    if (c === 'trash' && e === 'restore' && method === 'POST') {
      requireProject(id);
      const r = restoreChapterTrash(id, d);
      if (!r.ok) return fail(res, 400, r.error);
      return ok(res, r);
    }

    /* style */
    if (c === 'style' && d === 'analyze' && method === 'POST') {
      const p = requireProject(id);
      const input = await body(req);
      let sample = String(input.sample || '');
      let source = 'sample';
      if (!sample) {
        const n = Number(input.n) || 0;
        if (n) {
          sample = getChapter(id, n)?.text || '';
          source = `chapter:${n}`;
        } else {
          sample = p.chapters.slice(0, 3)
            .map((m) => getChapter(id, m.n)?.text || '')
            .filter(Boolean).join('\n\n');
          source = 'first-3';
        }
      }
      if (!sample.trim()) return fail(res, 400, '没有可用于分析的正文');
      const metrics = analyzeText(sample);
      p.styleProfile = buildProfile(metrics, { source });
      saveProject(p);
      return ok(res, { profile: p.styleProfile, metrics });
    }

    if (c === 'style' && method === 'GET') {
      const p = requireProject(id);
      const n = Number(url.searchParams.get('n')) || 0;
      const text = n ? (getChapter(id, n)?.text || '') : '';
      const metrics = analyzeText(text);
      return ok(res, {
        metrics,
        profile: p.styleProfile || null,
        deviations: compareStyle(metrics, p.styleProfile),
        rhythm: rhythmFlags(metrics),
      });
    }

    /* 规则系统（设定圣经的操作层） */
    if (c === 'rulebook' && d === 'generate' && method === 'POST') {
      const p = requireProject(id);
      const r = await A.generateRulebook(p);
      saveProject(p);
      return ok(res, r);
    }

    if (c === 'theme-card' && d === 'generate' && method === 'POST') {
      const p = requireProject(id);
      const r = await A.generateThemeCard(p);
      saveProject(p);
      return ok(res, r);
    }

    if (c === 'voice-test' && method === 'POST') {
      const input = await body(req);
      const p = requireProject(id);
      const r = await A.blindVoiceTest(p, Number(input.n) || 0);
      saveProject(p);
      return ok(res, r);
    }

    if (c === 'voice-cards' && d === 'generate' && method === 'POST') {
      const p = requireProject(id);
      const r = await A.generateVoiceCards(p);
      saveProject(p);
      return ok(res, r);
    }

    if (c === 'rulebook' && d === 'check' && method === 'POST') {
      const p = requireProject(id);
      const input = await body(req);
      const rb = input.rulebook !== undefined ? normalizeRulebook(input.rulebook) : (p.bible?.rulebook || null);
      const projectForCheck = { ...p, bible: { ...(p.bible || {}), rulebook: rb } };
      const n = Number(input.n) || 0;
      const chapter = n ? getChapter(id, n) : null;
      const bibleReport = validateRulebook(projectForCheck);
      const outlineReport = chapter ? validateOutlineRules(projectForCheck, chapter) : { ok: true, issues: [] };
      const mathReport = chapter ? validateOutlineRuleMath(projectForCheck, chapter, { memory: getMemory(id) }) : { ok: true, issues: [], expected: null };
      const breach = chapter ? ledgerBreach(projectForCheck, n) : null;
      const continuityReport = chapter ? validateOutlineContinuity(projectForCheck, chapter, { memory: getMemory(id) }) : { ok: true, issues: [] };
      const issues = [
        ...bibleReport.issues.map((x) => ({ ...x, scope: 'bible' })),
        ...outlineReport.issues.map((x) => ({ ...x, scope: 'outline' })),
        ...(mathReport.issues || []).map((x) => ({ ...x, scope: 'math' })),
        ...(continuityReport.issues || []).map((x) => ({ ...x, scope: 'continuity' })),
      ];
      return ok(res, {
        ok: bibleReport.ok && outlineReport.ok && mathReport.ok && continuityReport.ok,
        issues,
        bible: bibleReport,
        outline: outlineReport,
        math: { ok: mathReport.ok, issues: mathReport.issues, prior: mathReport.prior, next: mathReport.next, source: mathReport.source },
        continuity: continuityReport,
        ledgerBreach: breach,
        ledgerBroken: breach?.committed ? breach.states : [],
      });
    }

    if (c === 'rulebook' && d === 'relabel' && method === 'POST') {
      const p = requireProject(id);
      if (!p.bible?.rulebook?.state?.length) return fail(res, 400, '还没有规则卡，先生成规则卡再整理');
      const active = runner.list(id).find((j) => ['running', 'queued'].includes(j.status));
      if (active) return fail(res, 409, `任务「${active.title}」正在进行，等它结束再整理规则卡（避免写到一半标签变了）`);
      const r = await A.relabelRulebook(p);
      p.bible.rulebook = r.rulebook;
      saveProject(p);
      return ok(res, r);
    }

    if (c === 'rulebook' && d === 'recompute' && method === 'POST') {
      const p = requireProject(id);
      const r = recomputeRuleStates(p);
      return ok(res, r);
    }

    /* memory */
    if (c === 'directions' && method === 'POST') {
      const input = await body(req);
      const p = requireProject(id);
      const premise = input.premise || p.premise;
      if (!premise) return fail(res, 400, '请先写一句设定');
      const r = await A.generateDirections(p, premise, {
        angles: input.angles,
        variation: input.variation || Date.now(),
      });
      p.premise = premise;
      saveProject(p);
      return ok(res, r);
    }

    if (c === 'bible' && d === 'from-text' && method === 'POST') {
      const p = requireProject(id);
      const sample = p.chapters.slice(0, 4).map((m) => getChapter(id, m.n)?.text || '').join('\n\n').slice(0, 14000);
      if (!sample.trim()) return fail(res, 400, '没有足够正文');
      const r = await A.generateBibleFromText(p, sample);
      saveProject(p);
      return ok(res, { bible: r.bible, usage: r.usage, cost: r.cost });
    }

    if (c === 'bible' && method === 'POST') {
      const input = await body(req);
      const p = requireProject(id);
      const r = await A.generateBible(p, input.direction || p._direction);
      saveProject(p);
      return ok(res, {
        bible: r.bible, retried: r.retried, unchanged: r.unchanged, rename: r.rename,
        usage: r.usage, cost: r.cost,
      });
    }

    if (c === 'volumes' && method === 'POST') {
      const p = requireProject(id);
      if (!p.bible) return fail(res, 400, '请先生成全书圣经');
      const r = await A.generateVolumes(p);
      for (const v of p.volumes) for (let n = v.fromChapter; n <= v.toChapter; n++) A.ensureChapterMeta(p, n);
      saveProject(p);
      return ok(res, { volumes: r.volumes, usage: r.usage, cost: r.cost, chapters: chapterSummaryMeta(p) });
    }

    if (c === 'review-rules') {
      const p = requireProject(id);
      if (method === 'GET') {
        const rules = resolveReviewRules(p);
        const stats = computeStyleStats({
          chapters: (p.chapters || [])
            .sort((a, b) => Number(a.n) - Number(b.n))
            .map((x) => getChapter(id, x.n)?.text || '')
            .filter(Boolean),
          titles: (p.chapters || []).map((x) => x.title).filter(Boolean),
          stopwords: (getMemory(id).characters || []).map((x) => x.name).filter(Boolean),
        });
        return ok(res, { rules, styleStats: stats });
      }
      if (method === 'PUT' || method === 'POST') {
        const input = await body(req);
        const checked = validateReviewRules(input.rules);
        if (!checked.ok) return fail(res, 400, checked.errors.join('；'));
        p.reviewRules = compactReviewRules(checked.rules);
        saveProject(p);
        return ok(res, { rules: resolveReviewRules(p), reviewRules: p.reviewRules });
      }
    }

    if (c === 'style-stats') {
      const p = requireProject(id);
      const stats = computeStyleStats({
        chapters: (p.chapters || [])
          .sort((a, b) => Number(a.n) - Number(b.n))
          .map((x) => getChapter(id, x.n)?.text || '')
          .filter(Boolean),
        titles: (p.chapters || []).map((x) => x.title).filter(Boolean),
        stopwords: (getMemory(id).characters || []).map((x) => x.name).filter(Boolean),
      });
      return ok(res, { styleStats: stats, rules: resolveReviewRules(p) });
    }

    if (c === 'memory') {
      const mem = getMemory(id);
      if (method === 'GET') {
        return ok(res, {
          memory: mem,
          stats: {
            characters: mem.characters.length, canon: mem.canon.length,
            foreshadowsOpen: (mem.foreshadows || []).filter((f) => f.status === 'open').length,
            promisesOpen: (mem.promises || []).filter((p) => p.status === 'open').length,
            summaries: mem.summaries.length, timeline: mem.timeline.length,
            factsActive: (mem.facts || []).filter((f) => f.status === 'active').length,
          },
        });
      }
      if (method === 'POST') {
        const input = await body(req);
        const { action, kind, item, id: itemId } = input;
        const listKey = { character: 'characters', canon: 'canon', location: 'locations', foreshadow: 'foreshadows', promise: 'promises', timeline: 'timeline', fact: 'facts', prop: 'props', relation: 'relations' }[kind];
        if (!listKey) return fail(res, 400, '未知记忆类型');
        mem[listKey] = mem[listKey] || [];
        if (action === 'add') {
          const item2 = { id: uid(kind.slice(0, 2)), ...item };
          if (kind === 'foreshadow') item2.status = item2.status || 'open';
          mem[listKey].push(item2);
        } else if (action === 'update') {
          const idx = mem[listKey].findIndex((x) => x.id === itemId);
          if (idx < 0) return fail(res, 404, '条目不存在');
          mem[listKey][idx] = { ...mem[listKey][idx], ...item };
        } else if (action === 'delete') {
          mem[listKey] = mem[listKey].filter((x) => {
            if (x.id != null) return x.id !== itemId;
            if (kind === 'prop') return x.name !== itemId;
            if (kind === 'relation') return `${x.from || ''}->${x.to || ''}:${x.chapter || ''}` !== itemId;
            return true;
          });
        } else if (action === 'pay') {
          const f = (mem.foreshadows || []).find((x) => x.id === itemId);
          if (f) { f.status = 'paid'; f.paidCh = input.n || f.paidCh; }
        }
        mem.revisions = [...(mem.revisions || []), { at: nowISO(), action, kind, itemId: itemId || null }].slice(-200);
        saveMemory(id, mem);
        return ok(res, { memory: mem });
      }
    }

    if (c === 'titles' && d === 'dedupe' && method === 'POST') {
      const p = requireProject(id);
      const used = new Set();
      let cleaned = 0;
      let deduped = 0;
      for (const meta of [...p.chapters].sort((a, b) => a.n - b.n)) {
        const ch = getChapter(id, meta.n);
        if (!ch) continue;
        const raw = (ch.title || meta.title || '').trim();
        const before = raw || `第${meta.n}章`;
        // 统一走 agents 里的清洗 + 查重（不再拼地点前缀）
        const next = A.uniqueChapterTitle(raw, ch.outline, meta.n, [...used]);
        used.add(next);
        if (next !== before) {
          if (A.cleanChapterTitle(before) !== before) cleaned++;
          else deduped++;
          ch.title = next;
          meta.title = next;
          if (ch.outline) ch.outline.title = next;
          saveChapter(id, ch);
        }
      }
      saveProject(p);
      return ok(res, { changed: cleaned + deduped, cleaned, deduped, total: p.chapters.length });
    }

    if (c === 'impact' && d === 'apply' && method === 'POST') {
      const input = await body(req);
      const p = requireProject(id);
      const chapters = (input.chapters || []).map(Number).filter(Boolean);
      if (input.action === 'mark') {
        for (const n of chapters) {
          const meta = p.chapters.find((x) => x.n === n);
          if (meta) meta.stale = true;
        }
        saveProject(p);
        return ok(res, { marked: chapters.length });
      }
      return fail(res, 400, '不支持的处置动作');
    }

    if (c === 'impact' && method === 'POST') {
      const input = await body(req);
      const p = requireProject(id);
      const mem = getMemory(id);
      return ok(res, impactAnalysis({ project: p, memory: mem, target: input }));
    }

    /* 链条体检：只读，检测设定→圣经→分卷→大纲→正文→记忆 是否过期 */
    if (c === 'chain' && method === 'GET') {
      const p = requireProject(id);
      const mem = getMemory(id);
      const chapters = (p.chapters || []).map((meta) => {
        const ch = getChapter(id, meta.n) || {};
        return {
          n: meta.n,
          volumeN: meta.volumeN,
          hasOutline: !!ch.outline || !!meta.hasOutline,
          outline: ch.outline || null,
          text: ch.text || '',
          wordCount: ch.wordCount || meta.wordCount || 0,
          status: ch.status || meta.status,
          outlineHashAtWrite: ch.outlineHashAtWrite || null,
        };
      });
      const audit = auditChain(p, mem, chapters, { currentSettingsHash: settingsFingerprint(p) });
      return ok(res, audit);
    }

    if (c === 'context' && method === 'GET') {
      const n = Number(url.searchParams.get('n') || 1);
      const p = requireProject(id);
      const mem = getMemory(id);
      const ch = getChapter(id, n) || { n, outline: null };
      const prev = getChapter(id, n - 1);
      const assembled = assembleContext({
        project: { ...p, chapterN: n, _prevText: truncate(prev?.text || '', 700, true) },
        memory: mem, chapter: ch, materials: getMaterials(id), config: getConfig(),
      });
      return ok(res, {
        blocks: assembled.blocks.map((b) => ({ label: b.label, tokens: b.tokens, text: b.text })),
        totalTokens: assembled.totalTokens,
        budget: assembled.budget,
        dropped: assembled.dropped,
        template: {
          genre: assembled.template.genre.label,
          styles: assembled.template.styles.map((s) => s.label),
          pov: assembled.template.pov.label,
          platform: assembled.template.platform.label,
          conflicts: assembled.template.conflicts,
          sentence: assembled.template.sentence,
          dialogue: assembled.template.dialogue,
          banned: assembled.template.banned,
        },
      });
    }

    /* 截图 OCR */
    if (c === 'ocr' && method === 'POST') {
      const p = requireProject(id);
      const input = await body(req);
      if (!input.image) return fail(res, 400, '缺少图片');
      const r = await ocrDataUrl(input.image);
      return ok(res, { ...r, projectId: p.id });
    }

    /* 参考拆书 */
    if (c === 'references') {
      const p = requireProject(id);
      if (method === 'GET' && !d) return ok(res, { references: p.references || [] });
      if (method === 'POST' && d === 'analyze') {
        const input = await body(req);
        const r = await analyzeReference(p, input);
        saveProject(p);
        return ok(res, r);
      }
      if (method === 'DELETE' && d) {
        p.references = (p.references || []).filter((x) => x.id !== d);
        p.craftCards = (p.craftCards || []).filter((x) => x.sourceRefId !== d);
        saveProject(p);
        return ok(res, { references: p.references, craftCards: p.craftCards || [] });
      }
      return fail(res, 404, '未知参考拆书接口');
    }

    if (c === 'craft-cards') {
      const p = requireProject(id);
      if (method === 'GET') return ok(res, { craftCards: p.craftCards || [] });
      if (method === 'POST' && d === 'dedupe') {
        const before = (p.craftCards || []).length;
        const r = dedupeExistingCards(p.craftCards || []);
        p.craftCards = r.cards;
        saveProject(p);
        return ok(res, { craftCards: p.craftCards, before, after: p.craftCards.length, merged: r.merged });
      }
      if (method === 'POST' && !d) {
        const input = await body(req);
        const title = String(input.title || '').trim();
        if (!title) return fail(res, 400, '卡片标题不能为空');
        const types = ['ability', 'narrative', 'fragment', 'viewpoint', 'style', 'structure', 'character', 'meme', 'hook', 'foreshadow'];
        const card = {
          id: uid('craft'),
          type: types.includes(input.type) ? input.type : 'fragment',
          title,
          summary: String(input.summary || '').trim(),
          usage: String(input.usage || '').trim(),
          tags: Array.isArray(input.tags) ? input.tags.map((x) => String(x).trim()).filter(Boolean).slice(0, 12) : [],
          sourceTitle: '手动补充',
          createdAt: nowISO(),
        };
        p.craftCards = [...(p.craftCards || []), card].slice(-300);
        saveProject(p);
        return ok(res, { card, craftCards: p.craftCards });
      }
      if (method === 'DELETE' && d) {
        p.craftCards = (p.craftCards || []).filter((x) => x.id !== d);
        saveProject(p);
        return ok(res, { craftCards: p.craftCards });
      }
      return fail(res, 404, '未知灵感卡接口');
    }

    /* materials */
    if (c === 'materials') {
      const list = getMaterials(id);
      if (method === 'GET') return ok(res, { materials: list });
      if (method === 'POST') {
        const input = await body(req);
        if (!input.title || !input.content) return fail(res, 400, '素材需要标题与内容');
        const chunks = splitMaterial(input.content, input.chunkSize || 600);
        const m = {
          id: uid('m'), title: input.title, tags: input.tags || [],
          note: input.note || '', createdAt: nowISO(),
          chunks: chunks.map((text, i) => ({ id: uid('mc'), idx: i, text })),
        };
        list.push(m);
        saveMaterials(id, list);
        return ok(res, { material: m, materials: list });
      }
      if (method === 'DELETE') {
        const mid = url.searchParams.get('id');
        saveMaterials(id, list.filter((m) => m.id !== mid));
        return ok(res, { materials: getMaterials(id) });
      }
    }

    if (c === 'search' && method === 'GET') {
      const q = url.searchParams.get('q') || '';
      const p = requireProject(id);
      const hits = searchMemory({ memory: getMemory(id), materials: getMaterials(id), craftCards: p.craftCards || [], query: q, k: 8 });
      return ok(res, { hits: hits.map((h) => ({ kind: h.kind, title: h.title, score: h.score, text: truncate(h.ref.text || h.ref.body || h.ref.summary || '', 200) })) });
    }

    if (c === 'batch-plan' && method === 'POST') {
      const p = requireProject(id);
      const input = await body(req);
      const type = input.type === 'outline' ? 'outline' : 'write';
      const from = Number(input.from) || 1;
      const to = Number(input.to) || from;
      const options = input.options || {};
      const review = options.review !== false;
      const chronicle = options.chronicle !== false;
      const drafts = Math.max(1, Math.min(3, Number(options.drafts) || 1));
      const cfg = getConfig();
      const dual = cfg.dualReview !== false;
      const range = p.chapters.filter((m) => m.n >= from && m.n <= to);
      const stats = chapterStats(p.id);
      const missingOutlines = range.filter((m) => !stats.get(m.n)?.hasOutline).length;
      const targetWords = p.lengthPlan?.wordsPerChapter || 2400;
      let calls = 0;
      let tokens = 0;
      if (type === 'outline') {
        calls = range.length;
        tokens = range.length * 3800;
      } else {
        calls = missingOutlines + range.length * (drafts + (drafts > 1 ? 1 : 0) + (review ? (dual ? 2 : 1) : 0) + (chronicle ? 1 : 0) + 1);
        tokens = missingOutlines * 3800
          + range.length * (
            (5200 + Math.round(targetWords * 1.4)) * drafts
            + (drafts > 1 ? 6000 : 0)
            + (review ? (dual ? 2 : 1) * 5000 : 0)
            + (chronicle ? 4600 : 0) + 900
          );
      }
      const inTok = Math.round(tokens * 0.72);
      const outTok = tokens - inTok;
      const pricing = { inputPerM: cfg.pricing?.inputPerM || 0, outputPerM: cfg.pricing?.outputPerM || 0 };
      const cost = (inTok / 1e6) * pricing.inputPerM + (outTok / 1e6) * pricing.outputPerM;
      // 时长按本项目最近的实测耗时估（usageLog 里有每次调用的 ms），没有足够样本才退回固定常数。
      // 真实模型一次正文 50–110 秒、固定常数 35 秒会把 20 分钟的批量说成 6 分钟。
      const medianSeconds = (re, fallback, lo, hi, minSamples = 2) => {
        const vals = (p.usageLog || [])
          .filter((e) => re.test(String(e.task || '')) && Number(e.ms) > 0)
          .slice(-80)
          .map((e) => Number(e.ms) / 1000)
          .sort((a, b) => a - b);
        if (vals.length < minSamples) return { seconds: fallback, samples: 0 };
        const mid = vals[Math.floor(vals.length / 2)];
        return { seconds: Math.round(Math.min(hi, Math.max(lo, mid))), samples: vals.length };
      };
      const draftM = medianSeconds(/^(prose|prose_draft|prose_ab|continue)$/, 35, 15, 300);
      const judgeM = medianSeconds(/^judge_drafts$/, 12, 5, 120);
      // 双审校两次调用是并行跑的，墙钟 ≈ 慢的那次；调用数/费用仍按两次算
      const reviewM = medianSeconds(/^(review|adversary|third_vote)$/, 18, 5, 120);
      const chronicleM = medianSeconds(/^chronicle$/, 12, 5, 90);
      const outlineM = medianSeconds(/^outline$/, 28, 10, 180);
      const fixedSeconds = 4;
      const reviewCalls = review ? (dual ? 2 : 1) : 0;
      const seconds = type === 'outline'
        ? (p.bible?.rulebook ? range.length : Math.ceil(range.length / 3)) * outlineM.seconds
        : missingOutlines * outlineM.seconds + range.length * (
          draftM.seconds * drafts
          + (drafts > 1 ? judgeM.seconds : 0)
          + (review ? reviewM.seconds : 0)
          + (chronicle ? chronicleM.seconds : 0)
          + fixedSeconds
        );
      return ok(res, {
        plan: {
          type, from, to, chapters: range.length, missingOutlines,
          calls, tokens, cost: Math.round(cost * 10000) / 10000,
          seconds, dualReview: dual, review, chronicle, drafts,
          pricing,
          unit: type === 'write' ? {
            draftTokens: 5200 + Math.round(targetWords * 1.4), judgeTokens: 6000,
            reviewTokens: 5000, chronicleTokens: 4600, fixedTokens: 900,
            missingOutlineTokens: 3800,
            draftSeconds: draftM.seconds, judgeSeconds: judgeM.seconds, reviewSeconds: reviewM.seconds,
            chronicleSeconds: chronicleM.seconds, outlineSeconds: outlineM.seconds, fixedSeconds,
          } : {
            outlineSeconds: outlineM.seconds,
          },
          secondsSource: (draftM.samples > 0 && reviewM.samples > 0 && chronicleM.samples > 0 && outlineM.samples > 0 && (drafts > 1 ? judgeM.samples > 0 : true)) ? 'history' : 'default',
          latencySamples: { draft: draftM.samples, review: reviewM.samples, chronicle: chronicleM.samples, outline: outlineM.samples },
          approved: range.filter((m) => m.status === 'approved').length,
          written: range.filter((m) => m.wordCount > 0).length,
        },
      });
    }

    /* jobs */
    /* 平台合规体检 */
    if (c === 'compliance' && method === 'GET') {
      const p = requireProject(id);
      const pid = url.searchParams.get('platform') || p.platform || 'general';
      const profile = getPlatformProfile(pid);
      const chapters = (p.chapters || []).map((meta) => {
        const ch = getChapter(id, meta.n);
        return { n: meta.n, title: meta.title || ch?.title || '', text: ch?.text || '', wordCount: meta.wordCount || ch?.wordCount || 0 };
      }).filter((x) => x.text.trim());
      const customWords = Array.isArray(getConfig().sensitiveWords) ? getConfig().sensitiveWords : [];
      return ok(res, complianceReport(p, chapters, profile, { customWords }));
    }

    /* AI 声明信息：记录投稿时如何声明 AI 辅助 */
    if (c === 'ai-disclosure') {
      if (method === 'GET') {
        const p = requireProject(id);
        return ok(res, { disclosure: p.aiDisclosure || null, defaults: DEFAULT_SENSITIVE_WORDS.length });
      }
      if (method === 'PUT' || method === 'POST') {
        const p = requireProject(id);
        const input = await body(req);
        p.aiDisclosure = {
          used: input.used !== false,
          scope: String(input.scope || '').slice(0, 200),
          statement: String(input.statement || '').slice(0, 500),
          updatedAt: nowISO(),
        };
        saveProject(p);
        return ok(res, { disclosure: p.aiDisclosure });
      }
    }

    /* 封面：本地 SVG 出图，3:4 竖版 */
    if (c === 'cover' && method === 'GET') {
      const p = requireProject(id);
      const w = Number(url.searchParams.get('w')) || 1200;
      const h = Math.round(w * 4 / 3);
      const svg = buildCoverSvg({
        title: url.searchParams.get('title') || p.title,
        author: url.searchParams.get('author') || p.author || '',
        genre: p.genre,
        palette: url.searchParams.get('palette') || '',
        tagline: url.searchParams.get('tagline') || '',
        width: w, height: h,
      });
      return send(res, 200, svg, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(`${p.title}-cover.svg`)}`,
      });
    }

    /* 素材 / 技法引用追踪 */
    if (c === 'source-usage' && method === 'GET') {
      const p = requireProject(id);
      const map = new Map();
      for (const meta of (p.chapters || []).slice(0, 800)) {
        const ch = getChapter(id, meta.n);
        for (const s of ch?.contextSources || []) {
          const key = `${s.kind}:${s.id}`;
          const rec = map.get(key) || { kind: s.kind, id: s.id, title: s.title || '', type: s.type || '', chapters: [] };
          if (!rec.chapters.includes(meta.n)) rec.chapters.push(meta.n);
          map.set(key, rec);
        }
      }
      const items = [...map.values()]
        .map((x) => ({ ...x, chapters: x.chapters.sort((a, b) => a - b), count: x.chapters.length }))
        .sort((a, b) => b.count - a.count);
      return ok(res, { items });
    }

    if (c === 'jobs') {
      if (method === 'GET') return ok(res, { jobs: runner.list(id) });      if (method === 'POST') {
        const input = await body(req);
        const type = input.type;
        let job;
        if (type === 'batch_review' || type === 'batch_chronicle') {
          const p = requireProject(id);
          const ns = [...new Set((Array.isArray(input.ns) ? input.ns : []).map(Number).filter((x) => x > 0))].sort((x, y) => x - y);
          if (!ns.length) return fail(res, 400, '请先选择章节');
          const steps = ns.map((n) => ({
            id: type === 'batch_review' ? 'review' : 'chronicle',
            label: type === 'batch_review' ? `第${n}章：重新审校` : `第${n}章：重算记忆`,
            params: { n },
          }));
          job = runner.create(p.id, {
            type, title: type === 'batch_review' ? `批量重审 ${ns.length} 章` : `批量重算记忆 ${ns.length} 章`,
            steps, params: { ns },
          });
          return ok(res, { job });
        }
        if (type === 'bootstrap') {
          job = runner.create(id, {
            type, title: '一句话 → 全书骨架',
            steps: buildBootstrapSteps({ direction: input.direction, outlineCount: input.outlineCount ?? 3 }),
            params: input,
          });
          if (input.direction) {
            const p = requireProject(id);
            p._direction = input.direction;
            saveProject(p);
          }
        } else if (type === 'batch-write') {
          job = runner.create(id, {
            type, title: `批量生成第${input.from}–${input.to}章`,
            steps: buildBatchWriteSteps({ from: input.from, to: input.to }, input.options || {}),
            params: input,
          });
        } else if (type === 'outline-batch') {
          const p = requireProject(id);
          job = runner.create(id, {
            type, title: `批量生成大纲 ${input.from}–${input.to}`,
            // 有规则账本时逐章生成，让后一章看到前一章刚落盘的账本
            steps: buildOutlineSteps({ from: input.from, to: input.to }, p.bible?.rulebook ? 1 : 3),
            params: input,
          });
        } else if (type === 'recompute') {
          const steps = [];
          for (let n = Number(input.from); n <= Number(input.to); n++) {
            steps.push({ id: 'chronicle', label: `第${n}章：重算摘要与状态`, params: { n } });
          }
          job = runner.create(id, { type, title: `重算摘要 ${input.from}–${input.to}`, steps, params: input });
        } else if (type === 'backfill') {
          const from = Number(input.from) || 1;
          const to = Number(input.to) || from;
          const steps = [{ id: 'style_backfill', label: `文风指纹：取样 ${from}–${to}`, params: { from, to } }];
          for (let n = from; n <= to; n++) {
            steps.push({ id: 'chronicle', label: `第${n}章：回填 facts/摘要`, params: { n } });
          }
          job = runner.create(id, { type, title: `回填旧章 ${from}–${to}`, steps, params: input });
        } else if (type === 'cascade') {
          const steps = [];
          for (let n = Number(input.from); n <= Number(input.to); n++) {
            steps.push(...buildChapterSteps(n, {}));
          }
          job = runner.create(id, { type, title: `级联重写 ${input.from}–${input.to}`, steps, params: input });
        } else {
          return fail(res, 400, '未知任务类型');
        }
        return ok(res, { job });
      }
    }

    /* eval */
    if (c === 'eval') {
      if (!d && method === 'GET') {
        return ok(res, {
          cases: listCases(id).map(({ text, outline, bible, ...rest }) => rest),
          runs: getEvals(id).runs,
          ledger: costReport(id),
          quality: qualityReport(id),
          abCalibration: (requireProject(id).abCalibration || []).slice(-50),
        });
      }
      if (d === 'cases' && method === 'POST') {
        const input = await body(req);
        const c2 = addCase(id, Number(input.n), input.label);
        return ok(res, { case: { ...c2, text: undefined, outline: undefined, bible: undefined } });
      }
      if (d === 'cases' && method === 'DELETE') {
        return ok(res, { cases: removeCase(id, e) });
      }
      if (d === 'regression' && method === 'POST') {
        const input = await body(req);
        const run = await runRegression(id, { caseIds: input.caseIds });
        return ok(res, { run });
      }
    }

    if (c === 'cost' && method === 'GET') {
      return ok(res, { ledger: costReport(id) });
    }

    /* 平台发布包 */
    if (c === 'platform' && (d === 'check' || d === 'export') && method === 'GET') {
      const p = requireProject(id);
      const profile = getPlatformProfile(url.searchParams.get('platform') || p.platform || 'general');
      const from = Number(url.searchParams.get('from')) || 1;
      const to = Number(url.searchParams.get('to')) || Number.MAX_SAFE_INTEGER;
      const chapters = p.chapters
        .filter((m) => m.n >= from && m.n <= to)
        .map((m) => getChapter(id, m.n))
        .filter((ch) => ch?.text?.trim());
      const check = checkPlatformExport(p, chapters, profile);
      if (d === 'check') return ok(res, check);
      if (!chapters.length) return fail(res, 400, '没有可导出的正文');
      const buf = buildPlatformPackage(p, chapters, profile, check);
      return send(res, 200, buf, {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${p.title}-${profile.label}`)}.zip`,
      });
    }

    if (c === 'export' && method === 'GET') {
      const p = requireProject(id);
      const fmt = (url.searchParams.get('format') || 'md').toLowerCase();
      const includeDrafts = url.searchParams.get('all') === '1';
      const chapters = p.chapters
        .map((m) => getChapter(id, m.n))
        .filter((ch) => ch?.text)
        .filter((ch) => includeDrafts || ['approved', 'reviewed', 'drafted'].includes(ch.status));
      if (!chapters.length) return fail(res, 400, '没有可导出的正文');

      if (fmt === 'epub') {
        const buf = buildEpub(p, chapters);
        return send(res, 200, buf, {
          'Content-Type': 'application/epub+zip',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(p.title)}.epub`,
        });
      }
      if (fmt === 'docx') {
        const buf = buildDocx(p, chapters);
        return send(res, 200, buf, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(p.title)}.docx`,
        });
      }
      const text = fmt === 'txt' ? buildPlain(p, chapters) : buildMarkdown(p, chapters);
      const ext = fmt === 'txt' ? 'txt' : 'md';
      return send(res, 200, text, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(p.title)}.${ext}`,
      });
    }
  }

  /* global job control */
  if (a === 'jobs' && b && c) {
    const jobId = b;
    if (c === 'pause') return ok(res, { job: await runner.pause(jobId) });
    if (c === 'resume') return ok(res, { job: runner.resume(jobId) });
    if (c === 'cancel') return ok(res, { job: runner.cancel(jobId) });
  }

  return fail(res, 404, `未知接口 ${method} ${pathname}`);
}

function splitMaterial(content, size) {
  const paras = content.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks = [];
  let buf = '';
  for (const p of paras) {
    if ((buf + p).length > size && buf) { chunks.push(buf.trim()); buf = ''; }
    if (p.length > size) {
      for (let i = 0; i < p.length; i += size) chunks.push(p.slice(i, i + size));
    } else {
      buf += (buf ? '\n\n' : '') + p;
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks.length ? chunks : [content.slice(0, size)];
}

/* ---------------- server ---------------- */

const server = http.createServer(async (req, res) => {
  // 解析必须包在 try 里：`GET //` 这类畸形路径会让 new URL 抛错，
  // 放在 async 回调里没人接，Node 24 默认直接退出进程。
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch {
    return fail(res, 400, 'bad request target');
  }
  try {
    await handle(req, res, url);
  } catch (e) {
    if (!res.headersSent) fail(res, e.status || 500, e.message || '服务器错误');
    else { try { res.end(); } catch {} }
    if (process.env.DEBUG) console.error(e);
  }
});

// 放开 HTTP 层默认 5 分钟请求超时：长同步流式动作（圣经/规则卡/定点修复/冲突自愈）由 LLM 层自身预算控制超时
server.requestTimeout = 0;

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  墨炉 Novel Forge\n  → http://127.0.0.1:${PORT}\n  模型提供方：${getConfig().provider}\n`);
  // 网页预览版按需手动启动；自动续跑留给未来封装 App（NOVEL_AUTO_RESUME=1 时开启）
  if (process.env.NOVEL_AUTO_RESUME === '1') {
    setTimeout(() => runner.autoResumeRecovered(), 1200);
  }
});
