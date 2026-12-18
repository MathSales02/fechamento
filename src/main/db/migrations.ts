import type Database from 'better-sqlite3';

/**
 * Migrations versionadas via PRAGMA user_version.
 * NUNCA altere uma migration já publicada: adicione uma nova ao final.
 *
 * v1 = schema original do MVP (idêntico ao da versão 1.0.0, por isso usa IF NOT EXISTS:
 *      bancos criados pela 1.0.0 têm user_version = 0 mas já possuem essas tabelas).
 * v2 = valores bruto/líquido gravados em centavos inteiros, status ativo/inativo,
 *      updated_at, índices e saneamento de vendas órfãs.
 * v3 = módulo Gestão de Convênios (tabelas cv_*). Só adiciona tabelas: nada do módulo de vendas muda,
 *      e não há chave estrangeira entre os dois módulos.
 */
const migrations: ((db: Database.Database) => void)[] = [
  // v1
  (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS suppliers(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS sales(
        id INTEGER PRIMARY KEY, sale_date TEXT NOT NULL, product TEXT NOT NULL,
        supplier_id INTEGER NOT NULL, category_id INTEGER NOT NULL,
        quantity REAL NOT NULL, unit_price INTEGER NOT NULL, discount INTEGER NOT NULL DEFAULT 0,
        notes TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(supplier_id) REFERENCES suppliers(id), FOREIGN KEY(category_id) REFERENCES categories(id));
    `);
  },
  // v2
  (db) => {
    db.exec(`
      ALTER TABLE suppliers ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE categories ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE sales ADD COLUMN gross INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sales ADD COLUMN net INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sales ADD COLUMN updated_at TEXT;
      UPDATE sales SET gross = CAST(ROUND(quantity * unit_price) AS INTEGER);
      UPDATE sales SET discount = MIN(MAX(discount, 0), gross);
      UPDATE sales SET net = gross - discount;
      UPDATE sales SET notes = '' WHERE notes IS NULL;
      CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(sale_date);
      CREATE INDEX IF NOT EXISTS idx_sales_supplier_date ON sales(supplier_id, sale_date);
      CREATE INDEX IF NOT EXISTS idx_sales_category ON sales(category_id);
    `);
    // Na v1 as chaves estrangeiras não eram verificadas: vendas com fornecedor/categoria
    // inexistente ficavam invisíveis em todos os relatórios. Recuperamos essas vendas.
    const fix = (table: 'suppliers' | 'categories', col: 'supplier_id' | 'category_id', label: string) => {
      const orphans = db.prepare(`SELECT COUNT(*) n FROM sales WHERE ${col} NOT IN (SELECT id FROM ${table})`).get() as { n: number };
      if (!orphans.n) return;
      db.prepare(`INSERT OR IGNORE INTO ${table}(name, active) VALUES (?, 0)`).run(label);
      const { id } = db.prepare(`SELECT id FROM ${table} WHERE name = ?`).get(label) as { id: number };
      db.prepare(`UPDATE sales SET ${col} = ? WHERE ${col} NOT IN (SELECT id FROM ${table})`).run(id);
    };
    fix('suppliers', 'supplier_id', '(Fornecedor não identificado)');
    fix('categories', 'category_id', '(Categoria não identificada)');
  },
  // v3 — Gestão de Convênios
  (db) => {
    db.exec(`
      CREATE TABLE cv_platforms(id TEXT PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0);
      INSERT INTO cv_platforms(id, name, sort) VALUES ('totalpass', 'TotalPass', 1), ('wellhub', 'Wellhub', 2);

      CREATE TABLE cv_units(
        id INTEGER PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL UNIQUE,
        platform_id TEXT NOT NULL REFERENCES cv_platforms(id),
        day_from INTEGER CHECK (day_from BETWEEN 1 AND 31),
        day_to INTEGER CHECK (day_to BETWEEN 1 AND 31),
        external_ref TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT);
      -- TotalPass alterna: dias 1 a 15 na Arena Gym, 16 a 31 na Arena CrossFit.
      INSERT INTO cv_units(code, name, platform_id, day_from, day_to) VALUES
        ('01', 'Arena Gym', 'totalpass', 1, 15),
        ('02', 'Arena CrossFit', 'totalpass', 16, 31),
        ('03', 'Wellhub', 'wellhub', NULL, NULL);

      CREATE TABLE cv_sync_runs(
        id INTEGER PRIMARY KEY,
        platform_id TEXT NOT NULL REFERENCES cv_platforms(id),
        trigger TEXT NOT NULL CHECK (trigger IN ('manual','scheduled')),
        started_at TEXT NOT NULL,
        finished_at TEXT,
        range_start TEXT,
        range_end TEXT,
        status TEXT NOT NULL CHECK (status IN ('running','success','partial','error')),
        received INTEGER NOT NULL DEFAULT 0,
        inserted INTEGER NOT NULL DEFAULT 0,
        updated INTEGER NOT NULL DEFAULT 0,
        duplicates INTEGER NOT NULL DEFAULT 0,
        message TEXT NOT NULL DEFAULT '');
      CREATE INDEX idx_cv_runs_platform ON cv_sync_runs(platform_id, started_at);

      CREATE TABLE cv_sync_errors(
        id INTEGER PRIMARY KEY,
        run_id INTEGER NOT NULL REFERENCES cv_sync_runs(id) ON DELETE CASCADE,
        level TEXT NOT NULL CHECK (level IN ('error','warning')),
        code TEXT NOT NULL DEFAULT '',
        message TEXT NOT NULL,
        detail TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
      CREATE INDEX idx_cv_errors_run ON cv_sync_errors(run_id);

      CREATE TABLE cv_checkins(
        id INTEGER PRIMARY KEY,
        uid TEXT NOT NULL UNIQUE,
        unit_id INTEGER NOT NULL REFERENCES cv_units(id),
        platform_id TEXT NOT NULL REFERENCES cv_platforms(id),
        local_date TEXT NOT NULL,
        local_time TEXT NOT NULL,
        occurred_at TEXT,
        member_name TEXT NOT NULL DEFAULT '',
        member_ref TEXT NOT NULL DEFAULT '',
        plan TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL CHECK (source IN ('manual','import','api')),
        external_id TEXT,
        status TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid','cancelled')),
        sync_run_id INTEGER REFERENCES cv_sync_runs(id),
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT);
      -- Um check-in vindo de integração nunca entra duas vezes.
      CREATE UNIQUE INDEX ux_cv_checkins_external ON cv_checkins(platform_id, external_id) WHERE external_id IS NOT NULL;
      CREATE INDEX idx_cv_checkins_date ON cv_checkins(local_date, unit_id);
      CREATE INDEX idx_cv_checkins_unit ON cv_checkins(unit_id, local_date);

      -- Configuração não secreta das integrações. Credenciais NUNCA ficam no banco.
      CREATE TABLE cv_integration_settings(
        platform_id TEXT PRIMARY KEY REFERENCES cv_platforms(id),
        enabled INTEGER NOT NULL DEFAULT 0,
        settings_json TEXT NOT NULL DEFAULT '{}',
        last_cursor TEXT,
        updated_at TEXT);
      INSERT INTO cv_integration_settings(platform_id) VALUES ('totalpass'), ('wellhub');
    `);
  },
];

export const SCHEMA_VERSION = migrations.length;

export function migrate(db: Database.Database): number {
  const current = db.pragma('user_version', { simple: true }) as number;
  if (current > SCHEMA_VERSION) {
    throw new Error(`O banco de dados foi criado por uma versão mais nova do aplicativo (schema ${current}). Atualize o aplicativo.`);
  }
  for (let v = current; v < SCHEMA_VERSION; v++) {
    db.transaction(() => {
      migrations[v](db);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
  return SCHEMA_VERSION;
}

const DEFAULT_SUPPLIERS = ['Tchu (Dono)', 'João (Acesso Suplementos)', 'Skull (Skull Suplementos)'];
const DEFAULT_CATEGORIES = ['Proteínas', 'Creatinas', 'Pré-treinos', 'Aminoácidos', 'Vitaminas e minerais', 'Termogênicos', 'Acessórios', 'Outros'];

/** Cadastros iniciais, apenas em banco vazio (não recria itens que o usuário excluiu). */
export function seed(db: Database.Database) {
  const tx = db.transaction(() => {
    const s = db.prepare('SELECT COUNT(*) n FROM suppliers').get() as { n: number };
    if (!s.n) {
      const ins = db.prepare('INSERT INTO suppliers(name) VALUES (?)');
      DEFAULT_SUPPLIERS.forEach((n) => ins.run(n));
    }
    const c = db.prepare('SELECT COUNT(*) n FROM categories').get() as { n: number };
    if (!c.n) {
      const ins = db.prepare('INSERT INTO categories(name) VALUES (?)');
      DEFAULT_CATEGORIES.forEach((n) => ins.run(n));
    }
  });
  tx();
}

/** Abre/prepara uma conexão: pragmas de integridade, migrations e dados iniciais. */
export function prepareDatabase(db: Database.Database) {
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON');
  migrate(db);
  seed(db);
}
