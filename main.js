const { app, BrowserWindow, Menu, Tray, screen, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let tray = null;
// 标记：是否已首次加载URL（避免重复加载）
let isUrlLoaded = false;

// 单实例锁
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) app.exit(0);

// 监听第二个实例：仅唤醒窗口，不刷新URL
app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.setAlwaysOnTop(true);
    setTimeout(() => mainWindow.setAlwaysOnTop(false), 1000);
  }
});

// 获取安装目录下的config.json路径
function getConfigPath() {
  const exePath = app.getPath('exe');
  const appDir = path.dirname(exePath);
  return path.join(appDir, 'config.json');
}

// 读取完整配置（含URL+窗口大小）
function getFullConfig() {
  const defaultConfig = {
    appUrl: 'http://192.168.91.6:5000',
    windowWidth: Math.floor(screen.getPrimaryDisplay().workAreaSize.width * 0.8),
    windowHeight: Math.floor(screen.getPrimaryDisplay().workAreaSize.height * 0.8)
  };

  try {
    const configPath = getConfigPath();
    const configContent = fs.readFileSync(configPath, 'utf8');
    const userConfig = JSON.parse(configContent);
    const finalConfig = { ...defaultConfig };

    if (userConfig.appUrl && typeof userConfig.appUrl === 'string') {
      finalConfig.appUrl = userConfig.appUrl;
    }
    if (userConfig.windowWidth && !isNaN(userConfig.windowWidth) && userConfig.windowWidth >= 300) {
      finalConfig.windowWidth = Math.floor(userConfig.windowWidth);
    }
    if (userConfig.windowHeight && !isNaN(userConfig.windowHeight) && userConfig.windowHeight >= 400) {
      finalConfig.windowHeight = Math.floor(userConfig.windowHeight);
    }

    return finalConfig;
  } catch (err) {
    return defaultConfig;
  }
}

// 仅首次加载URL（不重复加载）
function loadUrlFirstTime() {
  if (mainWindow && !isUrlLoaded) {
    const { appUrl } = getFullConfig();
    mainWindow.loadURL(appUrl).catch(() => {
      mainWindow.loadURL(`data:text/html,<h1>加载失败</h1><p>配置URL：${appUrl}</p><p>请检查服务或config.json</p>`);
    });
    isUrlLoaded = true; // 标记为已加载，后续不再执行
  }
}

// 应用就绪初始化
app.on('ready', () => {
  Menu.setApplicationMenu(null);
  createMainWindow();
  if (mainWindow) {
    createAppTray();
    registerShortcut();
  }
});

// 创建主窗口（仅首次加载URL）
function createMainWindow() {
  const { windowWidth, windowHeight } = getFullConfig();

  mainWindow = new BrowserWindow({
    width: windowWidth,
    height: windowHeight,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    },
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    menuBarVisible: false,
    show: false
  });

  mainWindow.on('ready-to-show', () => {
    mainWindow.show();
  });

  // 仅首次加载URL
  loadUrlFirstTime();

  // 关闭按钮最小化到托盘
  mainWindow.on('close', (e) => {
    if (!app.isQuiting) {
      e.preventDefault();
      mainWindow.hide();
      return false;
    }
    mainWindow = null;
  });
}

// 创建托盘（唤醒时仅显示窗口，不刷新URL）
function createAppTray() {
  tray = new Tray(path.join(__dirname, 'icon.png'));
  const trayMenu = Menu.buildFromTemplate([
    { label: '显示主界面', click: () => {
        // 仅显示+聚焦，不加载URL
        mainWindow.show();
        mainWindow.focus();
      }
    },
    { type: 'separator' },
    { label: '退出程序', click: () => {
        app.isQuiting = true;
        mainWindow.close();
        app.quit();
      }
    }
  ]);
  tray.setToolTip('本地Web桌面版（快捷键：Ctrl+Alt+D）');
  tray.setContextMenu(trayMenu);
  tray.on('click', () => {
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      // 仅显示+聚焦，不加载URL
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// 注册快捷键（唤醒时仅显示窗口，不刷新URL）
function registerShortcut() {
  globalShortcut.register('Ctrl+Alt+D', () => {
    if (mainWindow) {
      // 仅显示+聚焦，不加载URL
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// 应用生命周期（唤醒时仅显示窗口）
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createMainWindow();
  } else {
    // 仅显示，不加载URL
    mainWindow.show();
  }
});

app.on('window-all-closed', (e) => {
  if (process.platform !== 'darwin') e.preventDefault();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (tray) tray.destroy();
});

process.on('uncaughtException', () => app.exit(1));