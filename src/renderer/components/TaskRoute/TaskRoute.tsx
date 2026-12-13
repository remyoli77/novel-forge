import { useEffect, useState } from 'react';
import styles from './TaskRoute.module.css';

const STEPS = [
  { title: '理清需求', detail: '拆分问题与最终交付', state: 'done' },
  { title: '查阅典籍', detail: '正在案头检索相关资料', state: 'active' },
  { title: '编排长卷', detail: '等待前一步完成', state: 'pending' },
  { title: '落成一稿', detail: '等待前一步完成', state: 'pending' }
];

export function TaskRoute() {
  const [open, setOpen] = useState(true);
  const [paused, setPaused] = useState(false);
  return <section className={styles.root}>
    <button className={styles.header} onClick={() => setOpen(!open)} aria-expanded={open}><span><span className={styles.eyebrow}>长卷任务 · 进行中</span><strong>宋代文人雅集策划</strong></span><span className={styles.headerRight}><span className={styles.live}><i />{paused ? '已暂停' : '七七正在筹划'}</span><span className={styles.chevron}>{open ? '−' : '+'}</span></span></button>
    {open && <div className={styles.body}><div className={styles.timeline}>{STEPS.map((step, i) => <div className={`${styles.step} ${styles[step.state]}`} key={step.title}><div className={styles.line}><span className={styles.dot}>{step.state === 'done' ? '✓' : i + 1}</span></div><div><strong>{step.title}</strong><p>{step.detail}</p></div></div>)}</div><div className={styles.action}><span>可以随时调整这份计划</span><button onClick={() => setPaused(!paused)}>{paused ? '继续筹划' : '暂时停下'}</button></div></div>}
  </section>;
}
