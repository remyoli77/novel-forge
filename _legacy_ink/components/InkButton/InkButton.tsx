/**
 * InkButton — 朱砂印章按钮
 * 按下时印章略微下沉 + 出现朱砂墨晕扩散
 */
import { type ButtonHTMLAttributes, type ReactNode } from 'react';

export interface InkButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: 'seal' | 'ghost' | 'gold';
  size?: 'sm' | 'md' | 'lg';
}

export function InkButton({
  children,
  variant = 'seal',
  size = 'md',
  className = '',
  ...rest
}: InkButtonProps) {
  const sizeMap = {
    sm: 'px-3 py-1.5 text-sm',
    md: 'px-5 py-2.5 text-base',
    lg: 'px-7 py-3 text-lg'
  };

  const variantStyle =
    variant === 'seal'
      ? {
          background: 'var(--color-primary)',
          color: 'var(--color-surface)',
          border: '1px solid var(--color-primary)',
          boxShadow: 'var(--shadow-seal)'
        }
      : variant === 'gold'
        ? {
            background: 'var(--color-accent)',
            color: 'var(--color-ink)',
            border: '1px solid var(--color-bronze)',
            boxShadow: '0 1px 3px rgba(139,111,71,0.25)'
          }
        : {
            background: 'transparent',
            color: 'var(--text-strong)',
            border: '1px solid var(--color-bronze)'
          };

  return (
    <button
      className={`relative font-kai tracking-wider rounded-sm transition-all duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)]
        active:translate-y-0.5 active:scale-[0.98] hover:-translate-y-0.5
        ${sizeMap[size]} ${className}`}
      style={variantStyle}
      {...rest}
    >
      {/* 朱砂印章小方块装饰(左上角) */}
      {variant === 'seal' && (
        <span
          className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-sm"
          style={{ background: 'rgba(255,255,255,0.55)' }}
        />
      )}
      {children}
    </button>
  );
}