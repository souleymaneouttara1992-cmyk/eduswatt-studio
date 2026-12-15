// @ts-nocheck
const { app, BrowserWindow, dialog } = require("electron");
const { spawn } = require("node:child_process");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

let mainWindow = null;
let serverProcess = null;

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const address = srv.address();
      const port = typeof address === "object" && address ? address.port : 3000;
      srv.close(() => resolve(port));
    });
  });
}

function waitForServer(url, timeoutMs = 15000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve();
        } else if (Date.now() - startedAt > timeoutMs) {
          reject(new Error(`Server responded with HTTP ${res.statusCode}`));
        } else {
          setTimeout(check, 200);
        }
      });
      req.on("error", () => {
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error("Timed out waiting for local EduSwatt server."));
        } else {
          setTimeout(check, 200);
        }
      });
      req.setTimeout(1000, () => req.destroy());
    };
    check();
  });
}

async function startDesktopApp() {
  const port = await findFreePort();
  const appRoot = app.getAppPath();
  const serverEntry = path.join(appRoot, "dist-server", "server.mjs");
  const distDir = path.join(appRoot, "dist");

  serverProcess = spawn(process.execPath, [serverEntry], {
    cwd: appRoot,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      HOST: "127.0.0.1",
      PORT: String(port),
      EDUSWATT_DIST_DIR: distDir,
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  serverProcess.stderr.on("data", (chunk) => {
    console.error("[EduSwatt Server]", chunk.toString());
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  await waitForServer(`${baseUrl}/api/tts/status`);

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: "EduSwatt AuDIO-Video",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    if (!targetUrl.startsWith(baseUrl)) {
      event.preventDefault();
    }
  });

  await mainWindow.loadURL(baseUrl);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function stopServerProcess() {
  if (serverProcess && !serverProcess.killed) {
    serverProcess.kill();
    serverProcess = null;
  }
}

app.whenReady().then(async () => {
  try {
    await startDesktopApp();
  } catch (err) {
    dialog.showErrorBox(
      "EduSwatt AuDIO-Video",
      err instanceof Error ? err.message : "Failed to start application."
    );
    stopServerProcess();
    app.quit();
  }
});

app.on("before-quit", () => {
  stopServerProcess();
});

app.on("window-all-closed", () => {
  stopServerProcess();
  if (process.platform !== "darwin") {
    app.quit();
  }
});
