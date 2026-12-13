import styles from './ComingSoon.module.css';

export interface ComingSoonProps {
  title: string;
  subtitle?: string;
}

export function ComingSoon({ title, subtitle }: ComingSoonProps) {
  return (
    <div className={styles.root}>
      <div className={styles.badge}>即将到来 · COMING SOON</div>
      <h1 className={styles.title}>{title}</h1>
      {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      <div className={styles.dots}>
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}
