/** 导出：EPUB / DOCX / Markdown / 纯文本 */
import { makeZip } from './zip.mjs';
import { countWords } from './util.mjs';
import { platformChapterTitle } from './platforms.mjs';

export function xml(s = '') {
  // 清洗 XML 1.0 非法控制字符，防止导出的 DOCX/EPUB 被阅读器判损坏
  return String(s)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const paras = (text = '') => text.split(/\n+/).map((p) => p.trim()).filter(Boolean);

export function buildMarkdown(project, chapters) {
  const out = [`# ${project.title}\n`];
  if (project.premise) out.push(`> ${project.premise}\n`);
  for (const ch of chapters) {
    out.push(`\n## 第${ch.n}章　${ch.title || ''}\n`);
    out.push(ch.text || '');
  }
  return out.join('\n');
}

export function buildPlain(project, chapters) {
  const out = [`${project.title}\n`];
  for (const ch of chapters) out.push(`\n第${ch.n}章　${ch.title || ''}\n\n${ch.text || ''}\n`);
  return out.join('\n');
}

export function buildEpub(project, chapters) {
  const uuid = `urn:uuid:${project.id.replace(/[^a-zA-Z0-9]/g, '')}-${Date.now()}`;
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const files = [];

  files.push({ name: 'mimetype', data: 'application/epub+zip', store: true });
  files.push({
    name: 'META-INF/container.xml',
    data: `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`,
  });

  files.push({
    name: 'OEBPS/style.css',
    data: `html,body{margin:0;padding:0;background:#fbf8f2;color:#1d1b18;}
body{font-family:"Noto Serif SC","Songti SC",serif;line-height:1.85;}
h1{font-size:1.35em;margin:1.6em 0 1.2em;font-weight:600;letter-spacing:.03em;}
p{margin:0 0 .95em;text-indent:2em;font-size:1em;}
`,
  });

  const manifest = [];
  const spine = [];
  chapters.forEach((ch, i) => {
    const id = `ch${i + 1}`;
    const href = `text/${i + 1}.xhtml`;
    const body = paras(ch.text).map((p) => `<p>${xml(p)}</p>`).join('\n');
    files.push({
      name: `OEBPS/${href}`,
      data: `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN" lang="zh-CN">
<head><title>${xml(ch.title || `第${ch.n}章`)}</title><link rel="stylesheet" href="../style.css"/></head>
<body><h1>第${ch.n}章　${xml(ch.title || '')}</h1>
${body}
</body></html>`,
    });
    manifest.push(`<item id="${id}" href="${href}" media-type="application/xhtml+xml"/>`);
    spine.push(`<itemref idref="${id}"/>`);
  });

  const navItems = chapters.map((ch, i) =>
    `<li><a href="text/${i + 1}.xhtml">第${ch.n}章　${xml(ch.title || '')}</a></li>`).join('\n');

  files.push({
    name: 'OEBPS/nav.xhtml',
    data: `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN" lang="zh-CN">
<head><title>目录</title></head>
<body><nav epub:type="toc" id="toc"><h1>目录</h1><ol>${navItems}</ol></nav></body></html>`,
  });

  const navPoints = chapters.map((ch, i) => `
    <navPoint id="np${i + 1}" playOrder="${i + 1}">
      <navLabel><text>第${ch.n}章　${xml(ch.title || '')}</text></navLabel>
      <content src="text/${i + 1}.xhtml"/>
    </navPoint>`).join('');

  files.push({
    name: 'OEBPS/toc.ncx',
    data: `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="${xml(uuid)}"/></head>
<docTitle><text>${xml(project.title)}</text></docTitle>
<navMap>${navPoints}</navMap></ncx>`,
  });

  files.push({
    name: 'OEBPS/content.opf',
    data: `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${xml(uuid)}</dc:identifier>
    <dc:title>${xml(project.title)}</dc:title>
    <dc:language>zh-CN</dc:language>
    <dc:creator>墨炉 Novel Forge</dc:creator>
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="style.css" media-type="text/css"/>
    ${manifest.join('\n    ')}
  </manifest>
  <spine toc="ncx">${spine.join('')}</spine>
</package>`,
  });

  return makeZip(files);
}

export function buildDocx(project, chapters) {
  const body = [];
  body.push(`<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>${xml(project.title)}</w:t></w:r></w:p>`);
  if (project.premise) body.push(`<w:p><w:r><w:t>${xml(project.premise)}</w:t></w:r></w:p>`);

  for (const ch of chapters) {
    body.push(`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>第${ch.n}章　${xml(ch.title || '')}</w:t></w:r></w:p>`);
    for (const p of paras(ch.text)) {
      body.push(`<w:p><w:r><w:t xml:space="preserve">${xml(p)}</w:t></w:r></w:p>`);
    }
  }

  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
${body.join('\n')}
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
</w:body></w:document>`;

  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr>
<w:rFonts w:ascii="Songti SC" w:eastAsia="宋体" w:hAnsi="Songti SC"/>
<w:sz w:val="24"/><w:szCs w:val="24"/>
</w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:line="360" w:lineRule="auto" w:after="120"/><w:ind w:firstLine="480"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:pPr><w:jc w:val="center"/><w:spacing w:after="360"/><w:ind w:firstLine="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="44"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:spacing w:before="360" w:after="240"/><w:ind w:firstLine="0"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
</w:styles>`;

  return makeZip([
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
    },
    {
      name: 'word/_rels/document.xml.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    },
    { name: 'word/document.xml', data: doc },
    { name: 'word/styles.xml', data: styles },
  ]);
}

export function bookStats(chapters) {
  const words = chapters.reduce((a, c) => a + countWords(c.text || ''), 0);
  return { chapters: chapters.length, words };
}

/* ---------------- 平台发布包 ---------------- */

function platformIntro(project) {
  const i = project.intro || {};
  const lines = [`《${project.title || '未命名'}》`];
  if ((i.tags || []).length) lines.push(`标签：${i.tags.join('、')}`);
  if (i.synopsis) lines.push(`\n【简介】\n${i.synopsis}`);
  if (i.blessing) lines.push(`\n【写给书友】\n${i.blessing}`);
  if ((i.warnings || []).length) {
    lines.push('\n【作者避雷说明】');
    for (const w of i.warnings) lines.push(`· ${w}`);
  }
  return lines.join('\n');
}

export function buildPlatformPackage(project, chapters, profile, check) {
  const files = [];
  const chapterRows = [];
  for (const ch of chapters) {
    const num = String(ch.n).padStart(4, '0');
    const title = platformChapterTitle(ch.n, ch.title);
    const text = `${title}\n\n${ch.text || ''}\n`;
    files.push({ name: `chapters/${num}.txt`, data: text });
    if (profile.bodyFormat === 'html-p') {
      const body = paras(ch.text).map((p) => `<p>${xml(p)}</p>`).join('\n');
      files.push({
        name: `chapters/${num}.html`,
        data: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${xml(title)}</title></head><body><h1>${xml(title)}</h1>\n${body}\n</body></html>`,
      });
    }
    chapterRows.push({ n: ch.n, title, file: `chapters/${num}.txt`, words: ch.wordCount || countWords(ch.text || '') });
  }

  const intro = platformIntro(project);
  const book = {
    title: project.title || '',
    author: project.author || '',
    premise: project.premise || '',
    genre: project.genre || '',
    styles: project.styles || [],
    platform: profile.id,
    platformLabel: profile.label,
    tags: project.intro?.tags || [],
    synopsis: project.intro?.synopsis || '',
    blessing: project.intro?.blessing || '',
    warnings: project.intro?.warnings || [],
    aiDisclosure: project.aiDisclosure || null,
    chapters: chapterRows,
    exportedAt: new Date().toISOString(),
  };
  const disclosure = project.aiDisclosure;
  const checklist = [
    `# ${profile.label} 发布检查`,
    '',
    `- 平台规则：${profile.confidence || '参考规则'}（${profile.checkedAt || ''}）`,
    `- 章节：${check.chapters} 章，${check.words} 字`,
    `- 建议字数：${profile.minWords}–${profile.maxWords} 字/章`,
    `- 封面：${profile.cover}`,
    '',
    '## 规则说明',
    ...(profile.notes || []).map((x) => `- ${x}`),
    '',
    '## AI 声明',
    disclosure
      ? `- 是否使用 AI 辅助：${disclosure.used ? '是' : '否'}`
      : '- 尚未填写 AI 声明：请在简介页「AI 声明」中填写后再导出',
    ...(disclosure?.scope ? [`- 范围：${disclosure.scope}`] : []),
    ...(disclosure?.statement ? [`- 拟声明原文：${disclosure.statement}`] : []),
    '',
    '## 检查结果',
    ...(check.issues || []).map((x) => `- [${x.level}] ${x.where}：${x.message}`),
    '',
    '## 发布步骤',
    '1. 在平台作者后台创建作品、填写书名/简介/标签。',
    '2. 上传或粘贴章节（番茄优先用 chapters/*.html，其他平台用 chapters/*.txt）。',
    '3. 按平台要求完成 AI 辅助声明、审核与发布节奏设置。',
    '4. 本工具不会自动登录或提交审核。',
  ].join('\n');

  files.push({ name: 'book.json', data: JSON.stringify(book, null, 2) });
  files.push({ name: 'intro.txt', data: intro });
  files.push({ name: 'platform.json', data: JSON.stringify(profile, null, 2) });
  files.push({ name: 'checklist.md', data: checklist });
  files.push({
    name: 'README.txt',
    data: `墨炉 Novel Forge 平台发布包\n\n目标平台：${profile.label}\n章节数：${check.chapters}\n总字数：${check.words}\n\n书名、标签、简介、避雷说明见 intro.txt。\n章节文件在 chapters/。\n发布前请阅读 checklist.md，并以平台当前作者后台规则为准。\n`,
  });
  return makeZip(files);
}
