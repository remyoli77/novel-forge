import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

import './themes/default.css';
import './styles/global.css';

// Browser-mode shim — only runs when no Electron preload is present.
// In Electron, preload (contextBridge) sets window.qiqi before this script runs.
if (typeof window !== 'undefined' && !(window as { qiqi?: unknown }).qiqi) {
  import('./electron-shim');
}

const root = document.getElementById('root');
if (!root) throw new Error('Root element not found');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
);
