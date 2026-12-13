import clsx from '../../utils/clsx';
import { Markdown } from '../Markdown/Markdown';
import styles from './MessageBubble.module.css';

export interface MessageBubbleProps {
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
  showCaret?: boolean;
}

function CopyIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="5" width="9" height="9" rx="2" />
      <path d="M11 5V3a1 1 0 00-1-1H3a1 1 0 00-1 1v7a1 1 0 001 1h2" />
    </svg>
  );
}
function RefreshIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13.5 3v3.5H10M2.5 13v-3.5H6M3.6 7A5 5 0 0011.5 5M12.4 9A5 5 0 004.5 11" />
    </svg>
  );
}
function ThumbUpIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 13V7M6 7l2.5-4.5a1.5 1.5 0 012.7 1L10.5 7H13a1.5 1.5 0 011.5 1.7l-.7 4A1.5 1.5 0 0112.3 14H6" />
      <rect x="2.5" y="7" width="3" height="6" rx="1" />
    </svg>
  );
}
function ThumbDownIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 3v6M10 9L7.5 13.5a1.5 1.5 0 01-2.7-1L5.5 9H3a1.5 1.5 0 01-1.5-1.7l.7-4A1.5 1.5 0 013.7 2H10" />
      <rect x="9.5" y="3" width="3" height="6" rx="1" />
    </svg>
  );
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = d.getHours().toString().padStart(2, '0');
  const mm = d.getMinutes().toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

export function MessageBubble({ role, content, streaming, showCaret }: MessageBubbleProps) {
  const isUser = role === 'user';
  const isEmpty = !content && streaming;

  return (
    <div className={clsx(styles.row, isUser ? styles.rowUser : styles.rowAssistant)}>
      <div className={clsx(styles.wrap, isUser && styles.wrapUser)}>
        <div className={clsx(styles.avatar, isUser ? styles.avatarUser : styles.avatarAssistant)}>
          {isUser ? '你' : 'L'}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div className={clsx(styles.bubble, isUser ? styles.user : styles.assistant)}>
            {isEmpty ? (
              <span className={styles.typingRow}>
                <span className={styles.typingDot} />
                <span className={styles.typingDot} />
                <span className={styles.typingDot} />
              </span>
            ) : isUser ? (
              <>
                {content}
                {showCaret && <span className={styles.caret} />}
              </>
            ) : (
              <>
                <Markdown content={content} />
                {showCaret && <span className={styles.caret} />}
              </>
            )}
          </div>

          <div className={clsx(styles.meta, isUser && styles.metaUser)}>
            <span className={styles.metaName}>{isUser ? '你' : 'Lumen'}</span>
            <span>·</span>
            <span>{streaming ? '正在输入…' : formatTime(Date.now())}</span>
          </div>

          {!streaming && !isEmpty && (
            <div className={styles.actions}>
              <button className={styles.actionBtn} title="复制" aria-label="复制">
                <CopyIcon />
              </button>
              {!isUser && (
                <>
                  <button className={styles.actionBtn} title="重新生成" aria-label="重新生成">
                    <RefreshIcon />
                  </button>
                  <button className={styles.actionBtn} title="有帮助" aria-label="点赞">
                    <ThumbUpIcon />
                  </button>
                  <button className={styles.actionBtn} title="没帮助" aria-label="点踩">
                    <ThumbDownIcon />
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
