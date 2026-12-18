import { contextBridge, ipcRenderer } from 'electron';
import type { Api, UpdateStatus } from '../shared/types';
import type { ConvApi } from '../shared/convenios/types';

const call = (channel: string) => (...args: unknown[]) => ipcRenderer.invoke(channel, ...args);

const convenios: ConvApi = {
  platforms: call('cv:platforms') as ConvApi['platforms'],
  units: call('cv:units') as ConvApi['units'],
  saveUnit: call('cv:save-unit') as ConvApi['saveUnit'],
  deleteUnit: call('cv:delete-unit') as ConvApi['deleteUnit'],
  suggestUnit: call('cv:suggest-unit') as ConvApi['suggestUnit'],
  saveCheckin: call('cv:save-checkin') as ConvApi['saveCheckin'],
  setCheckinStatus: call('cv:set-checkin-status') as ConvApi['setCheckinStatus'],
  deleteCheckin: call('cv:delete-checkin') as ConvApi['deleteCheckin'],
  listCheckins: call('cv:list-checkins') as ConvApi['listCheckins'],
  dashboard: call('cv:dashboard') as ConvApi['dashboard'],
  integrations: call('cv:integrations') as ConvApi['integrations'],
  syncRuns: call('cv:sync-runs') as ConvApi['syncRuns'],
  syncErrors: call('cv:sync-errors') as ConvApi['syncErrors'],
  sync: call('cv:sync') as ConvApi['sync'],
};

const api: Api = {
  convenios,
  dashboard: call('dashboard') as Api['dashboard'],
  lookups: call('lookups') as Api['lookups'],
  listSales: call('list-sales') as Api['listSales'],
  saveSale: call('save-sale') as Api['saveSale'],
  deleteSale: call('delete-sale') as Api['deleteSale'],
  addSupplier: call('add-supplier') as Api['addSupplier'],
  updateSupplier: call('update-supplier') as Api['updateSupplier'],
  deleteSupplier: call('delete-supplier') as Api['deleteSupplier'],
  addCategory: call('add-category') as Api['addCategory'],
  updateCategory: call('update-category') as Api['updateCategory'],
  deleteCategory: call('delete-category') as Api['deleteCategory'],
  report: call('report') as Api['report'],
  exportCsv: call('export-csv') as Api['exportCsv'],
  exportPdf: call('export-pdf') as Api['exportPdf'],
  backup: call('backup') as Api['backup'],
  restore: call('restore') as Api['restore'],
  listBackups: call('list-backups') as Api['listBackups'],
  restoreFrom: call('restore-from') as Api['restoreFrom'],
  openDataFolder: call('open-data-folder') as Api['openDataFolder'],
  appInfo: call('app-info') as Api['appInfo'],
  updateStatus: call('update-status') as Api['updateStatus'],
  checkForUpdates: call('update-check') as Api['checkForUpdates'],
  installUpdate: call('update-install') as Api['installUpdate'],
  appearance: call('appearance') as Api['appearance'],
  setAppearance: call('set-appearance') as Api['setAppearance'],
  chooseWallpaper: call('choose-wallpaper') as Api['chooseWallpaper'],
  removeWallpaper: call('remove-wallpaper') as Api['removeWallpaper'],
  onUpdateStatus: (cb) => {
    const listener = (_e: unknown, s: UpdateStatus) => cb(s);
    ipcRenderer.on('update-status', listener);
    return () => ipcRenderer.removeListener('update-status', listener);
  },
};

contextBridge.exposeInMainWorld('api', api);
