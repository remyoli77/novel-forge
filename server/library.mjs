/**
 * 作品库：把生成好的作品落盘到一个可配置目录（默认 DATA/library）。
 * 目录指向 OneDrive / 坚果云 / iCloud 的同步文件夹时，即由网盘客户端完成“云端”同步；
 * 这里只做本地文件写入与读取，不内置账号与网络。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DATA, ROOT, getConfig, getProject, getChapter } from './store.mjs';
import { buildMarkdown } from './export.mjs';
import { countWords, nowISO } from './util.mjs';

const BANNED_TOP = new Set(['', '.git', 'node_modules', 'server', 'web', 'scripts', 'tests', 'dist', 'data.backup-20261117']);

/** 归一化/校验作品库根目录；ensure=true 时创建并检查可写。 */
export function libraryRoot({ ensure = true } = {}) {
  const cfg = getConfig();
  const raw = String(cfg.library?.root || '').trim();
  if (!raw) {
    const def = path.join(DATA, 'library');
    if (ensure) {
      fs.mkdirSync(def, { recursive: true });
      fs.accessSync(def, fs.constants.W_OK);
    }
    return { root: def, custom: false };
  }
  if (!path.isAbsolute(raw)) throw new Error('作品库目录必须是绝对路径（例如 D:/小说/墨炉作品）');
  const root = path.resolve(raw);
  if (root === path.parse(root).root) throw new Error('不能把磁盘根目录设为作品库');
  const rel = path.relative(ROOT, root);
  if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) {
    if (BANNED_TOP.has(rel.split(path.sep)[0])) throw new Error('不能把作品库设到程序目录或源码目录里');
  }
  if (ensure) {
    try {
      fs.mkdirSync(root, { recursive: true });
      fs.accessSync(root, fs.constants.W_OK);
    } catch (e) {
      throw new Error(`作品库目录不可写：${root}（${e.code || e.message}）`);
    }
  }
  return { root, custom: true };
}

/** Windows/文件名安全：去掉非法字符与结尾点空格，长度截断。 */
function safeName(raw, max = 60) {
  let s = String(raw || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/[. ]+$/, '').slice(0, max).trim();
  return s || '未命名';
}

function workDirs(root) {
  let ents = [];
  try { ents = fs.readdirSync(root, { withFileTypes: true }); } catch { return []; }
  return ents.filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => path.join(root, e.name))
    .filter((dir) => fs.existsSync(path.join(dir, 'book.json')));
}

function readBookFile(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'book.json'), 'utf8')); } catch { return null; }
}

function findWorkDir(root, pid) {
  for (const dir of workDirs(root)) {
    const book = readBookFile(dir);
    if (book?.pid === pid) return { dir, book };
  }
  return null;
}

/** 写一本（幂等覆盖）：book.json + book.md + chapters/NNNN-标题.md */
export function writeWork(pid) {
  const project = getProject(pid);
  if (!project) throw new Error('项目不存在');
  const chapters = (project.chapters || [])
    .map((c) => getChapter(pid, c.n))
    .filter((ch) => ch && String(ch.text || '').trim())
    .sort((a, b) => a.n - b.n)
    .map((ch) => ({ n: ch.n, title: ch.title || `第${ch.n}章`, text: ch.text.trim(), status: ch.status || '', words: ch.wordCount || countWords(ch.text) }));
  if (!chapters.length) return { ok: true, skipped: true, reason: '还没有正文', pid };

  const { root } = libraryRoot();
  const existing = findWorkDir(root, pid);
  const dir = existing?.dir || path.join(root, `${safeName(project.title, 40)}__${String(pid).slice(-6)}`);
  const chaptersDir = path.join(dir, 'chapters');
  fs.mkdirSync(chaptersDir, { recursive: true });
  // 覆盖时先清掉旧的章节文件，避免改名/重排后留孤儿
  for (const f of fs.readdirSync(chaptersDir)) {
    if (f.endsWith('.md')) fs.unlinkSync(path.join(chaptersDir, f));
  }
  for (const ch of chapters) {
    fs.writeFileSync(
      path.join(chaptersDir, `${String(ch.n).padStart(4, '0')}-${safeName(ch.title, 40)}.md`),
      `# 第${ch.n}章　${ch.title}\n\n${ch.text}\n`,
      'utf8',
    );
  }
  const words = chapters.reduce((sum, ch) => sum + ch.words, 0);
  const book = {
    format: 'novel-forge-work', version: 1,
    pid, title: project.title, premise: project.premise || '', genre: project.genre || '',
    styles: project.styles || [], pov: project.pov || '', tense: project.tense || '', platform: project.platform || '',
    targetChapters: Number(project.lengthPlan?.targetChapters) || chapters.length,
    writtenChapters: chapters.length,
    approved: chapters.filter((ch) => ch.status === 'approved').length,
    words, status: project.status || '', storage: 'local',
    updatedAt: nowISO(),
    chapters: chapters.map((ch) => ({ n: ch.n, title: ch.title, status: ch.status, words: ch.words })),
  };
  fs.writeFileSync(path.join(dir, 'book.json'), JSON.stringify(book, null, 2), 'utf8');
  fs.writeFileSync(path.join(dir, 'book.md'), buildMarkdown(project, chapters), 'utf8');
  return { ok: true, pid, dir, rel: path.relative(root, dir), chapters: chapters.length, words, title: project.title };
}

/** 列出作品库（按更新时间倒序）；目录不可用时带 error 而不是 500。 */
export function listWorks() {
  let root = '';
  let custom = false;
  try {
    const r = libraryRoot({ ensure: false });
    root = r.root; custom = r.custom;
  } catch (e) {
    return { ok: true, root: '', custom: false, works: [], error: e.message };
  }
  const works = workDirs(root)
    .map((dir) => {
      const book = readBookFile(dir);
      if (!book?.pid) return null;
      return {
        pid: book.pid, title: book.title || '未命名', premise: book.premise || '',
        genre: book.genre || '', styles: book.styles || [], pov: book.pov || '', platform: book.platform || '',
        writtenChapters: book.writtenChapters || 0, targetChapters: book.targetChapters || 0,
        words: book.words || 0, approved: book.approved || 0, updatedAt: book.updatedAt || '',
        dir, rel: path.relative(root, dir),
      };
    })
    .filter(Boolean)
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return { ok: true, root, custom, works };
}

/** 读一本：book.json + chapters/*.md 原文 */
export function readWork(pid) {
  const { root } = libraryRoot({ ensure: false });
  const found = findWorkDir(root, pid);
  if (!found) {
    const err = new Error('作品库中没有这部作品（可能还没落盘，点「立即写入」试试）');
    err.status = 404;
    throw err;
  }
  const chapters = fs.readdirSync(path.join(found.dir, 'chapters'))
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => {
      const raw = fs.readFileSync(path.join(found.dir, 'chapters', f), 'utf8');
      const m = raw.match(/^# 第(\d+)章[　 ]*(.*)$/m);
      const n = Number(m?.[1]) || Number(f.split('-')[0]) || 0;
      const title = (m?.[2] || '').trim() || `第${n}章`;
      const text = raw.replace(/^# 第\d+章[　 ]*.*\n+/, '').trim();
      return { n, title, text, words: countWords(text) };
    });
  return { ok: true, work: found.book, dir: found.dir, root, chapters };
}

/** 在系统文件管理器里打开作品目录（仅本机服务，路径必须落在作品库内） */
export function openWorkFolder(pid) {
  const { root } = libraryRoot({ ensure: false });
  const found = findWorkDir(root, pid);
  if (!found) {
    const err = new Error('作品库中没有这部作品');
    err.status = 404;
    throw err;
  }
  const rel = path.relative(root, found.dir);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('目录越界，已拒绝打开');
  const [cmd, args] = process.platform === 'win32'
    ? ['explorer.exe', [found.dir]]
    : process.platform === 'darwin' ? ['open', [found.dir]] : ['xdg-open', [found.dir]];
  try {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
    child.unref();
  } catch (e) {
    throw new Error(`无法打开文件管理器：${e.message}`);
  }
  return { ok: true, dir: found.dir };
}

/** 从作品库删除已落盘目录（只删作品库里的落盘文件，不动 SQLite 主库里的项目数据） */
export function deleteWork(pid) {
  const { root } = libraryRoot({ ensure: false });
  const found = findWorkDir(root, pid);
  if (!found) {
    const err = new Error('作品库中没有这部作品');
    err.status = 404;
    throw err;
  }
  const resolvedRoot = path.resolve(root);
  const resolvedDir = path.resolve(found.dir);
  const rel = path.relative(resolvedRoot, resolvedDir);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || resolvedDir === resolvedRoot || path.dirname(resolvedDir) !== resolvedRoot) {
    throw new Error('目录越界，已拒绝删除');
  }
  if (!fs.existsSync(path.join(resolvedDir, 'book.json'))) {
    throw new Error('目标不是有效的作品目录，已拒绝删除');
  }
  fs.rmSync(resolvedDir, { recursive: true, force: true });
  return { ok: true, pid, dir: resolvedDir, rel, title: found.book?.title || '' };
}

/** 校验当前配置的目录：能创建、可写就返回路径；否则 400 文案 */
export function checkRoot() {
  const { root, custom } = libraryRoot({ ensure: true });
  return { ok: true, root, custom };
}

/** 打开作品库根目录（设置页「打开目录」） */
export function openRootFolder() {
  const { root } = libraryRoot({ ensure: true });
  const [cmd, args] = process.platform === 'win32'
    ? ['explorer.exe', [root]]
    : process.platform === 'darwin' ? ['open', [root]] : ['xdg-open', [root]];
  try {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
    child.unref();
  } catch (e) {
    throw new Error(`无法打开文件管理器：${e.message}`);
  }
  return { ok: true, root };
}

/** 自动落盘：失败只记录，不影响写作/定稿 */
export function autoWriteWork(pid, onLog = null) {
  try {
    if (getConfig().library?.autoWrite === false) return null;
    return writeWork(pid);
  } catch (e) {
    onLog?.(e);
    return null;
  }
}
