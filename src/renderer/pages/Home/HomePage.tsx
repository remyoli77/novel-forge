/**
 * HomePage — Lumen conversation flow
 * Conversation-first layout:
 *   - top: WelcomeCard (when empty)
 *   - middle: scrollable message list (glass bubbles)
 *   - bottom: Composer (sticky glass panel)
 */
import { useEffect, useRef } from 'react';
import { MessageBubble } from '../../components/MessageBubble/MessageBubble';
import { Composer } from '../../components/Composer/Composer';
import { WelcomeCard } from '../../components/WelcomeCard/WelcomeCard';
import { useChatStore } from '../../stores/useChatStore';
import { TaskRoute } from '../../components/TaskRoute/TaskRoute';

const SAMPLE_REPLIES = [
  '好问题。先让我把思路理一下 ☁️',
  '这个问题可以从两个角度看。\n\n- **第一个角度**：拆解为可操作的步骤。\n- **第二个角度**：先定义边界，再决定要不要深入。',
  '```ts\nfunction greet(name: string) {\n  return `hi, ${name}`;\n}\n```\n\n上面这段代码做了什么呢？',
  '好，让我帮你梳理一下：\n\n> 关键不是答案本身，而是问问题的角度。\n\n可以从 [这里](https://example.com) 开始。',
  '嗯嗯，我们慢慢来 — 想象你在和一位朋友解释这件事，你会怎么开头？'
];

export function HomePage() {
  const sessions = useChatStore((s) => s.sessions);
  const activeId = useChatStore((s) => s.activeId);
  const streaming = useChatStore((s) => s.streaming);
  const streamingSessionId = useChatStore((s) => s.streamingSessionId);
  const addMessage = useChatStore((s) => s.addMessage);
  const appendStream = useChatStore((s) => s.appendStream);
  const clearStream = useChatStore((s) => s.clearStream);

  const session = sessions[activeId];
  const messages = session?.messages ?? [];
  const empty = messages.length === 0;

  const listRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // auto scroll to bottom
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, streaming]);

  // cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function send(text: string) {
    addMessage(activeId, {
      id: 'u-' + Date.now(),
      role: 'user',
      content: text,
      createdAt: Date.now()
    });
    clearStream();
    useChatStore.setState({ streamingSessionId: activeId });

    // mock streaming reply
    const reply = SAMPLE_REPLIES[Math.floor(Math.random() * SAMPLE_REPLIES.length)];
    let i = 0;
    const tick = () => {
      if (i < reply.length) {
        appendStream(reply[i]);
        i++;
        timerRef.current = setTimeout(tick, 22 + Math.random() * 40);
      } else {
        addMessage(activeId, {
          id: 'a-' + Date.now(),
          role: 'assistant',
          content: reply,
          createdAt: Date.now()
        });
        clearStream();
      }
    };
    timerRef.current = setTimeout(tick, 220);
  }

  function stop() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    clearStream();
  }

  const busy = streamingSessionId === activeId && streaming.length > 0;

  return (
    <div className="flex flex-col h-full min-h-0">
      <div
        ref={listRef}
        className="flex-1 overflow-y-auto px-4 sm:px-8"
        style={{ paddingTop: empty ? 0 : 24 }}
      >
        {empty ? (
          <WelcomeCard onPick={(t) => send(t)} />
        ) : (
          <div className="mx-auto" style={{ maxWidth: 760 }}>
            {messages.map((m) => {
              if (m.role === 'system') return null;
              return <MessageBubble key={m.id} role={m.role} content={m.content} />;
            })}
            {messages.some((m) => m.role === 'user') && <TaskRoute />}
            {streamingSessionId === activeId && streaming && (
              <MessageBubble
                role="assistant"
                content={streaming}
                streaming
                showCaret
              />
            )}
          </div>
        )}
      </div>

      <div className="mx-auto w-full" style={{ maxWidth: 760 }}>
        <Composer onSend={send} busy={busy} />
        <div
          style={{
            textAlign: 'center',
            fontSize: 11,
            color: 'var(--ink-400)',
            paddingBottom: 8,
            letterSpacing: '0.01em'
          }}
        >
          Lumen may produce inaccurate information — please verify important facts.
        </div>
      </div>
    </div>
  );
}
