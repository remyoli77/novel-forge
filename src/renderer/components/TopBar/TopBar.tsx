import { useEffect, useRef, useState } from 'react';
import clsx from '../../utils/clsx';
import styles from './TopBar.module.css';

function SearchIcon() { return <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="7" cy="7" r="4.5" /><path d="M13.5 13.5L10.5 10.5" /></svg>; }
function SunIcon() { return <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="9" cy="9" r="3.2" /><path d="M9 1.5v2M9 14.5v2M1.5 9h2M14.5 9h2M3.7 3.7l1.4 1.4M12.9 12.9l1.4 1.4M14.3 3.7l-1.4 1.4M5.1 12.9l-1.4 1.4" /></svg>; }
function MoonIcon() { return <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M15 11.5A6.5 6.5 0 016.5 3a6.6 6.6 0 108.5 8.5z" /></svg>; }
function BellIcon() { return <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M5 14h8l-1-1.5V8a4 4 0 10-8 0v4.5L3 14h2z" /><path d="M7.5 16a1.5 1.5 0 003 0" /></svg>; }

export function TopBar() {
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); inputRef.current?.focus(); } }; window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey); }, []);
  function toggleTheme() { const next = !dark; setDark(next); document.documentElement.dataset.theme = next ? 'dark' : 'paper'; localStorage.setItem('qiqi-theme', next ? 'dark' : 'paper'); }
  return <>
    <div className={styles.titlebar}><div className={styles.drag} /><div className={styles.controls}><button className={styles.ctrlBtn} onClick={() => window.qiqi?.minimize()} aria-label="最小化">—</button><button className={clsx(styles.ctrlBtn, styles.closeBtn)} onClick={() => window.qiqi?.close()} aria-label="关闭">×</button></div></div>
    <div className={styles.root}>
      <div className={clsx(styles.search, focused && styles.searchFocus)}><SearchIcon /><input ref={inputRef} className={styles.searchInput} placeholder="在长卷与手札中查找…" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />{!q && <span className={styles.kbd}>⌘ K</span>}</div>
      <div className={styles.rightTools}><span className={styles.season}>丙午年 · 夏至</span><button className={styles.toolBtn} onClick={toggleTheme} aria-label={dark ? '切换宣纸日间' : '切换夜读模式'}>{dark ? <MoonIcon /> : <SunIcon />}</button><button className={styles.toolBtn} aria-label="通知"><BellIcon /><span className={styles.statusDot} /></button></div>
    </div>
  </>;
}
