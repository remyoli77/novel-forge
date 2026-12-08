/**
 * 平台能力表与降级策略。
 *
 * 不同 OpenAI 兼容端点在参数、流式、推理、JSON 模式上差异很大：
 * - OpenCode Go：要求 x-opencode-session 头；支持 reasoning_effort
 * - CommandCode GOAT：拒绝 reasoning_effort（400）；推理内容会占用 max_tokens
 * - DeepSeek 官方：支持 reasoning_effort；reasoning_content 在 delta 里
 * - 智谱 GLM：部分模型支持 reasoning_effort，部分忽略
 * - Ollama 本地：不支持 reasoning_effort / response_format，流式默认开
 * - 未知网关：当作最保守的 OpenAI 兼容，逐项试错
 *
 * 这里只维护“能力假设 + 降级顺序”，真正失败时仍由 llm.mjs 的参数修正兜底。
 */

export const CAPABILITY_LEVELS = {
  full: '完整支持（流式 + JSON 模式 + 推理开关）',
  partial: '部分支持（缺推理开关或 JSON 模式）',
  minimal: '最小兼容（只保证 chat/completions 非流式）',
};

/** 按 baseUrl / 模型名推断平台。返回 { id, label, capabilities, headers, hints } */
export function detectPlatform({ baseUrl = '', model = '' } = {}) {
  const base = String(baseUrl || '').toLowerCase();
  const modelId = String(model || '').toLowerCase();

  if (base.includes('opencode.ai')) {
    return {
      id: 'opencode',
      label: 'OpenCode Go',
      capabilities: { stream: true, jsonMode: true, reasoningEffort: true, reasoningField: 'reasoning_content' },
      headers: { 'x-opencode-session': 'novel-forge' },
      hints: {
        reasoningBurnsBudget: false,
        preferStream: true,
        note: '套餐到期会返回 403 permission_error，需要换平台或续费',
      },
    };
  }
  if (base.includes('commandcode.ai')) {
    return {
      id: 'commandcode',
      label: 'CommandCode GOAT',
      capabilities: { stream: true, jsonMode: true, reasoningEffort: false, reasoningField: 'reasoning_content' },
      headers: {},
      hints: {
        reasoningBurnsBudget: true,
        preferStream: true,
        note: '拒绝 reasoning_effort（400）；推理内容占用 max_tokens，大纲类任务需 12000+ 预算',
      },
    };
  }
  if (base.includes('api.deepseek.com')) {
    return {
      id: 'deepseek',
      label: 'DeepSeek',
      capabilities: { stream: true, jsonMode: true, reasoningEffort: true, reasoningField: 'reasoning_content' },
      headers: {},
      hints: { reasoningBurnsBudget: true, preferStream: true },
    };
  }
  if (base.includes('bigmodel.cn') || base.includes('z.ai')) {
    return {
      id: 'zhipu',
      label: '智谱 GLM / Z.ai',
      capabilities: { stream: true, jsonMode: true, reasoningEffort: true, reasoningField: 'reasoning_content' },
      headers: {},
      hints: { reasoningBurnsBudget: true, preferStream: true },
    };
  }
  if (base.includes('moonshot')) {
    return {
      id: 'moonshot',
      label: 'Kimi / Moonshot',
      capabilities: { stream: true, jsonMode: true, reasoningEffort: false, reasoningField: 'reasoning_content' },
      headers: {},
      hints: { reasoningBurnsBudget: false, preferStream: true },
    };
  }
  if (base.includes('siliconflow')) {
    return {
      id: 'siliconflow',
      label: '硅基流动',
      capabilities: { stream: true, jsonMode: true, reasoningEffort: false, reasoningField: 'reasoning_content' },
      headers: {},
      hints: { reasoningBurnsBudget: true, preferStream: true },
    };
  }
  if (base.includes('dashscope')) {
    return {
      id: 'qwen',
      label: '通义千问',
      capabilities: { stream: true, jsonMode: true, reasoningEffort: false, reasoningField: 'reasoning_content' },
      headers: {},
      hints: { reasoningBurnsBudget: true, preferStream: true },
    };
  }
  if (base.includes('127.0.0.1:11434') || base.includes('localhost:11434') || base.includes('ollama')) {
    return {
      id: 'ollama',
      label: 'Ollama 本地',
      capabilities: { stream: true, jsonMode: false, reasoningEffort: false, reasoningField: 'reasoning' },
      headers: {},
      hints: { reasoningBurnsBudget: false, preferStream: true, preferNonStreamForJson: true },
    };
  }
  if (base.includes('anthropic') || /claude/i.test(modelId)) {
    return {
      id: 'anthropic-proxy',
      label: 'Anthropic 兼容代理',
      capabilities: { stream: true, jsonMode: false, reasoningEffort: false, reasoningField: 'reasoning' },
      headers: {},
      hints: {
        reasoningBurnsBudget: true,
        preferStream: true,
        preferNonStreamForJson: true,
        note: 'Anthropic 原生协议不是 chat/completions，需走兼容层或中转',
      },
    };
  }
  return {
    id: 'unknown',
    label: '自定义 OpenAI 兼容',
    capabilities: { stream: true, jsonMode: true, reasoningEffort: false, reasoningField: 'reasoning_content' },
    headers: {},
    hints: {
      reasoningBurnsBudget: true,
      preferStream: true,
      note: '未知网关按最保守策略：先不传 reasoning_effort，JSON 失败再降级为非流式',
    },
  };
}

/** 任务级推荐参数：按平台能力裁剪，避免一上来就撞 400。 */
export function planRequest({ baseUrl = '', model = '', task = '', json = false, stream = false, maxTokens = 0 } = {}) {
  const platform = detectPlatform({ baseUrl, model });
  const caps = platform.capabilities;
  const hints = platform.hints || {};
  const plan = {
    platform,
    headers: platform.headers || {},
    useStream: stream && caps.stream !== false,
    useJsonMode: json && caps.jsonMode !== false,
    useReasoningEffort: caps.reasoningEffort === true,
    jsonViaPromptOnly: json && caps.jsonMode === false,
    budgetMultiplier: 1,
    notes: [],
  };

  // 推理会占用输出预算：结构化任务按平台给足预算，避免 JSON 被挤空
  if (json && hints.reasoningBurnsBudget) {
    plan.budgetMultiplier = 1.8;
    plan.notes.push('该平台推理占用输出额度，结构化任务已自动加预算');
  }
  if (json && hints.preferNonStreamForJson) {
    plan.useStream = false;
    plan.notes.push('该平台 JSON 模式不稳，结构化任务默认非流式');
  }
  if (maxTokens > 0) plan.maxTokens = Math.round(maxTokens * plan.budgetMultiplier);
  return plan;
}

/** 把结构化要求写进提示词，供不支持 response_format 的平台使用。 */
export function jsonInstructionSuffix() {
  return '\n\n只输出一个合法 JSON 对象，不要任何解释、不要 markdown 代码块。';
}

/** 平台兼容性摘要，用于设置页和错误提示。 */
export function platformCompatSummary({ baseUrl = '', model = '' } = {}) {
  const p = detectPlatform({ baseUrl, model });
  const caps = Object.entries(p.capabilities || {})
    .map(([k, v]) => `${k}=${v ? '✓' : '×'}`).join(' ');
  return `${p.label}：${caps}${p.hints?.note ? `｜${p.hints.note}` : ''}`;
}
