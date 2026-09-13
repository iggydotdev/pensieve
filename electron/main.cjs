const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');

let mainWindow = null;
let serverProcess = null;

async function startServer() {
  if (!app.isPackaged) return 'http://localhost:3000';
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  const serverPath = path.join(__dirname, '../dist-server/server.js');
  return new Promise((resolve, reject) => {
    serverProcess = spawn(process.execPath, [serverPath], {
      cwd: app.getPath('userData'),
      env: { ...process.env, PORT: '0', ELECTRON_RUN_AS_NODE: '1',
        PENSIEVE_STATIC_DIR: path.join(__dirname, '../dist') },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    const timer = setTimeout(() => { serverProcess.kill(); reject(new Error('Backend startup timed out')); }, 15000);
    serverProcess.once('error', (err) => { clearTimeout(timer); reject(err); });
    serverProcess.once('exit', (code) => { clearTimeout(timer); reject(new Error('Backend exited: ' + code)); });
    serverProcess.on('message', (message) => {
      if (message.type === 'ready') { clearTimeout(timer); resolve('http://127.0.0.1:' + message.port); }
    });
    serverProcess.stderr.on('data', (data) => console.error(String(data)));
    serverProcess.stdout.on('data', (data) => console.log(String(data)));
  });
}

function createWindow(startUrl) {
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

  mainWindow.loadURL(startUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  const startUrl = await startServer();
  createWindow(startUrl);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow(startUrl);
    }
  });
}).catch((err) => { dialog.showErrorBox('Pensieve could not start', err.message); app.quit(); });

app.on('window-all-closed', () => {
  if (serverProcess) {
    serverProcess.kill();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
