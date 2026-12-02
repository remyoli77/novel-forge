/**
 * 本机 OCR：截图/图片 → Windows.Media.Ocr → 文本。
 * 不调用外部服务；图片只落在本机临时目录，识别后删除。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DATA } from './store.mjs';
import { uid } from './util.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT = path.join(DATA, '..', 'scripts', 'ocr.ps1');
const TMP_DIR = path.join(DATA, 'tmp');

function normalize(text = '') {
  let s = String(text).replace(/\r/g, '');
  for (let i = 0; i < 4; i++) {
    s = s.replace(/([\u3400-\u9fff])[ \t]+(?=[\u3400-\u9fff])/g, '$1');
  }
  s = s
    .replace(/[ \t]+([，。！？；：、）》】”’])/g, '$1')
    .replace(/([（《【“‘])[ \t]+/g, '$1')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return s;
}

export async function ocrDataUrl(dataUrl) {
  if (process.platform !== 'win32') {
    throw new Error('本机 OCR 目前仅支持 Windows（Windows.Media.Ocr）；macOS/Linux 请先手动粘贴文字');
  }
  const m = String(dataUrl || '').match(/^data:image\/(png|jpe?g);base64,([\s\S]+)$/i);
  if (!m) throw new Error('只支持 PNG/JPG 图片');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length) throw new Error('图片为空');
  if (buf.length > 12 * 1024 * 1024) throw new Error('图片超过 12MB，请先压缩');
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const id = uid('ocr');
  const img = path.join(TMP_DIR, `${id}.png`);
  const out = path.join(TMP_DIR, `${id}.txt`);
  try {
    fs.writeFileSync(img, buf);
    await execFileAsync('powershell.exe', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass',
      '-File', SCRIPT,
      '-Path', img,
      '-Out', out,
      '-Language', 'zh-Hans-CN',
    ], { timeout: 45000, windowsHide: true, maxBuffer: 1024 * 1024 });
    const raw = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
    const text = normalize(raw);
    if (!text || text.replace(/\s/g, '').length < 2) {
      throw new Error('没有识别到文字；请确认截图清晰、包含文本');
    }
    return { text, chars: text.replace(/\s/g, '').length };
  } finally {
    try { fs.unlinkSync(img); } catch {}
    try { fs.unlinkSync(out); } catch {}
  }
}
