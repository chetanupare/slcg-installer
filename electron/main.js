const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');
const cliService = require('../Services/cliService');
const localInstallerService = require('../Services/localInstallerService');

let mainWindow;
let splashWindow;
const isDev = !app.isPackaged;

let startupAuditData = {
  choco: false,
  winget: false,
  isElevated: false,
  deviceData: { Printers: [], Scanners: [], ProblemDevices: [] },
  installedApps: {},
  tempSizeMB: '0.0',
  bloatwareCount: 0
};

function createWindow() {
  // Create Splash Screen Window
  splashWindow = new BrowserWindow({
    width: 550,
    height: 440,
    frame: false,
    resizable: false,
    skipTaskbar: true,
    closable: false,
    alwaysOnTop: true,
    backgroundColor: '#0b0c10',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    }
  });

  splashWindow.loadFile(path.join(__dirname, 'splash.html'));

  // Create Main Window (initially hidden)
  mainWindow = new BrowserWindow({
    width: 1050,
    height: 700,
    minWidth: 900,
    minHeight: 600,
    frame: true, // standard title bar but styled inside window
    icon: path.join(__dirname, '../build/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    },
    show: false,
    backgroundColor: '#0d0e12'
  });

  mainWindow.setMenuBarVisibility(false);

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  splashWindow.once('ready-to-show', () => {
    splashWindow.show();
    runStartupDiagnostics(); // Trigger startup audit
  });

  splashWindow.on('closed', () => {
    splashWindow = null;
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}



app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Setup logs directory
const logsDir = path.join(app.getPath('userData'), 'Logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

let activeLogFile = null;
function writeToLog(text) {
  if (!activeLogFile) {
    const dateStr = new Date().toISOString().split('T')[0];
    activeLogFile = path.join(logsDir, `install_${dateStr}.log`);
  }
  const timestamp = new Date().toLocaleTimeString();
  fs.appendFileSync(activeLogFile, `[${timestamp}] ${text}\n`);
}

async function runStartupDiagnostics() {
  try {
    const sendSplash = (task, status, text) => {
      if (splashWindow && !splashWindow.isDestroyed()) {
        splashWindow.webContents.send('splash-status', { task, status, text });
      }
    };

    // Task 1: Check elevation & Package Managers (Core Services Check)
    sendSplash('init', 'running', 'Verifying privileges and package managers...');
    const wingetOk = await cliService.checkWingetInstalled();
    let chocoOk = await cliService.checkChocoInstalled();
    const elevated = await new Promise((r) => exec('net session', (err) => r(!err)));
    
    startupAuditData.winget = wingetOk;
    startupAuditData.choco = chocoOk;
    startupAuditData.isElevated = elevated;

    if (!chocoOk) {
      sendSplash('init', 'running', 'Installing missing Chocolatey package manager...');
      writeToLog("Chocolatey not found. Installing...");
      await cliService.installChoco(() => {});
      chocoOk = await cliService.checkChocoInstalled();
      startupAuditData.choco = chocoOk;
    }
    
    sendSplash('init', 'done', `Services ready. Elevated: ${elevated ? 'Yes' : 'No'}`);
    await new Promise(r => setTimeout(r, 600));

    // Task 2: PnP Devices & Drivers Diagnostics Scan
    sendSplash('drivers', 'running', 'Auditing all system drivers and devices...');
    const deviceData = await cliService.getDeviceDriverStatus();
    startupAuditData.deviceData = deviceData;
    const totalDevices = deviceData.TotalDevices || 0;
    const warningsCount = deviceData.ProblemDevices?.length || 0;
    const classCount = deviceData.ClassSummary?.length || 0;
    sendSplash('drivers', 'done', `Scanned ${totalDevices} devices across ${classCount} classes. ${warningsCount} warnings.`);
    await new Promise(r => setTimeout(r, 600));

    // Task 3: Software Library Audit (batch sync)
    const appsPath = path.join(app.getAppPath(), 'Data', 'apps.json');
    let apps = [];
    if (fs.existsSync(appsPath)) {
      apps = JSON.parse(fs.readFileSync(appsPath, 'utf8'));
    }
    
    sendSplash('apps', 'running', `Syncing installed apps (${apps.length} packages)...`);
    const syncResult = await cliService.syncInstalledApps(apps);
    const installedApps = {};
    let installedCount = 0;
    for (const app of apps) {
      const info = syncResult[app.id] || { installed: false, version: '' };
      installedApps[app.id] = info.installed;
      if (info.installed) installedCount++;
    }
    startupAuditData.installedApps = installedApps;
    startupAuditData.appVersions = {};
    for (const app of apps) {
      const info = syncResult[app.id] || {};
      if (info.version) startupAuditData.appVersions[app.id] = info.version;
    }
    sendSplash('apps', 'done', `Synced. Found ${installedCount} of ${apps.length} apps installed.`);
    await new Promise(r => setTimeout(r, 600));

    // Task 4: Temp Folder Size Check
    sendSplash('temp', 'running', 'Scanning temporary cache folders...');
    const tempSize = await cliService.getTempFolderSize();
    startupAuditData.tempSizeMB = tempSize;
    sendSplash('temp', 'done', `Scanned. Disk cache size: ${tempSize} MB.`);
    await new Promise(r => setTimeout(r, 600));

    // Task 5: Windows Bloatware Scan
    sendSplash('bloat', 'running', 'Analyzing system for bloatware presence...');
    const bloatCount = await cliService.checkBloatwarePresence();
    startupAuditData.bloatwareCount = bloatCount;
    sendSplash('bloat', 'done', `Finished. Identified ${bloatCount} bloat packages.`);
    await new Promise(r => setTimeout(r, 800));

    // Destroy splash, show main window
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.destroy();
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
      // Send choco/winget status to renderer so banner updates
      mainWindow.webContents.send('choco-status', {
        status: 'checked',
        winget: startupAuditData.winget,
        choco: startupAuditData.choco,
        message: startupAuditData.choco ? 'Chocolatey ready.' : 'Chocolatey not installed.'
      });
    }
  } catch (err) {
    writeToLog(`Error in startup diagnostics: ${err.message}`);
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.destroy();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  }
}

// IPC Handlers

// Get Startup Audit Preload data
ipcMain.handle('get-startup-audit-data', async () => {
  return startupAuditData;
});

// Get Predefined apps list
ipcMain.handle('get-apps', async () => {
  try {
    const filePath = path.join(app.getAppPath(), 'Data', 'apps.json');
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(content);
    }
    return [];
  } catch (err) {
    writeToLog(`Error reading apps.json: ${err.message}`);
    return [];
  }
});

// Check which apps are installed (batch sync)
ipcMain.handle('check-installed', async (event, apps) => {
  try {
    const syncResult = await cliService.syncInstalledApps(apps);
    const status = {};
    for (const app of apps) {
      const info = syncResult[app.id] || { installed: false, version: '' };
      status[app.id] = info.installed;
    }
    return status;
  } catch (e) {
    return {};
  }
});

// Get installed status from startup cache (fast, no CLI calls)
ipcMain.handle('get-installed-status', async () => {
  return startupAuditData.installedApps || {};
});

// Check available upgrades for catalog apps
ipcMain.handle('check-app-upgrades', async (event, apps) => {
  try {
    const upgrades = await cliService.checkUpgrades();
    // Filter to only apps in our catalog
    const catalogIds = new Set();
    for (const app of apps) {
      if (app.winget) catalogIds.add(app.winget.toLowerCase());
    }
    return upgrades.filter(u => catalogIds.has(u.id.toLowerCase()));
  } catch (e) {
    return [];
  }
});

// Online search for package
ipcMain.handle('search-online', async (event, { query, source }) => {
  writeToLog(`Online search triggered for "${query}" on source "${source}"`);
  try {
    let results = [];
    if (source === 'winget' || source === 'all') {
      const wingetRes = await cliService.searchOnlineWinget(query);
      results = [...results, ...wingetRes];
    }
    if (source === 'choco' || source === 'all') {
      const chocoRes = await cliService.searchOnlineChoco(query);
      results = [...results, ...chocoRes];
    }
    return results;
  } catch (err) {
    writeToLog(`Search failed: ${err.message}`);
    return [];
  }
});

// Scan local installers folder
ipcMain.handle('scan-local-folder', async (event, folderPath) => {
  writeToLog(`Scanning folder: ${folderPath}`);
  try {
    return await localInstallerService.scanDirectory(folderPath);
  } catch (err) {
    writeToLog(`Failed scanning folder: ${err.message}`);
    return [];
  }
});

// Settings Management
const settingsPath = path.join(app.getPath('userData'), 'settings.json');

ipcMain.handle('get-settings', async () => {
  try {
    if (fs.existsSync(settingsPath)) {
      const data = fs.readFileSync(settingsPath, 'utf8');
      return JSON.parse(data);
    }
  } catch (e) {}
  return {
    skipInstalled: true,
    installLatest: true,
    autoClose: false,
    createLog: true,
    desktopShortcuts: false,
    restartRequired: false,
    installSource: 'winget',
    localFolderPath: '',
    concurrencyLimit: 1
  };
});

ipcMain.handle('save-settings', async (event, settings) => {
  try {
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2), 'utf8');
    return true;
  } catch (e) {
    return false;
  }
});

// Check if running as administrator (elevated)
ipcMain.handle('check-elevation', async () => {
  return new Promise((resolve) => {
    exec('net session', (err) => {
      resolve(!err);
    });
  });
});

// Open Log folder/file
ipcMain.handle('open-log-file', async () => {
  if (activeLogFile && fs.existsSync(activeLogFile)) {
    shell.openPath(activeLogFile);
    return true;
  }
  shell.openPath(logsDir);
  return true;
});

// Open external browser links
ipcMain.handle('open-external-url', async (event, url) => {
  if (url) {
    shell.openExternal(url);
    return true;
  }
  return false;
});

const presetsPath = path.join(app.getPath('userData'), 'custom_presets.json');

// Custom presets IPC handlers
ipcMain.handle('get-custom-presets', async () => {
  try {
    if (fs.existsSync(presetsPath)) {
      const data = fs.readFileSync(presetsPath, 'utf8');
      return JSON.parse(data);
    }
  } catch (e) {}
  return [];
});

ipcMain.handle('save-custom-preset', async (event, { name, appIds }) => {
  try {
    let presets = [];
    if (fs.existsSync(presetsPath)) {
      const data = fs.readFileSync(presetsPath, 'utf8');
      presets = JSON.parse(data);
    }
    presets = presets.filter(p => p.name !== name);
    presets.push({ name, appIds });
    fs.writeFileSync(presetsPath, JSON.stringify(presets, null, 2), 'utf8');
    return true;
  } catch (e) {
    return false;
  }
});

ipcMain.handle('delete-custom-preset', async (event, name) => {
  try {
    if (fs.existsSync(presetsPath)) {
      const data = fs.readFileSync(presetsPath, 'utf8');
      let presets = JSON.parse(data);
      presets = presets.filter(p => p.name !== name);
      fs.writeFileSync(presetsPath, JSON.stringify(presets, null, 2), 'utf8');
      return true;
    }
  } catch (e) {}
  return false;
});

// Perform concurrent installations
ipcMain.handle('install-apps', async (event, { apps, settings }) => {
  writeToLog("--- Starting Concurrent Installation Session ---");
  writeToLog(`Selected apps: ${apps.map(a => a.name).join(', ')}`);
  writeToLog(`Settings: ${JSON.stringify(settings)}`);

  const results = {};
  let completedCount = 0;
  const maxConcurrency = settings.concurrencyLimit || 1;

  for (let i = 0; i < apps.length; i++) {
    const appInfo = apps[i];
    results[appInfo.id] = { status: 'waiting', progress: 0 };
  }

  const sendUpdate = (appId, status, progress, currentLog = '') => {
    mainWindow.webContents.send('install-progress-update', {
      appId,
      status,
      progress,
      overallProgress: Math.round((completedCount / apps.length) * 100),
      log: currentLog
    });
  };

  const queue = [...apps];
  const runWorker = async () => {
    while (queue.length > 0) {
      const appInfo = queue.shift();
      const source = settings.installSource;
      
      writeToLog(`Processing ${appInfo.name}...`);
      sendUpdate(appInfo.id, 'installing', 10, `[${appInfo.name}] Initializing install...`);

      if (settings.skipInstalled) {
        sendUpdate(appInfo.id, 'installing', 20, `[${appInfo.name}] Checking if already installed...`);
        let isInstalled = false;
        if (appInfo.path) {
          // Local installer
        } else {
          if (appInfo.winget) isInstalled = await cliService.checkAppInstalledWinget(appInfo.winget);
          if (!isInstalled && appInfo.choco) isInstalled = await cliService.checkAppInstalledChoco(appInfo.choco);
        }

        if (isInstalled) {
          writeToLog(`${appInfo.name} is already installed. Skipping.`);
          completedCount++;
          sendUpdate(appInfo.id, 'skipped', 100, `[${appInfo.name}] Already installed. Skipped.`);
          results[appInfo.id] = { status: 'skipped', progress: 100 };
          continue;
        }
      }

      sendUpdate(appInfo.id, 'installing', 40, `[${appInfo.name}] Starting installer process...`);
      
      let success = false;
      const logCallback = (data) => {
        writeToLog(data.trim());
        sendUpdate(appInfo.id, 'installing', 60, `[${appInfo.name}] ${data}`);
      };

      if (appInfo.path) {
        success = await localInstallerService.installLocal(appInfo.path, logCallback);
      } else {
        if (source === 'winget' && appInfo.winget) {
          success = await cliService.installAppWinget(appInfo.winget, logCallback);
        } else if (source === 'choco' && appInfo.choco) {
          success = await cliService.installAppChoco(appInfo.choco, logCallback);
        } else {
          if (appInfo.winget) {
            success = await cliService.installAppWinget(appInfo.winget, logCallback);
          } else if (appInfo.choco) {
            success = await cliService.installAppChoco(appInfo.choco, logCallback);
          } else {
            logCallback("ERROR: No installer source available for this app.\r\n");
            success = false;
          }
        }
      }

      completedCount++;
      if (success) {
        writeToLog(`${appInfo.name} installed successfully.`);
        sendUpdate(appInfo.id, 'installed', 100, `[${appInfo.name}] Installed successfully.`);
        results[appInfo.id] = { status: 'installed', progress: 100 };
      } else {
        writeToLog(`${appInfo.name} installation failed.`);
        sendUpdate(appInfo.id, 'failed', 100, `[${appInfo.name}] Installation failed.`);
        results[appInfo.id] = { status: 'failed', progress: 100 };
      }
    }
  };

  const pool = [];
  for (let i = 0; i < Math.min(maxConcurrency, apps.length); i++) {
    pool.push(runWorker());
  }
  await Promise.all(pool);

  writeToLog("--- Concurrent Installation Session Completed ---");
  return results;
});

// App upgrades
ipcMain.handle('check-upgrades', async () => {
  return await cliService.checkUpgrades();
});

ipcMain.handle('upgrade-apps', async (event, { apps }) => {
  writeToLog("--- Starting Upgrades Session ---");
  const results = {};
  let completedCount = 0;
  
  let maxConcurrency = 1;
  try {
    if (fs.existsSync(settingsPath)) {
      const data = fs.readFileSync(settingsPath, 'utf8');
      const settings = JSON.parse(data);
      if (settings.concurrencyLimit) maxConcurrency = settings.concurrencyLimit;
    }
  } catch (e) {}
  const sendUpdate = (appId, status, progress, currentLog = '') => {
    mainWindow.webContents.send('upgrade-progress-update', {
      appId,
      status,
      progress,
      overallProgress: Math.round((completedCount / apps.length) * 100),
      log: currentLog
    });
  };

  const queue = [...apps];
  const runWorker = async () => {
    while (queue.length > 0) {
      const appInfo = queue.shift();
      sendUpdate(appInfo.id, 'upgrading', 20, `[${appInfo.name}] Starting upgrade...`);
      
      let success = false;
      const logCallback = (data) => {
        writeToLog(data.trim());
        sendUpdate(appInfo.id, 'upgrading', 60, `[${appInfo.name}] ${data}`);
      };

      if (appInfo.manager === 'winget') {
        success = await cliService.installAppWinget(appInfo.id, logCallback);
      } else {
        success = await cliService.installAppChoco(appInfo.id, logCallback);
      }

      completedCount++;
      if (success) {
        sendUpdate(appInfo.id, 'upgraded', 100, `[${appInfo.name}] Upgraded successfully.`);
        results[appInfo.id] = 'upgraded';
      } else {
        sendUpdate(appInfo.id, 'failed', 100, `[${appInfo.name}] Upgrade failed.`);
        results[appInfo.id] = 'failed';
      }
    }
  };

  const pool = [];
  for (let i = 0; i < Math.min(maxConcurrency, apps.length); i++) {
    pool.push(runWorker());
  }
  await Promise.all(pool);
  writeToLog("--- Upgrades Session Completed ---");
  return results;
});

// Windows Updates IPC handlers
ipcMain.handle('check-windows-updates', async () => {
  return await cliService.checkWindowsUpdates();
});

ipcMain.handle('install-windows-updates', async () => {
  return await cliService.installWindowsUpdates((logData) => {
    mainWindow.webContents.send('windows-update-log', logData);
  });
});

// System cleanup IPC handler
ipcMain.handle('run-cleanup-task', async (event, taskName) => {
  return await cliService.runCleanupTask(taskName, (logData) => {
    mainWindow.webContents.send('cleanup-log', logData);
  });
});

// Detailed package inspector IPC handler
ipcMain.handle('get-package-details', async (event, { manager, id }) => {
  return await cliService.getPackageDetails(manager, id);
});

// Connected devices & driver diagnostics IPC handler
ipcMain.handle('get-device-driver-status', async () => {
  return await cliService.getDeviceDriverStatus();
});

// Install missing driver for a device
ipcMain.handle('install-device-driver', async (event, deviceName) => {
  // Use Care execution console logging channel to show progress in UI
  return await cliService.installDeviceDriver(deviceName, (logData) => {
    mainWindow.webContents.send('cleanup-log', logData);
  });
});

// System Information IPC handlers
ipcMain.handle('get-system-info', async () => {
  return await cliService.getSystemInfo();
});

ipcMain.handle('get-startup-programs', async () => {
  return await cliService.getStartupPrograms();
});

ipcMain.handle('get-running-services', async () => {
  return await cliService.getRunningServices();
});


