/**
 * QiqiAvatar — 七七立绘(用户提供的现代生活版)
 *
 * 3 张图片(从你上传的图中使用):
 *   · qiqi-modern-01.jpg — 白衬衫坐椅子 · 木椅 · 暖光
 *   · qiqi-modern-02.jpg — 女仆蹲地 · 木地板 · 暖光 + 樱花粉发夹
 *   · qiqi-modern-03.jpg — 白 T 恤坐床 · 床边 · 暖光
 *
 * 切换逻辑:
 *   · default (宣纸)        → 01 (白衬衫坐椅子,日常)
 *   · cherry (樱粉)         → 02 (女仆蹲地,亲密粉)
 *   · dark   (黛色深夜)     → 03 (白 T 恤坐床,夜深人静)
 *   · 中医页 (bamboo)       → 01
 *   · 天衡术页 (scroll)     → 02
 *   · Settings页 (peach)    → 03
 *
 * 动效:
 *   · 鼠标视差(双层 — 人物 + 光晕)
 *   · 缓慢呼吸(整图 1.05→1.06 缩放,6s 周期)
 *   · 底部朱砂 / 描金光晕呼吸
 *   · 切换立绘:Cross-fade(600ms)
 *   · 模糊粒子层叠加(可选,主页有 particle dissolve)
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQiqiStore } from '../../stores/useQiqiStore';
import { useThemeStore } from '../../stores/useThemeStore';

interface PersonaSource {
  key: string;
  src: string;
  anchor?: { x: number; y: number };
  scale?: number;
  filter?: string;
}

const SOURCES: PersonaSource[] = [
  {
    // 01 — 白衬衫坐椅子(木椅 + 暖光)
    key: 'modern-default',
    src: './assets/persona/qiqi-modern-01.jpg',
    anchor: { x: 0.5, y: 0.3 },
    scale: 1.1
  },
  {
    // 02 — 女仆蹲地(木地板 + 暖光)
    key: 'modern-cherry',
    src: './assets/persona/qiqi-modern-02.jpg',
    anchor: { x: 0.5, y: 0.35 },
    scale: 1.1
  },
  {
    // 03 — 白 T 恤坐床(床边 + 暖光)
    key: 'modern-dark',
    src: './assets/persona/qiqi-modern-03.jpg',
    anchor: { x: 0.5, y: 0.25 },
    scale: 1.1,
    filter: 'brightness(0.78) contrast(1.05) saturate(0.85)'
  }
];

export function QiqiAvatar() {
  const { type, scene } = useQiqiStore();
  const { theme } = useThemeStore();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [transitioning, setTransitioning] = useState(false);
  const [activeKey, setActiveKey] = useState(SOURCES[0].key);

  const targetKey = useMemo(() => {
    if (theme === 'cherry') return 'modern-cherry';
    if (theme === 'dark') return 'modern-dark';
    if (scene === 'bamboo') return 'modern-default';
    if (scene === 'scroll') return 'modern-cherry';
    if (scene === 'peach') return 'modern-dark';
    return 'modern-default';
  }, [theme, scene]);

  useEffect(() => {
    if (targetKey !== activeKey) {
      setTransitioning(true);
      const t = setTimeout(() => {
        setActiveKey(targetKey);
        setTransitioning(false);
      }, 400);
      return () => clearTimeout(t);
    }
  }, [targetKey, activeKey]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const onMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = (e.clientX - cx) / rect.width;
      const dy = (e.clientY - cy) / rect.height;
      setParallax({ x: dx * 14, y: dy * 8 });
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  const active = SOURCES.find((s) => s.key === activeKey) || SOURCES[0];

  return (
    <div
      ref={wrapperRef}
      className="relative w-full h-full overflow-hidden"
      style={{
        background:
          scene === 'mountain'
            ? 'radial-gradient(ellipse at 50% 30%, rgba(91,140,90,0.18) 0%, transparent 65%)'
            : scene === 'peach'
              ? 'radial-gradient(ellipse at 50% 30%, rgba(248,215,218,0.32) 0%, transparent 65%)'
              : scene === 'bamboo'
                ? 'radial-gradient(ellipse at 50% 30%, rgba(79,138,99,0.22) 0%, transparent 65%)'
                : 'radial-gradient(ellipse at 50% 30%, rgba(200,161,101,0.18) 0%, transparent 65%)'
      }}
    >
      {/* 远景柔光(双层视差) */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 40%, rgba(255, 240, 220, 0.35) 0%, transparent 60%)',
          transform: `translate(${parallax.x * 0.4}px, ${parallax.y * 0.3}px)`,
          transition: 'transform 400ms cubic-bezier(0.2, 0.8, 0.2, 1)',
          mixBlendMode: 'soft-light'
        }}
      />

      {/* 立绘主图 — 缩放呼吸 + 视差 + cross-fade */}
      <div
        className="absolute inset-0 flex items-end justify-center"
        style={{
          transform: `translate(${parallax.x}px, ${parallax.y * 0.6}px)`,
          transition: 'transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)'
        }}
      >
        <img
          src={active.src}
          alt="墨鸾·七七"
          draggable={false}
          className="w-full h-full object-cover"
          style={{
            objectPosition: `${(active.anchor?.x ?? 0.5) * 100}% ${(active.anchor?.y ?? 0.3) * 100}%`,
            transform: `scale(${active.scale ?? 1.05})`,
            transformOrigin: '50% 30%',
            filter: active.filter || 'saturate(1.05) contrast(1.02)',
            animation: 'qiqiBreath 6s ease-in-out infinite',
            opacity: transitioning ? 0 : 1,
            transition: 'opacity 600ms cubic-bezier(0.2, 0.8, 0.2, 1)'
          }}
          onError={(e) => {
            // 图片加载失败时显示 SVG 占位(等用户保存真实图片)
            const t = e.currentTarget;
            t.style.display = 'none';
            const parent = t.parentElement;
            if (parent && !parent.querySelector('.placeholder')) {
              const ph = document.createElement('div');
              ph.className = 'placeholder absolute inset-0 flex flex-col items-center justify-center';
              ph.style.background = 'linear-gradient(180deg, #f4efe6 0%, #efe7d6 100%)';
              ph.innerHTML = `
                <div style="font-family: 'LXGW WenKai', KaiTi, serif; color: #8a8a92; text-align: center;">
                  <div style="font-size: 64px; margin-bottom: 12px; opacity: 0.6;">🕊</div>
                  <div style="font-size: 16px;">墨鸾·七七</div>
                  <div style="font-size: 12px; margin-top: 8px; opacity: 0.7;">请将 qiqi-modern-0${active.key.endsWith('default') ? '1' : active.key.endsWith('cherry') ? '2' : '3'}.jpg</div>
                  <div style="font-size: 12px; opacity: 0.7;">保存到 assets/persona/</div>
                </div>
              `;
              parent.appendChild(ph);
            }
          }}
        />
      </div>

      {/* 底部光晕 */}
      <div
        className="absolute left-1/2 -translate-x-1/2 pointer-events-none"
        style={{
          bottom: '4%',
          width: '60%',
          height: '8%',
          background:
            theme === 'cherry'
              ? 'radial-gradient(ellipse, rgba(214, 88, 122, 0.4) 0%, transparent 70%)'
              : theme === 'dark'
                ? 'radial-gradient(ellipse, rgba(231, 111, 81, 0.35) 0%, transparent 70%)'
                : 'radial-gradient(ellipse, rgba(200, 161, 101, 0.5) 0%, transparent 70%)',
          filter: 'blur(12px)',
          animation: 'glowPulse 4s ease-in-out infinite'
        }}
      />

      {/* 顶部柔光 */}
      <div
        className="absolute top-0 left-0 right-0 pointer-events-none"
        style={{
          height: '30%',
          background:
            'linear-gradient(180deg, rgba(255, 245, 230, 0.18) 0%, transparent 100%)',
          mixBlendMode: 'soft-light'
        }}
      />

      {/* 底部渐变融入主题色 */}
      <div
        className="absolute bottom-0 left-0 right-0 pointer-events-none"
        style={{
          height: '20%',
          background:
            'linear-gradient(180deg, transparent 0%, var(--color-bg) 100%)',
          opacity: 0.4
        }}
      />

      {/* 铭牌 */}
      <div className="absolute top-4 left-4 right-4 flex justify-between items-start pointer-events-none z-10">
        <div
          className="font-kai text-sm px-3 py-1.5 rounded-sm backdrop-blur-md"
          style={{
            background: 'rgba(255, 255, 255, 0.5)',
            color: 'var(--text-strong)',
            border: '1px solid color-mix(in srgb, var(--color-bronze) 30%, transparent)',
            boxShadow: '0 2px 12px rgba(0, 0, 0, 0.08)'
          }}
        >
          墨鸾·七七
        </div>
        <div
          className="font-song text-xs px-2 py-1 rounded-sm backdrop-blur-md"
          style={{
            background: 'rgba(255, 255, 255, 0.5)',
            color: 'var(--text-muted)',
            border: '1px solid color-mix(in srgb, var(--color-bronze) 25%, transparent)'
          }}
        >
          {scene === 'mountain' ? '日常' :
            scene === 'peach' ? '夜深' :
              scene === 'bamboo' ? '中医' : '天衡'}
        </div>
      </div>
    </div>
  );
}