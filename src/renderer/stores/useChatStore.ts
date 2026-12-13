import { create } from 'zustand';
import type { ChatMessage } from '../../shared/types';

export interface Session {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

interface ChatStore {
  sessions: Record<string, Session>;
  sessionIds: string[]; // ordered list (most recent first)
  activeId: string;
  streaming: string; // current streaming text (uncommitted)
  streamingSessionId: string | null;

  // session ops
  createSession: () => string;
  setActive: (id: string) => void;
  deleteSession: (id: string) => void;
  renameSession: (id: string, title: string) => void;

  // message ops
  addMessage: (sessionId: string, m: ChatMessage) => void;
  appendStream: (chunk: string) => void;
  clearStream: () => void;
}

const SEED_ID = 'seed-general';
const seed: Session = {
  id: SEED_ID,
  title: '与 Lumen 的第一次对话',
  createdAt: Date.now() - 60_000,
  updatedAt: Date.now() - 60_000,
  messages: [
    {
      id: 'seed-1',
      role: 'assistant',
      content:
        '嗨，今天想聊点什么？我可以帮你 **梳理思路**、**起草文案**、**解释代码**，或者单纯陪你发呆 ☁️',
      createdAt: Date.now() - 60_000
    }
  ]
};

export const useChatStore = create<ChatStore>((set, get) => ({
  sessions: { [SEED_ID]: seed },
  sessionIds: [SEED_ID],
  activeId: SEED_ID,
  streaming: '',
  streamingSessionId: null,

  createSession: () => {
    const id = 's-' + Date.now().toString(36);
    const now = Date.now();
    const next: Session = {
      id,
      title: '新对话',
      messages: [],
      createdAt: now,
      updatedAt: now
    };
    set((s) => ({
      sessions: { ...s.sessions, [id]: next },
      sessionIds: [id, ...s.sessionIds],
      activeId: id,
      streaming: '',
      streamingSessionId: null
    }));
    return id;
  },

  setActive: (id) => set({ activeId: id, streaming: '', streamingSessionId: null }),

  deleteSession: (id) => {
    const { sessions, sessionIds, activeId } = get();
    if (!sessions[id]) return;
    const next = { ...sessions };
    delete next[id];
    const nextIds = sessionIds.filter((x) => x !== id);
    const fallback = nextIds[0] ?? SEED_ID;
    set({
      sessions: nextIds.length ? next : { [SEED_ID]: { ...seed } },
      sessionIds: nextIds.length ? nextIds : [SEED_ID],
      activeId: activeId === id ? fallback : activeId
    });
  },

  renameSession: (id, title) =>
    set((s) => {
      const sess = s.sessions[id];
      if (!sess) return s;
      return {
        sessions: {
          ...s.sessions,
          [id]: { ...sess, title, updatedAt: Date.now() }
        }
      };
    }),

  addMessage: (sessionId, m) =>
    set((s) => {
      const sess = s.sessions[sessionId];
      if (!sess) return s;
      const updated: Session = {
        ...sess,
        messages: [...sess.messages, m],
        updatedAt: Date.now(),
        title:
          sess.messages.length === 0 && m.role === 'user'
            ? m.content.slice(0, 24) || '新对话'
            : sess.title
      };
      return { sessions: { ...s.sessions, [sessionId]: updated } };
    }),

  appendStream: (chunk) =>
    set((s) => ({ streaming: s.streaming + chunk })),

  clearStream: () => set({ streaming: '', streamingSessionId: null })
}));

// Derived helper
export function getActiveSession(s: ChatStore): Session {
  return s.sessions[s.activeId] ?? s.sessions[SEED_ID];
}
