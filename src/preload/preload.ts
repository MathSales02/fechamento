import { contextBridge, ipcRenderer } from 'electron';
import type { Api } from '../shared/types';

const call = (channel: string) => (...args: unknown[]) => ipcRenderer.invoke(channel, ...args);

const api: Api = {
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
};

contextBridge.exposeInMainWorld('api', api);
