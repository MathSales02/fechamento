import type { ConvApi } from './convenios/types';

export interface Option {
  id: number;
  name: string;
  active: number; // 1 = ativo, 0 = inativo
  sales_count?: number;
}

export interface Sale {
  id: number;
  sale_date: string;
  product: string;
  supplier_id: number;
  category_id: number;
  quantity: number;
  unit_price: number; // centavos
  gross: number; // centavos
  discount: number; // centavos
  net: number; // centavos (valor a repassar)
  notes: string;
  created_at: string;
  updated_at: string | null;
  supplier_name: string;
  category_name: string;
}

/** Dados enviados pela interface para criar/editar uma venda. Valores em reais. */
export interface SaleInput {
  date: string;
  product: string;
  supplierId: number;
  categoryId: number;
  quantity: number;
  unitPrice: number;
  discount: number;
  notes?: string;
}

export interface SalesQuery {
  query?: string;
  supplierId?: number | null;
  categoryId?: number | null;
  start?: string | null;
  end?: string | null;
  limit?: number;
  offset?: number;
}

export interface Totals {
  count: number;
  quantity: number;
  gross: number;
  discount: number;
  net: number;
}

export interface SalesPage {
  rows: Sale[];
  totals: Totals;
}

export interface SupplierTotal extends Totals {
  supplier_id: number;
  supplier_name: string;
}

export interface Dashboard {
  today: Totals;
  month: Totals;
  allTime: Totals;
  monthBySupplier: SupplierTotal[];
  recent: Sale[];
}

export type ReportKind = 'daily' | 'monthly' | 'custom';

export interface ReportRequest {
  kind: ReportKind;
  date?: string; // daily
  month?: string; // monthly (AAAA-MM)
  start?: string; // custom
  end?: string; // custom
  supplierId?: number | null;
}

export interface ReportCategory extends Totals {
  name: string;
  items: Sale[];
}

export interface ReportSupplier extends Totals {
  id: number;
  name: string;
  categories: ReportCategory[];
}

export interface Report {
  kind: ReportKind;
  start: string;
  end: string;
  title: string;
  generatedAt: string;
  suppliers: ReportSupplier[];
  byCategory: (Totals & { name: string })[];
  byDay: (Totals & { date: string })[];
  totals: Totals;
}

export interface BackupInfo {
  name: string;
  path: string;
  size: number;
  modified: string;
}

export interface AppInfo {
  version: string;
  dbPath: string;
  backupDir: string;
  schemaVersion: number;
  lastAutoBackup: string | null;
}

export interface UpdateStatus {
  state: 'disabled' | 'idle' | 'checking' | 'up-to-date' | 'downloading' | 'downloaded' | 'error';
  version?: string;
  percent?: number;
  message?: string;
  checkedAt?: string;
}

export type AppearanceMode = 'solid' | 'image' | 'acrylic';

export interface Appearance {
  mode: AppearanceMode;
  /** Escurecimento sobre a imagem, de 0 a 85 (%). */
  dim: number;
  /** Imagem de fundo como data URL, se houver uma escolhida. */
  image: string | null;
  /** Windows 11 22H2 ou mais recente. */
  acrylicSupported: boolean;
}

export interface Api {
  dashboard(): Promise<Dashboard>;
  lookups(): Promise<{ suppliers: Option[]; categories: Option[] }>;
  listSales(q: SalesQuery): Promise<SalesPage>;
  saveSale(v: SaleInput, id?: number): Promise<{ id: number }>;
  deleteSale(id: number): Promise<void>;
  addSupplier(name: string): Promise<void>;
  updateSupplier(id: number, patch: { name?: string; active?: boolean }): Promise<void>;
  deleteSupplier(id: number): Promise<void>;
  addCategory(name: string): Promise<void>;
  updateCategory(id: number, patch: { name?: string; active?: boolean }): Promise<void>;
  deleteCategory(id: number): Promise<void>;
  report(r: ReportRequest): Promise<Report>;
  exportCsv(r: ReportRequest): Promise<string | null>;
  exportPdf(r: ReportRequest): Promise<string | null>;
  backup(): Promise<string | null>;
  restore(): Promise<boolean>;
  listBackups(): Promise<BackupInfo[]>;
  restoreFrom(path: string): Promise<boolean>;
  openDataFolder(): Promise<void>;
  appInfo(): Promise<AppInfo>;
  updateStatus(): Promise<UpdateStatus>;
  checkForUpdates(): Promise<UpdateStatus>;
  installUpdate(): Promise<boolean>;
  onUpdateStatus(cb: (s: UpdateStatus) => void): () => void;
  appearance(): Promise<Appearance>;
  setAppearance(patch: { mode?: AppearanceMode; dim?: number }): Promise<Appearance>;
  chooseWallpaper(): Promise<Appearance | null>;
  removeWallpaper(): Promise<Appearance>;
  /** Módulo Gestão de Convênios. */
  convenios: ConvApi;
}
