/**
 * ParticleDissolve — 粒子 + 模糊溶解过渡
 *
 * 原理:
 *  1. 用 Canvas 2D 在路由切换时,以旧页面快照生成粒子源
 *     (MVP 用固定生成的随机粒子云,避免 html2canvas 依赖)
 *  2. 粒子从中心向四周发散 + 模糊 + 透明度衰减
 *  3. 同步执行中央"卷轴展开"动画作为视觉锚点
 *
 * 用法:
 *  <ParticleDissolve trigger={isTransitioning} onDone={() => ...} />
 *
 * 性能: < 16ms / 帧,使用 requestAnimationFrame + 自适应降级
 */
import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';

export interface ParticleDissolveProps {
  trigger: boolean;        // 切换开始时置 true
  onDone?: () => void;     // 动画完成回调
  duration?: number;       // 总时长 ms, 默认 750
  particleColor?: string;  // 粒子主色,默认朱砂
  particleCount?: number;  // 粒子数,默认 2200
  spread?: number;         // 扩散半径 px, 默认 800
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  hue: number;
  rot: number;
  vRot: number;
}

export function ParticleDissolve({
  trigger,
  onDone,
  duration = 750,
  particleColor,
  particleCount = 2200,
  spread = 800
}: ParticleDissolveProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  useEffect(() => {
    if (!trigger) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 自适应降级:低端机减少粒子
    const isLow = window.devicePixelRatio < 1.5 ||
                  navigator.hardwareConcurrency < 4;
    const count = isLow ? Math.floor(particleCount * 0.4) : particleCount;

    const dpr = Math.min(window.devicePixelRatio, 2);
    const W = (canvas.width = window.innerWidth * dpr);
    const H = (canvas.height = window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';

    // 中心:屏幕中央偏上,营造"卷轴自上而下"展开
    const cx = W / 2;
    const cy = H * 0.45;

    // 解析粒子色
    const cssVar = getComputedStyle(document.documentElement);
    const fallback = cssVar.getPropertyValue('--color-primary').trim() || '#C04851';
    const baseColor = particleColor || fallback;

    const particles: Particle[] = [];
    for (let i = 0; i < count; i++) {
      // 起始分布:中央细长椭圆(模拟卷轴竖条)
      const angle = Math.random() * Math.PI * 2;
      const r = Math.random() * 12;
      const sx = cx + Math.cos(angle) * r;
      const sy = cy + Math.sin(angle) * (r * 4); // 纵向拉伸
      // 速度:向外发散 + 轻微向上漂浮
      const speed = 1 + Math.random() * 4;
      const vAngle = angle + (Math.random() - 0.5) * 0.6;
      particles.push({
        x: sx, y: sy,
        vx: Math.cos(vAngle) * speed,
        vy: Math.sin(vAngle) * speed - Math.random() * 1.5,
        size: 0.8 + Math.random() * 2.6,
        alpha: 0.4 + Math.random() * 0.55,
        life: 0.7 + Math.random() * 0.5,
        hue: (Math.random() - 0.5) * 18,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.1
      });
    }

    startRef.current = performance.now();

    const render = (now: number) => {
      const elapsed = now - startRef.current;
      const t = Math.min(elapsed / duration, 1);
      const easeT = 1 - Math.pow(1 - t, 3); // ease-out cubic

      // 拖尾:用半透明矩形覆盖而非完全清空
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(0, 0, W, H);

      ctx.globalCompositeOperation = 'lighter';

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.04; // 模拟重力下飘
        p.vx *= 0.985;
        p.rot += p.vRot;
        const lifeAlpha = Math.max(0, p.alpha * (1 - easeT * 1.1));
        if (lifeAlpha <= 0.01) continue;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        const sizeNow = p.size * (0.6 + easeT * 1.4);
        ctx.fillStyle = `hsla(${parseHSLHue(baseColor) + p.hue}, 70%, 60%, ${lifeAlpha})`;
        // 圆点粒子 + 拖尾
        ctx.beginPath();
        ctx.arc(0, 0, sizeNow, 0, Math.PI * 2);
        ctx.fill();
        // 中心高光
        if (p.size > 1.8) {
          ctx.fillStyle = `hsla(${parseHSLHue(baseColor) + p.hue}, 80%, 85%, ${lifeAlpha * 0.4})`;
          ctx.beginPath();
          ctx.arc(0, 0, sizeNow * 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (t < 1) {
        rafRef.current = requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, W, H);
        onDone?.();
      }
    };

    rafRef.current = requestAnimationFrame(render);

    // 中央卷轴竖线 GSAP 动画(单次)
    gsap.fromTo(
      canvas,
      { filter: 'blur(0px)' },
      { filter: 'blur(2px)', duration: duration / 1000 / 2, yoyo: true, repeat: 1, ease: 'power2.out' }
    );

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      ctx.clearRect(0, 0, W, H);
    };
  }, [trigger, duration, particleColor, particleCount, spread, onDone]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none z-[100]"
      style={{ mixBlendMode: 'multiply' }}
    />
  );
}

/** 从任意颜色字符串提取 HSL hue,简化取色 */
function parseHSLHue(color: string): number {
  // 支持 #RRGGBB
  const m = color.trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 0xff) / 255;
  const g = ((n >> 8) & 0xff) / 255;
  const b = (n & 0xff) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0;
  const d = max - min;
  if (d === 0) h = 0;
  else if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h = Math.round(h * 60);
  if (h < 0) h += 360;
  return h;
}