import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { prepareDatabase, SCHEMA_VERSION } from '../db/migrations';
import { createRepository, UserError } from '../db/repository';
import { createConvRepository } from './repository';
import { runSync } from './sync/engine';
import type { CheckinProvider, FetchPage, FetchRequest } from './providers/types';
import { createRegistry } from './providers/registry';
import type { NormalizedCheckin } from '../../shared/convenios/types';

const fresh = () => {
  const db = new Database(':memory:');
  prepareDatabase(db);
  return { db, sales: createRepository(db), cv: createConvRepository(db) };
};

const unitId = (cv: ReturnType<typeof createConvRepository>, name: string) => cv.units().find((u) => u.name === name)!.id;

describe('convênios: banco', () => {
  it('cria as tabelas e as três unidades com a regra do TotalPass', () => {
    const { db, cv } = fresh();
    expect(SCHEMA_VERSION).toBe(3);
    const units = cv.units();
    expect(units.map((u) => [u.code, u.name, u.platform_id, u.day_from, u.day_to])).toEqual([
      ['01', 'Arena Gym', 'totalpass', 1, 15],
      ['02', 'Arena CrossFit', 'totalpass', 16, 31],
      ['03', 'Wellhub', 'wellhub', null, null],
    ]);
    const cols = (db.prepare("SELECT name FROM pragma_table_info('cv_checkins')").all() as { name: string }[]).map((c) => c.name);
    expect(cols).not.toContain('cpf');
    expect(cols.some((c) => /valor|price|amount|net|gross/.test(c))).toBe(false);
  });

  it('migra um banco da versão 2 sem tocar nas vendas', () => {
    const { db, sales } = fresh();
    sales.saveSale({ date: '2026-12-01', product: 'Whey', supplierId: 1, categoryId: 1, quantity: 2, unitPrice: 100, discount: 5 });
    const before = sales.listSales({});
    db.exec('DROP TABLE cv_checkins; DROP TABLE cv_sync_errors; DROP TABLE cv_sync_runs; DROP TABLE cv_integration_settings; DROP TABLE cv_units; DROP TABLE cv_platforms;');
    db.pragma('user_version = 2');
    prepareDatabase(db);
    expect(db.pragma('user_version', { simple: true })).toBe(3);
    expect(sales.listSales({})).toEqual(before);
    expect(createConvRepository(db).units()).toHaveLength(3);
  });

  it('check-ins não alteram nada do fechamento de vendas', () => {
    const { sales, cv } = fresh();
    const before = sales.dashboard(new Date(2026, 11, 18, 10));
    cv.saveCheckin({ platformId: 'wellhub', unitId: unitId(cv, 'Wellhub'), date: '2026-12-18', time: '08:00', memberName: 'Ana' });
    expect(sales.dashboard(new Date(2026, 11, 18, 10))).toEqual(before);
  });
});

describe('convênios: unidades', () => {
  it('sugere a unidade pela faixa de dias do TotalPass', () => {
    const { cv } = fresh();
    const gym = unitId(cv, 'Arena Gym');
    const cross = unitId(cv, 'Arena CrossFit');
    expect(cv.suggestUnit('totalpass', '2026-12-01')).toBe(gym);
    expect(cv.suggestUnit('totalpass', '2026-12-15')).toBe(gym);
    expect(cv.suggestUnit('totalpass', '2026-12-16')).toBe(cross);
    expect(cv.suggestUnit('totalpass', '2026-12-31')).toBe(cross);
    expect(cv.suggestUnit('totalpass', '2027-02-28')).toBe(cross);
    expect(cv.suggestUnit('wellhub', '2026-12-10')).toBe(unitId(cv, 'Wellhub'));
    expect(cv.suggestUnit('totalpass', 'ontem')).toBeNull();
  });

  it('não sugere unidade inativa e devolve nulo quando há mais de uma possível', () => {
    const { cv } = fresh();
    const gym = cv.units().find((u) => u.name === 'Arena Gym')!;
    cv.saveUnit({ code: gym.code, name: gym.name, platformId: 'totalpass', dayFrom: 1, dayTo: 15, active: false }, gym.id);
    expect(cv.suggestUnit('totalpass', '2026-12-05')).toBeNull();
    cv.saveUnit({ code: '04', name: 'Arena Centro', platformId: 'wellhub' });
    expect(cv.suggestUnit('wellhub', '2026-12-05')).toBeNull();
  });

  it('valida unidades e protege as que têm check-ins', () => {
    const { cv } = fresh();
    expect(() => cv.saveUnit({ code: '01', name: 'Outra', platformId: 'wellhub' })).toThrow(UserError);
    expect(() => cv.saveUnit({ code: '09', name: 'Nova', platformId: 'wellhub', dayFrom: 20, dayTo: 10 })).toThrow(/maior/);
    expect(() => cv.saveUnit({ code: '09', name: 'Nova', platformId: 'wellhub', dayFrom: 5 })).toThrow(/dois dias/);
    expect(() => cv.saveUnit({ code: '09', name: 'Nova', platformId: 'gympass' as never })).toThrow(/plataforma/);
    const { id } = cv.saveUnit({ code: '09', name: 'Nova', platformId: 'wellhub' });
    cv.saveCheckin({ platformId: 'wellhub', unitId: id, date: '2026-12-18', time: '09:00' });
    expect(() => cv.deleteUnit(id)).toThrow(/Desative/);
    const { id: empty } = cv.saveUnit({ code: '10', name: 'Vazia', platformId: 'wellhub' });
    cv.deleteUnit(empty);
    expect(cv.units().some((u) => u.id === empty)).toBe(false);
  });
});

describe('convênios: check-ins', () => {
  it('valida unidade, plataforma, data e horário', () => {
    const { cv } = fresh();
    const gym = unitId(cv, 'Arena Gym');
    expect(() => cv.saveCheckin({ platformId: 'wellhub', unitId: gym, date: '2026-12-18', time: '08:00' })).toThrow(/não atende/);
    expect(() => cv.saveCheckin({ platformId: 'totalpass', unitId: gym, date: '2026-13-01', time: '08:00' })).toThrow(/data/);
    expect(() => cv.saveCheckin({ platformId: 'totalpass', unitId: gym, date: '2026-12-18', time: '25:00' })).toThrow(/horário/);
    expect(() => cv.saveCheckin({ platformId: 'totalpass', unitId: 999, date: '2026-12-18', time: '08:00' })).toThrow(/unidade/);
  });

  it('avisa sobre duplicidade do mesmo aluno no mesmo dia e unidade, e grava se confirmado', () => {
    const { cv } = fresh();
    const gym = unitId(cv, 'Arena Gym');
    const v = { platformId: 'totalpass' as const, unitId: gym, date: '2026-12-10', time: '07:30', memberName: 'Carlos Silva' };
    const first = cv.saveCheckin(v);
    expect(first.ok).toBe(true);
    const again = cv.saveCheckin({ ...v, time: '18:00', memberName: 'carlos  silva' });
    expect(again).toMatchObject({ ok: false, duplicate: { local_time: '07:30', unit_name: 'Arena Gym' } });
    expect(cv.saveCheckin({ ...v, time: '18:00' }, undefined, { allowDuplicate: true }).ok).toBe(true);
    // sem identificação não há como saber se é a mesma pessoa: não bloqueia
    expect(cv.saveCheckin({ ...v, memberName: '' }).ok).toBe(true);
    expect(cv.saveCheckin({ ...v, memberName: '' }).ok).toBe(true);
    // cancelado não conta como duplicado
    const page = cv.listCheckins({ query: 'Carlos' });
    page.rows.forEach((r) => cv.setCheckinStatus(r.id, 'cancelled'));
    expect(cv.saveCheckin(v).ok).toBe(true);
  });

  it('cada check-in tem identificador único', () => {
    const { cv } = fresh();
    const wh = unitId(cv, 'Wellhub');
    for (let i = 0; i < 5; i++) cv.saveCheckin({ platformId: 'wellhub', unitId: wh, date: '2026-12-18', time: '10:00' });
    const uids = new Set(cv.listCheckins({}).rows.map((r) => r.uid));
    expect(uids.size).toBe(5);
  });

  it('consulta por dia, mês, unidade, plataforma e situação', () => {
    const { cv } = fresh();
    const gym = unitId(cv, 'Arena Gym');
    const cross = unitId(cv, 'Arena CrossFit');
    const wh = unitId(cv, 'Wellhub');
    cv.saveCheckin({ platformId: 'totalpass', unitId: gym, date: '2026-12-05', time: '08:00', memberName: 'A' });
    cv.saveCheckin({ platformId: 'totalpass', unitId: cross, date: '2026-12-20', time: '08:00', memberName: 'B' });
    cv.saveCheckin({ platformId: 'wellhub', unitId: wh, date: '2026-12-20', time: '09:00', memberName: 'C' });
    const r = cv.saveCheckin({ platformId: 'wellhub', unitId: wh, date: '2026-11-30', time: '09:00', memberName: 'D' });
    if (r.ok) cv.setCheckinStatus(r.id, 'cancelled');

    expect(cv.listCheckins({ start: '2026-12-20', end: '2026-12-20' }).total).toBe(2);
    const dec = cv.listCheckins({ start: '2026-12-01', end: '2026-12-31' });
    expect(dec.total).toBe(3);
    expect(dec.byPlatform).toEqual(expect.arrayContaining([{ platform_id: 'totalpass', valid: 2 }, { platform_id: 'wellhub', valid: 1 }]));
    expect(cv.listCheckins({ unitId: cross }).rows.map((x) => x.member_name)).toEqual(['B']);
    expect(cv.listCheckins({ platformId: 'wellhub' })).toMatchObject({ total: 2, valid: 1, cancelled: 1 });
    expect(cv.listCheckins({ status: 'cancelled' }).rows.map((x) => x.member_name)).toEqual(['D']);
    expect(cv.listCheckins({ query: '100%' }).total).toBe(0);
    // ordem: mais recente primeiro
    expect(cv.listCheckins({}).rows.map((x) => x.member_name)).toEqual(['C', 'B', 'A', 'D']);
  });

  it('painel consolida hoje, mês, plataformas e as três colunas', () => {
    const { cv } = fresh();
    const gym = unitId(cv, 'Arena Gym');
    const cross = unitId(cv, 'Arena CrossFit');
    const wh = unitId(cv, 'Wellhub');
    const add = (platformId: 'totalpass' | 'wellhub', unit: number, date: string, time: string, memberName = '') =>
      cv.saveCheckin({ platformId, unitId: unit, date, time, memberName }, undefined, { allowDuplicate: true });
    add('totalpass', gym, '2026-12-03', '07:00');
    add('totalpass', cross, '2026-12-18', '07:10', 'Bia');
    add('totalpass', cross, '2026-12-18', '08:40', 'Leo');
    add('wellhub', wh, '2026-12-18', '06:55', 'Rui');
    add('wellhub', wh, '2026-11-20', '06:55');
    const cancelled = add('wellhub', wh, '2026-12-18', '09:00', 'Cancelado');
    if (cancelled.ok) cv.setCheckinStatus(cancelled.id, 'cancelled');

    const d = cv.dashboard(new Date(2026, 11, 18, 12));
    expect(d).toMatchObject({ date: '2026-12-18', month: '2026-12', today: 3, monthTotal: 4 });
    expect(d.byPlatform).toEqual([
      { platform_id: 'totalpass', platform_name: 'TotalPass', today: 2, month: 3 },
      { platform_id: 'wellhub', platform_name: 'Wellhub', today: 1, month: 1 },
    ]);
    expect(d.units.map((u) => [u.unit_name, u.today, u.month, u.prevMonth])).toEqual([
      ['Arena Gym', 0, 1, 0],
      ['Arena CrossFit', 2, 2, 0],
      ['Wellhub', 1, 1, 1],
    ]);
    expect(d.todayByUnit[cross].map((c) => c.member_name)).toEqual(['Leo', 'Bia']);
    expect(d.todayByUnit[gym]).toEqual([]);
    expect(d.days).toHaveLength(18);
    expect(d.days[0]).toEqual({ date: '2026-12-18', counts: { [cross]: 2, [wh]: 1 } });
    expect(d.days.find((x) => x.date === '2026-12-03')!.counts).toEqual({ [gym]: 1 });
  });

  it('check-ins da integração não podem ser editados nem excluídos', () => {
    const { cv } = fresh();
    const gym = cv.units().find((u) => u.name === 'Arena Gym')!;
    cv.saveUnit({ code: gym.code, name: gym.name, platformId: 'totalpass', dayFrom: 1, dayTo: 15, externalRef: 'G1' }, gym.id);
    const run = cv.startRun('totalpass', 'manual', { start: null, end: null });
    cv.upsertNormalized(run, [{ platformId: 'totalpass', externalId: 'x1', occurredAt: '2026-12-05T10:00:00Z', unitRef: 'G1', status: 'valid' }]);
    const c = cv.listCheckins({}).rows[0];
    expect(c.source).toBe('api');
    expect(() => cv.deleteCheckin(c.id)).toThrow(/cancelados/);
    expect(() => cv.saveCheckin({ platformId: 'totalpass', unitId: gym.id, date: '2026-12-05', time: '10:00' }, c.id)).toThrow(/editados/);
    cv.setCheckinStatus(c.id, 'cancelled');
    expect(cv.listCheckins({}).rows[0].status).toBe('cancelled');
  });
});

/** Provedor usado SOMENTE nos testes, para validar o motor de sincronização. Não vai para o app. */
class TestProvider implements CheckinProvider {
  readonly id = 'wellhub' as const;
  readonly available = true;
  readonly availability = 'teste';
  requests: FetchRequest[] = [];
  constructor(private pages: (FetchPage | Error)[]) {}
  async fetchPage(req: FetchRequest) {
    this.requests.push(req);
    const p = this.pages.shift();
    if (!p) return { items: [], nextCursor: null, done: true };
    if (p instanceof Error) throw p;
    return p;
  }
  normalize(raw: unknown): NormalizedCheckin {
    const r = raw as { id?: string; at: string; gym: string; name?: string; cancelled?: boolean };
    if (!r.id) throw new Error('item sem id');
    return { platformId: 'wellhub', externalId: r.id, occurredAt: r.at, unitRef: r.gym, memberName: r.name, status: r.cancelled ? 'cancelled' : 'valid' };
  }
}

describe('convênios: sincronização', () => {
  const setup = () => {
    const { db, cv } = fresh();
    const wh = cv.units().find((u) => u.name === 'Wellhub')!;
    cv.saveUnit({ code: wh.code, name: wh.name, platformId: 'wellhub', externalRef: 'WH-1' }, wh.id);
    return { db, cv };
  };
  const item = (id: string, extra: object = {}) => ({ id, at: '2026-12-18T11:30:00Z', gym: 'WH-1', name: 'Ana', ...extra });

  it('grava, pagina e não duplica ao sincronizar de novo', async () => {
    const { cv } = setup();
    const p1 = new TestProvider([
      { items: [item('a'), item('b')], nextCursor: 'c1', done: false },
      { items: [item('c')], nextCursor: 'c2', done: true },
    ]);
    const run1 = await runSync(cv, p1, 'wellhub', { trigger: 'manual', credentials: null, since: '2026-12-12', until: '2026-12-18' });
    expect(run1).toMatchObject({ status: 'success', received: 3, inserted: 3, duplicates: 0 });
    expect(p1.requests.map((r) => r.cursor)).toEqual([null, 'c1']);
    expect(p1.requests[0].unitRefs).toEqual(['WH-1']);
    const saved = cv.listCheckins({}).rows[0];
    const at = new Date('2026-12-18T11:30:00Z');
    expect(saved.local_date).toBe(`${at.getFullYear()}-12-${String(at.getDate()).padStart(2, '0')}`);
    expect(saved.local_time).toBe(`${String(at.getHours()).padStart(2, '0')}:30`);

    const p2 = new TestProvider([{ items: [item('a'), item('b', { cancelled: true }), item('d')], nextCursor: null, done: true }]);
    const run2 = await runSync(cv, p2, 'wellhub', { trigger: 'manual', credentials: null });
    expect(p2.requests[0].cursor).toBe('c2');
    expect(run2).toMatchObject({ status: 'success', received: 3, inserted: 1, updated: 1, duplicates: 1 });
    expect(cv.listCheckins({})).toMatchObject({ total: 4, valid: 3, cancelled: 1 });
  });

  it('registra avisos de itens inválidos e de unidade desconhecida', async () => {
    const { cv } = setup();
    const p = new TestProvider([{ items: [item('a'), { at: 'x', gym: 'WH-1' }, item('z', { gym: 'OUTRA' })], nextCursor: null, done: true }]);
    const run = await runSync(cv, p, 'wellhub', { trigger: 'manual', credentials: null });
    expect(run).toMatchObject({ status: 'partial', received: 3, inserted: 1, errors_count: 2 });
    expect(cv.syncErrors(run.id).map((e) => [e.level, e.code])).toEqual([
      ['warning', 'normalize_failed'],
      ['warning', 'unknown_unit'],
    ]);
  });

  it('registra falha da consulta sem expor credenciais', async () => {
    const { cv } = setup();
    const p = new TestProvider([new Error('401 token abc123secret recusado')]);
    const run = await runSync(cv, p, 'wellhub', { trigger: 'manual', credentials: { token: 'abc123secret' } });
    expect(run.status).toBe('error');
    expect(run.message).not.toContain('abc123secret');
    const [err] = cv.syncErrors(run.id);
    expect(err).toMatchObject({ level: 'error', code: 'fetch_failed' });
    expect(err.detail).toContain('***');
    expect(err.detail).not.toContain('abc123secret');
    expect(cv.syncRuns()).toHaveLength(1);
  });

  it('o banco recusa o mesmo id externo duas vezes', () => {
    const { db } = setup();
    const ins = db.prepare(`INSERT INTO cv_checkins(uid, unit_id, platform_id, local_date, local_time, source, external_id) VALUES (?, 3, 'wellhub', '2026-12-18', '10:00', 'api', 'dup')`);
    ins.run('u1');
    expect(() => ins.run('u2')).toThrow(/UNIQUE/);
  });

  it('os provedores oficiais ainda não estão disponíveis e não fazem chamadas', async () => {
    const reg = createRegistry();
    for (const p of Object.values(reg)) {
      expect(p.available).toBe(false);
      await expect(p.fetchPage({} as FetchRequest)).rejects.toThrow(/documentação oficial/);
    }
  });
});
