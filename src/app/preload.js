'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// 给界面用的少量桌面能力（选文件夹）；网页版没有该对象，界面会自动隐藏按钮
contextBridge.exposeInMainWorld('videoHub', {
  pickFolder: () => ipcRenderer.invoke('videohub:pick-folder'),
});
