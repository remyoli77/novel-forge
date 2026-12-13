import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from '../../utils/clsx';
import { useChatStore } from '../../stores/useChatStore';
import { useSidebarStore } from '../../stores/useSidebarStore';
import styles from './Sidebar.module.css';

function Icon({ kind }: { kind: 'home' | 'chat' | 'book' | 'grid' | 'settings' | 'plus' | 'chevron' }) {
  const paths = {
    home: <><path d="M3 9l7-6 7 6v8a1 1 0 01-1 1h-4v-6H8v6H4a1 1 0 01-1-1V9z" /></>,
    chat: <><path d="M4 4.5h12a1.5 1.5 0 011.5 1.5v6a1.5 1.5 0 01-1.5 1.5H9l-4.5 3v-3H4A1.5 1.5 0 012.5 12V6A1.5 1.5 0 014 4.5z" /><path d="M6 8h8M6 10.5h5" /></>,
    book: <><path d="M4 3.5h10a2 2 0 012 2v11H6a2 2 0 01-2-2v-11z" /><path d="M4 14.5a2 2 0 012-2h10M7 7h6M7 9.5h4" /></>,
    grid: <><rect x="3" y="3" width="5" height="5" rx="1" /><rect x="12" y="3" width="5" height="5" rx="1" /><rect x="3" y="12" width="5" height="5" rx="1" /><rect x="12" y="12" width="5" height="5" rx="1" /></>,
    settings: <><circle cx="10" cy="10" r="2.5" /><path d="M16.5 10a6.5 6.5 0 00-.1-1.2l1.7-1.3-1.7-3-2 .8a6.5 6.5 0 00-2-1.2L12 2H8l-.4 2.1a6.5 6.5 0 00-2 1.2l-2-.8-1.7 3 1.7 1.3a6.5 6.5 0 000 2.4l-1.7 1.3 1.7 3 2-.8a6.5 6.5 0 002 1.2L8 18h4l.4-2.1a6.5 6.5 0 002-1.2l2 .8 1.7-3-1.7-1.3c.07.4.1.8.1 1.2z" /></>,
    plus: <><path d="M10 4v12M4 10h12" /></>,
    chevron: <><path d="M7 4l6 6-6 6" /></>
  };
  return <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">{paths[kind]}</svg>;
}

export function Sidebar() {
  const { collapsed, toggle } = useSidebarStore();
  const sessions = useChatStore((s) => s.sessions);
  const sessionIds = useChatStore((s) => s.sessionIds);
  const activeId = useChatStore((s) => s.activeId);
  const createSession = useChatStore((s) => s.createSession);
  const setActive = useChatStore((s) => s.setActive);
  const list = sessionIds.map((id) => sessions[id]).filter(Boolean);
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMobile = () => setMobileOpen(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeMobile(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const content = (
    <>
      <div className={styles.logoWrap}>
        <div className={styles.logoMark}>墨</div>
        <div className={styles.logoText}><span className={styles.logoTitle}>墨鸾·七七</span><span className={styles.logoSub}>你的案头知己</span></div>
        <button className={styles.mobileClose} onClick={closeMobile} aria-label="关闭导航">×</button>
      </div>
      <button className={styles.newBtn} onClick={() => { createSession(); closeMobile(); }}><Icon kind="plus" /><span>起一卷新对话</span></button>
      <nav className={styles.nav} aria-label="主导航">
        <Link to="/" className={clsx(styles.navItem, location.hash === '#/' && styles.navActive)} onClick={closeMobile}><Icon kind="home" /><span>雅集首页</span><span className={styles.navStamp}>印</span></Link>
        <Link to="/" className={clsx(styles.navItem, location.hash !== '#/notebook' && styles.navActive)} onClick={closeMobile}><Icon kind="chat" /><span>对话长卷</span></Link>
        <Link to="/notebook" className={clsx(styles.navItem, location.hash === '#/notebook' && styles.navActive)} onClick={closeMobile}><Icon kind="book" /><span>我的手札</span><span className={styles.navCount}>12</span></Link>
        <div className={styles.divider} />
        <div className={styles.sectionLabel}>多宝阁</div>
        <Link to="/tianheng" className={styles.navItem} onClick={closeMobile}><Icon kind="grid" /><span>案头工具</span></Link>
        <Link to="/settings" className={styles.navItem} onClick={closeMobile}><Icon kind="settings" /><span>偏好设置</span></Link>
      </nav>
      <div className={styles.section}>
        <div className={styles.sectionHeader}><span>最近长卷</span><span>{list.length}</span></div>
        <div className={styles.scroll}>{list.slice(0, 5).map((s) => <button key={s.id} className={clsx(styles.item, s.id === activeId && styles.itemActive)} onClick={() => { setActive(s.id); closeMobile(); }}><span className={styles.itemDot} /><span className={styles.itemTitle}>{s.title}</span></button>)}</div>
      </div>
      <div className={styles.footer}><div className={styles.profile}><div className={styles.avatar}>M</div><div className={styles.profileInfo}><span className={styles.profileName}>Mika</span><span className={styles.profileHint}>本地工作室</span></div></div></div>
      <button className={styles.collapseBtn} onClick={toggle} aria-label={collapsed ? '展开多宝阁' : '收起多宝阁'}><Icon kind="chevron" /></button>
    </>
  );

  if (collapsed) return <aside className={clsx(styles.root, styles.collapsed)}><div className={styles.logoMark}>墨</div><button className={styles.iconBtn} onClick={createSession} aria-label="新对话"><Icon kind="plus" /></button><Link className={styles.iconBtn} to="/" aria-label="首页"><Icon kind="home" /></Link><Link className={styles.iconBtn} to="/notebook" aria-label="手札"><Icon kind="book" /></Link><div className={styles.spacer} /><button className={styles.iconBtn} onClick={toggle} aria-label="展开多宝阁"><Icon kind="chevron" /></button></aside>;
  return <><aside className={clsx(styles.root, mobileOpen && styles.mobileOpen)}>{content}</aside><button className={styles.mobileTrigger} onClick={() => setMobileOpen(true)} aria-label="打开多宝阁"><Icon kind="grid" /></button>{mobileOpen && <button className={styles.scrim} onClick={closeMobile} aria-label="关闭导航" />}</>;
}
