import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { prepareDatabase, SCHEMA_VERSION } from './db/migrations';
import { createRepository, Repository, UserError } from './db/repository';
import { autoBackup, createBackup, listBackups, replaceDatabaseFile, timestamp, validateBackupFile } from './db/backup';
import { reportCsv, reportHtml } from '../shared/report';
import { localDate } from '../shared/format';
import type { ReportRequest } from '../shared/types';
import { checkForUpdates, getUpdateStatus, initUpdater, installUpdate } from './updater';
import { createConvRepository, ConvRepository } from './convenios/repository';
import { registerConvIpc } from './convenios/ipc';
import { createRegistry } from './convenios/providers/registry';
import { initCredentials } from './convenios/credentials';
import { AppearanceError, applyToWindow, getAppearance, importWallpaper, initAppearance, removeWallpaper, setAppearance, windowBackground } from './appearance';

// Datas, números e diálogos sempre em português; sem atualizações de componentes do Chromium (app 100% offline).
app.commandLine.appendSwitch('lang', 'pt-BR');
app.commandLine.appendSwitch('disable-component-update');

// O banco fica em %APPDATA%\\fechamento-vendas-local (nome do pacote). Não altere o "name" do package.json,
// senão instalações existentes deixariam de encontrar os dados.
const DB_FILE = 'fechamento-vendas.sqlite';
let db: Database.Database;
let repo: Repository;
let convRepo: ConvRepository;
let win: BrowserWindow | null = null;
let lastAutoBackup: string | null = null;

const dataDir = () => app.getPath('userData');
const dbPath = () => path.join(dataDir(), DB_FILE);
const backupDir = () => path.join(dataDir(), 'backups');

function openDb() {
  fs.mkdirSync(dataDir(), { recursive: true });
  db = new Database(dbPath());
  prepareDatabase(db);
  repo = createRepository(db);
  convRepo = createConvRepository(db);
}

/** Registra um handler IPC convertendo erros em mensagens limpas para a interface. */
function handle(channel: string, fn: (...args: any[]) => unknown) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof UserError || err instanceof AppearanceError) throw new Error(`[user]${err.message}`);
      console.error(`[ipc:${channel}]`, err);
      throw new Error('[user]Ocorreu um erro inesperado. Seus dados não foram alterados. Detalhe: ' + (err as Error).message);
    }
  });
}

async function restoreAndRelaunch(file: string): Promise<boolean> {
  const info = validateBackupFile(file);
  const { response } = await dialog.showMessageBox(win!, {
    type: 'warning',
    buttons: ['Cancelar', 'Restaurar'],
    defaultId: 0,
    cancelId: 0,
    title: 'Restaurar backup',
    message: 'Substituir os dados atuais por este backup?',
    detail: `O backup contém ${info.sales} lançamento(s).\nUma cópia de segurança dos dados atuais será salva antes, na pasta de backups.\nO aplicativo será reiniciado.`,
  });
  if (response !== 1) return false;
  await createBackup(db, path.join(backupDir(), `antes-restauracao-${timestamp()}.sqlite`));
  db.close();
  try {
    replaceDatabaseFile(file, dbPath());
  } catch (e) {
    openDb(); // mantém o app utilizável se algo falhar
    throw e;
  }
  app.relaunch();
  app.exit(0);
  return true;
}

async function renderPdf(html: string): Promise<Buffer> {
  const pdfWin = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
  try {
    await pdfWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    return await pdfWin.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'custom', top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 } });
  } finally {
    pdfWin.destroy();
  }
}

let logoCache: string | undefined;
/** Logo da loja embutido no PDF (o PDF é gerado a partir de HTML sem acesso a arquivos). */
function logoDataUrl(): string | undefined {
  if (logoCache === undefined) {
    try { logoCache = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '../../build/logo.png')).toString('base64'); }
    catch { logoCache = ''; }
  }
  return logoCache || undefined;
}

const reportFileName = (r: { start: string; end: string }, ext: string) =>
  `fechamento-${r.start === r.end ? r.start : `${r.start}_a_${r.end}`}.${ext}`;

function registerIpc() {
  handle('dashboard', () => repo.dashboard());
  handle('lookups', () => repo.lookups());
  handle('list-sales', (q) => repo.listSales(q));
  handle('save-sale', (v, id) => repo.saveSale(v, id));
  handle('delete-sale', (id) => repo.deleteSale(Number(id)));
  handle('add-supplier', (name) => repo.addLookup('suppliers', name));
  handle('update-supplier', (id, patch) => repo.updateLookup('suppliers', Number(id), patch || {}));
  handle('delete-supplier', (id) => repo.deleteLookup('suppliers', Number(id)));
  handle('add-category', (name) => repo.addLookup('categories', name));
  handle('update-category', (id, patch) => repo.updateLookup('categories', Number(id), patch || {}));
  handle('delete-category', (id) => repo.deleteLookup('categories', Number(id)));
  handle('report', (req: ReportRequest) => repo.report(req));

  handle('export-csv', async (req: ReportRequest) => {
    const r = repo.report(req);
    const { filePath } = await dialog.showSaveDialog(win!, { defaultPath: reportFileName(r, 'csv'), filters: [{ name: 'Planilha CSV', extensions: ['csv'] }] });
    if (!filePath) return null;
    fs.writeFileSync(filePath, reportCsv(r), 'utf8');
    return filePath;
  });

  handle('export-pdf', async (req: ReportRequest) => {
    const r = repo.report(req);
    const { filePath } = await dialog.showSaveDialog(win!, { defaultPath: reportFileName(r, 'pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (!filePath) return null;
    fs.writeFileSync(filePath, await renderPdf(reportHtml(r, { logo: logoDataUrl() })));
    shell.openPath(filePath);
    return filePath;
  });

  handle('backup', async () => {
    const { filePath } = await dialog.showSaveDialog(win!, {
      title: 'Salvar backup',
      defaultPath: `backup-fechamento-${timestamp()}.sqlite`,
      filters: [{ name: 'Banco SQLite', extensions: ['sqlite'] }],
    });
    if (!filePath) return null;
    return createBackup(db, filePath);
  });

  handle('restore', async () => {
    const { filePaths } = await dialog.showOpenDialog(win!, {
      title: 'Selecionar backup para restaurar',
      defaultPath: backupDir(),
      properties: ['openFile'],
      filters: [{ name: 'Banco SQLite', extensions: ['sqlite', 'db'] }],
    });
    if (!filePaths[0]) return false;
    return restoreAndRelaunch(filePaths[0]);
  });

  handle('list-backups', () => listBackups(backupDir()));
  handle('restore-from', (file: string) => {
    // Só permite restaurar diretamente arquivos da pasta de backups do app.
    const resolved = path.resolve(String(file));
    if (path.dirname(resolved) !== path.resolve(backupDir())) throw new UserError('Arquivo de backup inválido.');
    return restoreAndRelaunch(resolved);
  });
  handle('open-data-folder', () => { fs.mkdirSync(backupDir(), { recursive: true }); return shell.openPath(backupDir()); });
  handle('update-status', () => getUpdateStatus());
  handle('update-check', () => checkForUpdates(true));
  handle('update-install', () =>
    installUpdate(async () => {
      // Cópia de segurança antes de trocar de versão e fechamento limpo do banco.
      try { await createBackup(db, path.join(backupDir(), `antes-atualizacao-${timestamp()}.sqlite`)); } catch (e) { console.error(e); }
      try { db.close(); } catch { /* já fechado */ }
    }),
  );
  registerConvIpc(handle, () => convRepo, createRegistry());
  handle('appearance', () => getAppearance());
  handle('set-appearance', (patch) => {
    const a = setAppearance(patch || {});
    applyToWindow(win);
    return a;
  });
  handle('choose-wallpaper', async () => {
    const { filePaths } = await dialog.showOpenDialog(win!, {
      title: 'Escolher tela de fundo',
      defaultPath: app.getPath('pictures'),
      properties: ['openFile'],
      filters: [{ name: 'Imagens', extensions: ['jpg', 'jpeg', 'png'] }],
    });
    if (!filePaths[0]) return null;
    const a = importWallpaper(filePaths[0]);
    applyToWindow(win);
    return a;
  });
  handle('remove-wallpaper', () => {
    const a = removeWallpaper();
    applyToWindow(win);
    return a;
  });
  handle('app-info', () => ({ version: app.getVersion(), dbPath: dbPath(), backupDir: backupDir(), schemaVersion: SCHEMA_VERSION, lastAutoBackup }));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 1024,
    minHeight: 680,
    ...windowBackground(),
    title: 'Fechamento de Vendas',
    icon: path.join(__dirname, '../../build/icon.png'),
    show: false,
    webPreferences: { preload: path.join(__dirname, '../preload/preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.once('ready-to-show', () => win?.show());
  // Links externos nunca abrem dentro do app.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  if (!app.isPackaged) win.loadURL('http://localhost:5173');
  else win.loadFile(path.join(__dirname, '../../dist/index.html'));
  win.on('closed', () => (win = null));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  app.whenReady().then(async () => {
    try {
      openDb();
    } catch (err) {
      dialog.showErrorBox('Erro ao abrir o banco de dados', `${(err as Error).message}\n\nArquivo: ${dbPath()}\nVocê pode restaurar um backup da pasta "backups" nesse mesmo local.`);
      app.exit(1);
      return;
    }
    // A política de segurança (CSP) é injetada no index.html de produção pelo vite.config.ts.
    if (app.isPackaged) Menu.setApplicationMenu(null);
    nativeTheme.themeSource = 'dark'; // o material Acrylic segue o tema: escuro, como o app
    initAppearance(dataDir());
    initCredentials(dataDir());
    registerIpc();
    createWindow();
    initUpdater(() => win);
    autoBackup(db, backupDir())
      .then(() => (lastAutoBackup = localDate()))
      .catch((e) => console.error('Falha no backup automático', e));
  });

  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => { try { db?.close(); } catch { /* já fechado */ } });
}
