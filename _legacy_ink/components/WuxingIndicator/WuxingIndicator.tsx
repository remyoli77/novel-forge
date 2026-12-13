/**
 * WuxingIndicator — 五行状态指示器
 * 五个圆点(木火土金水),hover 显示中文名
 * 当前激活的五行会"呼吸"放大
 */
const WUXING = [
  { key: 'wood',  name: '木', desc: '成长', color: 'var(--wuxing-wood)' },
  { key: 'fire',  name: '火', desc: '情感', color: 'var(--wuxing-fire)' },
  { key: 'earth', name: '土', desc: '中枢', color: 'var(--wuxing-earth)' },
  { key: 'metal', name: '金', desc: '约束', color: 'var(--wuxing-metal)' },
  { key: 'water', name: '水', desc: '存储', color: 'var(--wuxing-water)' }
] as const;

export interface WuxingIndicatorProps {
  active?: typeof WUXING[number]['key'];
  onSelect?: (key: typeof WUXING[number]['key']) => void;
  compact?: boolean;
}

export function WuxingIndicator({ active, onSelect, compact = false }: WuxingIndicatorProps) {
  return (
    <div className={`flex items-center ${compact ? 'gap-2' : 'gap-3'}`}>
      {WUXING.map((w) => (
        <button
          key={w.key}
          title={`${w.name} · ${w.desc}`}
          onClick={() => onSelect?.(w.key)}
          className="group relative flex flex-col items-center transition-transform"
          style={{
            transform: active === w.key ? 'scale(1.15)' : 'scale(1)'
          }}
        >
          <span
            className="block rounded-full transition-all"
            style={{
              width: compact ? 10 : 14,
              height: compact ? 10 : 14,
              background: w.color,
              border: '1px solid var(--color-ink)',
              opacity: active === w.key ? 1 : 0.55,
              boxShadow: active === w.key ? `0 0 12px ${w.color}` : 'none',
              animation: active === w.key ? 'wuxingPulse 2s ease-in-out infinite' : 'none'
            }}
          />
          {!compact && (
            <span
              className="mt-1 font-song text-[10px] tracking-widest"
              style={{ color: 'var(--text-muted)' }}
            >
              {w.name}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}