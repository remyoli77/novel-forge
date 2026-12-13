// 共享类型定义 — 主进程与渲染进程共用

export type ThemeName = 'default' | 'cherry' | 'dark';

export interface AppConfig {
  theme: ThemeName;
  llmBaseUrl: string;
  llmApiKey: string;
  llmModel: string;
  autoDarkMode: boolean; // 22:00-08:00 自动切换
}

export const DEFAULT_CONFIG: AppConfig = {
  theme: 'default',
  llmBaseUrl: 'https://api.deepseek.com/v1',
  llmApiKey: '',
  llmModel: 'deepseek-chat',
  autoDarkMode: true
};

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: number;
  emotion?: 'neutral' | 'happy' | 'shy' | 'curious' | 'meditating';
}

export interface QiqiEmotion {
  type: 'neutral' | 'happy' | 'shy' | 'curious' | 'meditating' | 'thinking';
  intensity: number; // 0-1
}

export interface IpcChannels {
  'config:get': () => Promise<AppConfig>;
  'config:set': (patch: Partial<AppConfig>) => Promise<AppConfig>;
  'window:minimize': () => void;
  'window:close': () => void;
  'window:toggleAlwaysOnTop': () => void;
}

declare global {
  interface Window {
    qiqi: {
      getConfig: () => Promise<AppConfig>;
      setConfig: (patch: Partial<AppConfig>) => Promise<AppConfig>;
      minimize: () => void;
      close: () => void;
      toggleAlwaysOnTop: () => void;
      platform: NodeJS.Platform;
    };
  }
}