/*
 * Guscio desktop (Electron) del Festival della Canzone.
 * Avvia il server locale (anche per i telefoni in Wi-Fi) e apre la finestra di gioco.
 */
const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let mainWindow = null;
let httpServer = null;

async function startLocalServer() {
  const serverPath = path.join(__dirname, '..', 'server.mjs');
  const mod = await import(pathToFileURL(serverPath).href);
  // I dati della giuria si salvano nella cartella del programma: la partita
  // riprende dopo la chiusura. La porta resta la stessa per ritrovare le
  // scelte del palco salvate nel browser (porta di riserva se e occupata).
  const dataDir = path.join(app.getPath('userData'), 'dati-giuria');
  const preferred = Number(process.env.PORT || 3008);
  try {
    return await mod.startServer({ port: preferred, host: '0.0.0.0', quiet: true, dataDir });
  } catch {
    return mod.startServer({ port: 0, host: '0.0.0.0', quiet: true, dataDir });
  }
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: '#0a0812',
    title: 'Festival della Canzone',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}/`);

  // I link esterni si aprono nel browser del sistema
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://127.0.0.1') || url.startsWith('http://localhost')) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Un solo programma alla volta
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      const info = await startLocalServer();
      httpServer = info.server;
      createWindow(info.port);
    } catch (err) {
      console.error('Avvio del server locale non riuscito:', err);
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', () => {
    if (httpServer) {
      try { httpServer.close(); } catch { /* ignora */ }
    }
  });
}
