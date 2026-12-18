/**
 * Módulo Gestão de Convênios: check-ins de TotalPass e Wellhub.
 * Independente do módulo de vendas: nenhuma tabela, tipo ou cálculo é compartilhado com o financeiro.
 * Não há valores em dinheiro neste módulo, nem CPF: só o necessário para identificar o check-in.
 */

export type PlatformId = 'totalpass' | 'wellhub';
export type CheckinSource = 'manual' | 'import' | 'api';
export type CheckinStatus = 'valid' | 'cancelled';

export interface Platform {
  id: PlatformId;
  name: string;
}

export interface Unit {
  id: number;
  code: string;
  name: string;
  platform_id: PlatformId;
  platform_name: string;
  /** Faixa de dias do mês em que a unidade recebe os check-ins da plataforma (ex.: 1 a 15). Nulo = mês todo. */
  day_from: number | null;
  day_to: number | null;
  /** Código da academia na plataforma, para integrações futuras. */
  external_ref: string;
  active: number;
  checkins_count: number;
}

export interface UnitInput {
  code: string;
  name: string;
  platformId: PlatformId;
  dayFrom?: number | null;
  dayTo?: number | null;
  externalRef?: string;
  active?: boolean;
}

export interface Checkin {
  id: number;
  uid: string;
  unit_id: number;
  unit_name: string;
  unit_code: string;
  platform_id: PlatformId;
  platform_name: string;
  local_date: string; // AAAA-MM-DD
  local_time: string; // HH:MM
  member_name: string;
  member_ref: string;
  plan: string;
  source: CheckinSource;
  external_id: string | null;
  status: CheckinStatus;
  notes: string;
  created_at: string;
  updated_at: string | null;
}

export interface CheckinInput {
  platformId: PlatformId;
  unitId: number;
  date: string;
  time: string;
  memberName?: string;
  memberRef?: string;
  plan?: string;
  notes?: string;
}

export type SaveCheckinResult =
  | { ok: true; id: number }
  | { ok: false; duplicate: Pick<Checkin, 'id' | 'local_time' | 'member_name' | 'unit_name'> };

export interface CheckinQuery {
  start?: string | null;
  end?: string | null;
  unitId?: number | null;
  platformId?: PlatformId | null;
  source?: CheckinSource | null;
  status?: CheckinStatus | null;
  query?: string;
  limit?: number;
  offset?: number;
}

export interface CheckinPage {
  rows: Checkin[];
  total: number;
  valid: number;
  cancelled: number;
  byPlatform: { platform_id: PlatformId; valid: number }[];
}

export interface UnitSummary {
  unit_id: number;
  unit_name: string;
  unit_code: string;
  platform_id: PlatformId;
  today: number;
  month: number;
  prevMonth: number;
}

export interface ConvDashboard {
  date: string;
  month: string;
  today: number;
  monthTotal: number;
  byPlatform: { platform_id: PlatformId; platform_name: string; today: number; month: number }[];
  units: UnitSummary[];
  /** Check-ins válidos de hoje, por unidade, mais recentes primeiro. */
  todayByUnit: Record<number, Checkin[]>;
  /** Quantidade por dia do mês e unidade: days[i] = { date, counts: { [unitId]: n } }. */
  days: { date: string; counts: Record<number, number> }[];
}

/** Estrutura única para a qual todo provedor converte o que recebe. */
export interface NormalizedCheckin {
  platformId: PlatformId;
  externalId: string;
  /** Data e hora com fuso (ISO 8601). */
  occurredAt: string;
  /** Código da academia na plataforma; casa com Unit.external_ref. */
  unitRef: string;
  memberName?: string;
  memberRef?: string;
  plan?: string;
  status: CheckinStatus;
}

export type SyncStatus = 'running' | 'success' | 'partial' | 'error';

export interface SyncRun {
  id: number;
  platform_id: PlatformId;
  trigger: 'manual' | 'scheduled';
  started_at: string;
  finished_at: string | null;
  range_start: string | null;
  range_end: string | null;
  status: SyncStatus;
  received: number;
  inserted: number;
  updated: number;
  duplicates: number;
  message: string;
  errors_count: number;
}

export interface SyncError {
  id: number;
  run_id: number;
  level: 'error' | 'warning';
  code: string;
  message: string;
  detail: string;
  created_at: string;
}

export interface IntegrationInfo {
  platform_id: PlatformId;
  platform_name: string;
  /** O app tem um provedor implementado para esta plataforma. */
  available: boolean;
  /** Explicação exibida quando não está disponível. */
  availability: string;
  enabled: boolean;
  hasCredentials: boolean;
  lastRun: SyncRun | null;
}

export interface ConvApi {
  platforms(): Promise<Platform[]>;
  units(): Promise<Unit[]>;
  saveUnit(v: UnitInput, id?: number): Promise<{ id: number }>;
  deleteUnit(id: number): Promise<void>;
  suggestUnit(platformId: PlatformId, date: string): Promise<number | null>;
  saveCheckin(v: CheckinInput, id?: number, opts?: { allowDuplicate?: boolean }): Promise<SaveCheckinResult>;
  setCheckinStatus(id: number, status: CheckinStatus): Promise<void>;
  deleteCheckin(id: number): Promise<void>;
  listCheckins(q: CheckinQuery): Promise<CheckinPage>;
  dashboard(): Promise<ConvDashboard>;
  integrations(): Promise<IntegrationInfo[]>;
  syncRuns(platformId?: PlatformId | null): Promise<SyncRun[]>;
  syncErrors(runId: number): Promise<SyncError[]>;
  sync(platformId: PlatformId): Promise<SyncRun>;
}
