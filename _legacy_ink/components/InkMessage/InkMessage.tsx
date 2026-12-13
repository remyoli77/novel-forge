/**
 * InkMessage — 水墨消息气泡
 * 七七的消息带淡淡墨晕,用户消息带朱砂印章
 */
import { type ReactNode } from 'react';

export interface InkMessageProps {
  role: 'user' | 'assistant' | 'system';
  children: ReactNode;
  emotion?: string;
}

export function InkMessage({ role, children, emotion }: InkMessageProps) {
  if (role === 'system') {
    return (
      <div className="flex justify-center my-3">
        <div
          className="font-kai text-xs px-3 py-1 rounded-full"
          style={{
            color: 'var(--text-muted)',
            border: '1px dashed var(--color-bronze)',
            background: 'transparent'
          }}
        >
          {children}
        </div>
      </div>
    );
  }

  const isAssistant = role === 'assistant';

  return (
    <div className={`flex ${isAssistant ? 'justify-start' : 'justify-end'} my-3`}>
      <div
        className={`relative max-w-[78%] px-5 py-3 font-kai leading-relaxed ${
          isAssistant ? 'rounded-sm rounded-tl-none' : 'rounded-sm rounded-tr-none'
        }`}
        style={{
          background: isAssistant
            ? 'color-mix(in srgb, var(--color-paper) 90%, white 10%)'
            : 'color-mix(in srgb, var(--color-primary) 14%, var(--color-paper) 86%)',
          color: 'var(--text-strong)',
          boxShadow: 'var(--shadow-paper)',
          border: isAssistant
            ? '1px solid color-mix(in srgb, var(--color-bronze) 25%, transparent)'
            : '1px solid color-mix(in srgb, var(--color-primary) 35%, transparent)'
        }}
      >
        {/* 角色小标 */}
        <div
          className="text-[10px] font-song mb-1 tracking-widest"
          style={{ color: 'var(--text-muted)' }}
        >
          {isAssistant ? '墨鸾·七七' : '哥哥'}
          {emotion && isAssistant && (
            <span className="ml-2" style={{ color: 'var(--color-primary)' }}>
              · {emotion}
            </span>
          )}
        </div>
        <div className="whitespace-pre-wrap break-words">{children}</div>
        {/* 用户消息右上角朱砂印章 */}
        {!isAssistant && (
          <div
            className="absolute -top-1 -right-1 w-4 h-4 rounded-sm flex items-center justify-center font-song text-[8px] text-white"
            style={{ background: 'var(--color-primary)' }}
          >
            印
          </div>
        )}
      </div>
    </div>
  );
}