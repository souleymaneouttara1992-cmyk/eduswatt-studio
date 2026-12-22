const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { spawn } = require('child_process');

let mainWindow = null;
let serverProc = null;
let shuttingDown = false;
const LOCAL_HOST = '127.0.0.1';
const LOCAL_PORT = Number(process.env.EDUSWATT_PORT || 3480);
const TARGET_URL = `http://${LOCAL_HOST}:${LOCAL_PORT}`;

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  function getUserDataPaths() {
    const userData = app.getPath('userData');
    const dataDir = path.join(userData, 'EduSwattStudioData');
    const logDir = path.join(userData, 'logs');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(logDir, { recursive: true });
    return { userData, dataDir, logFile: path.join(logDir, 'eduswatt-startup.log') };
  }

  let logFile = null;
  function log(...parts) {
    const line = `[${new Date().toISOString()}] ${parts.map((p) => p instanceof Error ? (p.stack || p.message) : String(p)).join(' ')}\n`;
    console.log(line.trimEnd());
    if (logFile) {
      try { fs.appendFileSync(logFile, line, 'utf8'); } catch (error) { console.error('Cannot write log:', error); }
    }
  }

  function startLocalBackend(dataDir) {
    const appRoot = app.isPackaged ? path.join(process.resourcesPath, 'app') : path.resolve(__dirname, '..');
    const serverEntry = path.join(appRoot, 'server.ts');
    const distIndex = path.join(appRoot, 'dist', 'index.html');
    const modelsDir = app.isPackaged ? path.join(process.resourcesPath, 'models') : path.join(appRoot, 'models');

    if (!fs.existsSync(serverEntry)) throw new Error(`Backend introuvable : ${serverEntry}`);
    if (!fs.existsSync(distIndex)) throw new Error(`Interface compilée introuvable : ${distIndex}`);

    const env = {
      ...process.env,
      NODE_ENV: 'production',
      HOST: LOCAL_HOST,
      PORT: String(LOCAL_PORT),
      EDUSWATT_DATA_DIR: dataDir,
      EDUSWATT_MODELS_DIR: modelsDir,
      ELECTRON_RUN_AS_NODE: '1',
    };

    log('Démarrage du backend', serverEntry);
    serverProc = spawn(process.execPath, ['--experimental-strip-types', serverEntry], {
      cwd: appRoot,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    serverProc.stdout.on('data', (chunk) => log('[Backend]', String(chunk).trimEnd()));
    serverProc.stderr.on('data', (chunk) => log('[Backend:stderr]', String(chunk).trimEnd()));
    serverProc.on('error', (error) => log('[Backend:spawn-error]', error));
    serverProc.on('exit', (code, signal) => {
      log(`[Backend] arrêté code=${code} signal=${signal}`);
      if (!shuttingDown && mainWindow && !mainWindow.isDestroyed()) {
        showStartupError(`Le serveur local s'est arrêté (code ${code ?? 'inconnu'}). Consultez le journal : ${logFile}`);
      }
    });
  }

  function checkBackend() {
    return new Promise((resolve) => {
      const req = http.get(`${TARGET_URL}/api/health`, { timeout: 1200 }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
          try {
            const payload = JSON.parse(body);
            resolve(res.statusCode === 200 && payload.ok === true && payload.service === 'eduswatt-studio');
          } catch { resolve(false); }
        });
      });
      req.on('timeout', () => req.destroy());
      req.on('error', () => resolve(false));
    });
  }

  async function waitForBackend(maxWaitMs = 30000) {
    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
      if (serverProc && serverProc.exitCode !== null) {
        throw new Error(`Le backend s'est arrêté au démarrage (code ${serverProc.exitCode}). Consultez ${logFile}`);
      }
      if (await checkBackend()) return;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    throw new Error(`Le serveur local n'a pas répondu après ${maxWaitMs / 1000} secondes. Consultez ${logFile}`);
  }

  function showStartupError(message) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EduSwatt Studio — Erreur de démarrage</title><body style="margin:0;background:#0b1120;color:#e5e7eb;font:16px Segoe UI,Arial;display:grid;place-items:center;min-height:100vh"><main style="max-width:720px;padding:36px;background:#172033;border:1px solid #334155;border-radius:18px"><h1 style="color:#fca5a5">EduSwatt Studio n'a pas pu démarrer</h1><p>${String(message).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}</p><p>Fermez puis relancez le logiciel. Si le problème persiste, transmettez le fichier journal au support.</p><button onclick="location.reload()" style="padding:12px 18px;border:0;border-radius:8px;background:#2563eb;color:white;cursor:pointer">Réessayer</button></main></body></html>`;
    mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  }

  async function createWindow() {
    mainWindow = new BrowserWindow({
      width: 1380,
      height: 860,
      minWidth: 1024,
      minHeight: 700,
      title: 'EduSwatt Studio',
      backgroundColor: '#0B1120',
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
      },
    });
    mainWindow.once('ready-to-show', () => mainWindow && mainWindow.show());
    mainWindow.webContents.on('did-fail-load', (_event, code, description, url) => {
      log(`[Renderer] chargement échoué code=${code} description=${description} url=${url}`);
    });
    mainWindow.webContents.on('render-process-gone', (_event, details) => log('[Renderer] processus arrêté', details.reason));
    mainWindow.webContents.on('will-navigate', (event, url) => {
      if (!url.startsWith(TARGET_URL) && !url.startsWith('data:text/html')) event.preventDefault();
    });
    mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    mainWindow.on('closed', () => { mainWindow = null; });

    try {
      await waitForBackend();
      if (mainWindow && !mainWindow.isDestroyed()) await mainWindow.loadURL(TARGET_URL);
    } catch (error) {
      log('[Startup] échec', error);
      showStartupError(error.message || String(error));
    }
  }

  app.whenReady().then(async () => {
    const { dataDir, logFile: startupLog } = getUserDataPaths();
    logFile = startupLog;
    log('Application lancée', `version=${app.getVersion()}`, `packaged=${app.isPackaged}`);
    ipcMain.handle('eduswatt:open-outputs-folder', async () => {
      const outputsDir = path.join(dataDir, 'outputs');
      fs.mkdirSync(outputsDir, { recursive: true });
      await shell.openPath(outputsDir);
      return outputsDir;
    });
    ipcMain.handle('eduswatt:get-app-info', () => ({ name: 'EduSwatt Studio', version: app.getVersion(), platform: process.platform, arch: process.arch, dataDir }));
    try {
      startLocalBackend(dataDir);
      await createWindow();
    } catch (error) {
      log('[Startup] erreur fatale', error);
      await createWindow();
      showStartupError(error.message || String(error));
    }
  });

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.on('before-quit', () => {
    shuttingDown = true;
    if (serverProc && !serverProc.killed) serverProc.kill();
  });
  app.on('window-all-closed', () => app.quit());
}
