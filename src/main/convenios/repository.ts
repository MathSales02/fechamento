import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { UserError } from '../db/repository';
import { isValidDate, isValidTime, localDate, localMonth, localTime, monthRange } from '../../shared/format';
import type {
  Checkin,
  CheckinInput,
  CheckinPage,
  CheckinQuery,
  CheckinStatus,
  ConvDashboard,
  NormalizedCheckin,
  Platform,
  PlatformId,
  SaveCheckinResult,
  SyncError,
  SyncRun,
  SyncStatus,
  Unit,
  UnitInput,
} from '../../shared/convenios/types';

/**
 * Consultas do módulo Gestão de Convênios. Usa somente as tabelas cv_*:
 * nada aqui lê ou escreve nas tabelas do fechamento de vendas.
 */

const CHECKIN_SELECT = `SELECT c.id, c.uid, c.unit_id, u.name unit_name, u.code unit_code, c.platform_id, p.name platform_name,
  c.local_date, c.local_time, c.member_name, c.member_ref, c.plan, c.source, c.external_id, c.status, c.notes,
  c.created_at, c.updated_at
  FROM cv_checkins c JOIN cv_units u ON u.id = c.unit_id JOIN cv_platforms p ON p.id = c.platform_id`;

const RUN_SELECT = `SELECT r.*, (SELECT COUNT(*) FROM cv_sync_errors e WHERE e.run_id = r.id) errors_count FROM cv_sync_runs r`;

const LIMITS = { code: 10, name: 60, memberName: 80, memberRef: 60, plan: 40, notes: 300, externalRef: 80 };

const clean = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const now = () => new Date().toISOString();

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  return localMonth(new Date(y, m - 1 + delta, 1));
}

export function createConvRepository(db: Database.Database) {
  const platformExists = (id: unknown): id is PlatformId => !!db.prepare('SELECT 1 FROM cv_platforms WHERE id = ?').get(String(id));
  const getUnit = (id: number) => db.prepare('SELECT * FROM cv_units WHERE id = ?').get(id) as (Omit<Unit, 'platform_name' | 'checkins_count'>) | undefined;
  const getCheckin = (id: number) => db.prepare(`${CHECKIN_SELECT} WHERE c.id = ?`).get(id) as Checkin | undefined;

  function validateUnit(v: UnitInput, id?: number) {
    if (!v || typeof v !== 'object') throw new UserError('Dados da unidade inválidos.');
    const code = clean(v.code, LIMITS.code + 1);
    const name = clean(v.name, LIMITS.name + 1);
    if (!code) throw new UserError('Informe o código da unidade (ex.: 01).');
    if (code.length > LIMITS.code) throw new UserError(`O código deve ter no máximo ${LIMITS.code} caracteres.`);
    if (!name) throw new UserError('Informe o nome da unidade.');
    if (name.length > LIMITS.name) throw new UserError(`O nome deve ter no máximo ${LIMITS.name} caracteres.`);
    if (!platformExists(v.platformId)) throw new UserError('Selecione a plataforma da unidade.');
    const hasFrom = v.dayFrom !== null && v.dayFrom !== undefined && String(v.dayFrom) !== '';
    const hasTo = v.dayTo !== null && v.dayTo !== undefined && String(v.dayTo) !== '';
    let dayFrom: number | null = null;
    let dayTo: number | null = null;
    if (hasFrom || hasTo) {
      dayFrom = Number(v.dayFrom);
      dayTo = Number(v.dayTo);
      const ok = (d: number) => Number.isInteger(d) && d >= 1 && d <= 31;
      if (!ok(dayFrom) || !ok(dayTo)) throw new UserError('Informe os dois dias da faixa, entre 1 e 31, ou deixe os dois em branco para o mês todo.');
      if (dayFrom > dayTo) throw new UserError('O dia inicial da faixa não pode ser maior que o final.');
    }
    const dup = db.prepare('SELECT 1 FROM cv_units WHERE (code = ? OR name = ? COLLATE NOCASE) AND id <> ?').get(code, name, id ?? 0);
    if (dup) throw new UserError('Já existe uma unidade com esse código ou nome.');
    return { code, name, platformId: v.platformId, dayFrom, dayTo, externalRef: clean(v.externalRef, LIMITS.externalRef), active: v.active === false ? 0 : 1 };
  }

  /** Unidade que recebe os check-ins da plataforma no dia (pela faixa de dias). Nulo se não houver uma única. */
  function suggestUnit(platformId: PlatformId, date: string): number | null {
    if (!platformExists(platformId) || !isValidDate(date)) return null;
    const day = Number(date.slice(8, 10));
    const rows = db
      .prepare(
        `SELECT id FROM cv_units WHERE active = 1 AND platform_id = ?
         AND (day_from IS NULL OR ? BETWEEN day_from AND day_to) ORDER BY code`,
      )
      .all(platformId, day) as { id: number }[];
    return rows.length === 1 ? rows[0].id : null;
  }

  function validateCheckin(v: CheckinInput, current?: Checkin) {
    if (!v || typeof v !== 'object') throw new UserError('Dados do check-in inválidos.');
    if (!platformExists(v.platformId)) throw new UserError('Selecione a plataforma.');
    const unit = getUnit(Number(v.unitId));
    if (!unit) throw new UserError('Selecione a unidade.');
    if (!unit.active && unit.id !== current?.unit_id) throw new UserError('Essa unidade está inativa.');
    if (unit.platform_id !== v.platformId) throw new UserError(`A unidade ${unit.name} não atende pelo ${v.platformId === 'totalpass' ? 'TotalPass' : 'Wellhub'}.`);
    if (!isValidDate(v.date)) throw new UserError('Informe uma data válida.');
    if (!isValidTime(v.time)) throw new UserError('Informe um horário válido (HH:MM).');
    return {
      unitId: unit.id,
      platformId: unit.platform_id,
      date: v.date,
      time: v.time,
      memberName: clean(v.memberName, LIMITS.memberName),
      memberRef: clean(v.memberRef, LIMITS.memberRef),
      plan: clean(v.plan, LIMITS.plan),
      notes: typeof v.notes === 'string' ? v.notes.trim().slice(0, LIMITS.notes) : '',
    };
  }

  function findDuplicate(c: ReturnType<typeof validateCheckin>, excludeId: number) {
    if (!c.memberName && !c.memberRef) return undefined;
    return db
      .prepare(
        `${CHECKIN_SELECT} WHERE c.status = 'valid' AND c.unit_id = ? AND c.local_date = ? AND c.id <> ?
         AND ((? <> '' AND c.member_ref = ?) OR (? <> '' AND c.member_name = ? COLLATE NOCASE)) LIMIT 1`,
      )
      .get(c.unitId, c.date, excludeId, c.memberRef, c.memberRef, c.memberName, c.memberName) as Checkin | undefined;
  }

  function buildWhere(q: CheckinQuery) {
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (q.start && isValidDate(q.start)) { where.push('c.local_date >= ?'); args.push(q.start); }
    if (q.end && isValidDate(q.end)) { where.push('c.local_date <= ?'); args.push(q.end); }
    if (q.unitId) { where.push('c.unit_id = ?'); args.push(Number(q.unitId)); }
    if (q.platformId) { where.push('c.platform_id = ?'); args.push(String(q.platformId)); }
    if (q.source) { where.push('c.source = ?'); args.push(String(q.source)); }
    if (q.status) { where.push('c.status = ?'); args.push(String(q.status)); }
    if (q.query?.trim()) {
      const like = `%${q.query.trim().replace(/[\\%_]/g, (m) => '\\' + m)}%`;
      where.push(`(c.member_name LIKE ? ESCAPE '\\' OR c.member_ref LIKE ? ESCAPE '\\' OR c.plan LIKE ? ESCAPE '\\' OR c.notes LIKE ? ESCAPE '\\')`);
      args.push(like, like, like, like);
    }
    return { sql: where.length ? ` WHERE ${where.join(' AND ')}` : '', args };
  }

  return {
    platforms: () => db.prepare('SELECT id, name FROM cv_platforms ORDER BY sort').all() as Platform[],

    units: () =>
      db
        .prepare(
          `SELECT u.id, u.code, u.name, u.platform_id, p.name platform_name, u.day_from, u.day_to, u.external_ref, u.active,
           (SELECT COUNT(*) FROM cv_checkins c WHERE c.unit_id = u.id) checkins_count
           FROM cv_units u JOIN cv_platforms p ON p.id = u.platform_id ORDER BY u.code`,
        )
        .all() as Unit[],

    saveUnit(v: UnitInput, id?: number): { id: number } {
      if (id && !getUnit(Number(id))) throw new UserError('Unidade não encontrada.');
      const u = validateUnit(v, id ? Number(id) : undefined);
      if (id) {
        db.prepare(
          `UPDATE cv_units SET code = ?, name = ?, platform_id = ?, day_from = ?, day_to = ?, external_ref = ?, active = ?, updated_at = ? WHERE id = ?`,
        ).run(u.code, u.name, u.platformId, u.dayFrom, u.dayTo, u.externalRef, u.active, now(), Number(id));
        return { id: Number(id) };
      }
      const r = db
        .prepare('INSERT INTO cv_units(code, name, platform_id, day_from, day_to, external_ref, active) VALUES (?,?,?,?,?,?,?)')
        .run(u.code, u.name, u.platformId, u.dayFrom, u.dayTo, u.externalRef, u.active);
      return { id: Number(r.lastInsertRowid) };
    },

    deleteUnit(id: number) {
      const n = (db.prepare('SELECT COUNT(*) n FROM cv_checkins WHERE unit_id = ?').get(id) as { n: number }).n;
      if (n) throw new UserError('Essa unidade tem check-ins registrados. Desative-a em vez de excluir.');
      if (!db.prepare('DELETE FROM cv_units WHERE id = ?').run(id).changes) throw new UserError('Unidade não encontrada.');
    },

    suggestUnit,

    saveCheckin(v: CheckinInput, id?: number, opts: { allowDuplicate?: boolean } = {}): SaveCheckinResult {
      const current = id ? getCheckin(Number(id)) : undefined;
      if (id && !current) throw new UserError('Check-in não encontrado.');
      if (current && current.source !== 'manual') throw new UserError('Check-ins recebidos pela integração não podem ser editados, só cancelados.');
      const c = validateCheckin(v, current);
      if (!opts.allowDuplicate) {
        const dup = findDuplicate(c, current?.id ?? 0);
        if (dup) return { ok: false, duplicate: { id: dup.id, local_time: dup.local_time, member_name: dup.member_name, unit_name: dup.unit_name } };
      }
      if (current) {
        db.prepare(
          `UPDATE cv_checkins SET unit_id = ?, platform_id = ?, local_date = ?, local_time = ?, member_name = ?, member_ref = ?, plan = ?, notes = ?, updated_at = ? WHERE id = ?`,
        ).run(c.unitId, c.platformId, c.date, c.time, c.memberName, c.memberRef, c.plan, c.notes, now(), current.id);
        return { ok: true, id: current.id };
      }
      const r = db
        .prepare(
          `INSERT INTO cv_checkins(uid, unit_id, platform_id, local_date, local_time, member_name, member_ref, plan, source, notes)
           VALUES (?,?,?,?,?,?,?,?, 'manual', ?)`,
        )
        .run(randomUUID(), c.unitId, c.platformId, c.date, c.time, c.memberName, c.memberRef, c.plan, c.notes);
      return { ok: true, id: Number(r.lastInsertRowid) };
    },

    setCheckinStatus(id: number, status: CheckinStatus) {
      if (status !== 'valid' && status !== 'cancelled') throw new UserError('Situação inválida.');
      if (!db.prepare('UPDATE cv_checkins SET status = ?, updated_at = ? WHERE id = ?').run(status, now(), id).changes) throw new UserError('Check-in não encontrado.');
    },

    deleteCheckin(id: number) {
      const c = getCheckin(id);
      if (!c) throw new UserError('Check-in não encontrado.');
      if (c.source !== 'manual') throw new UserError('Check-ins recebidos pela integração não podem ser excluídos, só cancelados.');
      db.prepare('DELETE FROM cv_checkins WHERE id = ?').run(id);
    },

    listCheckins(q: CheckinQuery = {}): CheckinPage {
      const { sql, args } = buildWhere(q);
      const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 500);
      const offset = Math.max(Number(q.offset) || 0, 0);
      const rows = db
        .prepare(`${CHECKIN_SELECT}${sql} ORDER BY c.local_date DESC, c.local_time DESC, c.id DESC LIMIT ? OFFSET ?`)
        .all(...args, limit, offset) as Checkin[];
      const t = db
        .prepare(`SELECT COUNT(*) total, COALESCE(SUM(c.status = 'valid'),0) valid, COALESCE(SUM(c.status = 'cancelled'),0) cancelled FROM cv_checkins c${sql}`)
        .get(...args) as { total: number; valid: number; cancelled: number };
      const byPlatform = db
        .prepare(`SELECT c.platform_id, COALESCE(SUM(c.status = 'valid'),0) valid FROM cv_checkins c${sql} GROUP BY c.platform_id`)
        .all(...args) as CheckinPage['byPlatform'];
      return { rows, ...t, byPlatform };
    },

    dashboard(at = new Date()): ConvDashboard {
      const today = localDate(at);
      const month = localMonth(at);
      const { start } = monthRange(month);
      const prev = monthRange(shiftMonth(month, -1));
      const count = (where: string, ...args: (string | number)[]) =>
        (db.prepare(`SELECT COUNT(*) n FROM cv_checkins c WHERE c.status = 'valid' AND ${where}`).get(...args) as { n: number }).n;

      const units = db
        .prepare(
          `SELECT u.id unit_id, u.name unit_name, u.code unit_code, u.platform_id,
             COALESCE(SUM(c.status = 'valid' AND c.local_date = ?),0) today,
             COALESCE(SUM(c.status = 'valid' AND c.local_date BETWEEN ? AND ?),0) month,
             COALESCE(SUM(c.status = 'valid' AND c.local_date BETWEEN ? AND ?),0) prevMonth
           FROM cv_units u LEFT JOIN cv_checkins c ON c.unit_id = u.id
           GROUP BY u.id HAVING u.active = 1 OR month > 0 OR today > 0 ORDER BY u.code`,
        )
        .all(today, start, today, prev.start, prev.end) as ConvDashboard['units'];

      const byPlatform = db
        .prepare(
          `SELECT p.id platform_id, p.name platform_name,
             COALESCE(SUM(c.status = 'valid' AND c.local_date = ?),0) today,
             COALESCE(SUM(c.status = 'valid' AND c.local_date BETWEEN ? AND ?),0) month
           FROM cv_platforms p LEFT JOIN cv_checkins c ON c.platform_id = p.id GROUP BY p.id ORDER BY p.sort`,
        )
        .all(today, start, today) as ConvDashboard['byPlatform'];

      const todayRows = db
        .prepare(`${CHECKIN_SELECT} WHERE c.status = 'valid' AND c.local_date = ? ORDER BY c.local_time DESC, c.id DESC`)
        .all(today) as Checkin[];
      const todayByUnit: Record<number, Checkin[]> = {};
      for (const u of units) todayByUnit[u.unit_id] = [];
      for (const c of todayRows) (todayByUnit[c.unit_id] ??= []).push(c);

      const perDay = db
        .prepare(
          `SELECT c.local_date date, c.unit_id, COUNT(*) n FROM cv_checkins c
           WHERE c.status = 'valid' AND c.local_date BETWEEN ? AND ? GROUP BY c.local_date, c.unit_id`,
        )
        .all(start, today) as { date: string; unit_id: number; n: number }[];
      const days: ConvDashboard['days'] = [];
      const lastDay = Number(today.slice(8, 10));
      for (let d = lastDay; d >= 1; d--) days.push({ date: `${month}-${String(d).padStart(2, '0')}`, counts: {} });
      for (const r of perDay) {
        const day = days.find((x) => x.date === r.date);
        if (day) day.counts[r.unit_id] = r.n;
      }

      return { date: today, month, today: count('c.local_date = ?', today), monthTotal: count('c.local_date BETWEEN ? AND ?', start, today), byPlatform, units, todayByUnit, days };
    },

    // ---------- Sincronização (usado pelo motor de sincronização) ----------

    startRun(platformId: PlatformId, trigger: 'manual' | 'scheduled', range: { start: string | null; end: string | null }): number {
      const r = db
        .prepare(`INSERT INTO cv_sync_runs(platform_id, trigger, started_at, range_start, range_end, status) VALUES (?,?,?,?,?, 'running')`)
        .run(platformId, trigger, now(), range.start, range.end);
      return Number(r.lastInsertRowid);
    },

    finishRun(id: number, status: Exclude<SyncStatus, 'running'>, counts: { received: number; inserted: number; updated: number; duplicates: number }, message = '') {
      db.prepare(
        `UPDATE cv_sync_runs SET status = ?, finished_at = ?, received = ?, inserted = ?, updated = ?, duplicates = ?, message = ? WHERE id = ?`,
      ).run(status, now(), counts.received, counts.inserted, counts.updated, counts.duplicates, message.slice(0, 500), id);
    },

    addSyncError(runId: number, level: 'error' | 'warning', code: string, message: string, detail = '') {
      db.prepare('INSERT INTO cv_sync_errors(run_id, level, code, message, detail) VALUES (?,?,?,?,?)').run(runId, level, code.slice(0, 60), message.slice(0, 500), detail.slice(0, 2000));
    },

    syncRuns: (platformId?: PlatformId | null, limit = 50) =>
      (platformId
        ? db.prepare(`${RUN_SELECT} WHERE r.platform_id = ? ORDER BY r.id DESC LIMIT ?`).all(platformId, limit)
        : db.prepare(`${RUN_SELECT} ORDER BY r.id DESC LIMIT ?`).all(limit)) as SyncRun[],

    syncErrors: (runId: number) => db.prepare('SELECT * FROM cv_sync_errors WHERE run_id = ? ORDER BY id').all(runId) as SyncError[],

    integrationSettings(platformId: PlatformId) {
      return db.prepare('SELECT enabled, settings_json, last_cursor FROM cv_integration_settings WHERE platform_id = ?').get(platformId) as
        | { enabled: number; settings_json: string; last_cursor: string | null }
        | undefined;
    },

    setCursor(platformId: PlatformId, cursor: string | null) {
      db.prepare('UPDATE cv_integration_settings SET last_cursor = ?, updated_at = ? WHERE platform_id = ?').run(cursor, now(), platformId);
    },

    /**
     * Grava check-ins normalizados de uma integração. Idempotente: o mesmo (plataforma, id externo)
     * nunca gera duas linhas; se já existir, só a situação e os dados do aluno são atualizados.
     */
    upsertNormalized(runId: number, items: NormalizedCheckin[]) {
      const counts = { received: items.length, inserted: 0, updated: 0, duplicates: 0 };
      const problems: { code: string; message: string; detail: string }[] = [];
      const unitByRef = db.prepare('SELECT id FROM cv_units WHERE platform_id = ? AND external_ref = ? AND external_ref <> \'\'');
      const existing = db.prepare('SELECT id, status, member_name, member_ref, plan FROM cv_checkins WHERE platform_id = ? AND external_id = ?');
      const insert = db.prepare(
        `INSERT INTO cv_checkins(uid, unit_id, platform_id, local_date, local_time, occurred_at, member_name, member_ref, plan, source, external_id, status, sync_run_id)
         VALUES (?,?,?,?,?,?,?,?,?, 'api', ?,?,?)`,
      );
      const update = db.prepare('UPDATE cv_checkins SET status = ?, member_name = ?, member_ref = ?, plan = ?, updated_at = ? WHERE id = ?');

      db.transaction(() => {
        for (const it of items) {
          const externalId = clean(it.externalId, 120);
          const when = new Date(it.occurredAt);
          if (!externalId || Number.isNaN(when.getTime()) || !platformExists(it.platformId)) {
            problems.push({ code: 'invalid_item', message: 'Check-in recebido sem identificador, data ou plataforma válidos.', detail: `id externo: ${externalId || '(vazio)'}` });
            continue;
          }
          const memberName = clean(it.memberName, LIMITS.memberName);
          const memberRef = clean(it.memberRef, LIMITS.memberRef);
          const plan = clean(it.plan, LIMITS.plan);
          const status: CheckinStatus = it.status === 'cancelled' ? 'cancelled' : 'valid';
          const found = existing.get(it.platformId, externalId) as { id: number; status: string; member_name: string; member_ref: string; plan: string } | undefined;
          if (found) {
            if (found.status !== status || found.member_name !== memberName || found.member_ref !== memberRef || found.plan !== plan) {
              update.run(status, memberName, memberRef, plan, now(), found.id);
              counts.updated++;
            } else counts.duplicates++;
            continue;
          }
          const unit = unitByRef.get(it.platformId, clean(it.unitRef, LIMITS.externalRef)) as { id: number } | undefined;
          if (!unit) {
            problems.push({ code: 'unknown_unit', message: `Nenhuma unidade cadastrada com o código "${clean(it.unitRef, 80)}" nesta plataforma.`, detail: `id externo: ${externalId}` });
            continue;
          }
          insert.run(randomUUID(), unit.id, it.platformId, localDate(when), localTime(when), when.toISOString(), memberName, memberRef, plan, externalId, status, runId);
          counts.inserted++;
        }
      })();
      return { counts, problems };
    },
  };
}

export type ConvRepository = ReturnType<typeof createConvRepository>;
