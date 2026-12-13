import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import clsx from '../../utils/clsx';
import styles from './Composer.module.css';

export interface ComposerProps {
  onSend: (text: string) => void;
  busy?: boolean;
  placeholder?: string;
}

function PaperclipIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 7.5l-5.5 5.5a2.5 2.5 0 11-3.5-3.5l6-6a4 4 0 015.5 5.5l-6.5 6.5a5.5 5.5 0 11-7.8-7.8L7 2.5" />
    </svg>
  );
}
function ImageIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="14" height="12" rx="2.5" />
      <circle cx="6.5" cy="7.5" r="1.2" />
      <path d="M2 12l4-4 4 4 3-3 3 3" />
    </svg>
  );
}
function CodeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 4L2 9l4 5M12 4l4 5-4 5M10 3l-2 12" />
    </svg>
  );
}
function ArrowUpIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 14V4M4 8l5-5 5 5" />
    </svg>
  );
}
function StopIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
      <rect x="2" y="2" width="8" height="8" rx="1.5" />
    </svg>
  );
}
function ChevronDownIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 4.5l3 3 3-3" />
    </svg>
  );
}

export function Composer({ onSend, busy, placeholder = '写下此刻想理清的事…' }: ComposerProps) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);

  // auto-grow
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(180, el.scrollHeight) + 'px';
  }, [text]);

  function submit() {
    const t = text.trim();
    if (!t || busy) return;
    onSend(t);
    setText('');
    requestAnimationFrame(() => {
      if (ref.current) ref.current.style.height = 'auto';
    });
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <div className={styles.root}>
      <div className={styles.box}>
        <textarea
          ref={ref}
          className={styles.textarea}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
        />
        <div className={styles.toolbar}>
          <div className={styles.left}>
            <button className={styles.toolBtn} title="附件" aria-label="附件">
              <PaperclipIcon />
            </button>
            <button className={styles.toolBtn} title="图片" aria-label="图片">
              <ImageIcon />
            </button>
            <button className={styles.toolBtn} title="代码模式" aria-label="代码模式">
              <CodeIcon />
            </button>
            <span className={styles.hint}>
              <span>↵</span>
              <span>发送</span>
              <span style={{ opacity: 0.5 }}>·</span>
              <span>⇧↵</span>
              <span>换行</span>
            </span>
          </div>
          <div className={styles.right}>
            <button className={styles.modelChip} title="切换模型" aria-label="切换模型">
              <span className={styles.modelDot} />
              <span>Lumen 1</span>
              <ChevronDownIcon />
            </button>
            {busy ? (
              <button className={clsx(styles.sendBtn, styles.stopBtn)} title="停止" aria-label="停止">
                <StopIcon />
              </button>
            ) : (
              <button
                className={styles.sendBtn}
                onClick={submit}
                disabled={!text.trim()}
                title="发送"
                aria-label="发送"
              >
                <ArrowUpIcon />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
