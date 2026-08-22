const { app, BrowserWindow } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

let mainWindow = null;
let serverProcess = null;

function startServer() {
  const isDev = !app.isPackaged;
  if (isDev) {
    console.log('[Electron] Running in dev mode, connecting to Express server on port 3001');
    return;
  }

  const serverPath = path.join(__dirname, '../dist-server/server.js');
  serverProcess = spawn(process.execPath, [serverPath], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: '3001', ELECTRON_RUN_AS_NODE: '1' },
  });

  serverProcess.stdout.on('data', (data) => {
    console.log(`[Pensieve Server]: ${data}`);
  });

  serverProcess.stderr.on('data', (data) => {
    console.error(`[Pensieve Server Err]: ${data}`);
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 900,
    minHeight: 600,
    title: 'Pensieve - Second Brain & Kanban',
    backgroundColor: '#080c14',
    icon: path.join(__dirname, '../public/brain.svg'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  const isDev = !app.isPackaged;
  const startUrl = isDev ? 'http://localhost:3000' : `file://${path.join(__dirname, '../dist/index.html')}`;

  mainWindow.loadURL(startUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  startServer();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (serverProcess) {
    serverProcess.kill();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
