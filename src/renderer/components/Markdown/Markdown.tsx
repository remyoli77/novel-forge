import { useState, type ReactNode } from 'react';
import styles from './Markdown.module.css';

export interface MarkdownProps {
  content: string;
}

/**
 * Lightweight inline Markdown renderer for Lumen v2.
 * Supports: paragraphs, **bold**, *italic*, `inline code`, ```fenced code```,
 * - lists, 1. ordered lists, > blockquote, ---, [links](url), headings (#, ##, ###).
 * Sufficient for chat responses without pulling in react-markdown.
 */
export function Markdown({ content }: MarkdownProps) {
  const blocks = parseBlocks(content);
  return <div className={styles.root}>{blocks.map((b, i) => renderBlock(b, i))}</div>;
}

type Block =
  | { type: 'p'; lines: string[] }
  | { type: 'h'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'quote'; lines: string[] }
  | { type: 'code'; lang: string; text: string }
  | { type: 'hr' };

function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // fenced code
    const fence = line.match(/^```(\w*)\s*$/);
    if (fence) {
      const lang = fence[1] || '';
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        buf.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      out.push({ type: 'code', lang, text: buf.join('\n') });
      continue;
    }

    // hr
    if (/^-{3,}\s*$/.test(line)) {
      out.push({ type: 'hr' });
      i++;
      continue;
    }

    // heading
    const h = line.match(/^(#{1,4})\s+(.+)$/);
    if (h) {
      const level = h[1].length as 1 | 2 | 3 | 4;
      out.push({ type: 'h', level, text: h[2] });
      i++;
      continue;
    }

    // blockquote
    if (line.startsWith('>')) {
      const buf: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) {
        buf.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      out.push({ type: 'quote', lines: buf });
      continue;
    }

    // unordered list
    if (/^[-*+]\s+/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i])) {
        buf.push(lines[i].replace(/^[-*+]\s+/, ''));
        i++;
      }
      out.push({ type: 'ul', items: buf });
      continue;
    }

    // ordered list
    if (/^\d+\.\s+/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        buf.push(lines[i].replace(/^\d+\.\s+/, ''));
        i++;
      }
      out.push({ type: 'ol', items: buf });
      continue;
    }

    // blank line
    if (line.trim() === '') {
      i++;
      continue;
    }

    // paragraph (consume until blank line)
    const buf: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^```/.test(lines[i]) &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^[-*+]\s+/.test(lines[i]) &&
      !/^\d+\.\s+/.test(lines[i]) &&
      !lines[i].startsWith('>')
    ) {
      buf.push(lines[i]);
      i++;
    }
    out.push({ type: 'p', lines: buf });
  }
  return out;
}

function renderBlock(b: Block, idx: number): ReactNode {
  switch (b.type) {
    case 'h': {
      const text = renderInline(b.text);
      switch (b.level) {
        case 1: return <h1 key={idx}>{text}</h1>;
        case 2: return <h2 key={idx}>{text}</h2>;
        case 3: return <h3 key={idx}>{text}</h3>;
        case 4: return <h4 key={idx}>{text}</h4>;
      }
      return null;
    }
    case 'p':
      return <p key={idx}>{b.lines.map((l, j) => <span key={j}>{j > 0 && <br />}{renderInline(l)}</span>)}</p>;
    case 'ul':
      return <ul key={idx}>{b.items.map((it, j) => <li key={j}>{renderInline(it)}</li>)}</ul>;
    case 'ol':
      return <ol key={idx}>{b.items.map((it, j) => <li key={j}>{renderInline(it)}</li>)}</ol>;
    case 'quote':
      return <blockquote key={idx}>{b.lines.map((l, j) => <div key={j}>{renderInline(l)}</div>)}</blockquote>;
    case 'hr':
      return <hr key={idx} />;
    case 'code':
      return <CodeBlock key={idx} code={b.text} lang={b.lang} />;
  }
}

function renderInline(text: string): ReactNode {
  // order matters: code -> bold -> italic -> link
  const parts: ReactNode[] = [];
  let remaining = text;
  let key = 0;

  const pushPlain = (s: string) => {
    if (s) parts.push(<span key={key++}>{s}</span>);
  };

  // Tokenize: split by inline patterns
  // Regex captures: `code`, **bold**, *italic*, [link](url)
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*)|(\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(remaining))) {
    if (m.index > last) pushPlain(remaining.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('`')) {
      parts.push(<code key={key++} className={styles.inlineCode}>{tok.slice(1, -1)}</code>);
    } else if (tok.startsWith('**')) {
      parts.push(<strong key={key++}>{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith('*')) {
      parts.push(<em key={key++}>{tok.slice(1, -1)}</em>);
    } else if (tok.startsWith('[')) {
      const lm = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (lm) {
        parts.push(
          <a key={key++} href={lm[2]} target="_blank" rel="noreferrer">
            {lm[1]}
          </a>
        );
      }
    }
    last = m.index + tok.length;
  }
  if (last < remaining.length) pushPlain(remaining.slice(last));
  return parts;
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  function copy() {
    void navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  }
  return (
    <div className={styles.codeBlock}>
      <div className={styles.codeHeader}>
        <span>{lang || 'text'}</span>
        <button className={styles.copyBtn} onClick={copy} aria-label="复制代码">
          {copied ? '已复制' : '复制'}
        </button>
      </div>
      <pre className={styles.pre}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
