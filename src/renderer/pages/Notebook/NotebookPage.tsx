import { useMemo, useState } from 'react';
import styles from './NotebookPage.module.css';

interface Memory { id: number; title: string; body: string; tag: string; source: string; time: string; pinned?: boolean; }
const INITIAL: Memory[] = [
  { id: 1, title: '偏好的写作气质', body: '喜欢克制、清晰、有留白的表达；不喜欢过度营销式的语气。', tag: '偏好', source: '来自 6 次对话', time: '今天 09:24', pinned: true },
  { id: 2, title: '正在筹备宋代文人雅集', body: '地点倾向临水的园林，人数约 12 人，希望有茶、琴与一封手写请帖。', tag: '进行中', source: '来自「雅集策划」', time: '昨天 16:08' },
  { id: 3, title: '工作节奏', body: '周一上午适合梳理长期计划，周五下午适合收尾和复盘。', tag: '习惯', source: '来自 3 次对话', time: '6 月 18 日' },
  { id: 4, title: '常用工具', body: '偏好 TypeScript、Obsidian 与本地优先的工作流。', tag: '偏好', source: '来自「工具选择」', time: '6 月 12 日' }
];

export function NotebookPage() {
  const [memories, setMemories] = useState(INITIAL);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('全部');
  const visible = useMemo(() => memories.filter((m) => (filter === '全部' || m.tag === filter) && `${m.title}${m.body}`.toLowerCase().includes(query.toLowerCase())), [memories, query, filter]);
  function togglePin(id: number) { setMemories((items) => items.map((m) => m.id === id ? { ...m, pinned: !m.pinned } : m)); }
  function forget(id: number) { setMemories((items) => items.filter((m) => m.id !== id)); }
  return <div className={styles.page}>
    <header className={styles.header}><div><div className={styles.kicker}>PERSONAL NOTEBOOK · 04</div><h1 className={styles.title}>我的手札</h1><p className={styles.subtitle}>七七记得的，始终由你掌灯。</p></div><div className={styles.headerMark}>札</div></header>
    <div className={styles.toolbar}><div className={styles.search}><span>⌕</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="查找一条记忆…" /></div><div className={styles.filters}>{['全部','偏好','习惯','进行中'].map((f) => <button key={f} className={filter === f ? styles.filterActive : ''} onClick={() => setFilter(f)}>{f}</button>)}</div></div>
    <div className={styles.notice}><span className={styles.noticeDot} /><span>七七会在对话中谨慎使用这些记忆</span><button>了解更多</button></div>
    <div className={styles.list}>{visible.length === 0 ? <div className={styles.empty}>这页手札还没有这样的记录。</div> : visible.map((m) => <article className={styles.card} key={m.id}><div className={styles.cardTop}><span className={styles.tag}>{m.tag}</span><span className={styles.time}>{m.time}</span></div><h2>{m.title}</h2><p>{m.body}</p><div className={styles.cardFoot}><span>{m.source}</span><div><button className={m.pinned ? styles.pinActive : ''} onClick={() => togglePin(m.id)} aria-label={m.pinned ? '取消置顶' : '置顶'}>{m.pinned ? '已置顶' : '置顶'}</button><button onClick={() => forget(m.id)}>遗忘</button></div></div></article>)}</div>
  </div>;
}
