/**
 * Browser-mode shim — only loaded when running in a plain browser
 * (no Electron preload). Provides a stub `window.qiqi` so TopBar
 * minimize/close buttons don't crash.
 *
 * In Electron, this file is NOT loaded — the preload bridge takes over.
 */
if (typeof window !== 'undefined' && !window.qiqi) {
  (window as unknown as { qiqi: unknown }).qiqi = {
    getConfig: async () => ({
      theme: 'default' as const,
      llmBaseUrl: 'https://api.deepseek.com/v1',
      llmApiKey: '',
      llmModel: 'deepseek-chat',
      autoDarkMode: false
    }),
    setConfig: async () => undefined,
    minimize: () => console.log('[browser-shim] minimize'),
    close: () => console.log('[browser-shim] close'),
    toggleAlwaysOnTop: () => {},
    platform: 'browser' as const
  };
}

export {};
