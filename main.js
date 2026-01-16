const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const SystemMonitor = require('./src/monitor/systemMonitor');
const GpuMonitor = require('./src/monitor/gpuMonitor');

let mainWindow;
let systemMonitor;
let gpuMonitor;
let monitoringInterval;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1200,
    minHeight: 800,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    },
    backgroundColor: '#0a0a1a',
    icon: path.join(__dirname, 'icon.png'),
    frame: true,
    titleBarStyle: 'default'
  });

  mainWindow.loadFile('src/renderer/index.html');
  
  // 개발 모드에서 DevTools 열기 (필요시 주석 해제)
  // mainWindow.webContents.openDevTools();

  mainWindow.on('closed', () => {
    mainWindow = null;
    stopMonitoring();
  });
}

function startMonitoring() {
  systemMonitor = new SystemMonitor();
  gpuMonitor = new GpuMonitor();

  monitoringInterval = setInterval(async () => {
    try {
      const sysData = await systemMonitor.getAllData();
      const gpuData = await gpuMonitor.getGpuData();
      
      const data = {
        ...sysData,
        gpu: gpuData,
        timestamp: Date.now()
      };

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('system-data', data);
      }
    } catch (error) {
      console.error('Monitoring error:', error);
    }
  }, 1000);
}

function stopMonitoring() {
  if (monitoringInterval) {
    clearInterval(monitoringInterval);
    monitoringInterval = null;
  }
}

// IPC 핸들러
ipcMain.handle('get-initial-data', async () => {
  const sysData = await systemMonitor.getStaticData();
  return sysData;
});

ipcMain.handle('start-tracking', async (event, duration) => {
  return { success: true, message: `Tracking started for ${duration}ms` };
});

app.whenReady().then(() => {
  createWindow();
  startMonitoring();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  stopMonitoring();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  stopMonitoring();
});
