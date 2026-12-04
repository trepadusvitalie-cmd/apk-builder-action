// Ironfall 2200 - desktop shell. The game itself is the same HTML/JS as the Android app.
const { app, BrowserWindow, ipcMain, screen, Menu } = require('electron');
const path = require('path'), fs = require('fs');

const CFG = () => path.join(app.getPath('userData'), 'display.json');
function loadCfg() { try { return JSON.parse(fs.readFileSync(CFG(), 'utf8')); } catch (e) { return { fullscreen: true, res: '' }; } }
function saveCfg(c) { try { fs.writeFileSync(CFG(), JSON.stringify(c)); } catch (e) {} }
let cfg, win;

function windowSize() {
  const wa = screen.getPrimaryDisplay().workAreaSize;
  let [w, h] = (cfg.res || '').split('x').map(Number);
  if (!w || !h) { w = Math.round(wa.width * 0.85); h = Math.round(wa.height * 0.85); }
  return { w: Math.min(w, wa.width), h: Math.min(h, wa.height) };
}
function applyDisplay() {
  if (!win) return;
  win.setFullScreen(!!cfg.fullscreen);
  if (!cfg.fullscreen) { const s = windowSize(); win.setContentSize(s.w, s.h); win.center(); }
}

app.whenReady().then(() => {
  cfg = loadCfg(); Menu.setApplicationMenu(null);
  const s = windowSize();
  win = new BrowserWindow({
    width: s.w, height: s.h, useContentSize: true, fullscreen: !!cfg.fullscreen, backgroundColor: '#14181c',
    title: 'Ironfall 2200', icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.webContents.on('before-input-event', (e, inp) => {
    if (inp.type === 'keyDown' && (inp.key === 'F11' || (inp.alt && inp.key === 'Enter'))) { cfg.fullscreen = !win.isFullScreen(); saveCfg(cfg); applyDisplay(); win.webContents.send('display', cfg); e.preventDefault(); }
  });
  win.on('blur', () => win.webContents.executeJavaScript('window.onAppPause && window.onAppPause()').catch(() => {}));
  win.on('focus', () => win.webContents.executeJavaScript('window.onAppResume && window.onAppResume()').catch(() => {}));
});
ipcMain.handle('getDisplay', () => {
  const d = screen.getPrimaryDisplay(); return { cfg, screen: { w: Math.round(d.size.width * d.scaleFactor), h: Math.round(d.size.height * d.scaleFactor) } };
});
ipcMain.handle('setDisplay', (e, c) => { cfg = { fullscreen: !!c.fullscreen, res: String(c.res || '') }; saveCfg(cfg); applyDisplay(); return cfg; });
ipcMain.on('quit', () => app.quit());
app.on('window-all-closed', () => app.quit());
