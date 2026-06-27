import React, { useState, useEffect, useRef } from 'react';

// Category icon map
const CATEGORY_ICONS = {
  'Browser': 'fa-globe',
  'Communication': 'fa-comments',
  'Office': 'fa-file-lines',
  'PDF': 'fa-file-pdf',
  'Media': 'fa-circle-play',
  'Graphics': 'fa-palette',
  'Developer': 'fa-code',
  'Utilities': 'fa-screwdriver-wrench',
  'Networking': 'fa-network-wired',
  'Cloud Storage': 'fa-cloud',
  'Gaming': 'fa-gamepad',
  'Security': 'fa-shield-halved',
  'Remote Access': 'fa-desktop',
  'Local Installers': 'fa-folder-open'
};

// Fallback Font Awesome icons for apps without CDN icon URLs
const APP_ICONS = {
  'sumatrapdf': 'fa-solid fa-book',
  'potplayer': 'fa-solid fa-circle-play',
  'mpc-hc': 'fa-solid fa-circle-play',
  'notepadplusplus': 'fa-solid fa-file-code',
  'winrar': 'fa-solid fa-file-zipper',
  'everything': 'fa-solid fa-magnifying-glass',
  'rufus': 'fa-solid fa-usb',
  'cpuz': 'fa-solid fa-microchip',
  'gpuz': 'fa-solid fa-tv',
  'hwmonitor': 'fa-solid fa-gauge',
  'crystaldiskinfo': 'fa-solid fa-hard-drive',
  'crystaldiskmark': 'fa-solid fa-gauge-high',
  'putty': 'fa-solid fa-terminal',
  'rustdesk': 'fa-solid fa-network-wired',
  'epicgames': 'fa-solid fa-gamepad',
  'battle-net': 'fa-solid fa-gamepad'
};

export default function App() {
  const [apps, setApps] = useState([]);
  const [selectedAppIds, setSelectedAppIds] = useState(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [installedStatus, setInstalledStatus] = useState({});
  const [currentTab, setCurrentTab] = useState('library'); // 'library', 'search-online', 'updates', 'system-care', 'settings'
  const [activeProfile, setActiveProfile] = useState(''); // profile name or preset name
  
  // Custom Presets
  const [customPresets, setCustomPresets] = useState([]);
  const [showSavePresetModal, setShowSavePresetModal] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');

  // Updates & Upgrades state
  const [outdatedApps, setOutdatedApps] = useState([]);
  const [isScanningOutdated, setIsScanningOutdated] = useState(false);
  const [selectedUpgradeIds, setSelectedUpgradeIds] = useState(new Set());
  const [isUpgrading, setIsUpgrading] = useState(false);
  const [upgradeProgress, setUpgradeProgress] = useState(0);
  const [upgradeAppProgresses, setUpgradeAppProgresses] = useState({});
  const [upgradeLogs, setUpgradeLogs] = useState([]);

  // Windows Update state
  const [winUpdates, setWinUpdates] = useState([]);
  const [isCheckingWinUpdates, setIsCheckingWinUpdates] = useState(false);
  const [isInstallingWinUpdates, setIsInstallingWinUpdates] = useState(false);
  const [winUpdateLogs, setWinUpdateLogs] = useState([]);

  // System Care state
  const [activeCareTask, setActiveCareTask] = useState(null);
  const [isCareRunning, setIsCareRunning] = useState(false);
  const [careLogs, setCareLogs] = useState([]);

  // Device & Driver diagnostics state
  const [isScanningDevices, setIsScanningDevices] = useState(false);
  const [deviceData, setDeviceData] = useState(null);

  // System Info state
  const [systemInfo, setSystemInfo] = useState(null);
  const [startupPrograms, setStartupPrograms] = useState([]);
  const [runningServices, setRunningServices] = useState([]);
  const [isSystemInfoLoading, setIsSystemInfoLoading] = useState(false);

  // Elevation state
  const [isElevated, setIsElevated] = useState(true);


  const [inspectorApp, setInspectorApp] = useState(null); // app object or null
  const [inspectorDetails, setInspectorDetails] = useState(null); // fetched details or null
  const [isFetchingDetails, setIsFetchingDetails] = useState(false);

  // Upgrade status
  const [appUpgrades, setAppUpgrades] = useState({}); // { wingetId: { currentVersion, availableVersion } }

  // Settings state
  const [settings, setSettings] = useState({
    skipInstalled: true,
    installLatest: true,
    autoClose: false,
    createLog: true,
    desktopShortcuts: false,
    restartRequired: false,
    installSource: 'winget',
    localFolderPath: ''
  });

  // Local folder installers
  const [localInstallers, setLocalInstallers] = useState([]);

  // Installer installation progress states
  const [isInstalling, setIsInstalling] = useState(false);
  const [overallProgress, setOverallProgress] = useState(0);
  const [terminalLogs, setTerminalLogs] = useState([]);
  const [appProgresses, setAppProgresses] = useState({}); // { id: { status, progress, log } }
  const [installComplete, setInstallComplete] = useState(false);
  const [installSummary, setInstallSummary] = useState({ succeeded: 0, failed: 0, skipped: 0, timeTaken: '00:00' });
  const installStartTimeRef = useRef(null);

  // Online Search states
  const [onlineSearchQuery, setOnlineSearchQuery] = useState('');
  const [onlineResults, setOnlineResults] = useState([]);
  const [isOnlineSearching, setIsOnlineSearching] = useState(false);
  const [onlineSource, setOnlineSource] = useState('all');

  // Chocolatey setup status
  const [chocoStatus, setChocoStatus] = useState({ status: 'checking', winget: false, choco: false, message: '' });
  const [chocoInstallLog, setChocoInstallLog] = useState('');

  const terminalEndRef = useRef(null);

  // Load apps list, settings, and start status listeners
  useEffect(() => {
    async function loadData() {
      if (window.api) {
        // Load apps
        const loadedApps = await window.api.invoke('get-apps');
        setApps(loadedApps);

        // Load settings
        const savedSettings = await window.api.invoke('get-settings');
        if (savedSettings && savedSettings.concurrencyLimit === undefined) {
          savedSettings.concurrencyLimit = 1;
        }
        setSettings(savedSettings);

        // Check if elevated
        const elevated = await window.api.invoke('check-elevation');
        setIsElevated(elevated);

        // Scan local folder if set
        if (savedSettings.localFolderPath) {
          const files = await window.api.invoke('scan-local-folder', savedSettings.localFolderPath);
          setLocalInstallers(files);
        }

        // Get cached installed status from splash screen (instant)
        const cachedStatus = await window.api.invoke('get-installed-status');
        if (cachedStatus && Object.keys(cachedStatus).length > 0) {
          setInstalledStatus(cachedStatus);
        } else {
          // Fallback: run fresh sync if cache is empty
          const status = await window.api.invoke('check-installed', loadedApps);
          setInstalledStatus(status);
        }

        // Check for available upgrades in background
        window.api.invoke('check-app-upgrades', loadedApps).then(upgrades => {
          if (upgrades && upgrades.length > 0) {
            const upgradeMap = {};
            upgrades.forEach(u => {
              upgradeMap[u.id] = { currentVersion: u.currentVersion, availableVersion: u.availableVersion };
            });
            setAppUpgrades(upgradeMap);
          }
        }).catch(() => {});

        // Load custom presets
        const loadedPresets = await window.api.invoke('get-custom-presets');
        setCustomPresets(loadedPresets || []);
      }
    }

    loadData();

    // Register IPC listeners
    if (window.api) {
      const removeChocoStatus = window.api.on('choco-status', (status) => {
        setChocoStatus(status);
      });

      const removeChocoLog = window.api.on('choco-install-log', (log) => {
        setChocoInstallLog(prev => prev + log);
      });

      const removeProgress = window.api.on('install-progress-update', ({ appId, status, progress, overallProgress, log }) => {
        setOverallProgress(overallProgress);
        setAppProgresses(prev => ({
          ...prev,
          [appId]: { status, progress }
        }));
        if (log) {
          setTerminalLogs(prev => [...prev, log]);
        }
      });

      const removeUpgradeProgress = window.api.on('upgrade-progress-update', ({ appId, status, progress, overallProgress, log }) => {
        setUpgradeProgress(overallProgress);
        setUpgradeAppProgresses(prev => ({
          ...prev,
          [appId]: { status, progress }
        }));
        if (log) {
          setUpgradeLogs(prev => [...prev, log]);
        }
      });

      const removeWinUpdateLog = window.api.on('windows-update-log', (log) => {
        setWinUpdateLogs(prev => [...prev, log]);
      });

      const removeCleanupLog = window.api.on('cleanup-log', (log) => {
        setCareLogs(prev => [...prev, log]);
      });

      return () => {
        removeChocoStatus();
        removeChocoLog();
        removeProgress();
        removeUpgradeProgress();
        removeWinUpdateLog();
        removeCleanupLog();
      };
    }
  }, []);

  // Scroll terminal logs to bottom
  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [terminalLogs, chocoInstallLog]);

  // Load system info when System Info tab is selected
  useEffect(() => {
    if (currentTab === 'system-info' && !systemInfo && !isSystemInfoLoading) {
      setIsSystemInfoLoading(true);
      (async () => {
        try {
          const [sysInfo, startup, services] = await Promise.all([
            window.api.invoke('get-system-info'),
            window.api.invoke('get-startup-programs'),
            window.api.invoke('get-running-services')
          ]);
          setSystemInfo(sysInfo);
          setStartupPrograms(startup || []);
          setRunningServices(services || []);
        } catch (err) {
          console.error('Failed to load system info:', err);
        } finally {
          setIsSystemInfoLoading(false);
        }
      })();
    }
  }, [currentTab, systemInfo, isSystemInfoLoading]);

  // Handle settings change
  const updateSetting = async (key, value) => {
    const updated = { ...settings, [key]: value };
    setSettings(updated);
    if (window.api) {
      await window.api.invoke('save-settings', updated);
    }
  };

  // Scan local installers folder
  const handleBrowseFolder = async (folderPath) => {
    updateSetting('localFolderPath', folderPath);
    if (window.api && folderPath) {
      const files = await window.api.invoke('scan-local-folder', folderPath);
      setLocalInstallers(files);
    }
  };

  // Categories
  const categories = ['All', ...new Set(apps.map(a => a.category))];

  // Preset Profile selection
  const selectProfile = (profile) => {
    setActiveProfile(profile);
    const newSelected = new Set();
    
    apps.forEach(app => {
      if (app.presets && app.presets.includes(profile)) {
        newSelected.add(app.id);
      }
    });
    
    setSelectedAppIds(newSelected);
  };

  // Toggle single app selection
  const toggleAppSelection = (id) => {
    const newSelected = new Set(selectedAppIds);
    if (newSelected.has(id)) {
      newSelected.delete(id);
      setActiveProfile(''); // Clear active profile if modified
    } else {
      newSelected.add(id);
    }
    setSelectedAppIds(newSelected);
  };

  // Select all or Clear selection
  const selectAll = () => {
    const visibleApps = getFilteredApps();
    const newSelected = new Set(selectedAppIds);
    visibleApps.forEach(app => newSelected.add(app.id));
    setSelectedAppIds(newSelected);
  };

  const clearSelection = () => {
    setSelectedAppIds(new Set());
    setActiveProfile('');
  };

  // Filter apps to show in grid
  const getFilteredApps = () => {
    if (settings.installSource === 'local') {
      return localInstallers.filter(app => 
        app.name.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    return apps.filter(app => {
      const matchesCategory = activeCategory === 'All' || app.category === activeCategory;
      const matchesSearch = app.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                            app.description.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  };

  // Execute Search Online
  const handleOnlineSearch = async () => {
    if (!onlineSearchQuery.trim()) return;
    setIsOnlineSearching(true);
    setOnlineResults([]);
    try {
      if (window.api) {
        const results = await window.api.invoke('search-online', {
          query: onlineSearchQuery,
          source: onlineSource
        });
        setOnlineResults(results);
      }
    } catch (e) {
      setTerminalLogs(prev => [...prev, `Search error: ${e.message}`]);
    }
    setIsOnlineSearching(false);
  };

  const handleSavePreset = async () => {
    if (!presetNameInput.trim()) return;
    if (window.api) {
      await window.api.invoke('save-custom-preset', {
        name: presetNameInput.trim(),
        appIds: Array.from(selectedAppIds)
      });
      const loaded = await window.api.invoke('get-custom-presets');
      setCustomPresets(loaded || []);
      setActiveProfile(presetNameInput.trim());
      setPresetNameInput('');
      setShowSavePresetModal(false);
    }
  };

  const handleOpenInspector = async (appObj) => {
    setInspectorApp(appObj);
    setInspectorDetails(null);
    setIsFetchingDetails(true);
    
    try {
      if (window.api) {
        const manager = appObj.winget ? 'winget' : 'choco';
        const id = appObj.winget || appObj.choco || appObj.id;
        const details = await window.api.invoke('get-package-details', { manager, id });
        setInspectorDetails(details);
      }
    } catch(e) {
      setInspectorDetails({ description: 'Failed to fetch details from repository.' });
    }
    setIsFetchingDetails(false);
  };

  const handleScanOutdated = async () => {
    setIsScanningOutdated(true);
    setOutdatedApps([]);
    try {
      if (window.api) {
        const results = await window.api.invoke('check-upgrades');
        setOutdatedApps(results || []);
        setSelectedUpgradeIds(new Set(results.map(r => r.id)));
      }
    } catch(e) {}
    setIsScanningOutdated(false);
  };

  const handleToggleUpgradeSelection = (id) => {
    const next = new Set(selectedUpgradeIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedUpgradeIds(next);
  };

  const handleUpgradeSelected = async () => {
    const selected = outdatedApps.filter(app => selectedUpgradeIds.has(app.id));
    if (selected.length === 0) return;

    setIsUpgrading(true);
    setUpgradeLogs([`Starting upgrades for ${selected.length} applications...`]);
    setUpgradeProgress(0);

    const initProg = {};
    selected.forEach(a => { initProg[a.id] = { status: 'waiting', progress: 0 }; });
    setUpgradeAppProgresses(initProg);

    try {
      if (window.api) {
        await window.api.invoke('upgrade-apps', { apps: selected });
        await handleScanOutdated(); // refresh list
      }
    } catch (e) {
      setUpgradeLogs(prev => [...prev, `Upgrade session failed: ${e.message}`]);
    }
    setIsUpgrading(false);
  };

  const handleCheckWinUpdates = async () => {
    setIsCheckingWinUpdates(true);
    setWinUpdates([]);
    try {
      if (window.api) {
        const results = await window.api.invoke('check-windows-updates');
        setWinUpdates(results || []);
      }
    } catch(e) {}
    setIsCheckingWinUpdates(false);
  };

  const handleInstallWinUpdates = async () => {
    setIsInstallingWinUpdates(true);
    setWinUpdateLogs(['Initializing Windows Update installation...']);
    try {
      if (window.api) {
        await window.api.invoke('install-windows-updates');
        await handleCheckWinUpdates(); // refresh
      }
    } catch(e) {
      setWinUpdateLogs(prev => [...prev, `ERROR: ${e.message}`]);
    }
    setIsInstallingWinUpdates(false);
  };

  const handleRunCareTask = async (taskName) => {
    setIsCareRunning(true);
    setActiveCareTask(taskName);
    setCareLogs([`Starting System Care operation: ${taskName.toUpperCase()}...`]);
    try {
      if (window.api) {
        await window.api.invoke('run-cleanup-task', taskName);
      }
    } catch(e) {
      setCareLogs(prev => [...prev, `ERROR: ${e.message}`]);
    }
    setIsCareRunning(false);
  };

  const handleScanDevices = async () => {
    setIsScanningDevices(true);
    try {
      if (window.api) {
        const data = await window.api.invoke('get-device-driver-status');
        setDeviceData(data);
      } else {
        // Mock data for web preview
        await new Promise(r => setTimeout(r, 1500));
        setDeviceData({
          Printers: [
            { Name: 'HP LaserJet Pro M404', PortName: 'USB001', PrinterStatus: 'Idle', Type: 'Local' },
            { Name: 'Microsoft Print to PDF', PortName: 'PORTPROMPT:', PrinterStatus: 'Idle', Type: 'Local' }
          ],
          Scanners: [
            { Name: 'HP ScanJet 2000', Status: 'OK', Present: true }
          ],
          ProblemDevices: [
            { Name: 'Unknown USB Device (Device Descriptor Request Failed)', Class: 'USB', Status: 'Error', Problem: 43 }
          ]
        });
      }
    } catch (e) {
      console.error("Failed scanning hardware:", e);
    }
    setIsScanningDevices(false);
  };

  const handleInstallDriver = async (deviceName) => {
    setIsCareRunning(true);
    setActiveCareTask(`driver_${deviceName}`);
    setCareLogs([`Initiating automatic driver search for: ${deviceName}...`]);
    try {
      if (window.api) {
        await window.api.invoke('install-device-driver', deviceName);
      } else {
        // Mock simulation for web browser preview
        await new Promise(r => setTimeout(r, 2000));
        setCareLogs(prev => [...prev, "Mock driver search complete.", "Device driver installed successfully."]);
      }
    } catch (e) {
      setCareLogs(prev => [...prev, `ERROR: ${e.message}`]);
    }
    setIsCareRunning(false);
    // Re-scan device status after install finished to update list!
    handleScanDevices();
  };



  // Install trigger
  const handleStartInstallation = async () => {
    const selectedApps = [];
    if (settings.installSource === 'local') {
      localInstallers.forEach(app => {
        if (selectedAppIds.has(app.id)) {
          selectedApps.push(app);
        }
      });
    } else {
      apps.forEach(app => {
        if (selectedAppIds.has(app.id)) {
          selectedApps.push(app);
        }
      });
    }

    if (selectedApps.length === 0) return;

    // Reset progress UI
    setOverallProgress(0);
    setTerminalLogs([`Starting installation for ${selectedApps.length} applications...`]);
    setIsInstalling(true);
    setInstallComplete(false);
    installStartTimeRef.current = Date.now();

    const initialProgress = {};
    selectedApps.forEach(a => {
      initialProgress[a.id] = { status: 'waiting', progress: 0 };
    });
    setAppProgresses(initialProgress);

    try {
      if (window.api) {
        const results = await window.api.invoke('install-apps', {
          apps: selectedApps,
          settings: settings
        });

        // Compute summary metrics
        let succeeded = 0;
        let failed = 0;
        let skipped = 0;

        Object.keys(results).forEach(key => {
          const res = results[key];
          if (res.status === 'installed') succeeded++;
          else if (res.status === 'failed') failed++;
          else if (res.status === 'skipped') skipped++;
        });

        const elapsedSeconds = Math.round((Date.now() - installStartTimeRef.current) / 1000);
        const mins = String(Math.floor(elapsedSeconds / 60)).padStart(2, '0');
        const secs = String(elapsedSeconds % 60).padStart(2, '0');

        setInstallSummary({
          succeeded,
          failed,
          skipped,
          timeTaken: `${mins}:${secs}`
        });
        setInstallComplete(true);

        // Refresh installed status check
        const newStatus = await window.api.invoke('check-installed', apps);
        setInstalledStatus(newStatus);
      }
    } catch (err) {
      setTerminalLogs(prev => [...prev, `Installation aborted: ${err.message}`]);
    }
  };

  const handleOpenLog = async () => {
    if (window.api) {
      await window.api.invoke('open-log-file');
    }
  };

  // Add custom package from online search to library or selection list
  const addOnlinePackageToInstall = (item) => {
    // Check if it already exists in apps
    const exists = apps.some(a => a.winget === item.id || a.choco === item.id);
    if (!exists) {
      const newApp = {
        id: item.id.replace(/[^a-zA-Z0-9]/g, '_'),
        name: item.name || item.id,
        winget: item.manager === 'winget' ? item.id : '',
        choco: item.manager === 'choco' ? item.id : '',
        category: 'Search Result',
        description: `Version: ${item.version}. Source: ${item.source}`
      };
      setApps(prev => [newApp, ...prev]);
      setSelectedAppIds(prev => {
        const next = new Set(prev);
        next.add(newApp.id);
        return next;
      });
    } else {
      const match = apps.find(a => a.winget === item.id || a.choco === item.id);
      setSelectedAppIds(prev => {
        const next = new Set(prev);
        next.add(match.id);
        return next;
      });
    }
    // Switch to library tab and view item
    setCurrentTab('library');
    setActiveCategory('All');
  };

  const filteredApps = getFilteredApps();

  return (
    <div className="app-container">
      {/* Sidebar - Categories & App Info */}
      <aside className="sidebar">
        <div className="brand-section">
          <i className="fa-solid fa-wand-magic-sparkles brand-logo"></i>
          <div className="brand-title">SLCG Installer</div>
        </div>

        <div className="sidebar-scroll">
          {currentTab === 'library' && (
            <>
              <div className="sidebar-title">Categories</div>
              <div className="category-list">
                {settings.installSource === 'local' ? (
                  <div className="category-item active">
                    <i className="fa-solid fa-folder-open category-icon"></i>
                    <span>Local Installers</span>
                    <span className="category-checkbox" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      {localInstallers.length}
                    </span>
                  </div>
                ) : (
                  categories.map(cat => (
                    <div 
                      key={cat} 
                      className={`category-item ${activeCategory === cat ? 'active' : ''}`}
                      onClick={() => setActiveCategory(cat)}
                    >
                      <i className={`fa-solid ${CATEGORY_ICONS[cat] || 'fa-tag'} category-icon`}></i>
                      <span>{cat}</span>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {currentTab === 'search-online' && (
            <div style={{ padding: '8px' }}>
              <div className="sidebar-title" style={{ marginTop: '0' }}>Search Source</div>
              <div className="category-list">
                <div 
                  className={`category-item ${onlineSource === 'all' ? 'active' : ''}`}
                  onClick={() => setOnlineSource('all')}
                >
                  <i className="fa-solid fa-globe category-icon"></i>
                  <span>All Sources</span>
                </div>
                <div 
                  className={`category-item ${onlineSource === 'winget' ? 'active' : ''}`}
                  onClick={() => setOnlineSource('winget')}
                >
                  <i className="fa-solid fa-box category-icon"></i>
                  <span>Winget CLI</span>
                </div>
                <div 
                  className={`category-item ${onlineSource === 'choco' ? 'active' : ''}`}
                  onClick={() => setOnlineSource('choco')}
                >
                  <i className="fa-solid fa-mug-hot category-icon"></i>
                  <span>Chocolatey</span>
                </div>
              </div>
            </div>
          )}

          {currentTab === 'settings' && (
            <div style={{ padding: '8px' }}>
              <div className="sidebar-title" style={{ marginTop: '0' }}>Settings Info</div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: '1.4', padding: '0 8px' }}>
                Adjust silent options, active installation sources, or scan directories containing local offline files.
              </p>
            </div>
          )}
        </div>

        {/* Selected Counter & Install Button (Sidebar Footer) */}
        <div style={{ padding: '20px', borderTop: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
            <span style={{ color: 'var(--text-muted)' }}>Selected:</span>
            <span style={{ fontWeight: '700', color: 'var(--primary)' }}>{selectedAppIds.size} apps</span>
          </div>
          <button 
            className="btn btn-primary" 
            style={{ width: '100%', justifyContent: 'center' }}
            disabled={selectedAppIds.size === 0}
            onClick={handleStartInstallation}
          >
            <i className="fa-solid fa-download"></i>
            Install Selected
          </button>
        </div>
      </aside>

      {/* Main Content Pane */}
      <main className="main-content">
        {/* Top Navbar */}
        <div className="top-bar">
          {/* Navigation Tabs */}
          <div className="nav-tabs">
            <button 
              className={`nav-tab-btn ${currentTab === 'library' ? 'active' : ''}`}
              onClick={() => setCurrentTab('library')}
            >
              <i className="fa-solid fa-list-check" style={{ fontSize: '0.85rem' }}></i>
              Library
            </button>
            <button 
              className={`nav-tab-btn ${currentTab === 'search-online' ? 'active' : ''}`}
              onClick={() => setCurrentTab('search-online')}
            >
              <i className="fa-solid fa-magnifying-glass-plus" style={{ fontSize: '0.85rem' }}></i>
              Online Repo
            </button>
            <button 
              className={`nav-tab-btn ${currentTab === 'updates' ? 'active' : ''}`}
              onClick={() => setCurrentTab('updates')}
            >
              <i className="fa-solid fa-circle-arrow-up" style={{ fontSize: '0.85rem' }}></i>
              Updates
            </button>
            <button 
              className={`nav-tab-btn ${currentTab === 'system-care' ? 'active' : ''}`}
              onClick={() => setCurrentTab('system-care')}
            >
              <i className="fa-solid fa-heart-pulse" style={{ fontSize: '0.85rem' }}></i>
              System Care
            </button>
            <button 
              className={`nav-tab-btn ${currentTab === 'system-info' ? 'active' : ''}`}
              onClick={() => setCurrentTab('system-info')}
            >
              <i className="fa-solid fa-circle-info" style={{ fontSize: '0.85rem' }}></i>
              System Info
            </button>
            <button 
              className={`nav-tab-btn ${currentTab === 'settings' ? 'active' : ''}`}
              onClick={() => setCurrentTab('settings')}
            >
              <i className="fa-solid fa-sliders" style={{ fontSize: '0.85rem' }}></i>
              Settings
            </button>
          </div>


          {/* Quick Search for Library */}
          {currentTab === 'library' && (
            <div className="search-wrapper">
              <i className="fa-solid fa-magnifying-glass search-icon"></i>
              <input 
                type="text" 
                className="search-input" 
                placeholder="Search local repository..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <i className="fa-solid fa-xmark search-clear" onClick={() => setSearchQuery('')}></i>
              )}
            </div>
          )}
        </div>

        {/* Page Views Container */}
        <div className="content-body">
          {/* Web Preview Alert Banner */}
          {!window.api && (
            <div className="choco-banner" style={{ background: 'linear-gradient(90deg, rgba(239, 68, 68, 0.15) 0%, rgba(245, 158, 11, 0.15) 100%)', border: '1px solid rgba(239, 68, 68, 0.3)', marginBottom: '16px' }}>
              <div className="choco-banner-text">
                <i className="fa-solid fa-circle-exclamation" style={{ color: 'var(--danger)' }}></i>
                <span><strong>Web Preview Mode:</strong> Native Windows installer features are disabled in standard browsers. Please execute <code>start.bat</code> to launch the real Electron desktop application.</span>
              </div>
            </div>
          )}

          {/* Elevation Warning Banner */}
          {window.api && !isElevated && (
            <div className="choco-banner" style={{ background: 'linear-gradient(90deg, rgba(245, 158, 11, 0.15) 0%, rgba(239, 68, 68, 0.15) 100%)', border: '1px solid rgba(245, 158, 11, 0.3)', marginBottom: '16px' }}>
              <div className="choco-banner-text">
                <i className="fa-solid fa-triangle-exclamation" style={{ color: '#f59e0b' }}></i>
                <span>
                  <strong>Non-Elevated Privilege Notice:</strong> The installer is running with standard user rights. Silent installations (like <code>Microsoft Visual C++ Redistributable</code>, <code>Docker Desktop</code>, etc.) will trigger Windows User Account Control (UAC) dialogs and may freeze background tasks. To enable fully automated background installations, restart the application as <strong>Administrator</strong>.
                </span>
              </div>
            </div>
          )}

          {/* Chocolatey Background installation status banner */}
          {chocoStatus.status !== 'checked' && chocoStatus.status !== 'installed' && (
            <div className="choco-banner">
              <div className="choco-banner-text">
                {chocoStatus.status === 'checking' || chocoStatus.status === 'installing' ? (
                  <div className="pulse-spinner"></div>
                ) : (
                  <i className="fa-solid fa-triangle-exclamation" style={{ color: 'var(--warning)' }}></i>
                )}
                <span>{chocoStatus.message || 'Initializing installer components...'}</span>
              </div>
            </div>
          )}

          {/* Library Tab View */}
          {currentTab === 'library' && (
            <>
              {/* Presets and Global Selector Actions */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                {settings.installSource !== 'local' && (
                  <div className="presets-section" style={{ flexWrap: 'wrap', gap: '8px' }}>
                    <span className="presets-label">
                      <i className="fa-solid fa-wand-magic"></i>
                      Presets:
                    </span>
                    <button 
                      className={`profile-badge ${activeProfile === 'office' ? 'active' : ''}`}
                      onClick={() => selectProfile('office')}
                    >
                      Office & Basic
                    </button>
                    <button 
                      className={`profile-badge ${activeProfile === 'developer' ? 'active' : ''}`}
                      onClick={() => selectProfile('developer')}
                    >
                      Developer
                    </button>
                    <button 
                      className={`profile-badge ${activeProfile === 'support' ? 'active' : ''}`}
                      onClick={() => selectProfile('support')}
                    >
                      Tech Support
                    </button>
                    
                    {customPresets.map(preset => (
                      <div key={preset.name} className="custom-preset-wrapper">
                        <button 
                          className={`profile-badge ${activeProfile === preset.name ? 'active' : ''}`}
                          onClick={() => {
                            setActiveProfile(preset.name);
                            setSelectedAppIds(new Set(preset.appIds));
                          }}
                        >
                          {preset.name}
                        </button>
                        <button 
                          className="delete-preset-btn"
                          title="Delete Preset"
                          onClick={async (e) => {
                            e.stopPropagation();
                            if (window.api) {
                              await window.api.invoke('delete-custom-preset', preset.name);
                              const loaded = await window.api.invoke('get-custom-presets');
                              setCustomPresets(loaded || []);
                              if (activeProfile === preset.name) {
                                setActiveProfile('');
                              }
                            }
                          }}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            padding: '0 4px',
                            fontSize: '0.8rem',
                            display: 'flex',
                            alignItems: 'center'
                          }}
                        >
                          <i className="fa-solid fa-xmark"></i>
                        </button>
                      </div>
                    ))}

                    <button 
                      className="profile-badge"
                      onClick={() => setShowSavePresetModal(true)}
                      disabled={selectedAppIds.size === 0}
                      style={{
                        background: 'rgba(99, 102, 241, 0.1)',
                        borderColor: 'rgba(99, 102, 241, 0.4)',
                        color: 'var(--primary)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <i className="fa-solid fa-circle-plus"></i>
                      Save Custom
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', gap: '8px' }}>
                  <button className="btn btn-secondary" onClick={selectAll}>Select All</button>
                  <button className="btn btn-secondary" onClick={clearSelection}>Clear Selection</button>
                </div>
              </div>

              {/* Grid Layout */}
              <div className="apps-grid">
                {filteredApps.map(app => {
                  const isSelected = selectedAppIds.has(app.id);
                  const isInstalled = installedStatus[app.id];
                  
                  return (
                    <div 
                      key={app.id} 
                      className={`app-card ${isSelected ? 'selected' : ''}`}
                      onClick={() => toggleAppSelection(app.id)}
                    >
                      <input 
                        type="checkbox" 
                        className="app-card-checkbox" 
                        checked={isSelected}
                        onChange={() => {}} // handled by click on card
                      />
                      
                      {settings.installSource !== 'local' && (
                        <button
                          className="app-info-btn"
                          title="Package Details"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenInspector(app);
                          }}
                          style={{
                            position: 'absolute',
                            top: '15px',
                            right: '44px',
                            background: 'rgba(255, 255, 255, 0.05)',
                            border: 'none',
                            borderRadius: '4px',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            width: '20px',
                            height: '20px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '0.75rem',
                            zIndex: 10
                          }}
                        >
                          <i className="fa-solid fa-info"></i>
                        </button>
                      )}

                      <div className="app-card-icon">
                        {app.icon && app.icon.startsWith('http') ? (
                          <img src={app.icon} alt={app.name} style={{ width: '28px', height: '28px', borderRadius: '4px' }} onError={(e) => { e.target.style.display = 'none'; e.target.nextSibling.style.display = 'flex'; }} />
                        ) : null}
                        <i className={APP_ICONS[app.id] || 'fa-solid fa-box'} style={app.icon && app.icon.startsWith('http') ? { display: 'none' } : {}}></i>
                      </div>
                      <div className="app-card-info">
                        <div className="app-card-name">
                          {app.name}
                          {app.mustHave && (
                            <span style={{ marginLeft: '8px', fontSize: '0.65rem', padding: '1px 5px', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.15)', color: 'var(--warning)', fontWeight: '700' }}>
                              Essential
                            </span>
                          )}
                        </div>
                        <div className="app-card-desc">{app.description || app.path}</div>
                        <div className="app-card-badge">{app.category}</div>
                      </div>
                      
                      {isInstalled && (
                        <div className="status-pill status-installed">
                          <i className="fa-solid fa-circle-check"></i>
                          Installed
                        </div>
                      )}
                      {!isInstalled && appUpgrades[app.winget] && (
                        <div className="status-pill" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#3b82f6', border: '1px solid rgba(59, 130, 246, 0.3)', position: 'static' }}>
                          <i className="fa-solid fa-arrow-up"></i>
                          Update
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {filteredApps.length === 0 && (
                <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                  <i className="fa-solid fa-box-open" style={{ fontSize: '3rem', marginBottom: '16px' }}></i>
                  <p>No software installers found in this category.</p>
                </div>
              )}
            </>
          )}

          {/* Search Online Tab View */}
          {currentTab === 'search-online' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="presets-section" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '16px' }}>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: '600', fontSize: '1rem' }}>
                  Query Official Package Managers Online
                </div>
                <div className="online-search-bar">
                  <input 
                    type="text" 
                    className="text-input" 
                    placeholder="Search package names, e.g. python, vscode, discord..."
                    value={onlineSearchQuery}
                    onChange={(e) => setOnlineSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleOnlineSearch()}
                  />
                  <button className="btn btn-primary" onClick={handleOnlineSearch} disabled={isOnlineSearching}>
                    {isOnlineSearching ? (
                      <>
                        <div className="pulse-spinner"></div>
                        Searching...
                      </>
                    ) : (
                      <>
                        <i className="fa-solid fa-magnifying-glass"></i>
                        Search Online
                      </>
                    )}
                  </button>
                </div>
              </div>

              {onlineResults.length > 0 && (
                <div>
                  <div className="online-search-results-title">
                    Search Results ({onlineResults.length} found)
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {onlineResults.map((item, idx) => (
                      <div 
                        key={idx} 
                        className="presets-section" 
                        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <span style={{ fontWeight: '600', fontSize: '0.95rem' }}>{item.name}</span>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            ID: <strong style={{ color: 'var(--text-main)' }}>{item.id}</strong> | Version: {item.version}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <span className="status-pill status-waiting" style={{ position: 'static' }}>
                            <i className={item.manager === 'winget' ? 'fa-solid fa-box' : 'fa-solid fa-mug-hot'}></i>
                            {item.manager === 'winget' ? 'winget' : 'choco'}
                          </span>
                          <button 
                            className="btn btn-secondary" 
                            onClick={() => addOnlinePackageToInstall(item)}
                          >
                            <i className="fa-solid fa-plus"></i>
                            Select & Add
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {onlineResults.length === 0 && !isOnlineSearching && (
                <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
                  <i className="fa-solid fa-search" style={{ fontSize: '3rem', marginBottom: '16px' }}></i>
                  <p>Search online packages from winget and chocolatey repositories.</p>
                </div>
              )}
            </div>
          )}

          {/* Updates & Upgrades Tab View */}
          {currentTab === 'updates' && (
            <div className="updates-grid-layout">
              {/* Left Column: Outdated Apps Upgrades */}
              <div className="updates-column">
                <div className="settings-card" style={{ flexGrow: 1 }}>
                  <div className="settings-card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                    <span>
                      <i className="fa-solid fa-circle-arrow-up" style={{ marginRight: '8px' }}></i>
                      Active App Updates
                    </span>
                    <button 
                      className="btn btn-secondary" 
                      onClick={handleScanOutdated} 
                      disabled={isScanningOutdated || isUpgrading}
                      style={{ padding: '6px 12px', fontSize: '0.75rem' }}
                    >
                      {isScanningOutdated ? 'Scanning...' : 'Scan Updates'}
                    </button>
                  </div>
                  
                  {isScanningOutdated && (
                    <div style={{ textAlign: 'center', padding: '40px' }}>
                      <div className="pulse-spinner" style={{ margin: '0 auto 16px auto', width: '24px', height: '24px' }}></div>
                      <p style={{ color: 'var(--text-muted)' }}>Checking winget & chocolatey repositories for upgrades...</p>
                    </div>
                  )}

                  {!isScanningOutdated && outdatedApps.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)', flexGrow: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
                      <i className="fa-solid fa-circle-check" style={{ fontSize: '2.5rem', color: 'var(--success)', marginBottom: '12px' }}></i>
                      <p>All packages are up to date! Run a scan to check.</p>
                    </div>
                  )}

                  {!isScanningOutdated && outdatedApps.length > 0 && (
                    isUpgrading ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', margin: '12px 0' }}>
                        {/* Overall Progress Bar */}
                        <div className="progress-section">
                          <div className="progress-info">
                            <span>Overall Upgrade Progress</span>
                            <span style={{ fontWeight: '700', color: 'var(--success)' }}>{upgradeProgress}%</span>
                          </div>
                          <div className="progress-bar-bg">
                            <div className="progress-bar-fill" style={{ width: `${upgradeProgress}%`, background: 'var(--success)' }}></div>
                          </div>
                        </div>

                        {/* Individual App Status List */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '250px', overflowY: 'auto' }}>
                          {Object.keys(upgradeAppProgresses).map(id => {
                            const appObj = outdatedApps.find(a => a.id === id);
                            const info = upgradeAppProgresses[id];
                            if (!appObj) return null;
                            
                            return (
                              <div key={id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem', padding: '6px 10px', background: 'rgba(255,255,255,0.02)', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
                                <span>{appObj.name}</span>
                                <span className={`status-pill status-${info.status === 'upgrading' ? 'installing' : info.status === 'upgraded' ? 'installed' : info.status}`} style={{ position: 'static' }}>
                                  {info.status === 'upgrading' && <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: '4px' }}></i>}
                                  {info.status}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', overflowY: 'auto', maxHeight: '350px', paddingRight: '4px' }}>
                        {outdatedApps.map((item) => {
                          const isSel = selectedUpgradeIds.has(item.id);
                          return (
                            <div 
                              key={item.id} 
                              style={{ 
                                display: 'flex', 
                                justifyContent: 'space-between', 
                                alignItems: 'center', 
                                background: 'rgba(255,255,255,0.02)', 
                                border: '1px solid var(--border-color)', 
                                borderRadius: '8px', 
                                padding: '10px 14px' 
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <input 
                                  type="checkbox" 
                                  checked={isSel} 
                                  onChange={() => handleToggleUpgradeSelection(item.id)}
                                  style={{ accentColor: 'var(--primary)' }}
                                />
                                <div style={{ display: 'flex', flexDirection: 'column' }}>
                                  <span style={{ fontWeight: '600', fontSize: '0.9rem' }}>{item.name}</span>
                                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                    {item.currentVersion} → <strong style={{ color: 'var(--success)' }}>{item.availableVersion}</strong>
                                  </span>
                                </div>
                              </div>
                              <span className="status-pill status-waiting" style={{ position: 'static' }}>
                                {item.manager}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )
                  )}

                  {outdatedApps.length > 0 && (
                    <button 
                      className="btn btn-primary" 
                      onClick={handleUpgradeSelected} 
                      disabled={isUpgrading || selectedUpgradeIds.size === 0}
                      style={{ marginTop: 'auto', width: '100%', justifyContent: 'center' }}
                    >
                      {isUpgrading ? 'Upgrading...' : `Upgrade Selected (${selectedUpgradeIds.size})`}
                    </button>
                  )}
                </div>

                {/* Upgrade Console Logs */}
                {isUpgrading && (
                  <div className="settings-card" style={{ height: '200px' }}>
                    <div className="settings-card-title">Upgrade Console</div>
                    <div className="terminal-logs" style={{ flexGrow: 1, height: '100px' }}>
                      {upgradeLogs.map((log, idx) => (
                        <div key={idx}>{log}</div>
                      ))}
                      <div ref={terminalEndRef}></div>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Windows Updates */}
              <div className="updates-column">
                <div className="settings-card" style={{ flexGrow: 1 }}>
                  <div className="settings-card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                    <span>
                      <i className="fa-solid fa-windows" style={{ marginRight: '8px', color: 'var(--primary)' }}></i>
                      Windows OS Updates
                    </span>
                    <button 
                      className="btn btn-secondary" 
                      onClick={handleCheckWinUpdates} 
                      disabled={isCheckingWinUpdates || isInstallingWinUpdates}
                      style={{ padding: '6px 12px', fontSize: '0.75rem' }}
                    >
                      {isCheckingWinUpdates ? 'Checking...' : 'Check OS Updates'}
                    </button>
                  </div>

                  {isCheckingWinUpdates && (
                    <div style={{ textAlign: 'center', padding: '40px' }}>
                      <div className="pulse-spinner" style={{ margin: '0 auto 16px auto', width: '24px', height: '24px' }}></div>
                      <p style={{ color: 'var(--text-muted)' }}>Querying Windows Update service COM object...</p>
                    </div>
                  )}

                  {!isCheckingWinUpdates && winUpdates.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)', flexGrow: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
                      <i className="fa-solid fa-circle-check" style={{ fontSize: '2.5rem', color: 'var(--success)', marginBottom: '12px' }}></i>
                      <p>OS is fully patched and up to date! Run a check to verify.</p>
                    </div>
                  )}

                  {!isCheckingWinUpdates && winUpdates.length > 0 && (
                    isInstallingWinUpdates ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', margin: '12px 0' }}>
                        {/* Indeterminate pulsing OS progress bar */}
                        <div className="progress-section">
                          <div className="progress-info">
                            <span>OS Update Installer Progress</span>
                            <span style={{ fontWeight: '700', color: 'var(--primary)' }}>Active Session</span>
                          </div>
                          <div className="progress-bar-bg">
                            <div className="progress-bar-fill" style={{ width: '100%', background: 'var(--primary-grad)', animation: 'pulse-glow 1.5s infinite ease-in-out' }}></div>
                          </div>
                        </div>

                        {/* List of active OS updates being processed */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '250px', overflowY: 'auto' }}>
                          {winUpdates.map((update, idx) => (
                            <div 
                              key={idx} 
                              style={{ 
                                display: 'flex', 
                                justifyContent: 'space-between', 
                                alignItems: 'center', 
                                background: 'rgba(255,255,255,0.02)', 
                                border: '1px solid var(--border-color)', 
                                borderRadius: '8px', 
                                padding: '10px 14px' 
                              }}
                            >
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <span style={{ fontWeight: '600', fontSize: '0.85rem', color: 'var(--text-main)' }}>{update.Title}</span>
                                {update.KBArticleIDs && (
                                  <span style={{ fontSize: '0.7rem', color: 'var(--primary)', width: 'fit-content', background: 'rgba(99,102,241,0.1)', padding: '1px 5px', borderRadius: '4px' }}>KB{update.KBArticleIDs}</span>
                                )}
                              </div>
                              <span className="status-pill status-installing" style={{ position: 'static' }}>
                                <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: '4px' }}></i>
                                Installing
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', overflowY: 'auto', maxHeight: '350px', paddingRight: '4px' }}>
                        {winUpdates.map((update, idx) => (
                          <div 
                            key={idx} 
                            style={{ 
                              background: 'rgba(255,255,255,0.02)', 
                              border: '1px solid var(--border-color)', 
                              borderRadius: '8px', 
                              padding: '12px' 
                            }}
                          >
                            <div style={{ fontWeight: '600', fontSize: '0.85rem', color: 'var(--text-main)', marginBottom: '4px' }}>
                              {update.Title}
                            </div>
                            {update.KBArticleIDs && (
                              <span style={{ fontSize: '0.7rem', color: 'var(--primary)', background: 'rgba(99,102,241,0.1)', padding: '2px 6px', borderRadius: '4px' }}>
                                KB{update.KBArticleIDs}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )
                  )}

                  {winUpdates.length > 0 && !isInstallingWinUpdates && (
                    <button 
                      className="btn btn-primary" 
                      onClick={handleInstallWinUpdates} 
                      disabled={isInstallingWinUpdates}
                      style={{ marginTop: 'auto', width: '100%', justifyContent: 'center' }}
                    >
                      {isInstallingWinUpdates ? 'Installing OS patches...' : `Install OS Updates (${winUpdates.length})`}
                    </button>
                  )}
                </div>

                {/* Windows Update Console Logs */}
                {isInstallingWinUpdates && (
                  <div className="settings-card" style={{ height: '200px' }}>
                    <div className="settings-card-title">Windows Update Agent Console</div>
                    <div className="terminal-logs" style={{ flexGrow: 1, height: '100px' }}>
                      {winUpdateLogs.map((log, idx) => (
                        <div key={idx}>{log}</div>
                      ))}
                      <div ref={terminalEndRef}></div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* System Care Tab View */}
          {currentTab === 'system-care' && (
            <div className="updates-grid-layout">
              {/* Left Column: Tech Utilities */}
              <div className="updates-column">
                <div className="settings-card">
                  <div className="settings-card-title">
                    <i className="fa-solid fa-screwdriver-wrench" style={{ marginRight: '8px' }}></i>
                    System Care Utilities
                  </div>
                  
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    {/* Temp Files Cleanup */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.02)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                      <div>
                        <div style={{ fontWeight: '600', fontSize: '0.9rem' }}>Clean Temporary Folders</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Deletes files in Temp & %TEMP%</div>
                      </div>
                      <button className="btn btn-secondary" onClick={() => handleRunCareTask('temp')} disabled={isCareRunning}>Run Cleaner</button>
                    </div>

                    {/* Flush DNS */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.02)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                      <div>
                        <div style={{ fontWeight: '600', fontSize: '0.9rem' }}>Flush DNS resolver Cache</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Cleans and resets DNS records</div>
                      </div>
                      <button className="btn btn-secondary" onClick={() => handleRunCareTask('dns')} disabled={isCareRunning}>Flush Cache</button>
                    </div>

                    {/* Run Disk Cleanup */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.02)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                      <div>
                        <div style={{ fontWeight: '600', fontSize: '0.9rem' }}>Windows Disk Cleanup</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Launches cleanmgr.exe silently</div>
                      </div>
                      <button className="btn btn-secondary" onClick={() => handleRunCareTask('disk')} disabled={isCareRunning}>Run Utility</button>
                    </div>

                    {/* Debloat System */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.02)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                      <div>
                        <div style={{ fontWeight: '600', fontSize: '0.9rem' }}>Uninstall Pre-Installed Bloatware</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Removes default Microsoft AppX packages</div>
                      </div>
                      <button className="btn btn-primary" onClick={() => handleRunCareTask('debloat')} disabled={isCareRunning} style={{ background: 'var(--primary-grad)', border: 'none', color: '#fff', padding: '10px 18px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '0.85rem' }}>Debloat OS</button>
                    </div>
                  </div>
                </div>

                {/* Device & Driver Status Diagnostics Card */}
                <div className="settings-card" style={{ marginTop: '16px' }}>
                  <div className="settings-card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                    <span>
                      <i className="fa-solid fa-microchip" style={{ marginRight: '8px', color: 'var(--primary)' }}></i>
                      Device & Driver Diagnostics
                    </span>
                    <button 
                      className="btn btn-secondary" 
                      onClick={handleScanDevices}
                      disabled={isScanningDevices}
                      style={{ padding: '6px 12px', fontSize: '0.75rem' }}
                    >
                      {isScanningDevices ? 'Scanning...' : 'Scan Hardware'}
                    </button>
                  </div>

                  {isScanningDevices && (
                    <div style={{ textAlign: 'center', padding: '20px' }}>
                      <div className="pulse-spinner" style={{ margin: '0 auto 12px auto', width: '20px', height: '20px' }}></div>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Enumerating all hardware devices via WMI...</span>
                    </div>
                  )}

                  {!isScanningDevices && !deviceData && (
                    <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                      Click "Scan Hardware" to detect all devices, missing drivers, and hardware status.
                    </div>
                  )}

                  {!isScanningDevices && deviceData && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      {/* Summary Dashboard */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                        {[
                          { label: 'Total Devices', value: deviceData.TotalDevices, color: 'var(--primary)', icon: 'fa-solid fa-desktop' },
                          { label: 'Healthy', value: deviceData.HealthyDevices, color: 'var(--success)', icon: 'fa-solid fa-circle-check' },
                          { label: 'Problems', value: deviceData.ErrorDevices?.length || 0, color: 'var(--danger)', icon: 'fa-solid fa-triangle-exclamation' },
                          { label: 'Offline', value: deviceData.OfflineDevices || 0, color: 'var(--text-muted)', icon: 'fa-solid fa-power-off' }
                        ].map((s, i) => (
                          <div key={i} style={{ textAlign: 'center', background: 'rgba(255,255,255,0.02)', padding: '10px 8px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                            <i className={s.icon} style={{ fontSize: '1rem', color: s.color, marginBottom: '4px', display: 'block' }}></i>
                            <div style={{ fontSize: '1.1rem', fontWeight: '700', color: s.color }}>{s.value}</div>
                            <div style={{ fontSize: '0.6rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{s.label}</div>
                          </div>
                        ))}
                      </div>

                      {/* Driver Store */}
                      {deviceData.DriverStoreCount > 0 && (
                        <div style={{ background: 'rgba(255,255,255,0.02)', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--border-color)', fontSize: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span><i className="fa-solid fa-database" style={{ marginRight: '6px', color: 'var(--info)' }}></i>Driver Store</span>
                          <span style={{ color: 'var(--text-muted)' }}>{deviceData.DriverStoreCount} packages installed</span>
                        </div>
                      )}

                      {/* Class Summary */}
                      {deviceData.ClassSummary?.length > 0 && (
                        <div>
                          <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--primary)', fontWeight: '700', marginBottom: '6px' }}>
                            Device Classes
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', maxHeight: '120px', overflowY: 'auto' }}>
                            {deviceData.ClassSummary.map((cls, i) => (
                              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 8px', borderRadius: '4px', background: 'rgba(255,255,255,0.01)', border: '1px solid var(--border-color)', fontSize: '0.75rem' }}>
                                <span style={{ fontWeight: '500' }}>{cls.ClassName}</span>
                                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                  {cls.ErrorCount > 0 && (
                                    <span style={{ color: 'var(--danger)', fontSize: '0.65rem', fontWeight: '600' }}>{cls.ErrorCount} issues</span>
                                  )}
                                  <span style={{ color: 'var(--text-muted)' }}>{cls.Count}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Problem/Error Devices */}
                      {deviceData.ErrorDevices?.length > 0 && (
                        <div>
                          <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--danger)', fontWeight: '700', marginBottom: '6px' }}>
                            <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: '4px' }}></i>
                            Problem Devices ({deviceData.ErrorDevices.length})
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '180px', overflowY: 'auto' }}>
                            {deviceData.ErrorDevices.map((d, idx) => (
                              <div key={idx} style={{ display: 'flex', flexDirection: 'column', background: 'rgba(239,68,68,0.03)', padding: '6px 10px', borderRadius: '6px', border: '1px solid rgba(239,68,68,0.15)', fontSize: '0.75rem', gap: '3px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <span style={{ fontWeight: '600', color: '#ef4444', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.Name}</span>
                                  <span style={{ padding: '1px 6px', fontSize: '0.6rem', borderRadius: '3px', background: 'rgba(239,68,68,0.15)', color: '#ef4444', fontWeight: '600', flexShrink: 0 }}>{d.ProblemText}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)', fontSize: '0.65rem' }}>
                                  <span>{d.Class} &middot; {d.HardwareID?.substring(0, 40)}</span>
                                  <button 
                                    onClick={() => handleInstallDriver(d.Name)}
                                    disabled={isCareRunning}
                                    style={{ padding: '2px 6px', fontSize: '0.6rem', background: 'var(--primary-grad)', border: 'none', borderRadius: '3px', cursor: 'pointer', color: '#fff', fontWeight: '600', flexShrink: 0 }}
                                  >
                                    Search Driver
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {deviceData.ErrorDevices?.length === 0 && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', background: 'rgba(34,197,94,0.05)', borderRadius: '6px', border: '1px solid rgba(34,197,94,0.15)', fontSize: '0.8rem', color: 'var(--success)' }}>
                          <i className="fa-solid fa-circle-check"></i>
                          All drivers functioning correctly. No issues detected.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="updates-column">
                <div className="settings-card" style={{ flexGrow: 1, display: 'flex', flexDirection: 'column' }}>
                  <div className="settings-card-title">
                    <i className="fa-solid fa-terminal" style={{ marginRight: '8px' }}></i>
                    Care Execution Console
                  </div>
                  
                  {activeCareTask ? (
                    <div className="terminal-logs" style={{ flexGrow: 1 }}>
                      {careLogs.map((log, idx) => (
                        <div key={idx}>{log}</div>
                      ))}
                      <div ref={terminalEndRef}></div>
                    </div>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)', flexGrow: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
                      <i className="fa-solid fa-circle-play" style={{ fontSize: '3rem', color: 'var(--border-glow)', marginBottom: '16px' }}></i>
                      <p>Select a maintenance task on the left to execute.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* System Info Tab View */}
          {currentTab === 'system-info' && (
            <div className="updates-grid-layout">
              {/* Left Column: System + Hardware */}
              <div className="updates-column">
                {isSystemInfoLoading ? (
                  <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
                    <div className="pulse-spinner" style={{ margin: '0 auto 16px auto' }}></div>
                    <p>Gathering system information...</p>
                  </div>
                ) : systemInfo ? (
                  <>
                    {/* Windows */}
                    <div className="settings-card">
                      <div className="settings-card-title">
                        <i className="fa-brands fa-windows" style={{ marginRight: '8px', color: '#00a4ef' }}></i>
                        Windows
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        {[
                          ['Edition', systemInfo.Windows?.Caption],
                          ['Version', systemInfo.Windows?.Version],
                          ['Build', systemInfo.Windows?.BuildNumber],
                          ['Architecture', systemInfo.Windows?.OSArchitecture],
                          ['Install Date', systemInfo.Windows?.InstallDate?.split('T')[0]],
                          ['Last Boot', systemInfo.Windows?.LastBootTime?.split('T')[0]]
                        ].filter(([,v]) => v).map(([k, v]) => (
                          <div key={k} style={{ background: 'rgba(255,255,255,0.02)', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
                            <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-muted)', marginBottom: '2px' }}>{k}</div>
                            <div style={{ fontSize: '0.8rem', fontWeight: '600' }}>{v}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* CPU */}
                    {systemInfo.CPU?.map((cpu, i) => (
                      <div className="settings-card" key={`cpu-${i}`}>
                        <div className="settings-card-title">
                          <i className="fa-solid fa-microchip" style={{ marginRight: '8px', color: 'var(--primary)' }}></i>
                          CPU
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                          {[
                            ['Model', cpu.Name],
                            ['Manufacturer', cpu.Manufacturer],
                            ['Cores', cpu.Cores],
                            ['Threads', cpu.LogicalProcessors],
                            ['Base Clock', cpu.CurrentClockSpeed],
                            ['Max Clock', cpu.MaxClockSpeed],
                            ['L2 Cache', cpu.L2CacheSize],
                            ['L3 Cache', cpu.L3CacheSize]
                          ].filter(([,v]) => v).map(([k, v]) => (
                            <div key={k} style={{ background: 'rgba(255,255,255,0.02)', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
                              <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-muted)', marginBottom: '2px' }}>{k}</div>
                              <div style={{ fontSize: '0.8rem', fontWeight: '600' }}>{v}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}

                    {/* GPU */}
                    {systemInfo.GPU?.map((gpu, i) => (
                      <div className="settings-card" key={`gpu-${i}`}>
                        <div className="settings-card-title">
                          <i className="fa-solid fa-tv" style={{ marginRight: '8px', color: 'var(--success)' }}></i>
                          GPU {systemInfo.GPU.length > 1 ? `#${i + 1}` : ''}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                          {[
                            ['Model', gpu.Name],
                            ['Manufacturer', gpu.Manufacturer],
                            ['VRAM', gpu.VRAM],
                            ['Driver', gpu.DriverVersion],
                            ['Status', gpu.Status]
                          ].filter(([,v]) => v).map(([k, v]) => (
                            <div key={k} style={{ background: 'rgba(255,255,255,0.02)', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
                              <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-muted)', marginBottom: '2px' }}>{k}</div>
                              <div style={{ fontSize: '0.8rem', fontWeight: '600' }}>{v}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}

                    {/* Motherboard + BIOS */}
                    <div className="settings-card">
                      <div className="settings-card-title">
                        <i className="fa-solid fa-circuit-board" style={{ marginRight: '8px', color: '#f59e0b' }}></i>
                        Motherboard & BIOS
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        {[
                          ['Board Mfr', systemInfo.Motherboard?.Manufacturer],
                          ['Board Model', systemInfo.Motherboard?.Product],
                          ['BIOS Mfr', systemInfo.BIOS?.Manufacturer],
                          ['BIOS Version', systemInfo.BIOS?.Version],
                          ['System Mfr', systemInfo.System?.Manufacturer],
                          ['System Model', systemInfo.System?.Model]
                        ].filter(([,v]) => v).map(([k, v]) => (
                          <div key={k} style={{ background: 'rgba(255,255,255,0.02)', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
                            <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-muted)', marginBottom: '2px' }}>{k}</div>
                            <div style={{ fontSize: '0.8rem', fontWeight: '600' }}>{v}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    Click the "System Info" tab to load system details.
                  </div>
                )}
              </div>

              {/* Right Column: RAM, Disks, Startup, Services */}
              <div className="updates-column">
                {isSystemInfoLoading ? null : systemInfo ? (
                  <>
                    {/* RAM */}
                    <div className="settings-card">
                      <div className="settings-card-title">
                        <i className="fa-solid fa-memory" style={{ marginRight: '8px', color: '#8b5cf6' }}></i>
                        Memory
                      </div>
                      <div style={{ marginBottom: '12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: '4px' }}>
                          <span>{systemInfo.RAM?.UsedGB} GB used</span>
                          <span style={{ color: 'var(--text-muted)' }}>{systemInfo.RAM?.TotalGB} GB total</span>
                        </div>
                        <div style={{ height: '8px', background: 'rgba(255,255,255,0.05)', borderRadius: '4px', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${systemInfo.RAM?.TotalGB > 0 ? (systemInfo.RAM?.UsedGB / systemInfo.RAM?.TotalGB * 100) : 0}%`, background: 'linear-gradient(90deg, #8b5cf6, #6d28d9)', borderRadius: '4px', transition: 'width 0.5s ease' }}></div>
                        </div>
                      </div>
                      {systemInfo.RAM?.Slots?.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '120px', overflowY: 'auto' }}>
                          {systemInfo.RAM.Slots.map((slot, i) => (
                            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', background: 'rgba(255,255,255,0.01)', padding: '6px 10px', borderRadius: '4px', border: '1px solid var(--border-color)', fontSize: '0.75rem' }}>
                              <span>{slot.Capacity} @ {slot.Speed}</span>
                              <span style={{ color: 'var(--text-muted)' }}>{slot.Manufacturer}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Disks */}
                    <div className="settings-card">
                      <div className="settings-card-title">
                        <i className="fa-solid fa-hard-drive" style={{ marginRight: '8px', color: 'var(--info)' }}></i>
                        Storage
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        {systemInfo.Disks?.map((disk, i) => (
                          <div key={i}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: '4px' }}>
                              <span style={{ fontWeight: '600' }}>{disk.DeviceID} {disk.VolumeName}</span>
                              <span style={{ color: 'var(--text-muted)' }}>{disk.UsedGB} / {disk.TotalGB} GB ({disk.PercentUsed}%)</span>
                            </div>
                            <div style={{ height: '6px', background: 'rgba(255,255,255,0.05)', borderRadius: '3px', overflow: 'hidden' }}>
                              <div style={{ height: '100%', width: `${disk.PercentUsed}%`, background: disk.PercentUsed > 90 ? 'var(--danger)' : disk.PercentUsed > 70 ? 'var(--warning)' : 'var(--info)', borderRadius: '3px', transition: 'width 0.5s ease' }}></div>
                            </div>
                            <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                              Free: {disk.FreeGB} GB &middot; {disk.FileSystem}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Startup Programs */}
                    <div className="settings-card">
                      <div className="settings-card-title">
                        <i className="fa-solid fa-rocket" style={{ marginRight: '8px', color: 'var(--warning)' }}></i>
                        Startup Programs ({startupPrograms.length})
                      </div>
                      {startupPrograms.length === 0 ? (
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center', padding: '12px' }}>No startup programs found</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '200px', overflowY: 'auto' }}>
                          {startupPrograms.map((p, i) => (
                            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', background: 'rgba(255,255,255,0.01)', padding: '6px 10px', borderRadius: '4px', border: '1px solid var(--border-color)', fontSize: '0.75rem' }}>
                              <span style={{ fontWeight: '600' }}>{p.Name}</span>
                              <span style={{ color: 'var(--text-muted)', maxWidth: '40%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.Location}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Running Services */}
                    <div className="settings-card">
                      <div className="settings-card-title">
                        <i className="fa-solid fa-gears" style={{ marginRight: '8px', color: 'var(--text-muted)' }}></i>
                        Running Services ({runningServices.length})
                      </div>
                      {runningServices.length === 0 ? (
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center', padding: '12px' }}>No running services found</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', maxHeight: '250px', overflowY: 'auto' }}>
                          {runningServices.map((s, i) => (
                            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.01)', padding: '5px 10px', borderRadius: '4px', border: '1px solid var(--border-color)', fontSize: '0.7rem' }}>
                              <span style={{ fontWeight: '500' }}>{s.Name}</span>
                              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                <span style={{ color: s.Status === 'Running' ? 'var(--success)' : 'var(--text-muted)' }}>{s.Status}</span>
                                <span style={{ color: 'var(--text-muted)' }}>{s.StartType}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          )}

          {/* Settings Tab View */}
          {currentTab === 'settings' && (
            <div className="settings-grid">
              <div className="settings-card">
                <div className="settings-card-title">
                  <i className="fa-solid fa-sliders"></i>
                  Installer Rules
                </div>

                <div className="setting-option">
                  <div className="setting-details">
                    <span className="setting-name">Skip Already Installed</span>
                    <span className="setting-desc">Check local registry before starting install</span>
                  </div>
                  <label className="switch">
                    <input 
                      type="checkbox" 
                      checked={settings.skipInstalled}
                      onChange={(e) => updateSetting('skipInstalled', e.target.checked)}
                    />
                    <span className="slider"></span>
                  </label>
                </div>

                <div className="setting-option">
                  <div className="setting-details">
                    <span className="setting-name">Install Latest Versions</span>
                    <span className="setting-desc">Always grab the newest available metadata</span>
                  </div>
                  <label className="switch">
                    <input 
                      type="checkbox" 
                      checked={settings.installLatest}
                      onChange={(e) => updateSetting('installLatest', e.target.checked)}
                    />
                    <span className="slider"></span>
                  </label>
                </div>

                <div className="setting-option">
                  <div className="setting-details">
                    <span className="setting-name">Create Setup Log</span>
                    <span className="setting-desc">Save output to Logs/ folder</span>
                  </div>
                  <label className="switch">
                    <input 
                      type="checkbox" 
                      checked={settings.createLog}
                      onChange={(e) => updateSetting('createLog', e.target.checked)}
                    />
                    <span className="slider"></span>
                  </label>
                </div>
              </div>

              <div className="settings-card">
                <div className="settings-card-title">
                  <i className="fa-solid fa-database"></i>
                  Metadata Sources
                </div>

                <div className="setting-option" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}>
                  <div className="setting-details">
                    <span className="setting-name">Installation Source Mode</span>
                    <span className="setting-desc">Pick preferred repository manager</span>
                  </div>
                  <select 
                    className="select-input"
                    value={settings.installSource}
                    onChange={(e) => updateSetting('installSource', e.target.value)}
                  >
                    <option value="winget">Winget Command Line (Recommended)</option>
                    <option value="choco">Chocolatey Repository</option>
                    <option value="local">Local Installer Directory</option>
                  </select>
                </div>

                {settings.installSource === 'local' && (
                  <div className="setting-option" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}>
                    <div className="setting-details">
                      <span className="setting-name">Installer Folder Path</span>
                      <span className="setting-desc">Directory containing .exe or .msi offline installers</span>
                    </div>
                    <div className="folder-browse-row">
                      <input 
                        type="text" 
                        className="text-input" 
                        placeholder="C:\Users\Downloads\Installers"
                        value={settings.localFolderPath}
                        onChange={(e) => handleBrowseFolder(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                {/* Concurrency Limit Selector */}
                <div className="setting-option" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px', marginTop: '12px' }}>
                  <div className="setting-details">
                    <span className="setting-name">Installer Concurrency Limit</span>
                    <span className="setting-desc">Parallel setup operations (Select 1 for maximum safety/avoiding locks)</span>
                  </div>
                  <select 
                    className="select-input"
                    value={settings.concurrencyLimit || 1}
                    onChange={(e) => updateSetting('concurrencyLimit', parseInt(e.target.value))}
                  >
                    <option value="1">1 - Sequential Mode (Safest / Recommended)</option>
                    <option value="2">2 - Balanced Mode (2 Parallel Tasks)</option>
                    <option value="3">3 - Performance Mode (3 Parallel Tasks)</option>
                  </select>
                </div>

                <div className="setting-option" style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border-color)' }}>
                  <button className="btn btn-secondary" onClick={handleOpenLog}>
                    <i className="fa-solid fa-folder-open"></i>
                    Open Log Folder
                  </button>
                </div>
              </div>

              {/* Chocolatey detailed install logs in settings */}
              {chocoInstallLog && (
                <div className="settings-card" style={{ gridColumn: 'span 2' }}>
                  <div className="settings-card-title" style={{ color: 'var(--primary)' }}>
                    <i className="fa-solid fa-mug-hot"></i>
                    Chocolatey Setup Logs
                  </div>
                  <div className="terminal-logs" style={{ height: '180px' }}>
                    {chocoInstallLog}
                    <div ref={terminalEndRef}></div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Installation Dialog Modal */}
      <div className={`overlay-screen ${isInstalling ? 'active' : ''}`}>
        <div className="installer-dialog">
          <div className="installer-header">
            <div className="installer-title">
              {installComplete ? 'Installation Complete' : 'Installing Software...'}
            </div>
            {installComplete && (
              <button className="btn btn-secondary" onClick={() => setIsInstalling(false)}>
                Close
              </button>
            )}
          </div>

          <div className="progress-section">
            <div className="progress-info">
              <span>Overall Progress</span>
              <span>{overallProgress}%</span>
            </div>
            <div className="progress-bar-bg">
              <div className="progress-bar-fill" style={{ width: `${overallProgress}%` }}></div>
            </div>
          </div>

          {/* Running list of packages installing */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '120px', overflowY: 'auto' }}>
            {Object.keys(appProgresses).map(id => {
              const appObj = apps.find(a => a.id === id) || localInstallers.find(a => a.id === id);
              const info = appProgresses[id];
              if (!appObj) return null;
              
              return (
                <div key={id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', padding: '4px 8px', background: 'rgba(255,255,255,0.02)', borderRadius: '4px' }}>
                  <span>{appObj.name}</span>
                  <span className={`status-pill status-${info.status}`} style={{ position: 'static' }}>
                    {info.status === 'installing' && <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: '4px' }}></i>}
                    {info.status}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Terminal Console Logs */}
          <div className="terminal-logs">
            {terminalLogs.map((log, index) => {
              const isError = log.includes('ERROR:') || log.toLowerCase().includes('fail');
              const isSystem = log.includes('---') || log.includes('Ready') || log.includes('successfully');
              
              return (
                <div 
                  key={index} 
                  className={isError ? 'terminal-line-err' : isSystem ? 'terminal-line-sys' : ''}
                >
                  {log}
                </div>
              );
            })}
            <div ref={terminalEndRef}></div>
          </div>

          {/* Summarized View */}
          {installComplete && (
            <div className="installer-summary">
              <div className="summary-stat">
                <div className="summary-num success">{installSummary.succeeded}</div>
                <div className="summary-label">Installed</div>
              </div>
              <div className="summary-stat">
                <div className="summary-num failed">{installSummary.failed}</div>
                <div className="summary-label">Failed</div>
              </div>
              <div className="summary-stat">
                <div className="summary-num skipped">{installSummary.skipped}</div>
                <div className="summary-label">Skipped</div>
              </div>
              <div className="summary-stat">
                <div className="summary-num">{installSummary.timeTaken}</div>
                <div className="summary-label">Time Taken</div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Custom Preset Save Dialog Modal */}
      {showSavePresetModal && (
        <div className="modal-overlay">
          <div className="modal-card">
            <h3 style={{ fontFamily: 'var(--font-display)', fontWeight: '700' }}>Save Custom Preset</h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              This will save the currently selected {selectedAppIds.size} applications as a custom profile.
            </p>
            <input 
              type="text" 
              className="text-input" 
              placeholder="Preset name (e.g. Standard PC)"
              value={presetNameInput}
              onChange={(e) => setPresetNameInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSavePreset()}
              autoFocus
            />
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '10px' }}>
              <button className="btn btn-secondary" onClick={() => { setShowSavePresetModal(false); setPresetNameInput(''); }}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={handleSavePreset} disabled={!presetNameInput.trim()}>
                Save Preset
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Package slide-out Details Inspector Drawer */}
      <div className={`details-drawer ${inspectorApp ? 'active' : ''}`}>
        <div className="drawer-header">
          <div className="drawer-title">Package Info</div>
          <button className="drawer-close" onClick={() => setInspectorApp(null)}>
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>
        
        {inspectorApp && (
          <div className="drawer-content">
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '10px' }}>
              <div className="app-card-icon" style={{ width: '56px', height: '56px', fontSize: '1.8rem', background: 'rgba(255,255,255,0.02)' }}>
                {inspectorApp.icon && inspectorApp.icon.startsWith('http') ? (
                  <img src={inspectorApp.icon} alt={inspectorApp.name} style={{ width: '36px', height: '36px', borderRadius: '6px' }} onError={(e) => { e.target.style.display = 'none'; e.target.nextSibling.style.display = 'flex'; }} />
                ) : null}
                <i className={APP_ICONS[inspectorApp.id] || 'fa-solid fa-box'} style={inspectorApp.icon && inspectorApp.icon.startsWith('http') ? { display: 'none' } : {}}></i>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <h4 style={{ fontFamily: 'var(--font-display)', fontWeight: '700', fontSize: '1.1rem' }}>{inspectorApp.name}</h4>
                <span className="status-pill status-waiting" style={{ position: 'static', alignSelf: 'flex-start' }}>
                  {inspectorApp.winget ? 'winget' : 'choco'}
                </span>
              </div>
            </div>

            {isFetchingDetails ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexGrow: 1 }}>
                <div className="pulse-spinner" style={{ width: '32px', height: '32px', marginBottom: '12px' }}></div>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Querying repository details...</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', overflowY: 'auto' }}>
                {inspectorDetails?.publisher && (
                  <div className="drawer-item">
                    <span className="drawer-label">Publisher</span>
                    <span className="drawer-value">{inspectorDetails.publisher}</span>
                  </div>
                )}

                {inspectorDetails?.version && (
                  <div className="drawer-item">
                    <span className="drawer-label">Version</span>
                    <span className="drawer-value">{inspectorDetails.version}</span>
                  </div>
                )}

                {inspectorDetails?.license && (
                  <div className="drawer-item">
                    <span className="drawer-label">License</span>
                    <span className="drawer-value">{inspectorDetails.license}</span>
                  </div>
                )}

                {inspectorDetails?.installerType && (
                  <div className="drawer-item">
                    <span className="drawer-label">Installer Type</span>
                    <span className="drawer-value">{inspectorDetails.installerType}</span>
                  </div>
                )}

                {inspectorDetails?.homepage && (
                  <div className="drawer-item">
                    <span className="drawer-label">Project URL</span>
                    <span className="drawer-value">
                      <a href="#" onClick={(e) => {
                        e.preventDefault();
                        if (window.api) window.api.invoke('open-external-url', inspectorDetails.homepage);
                      }}>
                        {inspectorDetails.homepage}
                      </a>
                    </span>
                  </div>
                )}

                <div className="drawer-item" style={{ border: 'none' }}>
                  <span className="drawer-label">Description</span>
                  <span className="drawer-value" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    {inspectorDetails?.description || inspectorApp.description || 'No description provided.'}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}


