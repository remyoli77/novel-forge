/**
 * 只读 MCP 服务（Model Context Protocol over HTTP）。
 *
 * 设计边界（用户决定：3B = 只读 MCP）：
 * - 只暴露读取类工具，不提供任何写入/生成/删除能力
 * - 默认关闭，需在设置里显式开启（config.mcpReadonly.enabled）
 * - 只监听 127.0.0.1，需 Bearer token（自动生成，保存在 config，不在日志打印）
 * - 每次调用记审计日志（方法、工具、来源 IP、时间），保留最近 200 条
 *
 * 传输：MCP "Streamable HTTP" 的最小子集 —— POST /mcp，JSON-RPC 2.0，
 * 响应为 application/json（不实现 SSE 流式，只读场景不需要）。
 */
import crypto from 'node:crypto';
import { getConfig, saveConfig, listProjects, getProject, getChapter, getMemory, listChapterCommits, chapterSyncStatus, listThemePool } from './store.mjs';
import { TECHNIQUES } from './techniques.mjs';
import { countWords } from './util.mjs';

const PROTOCOL_VERSION = '2025-06-18';
const SERVER_INFO = { name: 'minglu-novel-forge', version: '1.0.0' };

/** 工具清单（全部只读） */
export const MCP_TOOLS = [
  {
    name: 'list_projects',
    description: '列出所有作品（id、书名、题材、状态、章节数、字数）。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_project',
    description: '读取一部作品的概览：圣经要点、分卷、章节列表（不含正文）。',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string', description: '作品 id' } },
      required: ['projectId'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_chapter',
    description: '读取某章内容：标题、正文、大纲、审校摘要、告警。',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        n: { type: 'integer', minimum: 1, description: '章节号' },
        includeText: { type: 'boolean', default: true, description: '是否返回正文' },
      },
      required: ['projectId', 'n'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_memory',
    description: '读取作品长期记忆：人物、地点、时间线、事实、伏笔、承诺、摘要。',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        kinds: {
          type: 'array',
          items: { type: 'string', enum: ['characters', 'locations', 'timeline', 'facts', 'foreshadows', 'promises', 'summaries', 'ruleState'] },
          description: '要返回的记忆类别，缺省返回全部（摘要最多 20 条）',
        },
      },
      required: ['projectId'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_chapter_commits',
    description: '读取某章的提交账本（不可变 hash 快照）与同步状态（memoryStale/commitStale）。',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' }, n: { type: 'integer', minimum: 1 } },
      required: ['projectId', 'n'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_memory',
    description: '在作品记忆里做关键词检索（人物/地点/设定/摘要/事实/伏笔/承诺），返回命中片段。',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        query: { type: 'string', description: '关键词' },
        limit: { type: 'integer', minimum: 1, maximum: 20, default: 6 },
      },
      required: ['projectId', 'query'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_techniques',
    description: '列出内置技法库（44 条原创网文技法，可按类型筛选）。',
    inputSchema: {
      type: 'object',
      properties: { type: { type: 'string', description: '技法类型，如 opening/hook/cool/pacing/dialogue/foreshadow/suspense/emotion/scene/ending' } },
      additionalProperties: false,
    },
  },
  {
    name: 'list_theme_pool',
    description: '列出全局主题池条目（来源：curated/materials/llm/import）。',
    inputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string', enum: ['curated', 'materials', 'llm', 'import'] },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
      },
      additionalProperties: false,
    },
  },
];

function ensureMcpConfig() {
  const cfg = getConfig();
  const cur = cfg.mcpReadonly || {};
  if (!cur.token) {
    const token = crypto.randomBytes(24).toString('hex');
    const saved = saveConfig({ mcpReadonly: { ...cur, token, enabled: cur.enabled === true } });
    return saved.mcpReadonly;
  }
  return cur;
}

export function mcpStatus() {
  const cfg = getConfig();
  const c = cfg.mcpReadonly || {};
  return {
    enabled: c.enabled === true,
    hasToken: !!c.token,
    tokenMasked: c.token ? `${c.token.slice(0, 6)}…${c.token.slice(-4)}` : '',
    endpoint: '/mcp',
    transport: 'http-jsonrpc',
    protocolVersion: PROTOCOL_VERSION,
    tools: MCP_TOOLS.map((t) => t.name),
    auditRetention: 200,
  };
}

/** 仅在用户主动点击「显示令牌」时返回完整 token；enable/rotate 也会返回一次 */
export function revealMcpToken() {
  const cur = ensureMcpConfig();
  return { token: cur.token || '' };
}

export function setMcpEnabled(enabled) {
  const cur = ensureMcpConfig();
  const token = cur.token || crypto.randomBytes(24).toString('hex');
  const saved = saveConfig({ mcpReadonly: { ...cur, token, enabled: enabled === true } });
  const audit = Array.isArray(saved.mcpAudit) ? saved.mcpAudit : [];
  if (!enabled) {
    // 关闭时记一条审计，保留 token 便于下次直接开启
    audit.push({ at: new Date().toISOString(), action: 'disabled' });
    saveConfig({ mcpAudit: audit.slice(-200) });
  }
  return mcpStatus();
}

export function rotateMcpToken() {
  const cur = ensureMcpConfig();
  const token = crypto.randomBytes(24).toString('hex');
  saveConfig({ mcpReadonly: { ...cur, token } });
  return mcpStatus();
}

function audit(entry) {
  const cfg = getConfig();
  const list = Array.isArray(cfg.mcpAudit) ? cfg.mcpAudit : [];
  list.push({ at: new Date().toISOString(), ...entry });
  saveConfig({ mcpAudit: list.slice(-200) });
}

export function mcpAuditLog() {
  const cfg = getConfig();
  return (Array.isArray(cfg.mcpAudit) ? cfg.mcpAudit : []).slice(-50).reverse();
}

/* ---------------- 只读查询实现 ---------------- */

function err(message, code = -32602) {
  const e = new Error(message);
  e.rpcCode = code;
  return e;
}

function projectBrief(p) {
  return {
    id: p.id,
    title: p.title,
    genre: p.genre,
    styles: p.styles || [],
    pov: p.pov,
    platform: p.platform,
    status: p.status,
    chapters: (p.chapters || []).length,
    words: (p.chapters || []).reduce((a, m) => a + (m.wordCount || 0), 0),
    updatedAt: p.updatedAt,
  };
}

function searchInMemory(memory, query, limit) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const hits = [];
  const push = (kind, label, text) => {
    const body = String(text || '');
    if (!body.toLowerCase().includes(q)) return;
    const idx = body.toLowerCase().indexOf(q);
    const from = Math.max(0, idx - 40);
    hits.push({ kind, label, snippet: (from > 0 ? '…' : '') + body.slice(from, from + 160) });
  };
  for (const c of memory.characters || []) push('character', c.name, `${c.name} ${c.role || ''} ${c.desire || ''} ${c.flaw || ''} ${c.voice || ''} ${c.secret || ''}`);
  for (const l of memory.locations || []) push('location', l.name, `${l.name} ${l.body || ''} ${JSON.stringify(l.senses || {})}`);
  for (const c of memory.canon || []) push('canon', c.title, `${c.title} ${c.body || ''}`);
  for (const s of memory.summaries || []) push('summary', `第${s.n}章`, s.summary);
  for (const f of memory.facts || []) push('fact', `${f.subject}/${f.predicate}`, `${f.subject} ${f.predicate} ${f.object}`);
  for (const f of memory.foreshadows || []) push('foreshadow', f.clue, `${f.clue} ${f.status}`);
  for (const p of memory.promises || []) push('promise', p.text, `${p.text} ${p.status}`);
  return hits.slice(0, limit);
}

function runTool(name, args = {}) {
  const projectId = String(args.projectId || '');
  const needProject = () => {
    const p = getProject(projectId);
    if (!p) throw err(`作品不存在：${projectId}`, -32602);
    return p;
  };

  switch (name) {
    case 'list_projects':
      return { projects: listProjects() };
    case 'get_project': {
      const p = needProject();
      return {
        ...projectBrief(p),
        premise: p.premise,
        bible: p.bible ? {
          logline: p.bible.logline,
          theme: p.bible.theme,
          conflict: p.bible.conflict,
          worldRules: p.bible.worldRules || [],
          mainline: p.bible.mainline || [],
          protagonist: p.bible.protagonist || null,
          cast: p.bible.cast || [],
          taboos: p.bible.taboos || [],
        } : null,
        volumes: (p.volumes || []).map((v) => ({ n: v.n, title: v.title, goal: v.goal, fromChapter: v.fromChapter, toChapter: v.toChapter })),
        chapters: (p.chapters || []).map((m) => ({
          n: m.n, title: m.title, status: m.status, words: m.wordCount || 0,
          composite: m.composite ?? null, hasOutline: !!m.hasOutline,
        })),
      };
    }
    case 'get_chapter': {
      needProject();
      const n = Number(args.n);
      const ch = getChapter(projectId, n);
      if (!ch) throw err(`章节不存在：第${n}章`, -32602);
      const includeText = args.includeText !== false;
      return {
        n: ch.n,
        title: ch.title,
        status: ch.status,
        words: ch.wordCount || countWords(ch.text || ''),
        outline: ch.outline || null,
        review: ch.review ? {
          composite: ch.review.composite,
          scores: ch.review.scores,
          verdict: ch.review.verdict,
          issues: (ch.review.issues || []).map((x) => ({ type: x.type, severity: x.severity, quote: x.quoteVerified ? x.quote : '', why: x.why })),
        } : null,
        flags: (ch.flags || []).map((f) => ({ type: f.type, severity: f.severity, detail: f.detail })),
        annotations: (ch.annotations || []).map((a) => ({ text: a.text, quote: a.quote, resolved: !!a.resolved })),
        text: includeText ? (ch.text || '') : undefined,
      };
    }
    case 'get_memory': {
      needProject();
      const m = getMemory(projectId);
      const kinds = Array.isArray(args.kinds) && args.kinds.length
        ? args.kinds
        : ['characters', 'locations', 'timeline', 'facts', 'foreshadows', 'promises', 'summaries', 'ruleState'];
      const out = {};
      for (const k of kinds) {
        if (k === 'summaries') out.summaries = (m.summaries || []).slice(-20).map((s) => ({ n: s.n, summary: s.summary, beatsMissing: s.beatsMissing || [] }));
        else if (k === 'ruleState') out.ruleState = m.ruleState || {};
        else out[k] = m[k] || [];
      }
      return out;
    }
    case 'get_chapter_commits': {
      needProject();
      const n = Number(args.n);
      const ch = getChapter(projectId, n);
      if (!ch) throw err(`章节不存在：第${n}章`, -32602);
      const sync = chapterSyncStatus(projectId, ch);
      return {
        commits: listChapterCommits(projectId, n),
        sync: { memoryStale: sync.memoryStale, commitStale: sync.commitStale, commit: sync.commit ? { id: sync.commit.id, at: sync.commit.at, version: sync.commit.version } : null },
      };
    }
    case 'search_memory': {
      needProject();
      const m = getMemory(projectId);
      const limit = Math.min(20, Math.max(1, Number(args.limit) || 6));
      return { query: args.query, hits: searchInMemory(m, args.query, limit) };
    }
    case 'list_techniques': {
      const list = args.type ? TECHNIQUES.filter((t) => t.type === args.type) : TECHNIQUES;
      return { total: list.length, techniques: list };
    }
    case 'list_theme_pool': {
      const src = args.source || '';
      const limit = Math.min(100, Math.max(1, Number(args.limit) || 30));
      return { items: listThemePool({ source: src, limit }) };
    }
    default:
      throw err(`未知工具：${name}`, -32601);
  }
}

/* ---------------- JSON-RPC 处理 ---------------- */

function rpcResult(id, result) { return { jsonrpc: '2.0', id, result }; }
function rpcError(id, code, message) { return { jsonrpc: '2.0', id, error: { code, message } }; }

/**
 * 处理一次 MCP 请求。
 * @returns {{status:number, body:object|null}}
 */
export function handleMcpRequest({ headers = {}, body = null, remote = '' } = {}) {
  const cfg = getConfig();
  const c = cfg.mcpReadonly || {};
  if (c.enabled !== true) {
    return { status: 403, body: rpcError(body?.id ?? null, -32000, '只读 MCP 未开启：请在设置 → 只读 MCP 中启用') };
  }
  const auth = String(headers.authorization || headers.Authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!c.token || token !== c.token) {
    return { status: 401, body: rpcError(body?.id ?? null, -32001, '未授权：需要正确的 Bearer token') };
  }

  const msg = body;
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    return { status: 400, body: rpcError(null, -32600, '只接受单个 JSON-RPC 请求对象') };
  }
  const { id = null, method, params = {} } = msg;

  try {
    if (method === 'initialize') {
      audit({ action: 'initialize', remote });
      return {
        status: 200,
        body: rpcResult(id, {
          protocolVersion: PROTOCOL_VERSION,
          serverInfo: SERVER_INFO,
          capabilities: { tools: { listChanged: false } },
        }),
      };
    }
    if (method === 'notifications/initialized' || method === 'initialized') {
      return { status: 202, body: null };
    }
    if (method === 'ping') {
      return { status: 200, body: rpcResult(id, {}) };
    }
    if (method === 'tools/list') {
      audit({ action: 'tools/list', remote });
      return { status: 200, body: rpcResult(id, { tools: MCP_TOOLS }) };
    }
    if (method === 'tools/call') {
      const name = String(params.name || '');
      const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      if (!MCP_TOOLS.some((t) => t.name === name)) throw err(`未知工具：${name}`, -32601);
      const data = runTool(name, args);
      audit({ action: 'tools/call', tool: name, projectId: String(args.projectId || ''), remote });
      return {
        status: 200,
        body: rpcResult(id, {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
          isError: false,
        }),
      };
    }
    throw err(`未知方法：${method}`, -32601);
  } catch (e) {
    audit({ action: 'error', method: String(method || ''), message: String(e.message || '').slice(0, 120), remote });
    return { status: 200, body: rpcError(id, e.rpcCode || -32603, e.message || '内部错误') };
  }
}
