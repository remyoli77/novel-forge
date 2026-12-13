import styles from './Backdrop.module.css';

export function Backdrop() {
  return (
    <div className={styles.root} aria-hidden="true">
      <div className={`${styles.blob} ${styles.blob1}`} />
      <div className={`${styles.blob} ${styles.blob2}`} />
      <div className={`${styles.blob} ${styles.blob3}`} />
      <div className={styles.vignette} />
      <div className={styles.mountain} />
    </div>
  );
}
