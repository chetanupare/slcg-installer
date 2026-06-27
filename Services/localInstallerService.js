const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

function scanDirectory(dirPath) {
  return new Promise((resolve) => {
    if (!dirPath) return resolve([]);
    fs.readdir(dirPath, { withFileTypes: true }, (err, files) => {
      if (err) {
        return resolve([]);
      }
      
      const installers = files
        .filter(f => f.isFile() && (f.name.toLowerCase().endsWith('.exe') || f.name.toLowerCase().endsWith('.msi')))
        .map(f => {
          const fullPath = path.join(dirPath, f.name);
          let size = 0;
          try {
            const stats = fs.statSync(fullPath);
            size = stats.size;
          } catch (e) {}
          return {
            id: f.name.replace(/[^a-zA-Z0-9]/g, '_'),
            name: f.name,
            path: fullPath,
            size: size,
            type: f.name.toLowerCase().endsWith('.msi') ? 'msi' : 'exe',
            category: 'Local Installers'
          };
        });
      resolve(installers);
    });
  });
}

function installLocal(filePath, onLog) {
  return new Promise((resolve) => {
    const isMsi = filePath.toLowerCase().endsWith('.msi');
    let cmd, args;
    
    if (isMsi) {
      cmd = 'msiexec.exe';
      args = ['/i', filePath, '/qn', '/norestart'];
    } else {
      cmd = filePath;
      // We will try running it with /S. Most common silent installer switch.
      args = ['/S'];
    }
    
    onLog(`Installing local file silently: ${path.basename(filePath)}\r\n`);
    onLog(`Executing: ${cmd} ${args.join(' ')}\r\n`);
    
    const child = spawn(cmd, args);
    
    if (child.stdout) {
      child.stdout.on('data', (data) => onLog(data.toString()));
    }
    if (child.stderr) {
      child.stderr.on('data', (data) => onLog(`ERROR: ${data.toString()}`));
    }
    
    child.on('error', (err) => {
      onLog(`Failed to launch installer directly: ${err.message}. Running via cmd...\r\n`);
      // Try running via cmd shell
      const shellChild = spawn('cmd.exe', ['/c', `"${filePath}"`, isMsi ? '/qn' : '/S']);
      shellChild.on('close', (code) => {
        resolve(code === 0 || code === 3010); // 3010 means restart required, which is a success
      });
    });
    
    child.on('close', (code) => {
      // 0 or 3010 are successful codes for Windows installers
      resolve(code === 0 || code === 3010);
    });
  });
}

module.exports = {
  scanDirectory,
  installLocal
};
