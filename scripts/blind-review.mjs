#!/usr/bin/env node
/**
 * 真实模型盲评打包器：把两份生成文稿匿名成「作品甲 / 作品乙」，先盲评、后揭晓。
 *
 * 两种输入：
 *   1) 本地文本文件：
 *      node scripts/blind-review.mjs --a path/a.txt --b path/b.txt --out eval/blind/run-01 --title "第1章 A/B"
 *   2) 已生成的项目章节（通过本地服务 API 读取，默认 http://127.0.0.1:4477/api）：
 *      node scripts/blind-review.mjs --api http://127.0.0.1:4477/api \
 *           --a-project p_xxx --b-project p_yyy --chapter 1 --out eval/blind/run-01
 *
 * 产物（写到 --out 目录）：
 *   - review.md         给评审看的盲评材料（作品甲/乙随机顺序，不含来源）
 *   - answer-key.json   揭晓映射 + sha256/字数 + 创建时间（评审前不要打开）
 *
 * 说明：只做“盲化 + 收集模板”，不做自动打分；评分维度与判定口径见 docs/REAL_MODEL_EVAL.md。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (name, fallback = '') => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
};
const has = (name) => argv.includes(`--${name}`);

if (has('help') || has('h')) {
  console.log(`用法：
  node scripts/blind-review.mjs --a <a.txt> --b <b.txt> [--out <dir>] [--title <标题>]
  node scripts/blind-review.mjs --api <http://127.0.0.1:4477/api> --a-project <id> --b-project <id> [--chapter 1] [--out <dir>]`);
  process.exit(0);
}

const API = String(arg('api', 'http://127.0.0.1:4477/api')).replace(/\/+$/, '');
const OUT = path.resolve(String(arg('out', path.join(ROOT, 'eval', 'blind', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)))));
const TITLE = String(arg('title', '真实模型盲评'));
const CHAPTER = Math.max(1, Math.round(Number(arg('chapter', 1)) || 1));
const LABEL_A = String(arg('label-a', ''));
const LABEL_B = String(arg('label-b', ''));

const cleanText = (t) => String(t || '').replace(/\r\n/g, '\n').trim();
const sha = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex').slice(0, 16);

async function readChapter(projectId, chapter, api) {
  const res = await fetch(`${api}/projects/${encodeURIComponent(projectId)}/chapters/${chapter}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(`读取 ${projectId} 第${chapter}章失败：${data.error || res.status}`);
  const ch = data.chapter || data;
  if (!ch.text || !String(ch.text).trim()) throw new Error(`${projectId} 第${chapter}章还没有正文`);
  return cleanText(ch.text);
}

async function resolveInputs() {
  const aFile = arg('a', '');
  const bFile = arg('b', '');
  let aText = '';
  let bText = '';
  let metaA = {};
  let metaB = {};
  if (aFile || bFile) {
    if (!aFile || !bFile || aFile === true || bFile === true) throw new Error('请同时提供 --a 与 --b 两个文本文件（或改用 --a-project/--b-project）');
    aText = cleanText(fs.readFileSync(path.resolve(ROOT, String(aFile)), 'utf8'));
    bText = cleanText(fs.readFileSync(path.resolve(ROOT, String(bFile)), 'utf8'));
    metaA = { source: 'file', label: LABEL_A || String(aFile) };
    metaB = { source: 'file', label: LABEL_B || String(bFile) };
  } else {
    const pa = arg('a-project', '');
    const pb = arg('b-project', '');
    if (!pa || !pb || pa === true || pb === true) throw new Error('请提供 --a/--b 文件，或 --a-project/--b-project 项目 ID');
    aText = await readChapter(String(pa), CHAPTER, API);
    bText = await readChapter(String(pb), CHAPTER, API);
    metaA = { source: 'api', projectId: String(pa), chapter: CHAPTER, label: LABEL_A || String(pa) };
    metaB = { source: 'api', projectId: String(pb), chapter: CHAPTER, label: LABEL_B || String(pb) };
  }
  if (!aText) throw new Error('作品 A 正文为空');
  if (!bText) throw new Error('作品 B 正文为空');
  return { aText, bText, metaA, metaB };
}

function blindBlock(name, text) {
  return `## ${name}\n\n${text}\n`;
}

const { aText, bText, metaA, metaB } = await resolveInputs();
const aFirst = crypto.randomInt(2) === 0;
const jia = aFirst ? aText : bText;
const yi = aFirst ? bText : aText;
const jiaMeta = aFirst ? metaA : metaB;
const yiMeta = aFirst ? metaB : metaA;
const same = sha(aText) === sha(bText);

fs.mkdirSync(OUT, { recursive: true });
const review = `# ${TITLE} · 盲评材料

> 评审规则：只根据下面两篇正文评分，**不要打开 answer-key.json**，直到两份评分都写完。
> 两篇来自同一设定 / 同一章任务，顺序已随机；评分标准见 docs/REAL_MODEL_EVAL.md。

## 评分表（每项 1–5 分，5 最好）

| 维度 | 作品甲 | 作品乙 | 备注（必填一句理由） |
| :--- | :---: | :---: | :--- |
| 追读感（开篇钩子 / 节奏 / 章末想不想看下一章） |  |  |  |
| 连贯性（事件因果 / 时间地点 / 与本章大纲和账本一致） |  |  |  |
| 人物一致性与声线（行为动机 / 说话像不像同一个人） |  |  |  |
| 文风与去 AI 腔（具体动作细节 / 不套话 / 不总结陈词） |  |  |  |
| 指令遵循（mustInclude / mustAvoid / mustRegex / 视角） |  |  |  |
| 篇幅与节奏控制（是否贴近目标字数、有无灌水或截断） |  |  |  |
| **总分（满分 25）** |  |  |  |

## 盲选（必填）

- 更想继续读哪一篇：☐ 作品甲　☐ 作品乙　☐ 打平
- 一句话理由：
- 不能接受的问题（任何一篇有硬伤直接写在这里）：

---

${blindBlock('作品甲', jia)}
---

${blindBlock('作品乙', yi)}`;

const key = {
  createdAt: new Date().toISOString(),
  title: TITLE,
  chapter: CHAPTER,
  note: '评分完成前不要打开本文件；本文件只用于揭晓作品甲/乙对应哪一份输入。',
  identical: same,
  assignment: {
    '作品甲': { ...jiaMeta, chars: jia.length, sha256: sha(jia) },
    '作品乙': { ...yiMeta, chars: yi.length, sha256: sha(yi) },
  },
};
fs.writeFileSync(path.join(OUT, 'review.md'), review, 'utf8');
fs.writeFileSync(path.join(OUT, 'answer-key.json'), JSON.stringify(key, null, 2), 'utf8');

console.log(`盲评材料已生成：${OUT}`);
console.log(`  review.md（给评审） · answer-key.json（揭晓用，评分前勿看）`);
if (same) console.warn('  ⚠️ 两份正文 hash 相同，可能不是两次不同生成。');
console.log(`  作品甲 ${jia.length} 字 / 作品乙 ${yi.length} 字（顺序已随机）`);
