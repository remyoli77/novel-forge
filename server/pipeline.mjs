import { getProject, saveProject, getChapter, saveChapter, listProjects, getMemory, saveMemory, saveJobs, getJobs, getConfig } from './store.mjs';
import * as A from './agents.mjs';
import { nowISO, uid, countWords, truncate } from './util.mjs';
import { runChecks, compositeScore } from './checks.mjs';
import { analyzeText, buildProfile } from './style.mjs';
import { validateRulebook, validateOutlineRules, validateOutlineRuleMath, validateOutlineNarrative, ledgerBreach, formatRuleIssues } from './rulebook.mjs';
import { verdictLabel as verdictLabelText } from './verdict.mjs';
import { validateOutlineContinuity } from './continuity.mjs';
import * as Library from './library.mjs';

class PauseSignal extends Error { constructor() { super('__paused__'); } }
class CancelSignal extends Error { constructor() { super('__cancelled__'); } }
class AutoStopError extends Error { constructor(reason) { super(reason); this.name = 'AutoStopError'; } }
/** 需要人处理（规则冲突修不好、前文账本越界等）：任务转为「暂停」而不是「失败」，修好后点继续从这里接着跑 */
class HumanNeededError extends Error { constructor(reason) { super(reason); this.name = 'HumanNeededError'; this.humanNeeded = true; } }

const running = new Map(); // jobId -> { pause:false, cancel:false, controller }
const queue = [];          // jobIds waiting
let activeJobId = null;
const deferredReviews = new Map(); // jobId -> [{ n, promise }]

/** 判定 postprocess 的单轮 autoRepair 是否需要触发定点修复（纯函数，便于单测） */
export function evalAutoRepairTrigger({ review = null, threshold = 3.2, repairOnHigh = true } = {}) {
  const before = review?.composite;
  const verifiedHighs = (review?.issues || [])
    .filter((it) => it?.severity === 'high' && it?.quoteVerified !== false && it?.quoteUnique !== false)
    .length;
  const blockingCount = (review?.ruleAudit?.failed || [])
    .filter((r) => r?.blocking)
    .length;
  const lowScore = typeof before === 'number' && before < threshold;
  const hasHighOrBlocking = repairOnHigh && (verifiedHighs > 0 || blockingCount > 0);
  const trigger = lowScore || hasHighOrBlocking;
  const maxIssues = hasHighOrBlocking ? Math.max(3, Math.min(8, verifiedHighs + blockingCount)) : 3;
  const reason = lowScore
    ? '低分自动修复'
    : (hasHighOrBlocking ? `高危/阻断自动修复（${verifiedHighs} 条已核验 high / ${blockingCount} 项阻断）` : '');
  return { trigger, lowScore, hasHighOrBlocking, verifiedHighs, blockingCount, maxIssues, reason };
}

/** 判定 postprocess 的单轮 autoRepair 结束后是否需要暂停等待人工处理（纯函数，便于单测） */
export function evalAutoRepairStop({ n, review = null, threshold = 3.2, autoRepair = false, repairOnHigh = true, autoRepairPause = true, repairResult = null } = {}) {
  if (!autoRepair || autoRepairPause === false) return null;
  const score = review?.composite;
  const low = typeof score === 'number' && score < threshold;
  const after = evalAutoRepairTrigger({ review, threshold, repairOnHigh });
  const highResidue = repairOnHigh && (after.verifiedHighs > 0 || after.blockingCount > 0);
  if (!low && !highResidue) return null;
  if (low && highResidue) {
    return repairResult
      ? `第${n}章自动修复后仍为 ${score}/5（阈值 ${threshold}），且仍残留 ${after.verifiedHighs} 条已核验 high / ${after.blockingCount} 项阻断，已暂停，等待人工处理。`
      : `第${n}章审校 ${score}/5 低于阈值 ${threshold}，且残留 ${after.verifiedHighs} 条已核验 high / ${after.blockingCount} 项阻断，没有可定点修复的问题，已暂停。`;
  }
  if (highResidue) {
    return repairResult
      ? `第${n}章自动修复后仍残留 ${after.verifiedHighs} 条已核验 high / ${after.blockingCount} 项阻断，已暂停，等待人工处理。`
      : `第${n}章仍残留 ${after.verifiedHighs} 条已核验 high / ${after.blockingCount} 项阻断，且没有可定点修复的问题，已暂停。`;
  }
  return repairResult
    ? `第${n}章自动修复后仍为 ${score}/5（阈值 ${threshold}），已暂停，等待人工处理。`
    : `第${n}章审校 ${score}/5 低于阈值 ${threshold}，且没有可定点修复的问题，已暂停。`;
}

export class JobRunner {
  constructor(hub) {
    this.hub = hub;
    this.recoveredJobs = [];
    this.resumeInterrupted();
  }

  /** 服务重启后，把 running/queued 的 job 标成 interrupted，并记录待自动续跑 */
  resumeInterrupted() {
    this.recoveredJobs = [];
    for (const id of listProjectIdsForJobs()) {
      const jobs = getJobs(id);
      let dirty = false;
      for (const j of jobs) {
        if (j.status === 'running' || j.status === 'queued') {
          j.status = 'interrupted';
          j.error = '服务重启，任务已中断；服务会在启动后自动从上次完成的步骤继续。';
          j.updatedAt = nowISO();
          this.recoveredJobs.push({ projectId: id, jobId: j.id });
          dirty = true;
        }
      }
      if (dirty) saveJobs(id, jobs);
    }
  }

  /**
   * 服务开始监听后调用：自动续跑本次重启前未完成的任务。
   * 只处理 interrupted（running/queued 被重启打断），不碰 paused/cancelled/failed；
   * 最多自动恢复 3 次，避免同一任务反复崩溃时无限重试。
   */
  autoResumeRecovered() {
    const pending = this.recoveredJobs.splice(0);
    let count = 0;
    for (const { projectId, jobId } of pending) {
      const found = this.findJob(jobId);
      if (!found || found.job.status !== 'interrupted') continue;
      const tries = found.job.autoResumeCount || 0;
      if (tries >= 3) {
        this.update(jobId, (j) => {
          j.error = '服务多次中断，已停止自动恢复；请手动点击「恢复」。';
        });
        continue;
      }
      this.update(jobId, (j) => {
        j.autoResumeCount = (j.autoResumeCount || 0) + 1;
        j.logs = j.logs || [];
        j.logs.push({ at: nowISO(), level: 'info', message: `服务重启，自动续跑第 ${j.autoResumeCount} 次` });
        j.error = '服务重启，正在自动恢复…';
      });
      try {
        this.resume(jobId);
        this.emit('job', { projectId, job: this.get(projectId, jobId) });
        count++;
      } catch (e) {
        this.update(jobId, (j) => {
          j.status = 'interrupted';
          j.error = `自动恢复失败：${e.message}`;
        });
      }
    }
    if (count) {
      this.emit('auto_resume', { count });
      console.log(`  已自动恢复 ${count} 个未完成任务`);
    }
    return count;
  }

  list(projectId) {
    return getJobs(projectId);
  }

  get(projectId, jobId) {
    return getJobs(projectId).find((j) => j.id === jobId);
  }

  create(projectId, { type, title, steps, params = {} }) {
    const jobs = getJobs(projectId);
    const job = {
      id: uid('j'),
      projectId,
      type,
      title,
      params,
      status: 'queued',
      steps: steps.map((s) => ({ ...s, status: 'pending', attempt: 0, output: null, error: null })),
      currentStep: 0,
      cost: 0,
      tokens: 0,
      autoResumeCount: 0,
      logs: [],
      createdAt: nowISO(),
      updatedAt: nowISO(),
    };
    jobs.push(job);
    saveJobs(projectId, jobs);
    this.enqueue(job.id);
    return job;
  }

  enqueue(jobId) {
    if (queue.includes(jobId)) return;
    queue.push(jobId);
    this.pump();
  }

  async pump() {
    if (activeJobId) return;
    const nextId = queue.shift();
    if (!nextId) return;
    const found = this.findJob(nextId);
    if (!found) return this.pump();
    if (['paused', 'cancelled', 'done'].includes(found.job.status)) return this.pump();
    activeJobId = nextId;
    const { projectId } = found.job;
    running.set(nextId, { pause: false, cancel: false, controller: null });
    try {
      await this.runJob(projectId, nextId);
    } finally {
      running.delete(nextId);
      activeJobId = null;
      this.pump();
    }
  }

  findJob(jobId) {
    for (const id of listProjectIdsForJobs()) {
      const jobs = getJobs(id);
      const job = jobs.find((j) => j.id === jobId);
      if (job) return { projectId: id, job, jobs };
    }
    return null;
  }

  update(jobId, fn) {
    const found = this.findJob(jobId);
    if (!found) return null;
    fn(found.job);
    found.job.updatedAt = nowISO();
    saveJobs(found.projectId, found.jobs);
    return found.job;
  }

  emit(event, payload) {
    this.hub.send(event, payload);
  }

  /** 启动后台审校：用独立 project 快照，避免与下一章写入并发改同一对象 */
  deferReview(jobId, projectId, n) {
    const clone = getProject(projectId);
    const controller = new AbortController();
    const promise = A.reviewChapter(clone, n, { signal: controller.signal })
      .then((r) => ({ ok: true, n, result: r }))
      .catch((e) => ({ ok: false, n, error: e }));
    const list = deferredReviews.get(jobId) || [];
    list.push({ n, promise, controller });
    deferredReviews.set(jobId, list);
    return promise;
  }

  abortDeferred(jobId) {
    const list = deferredReviews.get(jobId) || [];
    for (const item of list) {
      try { item.controller?.abort(); } catch {}
    }
  }

  /** 把后台审校结果合并回当前 project 对象（评分、成本、用量日志） */
  async flushDeferred(jobId, project = null) {
    const list = deferredReviews.get(jobId) || [];
    if (!list.length) return;
    deferredReviews.delete(jobId);
    const found = this.findJob(jobId);
    const projectId = found?.projectId;
    let target = project;
    for (const item of list) {
      const r = await item.promise;
      if (!r.ok) {
        if (r.error?.name === 'AbortError' || r.error?.message === 'aborted') continue;
        this.emit('job_log', { projectId, jobId, level: 'warn', message: `第${item.n}章后台审校失败：${r.error?.message || '未知错误'}` });
        continue;
      }
      if (!target && projectId) target = getProject(projectId);
      if (!target) continue;
      const review = r.result?.review;
      const meta = target.chapters.find((c) => c.n === item.n);
      if (meta && review) {
        meta.scores = review.scores || meta.scores;
        meta.composite = review.composite ?? meta.composite;
        if (meta.status !== 'approved') meta.status = 'reviewed';
      }
      target.stats = target.stats || { words: 0, cost: 0, calls: 0 };
      target.stats.calls = (target.stats.calls || 0) + (review?.dual ? 2 : 1);
      target.stats.cost = Math.round(((target.stats.cost || 0) + (r.result?.cost || 0)) * 1e6) / 1e6;
      target.stats.tokens = (target.stats.tokens || 0) + (r.result?.usage?.prompt || 0) + (r.result?.usage?.completion || 0);
      target.usageLog = target.usageLog || [];
      target.usageLog.push({
        at: nowISO(), model: review?.models?.critic || '', task: 'review_deferred',
        prompt: r.result?.usage?.prompt || 0, completion: r.result?.usage?.completion || 0,
        cost: r.result?.cost || 0, ms: 0,
      });
      if (target.usageLog.length > 500) target.usageLog = target.usageLog.slice(-500);
      this.update(jobId, (j) => {
        j.cost = Math.round((j.cost + (r.result?.cost || 0)) * 1e6) / 1e6;
        j.tokens += (r.result?.usage?.prompt || 0) + (r.result?.usage?.completion || 0);
      });
      this.emit('job_log', {
        projectId, jobId, level: 'info',
        message: `第${item.n}章后台审校完成：${review?.composite ?? '—'}/5`,
      });
    }
    if (target && (!projectId || getProject(projectId))) saveProject(target);
  }

  async runJob(projectId, jobId) {
    const job = this.get(projectId, jobId);
    if (!job) return;
    this.update(jobId, (j) => { j.status = 'running'; j.startedAt = nowISO(); });
    this.emit('job', { projectId, job: this.get(projectId, jobId) });

    for (let i = 0; i < job.steps.length; i++) {
      const step = job.steps[i];
      if (step.status === 'done' || step.status === 'skipped') continue;
      const ctl = running.get(jobId);
      if (!ctl) return;
      if (ctl.cancel) { await this.flushDeferred(jobId); return this.finish(projectId, jobId, 'cancelled'); }
      if (ctl.pause) { await this.flushDeferred(jobId); return this.finish(projectId, jobId, 'paused'); }

      const attemptNo = (step.attempt || 0) + 1;
      this.update(jobId, (j) => {
        j.currentStep = i;
        j.steps[i].status = 'running';
        j.steps[i].startedAt = nowISO();
        j.steps[i].attempt = attemptNo;
      });
      const liveStep = { ...step, attempt: attemptNo };
      const snapJob = this.get(projectId, jobId);
      if (!snapJob || !getProject(projectId)) return;
      this.emit('job_step', { projectId, jobId, index: i, step: snapJob.steps[i] });

      let result = null;
      let lastErr = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          result = await this.runStep(projectId, jobId, liveStep, i);
          lastErr = null;
          break;
        } catch (e) {
          if (e.name === 'AutoStopError') { await this.flushDeferred(jobId); return this.finish(projectId, jobId, 'paused', e.message); }
          if (e.humanNeeded) {
            // 步骤保持 failed（恢复时会被重置重跑），任务状态转「暂停」：人修好之后点「继续」即可，从这一步接着跑
            this.update(jobId, (j) => {
              j.steps[i].status = 'failed';
              j.steps[i].error = e.message;
              j.steps[i].endedAt = nowISO();
            });
            this.emit('job_log', { projectId, jobId, level: 'warn', message: `需要人工处理：${e.message}` });
            await this.flushDeferred(jobId);
            return this.finish(projectId, jobId, 'paused', e.message);
          }
          if (e.message === '__paused__') { await this.flushDeferred(jobId); return this.finish(projectId, jobId, 'paused'); }
          if (e.message === '__cancelled__') { await this.flushDeferred(jobId); return this.finish(projectId, jobId, 'cancelled'); }
          lastErr = e;
          this.emit('job_log', { projectId, jobId, level: 'warn', message: `步骤「${step.label}」失败（第${attempt + 1}次）：${e.message}` });
          if (e.noRetry) break;
          if (attempt === 0) await new Promise((r) => setTimeout(r, 600));
        }
      }

      if (lastErr) {
        this.update(jobId, (j) => {
          j.steps[i].status = 'failed';
          j.steps[i].error = lastErr.message;
          j.steps[i].endedAt = nowISO();
          j.status = 'failed';
          j.error = `步骤「${step.label}」失败：${lastErr.message}`;
        });
        this.emit('job', { projectId, job: this.get(projectId, jobId) });
        await this.flushDeferred(jobId);
        return;
      }

      const updated = this.get(projectId, jobId);
      const delta = result?.usage ? (result.usage.prompt + result.usage.completion) : 0;
      this.update(jobId, (j) => {
        j.steps[i].status = 'done';
        j.steps[i].endedAt = nowISO();
        j.steps[i].output = result?.summary || null;
        if (result?.noProgress) j.steps[i].noProgress = true;
        j.cost = Math.round((j.cost + (result?.cost || 0)) * 1e6) / 1e6;
        j.tokens += delta;
      });
      const curJob = this.get(projectId, jobId);
      const curProj = getProject(projectId);
      if (!curJob || !curProj) return;
      this.emit('job_step_done', {
        projectId, jobId, index: i,
        step: curJob.steps[i],
        result: result?.public || null,
      });
      saveProject(curProj);

      const after = this.get(projectId, jobId);
      if (result?.autoStop) {
        await this.flushDeferred(jobId);
        return this.finish(projectId, jobId, 'paused', result.autoStop);
      }
      const maxCost = Number(after?.params?.stopOn?.maxCost) || 0;
      if (maxCost > 0 && (after.cost || 0) >= maxCost) {
        await this.flushDeferred(jobId);
        return this.finish(projectId, jobId, 'paused', `累计费用 $${(after.cost || 0).toFixed(4)} 已达到上限 $${maxCost}，自动暂停。`);
      }
    }

    await this.flushDeferred(jobId);
    this.finish(projectId, jobId, 'done');
  }

  finish(projectId, jobId, status, reason = '') {
    this.update(jobId, (j) => {
      j.status = status;
      j.endedAt = nowISO();
      if (status === 'paused') j.error = reason || '已暂停，可随时恢复。';
      if (status === 'cancelled') j.error = reason || '已取消，已完成的内容保留。';
    });
    const job = this.get(projectId, jobId);
    if (!job) return;
    this.emit('job', { projectId, job });
    const projNow = getProject(projectId);
    if (!projNow) return;
    if (job?.type === 'bootstrap') saveProject(projNow);
    // 作品库自动落盘（有正文才写；失败只记日志，不影响任务状态）
    try {
      const r = Library.autoWriteWork(projectId, (e) => {
        this.emit('job_log', { projectId, jobId, level: 'warn', message: `作品库写入失败：${e.message}` });
      });
      if (r && !r.skipped) {
        this.emit('job_log', { projectId, jobId, level: 'info', message: `已写入作品库：${r.rel}（${r.chapters} 章 / ${r.words} 字）` });
      }
    } catch (e) {
      this.emit('job_log', { projectId, jobId, level: 'warn', message: `作品库写入失败：${e.message}` });
    }
  }

  async pause(jobId) {
    const ctl = running.get(jobId);
    if (ctl) {
      ctl.pause = true;
      ctl.controller?.abort();
      this.abortDeferred(jobId);
      this.emit('job_log', { jobId, level: 'info', message: '收到暂停指令，将在当前段落结束后停下。' });
    } else {
      this.update(jobId, (j) => {
        if (j.status === 'queued' || j.status === 'interrupted' || j.status === 'failed') {
          j.status = 'paused';
          j.error = '已暂停。';
        }
      });
    }
    return this.findJob(jobId)?.job;
  }

  resume(jobId) {
    const found = this.findJob(jobId);
    if (!found) throw new Error('任务不存在');
    const job = found.job;
    if (job.status === 'done') throw new Error('任务已完成');
    const ctl = running.get(jobId);
    if (ctl) { ctl.pause = false; return job; }

    // 失败/中断/暂停：重置失败步骤为 pending 后重新入队
    this.update(jobId, (j) => {
      j.status = 'queued';
      j.error = null;
      for (const s of j.steps) {
        if (s.status === 'failed' || s.status === 'running') s.status = 'pending';
      }
    });
    this.enqueue(jobId);
    return this.get(found.projectId, jobId);
  }

  cancel(jobId) {
    const ctl = running.get(jobId);
    if (ctl) {
      ctl.cancel = true;
      ctl.controller?.abort();
      this.abortDeferred(jobId);
    } else {
      this.abortDeferred(jobId);
      this.update(jobId, (j) => {
        if (j.status !== 'done') { j.status = 'cancelled'; j.error = '已取消。'; }
      });
    }
    return this.findJob(jobId)?.job;
  }

  async cancelProject(projectId) {
    const jobs = this.list(projectId) || [];
    for (const j of jobs) {
      this.abortDeferred(j.id);
      if (['running', 'queued'].includes(j.status)) {
        await this.cancel(j.id);
      }
      deferredReviews.delete(j.id);
    }
    for (let i = queue.length - 1; i >= 0; i--) {
      if (jobs.some((j) => j.id === queue[i])) queue.splice(i, 1);
    }
  }

  async runStep(projectId, jobId, step, index) {
    const project = getProject(projectId);
    if (!project) throw new Error('项目不存在');
    const ctl = running.get(jobId);
    const checkGate = () => {
      if (ctl?.cancel) throw new CancelSignal();
      if (ctl?.pause) throw new PauseSignal();
    };

    switch (step.id) {
      case 'bible': {
        checkGate();
        // 规则卡不可执行的恢复路径：圣经与规则卡已经在库里，只复核规则卡，不重生成整本圣经。
        // 这样用户到构思页补好 effects 后点「继续」，能从这一步接着跑而不丢已有圣经。
        if (project.bible?.rulebook && project.bible?.rulebookAudit?.ok === false) {
          const audit = validateRulebook(project, { strict: true });
          if (!audit.ok) {
            const errors = audit.issues.filter((x) => x.level === 'error');
            throw new HumanNeededError(`规则卡仍不可执行（${errors.length} 项结构错误）：${errors.slice(0, 3).map((x) => x.message).join('；')}。请到构思页给操作补上 effects（或重新生成规则卡），再点任务上的「继续」。`);
          }
          project.bible.rulebookAudit = { ok: true, issues: audit.issues };
          saveProject(project);
          this.emit('job_log', { projectId, jobId, level: 'info', message: '规则卡已修复，继续开书（复用现有圣经）' });
          return { bible: project.bible, summary: '规则卡已修复，复用现有圣经', usage: { prompt: 0, completion: 0 }, cost: 0 };
        }
        const r = await A.generateBible(project, step.params?.direction || project._direction);
        saveProject(project);
        return { ...r, summary: `圣经已生成：${r.bible.logline}`, public: { bible: r.bible } };
      }
      case 'volumes': {
        checkGate();
        const r = await A.generateVolumes(project);
        saveProject(project);
        // 预建章节元数据
        for (const v of project.volumes) {
          for (let n = v.fromChapter; n <= v.toChapter; n++) A.ensureChapterMeta(project, n);
        }
        saveProject(project);
        return { ...r, summary: `${r.volumes.length} 卷规划完成`, public: { volumes: r.volumes } };
      }
      case 'outline': {
        checkGate();
        const n = step.params.n;
        const existing = getChapter(projectId, n);
        const meta = project.chapters.find((c) => c.n === n);
        const hasOutline = !!(existing?.outline && (existing.outline.title || (existing.outline.beats || []).length));
        // 批量写默认复用已有大纲；只有缺大纲或前文改动导致 stale 时才重生成
        if (hasOutline && !meta?.stale && !step.params?.force) {
          return { summary: `第${n}章已有大纲，复用`, usage: { prompt: 0, completion: 0 }, cost: 0 };
        }
        const r = await A.generateOutline(project, n);
        saveProject(project);
        if (project.bible?.rulebook) {
          const check = getProject(projectId);
          const errors = [
            ...validateOutlineRules(check, getChapter(projectId, n)).issues,
            ...validateOutlineRuleMath(check, getChapter(projectId, n), { memory: getMemory(projectId) }).issues,
          ].filter((x) => x.level === 'error');
          if (errors.length) {
            const repaired = await A.regenerateOutlineForRuleConflict(check, n, { maxAttempts: 2 });
            if (!repaired.fixed) {
              throw new HumanNeededError(`第${n}章大纲规则冲突，已自动重建 ${repaired.attempts} 次仍未通过：${formatRuleIssues(repaired.issues || errors)}。请到大纲页点「一键按规则重建大纲」或手工修正，然后点任务上的「继续」。`);
            }
            r.outline = repaired.outline;
            r.cost = (r.cost || 0) + (repaired.cost || 0);
            r.usage = {
              prompt: (r.usage?.prompt || 0) + (repaired.usage?.prompt || 0),
              completion: (r.usage?.completion || 0) + (repaired.usage?.completion || 0),
            };
            saveProject(check);
          }
        }
        return { ...r, summary: `第${n}章大纲：${r.outline.title}`, public: { n, outline: r.outline } };
      }
      case 'outline_batch': {
        checkGate();
        const from = Number(step.params.from);
        const to = Number(step.params.to);
        const ns = [];
        for (let n = from; n <= to; n++) ns.push(n);
        const concurrency = step.params.concurrency || 3;
        // 任务被人工恢复（第 2 次及以后）：已通过规则校验的章不再重生成，只补没过的
        const retryMode = (step.attempt || 0) > 1;
        let r;
        try {
          r = await A.generateOutlineBatch(projectId, ns, { concurrency, skipValid: retryMode });
        } catch (e) {
          if (!/^部分章节大纲失败/.test(e.message || '')) throw e;
          // 部分章节没过规则校验：已通过的保留，只给没过的章再一次机会（不连带重做已通过的）
          this.emit('job_log', { projectId, jobId, level: 'warn', message: `${e.message}；正在只重做未通过的章节` });
          try {
            r = await A.generateOutlineBatch(projectId, ns, { concurrency, skipValid: true });
            this.emit('job_log', { projectId, jobId, level: 'info', message: '未通过的章节第二次生成已通过' });
          } catch (retryErr) {
            if (!/^部分章节大纲失败/.test(retryErr.message || '')) throw retryErr;
            const err = new HumanNeededError(`${retryErr.message}。已暂停，等待人工处理：请到大纲页修正这几章的大纲（或用「按规则重建大纲」），然后点任务上的「继续」。`);
            err.noRetry = true;
            throw err;
          }
        }
        const doneText = `${r.chapters?.length || 0} 章完成${r.reused?.length ? `，${r.reused.length} 章复用已通过的大纲` : ''}`;
        return { ...r, summary: `第${from}–${to}章大纲：${doneText}` };
      }
      case 'write': {
        checkGate();
        const n = step.params.n;
        const existingCh = getChapter(projectId, n);
        // 暂停后恢复：已生成的部分内容直接续写，避免重复
        if (existingCh?.text?.trim() && step.attempt > 1) {
          return this.runStep(projectId, jobId, { id: 'continue', label: step.label, params: { n, words: 900 } }, index);
        }
        if (!existingCh?.outline) {
          await A.generateOutline(project, n);
          saveProject(project);
          this.emit('job_log', { projectId, jobId, level: 'info', message: `第${n}章缺少大纲，已自动补生成` });
        }
        // 写前规则闸门：结构冲突 + 数值账本冲突都不允许进入正文生成
        let outlineRepairUsage = { prompt: 0, completion: 0 };
        let outlineRepairCost = 0;
        if (project.bible?.rulebook) {
          // 规则卡本身不可执行（操作没有 effects / 状态无人能改）时，后面怎么写都是错账：
          // 先停下来让人修，不要等大纲/正文一轮轮报“凭空出现”。Mock 的模板规则卡不参与。
          if (getConfig().provider !== 'mock') {
            const rbAudit = validateRulebook(project, { strict: true });
            if (!rbAudit.ok) {
              const errors = rbAudit.issues.filter((x) => x.level === 'error');
              throw new HumanNeededError(`规则卡不可执行（${errors.length} 项结构错误）：${errors.slice(0, 3).map((x) => x.message).join('；')}。请到构思页给操作补上 effects（或重新生成规则卡），再点任务上的「继续」。`);
            }
          }
          const chapterNow = getChapter(projectId, n);
          const audit = validateOutlineRules(project, chapterNow);
          const math = validateOutlineRuleMath(project, chapterNow, { memory: getMemory(projectId) });
          // 前文账本已越界时，重建本章大纲救不了：先定位是「已登记账本」还是「前面某章大纲」造成的
          if (math.prior) {
            const breach = ledgerBreach(project, n);
            if (breach) {
              const text = breach.states.map((s) => `${s.label}=${s.value}（下限 ${s.min}）`).join('，');
              if (breach.committed) {
                throw new HumanNeededError(`前文已登记账本在第${breach.n}章后越界：${text}。重建第${n}章大纲无效；请到大纲页点「重算规则账本」，再点任务上的「继续」。`);
              }
              throw new HumanNeededError(`第${breach.n}章大纲把账本扣到下限以下：${text}。重建第${n}章大纲无效；请先修第${breach.n}章大纲，再点任务上的「继续」。`);
            }
          }
          let allIssues = [...audit.issues, ...(math.issues || [])];
          let errors = allIssues.filter((x) => x.level === 'error');
          if (errors.length) {
            const auto = project.settings?.autoRebuildOutline !== false;
            if (!auto) {
              throw new HumanNeededError(`大纲规则冲突：${formatRuleIssues(errors)}。请先修大纲（修好后点任务上的「继续」再生成本章正文）。`);
            }
            this.emit('job_log', {
              projectId, jobId, level: 'warn',
              message: `第${n}章检测到规则冲突，正在按规则账本自动重建大纲（最多 2 次）`,
            });
            const repaired = await A.regenerateOutlineForRuleConflict(project, n, { maxAttempts: 2 });
            outlineRepairUsage = repaired.usage || outlineRepairUsage;
            outlineRepairCost = repaired.cost || 0;
            saveProject(project);
            if (!repaired.fixed) {
              const missing = (repaired.issues || []).filter((x) => /不在规则系统的 terms/.test(x.message));
              const hint = missing.length ? ` 规则卡缺少操作定义：${missing.map((x) => x.message).join('；')}；请先在构思页规则卡补充，或手工改用已有操作。` : '';
              throw new HumanNeededError(`大纲规则冲突，已自动重建 ${repaired.attempts} 次仍未通过：${formatRuleIssues(repaired.issues || [])}。${hint}请到大纲页点「一键按规则重建大纲」或手工修正，然后点任务上的「继续」。`);
            }
            this.emit('job_log', {
              projectId, jobId, level: 'info',
              message: `第${n}章大纲已按规则账本重建通过（第 ${repaired.attempts} 次尝试）`,
            });
            errors = [];
            allIssues = [];
          }
          const warnings = allIssues.filter((x) => x.level === 'warning');
          if (warnings.length) {
            this.emit('job_log', {
              projectId, jobId, level: 'warn',
              message: `第${n}章规则提示：${warnings.slice(0, 2).map((x) => x.message).join('；')}`,
            });
          }
        }
        if (project.bible?.rulebook) {
          const narrative = validateOutlineNarrative(project, getChapter(projectId, n));
          if (!narrative.ok) {
            this.emit('job_log', {
              projectId, jobId, level: 'warn',
              message: `第${n}章发现 ${narrative.issues.length} 处叙事数字与规则账本冲突，正在先校正大纲`,
            });
            const repairedNarr = await A.repairOutlineNarrative(project, n, { maxAttempts: 2 });
            outlineRepairUsage = {
              prompt: outlineRepairUsage.prompt + (repairedNarr.usage?.prompt || 0),
              completion: outlineRepairUsage.completion + (repairedNarr.usage?.completion || 0),
            };
            outlineRepairCost += repairedNarr.cost || 0;
            saveProject(project);
            if (!repairedNarr.fixed) {
              throw new HumanNeededError(`大纲叙事数字与账本冲突，已自动校正 ${repairedNarr.attempts} 次仍未通过：${formatRuleIssues(repairedNarr.issues || narrative.issues)}。请先到大纲页修正，然后点任务上的「继续」。`);
            }
            this.emit('job_log', {
              projectId, jobId, level: 'info',
              message: `第${n}章大纲叙事数字已按账本校正（第 ${repairedNarr.attempts} 次尝试）`,
            });
          }
        }
        const continuity = validateOutlineContinuity(project, getChapter(projectId, n), { memory: getMemory(projectId) });
        if (continuity.issues?.length) {
          this.emit('job_log', {
            projectId, jobId, level: continuity.ok ? 'warn' : 'info',
            message: `第${n}章连续性提示：${continuity.issues.slice(0, 2).map((x) => x.message).join('；')}`,
          });
        }
        if (project.bible && project.settings?.outlineLogicGate !== false) {
          const logic = await A.reviewOutlineLogic(project, n);
          if (logic.usage) {
            outlineRepairUsage = {
              prompt: outlineRepairUsage.prompt + (logic.usage.prompt || 0),
              completion: outlineRepairUsage.completion + (logic.usage.completion || 0),
            };
          }
          outlineRepairCost += logic.cost || 0;
          if (logic.skipped && logic.warning) {
            this.emit('job_log', { projectId, jobId, level: 'warn', message: `第${n}章大纲逻辑审校跳过：${logic.warning}` });
          } else if (!logic.ok) {
            const high = (logic.issues || []).filter((x) => x.severity === 'high');
            this.emit('job_log', {
              projectId, jobId, level: 'warn',
              message: `第${n}章大纲发现 ${high.length} 处物证/知情/因果硬伤，正在先修大纲`,
            });
            const repaired = await A.repairOutlineLogic(project, n, { issues: logic.issues, maxAttempts: 2 });
            outlineRepairUsage = {
              prompt: outlineRepairUsage.prompt + (repaired.usage?.prompt || 0),
              completion: outlineRepairUsage.completion + (repaired.usage?.completion || 0),
            };
            outlineRepairCost += repaired.cost || 0;
            saveProject(project);
            if (!repaired.fixed) {
              const text = (repaired.issues || []).slice(0, 3)
                .map((x) => `[${x.severity || 'high'}] ${x.where || 'outline'}：${x.why || x.message}`).join('；');
              throw new HumanNeededError(`大纲逻辑审校未通过，已自动修复 ${repaired.attempts} 次仍未解决：${text}。请到大纲页手工修正，然后点任务上的「继续」。`);
            }
            this.emit('job_log', {
              projectId, jobId, level: 'info',
              message: `第${n}章大纲逻辑硬伤已修复（第 ${repaired.attempts} 次尝试）`,
            });
          }
          // 首轮就通过时也要落盘审校结果：medium 级问题（比如“场景同构”）需要在大纲页可见
          if (!logic.skipped && logic.ok) {
            const chNow = getChapter(projectId, n);
            if (chNow?.outline) {
              chNow.outline.logicAudit = { ok: true, issues: logic.issues || [], at: nowISO(), source: '写前逻辑审校' };
              saveChapter(projectId, chNow);
            }
          }
        }
        const drafts = Number(step.params.drafts) || 1;
        // 跨章流水线：写本章时预取下一章大纲，正文落盘后再应用，避免并发写 project
        const lookaheadN = Number(step.params.lookaheadNext) || 0;
        let prefetch = null;
        let prefetchUsage = { prompt: 0, completion: 0 };
        let prefetchCost = 0;
        if (lookaheadN && step.params.lookahead !== false && !getChapter(projectId, lookaheadN)?.outline) {
          prefetch = A.draftOutline(projectId, lookaheadN).catch((e) => ({ error: e }));
          this.emit('job_log', { projectId, jobId, level: 'info', message: `第${lookaheadN}章大纲开始预取（与第${n}章正文并行）` });
        }
        const settlePrefetch = async () => {
          if (!prefetch) return;
          const d = await prefetch;
          if (d.error) {
            this.emit('job_log', { projectId, jobId, level: 'warn', message: `第${lookaheadN}章大纲预取失败：${d.error.message}` });
            return;
          }
          prefetchUsage = d.usage || prefetchUsage;
          prefetchCost = d.cost || 0;
          if (getChapter(projectId, lookaheadN)?.outline) return;
          try {
            A.applyOutlineDraft(project, lookaheadN, d);
            this.emit('job_log', { projectId, jobId, level: 'info', message: `第${lookaheadN}章大纲已预取并复用` });
          } catch (e) {
            this.emit('job_log', { projectId, jobId, level: 'warn', message: `第${lookaheadN}章预取大纲未能应用：${e.message}` });
          }
        };
        if (drafts > 1) {
          const controller = new AbortController();
          ctl.controller = controller;
          try {
            const r = await A.writeChapterDrafts(project, n, {
              count: drafts,
              signal: controller.signal,
              onDraft: (i, total) => {
                this.update(jobId, (j) => { j.steps[index].label = `第${n}章：生成正文（${i}/${total}稿）`; });
                const job = this.get(projectId, jobId);
                if (job) this.emit('job_step', { projectId, jobId, index, step: job.steps[index] });
                if (ctl.pause || ctl.cancel) controller.abort();
              },
            });
            await settlePrefetch();
            saveProject(project);
            this.update(jobId, (j) => { j.steps[index].label = `第${n}章：生成正文`; });
            this.emit('chapter_text', { projectId, n, text: r.text });
            return {
              ...r,
              summary: `第${n}章多稿选优：第${r.chosen}稿 ${countWords(r.text)} 字${r.variance?.homogeneous ? ' · 文风同质化' : ''}${lookaheadN ? ` · 已预取第${lookaheadN}章大纲` : ''}`,
              usage: {
                prompt: (r.usage?.prompt || 0) + prefetchUsage.prompt + outlineRepairUsage.prompt,
                completion: (r.usage?.completion || 0) + prefetchUsage.completion + outlineRepairUsage.completion,
              },
              cost: (r.cost || 0) + prefetchCost + outlineRepairCost,
              public: { n, flags: r.flags, metrics: r.metrics, chosen: r.chosen, reason: r.reason, variance: r.variance || null, lookahead: lookaheadN || null },
            };
          } catch (e) {
            if (e.name === 'AbortError' || e.message === 'aborted') {
              throw ctl.cancel ? new CancelSignal() : new PauseSignal();
            }
            throw e;
          } finally {
            ctl.controller = null;
          }
        }
        let buf = '';
        let pauseRequested = false;
        const controller = new AbortController();
        ctl.controller = controller;
        const base = getChapter(projectId, n);
        const onDelta = (d) => {
          buf += d;
          this.emit('delta', { projectId, jobId, n, text: d });
          if (ctl.pause || ctl.cancel) {
            pauseRequested = true;
            controller.abort();
          }
        };
        try {
          const r = await A.writeChapter(project, n, { onDelta, signal: controller.signal });
          await settlePrefetch();
          saveProject(project);
          this.emit('chapter_text', { projectId, n, text: r.text });
          return {
            ...r,
            summary: `第${n}章 ${countWords(r.text)} 字${lookaheadN ? ` · 已预取第${lookaheadN}章大纲` : ''}`,
            usage: {
              prompt: (r.usage?.prompt || 0) + prefetchUsage.prompt + outlineRepairUsage.prompt,
              completion: (r.usage?.completion || 0) + prefetchUsage.completion + outlineRepairUsage.completion,
            },
            cost: (r.cost || 0) + prefetchCost + outlineRepairCost,
            public: { n, flags: r.flags, metrics: r.metrics, lookahead: lookaheadN || null },
          };
        } catch (e) {
          if (e.name === 'AbortError' || e.message === 'aborted' || pauseRequested) {
            // 新写中途暂停才保留已生成的半段供续写；重写已有正文时中途暂停不拼到旧整章后面，避免内容翻倍
            const ch = getChapter(projectId, n);
            if (ch && buf.trim() && !(base?.text || '').trim()) {
              ch.text = buf.trim();
              ch.wordCount = countWords(ch.text);
              ch.status = 'drafted';
              saveChapter(projectId, ch);
              const meta = project.chapters.find((c) => c.n === n);
              if (meta) { meta.status = 'drafted'; meta.wordCount = ch.wordCount; }
              if (getProject(projectId)) saveProject(project);
              this.emit('chapter_text', { projectId, n, text: ch.text });
            }
            throw ctl.cancel ? new CancelSignal() : new PauseSignal();
          }
          throw e;
        } finally {
          ctl.controller = null;
        }
      }
      case 'continue': {
        checkGate();
        const n = step.params.n;
        let buf = '';
        const controller = new AbortController();
        ctl.controller = controller;
        const r = await A.continueChapter(project, n, {
          onDelta: (d) => {
            buf += d;
            this.emit('delta', { projectId, jobId, n, text: d });
            if (ctl.pause || ctl.cancel) controller.abort();
          },
          signal: controller.signal,
          targetWords: step.params.words || 700,
        }).catch((e) => {
          if (e.name === 'AbortError' || e.message === 'aborted') {
            const ch = getChapter(projectId, n);
            if (buf.trim()) { ch.text += `\n\n${buf.trim()}`; saveChapter(projectId, ch); }
            throw ctl.cancel ? new CancelSignal() : new PauseSignal();
          }
          throw e;
        });
        ctl.controller = null;
        saveProject(project);
        this.emit('chapter_text', { projectId, n, text: r.text });
        return { ...r, summary: `续写完成，共 ${countWords(r.text)} 字` };
      }
      case 'postprocess': {
        checkGate();
        const n = step.params.n;
        const autoRepair = step.params.review !== false
          && project.settings?.autoRepair === true
          && step.params.autoRepair !== false;
        const threshold = Number(project.settings?.autoRepairThreshold) || 3.2;
        let reviewResult = null;
        let chronicleResult = null;
        let repairResult = null;
        await this.flushDeferred(jobId, project);

        const stopMin = Number(this.get(projectId, jobId)?.params?.stopOn?.minScore) || 0;
        const autoLoop = step.params.review !== false
          && step.params.autoLoop !== false
          && project.settings?.autoLoop === true
          && !stopMin;
        const deferred = step.params.deferReview === true
          && step.params.review !== false
          && project.settings?.autoRepair !== true
          && !stopMin;
        if (deferred) {
          // 事实安全：编年史仍在本步完成；审校放到后台，与下一章正文并行
          this.deferReview(jobId, projectId, n);
          if (step.params.chronicle !== false) {
            chronicleResult = await A.chronicleChapter(project, n, { force: true });
          }
          this.emit('job_log', { projectId, jobId, level: 'info', message: `第${n}章审校转入后台，与下一章正文并行` });
        } else if (autoLoop) {
          // 自动闭环：写→审→修/重写→再审，闭环内不暂停，失败才暂停；绑定 AbortController 支持随时暂停/取消
          const controller = new AbortController();
          if (ctl) ctl.controller = controller;
          let loop;
          try {
            loop = await A.autoLoopChapter(project, n, {
              maxRounds: Number(step.params.autoLoopRounds) || undefined,
              maxCost: Number(step.params.autoLoopMaxCost) || undefined,
              signal: controller.signal,
              checkGate,
              onRound: (round, verdict, cost) => {
                this.emit('job_log', {
                  projectId, jobId, level: verdict.verdict === 'accept' ? 'info' : 'warn',
                  message: `第${n}章自动闭环第 ${round} 轮：${verdictLabelText(verdict.verdict)}（${verdict.reasons.join('；')}）`,
                });
              },
            });
          } catch (e) {
            if (e.name === 'AbortError' || e.message === 'aborted') {
              throw ctl?.cancel ? new CancelSignal() : new PauseSignal();
            }
            throw e;
          } finally {
            if (ctl && ctl.controller === controller) ctl.controller = null;
          }
          const ch = getChapter(projectId, n);
          reviewResult = ch?.review ? { review: ch.review, usage: loop.usage, cost: loop.cost } : null;
          this.emit('job_log', {
            projectId, jobId, level: loop.ok ? 'info' : 'warn',
            message: loop.ok
              ? `第${n}章自动闭环通过（${loop.rounds} 轮，$${loop.cost.toFixed(4)}）`
              : `第${n}章自动闭环未通过：${loop.stopReason}`,
          });
          const stop = loop.ok ? null : `第${n}章自动闭环 ${loop.rounds} 轮未通过：${loop.stopReason}。已暂停，等待人工处理。`;
          return {
            summary: `自动闭环 ${loop.rounds} 轮 · ${loop.ok ? '通过' : '未通过'} · 记忆已登记`,
            usage: loop.usage,
            cost: loop.cost,
            autoStop: stop,
            public: { autoLoop: { verdict: loop.verdict, rounds: loop.rounds, stopReason: loop.stopReason, history: loop.history } },
          };
        } else if (autoRepair) {
          reviewResult = await A.reviewChapter(project, n);
          const gate = evalAutoRepairTrigger({
            review: reviewResult?.review,
            threshold,
            repairOnHigh: project.settings?.autoRepairOnHigh !== false,
          });
          if (gate.trigger) {
            try {
              repairResult = await A.repairFromReview(project, n, { maxIssues: gate.maxIssues });
              reviewResult = { review: repairResult.review, usage: repairResult.usage, cost: repairResult.cost };
              const effApplied = typeof repairResult.effectiveApplied === 'number'
                ? repairResult.effectiveApplied
                : (repairResult.reverted ? 0 : (repairResult.applied?.length || 0));
              this.emit('job_log', {
                projectId, jobId, level: 'info',
                message: `第${n}章${gate.reason}：${repairResult.before} → ${repairResult.after}（${effApplied} 处${repairResult.reverted ? '，已回滚' : ''}）`,
              });
            } catch (e) {
              this.emit('job_log', {
                projectId, jobId, level: 'warn',
                message: `第${n}章${gate.reason}未执行：${e.message}`,
              });
            }
          }
          if (step.params.chronicle !== false) {
            chronicleResult = await A.chronicleChapter(project, n, { force: true });
          }
        } else {
          [reviewResult, chronicleResult] = await Promise.all([
            step.params.review === false ? Promise.resolve(null) : A.reviewChapter(project, n),
            step.params.chronicle === false ? Promise.resolve(null) : A.chronicleChapter(project, n, { force: true }),
          ]);
        }
        saveProject(project);

        // 把编年史识别出的缺失 beat 合并进章节 flags
        if (chronicleResult?.memory) {
          const sum = (chronicleResult.memory.summaries || []).find((x) => x.n === n);
          if (sum?.beatsMissing?.length) {
            const ch = getChapter(projectId, n);
            if (ch) {
              ch.flags = [...(ch.flags || []).filter((f) => f.type !== 'beat'), {
                type: 'beat', severity: 'medium',
                detail: `${sum.beatsMissing.length} 个 beat 未在正文中识别到：${sum.beatsMissing.slice(0, 3).join('；')}`,
              }];
              saveChapter(projectId, ch);
            }
          }
        }
        if (repairResult) {
          const ch = getChapter(projectId, n);
          if (ch?.review) {
            const effApplied = typeof repairResult.effectiveApplied === 'number'
              ? repairResult.effectiveApplied
              : (repairResult.reverted ? 0 : (repairResult.applied?.length || 0));
            ch.review.autoRepair = {
              before: repairResult.before,
              after: repairResult.after,
              applied: effApplied,
              reverted: !!repairResult.reverted,
              skipped: repairResult.skipped?.length || 0,
              at: nowISO(),
            };
            saveChapter(projectId, ch);
          }
        }
        const score = reviewResult?.review?.composite;
        const autoStop = evalAutoRepairStop({
          n,
          review: reviewResult?.review,
          threshold,
          autoRepair,
          repairOnHigh: project.settings?.autoRepairOnHigh !== false,
          autoRepairPause: project.settings?.autoRepairPause !== false,
          repairResult,
        });
        return {
          summary: deferred ? `审校转入后台 · 记忆已登记` : `审校 ${score ?? '—'}/5${repairResult ? `（自动修复 ${repairResult.before}→${repairResult.after}）` : ''} · 记忆已登记`,
          usage: {
            prompt: (reviewResult?.usage?.prompt || 0) + (chronicleResult?.usage?.prompt || 0),
            completion: (reviewResult?.usage?.completion || 0) + (chronicleResult?.usage?.completion || 0),
          },
          cost: (reviewResult?.cost || 0) + (chronicleResult?.cost || 0),
          autoStop,
          public: deferred
            ? { deferredReview: n }
            : repairResult ? { autoRepair: { before: repairResult.before, after: repairResult.after } } : null,
        };
      }
      case 'review': {
        checkGate();
        const n = step.params.n;
        const r = await A.reviewChapter(project, n);
        saveProject(project);
        const high = (r.review?.issues || []).filter((x) => x.severity === 'high' && x.status !== 'fixed').length;
        return { ...r, summary: `第${n}章审校完成：综合 ${r.review?.composite ?? '—'}/5，high ${high} 条`, public: { review: r.review, flags: r.flags } };
      }
      case 'rulebook': {
        checkGate();
        const r = await A.generateRulebook(project);
        project.bible = project.bible || {};
        project.bible.rulebook = r.rulebook;
        const audit = validateRulebook(project, { strict: true });
        project.bible.rulebookAudit = { ok: audit.ok, issues: audit.issues };
        saveProject(project);
        const errs = (audit.issues || []).filter((x) => x.level === 'error').length;
        return {
          ...r,
          noProgress: !audit.ok && errs > 0 && !(r.rulebook?.terms || []).length,
          summary: `规则卡已生成（${(r.rulebook?.terms || []).length} 个操作、${(r.rulebook?.state || []).length} 个状态；结构校验${audit.ok ? '通过' : `仍有 ${errs} 项错误`}）`,
          public: { rulebook: r.rulebook, audit },
        };
      }
      case 'outline_repair': {
        checkGate();
        const n = step.params.n;
        const r = await A.repairOutlineComprehensive(project, n, {
          memory: getMemory(projectId),
          forceRuleRebuild: step.params?.forceRuleRebuild !== false,
        });
        saveProject(project);
        if (!r.ok) {
          throw new HumanNeededError(`第${n}章大纲修复未通过：${r.notes.join('；')}。请到大纲页手工调整。`);
        }
        return {
          usage: r.usage, cost: r.cost,
          noProgress: r.repaired === 0,
          summary: `${r.notes.join('；') || `第${n}章大纲已校验通过`}。`,
          public: { repaired: r.repaired, notes: r.notes },
        };
      }
      case 'repair_chapter': {
        checkGate();
        const n = step.params.n;
        const chBefore = getChapter(projectId, n);
        if (!chBefore?.text?.trim()) throw new Error(`第${n}章还没有正文，没法修复`);
        const beforeHighs = (chBefore.review?.issues || []).filter((x) => x.severity === 'high' && x.status !== 'fixed' && x.quoteVerified !== false).length;
        const r = await A.repairFromReview(project, n, { maxIssues: step.params?.maxIssues || 4 });
        saveProject(project);
        const chAfter = getChapter(projectId, n);
        const afterHighs = (chAfter?.review?.issues || []).filter((x) => x.severity === 'high' && x.status !== 'fixed' && x.quoteVerified !== false).length;
        const appliedCount = r.reverted ? 0 : (r.applied?.length || 0);
        const scoreDropped = r.after != null && r.before != null && r.after < r.before;
        const noProgress = Boolean(r.reverted) || appliedCount === 0 || (scoreDropped && afterHighs >= beforeHighs);
        const summary = r.reverted
          ? `第${n}章定点修复未改善并已自动回滚原稿（${r.revertReason || '复审结果变差'}；high 仍为 ${afterHighs} 条）`
          : appliedCount === 0
            ? `第${n}章定点修复未应用改动（0 处；high 仍为 ${afterHighs} 条）`
            : `第${n}章定点修复：${r.before ?? '—'} → ${r.after ?? '—'}（应用 ${appliedCount} 处；high ${beforeHighs}→${afterHighs}）${scoreDropped ? '，分数有所下降，可在写作页回滚' : ''}`;
        return {
          ...r,
          noProgress,
          summary,
          public: { before: r.before, after: r.after, reverted: !!r.reverted, appliedCount, beforeHighs, afterHighs, noProgress },
        };
      }
      case 'theme_pool': {
        checkGate();
        const r = await A.generateThemePool(project, step.params || {});
        saveProject(project);
        return { ...r, summary: `主题池补充 ${r.added} 条（语义重复跳过 ${r.skipped} 条）` };
      }
      case 'import_characters': {
        checkGate();
        const chs = project.chapters.slice(0, 4).map((m) => getChapter(projectId, m.n)).filter(Boolean);
        const sample = chs.map((c) => c.text || '').join('\n\n').slice(0, 14000);
        const r = await A.extractCharacters(project, sample);
        saveProject(project);
        return { ...r, summary: `识别出 ${r.characters.length} 位主要人物` };
      }
      case 'import_bible': {
        checkGate();
        if (project.bible) return { summary: '已有圣经，跳过', usage: { prompt: 0, completion: 0 }, cost: 0 };
        const chs = project.chapters.slice(0, 4).map((m) => getChapter(projectId, m.n)).filter(Boolean);
        const sample = chs.map((c) => c.text || '').join('\n\n').slice(0, 14000);
        const r = await A.generateBibleFromText(project, sample);
        saveProject(project);
        return { ...r, summary: `已从正文反推全书圣经：${r.bible.logline || ''}` };
      }
      case 'style_backfill': {
        checkGate();
        const from = Number(step.params.from) || 1;
        const to = Number(step.params.to) || project.chapters.length;
        const metas = project.chapters.filter((m) => m.n >= from && m.n <= to && (m.wordCount || 0) > 0).slice(0, 8);
        const sample = metas.map((m) => getChapter(projectId, m.n)?.text || '').join('\n\n').slice(0, 30000);
        if (!sample.trim()) throw new Error('区间内没有可分析的正文');
        project.styleProfile = buildProfile(analyzeText(sample), { source: 'backfill' });
        saveProject(project);
        return { summary: `文风指纹已回填（${metas.length} 章样本）`, public: { profile: project.styleProfile } };
      }
      case 'chronicle': {
        checkGate();
        const n = step.params.n;
        const r = await A.chronicleChapter(project, n, { force: true });
        saveProject(project);
        return { ...r, summary: `记忆已登记：${truncate(r.extracted?.summary || '', 60)}`, public: { memory: r.memory } };
      }
      case 'drift': {
        checkGate();
        const n = step.params.n;
        // 主线贴合检测是辅助信号：网络/网关抖动不该把整章判失败（正文和审校已经落盘）。
        let r;
        try {
          r = await A.driftCheck(project, n);
        } catch (e) {
          const transient = /fetch failed|terminated|aborted|timeout|ECONNRESET|socket/i.test(String(e.message || ''));
          if (!transient) throw e;
          this.emit('job_log', { projectId, jobId, level: 'warn', message: `第${n}章主线贴合检测失败，已跳过：${e.message}` });
          return { summary: `主线贴合检测跳过：${e.message}`, cost: 0, usage: { prompt: 0, completion: 0 } };
        }
        const meta = project.chapters.find((c) => c.n === n);
        if (meta && typeof r.score === 'number') {
          meta.drift = { score: r.score, reason: r.reason, fix: r.fix, at: nowISO() };
          saveProject(project);
        }
        const jobNow = this.get(projectId, jobId);
        const stop = jobNow?.params?.stopOn || {};
        if (stop.minScore && meta?.composite != null && meta.composite < Number(stop.minScore)) {
          this.update(jobId, (j) => { j.steps[index].status = 'done'; j.steps[index].endedAt = nowISO(); });
          throw new AutoStopError(`第${n}章评分 ${meta.composite} 低于阈值 ${stop.minScore}，自动暂停。`);
        }
        if (stop.minDrift && typeof r.score === 'number' && r.score < Number(stop.minDrift)) {
          this.update(jobId, (j) => { j.steps[index].status = 'done'; j.steps[index].endedAt = nowISO(); });
          throw new AutoStopError(`第${n}章主线贴合度 ${r.score} 低于阈值 ${stop.minDrift}，自动暂停。`);
        }
        return { ...r, summary: `主线贴合度 ${r.score ?? '—'}/5` };
      }
      case 'mark_stale': {
        const list = step.params.chapters || [];
        for (const n of list) {
          const meta = project.chapters.find((c) => c.n === n);
          if (meta) meta.stale = true;
        }
        saveProject(project);
        return { summary: `已标记 ${list.length} 章为 stale`, cost: 0, usage: { prompt: 0, completion: 0 } };
      }
      case 'export': {
        return { summary: '导出由前端完成', cost: 0, usage: { prompt: 0, completion: 0 } };
      }
      default:
        throw new Error(`未知步骤：${step.id}`);
    }
  }
}

function listProjectIdsForJobs() {
  return listProjects().map((p) => p.id);
}

/* ---------------- 任务模板 ---------------- */

export function buildBootstrapSteps(params) {
  const steps = [{ id: 'bible', label: '建立全书圣经', params: { direction: params.direction } }];
  steps.push({ id: 'volumes', label: '规划分卷结构' });
  const outlineCount = params.outlineCount ?? 3;
  if (outlineCount > 0) {
    steps.push({ id: 'outline_batch', label: `并发生成第1–${outlineCount}章大纲`, params: { from: 1, to: outlineCount } });
  }
  return steps;
}

export function buildOutlineSteps(range, chunk = 3) {
  const { from, to } = range;
  const steps = [];
  for (let start = from; start <= to; start += chunk) {
    const end = Math.min(to, start + chunk - 1);
    steps.push({
      id: 'outline_batch',
      label: end === start ? `生成第${start}章大纲` : `并发生成第${start}–${end}章大纲`,
      params: { from: start, to: end },
    });
  }
  return steps;
}

export function buildChapterSteps(n, { review = true, chronicle = true, drift = true, drafts = 1, forceOutline = false } = {}) {
  const steps = [
    { id: 'outline', label: `第${n}章：生成大纲`, params: { n, ...(forceOutline ? { force: true } : {}) } },
    { id: 'write', label: `第${n}章：生成正文${drafts > 1 ? `（${drafts}稿选优）` : ''}`, params: { n, drafts } },
  ];
  if (review && chronicle) {
    steps.push({ id: 'postprocess', label: `第${n}章：审校并登记记忆`, params: { n } });
  } else {
    if (review) steps.push({ id: 'review', label: `第${n}章：审校`, params: { n } });
    if (chronicle) steps.push({ id: 'chronicle', label: `第${n}章：登记记忆`, params: { n } });
  }
  if (drift) steps.push({ id: 'drift', label: `第${n}章：主线贴合检测`, params: { n } });
  return steps;
}

export function buildBatchWriteSteps(range, opts = {}) {
  const steps = [];
  for (let n = range.from; n <= range.to; n++) {
    const chapterSteps = buildChapterSteps(n, opts);
    if (opts.pipeline !== false && n < range.to) {
      const writeStep = chapterSteps.find((s) => s.id === 'write');
      if (writeStep) writeStep.params.lookaheadNext = n + 1;
      const post = chapterSteps.find((s) => s.id === 'postprocess');
      if (post && opts.deferReview !== false) post.params.deferReview = true;
    }
    steps.push(...chapterSteps);
  }
  return steps;
}

export { PauseSignal, CancelSignal };
