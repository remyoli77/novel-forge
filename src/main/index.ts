import { app, BrowserWindow, ipcMain, shell } from 'electron';
import path from 'node:path';
import { DEFAULT_CONFIG, type AppConfig } from '../shared/types';

const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;
let alwaysOnTop = false;

const config: AppConfig = { ...DEFAULT_CONFIG };

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    frame: false, // 无边框 — 自绘标题栏
    transparent: false,
    backgroundColor: '#F4EFE6',
    titleBarStyle: 'hiddenInset',
    title: '墨鸾·七七',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      sandbox: false,
      contextIsolation: true
    },
    show: false
  });

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC: 配置
ipcMain.handle('config:get', () => config);
ipcMain.handle('config:set', (_e, patch: Partial<AppConfig>) => {
  Object.assign(config, patch);
  return config;
});

// IPC: 窗口控制
ipcMain.on('window:minimize', () => mainWindow?.minimize());
ipcMain.on('window:close', () => mainWindow?.close());
ipcMain.on('window:toggleAlwaysOnTop', () => {
  alwaysOnTop = !alwaysOnTop;
  mainWindow?.setAlwaysOnTop(alwaysOnTop);
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});