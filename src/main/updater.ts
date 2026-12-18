import { app, BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { UpdateStatus } from '../shared/types';

/**
 * Atualização automática pelas Releases do GitHub (configuradas em package.json > build.publish).
 * - Verifica ao abrir e a cada 4 horas; baixa em segundo plano.
 * - Sem internet, falha silenciosamente: o app continua funcionando offline.
 * - A instalação só acontece quando o usuário clica em "Reiniciar e atualizar"
 *   (ou, se ele não clicar, ao fechar o aplicativo).
 */
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;
const OFFLINE = /ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_NETWORK|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ECONNRESET|ERR_CONNECTION|ERR_PROXY|net::/i;

let status: UpdateStatus = { state: 'idle' };
let getWindow: () => BrowserWindow | null = () => null;
let manualCheck = false;

function set(next: UpdateStatus) {
  status = next;
  getWindow()?.webContents.send('update-status', status);
}

export const getUpdateStatus = () => status;

export function initUpdater(windowGetter: () => BrowserWindow | null) {
  getWindow = windowGetter;
  if (!app.isPackaged) {
    status = { state: 'disabled', message: 'Atualização automática disponível apenas no aplicativo instalado.' };
    return;
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = null;

  autoUpdater.on('checking-for-update', () => set({ state: 'checking' }));
  autoUpdater.on('update-not-available', () => set({ state: 'up-to-date', checkedAt: new Date().toISOString() }));
  autoUpdater.on('update-available', (i) => set({ state: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => set({ ...status, state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => set({ state: 'downloaded', version: i.version }));
  autoUpdater.on('error', (err) => {
    const msg = String(err?.message || err);
    // Sem internet não é erro para o usuário, a menos que ele tenha pedido a verificação.
    if (OFFLINE.test(msg)) {
      set({ state: manualCheck ? 'error' : 'idle', message: 'Sem conexão com a internet. Tente novamente quando estiver online.' });
    } else {
      set({ state: 'error', message: 'Não foi possível verificar atualizações agora.' });
      console.error('[updater]', msg);
    }
  });

  const check = () => checkForUpdates(false);
  setTimeout(check, 8000);
  setInterval(check, CHECK_EVERY_MS);
}

export async function checkForUpdates(manual = true): Promise<UpdateStatus> {
  if (status.state === 'disabled') return status;
  if (status.state === 'downloading' || status.state === 'downloaded') return status; // já em andamento
  manualCheck = manual;
  try {
    await autoUpdater.checkForUpdates();
  } catch {
    /* tratado no evento 'error' */
  }
  return status;
}

/** Fecha o app e instala a versão baixada (instalação silenciosa e reabre o programa). */
export function installUpdate(beforeQuit: () => Promise<void> | void) {
  if (status.state !== 'downloaded') return false;
  Promise.resolve(beforeQuit()).finally(() => autoUpdater.quitAndInstall(true, true));
  return true;
}
