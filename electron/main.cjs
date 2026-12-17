const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

let mainWindow = null;
let serverProc = null;
const LOCAL_PORT = process.env.EDUSWATT_PORT || '3480';

// Single instance lock for Windows desktop stability
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

function getUserDataPaths() {
  const userData = app.getPath('userData');
  const dataDir = path.join(userData, 'EduSwattStudioData');
  fs.mkdirSync(dataDir, { recursive: true });
  return { userData, dataDir };
}

function startLocalBackend(dataDir) {
  const isPackaged = app.isPackaged;
  const appRoot = isPackaged ? path.join(process.resourcesPath, 'app') : path.resolve(__dirname, '..');
  const serverEntry = path.join(appRoot, 'server.ts');

  const modelsDir = isPackaged
    ? path.join(process.resourcesPath, 'models')
    : path.join(appRoot, 'models');

  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: LOCAL_PORT,
    EDUSWATT_DATA_DIR: dataDir,
    EDUSWATT_MODELS_DIR: modelsDir,
  };

  serverProc = spawn(process.execPath, ['--experimental-strip-types', serverEntry], {
    cwd: appRoot,
    env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: 'pipe',
  });

  serverProc.on('error', (err) => {
    console.error('[EduSwatt Backend Error]', err.message);
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    title: 'EduSwatt Studio',
    backgroundColor: '#0B2559',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  const targetUrl = `http://127.0.0.1:${LOCAL_PORT}`;

  // Wait briefly for local Express server to bind
  const loadWithRetry = (attempt = 0) => {
    mainWindow.loadURL(targetUrl).catch(() => {
      if (attempt < 25) {
        setTimeout(() => loadWithRetry(attempt + 1), 200);
      }
    });
  };
  loadWithRetry();

  // Security: prevent renderer from navigating away or opening external windows
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`http://127.0.0.1:${LOCAL_PORT}`)) {
      event.preventDefault();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  const { dataDir } = getUserDataPaths();
  startLocalBackend(dataDir);
  createWindow();

  ipcMain.handle('eduswatt:open-outputs-folder', async () => {
    const outputsDir = path.join(dataDir, 'outputs');
    fs.mkdirSync(outputsDir, { recursive: true });
    await shell.openPath(outputsDir);
    return outputsDir;
  });

  ipcMain.handle('eduswatt:get-app-info', () => ({
    name: 'EduSwatt Studio',
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    dataDir,
  }));
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.on('window-all-closed', () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
