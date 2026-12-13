import { type HTMLAttributes, type ReactNode, forwardRef } from 'react';
import clsx from '../../utils/clsx';
import styles from './Glass.module.css';

export type GlassVariant = 'panel' | 'card' | 'chip' | 'input' | 'floating';
export type GlassRadius = '2xl' | '3xl' | 'full';

export interface GlassProps extends HTMLAttributes<HTMLDivElement> {
  variant?: GlassVariant;
  radius?: GlassRadius;
  children?: ReactNode;
}

/**
 * Glass — primary surface primitive for Lumen v2.
 * All UI panels are built from this. Backdrop-filter blur + translucent
 * background + 1px white inner highlight give the frosted-glass feel.
 */
export const Glass = forwardRef<HTMLDivElement, GlassProps>(function Glass(
  { variant = 'panel', radius = '2xl', className, children, ...rest },
  ref
) {
  return (
    <div
      ref={ref}
      className={clsx(styles.base, styles[variant], styles[`r-${radius}`], className)}
      {...rest}
    >
      {children}
    </div>
  );
});
