/**
 * SettingsPage — 设置
 * 主题切换 · 深夜模式 · 五行指示 · 模型占位 · 关于
 */
import { ScrollContainer } from '../../components/ScrollContainer/ScrollContainer';
import { InkButton } from '../../components/InkButton/InkButton';
import { WuxingIndicator } from '../../components/WuxingIndicator/WuxingIndicator';
import { useThemeStore } from '../../stores/useThemeStore';
import { useQiqiStore } from '../../stores/useQiqiStore';
import { useState } from 'react';

export function SettingsPage() {
  const { theme, setTheme, autoDark, setAutoDark, cycle } = useThemeStore();
  const { scene, setScene } = useQiqiStore();
  const [wuxingActive, setWuxingActive] = useState<'wood' | 'fire' | 'earth' | 'metal' | 'water'>('fire');

  return (
    <div className="h-full p-4 overflow-y-auto">
      <ScrollContainer title="设置 · 七七的小屋" className="max-w-3xl mx-auto min-h-[640px]">
        <div className="space-y-8">
          {/* 主题 */}
          <Block title="🎨 主题">
            <p className="font-song text-sm mb-3" style={{ color: 'var(--text-muted)' }}>
              三种主题:宣纸白昼 / 樱粉亲密 / 黛色深夜(22:00-08:00 自动)
            </p>
            <div className="flex gap-3 flex-wrap">
              {(['default', 'cherry', 'dark'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTheme(t)}
                  className="px-4 py-2 rounded-sm font-kai text-sm transition-all"
                  style={{
                    background: theme === t ? 'var(--color-primary)' : 'transparent',
                    color: theme === t ? 'var(--color-surface)' : 'var(--text-strong)',
                    border: '1px solid var(--color-bronze)'
                  }}
                >
                  {t === 'default' ? '宣纸' : t === 'cherry' ? '樱粉' : '黛色'}
                </button>
              ))}
              <InkButton variant="ghost" onClick={cycle}>轮换</InkButton>
            </div>
            <label className="mt-3 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoDark}
                onChange={(e) => setAutoDark(e.target.checked)}
                style={{ accentColor: 'var(--color-primary)' }}
              />
              <span className="font-song text-sm" style={{ color: 'var(--text-soft)' }}>
                22:00 - 08:00 自动切换黛色主题
              </span>
            </label>
          </Block>

          {/* 立绘场景 */}
          <Block title="🌄 立绘场景">
            <p className="font-song text-sm mb-3" style={{ color: 'var(--text-muted)' }}>
              切换背景意境
            </p>
            <div className="flex gap-3 flex-wrap">
              {([
                ['mountain', '水墨远山'],
                ['peach', '桃花源'],
                ['bamboo', '竹林清风'],
                ['scroll', '卷轴书斋']
              ] as const).map(([s, label]) => (
                <button
                  key={s}
                  onClick={() => setScene(s)}
                  className="px-4 py-2 rounded-sm font-kai text-sm transition-all"
                  style={{
                    background: scene === s ? 'var(--color-secondary)' : 'transparent',
                    color: scene === s ? 'var(--color-surface)' : 'var(--text-strong)',
                    border: '1px solid var(--color-bronze)'
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </Block>

          {/* 五行指示 */}
          <Block title="☯ 五行指示器">
            <p className="font-song text-sm mb-3" style={{ color: 'var(--text-muted)' }}>
              点击五行可切换主页导航栏装饰主色
            </p>
            <WuxingIndicator active={wuxingActive} onSelect={(k) => setWuxingActive(k)} />
          </Block>

          {/* 模型(MVP 占位) */}
          <Block title="🤖 模型">
            <p className="font-song text-sm mb-3" style={{ color: 'var(--text-muted)' }}>
              当前 MVP 用本地模拟回复。后续可接入 DeepSeek / 智谱 GLM / 硅基流动 等。
            </p>
            <div
              className="p-3 rounded-sm font-song text-sm"
              style={{
                background: 'color-mix(in srgb, var(--color-paper) 50%, white 50%)',
                border: '1px dashed var(--color-bronze)',
                color: 'var(--text-soft)'
              }}
            >
              · Base URL: <span className="font-mono">https://api.deepseek.com/v1</span><br />
              · Model: <span className="font-mono">deepseek-chat</span><br />
              · 协议: <span className="font-mono">OpenAI Compatible / SSE</span>
            </div>
          </Block>

          {/* 关于 */}
          <Block title="📜 关于">
            <p className="font-song leading-loose" style={{ color: 'var(--text-soft)' }}>
              <strong style={{ color: 'var(--color-primary)' }}>墨鸾·七七</strong> v0.1.0 ·
              国风养成系桌面 AI Agent
              <br />
              基于 Electron + React + TypeScript,粒子溶解过渡 + 五行动效语义。
              <br />
              <span style={{ color: 'var(--text-muted)' }}>
                灵感:青鸾灵鸟·华夏神韵
              </span>
            </p>
          </Block>
        </div>
      </ScrollContainer>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="font-kai text-lg mb-3 flex items-center gap-2"
        style={{ color: 'var(--text-strong)' }}>
        <span className="w-1 h-4" style={{ background: 'var(--color-primary)' }} />
        {title}
      </h3>
      {children}
    </div>
  );
}