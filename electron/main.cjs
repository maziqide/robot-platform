const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
let window;
require('./huiling.cjs').registerHuiling(ipcMain,()=>window,app);
app.whenReady().then(() => {
  window = new BrowserWindow({ show: process.env.ROBOT_STUDIO_TEST !== '1', width: 1560, height: 1000, minWidth: 1100, minHeight: 760, backgroundColor: '#10151d', title: 'Robot Studio', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.loadFile(path.join(__dirname, '../dist/index.html'));
});
ipcMain.handle('project:save', async (event, content) => {
  if (event.sender !== window.webContents || typeof content !== 'string' || content.length > 2000000) throw new Error('无效的项目');
  const result = await dialog.showSaveDialog(window, { defaultPath: 'robot-project.json', filters: [{ name: '机器人项目', extensions: ['json'] }] });
  if (result.canceled) return false;
  await fs.writeFile(result.filePath, content, 'utf8');
  return true;
});
ipcMain.handle('project:open', async event => {
  if (event.sender !== window.webContents) throw new Error('无效来源');
  const result = await dialog.showOpenDialog(window, { properties: ['openFile'], filters: [{ name: '机器人项目', extensions: ['json'] }] });
  if (result.canceled) return null;
  const stat = await fs.stat(result.filePaths[0]);
  if (stat.size > 2000000) throw new Error('项目文件超过 2 MB');
  return fs.readFile(result.filePaths[0], 'utf8');
});
app.on('window-all-closed', () => app.quit());
