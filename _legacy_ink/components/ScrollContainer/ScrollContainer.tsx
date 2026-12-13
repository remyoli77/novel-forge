/**
 * ScrollContainer — 卷轴容器
 * 国风窗棂式卡片:左上右下带卷轴头/尾装饰,内嵌宣纸底
 */
import { type ReactNode } from 'react';

export interface ScrollContainerProps {
  children: ReactNode;
  className?: string;
  /** 是否显示卷轴装饰横杆 */
  showPole?: boolean;
  /** 标题(可选,将以古风竖排/横排显示) */
  title?: string;
}

export function ScrollContainer({
  children,
  className = '',
  showPole = true,
  title
}: ScrollContainerProps) {
  return (
    <div className={`relative ${className}`}>
      {/* 上方卷轴杆 */}
      {showPole && (
        <div className="absolute -top-1 left-0 right-0 h-3 flex items-center justify-between pointer-events-none">
          <div
            className="w-3 h-6 rounded-full -mt-2"
            style={{ background: 'var(--color-bronze)', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.2)' }}
          />
          <div
            className="flex-1 mx-1 h-1.5 rounded-full"
            style={{
              background:
                'linear-gradient(90deg, var(--color-bronze), var(--color-accent), var(--color-bronze))',
              opacity: 0.85
            }}
          />
          <div
            className="w-3 h-6 rounded-full -mt-2"
            style={{ background: 'var(--color-bronze)', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.2)' }}
          />
        </div>
      )}
      {/* 卷帘本体 */}
      <div
        className="relative h-full w-full overflow-hidden"
        style={{
          background: 'var(--grad-paper)',
          boxShadow: 'var(--shadow-paper)',
          border: '1px solid color-mix(in srgb, var(--color-bronze) 30%, transparent)'
        }}
      >
        {/* 顶部装订绳 */}
        <div
          className="absolute top-0 left-0 right-0 h-0.5"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, var(--color-accent) 30%, var(--color-accent) 70%, transparent 100%)',
            opacity: 0.6
          }}
        />
        {title && (
          <div className="px-6 pt-6 pb-3 flex items-center gap-3">
            <div
              className="w-1 h-5"
              style={{ background: 'var(--color-primary)' }}
            />
            <h2 className="font-kai text-xl" style={{ color: 'var(--text-strong)' }}>
              {title}
            </h2>
          </div>
        )}
        <div className={`px-6 ${title ? 'pb-6' : 'py-6'}`}>{children}</div>
      </div>
      {/* 下方卷轴杆 */}
      {showPole && (
        <div className="absolute -bottom-1 left-0 right-0 h-3 flex items-center justify-between pointer-events-none">
          <div
            className="w-3 h-6 rounded-full -mb-2"
            style={{ background: 'var(--color-bronze)', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.2)' }}
          />
          <div
            className="flex-1 mx-1 h-1.5 rounded-full"
            style={{
              background:
                'linear-gradient(90deg, var(--color-bronze), var(--color-accent), var(--color-bronze))',
              opacity: 0.85
            }}
          />
          <div
            className="w-3 h-6 rounded-full -mb-2"
            style={{ background: 'var(--color-bronze)', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.2)' }}
          />
        </div>
      )}
    </div>
  );
}