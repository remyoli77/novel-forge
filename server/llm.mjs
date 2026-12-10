import { getConfig, resolveRoleTarget, resolveAuxTarget } from './store.mjs';
import { estimateTokens, extractJSON } from './util.mjs';
import { mockProse, mockJSON, streamText } from './mock.mjs';
import { planRequest, jsonInstructionSuffix, detectPlatform, platformCompatSummary } from './platforms-llm.mjs';

/** 已确认不支持 reasoning_effort 的模型（baseUrl|model），进程内缓存，避免反复撞 400。 */
const REASONING_UNSUPPORTED = new Set();

/**
 * 正文类任务：输出长、耗时长。
 * 2400 字中文正文约 4000–7000 token，推理型网关还会先烧几千 token；
 * 用结构化任务的 360 秒总预算去写整章重写，真实模型会直接超时。
 */
/**
 * 正文类任务：输出长、耗时长。
 * 2400 字中文正文约 4000–7000 token，推理型网关还会先烧几千 token；
 * 用结构化任务的 360 秒总预算去写整章重写，真实模型会直接超时。
 */
const PROSE_TASKS = new Set(['prose', 'prose_draft', 'prose_ab', 'continue', 'repair', 'rewrite', 'deai', 'compress']);
/** 必须关推理的任务：正文类 + 判稿（判稿要读完多份长稿，推理只会挤占额度）。 */
const NO_REASONING_TASKS = new Set([...PROSE_TASKS, 'judge_drafts']);
/**
 * 长结构化任务：要输出整章大纲 / 整套规则卡 / 万言正文摘要。
 * 默认 120 秒在真实推理型网关上不够（实测大纲修复 2–3 分钟），要给更长单次超时。
 */
const LONG_STRUCTURED_TASKS = new Set([
  'outline', 'outline_logic_repair', 'outline_rule_repair', 'outline_narrative_repair',
  'rulebook_repair', 'bible', 'volumes', 'chronicle', 'review', 'adversary', 'rewrite_outline',
]);

/**
 * 统一模型网关。
 * role: writer | outliner | critic | chronicler | utility
 * 返回 { text, usage:{prompt,completion}, cost, model, elapsedMs }
 */
export async function chat(opts) {
  const {
    messages = [],
    role = 'writer',
    json = false,
    stream = false,
    onDelta,
    signal,
    task = '',
    ctx = {},
    temperature,
    maxTokens,
    retries = 2,
    noFallback = false,
    config: configOverride,
    model: modelOverride,
  } = opts;

  const config = configOverride || getConfig();
  const connections = Array.isArray(config.connections) ? config.connections : [];
  const pickConnection = (id) => connections.find((c) => c.id === id)
    || connections.find((c) => c.id === config.activeConnectionId) || connections[0] || null;
  const target = modelOverride
    ? { connectionId: opts.connectionId || '', connection: pickConnection(opts.connectionId), model: modelOverride }
    : resolveRoleTarget(config, role);
  const fallbackTarget = !modelOverride ? resolveAuxTarget(config, 'fallback') : null;
  const sameTarget = fallbackTarget
    && fallbackTarget.model === target.model
    && fallbackTarget.connectionId === target.connectionId;
  const fallback = !noFallback && fallbackTarget && !sameTarget ? fallbackTarget : null;
  const targetConfig = (t) => {
    const conn = t?.connection;
    if (!conn) return config;
    return {
      ...config,
      provider: conn.provider || config.provider,
      baseUrl: conn.baseUrl || config.baseUrl,
      apiKey: conn.apiKey ?? config.apiKey,
      headers: { ...(config.headers || {}), ...(conn.headers || {}) },
      pricing: conn.pricing || config.pricing,
    };
  };
  let activeConfig = targetConfig(target);
  let model = target.model;
  const started = Date.now();
  const promptText = messages.map((m) => m.content).join('\n');
  const promptTokens = estimateTokens(promptText);

  if (activeConfig.provider === 'mock') {
    const out = mockProseOrJSON({ json, task, ctx });
    let text = out;
    if (json) {
      text = JSON.stringify(out, null, 2);
    }
    if (stream && onDelta) {
      for await (const d of streamText(text, { delay: config.streamDelayMs || 0, signal })) {
        onDelta(d);
      }
    }
    const completionTokens = estimateTokens(text);
    return {
      text,
      data: json ? out : null,
      usage: { prompt: promptTokens, completion: completionTokens },
      cost: costOf(promptTokens, completionTokens, activeConfig),
      model: 'mock-forge-1',
      task,
      elapsedMs: Date.now() - started,
    };
  }

  let base = (activeConfig.baseUrl || '').replace(/\/+$/, '');
  let url = `${base}/chat/completions`;
  const body = {
    model,
    messages,
    temperature: temperature ?? activeConfig.temperature,
    max_tokens: maxTokens ?? activeConfig.maxTokens,
    stream: !!stream,
  };
  // 平台能力表：决定是否用 response_format / reasoning_effort / 加预算
  const plan = planRequest({
    baseUrl: activeConfig.baseUrl,
    model,
    task,
    json,
    stream: !!stream,
    maxTokens: maxTokens ?? activeConfig.maxTokens,
  });
  if (json && plan.useJsonMode) body.response_format = { type: 'json_object' };
  if (json && plan.jsonViaPromptOnly) {
    // 不支持 JSON 模式的平台：把要求写进最后一条 user 消息
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser) lastUser.content = `${lastUser.content}${jsonInstructionSuffix()}`;
  }
  if (plan.maxTokens && plan.maxTokens > body.max_tokens) body.max_tokens = plan.maxTokens;

  const tier = opts.tier || (config.tiers && config.tiers[role]) || 'auto';
  // 正文类任务：统一在这里判定，超时预算与推理开关都用同一份，避免两处口径不一致。
  const proseTask = PROSE_TASKS.has(task);
  if (activeConfig.provider !== 'mock') {
    // 推理会吃掉 max_tokens：结构化任务和长篇正文都必须关推理，
    // 否则推理耗尽额度后正文为 0 字，而接口仍返回 200（finish_reason=length）。
    const structured = json && activeConfig.jsonNoReasoning !== false;
    // 平台明确不支持时不传；运行时撞到 400 也会记住
    const effortKey = `${base}|${model}`;
    const effortUnsupported = REASONING_UNSUPPORTED.has(effortKey) || plan.useReasoningEffort === false;
    let effort = null;
    if (effortUnsupported) effort = null;
    else if (structured) effort = 'none';
    else if (NO_REASONING_TASKS.has(task)) effort = 'none';
    else if (tier === 'off') effort = 'none';
    else if (['low', 'medium', 'high', 'max'].includes(tier)) effort = tier;
    if (effort) body.reasoning_effort = effort;
    if (!structured && !NO_REASONING_TASKS.has(task) && ['high', 'max'].includes(tier)) {
      const mult = tier === 'max' ? 1.8 : 1.4;
      body.max_tokens = Math.round((maxTokens ?? activeConfig.maxTokens) * mult);
    }
  }

  let lastErr;
  let compatFixes = 0;
  // 单次调用超时；但必须配“总预算”，否则 3 次重试 × 5 分钟 = 15 分钟无产出。
  // 正文类即使非流式也要给足单次时间：2400 字 + 推理，120 秒必然中途被掐。
  // 长结构化任务（整章大纲、规则卡、审校）同样要加时，默认 120 秒装不下完整 JSON。
  const configuredCall = Number(config.requestTimeoutMs) || 120000;
  const longStructuredTimeout = Math.max(configuredCall, Number(config.longRequestTimeoutMs) || 240000);
  const callTimeoutMs = opts.timeoutMs
    || (proseTask
      ? Math.max(configuredCall, Number(config.proseRequestTimeoutMs) || 420000)
      : (LONG_STRUCTURED_TASKS.has(task) ? longStructuredTimeout : (stream ? 300000 : configuredCall)));
  // 总预算分档：结构化任务 360 秒够用；整章正文（尤其闭环里的重写）要给足，
  // 否则 2400 字会被写到一半掐断，闭环只能暂停等人工。
  // callTotalTimeoutMs 管结构化，proseTotalTimeoutMs 管正文；正文不低于结构化预算。
  const proseBudget = Math.max(
    Number(config.callTotalTimeoutMs) || 0,
    Number(config.proseTotalTimeoutMs) || 900000,
  );
  // 长结构化任务允许跨过两次单次超时（重试一次），总预算也要相应放宽
  const structuredBudget = LONG_STRUCTURED_TASKS.has(task)
    ? Math.max(Number(config.callTotalTimeoutMs) || 0, longStructuredTimeout * 2)
    : Number(config.callTotalTimeoutMs);
  const totalBudgetMs = Math.max(30000,
    Number(opts.totalTimeoutMs)
    || (proseTask ? proseBudget : structuredBudget)
    || (stream ? 480000 : 240000));
  const startedAll = Date.now();
  const remaining = () => totalBudgetMs - (Date.now() - startedAll);
  for (let round = 0; round < (fallback ? 2 : 1); round++) {
    if (round === 1) {
      activeConfig = targetConfig(fallback);
      model = fallback.model;
      body.model = model;
      base = (activeConfig.baseUrl || '').replace(/\/+$/, '');
      url = `${base}/chat/completions`;
      compatFixes = 0;
      lastErr = null;
    }
    for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      if (signal?.aborted) throw new Error('aborted');
      // 每次尝试只能用剩余总预算，且不超过单次上限
      const timeoutMs = Math.min(callTimeoutMs, remaining());
      if (timeoutMs <= 5000) {
        throw Object.assign(new Error(`本次调用超过总预算 ${Math.round(totalBudgetMs / 1000)} 秒，已停止重试`), { budgetExceeded: true });
      }
      const timeoutSignal = AbortSignal.timeout(timeoutMs);
      const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // 平台能力表提供的必需头（如 OpenCode 的 x-opencode-session）打底，
          // 用户在接入里配置的头覆盖它，方便自建网关改 session。
          ...(plan.headers || {}),
          ...(activeConfig.headers || {}),
          ...(activeConfig.apiKey ? { Authorization: `Bearer ${activeConfig.apiKey}` } : {}),
        },
        body: JSON.stringify(body),
        signal: combinedSignal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const err = new Error(`LLM ${res.status}: ${errText.slice(0, 300)}`);
        err.status = res.status;
        if (res.status === 429 || res.status >= 500) { lastErr = err; throw err; }
        throw Object.assign(err, { fatal: true });
      }

      if (stream) {
        let text = '';
        let usage = null;
        let finishReason = '';
        let reasoningChars = 0;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        // 空闲看门狗：连接建立后长时间没有新数据就中止，避免任务无限挂起。
        // 推理型模型首字可能要 1–2 分钟，这里给 150 秒；正常流式每几秒就有 chunk。
        const idleMs = Math.max(60000, Number(config.streamIdleTimeoutMs) || 150000);
        let idleTimer = null;
        const armIdle = () => {
          if (idleTimer) clearTimeout(idleTimer);
          idleTimer = setTimeout(() => {
            try { reader.cancel(new Error(`流式响应 ${Math.round(idleMs / 1000)} 秒没有新数据，已中止`)); } catch {}
          }, idleMs);
        };
        armIdle();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            armIdle();
            buf += decoder.decode(value, { stream: true });
            const lines = buf.split('\n');
            buf = lines.pop() || '';
            for (const line of lines) {
              const t = line.trim();
              if (!t.startsWith('data:')) continue;
            const payload = t.slice(5).trim();
            if (payload === '[DONE]') continue;
            try {
              const j = JSON.parse(payload);
              const delta = j.choices?.[0]?.delta?.content || '';
              if (delta) { text += delta; onDelta?.(delta); }
              // 推理内容单独计数：它和正文共享 max_tokens，是"返回空正文"的元凶
              const rz = j.choices?.[0]?.delta?.reasoning_content || j.choices?.[0]?.delta?.reasoning || '';
              if (rz) reasoningChars += rz.length;
              if (j.choices?.[0]?.finish_reason) finishReason = j.choices[0].finish_reason;
              if (j.usage) usage = j.usage;
            } catch {}
          }
          }
        } finally {
          if (idleTimer) clearTimeout(idleTimer);
        }
        // 截断保护：推理吃光额度时正文为空，不能当成功返回
        if (!text.trim() && finishReason === 'length') {
          const err = new Error(
            reasoningChars > 0
              ? `模型把输出额度全用在推理上（推理 ${reasoningChars} 字），正文为空。已自动关闭推理重试；若仍失败请换非推理模型或调高最大 tokens。`
              : '模型输出被长度上限截断，正文为空。请调高「单次最大 tokens」后重试。',
          );
          err.truncated = true;
          if (attempt < retries) {
            if (reasoningChars > 0 && body.max_tokens) {
              // 推理型网关不能关推理：按已烧掉的推理量 + 原正文预算重算，再留 1.3 倍余量，
              // 单纯乘 1.8 在长正文（2400 字＝6240 tokens）时会再次被推理吃光。
              const needed = Math.round(body.max_tokens + reasoningChars * 1.3 + 800);
              body.max_tokens = Math.min(32000, Math.max(Math.round(body.max_tokens * 1.8), needed));
            }
            lastErr = err;
            await new Promise((r) => setTimeout(r, 400));
            continue;
          }
          throw err;
        }
        if (finishReason === 'length' && text.trim()) {
          // 有正文但被截断：标注出来，让上层决定是否提示
          usage = { ...(usage || {}), truncated: true };
        }
        const completionTokens = usage?.completion_tokens ?? estimateTokens(text);
        const pt = usage?.prompt_tokens ?? promptTokens;
        return {
          text,
          data: json ? extractJSON(text) : null,
          usage: { prompt: pt, completion: completionTokens },
          cost: costOf(pt, completionTokens, activeConfig),
          model,
          task,
          finishReason,
          truncated: finishReason === 'length',
          elapsedMs: Date.now() - started,
        };
      }

      const j = await res.json();
      const text = j.choices?.[0]?.message?.content || '';
      const finishReason = j.choices?.[0]?.finish_reason || '';
      const reasoningText = j.choices?.[0]?.message?.reasoning_content || j.choices?.[0]?.message?.reasoning || '';
      if (!text.trim() && finishReason === 'length') {
        const err = new Error(
          reasoningText
            ? `模型把输出额度全用在推理上（推理 ${String(reasoningText).length} 字），正文为空。已自动关闭推理重试；若仍失败请换非推理模型或调高最大 tokens。`
            : '模型输出被长度上限截断，正文为空。请调高「单次最大 tokens」后重试。',
        );
        err.truncated = true;
        if (attempt < retries) {
          // 有些网关不能关闭推理，只能加预算把“推理 + 正文”一起放下
          if (reasoningText && body.max_tokens) {
            const needed = Math.round(body.max_tokens + String(reasoningText).length * 1.3 + 800);
            body.max_tokens = Math.min(32000, Math.max(Math.round(body.max_tokens * 1.8), needed));
          }
          lastErr = err;
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
        throw err;
      }
      const pt = j.usage?.prompt_tokens ?? promptTokens;
      const ct = j.usage?.completion_tokens ?? estimateTokens(text);
      let data = null;
      if (json) {
        data = extractJSON(text);
        if (!data && attempt < retries) {
          lastErr = new Error('JSON 解析失败');
          continue;
        }
      }
      return { text, data, usage: { prompt: pt, completion: ct }, cost: costOf(pt, ct, activeConfig), model, task, finishReason, truncated: finishReason === 'length', elapsedMs: Date.now() - started };
    } catch (e) {
      if (e.message === 'aborted' || signal?.aborted) throw e;
      if (e.budgetExceeded) throw e;
      // 不同平台/Node 版本抛的超时错误形状不一：name 可能是 TimeoutError/AbortError，
      // message 也可能是 "The operation was aborted due to timeout" 或 "fetch failed" + cause。
      const timeoutLike = e.name === 'TimeoutError' || e.name === 'AbortError'
        || /abort|timeout|timed out/i.test(String(e.message || ''));
      if (timeoutLike) {
        const used = Math.round(Math.min(callTimeoutMs, Math.max(0, remaining())) / 1000);
        lastErr = new Error(`模型 ${used} 秒内没有返回完整结果，已超时（可用总预算 ${Math.round(totalBudgetMs / 1000)} 秒）`);
        lastErr.cause = e;
        // 预算已经不够再试一次时，直接抛，不再空转
        if (remaining() <= 10000) throw Object.assign(new Error(`本次调用超过总预算 ${Math.round(totalBudgetMs / 1000)} 秒，已停止重试`), { budgetExceeded: true });
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 600));
          continue;
        }
        // 重试用尽：抛中文提示。不能落到底部的 `lastErr = e`，
        // 否则会把 "The operation was aborted due to timeout" 这种原始英文异常盖回去。
        throw lastErr;
      }
      // 兼容不同厂商的参数名：max_tokens / temperature / response_format
      if ((e.status === 400 || e.status === 422) && compatFixes < 3) {
        const fix = applyCompatFix(body, e.message);
        if (fix) {
          // 记住这个模型不接受 reasoning_effort，避免每次都先撞 400 再重试
          if (fix === 'drop reasoning_effort') REASONING_UNSUPPORTED.add(`${base}|${model}`);
          compatFixes++;
          attempt--;
          lastErr = e;
          continue;
        }
      }
      if (e.fatal) throw e;
      lastErr = e;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 800 * Math.pow(2, attempt)));
      }
    }
  }
  }
  throw lastErr || new Error('LLM 调用失败');
}
function applyCompatFix(body, message = '') {
  const m = message.toLowerCase();
  if (m.includes('reasoning_effort') && body.reasoning_effort) {
    delete body.reasoning_effort;
    return 'drop reasoning_effort';
  }
  if (m.includes('max_tokens') && body.max_tokens != null) {
    body.max_completion_tokens = body.max_tokens;
    delete body.max_tokens;
    return 'max_tokens→max_completion_tokens';
  }
  if (m.includes('temperature') && body.temperature != null) {
    delete body.temperature;
    return 'drop temperature';
  }
  if (m.includes('response_format') && body.response_format) {
    delete body.response_format;
    return 'drop response_format';
  }
  if (m.includes('stream_options')) {
    delete body.stream_options;
    return 'drop stream_options';
  }
  return null;
}

function mockProseOrJSON({ json, task, ctx }) {
  if (!json) return mockProse(ctx);
  return mockJSON(task, ctx);
}

function costOf(prompt, completion, config) {
  const p = config.pricing || {};
  const c = (prompt / 1e6) * (p.inputPerM || 0) + (completion / 1e6) * (p.outputPerM || 0);
  return Math.round(c * 1e6) / 1e6;
}

/** JSON 任务：失败时带一次"只输出 JSON"的重试；支持 deadline 总预算，预算用尽不再重试 */
export async function chatJSON(opts) {
  const deadline = Number(opts.deadline) || 0;
  const left = () => (deadline ? deadline - Date.now() : Infinity);
  const budgetExceeded = () => {
    const err = new Error('本次生成超过总等待预算，已停止重试');
    err.budgetExceeded = true;
    return err;
  };
  const withBudget = (extra = {}) => {
    const merged = { ...opts, ...extra };
    if (!deadline) return merged;
    const ms = Math.min(Number(opts.timeoutMs) || 120000, left());
    if (ms <= 0) throw budgetExceeded();
    return { ...merged, timeoutMs: ms };
  };
  const first = await chat(withBudget({ json: true }));
  if (first.data) return first;
  if (deadline && left() < 2000) throw budgetExceeded();
  const retry = await chat(withBudget({
    json: true,
    messages: [
      ...opts.messages,
      { role: 'assistant', content: first.text.slice(0, 500) },
      { role: 'user', content: '你上一条输出不是合法 JSON。现在只输出一个合法 JSON 对象，不要任何解释、不要 markdown 代码块。' },
    ],
    temperature: 0,
  }));
  if (!retry.data) {
    const err = new Error('模型未能返回可解析的 JSON');
    err.raw = retry.text;
    throw err;
  }
  return { ...retry, usage: addUsage(first.usage, retry.usage), cost: first.cost + retry.cost };
}

export function addUsage(a = { prompt: 0, completion: 0 }, b = { prompt: 0, completion: 0 }) {
  return { prompt: (a.prompt || 0) + (b.prompt || 0), completion: (a.completion || 0) + (b.completion || 0) };
}

export async function ping(opts = {}) {
  const saved = getConfig();
  const override = opts.config || opts;
  const config = {
    ...saved,
    ...override,
    models: { ...saved.models, ...(override.models || {}) },
    apiKey: override.apiKey || saved.apiKey,
  };
  const target = resolveRoleTarget(config, 'utility');
  const conn = target.connection;
  const provider = conn?.provider || config.provider;
  const baseUrl = conn?.baseUrl || config.baseUrl;
  if (provider === 'mock') return { ok: true, model: 'mock-forge-1', provider: 'mock' };
  if (!baseUrl) return { ok: false, error: '未填写接口地址', provider };
  try {
    const r = await chat({
      messages: [{ role: 'user', content: '回复一个字：好' }],
      role: 'utility',
      model: opts.model || target.model,
      connectionId: opts.model ? '' : target.connectionId,
      config,
      maxTokens: 256,
      temperature: 0,
      tier: 'off',
      retries: 0,
    });
    return { ok: true, model: r.model, provider, sample: r.text.slice(0, 20) };
  } catch (e) {
    return { ok: false, error: e.message, provider, baseUrl };
  }
}
