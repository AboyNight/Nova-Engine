const { app, BrowserWindow, ipcMain, dialog, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const DIST = path.join(__dirname, '..', 'dist');

/* Les scripts ES modules sont bloqués en file:// (CORS) : on sert dist/ via
   un protocole interne nova-app:// pour que l'interface se charge toujours. */
protocol.registerSchemesAsPrivileged([
  { scheme: 'nova-app', privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

function serveDist(request) {
  const url = new URL(request.url);
  let p = decodeURIComponent(url.pathname);
  if (p === '/' || p === '') p = '/index.html';
  const file = path.normalize(path.join(DIST, p));
  if (!file.startsWith(DIST)) return new Response('Interdit', { status: 403 });
  if (fs.existsSync(file) && fs.statSync(file).isFile()) {
    return net.fetch(pathToFileURL(file).toString());
  }
  return net.fetch(pathToFileURL(path.join(DIST, 'index.html')).toString());
}

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#14161a',
    icon: path.join(__dirname, '..', 'resources', 'icon.png'),
    title: 'NOVA 3D',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });

  const devUrl = process.env.NOVA_DEV_URL;
  if (devUrl) {
    win.loadURL(devUrl);
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadURL('nova-app://local/index.html');
  }

  win.webContents.on('did-fail-load', (_e, code, desc) => {
    console.error('Échec du chargement de l\'interface :', code, desc);
  });
  win.webContents.on('preload-error', (_e, p, err) => {
    console.error('Erreur de preload :', p, err);
  });

  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  protocol.handle('nova-app', serveDist);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/* ---------- IPC : fichiers ---------- */

ipcMain.handle('nova:is-desktop', () => true);

ipcMain.handle('nova:save-file', async (_e, { title, defaultName, filters, data, dataIsBinary }) => {
  const res = await dialog.showSaveDialog(win, {
    title: title || 'Enregistrer',
    defaultPath: defaultName,
    filters: filters || [{ name: 'Projet NOVA 3D', extensions: ['nova'] }]
  });
  if (res.canceled || !res.filePath) return { ok: false, canceled: true };
  try {
    if (dataIsBinary || data instanceof Uint8Array || data instanceof ArrayBuffer) {
      fs.writeFileSync(res.filePath, Buffer.from(data instanceof ArrayBuffer ? new Uint8Array(data) : data));
    } else {
      fs.writeFileSync(res.filePath, data);
    }
    return { ok: true, path: res.filePath };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
});

ipcMain.handle('nova:open-file', async (_e, { title, filters, asBase64 }) => {
  const res = await dialog.showOpenDialog(win, {
    title: title || 'Ouvrir',
    properties: ['openFile'],
    filters: filters || [{ name: 'Projet NOVA 3D', extensions: ['nova'] }]
  });
  if (res.canceled || res.filePaths.length === 0) return { ok: false, canceled: true };
  const p = res.filePaths[0];
  try {
    if (asBase64) {
      const buf = fs.readFileSync(p);
      return { ok: true, path: p, name: path.basename(p), base64: buf.toString('base64') };
    }
    return { ok: true, path: p, name: path.basename(p), content: fs.readFileSync(p, 'utf8') };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
});

ipcMain.handle('nova:read-text', async (_e, filePath) => {
  try {
    return { ok: true, content: fs.readFileSync(filePath, 'utf8') };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
});

/* ---------- IPC : sauvegarde automatique ---------- */

function autosaveFile() {
  return path.join(app.getPath('userData'), 'autosave.nova');
}

ipcMain.handle('nova:autosave-write', async (_e, data) => {
  try {
    fs.writeFileSync(autosaveFile(), data);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
});

ipcMain.handle('nova:autosave-read', async () => {
  try {
    const p = autosaveFile();
    if (!fs.existsSync(p)) return { ok: true, exists: false };
    const stat = fs.statSync(p);
    return { ok: true, exists: true, path: p, mtime: stat.mtimeMs, content: fs.readFileSync(p, 'utf8') };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
});

ipcMain.handle('nova:autosave-clear', async () => {
  try {
    const p = autosaveFile();
    if (fs.existsSync(p)) fs.unlinkSync(p);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
});

ipcMain.handle('nova:set-title', (_e, t) => {
  if (win) win.setTitle(t);
});
