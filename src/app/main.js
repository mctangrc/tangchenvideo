'use strict';
/* 视频聚合下载器 · 桌面应用入口
 * 本地 Node 服务跑在主进程里，界面用独立窗口打开（不再打开浏览器）。
 */
const { app, BrowserWindow, Menu, shell, dialog, ipcMain } = require('electron');
const path = require('path');
const { startServer, getActiveCount } = require('./server');

let win = null;
let quitting = false;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      const port = await startServer({ port: 0 });
      createWindow(port);
    } catch (e) {
      console.error(e);
      app.quit();
    }
  });
}

function createWindow(port) {
  win = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 940,
    minHeight: 620,
    title: '视频聚合下载器',
    icon: path.join(__dirname, 'app.ico'),
    backgroundColor: '#F4F6F9',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  Menu.setApplicationMenu(null);
  win.loadURL(`http://127.0.0.1:${port}/`);
  win.once('ready-to-show', () => win.show());

  // 页面里新开的链接交给系统浏览器，不在应用里开新窗口
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('http://127.0.0.1:')) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  win.on('close', (e) => {
    if (quitting) return;
    const n = getActiveCount();
    if (n > 0) {
      const r = dialog.showMessageBoxSync(win, {
        type: 'question',
        title: '还有下载任务',
        message: `还有 ${n} 个下载任务没有完成`,
        detail: '现在退出会中断正在进行的下载。',
        buttons: ['继续下载', '仍然退出'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (r === 0) e.preventDefault();
      else quitting = true;
    }
  });

  win.on('closed', () => { win = null; });
}

ipcMain.handle('videohub:pick-folder', async () => {
  const opts = {
    title: '选择下载目录',
    properties: ['openDirectory', 'createDirectory'],
  };
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
  return r.canceled ? '' : (r.filePaths && r.filePaths[0]) || '';
});

app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { app.quit(); });
