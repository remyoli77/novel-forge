/**
 * 常用模型预设（2026-11 核对官网）。
 * 只提供 baseUrl / 模型 ID / 参考价格，不内置任何 Key。
 * 价格随官方调整，面板里可随时改；标注"参考价"。
 */
export const PROVIDER_PRESETS = [
  {
    id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1',
    pricing: { inputPerM: 2, outputPerM: 10 },
    note: '价格以官网为准；旧版 4.x / o 系列已陆续下线',
    models: [
      { id: 'gpt-6.1-sol', label: 'GPT-6.1 Sol', note: '最新旗舰，$2/$10', recommended: true },
      { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra', note: '长文/结构化' },
      { id: 'gpt-6-sol', label: 'GPT-6 Sol' },
      { id: 'gpt-6-luna', label: 'GPT-6 Luna', note: 'GPT-6 预算档' },
      { id: 'gpt-5.4-mini', label: 'GPT-5.4 mini', note: '小而快，适合记忆抽取', cheap: true },
      { id: 'gpt-6-astra', label: 'GPT-6 Astra', note: '高价推理档，$10/$50' },
    ],
  },
  {
    id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1',
    pricing: { inputPerM: 0.66, outputPerM: 1.98 },
    note: 'V4 系列；flash 适合大纲/记忆，pro 适合正文',
    models: [
      { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', note: '写作主力，$0.66/$1.98', recommended: true },
      { id: 'deepseek-flash', label: 'DeepSeek V4.1 Flash', note: '便宜快，$0.15/$0.60', cheap: true },
    ],
  },
  {
    id: 'qwen', label: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    pricing: { inputPerM: 0.4, outputPerM: 1.2 },
    note: 'DashScope OpenAI 兼容模式；国际站用 dashscope-intl',
    models: [
      { id: 'qwen4-max', label: 'Qwen4 Max', note: '复杂推理与长文' },
      { id: 'qwen3.7-plus', label: 'Qwen3.7 Plus', note: '均衡，性价比高', recommended: true },
      { id: 'qwen3.8-flash', label: 'Qwen3.8 Flash', note: '快而便宜', cheap: true },
    ],
  },
  {
    id: 'zhipu', label: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    pricing: { inputPerM: 0.1, outputPerM: 0.1 },
    note: 'GLM-5.3 旗舰；4.7-Flash 免费档适合记忆抽取',
    models: [
      { id: 'GLM-5.3', label: 'GLM-5.3', note: '旗舰', recommended: true },
      { id: 'GLM-5.3-Flash', label: 'GLM-5.3 Flash', note: '原生多模态、快速' },
      { id: 'GLM-5.2', label: 'GLM-5.2' },
      { id: 'GLM-4.5-Air', label: 'GLM-4.5 Air', note: '轻量' },
      { id: 'GLM-4.7-Flash', label: 'GLM-4.7 Flash', note: '免费档', cheap: true, free: true },
    ],
  },
  {
    id: 'moonshot', label: 'Kimi / Moonshot', baseUrl: 'https://api.moonshot.cn/v1',
    pricing: { inputPerM: 1.8, outputPerM: 9.4 },
    note: 'K2 系列 2026 年底下线，预设只保留 K3；国际站 api.moonshot.ai',
    models: [
      { id: 'kimi-k3.1-pro', label: 'Kimi K3.1 Pro', note: '1M 上下文，最新', recommended: true },
      { id: 'kimi-k3.1-pro-highspeed', label: 'Kimi K3.1 Pro 高速版' },
      { id: 'kimi-k3', label: 'Kimi K3' },
    ],
  },
  {
    id: 'siliconflow', label: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1',
    pricing: { inputPerM: 0.2, outputPerM: 0.6 },
    note: '第三方托管多家模型，价格低于官方',
    models: [
      { id: 'deepseek-ai/DeepSeek-V4.1-Flash', label: 'DeepSeek V4.1 Flash（硅基）', recommended: true },
      { id: 'deepseek-ai/DeepSeek-V4-Pro', label: 'DeepSeek V4 Pro（硅基）' },
      { id: 'Qwen/Qwen3.8-27B', label: 'Qwen3.8 27B' },
      { id: 'zai-org/GLM-5.3', label: 'GLM-5.3（硅基）' },
    ],
  },
  {
    id: 'commandcode', label: 'CommandCode GOAT', baseUrl: 'https://api.commandcode.ai/provider/v1',
    pricing: { inputPerM: 0, outputPerM: 0 },
    note: '套餐制中转，按订阅计费；成本账本按 0 计。模型名带厂商前缀',
    models: [
      { id: 'deepseek/deepseek-v4-pro', label: 'DeepSeek V4 Pro', note: '写作主力', recommended: true },
      { id: 'deepseek/deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash', note: '便宜快', cheap: true },
      { id: 'gpt-5.6-sol', label: 'GPT-5.6 Sol' },
      { id: 'moonshotai/Kimi-K3', label: 'Kimi K3' },
      { id: 'zai-org/GLM-5.3', label: 'GLM-5.3' },
      { id: 'z-ai/glm-5.3-flash', label: 'GLM-5.3 Flash' },
      { id: 'Qwen/Qwen3.8-Max', label: 'Qwen3.8 Max' },
      { id: 'Qwen/Qwen3.8-Flash', label: 'Qwen3.8 Flash' },
      { id: 'MiniMaxAI/MiniMax-M3', label: 'MiniMax M3' },
      { id: 'xai/grok-4.6', label: 'Grok 4.6' },
    ],
  },
  {
    id: 'opencode', label: 'OpenCode Go', baseUrl: 'https://opencode.ai/zen/go/v1',
    pricing: { inputPerM: 0, outputPerM: 0 },
    headers: { 'x-opencode-session': 'novel-forge' },
    note: '套餐制中转；接口要求 x-opencode-session 头（已自动带上）',
    models: [
      { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', note: '写作主力', recommended: true },
      { id: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash', note: '便宜快', cheap: true },
      { id: 'glm-5.3', label: 'GLM-5.3' },
      { id: 'glm-5.3-flash', label: 'GLM-5.3 Flash' },
      { id: 'kimi-k3', label: 'Kimi K3' },
      { id: 'qwen3.8-max', label: 'Qwen3.8 Max' },
      { id: 'qwen3.7-plus', label: 'Qwen3.7 Plus' },
      { id: 'minimax-m3', label: 'MiniMax M3' },
    ],
  },
  {
    id: 'ollama', label: 'Ollama 本地', baseUrl: 'http://127.0.0.1:11434/v1',
    pricing: { inputPerM: 0, outputPerM: 0 },
    note: '本地模型不产生 API 费用；首次需 ollama pull',
    models: [
      { id: 'qwen3.5:27b', label: 'Qwen3.5 27B', note: '本地写作推荐', recommended: true, free: true },
      { id: 'qwen3.5:9b', label: 'Qwen3.5 9B', note: '轻量 · 本地', cheap: true, free: true },
      { id: 'gemma4:12b', label: 'Gemma4 12B', note: '本地', free: true },
      { id: 'gpt-oss:20b', label: 'GPT-OSS 20B', note: '本地', free: true },
    ],
  },
];

export const ROLE_LIST = [
  { id: 'writer', label: '执笔', desc: '正文生成，直接决定成品质量' },
  { id: 'outliner', label: '架构 / 大纲', desc: '圣经、分卷、章节分镜' },
  { id: 'theme', label: '主题 / 起名', desc: '随机主题的书名与一句话设定' },
  { id: 'critic', label: '主审', desc: '五维评分与问题清单' },
  { id: 'adversary', label: '对抗审', desc: '专门挑逻辑漏洞与人物失真' },
  { id: 'chronicler', label: '记忆抽取', desc: '摘要、状态、伏笔、时间线' },
  { id: 'utility', label: '工具 / 方向', desc: '方向卡、小任务' },
];

export function presetModels(presetId) {
  const p = PROVIDER_PRESETS.find((x) => x.id === presetId);
  return p ? p.models : [];
}

export function allKnownModels(modelList = []) {
  const seen = new Map();
  for (const p of PROVIDER_PRESETS) {
    for (const m of p.models) seen.set(m.id, { ...m, provider: p.label, baseUrl: p.baseUrl });
  }
  for (const m of modelList) {
    if (m?.id) seen.set(m.id, { ...seen.get(m.id), ...m, custom: true });
  }
  return [...seen.values()];
}

const toNumber = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** 统一成“每百万 token 美元”；部分平台（OpenRouter 等）返回的是每 token 单价。 */
const roundPrice = (n) => Math.round(n * 1e6) / 1e6;
const toPerMillion = (v, perToken = false) => {
  if (v === null) return null;
  if (v === 0) return 0;
  if (perToken || (v > 0 && v < 0.01)) return roundPrice(v * 1e6);
  return roundPrice(v);
};

/**
 * 从常见 /models 返回结构中提取单价：
 * - OpenCode：cost.text.input.price / cost.text.output.price（每百万）
 * - OpenRouter：pricing.prompt / pricing.completion（每 token）
 * - 其他兼容层：pricing.input(PerM) / input_price 等
 */
function readModelPricing(item = {}) {
  const textCost = item?.cost?.text;
  if (textCost) {
    const inputPerM = toPerMillion(toNumber(textCost?.input?.price));
    const outputPerM = toPerMillion(toNumber(textCost?.output?.price));
    if (inputPerM !== null || outputPerM !== null) {
      return { inputPerM, outputPerM, currency: 'USD' };
    }
  }
  const p = item?.pricing;
  if (p && typeof p === 'object') {
    const inputPerM = p.prompt !== undefined
      ? toPerMillion(toNumber(p.prompt), true)
      : toPerMillion(toNumber(p.inputPerM ?? p.input_per_m ?? p.input));
    const outputPerM = p.completion !== undefined
      ? toPerMillion(toNumber(p.completion), true)
      : toPerMillion(toNumber(p.outputPerM ?? p.output_per_m ?? p.output));
    if (inputPerM !== null || outputPerM !== null) {
      return { inputPerM, outputPerM, currency: String(p.currency || 'USD') };
    }
  }
  const inputPerM = toPerMillion(toNumber(item?.inputPerM ?? item?.input_per_m ?? item?.input_price));
  const outputPerM = toPerMillion(toNumber(item?.outputPerM ?? item?.output_per_m ?? item?.output_price));
  if (inputPerM !== null || outputPerM !== null) return { inputPerM, outputPerM, currency: 'USD' };
  return null;
}

function modelFreeFlag(item = {}, id = '', label = '') {
  if (item?.free === true || item?.is_free === true || item?.isFree === true
    || String(item?.tier || '').toLowerCase() === 'free'
    || String(item?.access || '').toLowerCase() === 'free') return 'flag';
  if (/\bfree\b/i.test(`${id} ${label}`) || /免费/.test(`${id} ${label}`)) return 'name';
  return '';
}

/**
 * 拉取 OpenAI 兼容平台的 GET /models。
 * 只返回模型元数据，不返回/记录 Key；调用方负责在失败时回退到内置清单。
 */
export async function fetchProviderModels({ baseUrl = '', apiKey = '', headers = {}, timeoutMs = 20000 } = {}) {
  const base = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!base) throw new Error('缺少接口地址');
  let url;
  try { url = new URL(`${base}/models`); } catch { throw new Error('接口地址格式不正确'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('接口地址必须是 http/https');
  const auth = apiKey && !String(apiKey).startsWith('••••') ? { Authorization: `Bearer ${apiKey}` } : {};
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json', ...(headers || {}), ...auth },
    signal: AbortSignal.timeout(Math.max(3000, Number(timeoutMs) || 20000)),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}：${text.slice(0, 180)}`);
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('接口返回的不是 JSON'); }
  const raw = Array.isArray(data?.data) ? data.data
    : Array.isArray(data?.models) ? data.models
      : Array.isArray(data) ? data : [];
  const seen = new Map();
  for (const item of raw) {
    if (!item) continue;
    if (typeof item === 'string') {
      const id = item.trim();
      if (!id) continue;
      const freeSource = modelFreeFlag({}, id, id);
      seen.set(id, { id, label: id, ...(freeSource ? { free: true, freeSource } : {}) });
      continue;
    }
    const id = String(item.id || item.model || item.name || '').trim();
    if (!id) continue;
    const label = String(item.name || item.display_name || id);
    const contextLength = Number(item.context_length || item.limit?.context || item.context_window || 0) || null;
    const pricing = readModelPricing(item);
    const freeSource = modelFreeFlag(item, id, label)
      || (pricing && pricing.inputPerM === 0 && pricing.outputPerM === 0 ? 'price' : '');
    seen.set(id, {
      id,
      label,
      ...(item.owned_by ? { ownedBy: String(item.owned_by) } : {}),
      ...(contextLength ? { contextLength } : {}),
      ...(item.description ? { description: String(item.description).slice(0, 160) } : {}),
      ...(pricing ? { pricing } : {}),
      ...(freeSource ? { free: true, freeSource } : {}),
    });
  }
  const models = [...seen.values()];
  if (!models.length) throw new Error('接口返回空模型列表');
  return { models, count: models.length, source: 'remote' };
}
