const { app, BrowserWindow, Tray, Menu, dialog, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch {
  autoUpdater = null;
}

app.setName('Skull Cine');
app.setAppUserModelId('com.skullcine.app');

let mainWindow = null;
let tray = null;
let serverHandle = null;
let boundPort = 3001;
let isQuitting = false;
let pendingDeepLink = null;
let updateState = {
  status: 'idle',
  currentVersion: app.getVersion(),
  version: null,
  percent: 0,
  error: null,
};

function broadcastUpdateState(patch) {
  updateState = {
    ...updateState,
    ...patch,
    currentVersion: app.getVersion(),
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app:update-status', updateState);
  }
}

function setupAutoUpdater() {
  if (!autoUpdater || !app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    broadcastUpdateState({ status: 'checking', error: null });
  });
  autoUpdater.on('update-available', (info) => {
    broadcastUpdateState({
      status: 'downloading',
      version: info?.version || null,
      percent: 0,
      error: null,
    });
  });
  autoUpdater.on('update-not-available', (info) => {
    broadcastUpdateState({
      status: 'up-to-date',
      version: info?.version || app.getVersion(),
      percent: 0,
      error: null,
    });
  });
  autoUpdater.on('download-progress', (progress) => {
    broadcastUpdateState({
      status: 'downloading',
      percent: Math.round(progress?.percent || 0),
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    broadcastUpdateState({
      status: 'downloaded',
      version: info?.version || updateState.version,
      percent: 100,
      error: null,
    });
  });
  autoUpdater.on('error', (err) => {
    broadcastUpdateState({
      status: 'error',
      error: err instanceof Error ? err.message : String(err),
    });
  });
}

function findDeepLink(argv) {
  if (!Array.isArray(argv)) return null;
  return argv.find((arg) => typeof arg === 'string' && arg.startsWith('stremio://')) || null;
}

function getIconPath() {
  const icoPath = path.join(__dirname, '..', 'build', 'icon.ico');
  if (fs.existsSync(icoPath)) return icoPath;
  const pngPath = path.join(__dirname, '..', 'build', 'icon.png');
  return pngPath;
}

function sendDeepLinkToWindow(url) {
  if (!url) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.webContents.isLoading()) {
      pendingDeepLink = url;
    } else {
      mainWindow.webContents.send('app:deep-link', url);
    }
  } else {
    pendingDeepLink = url;
  }
}

function restoreMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createTray() {
  try {
    const icon = getIconPath();
    tray = new Tray(icon);
    tray.setToolTip('Skull Cine');
    const contextMenu = Menu.buildFromTemplate([
      { label: 'Abrir Skull Cine', click: () => restoreMainWindow() },
      { label: `Servidor Local: porta ${boundPort}`, enabled: false },
      { type: 'separator' },
      {
        label: 'Sair',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => restoreMainWindow());
  } catch (err) {
    console.warn('Tray não disponível:', err);
  }
}

function createMainWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 840,
    minWidth: 980,
    minHeight: 640,
    title: 'Skull Cine',
    backgroundColor: '#0c0b16',
    icon: getIconPath(),
    autoHideMenuBar: true,
    show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0c0b16',
      symbolColor: '#f4f4fa',
      height: 58,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url && /^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.webContents.on('did-finish-load', () => {
    if (pendingDeepLink) {
      const link = pendingDeepLink;
      pendingDeepLink = null;
      mainWindow.webContents.send('app:deep-link', link);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}`);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  pendingDeepLink = findDeepLink(process.argv);

  app.on('second-instance', (_event, argv) => {
    restoreMainWindow();
    const link = findDeepLink(argv);
    if (link) sendDeepLinkToWindow(link);
  });

  app.on('open-url', (event, url) => {
    event.preventDefault();
    sendDeepLinkToWindow(url);
  });

  try {
    app.setAsDefaultProtocolClient('stremio');
  } catch {
    // ignora caso não haja permissão para registrar protocolo
  }

  ipcMain.handle('dialog:pickFolder', async () => {
    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Selecionar pasta de vídeos',
      properties: ['openDirectory'],
    });
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('shell:openExternal', async (_event, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('updater:getVersion', () => app.getVersion());
  ipcMain.handle('updater:getStatus', () => updateState);
  ipcMain.handle('updater:check', async () => {
    if (!app.isPackaged || !autoUpdater) {
      broadcastUpdateState({ status: 'dev-mode', error: null });
      return updateState;
    }
    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      broadcastUpdateState({
        status: 'error',
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return updateState;
  });
  ipcMain.handle('updater:install', () => {
    if (autoUpdater && updateState.status === 'downloaded') {
      isQuitting = true;
      autoUpdater.quitAndInstall(false, true);
      return true;
    }
    return false;
  });

  app.whenReady().then(async () => {
    try {
      const dataDir = path.join(app.getPath('userData'), 'data');
      const newStateFile = path.join(dataDir, 'user-state.json');
      const legacyStateFile = path.join(app.getPath('appData'), 'Stremio só que melhor', 'data', 'user-state.json');
      if (!fs.existsSync(newStateFile) && fs.existsSync(legacyStateFile)) {
        try {
          fs.mkdirSync(dataDir, { recursive: true });
          fs.copyFileSync(legacyStateFile, newStateFile);
        } catch {
          // segue com estado padrão se não conseguir copiar
        }
      }
      const clientDistDir = app.isPackaged
        ? path.join(process.resourcesPath, 'client-dist')
        : path.join(__dirname, '..', 'client', 'dist');

      if (app.isPackaged) {
        const bundledFfmpeg = path.join(process.resourcesPath, 'ffmpeg', 'ffmpeg.exe');
        process.env.FFMPEG_PATH = fs.existsSync(bundledFfmpeg)
          ? bundledFfmpeg
          : path.join(app.getPath('userData'), 'ffmpeg', 'ffmpeg.exe');
      }

      const serverEntryUrl = pathToFileURL(path.join(__dirname, '..', 'server', 'index.mjs')).href;
      const { startServer } = await import(serverEntryUrl);
      serverHandle = await startServer({
        port: 3001,
        dataDir,
        clientDistDir,
        onAuthComplete: () => restoreMainWindow(),
      });
      boundPort = serverHandle.port;

      createMainWindow(boundPort);
      createTray();
      setupAutoUpdater();

      if (app.isPackaged && autoUpdater) {
        setTimeout(() => {
          autoUpdater.checkForUpdates().catch(() => {});
        }, 8000);
      }
    } catch (err) {
      dialog.showErrorBox(
        'Erro ao iniciar Skull Cine',
        err instanceof Error ? err.message : String(err)
      );
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' || isQuitting) {
      app.quit();
    }
  });

  app.on('before-quit', (event) => {
    if (tray) {
      tray.destroy();
      tray = null;
    }
    if (serverHandle) {
      event.preventDefault();
      const handle = serverHandle;
      serverHandle = null;
      handle.close().finally(() => {
        app.exit(0);
      });
    }
  });
}
