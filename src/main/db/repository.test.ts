import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { prepareDatabase, SCHEMA_VERSION } from './migrations';
import { createRepository, UserError } from './repository';
import { autoBackup, createBackup, listBackups, replaceDatabaseFile, validateBackupFile } from './backup';
import { reportCsv, reportText } from '../../shared/report';

const fresh = () => {
  const db = new Database(':memory:');
  prepareDatabase(db);
  return { db, repo: createRepository(db) };
};

const base = { date: '2026-12-18', product: 'Whey 900g', supplierId: 1, categoryId: 1, quantity: 2, unitPrice: 129.9, discount: 10, notes: '' };

describe('migrations', () => {
  it('cria banco novo com cadastros iniciais', () => {
    const { db, repo } = fresh();
    expect(db.pragma('user_version', { simple: true })).toBe(SCHEMA_VERSION);
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    const { suppliers, categories } = repo.lookups();
    expect(suppliers.map((s) => s.name)).toContain('Tchu (Dono)');
    expect(categories).toHaveLength(8);
  });

  it('migra banco da versão 1.0.0 preservando e corrigindo os dados', () => {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = OFF'); // simula dados órfãos gravados por outra ferramenta
    // Schema e dados exatamente como a versão 1.0.0 gravava (user_version = 0).
    db.exec(`CREATE TABLE suppliers(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
      CREATE TABLE categories(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
      CREATE TABLE sales(id INTEGER PRIMARY KEY, sale_date TEXT NOT NULL, product TEXT NOT NULL, supplier_id INTEGER NOT NULL, category_id INTEGER NOT NULL, quantity REAL NOT NULL, unit_price INTEGER NOT NULL, discount INTEGER NOT NULL DEFAULT 0, notes TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(supplier_id) REFERENCES suppliers(id), FOREIGN KEY(category_id) REFERENCES categories(id));
      INSERT INTO suppliers(name) VALUES ('Skull');
      INSERT INTO categories(name) VALUES ('Creatinas');
      INSERT INTO sales(sale_date,product,supplier_id,category_id,quantity,unit_price,discount) VALUES ('2026-12-01','Creatina',1,1,0.33,1999,0);
      INSERT INTO sales(sale_date,product,supplier_id,category_id,quantity,unit_price,discount,notes) VALUES ('2026-12-02','Órfã',99,1,1,1000,100,NULL);`);
    prepareDatabase(db);
    const repo = createRepository(db);
    const page = repo.listSales({});
    expect(page.rows).toHaveLength(2); // a venda órfã volta a aparecer
    const creatina = page.rows.find((r) => r.product === 'Creatina')!;
    expect(creatina.gross).toBe(660);
    expect(creatina.net).toBe(660);
    expect(page.totals.net).toBe(660 + 900);
    // não recria cadastros padrão num banco que já tinha dados
    expect(repo.lookups().suppliers.map((s) => s.name)).toEqual(['(Fornecedor não identificado)', 'Skull']);
  });

  it('recusa banco de versão mais nova', () => {
    const db = new Database(':memory:');
    db.pragma('user_version = 999');
    expect(() => prepareDatabase(db)).toThrow(/versão mais nova/);
  });
});

describe('vendas', () => {
  let repo: ReturnType<typeof fresh>['repo'];
  beforeEach(() => ({ repo } = fresh()));

  it('calcula bruto, desconto e líquido em centavos', () => {
    const { id } = repo.saveSale(base);
    const s = repo.getSale(id)!;
    expect([s.unit_price, s.gross, s.discount, s.net]).toEqual([12990, 25980, 1000, 24980]);
  });

  it('valida no servidor', () => {
    expect(() => repo.saveSale({ ...base, supplierId: 999 })).toThrow(UserError);
    expect(() => repo.saveSale({ ...base, categoryId: 0 })).toThrow(/categoria/);
    expect(() => repo.saveSale({ ...base, date: '2026-13-01' })).toThrow(/data/);
    expect(() => repo.saveSale({ ...base, product: '   ' })).toThrow(/produto/);
    expect(() => repo.saveSale({ ...base, quantity: 0 })).toThrow(/quantidade/);
    expect(() => repo.saveSale({ ...base, discount: 300 })).toThrow(/desconto/);
    expect(() => repo.saveSale({ ...base, discount: -1 })).toThrow(/negativo/);
  });

  it('desconto igual ao bruto é permitido (brinde)', () => {
    const { id } = repo.saveSale({ ...base, quantity: 1, unitPrice: 50, discount: 50 });
    expect(repo.getSale(id)!.net).toBe(0);
  });

  it('edita uma venda recalculando os valores', () => {
    const { id } = repo.saveSale(base);
    repo.saveSale({ ...base, quantity: 1, discount: 0 }, id);
    const s = repo.getSale(id)!;
    expect(s.net).toBe(12990);
    expect(s.updated_at).not.toBeNull();
    expect(() => repo.saveSale(base, 9999)).toThrow(/não encontrado/);
  });

  it('filtra, busca e totaliza no banco (sem limite de 500)', () => {
    for (let i = 0; i < 620; i++) repo.saveSale({ ...base, product: `P${i}`, quantity: 1, unitPrice: 1, discount: 0, supplierId: (i % 3) + 1 });
    const all = repo.listSales({ limit: 50 });
    expect(all.rows).toHaveLength(50);
    expect(all.totals.count).toBe(620);
    expect(all.totals.net).toBe(62000);
    expect(repo.listSales({ supplierId: 2 }).totals.count).toBe(207);
    expect(repo.listSales({ query: 'P61' }).totals.count).toBe(11); // P61, P610..P619
    expect(repo.listSales({ query: '100%' }).totals.count).toBe(0); // curingas escapados
  });

  it('painel usa o dia local e totais completos', () => {
    repo.saveSale({ ...base, date: '2026-12-18' });
    repo.saveSale({ ...base, date: '2026-12-01' });
    repo.saveSale({ ...base, date: '2026-11-30' });
    const d = repo.dashboard(new Date(2026, 11, 18, 22, 30));
    expect(d.today.count).toBe(1);
    expect(d.month.count).toBe(2);
    expect(d.month.net).toBe(2 * 24980);
    expect(d.allTime.count).toBe(3);
    expect(d.monthBySupplier[0]).toMatchObject({ supplier_id: 1, net: 2 * 24980 });
  });
});

describe('cadastros', () => {
  it('renomeia, desativa e só exclui sem lançamentos', () => {
    const { repo } = fresh();
    repo.addLookup('suppliers', '  Nova   Loja ');
    expect(() => repo.addLookup('suppliers', 'nova loja')).toThrow(/Já existe/);
    const nova = repo.lookups().suppliers.find((s) => s.name === 'Nova Loja')!;
    repo.saveSale({ ...base, supplierId: nova.id });
    expect(() => repo.deleteLookup('suppliers', nova.id)).toThrow(/não pode ser excluído/);
    repo.updateLookup('suppliers', nova.id, { name: 'Loja Nova', active: false });
    const updated = repo.lookups().suppliers.find((s) => s.id === nova.id)!;
    expect(updated).toMatchObject({ name: 'Loja Nova', active: 0, sales_count: 1 });
    expect(repo.listSales({}).rows[0].supplier_name).toBe('Loja Nova'); // histórico preservado
    repo.addLookup('categories', 'Snacks');
    const snacks = repo.lookups().categories.find((c) => c.name === 'Snacks')!;
    repo.deleteLookup('categories', snacks.id);
    expect(repo.lookups().categories.some((c) => c.name === 'Snacks')).toBe(false);
  });
});

describe('relatórios', () => {
  it('fechamento mensal agrupado por fornecedor com valor a repassar', () => {
    const { repo } = fresh();
    repo.saveSale({ ...base, supplierId: 1, categoryId: 1, date: '2026-12-05' }); // 249,80
    repo.saveSale({ ...base, supplierId: 1, categoryId: 2, date: '2026-12-06', quantity: 1, unitPrice: 80, discount: 0 }); // 80,00
    repo.saveSale({ ...base, supplierId: 2, categoryId: 1, date: '2026-12-06', quantity: 3, unitPrice: 10, discount: 5 }); // 25,00
    repo.saveSale({ ...base, supplierId: 2, date: '2027-01-01' }); // fora do período
    const r = repo.report({ kind: 'monthly', month: '2026-12' });
    expect([r.start, r.end]).toEqual(['2026-12-01', '2026-12-31']);
    expect(r.totals).toMatchObject({ count: 3, gross: 25980 + 8000 + 3000, discount: 1000 + 500, net: 24980 + 8000 + 2500 });
    const bySup = Object.fromEntries(r.suppliers.map((s) => [s.id, s.net]));
    expect(bySup).toEqual({ 1: 32980, 2: 2500 });
    // soma dos repasses = total geral
    expect(r.suppliers.reduce((a, s) => a + s.net, 0)).toBe(r.totals.net);
    expect(r.byDay.map((d) => d.date)).toEqual(['2026-12-05', '2026-12-06']);
    const text = reportText(r);
    expect(text).toContain('A repassar a Tchu (Dono): R$');
    expect(text).toContain('TOTAL GERAL');
    const csv = reportCsv(r);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('329,80');
  });

  it('fechamento diário e filtro por fornecedor', () => {
    const { repo } = fresh();
    repo.saveSale({ ...base, supplierId: 1 });
    repo.saveSale({ ...base, supplierId: 2 });
    repo.saveSale({ ...base, date: '2026-12-17' });
    expect(repo.report({ kind: 'daily', date: '2026-12-18' }).totals.count).toBe(2);
    expect(repo.report({ kind: 'daily', date: '2026-12-18', supplierId: 2 }).suppliers.map((s) => s.id)).toEqual([2]);
    expect(() => repo.report({ kind: 'custom', start: '2026-12-10', end: '2026-12-01' })).toThrow(UserError);
  });
});

describe('backup e restauração', () => {
  it('gera backup válido, rotaciona os automáticos e restaura', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-'));
    const dbFile = path.join(dir, 'main.sqlite');
    const db = new Database(dbFile);
    prepareDatabase(db);
    const repo = createRepository(db);
    repo.saveSale(base);

    const bk = await createBackup(db, path.join(dir, 'backups', 'manual.sqlite'));
    expect(validateBackupFile(bk).sales).toBe(1);

    for (let d = 1; d <= 5; d++) await autoBackup(db, path.join(dir, 'backups'), 3, new Date(2026, 11, d));
    const autos = listBackups(path.join(dir, 'backups')).filter((b) => b.name.startsWith('auto-')).map((b) => b.name).sort();
    expect(autos).toEqual(['auto-2026-12-03.sqlite', 'auto-2026-12-04.sqlite', 'auto-2026-12-05.sqlite']);

    repo.saveSale(base);
    expect(repo.listSales({}).totals.count).toBe(2);
    db.close();
    replaceDatabaseFile(bk, dbFile);
    const reopened = new Database(dbFile);
    prepareDatabase(reopened);
    expect(createRepository(reopened).listSales({}).totals.count).toBe(1);
    reopened.close();

    const junk = path.join(dir, 'junk.sqlite');
    fs.writeFileSync(junk, 'não é um banco');
    expect(() => validateBackupFile(junk)).toThrow(UserError);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
