import styles from './WelcomeCard.module.css';

export interface WelcomeCardProps {
  onPick?: (prompt: string) => void;
}

function greetingFor(date: Date): { line: string; sub: string } {
  const h = date.getHours();
  if (h < 5) return { line: '夜深了', sub: '有什么想慢慢理一理的吗？我陪你。' };
  if (h < 11) return { line: '早安', sub: '一杯咖啡的时间，让我们开始今天的第一段思考。' };
  if (h < 14) return { line: '午后好', sub: '深呼吸，慢慢来 — 今天最想推进什么？' };
  if (h < 18) return { line: '下午好', sub: '思路有点散？我可以帮你梳一梳。' };
  if (h < 22) return { line: '晚上好', sub: '安静的时刻最适合想清楚一些事。' };
  return { line: '深夜了', sub: '我在。想写点什么，还是只想聊聊？' };
}

/** Inline SVG icons — no emoji per design system anti-patterns */
function MailIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="4" width="15" height="12" rx="2" />
      <path d="M2.5 6l7.5 5 7.5-5" />
    </svg>
  );
}
function CodeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 5L3 10l4 5M13 5l4 5-4 5M10 3l-1 14" />
    </svg>
  );
}
function SparkleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor">
      <path d="M10 2l1.8 5.2L17 9l-5.2 1.8L10 16l-1.8-5.2L3 9l5.2-1.8L10 2z" />
    </svg>
  );
}
function ScanIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7V5a2 2 0 012-2h2M17 7V5a2 2 0 00-2-2h-2M3 13v2a2 2 0 002 2h2M17 13v2a2 2 0 01-2 2h-2M3 10h14" />
    </svg>
  );
}

const SUGGESTIONS = [
  { Icon: MailIcon,   tone: 'A' as const, text: '帮我起草一封给团队的周报邮件' },
  { Icon: CodeIcon,   tone: 'B' as const, text: '解释这段 TypeScript 代码做了什么' },
  { Icon: SparkleIcon, tone: 'C' as const, text: '头脑风暴 5 个产品名 idea' },
  { Icon: ScanIcon,   tone: 'D' as const, text: '把这篇文章总结成 5 条要点' }
];

export function WelcomeCard({ onPick }: WelcomeCardProps) {
  const g = greetingFor(new Date());

  return (
    <div className={styles.root}>
      <h1 className={styles.greeting}>
        <em>{g.line}</em>
      </h1>
      <p className={styles.sub}>{g.sub}</p>
      <div className={styles.chips}>
        {SUGGESTIONS.map((s) => {
          const Icon = s.Icon;
          return (
            <button
              key={s.text}
              className={styles.chip}
              onClick={() => onPick?.(s.text)}
            >
              <span className={`${styles.chipIcon} ${styles[`chipIcon${s.tone}`]}`}>
                <Icon />
              </span>
              <span className={styles.chipText}>{s.text}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}