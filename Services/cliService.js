const { exec, spawn, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

// Resolve absolute paths for CLI tools to ensure they work reliably
const localAppData = process.env.LOCALAPPDATA || (process.env.USERPROFILE ? path.join(process.env.USERPROFILE, 'AppData', 'Local') : '');
const defaultWingetPath = localAppData ? path.join(localAppData, 'Microsoft', 'WindowsApps', 'winget.exe') : '';
const WINGET_CMD = (defaultWingetPath && fs.existsSync(defaultWingetPath)) ? defaultWingetPath : 'winget';

const chocoInstallPath = process.env.ALLUSERSPROFILE 
  ? path.join(process.env.ALLUSERSPROFILE, 'chocolatey', 'bin', 'choco.exe') 
  : 'C:\\ProgramData\\chocolatey\\bin\\choco.exe';
const CHOCO_CMD = fs.existsSync(chocoInstallPath) ? chocoInstallPath : 'choco';

// Helper to run commands using execFile
function runCommand(file, args, options = {}) {
  return new Promise((resolve) => {
    execFile(file, args, options, (error, stdout, stderr) => {
      resolve({
        success: !error,
        stdout: stdout ? stdout.trim() : '',
        stderr: stderr ? stderr.trim() : '',
        code: error ? error.code : 0
      });
    });
  });
}

async function checkChocoInstalled() {
  const res = await runCommand(CHOCO_CMD, ['--version']);
  return res.success;
}

async function checkWingetInstalled() {
  const res = await runCommand(WINGET_CMD, ['--version']);
  return res.success;
}

function installChoco(onLog) {
  return new Promise((resolve) => {
    onLog("Requesting Administrator privileges to install Chocolatey...\r\n");
    onLog("Please accept the Windows User Account Control (UAC) prompt to continue.\r\n");
    
    const tempDir = os.tmpdir();
    const scriptPath = path.join(tempDir, 'install_choco.ps1');
    const logPath = path.join(tempDir, 'choco_install_log.txt');

    // Clean up old log if exists
    if (fs.existsSync(logPath)) {
      try { fs.unlinkSync(logPath); } catch(e) {}
    }

    const scriptContent = `Start-Transcript -Path "${logPath}" -Force
try {
  Set-ExecutionPolicy Bypass -Scope Process -Force
  if (Test-Path "C:\\ProgramData\\chocolatey") {
    if (-not (Test-Path "C:\\ProgramData\\chocolatey\\bin\\choco.exe")) {
      Write-Host "Incomplete Chocolatey installation detected. Removing C:\\ProgramData\\chocolatey..."
      Remove-Item -Path "C:\\ProgramData\\chocolatey" -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
  [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.ServicePointManager]::SecurityProtocol -bor 3072
  iex ((New-Object System.Net.WebClient).DownloadString('https://community.chocolatey.org/install.ps1'))
} catch {
  Write-Error $_.Exception.Message
} finally {
  Stop-Transcript
}`;

    try {
      fs.writeFileSync(scriptPath, scriptContent, 'utf8');
    } catch (err) {
      onLog(`ERROR: Failed to write installation script: ${err.message}\r\n`);
      resolve(false);
      return;
    }

    // Launch an elevated PowerShell window to run the script file, and wait for it to exit
    const runnerCommand = `Start-Process powershell -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '${scriptPath}'`;
    
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', runnerCommand]);

    let logReadOffset = 0;
    const logInterval = setInterval(() => {
      if (fs.existsSync(logPath)) {
        try {
          const stats = fs.statSync(logPath);
          if (stats.size > logReadOffset) {
            const stream = fs.createReadStream(logPath, { start: logReadOffset });
            stream.on('error', () => {});
            stream.on('data', (chunk) => {
              onLog(chunk.toString());
            });
            logReadOffset = stats.size;
          }
        } catch (e) {}
      }
    }, 1000);
    
    child.stdout?.on('data', (data) => {
      onLog(data.toString());
    });
    
    child.stderr?.on('data', (data) => {
      onLog(`ERROR: ${data.toString()}`);
    });
    
    child.on('close', (code) => {
      clearInterval(logInterval);
      
      // Do one final read of the log file
      if (fs.existsSync(logPath)) {
        try {
          const stats = fs.statSync(logPath);
          if (stats.size > logReadOffset) {
            const content = fs.readFileSync(logPath, 'utf8');
            onLog(content.substring(logReadOffset));
          }
        } catch (e) {}
      }

      // Clean up temp files
      try {
        if (fs.existsSync(scriptPath)) fs.unlinkSync(scriptPath);
        if (fs.existsSync(logPath)) fs.unlinkSync(logPath);
      } catch (e) {}

      if (code === 0) {
        onLog("\r\nChocolatey installation completed.\r\n");
        resolve(true);
      } else {
        onLog(`\r\nChocolatey elevation prompt rejected or exited with code ${code}.\r\n`);
        resolve(false);
      }
    });
  });
}

async function checkAppInstalledWinget(wingetId) {
  if (!wingetId) return false;
  const res = await runCommand(WINGET_CMD, ['list', '--id', wingetId, '--exact']);
  return res.success && res.stdout.toLowerCase().includes(wingetId.toLowerCase());
}

async function checkAppInstalledChoco(chocoId) {
  if (!chocoId) return false;
  const res = await runCommand(CHOCO_CMD, ['list', '-l']);
  if (!res.success) return false;
  const lines = res.stdout.split('\n');
  return lines.some(line => line.toLowerCase().startsWith(chocoId.toLowerCase()));
}

// Batch sync: get all installed winget/choco packages in one pass, then match against catalog
async function syncInstalledApps(apps) {
  const result = {};

  // Get all installed winget packages (single command)
  let wingetInstalled = [];
  try {
    const res = await runCommand(WINGET_CMD, ['list', '--disable-interactivity']);
    if (res.success) {
      wingetInstalled = res.stdout.split('\n').map(l => l.trim()).filter(Boolean);
    }
  } catch (e) {}

  // Get all installed choco packages (single command)
  let chocoInstalled = [];
  try {
    const res = await runCommand(CHOCO_CMD, ['list', '-l']);
    if (res.success) {
      chocoInstalled = res.stdout.split('\n').map(l => l.trim().toLowerCase()).filter(Boolean);
    }
  } catch (e) {}

  // Match against catalog
  for (const app of apps) {
    let isInstalled = false;
    let version = '';

    if (app.winget) {
      const idLower = app.winget.toLowerCase();
      const match = wingetInstalled.find(line => line.toLowerCase().includes(idLower));
      if (match) {
        isInstalled = true;
        // Try to extract version from winget list output
        const parts = match.split(/\s{2,}/);
        if (parts.length >= 2) version = parts[1];
      }
    }
    if (!isInstalled && app.choco) {
      const idLower = app.choco.toLowerCase();
      isInstalled = chocoInstalled.some(line => line.startsWith(idLower));
    }

    result[app.id] = { installed: isInstalled, version };
  }

  return result;
}

// Fetch all winget upgradeable packages
async function checkUpgrades() {
  const res = await runCommand(WINGET_CMD, ['upgrade', '--disable-interactivity']);
  if (!res.success) return [];
  const lines = res.stdout.split('\n').filter(l => l.trim());
  const upgrades = [];
  for (const line of lines) {
    const parts = line.split(/\s{2,}/);
    if (parts.length >= 3 && !parts[0].toLowerCase().includes('name') && !parts[0].toLowerCase().includes('upgrades available') && !parts[0].startsWith('[')) {
      upgrades.push({
        id: parts[0].trim(),
        name: parts[0].trim(),
        currentVersion: parts[1] || '',
        availableVersion: parts[2] || '',
        manager: 'winget'
      });
    }
  }
  return upgrades;
}

function runNonElevatedWinget(wingetId, onLog) {
  return new Promise((resolve) => {
    const tempDir = os.tmpdir();
    const uniqueId = Math.random().toString(36).substring(7);
    const logPath = path.join(tempDir, `winget_user_${uniqueId}.log`);
    const markerPath = path.join(tempDir, `winget_user_${uniqueId}.done`);

    if (fs.existsSync(logPath)) {
      try { fs.unlinkSync(logPath); } catch(e) {}
    }
    if (fs.existsSync(markerPath)) {
      try { fs.unlinkSync(markerPath); } catch(e) {}
    }

    const wingetExe = WINGET_CMD;
    const wingetCmd = `& "${wingetExe}" install --id "${wingetId}" --silent --accept-package-agreements --accept-source-agreements --disable-interactivity`;
    const psCommand = `Start-Transcript -Path "${logPath}" -Force; try { ${wingetCmd} } catch { Write-Error $_.Exception.Message } finally { Stop-Transcript; New-Item -Path "${markerPath}" -ItemType File -Force }`;
    const base64Command = Buffer.from(psCommand, 'utf16le').toString('base64');
    const explorerLauncher = `$shell = New-Object -ComObject Shell.Application; $shell.ShellExecute('powershell.exe', '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand ${base64Command}', '', 'open', 0)`;

    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', explorerLauncher]);

    let logReadOffset = 0;
    const logInterval = setInterval(() => {
      if (fs.existsSync(logPath)) {
        try {
          const stats = fs.statSync(logPath);
          if (stats.size > logReadOffset) {
            const stream = fs.createReadStream(logPath, { start: logReadOffset });
            stream.on('error', () => {});
            stream.on('data', (chunk) => {
              onLog(chunk.toString());
            });
            logReadOffset = stats.size;
          }
        } catch (e) {}
      }

      if (fs.existsSync(markerPath)) {
        clearInterval(logInterval);
        try {
          if (fs.existsSync(logPath)) {
            const content = fs.readFileSync(logPath, 'utf8');
            if (content.length > logReadOffset) {
              onLog(content.substring(logReadOffset));
            }
          }
        } catch (e) {}

        try {
          if (fs.existsSync(logPath)) fs.unlinkSync(logPath);
          if (fs.existsSync(markerPath)) fs.unlinkSync(markerPath);
        } catch (e) {}

        resolve(true);
      }
    }, 1500);

    setTimeout(() => {
      clearInterval(logInterval);
      try {
        if (fs.existsSync(logPath)) fs.unlinkSync(logPath);
        if (fs.existsSync(markerPath)) fs.unlinkSync(markerPath);
      } catch (e) {}
      resolve(false);
    }, 300000);
  });
}

function installAppWinget(wingetId, onLog) {
  return new Promise(async (resolve) => {
    const prohbitList = ['spotify.spotify', 'discord.discord'];
    const isProhibited = prohbitList.includes(wingetId.toLowerCase());
    
    let isElevated = false;
    try {
      isElevated = await new Promise((r) => {
        exec('net session', (err) => r(!err));
      });
    } catch(e) {}

    if (isElevated && isProhibited) {
      onLog(`\r\n[Note] ${wingetId} is marked as elevationProhibited. Spawning installer in standard user context...\r\n`);
      const success = await runNonElevatedWinget(wingetId, onLog);
      resolve(success);
      return;
    }

    const args = [
      'install',
      '--id', wingetId,
      '--silent',
      '--accept-package-agreements',
      '--accept-source-agreements',
      '--disable-interactivity'
    ];
    onLog(`Running: ${WINGET_CMD} ${args.join(' ')}\r\n`);
    
    const child = spawn(WINGET_CMD, args);
    let outputBuffer = '';
    
    child.stdout.on('data', (data) => {
      const text = data.toString();
      outputBuffer += text;
      onLog(text);
    });
    
    child.stderr.on('data', (data) => {
      const text = data.toString();
      outputBuffer += text;
      onLog(text);
    });
    
    child.on('close', async (code) => {
      const needsRetry = code === 23 || 
                         outputBuffer.toLowerCase().includes('administrator context') ||
                         outputBuffer.toLowerCase().includes('elevationprohibited') ||
                         outputBuffer.toLowerCase().includes('cannot be run from an administrator');
                         
      if (isElevated && needsRetry) {
        onLog(`\r\n[Warning] ${wingetId} cannot be run from an administrator context. Retrying installation in standard user context...\r\n`);
        const success = await runNonElevatedWinget(wingetId, onLog);
        resolve(success);
      } else {
        resolve(code === 0 || code === 3010);
      }
    });
  });
}

function installAppChoco(chocoId, onLog) {
  return new Promise((resolve) => {
    const args = ['install', chocoId, '-y'];
    onLog(`Running: ${CHOCO_CMD} ${args.join(' ')}\r\n`);
    
    const child = spawn(CHOCO_CMD, args);
    
    child.stdout.on('data', (data) => {
      onLog(data.toString());
    });
    
    child.stderr.on('data', (data) => {
      onLog(data.toString());
    });
    
    child.on('close', (code) => {
      resolve(code === 0 || code === 3010);
    });
  });
}

function parseWingetSearch(stdout) {
  const lines = stdout.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  if (lines.length < 2) return [];
  
  const header = lines[0];
  
  // Find column offsets based on header titles
  const idIdx = header.indexOf('Id');
  const verIdx = header.indexOf('Version');
  const matchIdx = header.indexOf('Match');
  const sourceIdx = header.indexOf('Source');
  
  if (idIdx === -1 || verIdx === -1) return [];

  const results = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.includes('---') || line.startsWith('Name') || line.toLowerCase().includes('no package found')) continue;
    
    const name = line.substring(0, idIdx).trim();
    const id = line.substring(idIdx, verIdx).trim();
    const version = line.substring(verIdx, matchIdx !== -1 ? matchIdx : line.length).trim();
    const match = matchIdx !== -1 ? line.substring(matchIdx, sourceIdx !== -1 ? sourceIdx : line.length).trim() : '';
    const source = sourceIdx !== -1 ? line.substring(sourceIdx).trim() : 'winget';
    
    if (id && id.toLowerCase() !== 'id') {
      results.push({ name, id, version, match, source, manager: 'winget' });
    }
  }
  return results;
}

function parseChocoSearch(stdout) {
  const lines = stdout.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  const results = [];
  
  for (const line of lines) {
    if (line.includes('Chocolatey v') || line.includes('packages found')) continue;
    const parts = line.split(' ');
    if (parts.length >= 2) {
      const id = parts[0];
      const version = parts[1];
      results.push({
        name: id,
        id: id,
        version: version,
        match: '',
        source: 'chocolatey',
        manager: 'choco'
      });
    }
  }
  return results;
}

async function searchOnlineWinget(query) {
  let res = await runCommand(WINGET_CMD, ['search', query]);
  
  if (res.code !== 0 && !res.stdout) {
    if (res.stderr.toLowerCase().includes('agreement') || res.stdout.toLowerCase().includes('agreement')) {
      const acceptRes = await runCommand(WINGET_CMD, ['search', query, '--accept-source-agreements']);
      if (acceptRes.stdout) {
        return parseWingetSearch(acceptRes.stdout);
      }
    }
    return [];
  }
  
  return parseWingetSearch(res.stdout);
}

async function searchOnlineChoco(query) {
  const res = await runCommand(CHOCO_CMD, ['search', query]);
  if (!res.stdout) return [];
  return parseChocoSearch(res.stdout);
}

async function checkUpgrades() {
  const upgrades = [];
  const wingetPath = (defaultWingetPath && fs.existsSync(defaultWingetPath)) ? defaultWingetPath : 'winget';
  const wingetRes = await runCommand(wingetPath, ['upgrade']);
  if (wingetRes.success && wingetRes.stdout) {
    const lines = wingetRes.stdout.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    if (lines.length > 2) {
      const header = lines[0];
      const idIdx = header.indexOf('Id');
      const verIdx = header.indexOf('Version');
      const availIdx = header.indexOf('Available');
      const sourceIdx = header.indexOf('Source');
      if (idIdx !== -1 && verIdx !== -1 && availIdx !== -1) {
        for (let i = 1; i < lines.length; i++) {
          const line = lines[i];
          if (line.includes('---') || line.toLowerCase().includes('no updates') || line.toLowerCase().includes('packages available') || line.toLowerCase().includes('upgrades available') || line.startsWith('[')) continue;
          
          const name = line.substring(0, idIdx).trim();
          const id = line.substring(idIdx, verIdx).trim();
          const version = line.substring(verIdx, availIdx).trim();
          const available = availIdx !== -1 ? line.substring(availIdx, sourceIdx !== -1 ? sourceIdx : line.length).trim() : '';
          const source = sourceIdx !== -1 ? line.substring(sourceIdx).trim() : 'winget';
          
          if (id && id.toLowerCase() !== 'id') {
            upgrades.push({ name, id, currentVersion: version, availableVersion: available, source, manager: 'winget' });
          }
        }
      }
    }
  }
  
  const chocoPath = fs.existsSync(chocoInstallPath) ? chocoInstallPath : 'choco';
  const chocoRes = await runCommand(chocoPath, ['outdated', '-r']);
  if (chocoRes.success && chocoRes.stdout) {
    const lines = chocoRes.stdout.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    for (const line of lines) {
      if (line.includes('Chocolatey v') || line.includes('outdated packages') || line.includes('Pin') || line.includes('---')) continue;
      const parts = line.split('|');
      if (parts.length >= 3) {
        upgrades.push({
          name: parts[0],
          id: parts[0],
          currentVersion: parts[1],
          availableVersion: parts[2],
          source: 'chocolatey',
          manager: 'choco'
        });
      }
    }
  }
  return upgrades;
}

async function checkWindowsUpdates() {
  return new Promise((resolve) => {
    const psCommand = `
      $searcher = New-Object -ComObject Microsoft.Update.Session
      $result = $searcher.CreateUpdateSearcher().Search("IsInstalled=0 and Type='Software' and IsHidden=0")
      $updates = $result.Updates | ForEach-Object {
        [PSCustomObject]@{
          Title = $_.Title
          Description = $_.Description
          KBArticleIDs = ($_.KBArticleIDs -join ', ')
        }
      }
      $updates | ConvertTo-Json -Compress
    `;
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCommand]);
    let stdout = '';
    child.stdout.on('data', (d) => stdout += d.toString());
    child.on('close', () => {
      try {
        if (stdout.trim()) {
          const parsed = JSON.parse(stdout.trim());
          resolve(Array.isArray(parsed) ? parsed : [parsed]);
        } else {
          resolve([]);
        }
      } catch(e) {
        resolve([]);
      }
    });
  });
}

function installWindowsUpdates(onLog) {
  return new Promise((resolve) => {
    onLog("Checking and installing Windows Updates...\r\n");
    onLog("Please accept the UAC prompt to run Windows Update Agent elevated...\r\n");
    
    const tempDir = os.tmpdir();
    const scriptPath = path.join(tempDir, 'install_updates.ps1');
    const logPath = path.join(tempDir, 'install_updates_log.txt');
    
    if (fs.existsSync(logPath)) {
      try { fs.unlinkSync(logPath); } catch(e) {}
    }

    const scriptContent = `Start-Transcript -Path "${logPath}" -Force
try {
  Write-Host "Creating Windows Update Session..."
  $updateSession = New-Object -ComObject Microsoft.Update.Session
  $updateSearcher = $updateSession.CreateUpdateSearcher()
  
  Write-Host "Searching for available software updates..."
  $searchResult = $updateSearcher.Search("IsInstalled=0 and Type='Software' and IsHidden=0")
  $count = $searchResult.Updates.Count
  
  Write-Host "Found $count updates."
  if ($count -eq 0) {
    Write-Host "No updates available for installation."
    exit 0
  }
  
  Write-Host "Downloading $count updates..."
  $downloader = $updateSession.CreateUpdateDownloader()
  $downloader.Updates = $searchResult.Updates
  $downloader.Download()
  
  Write-Host "Downloads completed. Beginning installation..."
  $installer = $updateSession.CreateUpdateInstaller()
  $installer.Updates = $searchResult.Updates
  $installResult = $installer.Install()
  
  Write-Host "Installation completed."
  Write-Host "Reboot Required: $($installResult.RebootRequired)"
  Write-Host "Result Code: $($installResult.ResultCode)"
} catch {
  Write-Error $_.Exception.Message
} finally {
  Stop-Transcript
}`;

    try {
      fs.writeFileSync(scriptPath, scriptContent, 'utf8');
    } catch (err) {
      onLog(`ERROR: Failed to write updates script: ${err.message}\r\n`);
      resolve(false);
      return;
    }

    const runnerCommand = `Start-Process powershell -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '${scriptPath}'`;
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', runnerCommand]);

    let logReadOffset = 0;
    const logInterval = setInterval(() => {
      if (fs.existsSync(logPath)) {
        try {
          const stats = fs.statSync(logPath);
          if (stats.size > logReadOffset) {
            const stream = fs.createReadStream(logPath, { start: logReadOffset });
            stream.on('error', () => {});
            stream.on('data', (chunk) => onLog(chunk.toString()));
            logReadOffset = stats.size;
          }
        } catch(e) {}
      }
    }, 1000);

    child.on('close', (code) => {
      clearInterval(logInterval);
      if (fs.existsSync(logPath)) {
        try {
          const stats = fs.statSync(logPath);
          if (stats.size > logReadOffset) {
            const content = fs.readFileSync(logPath, 'utf8');
            onLog(content.substring(logReadOffset));
          }
        } catch(e) {}
      }
      try {
        if (fs.existsSync(scriptPath)) fs.unlinkSync(scriptPath);
        if (fs.existsSync(logPath)) fs.unlinkSync(logPath);
      } catch(e) {}
      
      if (code === 0) {
        onLog("\r\nWindows Update process completed successfully.\r\n");
        resolve(true);
      } else {
        onLog(`\r\nWindows Update process exited or was rejected with code ${code}.\r\n`);
        resolve(false);
      }
    });
  });
}

function runCleanupTask(taskName, onLog) {
  return new Promise((resolve) => {
    if (taskName === 'dns') {
      onLog("Flushing DNS Resolver Cache...\r\n");
      const child = spawn('ipconfig', ['/flushdns']);
      child.stdout.on('data', (d) => onLog(d.toString()));
      child.stderr.on('data', (d) => onLog(`ERROR: ${d.toString()}`));
      child.on('close', (code) => {
        onLog("\r\nDNS cache flushed successfully.\r\n");
        resolve(code === 0);
      });
    } else if (taskName === 'disk') {
      onLog("Launching Windows Disk Cleanup Utility...\r\n");
      const child = spawn('cleanmgr.exe', ['/sagerun:1']);
      child.on('close', (code) => {
        onLog("\r\nDisk Cleanup execution completed.\r\n");
        resolve(true);
      });
    } else if (taskName === 'temp') {
      onLog("Scanning and cleaning Temporary folders...\r\n");
      const tempFolders = [os.tmpdir(), 'C:\\Windows\\Temp'];
      let deletedBytes = 0;
      let deletedFilesCount = 0;
      let failedFilesCount = 0;

      for (const folder of tempFolders) {
        if (!fs.existsSync(folder)) continue;
        onLog(`Cleaning: ${folder}\r\n`);
        try {
          const files = fs.readdirSync(folder);
          for (const file of files) {
            const filePath = path.join(folder, file);
            try {
              const stat = fs.statSync(filePath);
              if (stat.isFile()) {
                fs.unlinkSync(filePath);
                deletedBytes += stat.size;
                deletedFilesCount++;
              } else if (stat.isDirectory()) {
                fs.rmSync(filePath, { recursive: true, force: true });
                deletedFilesCount++;
              }
            } catch (e) {
              failedFilesCount++;
            }
          }
        } catch (e) {
          onLog(`ERROR reading folder ${folder}: ${e.message}\r\n`);
        }
      }
      onLog(`\r\nCleanup summary:\r\n- Files deleted: ${deletedFilesCount}\r\n- Locked/skipped files: ${failedFilesCount}\r\n- Space recovered: ${(deletedBytes / (1024 * 1024)).toFixed(2)} MB\r\n`);
      resolve(true);
    } else if (taskName === 'debloat') {
      onLog("Removing common pre-installed Windows bloatware packages...\r\n");
      onLog("Requesting elevation to uninstall system applications...\r\n");
      
      const tempDir = os.tmpdir();
      const scriptPath = path.join(tempDir, 'debloat.ps1');
      const logPath = path.join(tempDir, 'debloat_log.txt');
      
      if (fs.existsSync(logPath)) {
        try { fs.unlinkSync(logPath); } catch(e) {}
      }

      const scriptContent = `Start-Transcript -Path "${logPath}" -Force
$apps = @("Microsoft.BingNews", "Microsoft.XboxApp", "Microsoft.GetHelp", "Microsoft.Getstarted", "Microsoft.Office.OneNote", "Microsoft.People", "Microsoft.SkypeApp", "Microsoft.YourPhone", "Microsoft.ZuneVideo", "Microsoft.ZuneMusic")
foreach ($app in $apps) {
  Write-Host "Uninstalling AppX Package: $app"
  Get-AppxPackage -Name $app -AllUsers | Remove-AppxPackage -ErrorAction SilentlyContinue
}
Stop-Transcript`;

      try {
        fs.writeFileSync(scriptPath, scriptContent, 'utf8');
      } catch (err) {
        onLog(`ERROR: Failed to write debloat script: ${err.message}\r\n`);
        resolve(false);
        return;
      }

      const runnerCommand = `Start-Process powershell -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '${scriptPath}'`;
      const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', runnerCommand]);

      let logReadOffset = 0;
      const logInterval = setInterval(() => {
        if (fs.existsSync(logPath)) {
          try {
            const stats = fs.statSync(logPath);
            if (stats.size > logReadOffset) {
              const stream = fs.createReadStream(logPath, { start: logReadOffset });
              stream.on('error', () => {});
              stream.on('data', (chunk) => onLog(chunk.toString()));
              logReadOffset = stats.size;
            }
          } catch(e) {}
        }
      }, 1000);

      child.on('close', (code) => {
        clearInterval(logInterval);
        if (fs.existsSync(logPath)) {
          try {
            const stats = fs.statSync(logPath);
            if (stats.size > logReadOffset) {
              const content = fs.readFileSync(logPath, 'utf8');
              onLog(content.substring(logReadOffset));
            }
          } catch (e) {}
        }
        try {
          if (fs.existsSync(scriptPath)) fs.unlinkSync(scriptPath);
          if (fs.existsSync(logPath)) fs.unlinkSync(logPath);
        } catch(e) {}
        onLog("\r\nSystem debloat operation finished.\r\n");
        resolve(code === 0);
      });
    } else {
      onLog(`ERROR: Unknown task "${taskName}".\r\n`);
      resolve(false);
    }
  });
}

async function getPackageDetails(manager, id) {
  if (manager === 'winget') {
    const wingetPath = (defaultWingetPath && fs.existsSync(defaultWingetPath)) ? defaultWingetPath : 'winget';
    const res = await runCommand(wingetPath, ['show', '--id', id]);
    if (!res.success) return { description: 'Could not fetch package details.' };
    
    const lines = res.stdout.split('\n');
    const details = { description: '' };
    
    for (const line of lines) {
      if (line.includes(':')) {
        const parts = line.split(':');
        const key = parts[0].trim();
        const value = parts.slice(1).join(':').trim();
        if (key && value) {
          details[key.toLowerCase()] = value;
        }
      }
    }
    return {
      description: details.description || details.about || '',
      homepage: details.homepage || details.url || '',
      publisher: details.publisher || details.author || '',
      license: details.license || '',
      version: details.version || '',
      installerType: details['installer type'] || '',
      tags: details.tags || ''
    };
  } else {
    const chocoPath = fs.existsSync(chocoInstallPath) ? chocoInstallPath : 'choco';
    const res = await runCommand(chocoPath, ['info', id]);
    if (!res.success) return { description: 'Could not fetch package details.' };
    
    const lines = res.stdout.split('\n');
    const details = { description: '' };
    
    for (const line of lines) {
      if (line.includes(':')) {
        const parts = line.split(':');
        const key = parts[0].trim();
        const value = parts.slice(1).join(':').trim();
        if (key && value) {
          details[key.toLowerCase()] = value;
        }
      }
    }
    return {
      description: details.description || '',
      homepage: details['project url'] || details.homepage || '',
      publisher: details.software || details.title || '',
      license: details['license url'] || '',
      version: details.version || '',
      tags: details.tags || ''
    };
  }
}

async function getDeviceDriverStatus() {
  return new Promise((resolve) => {
    const psCommand = `
      $errorCodeMap = @{
        0 = 'OK'; 1 = 'Device not configured'; 2 = 'Device cannot start'
        3 = 'Device not ready'; 4 = 'Device not present'; 5 = 'Device not valid'
        6 = 'Device not responding'; 7 = 'Device not valid config'; 8 = 'Device driver missing'
        9 = 'Device config error'; 10 = 'Device cannot start'; 12 = 'Device disabled'
        14 = 'Device not configured'; 16 = 'Device not present'; 17 = 'Device not valid'
        18 = 'Device driver missing'; 19 = 'Device config error'; 20 = 'Device config error'
        21 = 'Device config error'; 22 = 'Device missing'; 24 = 'Device not configured'
        28 = 'Driver not installed'; 29 = 'Device not enabled'; 30 = 'Device not found'
        31 = 'Device not ready'; 32 = 'Device not sharing'; 33 = 'Device not valid'
        34 = 'Device not enough resources'; 36 = 'Device not enough resources'
        37 = 'Device not valid'; 38 = 'Device driver error'; 39 = 'Device cannot start'
        40 = 'Device not found'; 41 = 'Device not valid'; 42 = 'Device not responding'
        43 = 'Device not ready'; 44 = 'Device not configured'; 45 = 'Device not connected'
        46 = 'Device not valid config'; 47 = 'Device not configured'; 48 = 'Device not found'
      }

      $wmiDevices = Get-CimInstance Win32_PnPEntity -ErrorAction SilentlyContinue
      $allDevices = @()
      foreach ($d in $wmiDevices) {
        $hwId = if ($d.DeviceID) { $d.DeviceID } else { '' }
        $problemCode = if ($d.ConfigManagerErrorCode -ne $null) { $d.ConfigManagerErrorCode } else { -1 }
        $statusText = if ($d.Status) { $d.Status } else { 'Unknown' }
        $classVal = if ($d.PNPClass) { $d.PNPClass } elseif ($d.ClassGuid) { $d.ClassGuid } else { 'Unknown' }
        $errCode = $errorCodeMap[[int]$problemCode]
        if (-not $errCode) { $errCode = "Error $problemCode" }

        $allDevices += [PSCustomObject]@{
          Name = if ($d.Name) { $d.Name } else { $hwId }
          HardwareID = $hwId
          Class = $classVal
          Status = $statusText
          ProblemCode = $problemCode
          ProblemText = $errCode
          Manufacturer = if ($d.Manufacturer) { $d.Manufacturer } else { '' }
          Driver = if ($d.Driver) { $d.Driver } else { '' }
          DriverVersion = ''
        }
      }

      $problemDevices = $allDevices | Where-Object { $_.ProblemCode -ne 0 -and $_.ProblemCode -ne 45 -and $_.ProblemCode -ne -1 } | Sort-Object ProblemCode
      $errorDevices = $allDevices | Where-Object { $_.ProblemCode -ne 0 -and $_.ProblemCode -ne 45 -and $_.ProblemCode -ne -1 -and $_.ProblemCode -ne 22 }
      $healthyDevices = $allDevices | Where-Object { $_.ProblemCode -eq 0 }
      $offlineDevices = $allDevices | Where-Object { $_.ProblemCode -eq 45 }

      $classSummary = $allDevices | Group-Object Class | ForEach-Object {
        [PSCustomObject]@{
          ClassName = $_.Name
          Count = $_.Count
          ErrorCount = ($_.Group | Where-Object { $_.ProblemCode -ne 0 -and $_.ProblemCode -ne 45 }).Count
        }
      } | Sort-Object Count -Descending

      $output = @{
        TotalDevices = $allDevices.Count
        HealthyDevices = $healthyDevices.Count
        ProblemDevices = $problemDevices
        ErrorDevices = $errorDevices
        OfflineDevices = $offlineDevices.Count
        ClassSummary = $classSummary
        AllDevices = $allDevices | Sort-Object Class, Name
        DriverStoreCount = 0
        InstalledDrivers = @()
      }

      try {
        $drivers = Get-WindowsDriver -Online -ErrorAction SilentlyContinue | Select-Object -First 500
        if ($drivers) {
          $output.DriverStoreCount = ($drivers | Measure-Object).Count
          $output.InstalledDrivers = $drivers | ForEach-Object {
            [PSCustomObject]@{
              OriginalFileName = $_.OriginalFileName
              ClassName = $_.ClassName
              ProviderName = $_.ProviderName
              Date = $_.Date
              Version = $_.Version
              ClassName = $_.ClassName
            }
          } | Select-Object -First 100
        }
      } catch {}

      $output | ConvertTo-Json -Compress -Depth 4
    `;
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCommand]);
    let stdout = '';
    child.stdout.on('data', (d) => stdout += d.toString());
    child.on('close', () => {
      try {
        if (stdout.trim()) {
          const raw = JSON.parse(stdout.trim());
          const normalize = (val) => {
            if (!val) return [];
            return Array.isArray(val) ? val : [val];
          };
          resolve({
            TotalDevices: raw.TotalDevices || 0,
            HealthyDevices: raw.HealthyDevices || 0,
            ProblemDevices: normalize(raw.ProblemDevices),
            ErrorDevices: normalize(raw.ErrorDevices),
            OfflineDevices: raw.OfflineDevices || 0,
            ClassSummary: normalize(raw.ClassSummary),
            AllDevices: normalize(raw.AllDevices),
            DriverStoreCount: raw.DriverStoreCount || 0,
            InstalledDrivers: normalize(raw.InstalledDrivers)
          });
        } else {
          resolve({ TotalDevices: 0, HealthyDevices: 0, ProblemDevices: [], ErrorDevices: [], OfflineDevices: 0, ClassSummary: [], AllDevices: [], DriverStoreCount: 0, InstalledDrivers: [] });
        }
      } catch (e) {
        resolve({ TotalDevices: 0, HealthyDevices: 0, ProblemDevices: [], ErrorDevices: [], OfflineDevices: 0, ClassSummary: [], AllDevices: [], DriverStoreCount: 0, InstalledDrivers: [] });
      }
    });

  });
}

function installDeviceDriver(deviceName, onLog) {
  return new Promise((resolve) => {
    const safeDeviceName = deviceName || "Unknown Plug-and-Play Device";
    onLog(`Initiating driver installation search for device: "${safeDeviceName}"...\r\n`);
    onLog("Running system Plug-and-Play hardware scan (pnputil /scan-devices)...\r\n");
    
    // 1. Run pnputil to trigger hardware redetection
    const child = spawn('pnputil.exe', ['/scan-devices']);
    child.on('close', (code) => {
      onLog("System hardware scan completed.\r\n");
      onLog("Checking Windows Update driver stores for matching driver packages...\r\n");
      
      // 2. Run PowerShell to trigger Windows Update driver discovery and installation
      const psCommand = `
        Write-Host "Connecting to Windows Update catalog..."
        $updateSession = New-Object -ComObject Microsoft.Update.Session
        $updateSearcher = $updateSession.CreateUpdateSearcher()
        
        Write-Host "Searching for compatible drivers..."
        $searchResult = $updateSearcher.Search("IsInstalled=0 and Type='Driver'")
        $count = $searchResult.Updates.Count
        
        Write-Host "Found $count available driver updates."
        if ($count -gt 0) {
          Write-Host "Downloading and installing matching driver packages..."
          $downloader = $updateSession.CreateUpdateDownloader()
          $downloader.Updates = $searchResult.Updates
          $downloader.Download()
          
          $installer = $updateSession.CreateUpdateInstaller()
          $installer.Updates = $searchResult.Updates
          $installResult = $installer.Install()
          Write-Host "Driver installation transaction complete. Reboot required: $($installResult.RebootRequired)"
        } else {
          Write-Host "No new drivers found in Windows Update catalog. System drivers are up to date."
        }
      `;
      const psChild = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCommand]);
      psChild.stdout.on('data', (d) => onLog(d.toString()));
      psChild.stderr.on('data', (d) => onLog(`ERROR: ${d.toString()}`));
      psChild.on('close', (psCode) => {
        onLog("\r\nDriver installation process finished.\r\n");
        resolve(code === 0 || psCode === 0);
      });
    });
  });
}

function getTempFolderSize() {
  return new Promise((resolve) => {
    const folders = [os.tmpdir(), 'C:\\Windows\\Temp'];
    let totalBytes = 0;
    for (const folder of folders) {
      if (!fs.existsSync(folder)) continue;
      try {
        const files = fs.readdirSync(folder);
        for (const file of files) {
          try {
            const stat = fs.statSync(path.join(folder, file));
            if (stat.isFile()) totalBytes += stat.size;
          } catch(e) {}
        }
      } catch(e) {}
    }
    resolve((totalBytes / (1024 * 1024)).toFixed(1)); // Return in MB
  });
}

function checkBloatwarePresence() {
  return new Promise((resolve) => {
    const psCommand = `
      $apps = @("Microsoft.BingNews", "Microsoft.XboxApp", "Microsoft.GetHelp", "Microsoft.Getstarted", "Microsoft.Office.OneNote", "Microsoft.People", "Microsoft.SkypeApp", "Microsoft.YourPhone", "Microsoft.ZuneVideo", "Microsoft.ZuneMusic")
      $found = 0
      foreach ($app in $apps) {
        $pkg = Get-AppxPackage -Name $app -AllUsers -ErrorAction SilentlyContinue
        if ($pkg) { $found++ }
      }
      Write-Output $found
    `;
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCommand]);
    let stdout = '';
    child.stdout.on('data', (d) => stdout += d.toString());
    child.on('close', () => {
      const val = parseInt(stdout.trim());
      resolve(isNaN(val) ? 0 : val);
    });
  });
}

// ==================== SYSTEM INFORMATION ====================

async function getSystemInfo() {
  return new Promise((resolve) => {
    const psCommand = `
      $os = Get-CimInstance Win32_OperatingSystem
      $cpu = Get-CimInstance Win32_Processor
      $gpu = Get-CimInstance Win32_VideoController
      $ram = Get-CimInstance Win32_PhysicalMemory
      $disk = Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3"
      $board = Get-CimInstance Win32_BaseBoard
      $bios = Get-CimInstance Win32_BIOS
      $case = Get-CimInstance Win32_SystemEnclosure

      $totalRam = ($ram | Measure-Object -Property Capacity -Sum).Sum
      $usedRam = [math]::Round(($os.TotalVisibleMemorySize - $os.FreePhysicalMemory) / 1MB, 2)
      $freeRam = [math]::Round($os.FreePhysicalMemory / 1MB, 2)
      $totalRamGB = [math]::Round($totalRam / 1GB, 2)

      $cpuInfo = @()
      foreach ($c in $cpu) {
        $cpuInfo += @{
          Name = $c.Name
          Manufacturer = $c.Manufacturer
          Cores = $c.NumberOfCores
          LogicalProcessors = $c.NumberOfLogicalProcessors
          MaxClockSpeed = "$($c.MaxClockSpeed) MHz"
          CurrentClockSpeed = "$($c.CurrentClockSpeed) MHz"
          L2CacheSize = "$($c.L2CacheSize) KB"
          L3CacheSize = "$($c.L3CacheSize) KB"
        }
      }

      $gpuInfo = @()
      foreach ($g in $gpu) {
        $vram = if ($g.AdapterRAM -gt 0) { [math]::Round($g.AdapterRAM / 1GB, 2) } else { "N/A" }
        $gpuInfo += @{
          Name = $g.Name
          Manufacturer = $g.AdapterCompatibility
          VRAM = "$vram GB"
          DriverVersion = $g.DriverVersion
          Status = $g.Status
          VideoMode = $g.VideoModeDescription
        }
      }

      $ramInfo = @()
      foreach ($r in $ram) {
        $ramInfo += @{
          Capacity = "$([math]::Round($r.Capacity / 1GB, 2)) GB"
          Speed = "$($r.Speed) MHz"
          Manufacturer = $r.Manufacturer
          PartNumber = $r.PartNumber.Trim()
          FormFactor = $r.FormFactor
        }
      }

      $diskInfo = @()
      foreach ($d in $disk) {
        $totalGB = [math]::Round($d.Size / 1GB, 2)
        $freeGB = [math]::Round($d.FreeSpace / 1GB, 2)
        $usedGB = [math]::Round(($d.Size - $d.FreeSpace) / 1GB, 2)
        $percentUsed = if ($d.Size -gt 0) { [math]::Round((($d.Size - $d.FreeSpace) / $d.Size) * 100, 1) } else { 0 }
        $diskInfo += @{
          DeviceID = $d.DeviceID
          VolumeName = $d.VolumeName
          FileSystem = $d.FileSystem
          TotalGB = $totalGB
          UsedGB = $usedGB
          FreeGB = $freeGB
          PercentUsed = $percentUsed
        }
      }

      $output = @{
        Windows = @{
          Caption = $os.Caption
          Version = $os.Version
          BuildNumber = $os.BuildNumber
          InstallDate = $os.InstallDate
          LastBootTime = $os.LastBootUpTime
          SystemDirectory = $os.SystemDirectory
          OSArchitecture = $os.OSArchitecture
        }
        CPU = $cpuInfo
        GPU = $gpuInfo
        RAM = @{
          TotalGB = $totalRamGB
          UsedGB = $usedRam
          FreeGB = $freeRam
          Slots = $ramInfo
        }
        Disks = $diskInfo
        Motherboard = @{
          Manufacturer = $board.Manufacturer
          Product = $board.Product
          Version = $board.Version
        }
        BIOS = @{
          Manufacturer = $bios.Manufacturer
          Name = $bios.Name
          Version = $bios.SMBIOSBIOSVersion
          ReleaseDate = $bios.ReleaseDate
        }
        System = @{
          Manufacturer = $case.Manufacturer
          Model = $case.SystemFamily
          SerialNumber = $case.SerialNumber
        }
      }

      $output | ConvertTo-Json -Compress -Depth 5
    `;
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCommand]);
    let stdout = '';
    child.stdout.on('data', (d) => stdout += d.toString());
    child.on('close', () => {
      try {
        if (stdout.trim()) {
          resolve(JSON.parse(stdout.trim()));
        } else {
          resolve(null);
        }
      } catch (e) {
        resolve(null);
      }
    });
  });
}

async function getStartupPrograms() {
  return new Promise((resolve) => {
    const psCommand = `
      $startup = @()

      # Registry startup entries (HKLM + HKCU)
      $regPaths = @(
        "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run",
        "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\RunOnce",
        "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run",
        "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\RunOnce"
      )
      foreach ($regPath in $regPaths) {
        if (Test-Path $regPath) {
          $props = Get-ItemProperty -Path $regPath -ErrorAction SilentlyContinue
          if ($props) {
            $props.PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' } | ForEach-Object {
              $scope = if ($regPath -like 'HKLM*') { 'Machine' } else { 'User' }
              $startup += @{
                Name = $_.Name
                Command = $_.Value
                Location = "Registry ($scope)"
                Type = 'Registry'
              }
            }
          }
        }
      }

      # Startup folder items
      $startupFolders = @(
        "$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs\\Startup",
        "$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Startup"
      )
      foreach ($folder in $startupFolders) {
        if (Test-Path $folder) {
          Get-ChildItem -Path $folder -ErrorAction SilentlyContinue | ForEach-Object {
            $startup += @{
              Name = $_.Name
              Command = $_.FullName
              Location = "Startup Folder"
              Type = 'Shortcut'
            }
          }
        }
      }

      # Scheduled Tasks set to run at startup
      $tasks = Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object {
        $_.Triggers | Where-Object { $_.CimClass.CimClassName -eq 'MSFT_TaskBootTrigger' -or $_.CimClass.CimClassName -eq 'MSFT_TaskLogonTrigger' }
      }
      foreach ($task in $tasks) {
        $startup += @{
          Name = $task.TaskName
          Command = $task.Actions.Execute
          Location = "Scheduled Task"
          Type = 'Task'
          State = $task.State
        }
      }

      $startup | ConvertTo-Json -Compress -Depth 3
    `;
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCommand]);
    let stdout = '';
    child.stdout.on('data', (d) => stdout += d.toString());
    child.on('close', () => {
      try {
        if (stdout.trim()) {
          const raw = JSON.parse(stdout.trim());
          resolve(Array.isArray(raw) ? raw : [raw]);
        } else {
          resolve([]);
        }
      } catch (e) {
        resolve([]);
      }
    });
  });
}

async function getRunningServices() {
  return new Promise((resolve) => {
    const psCommand = `
      $services = Get-Service -ErrorAction SilentlyContinue | ForEach-Object {
        $proc = $_ | Get-Process -ErrorAction SilentlyContinue
        [PSCustomObject]@{
          Name = $_.Name
          DisplayName = $_.DisplayName
          Status = $_.Status
          StartType = $_.StartType
          ServiceType = $_.ServiceType
          PID = if ($proc) { $proc.Id } else { $null }
          MemoryMB = if ($proc) { [math]::Round($proc.WorkingSet64 / 1MB, 1) } else { $null }
        }
      }
      $services | ConvertTo-Json -Compress -Depth 3
    `;
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCommand]);
    let stdout = '';
    child.stdout.on('data', (d) => stdout += d.toString());
    child.on('close', () => {
      try {
        if (stdout.trim()) {
          const raw = JSON.parse(stdout.trim());
          resolve(Array.isArray(raw) ? raw : [raw]);
        } else {
          resolve([]);
        }
      } catch (e) {
        resolve([]);
      }
    });
  });
}

module.exports = {
  checkChocoInstalled,
  checkWingetInstalled,
  installChoco,
  checkAppInstalledWinget,
  checkAppInstalledChoco,
  installAppWinget,
  installAppChoco,
  searchOnlineWinget,
  searchOnlineChoco,
  checkUpgrades,
  checkWindowsUpdates,
  installWindowsUpdates,
  runCleanupTask,
  getPackageDetails,
  getDeviceDriverStatus,
  installDeviceDriver,
  getTempFolderSize,
  checkBloatwarePresence,
  getSystemInfo,
  getStartupPrograms,
  getRunningServices
};




