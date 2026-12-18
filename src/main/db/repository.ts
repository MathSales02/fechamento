import type Database from 'better-sqlite3';
import type { Dashboard, Option, Report, ReportRequest, Sale, SaleInput, SalesPage, SalesQuery, SupplierTotal, Totals } from '../../shared/types';
import { grossCents, isValidDate, isValidMonth, localDate, localMonth, monthLabel, monthRange, toCents } from '../../shared/format';
import { buildReport } from '../../shared/report';

/** Erro de validação com mensagem amigável, exibida diretamente ao usuário. */
export class UserError extends Error {}

const SALE_SELECT = `SELECT s.id, s.sale_date, s.product, s.supplier_id, s.category_id, s.quantity, s.unit_price,
  s.gross, s.discount, s.net, s.notes, s.created_at, s.updated_at, p.name supplier_name, c.name category_name
  FROM sales s JOIN suppliers p ON p.id = s.supplier_id JOIN categories c ON c.id = s.category_id`;

const TOTALS_SELECT = `COUNT(*) count, COALESCE(SUM(s.quantity),0) quantity, COALESCE(SUM(s.gross),0) gross,
  COALESCE(SUM(s.discount),0) discount, COALESCE(SUM(s.net),0) net`;

const MAX_NAME = 80;
const MAX_PRODUCT = 120;
const MAX_NOTES = 500;

function cleanName(name: unknown, what: string): string {
  const n = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  if (!n) throw new UserError(`Informe o nome do ${what}.`);
  if (n.length > MAX_NAME) throw new UserError(`O nome do ${what} deve ter no máximo ${MAX_NAME} caracteres.`);
  return n;
}

export function createRepository(db: Database.Database) {
  const exists = (table: 'suppliers' | 'categories', id: number) => !!db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id);

  function validateSale(v: SaleInput) {
    if (!v || typeof v !== 'object') throw new UserError('Dados da venda inválidos.');
    if (!isValidDate(v.date)) throw new UserError('Informe uma data de venda válida.');
    const product = typeof v.product === 'string' ? v.product.trim().replace(/\s+/g, ' ') : '';
    if (!product) throw new UserError('Informe o nome do produto.');
    if (product.length > MAX_PRODUCT) throw new UserError(`O nome do produto deve ter no máximo ${MAX_PRODUCT} caracteres.`);
    const supplierId = Number(v.supplierId);
    const categoryId = Number(v.categoryId);
    if (!Number.isInteger(supplierId) || !exists('suppliers', supplierId)) throw new UserError('Selecione um fornecedor válido.');
    if (!Number.isInteger(categoryId) || !exists('categories', categoryId)) throw new UserError('Selecione uma categoria válida.');
    const quantity = Number(v.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) throw new UserError('Informe uma quantidade maior que zero.');
    const unitPrice = Number(v.unitPrice);
    if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 10_000_000) throw new UserError('Informe um valor unitário válido.');
    const discountReais = Number(v.discount || 0);
    if (!Number.isFinite(discountReais) || discountReais < 0) throw new UserError('O desconto não pode ser negativo.');
    const unit = toCents(unitPrice);
    const gross = grossCents(quantity, unit);
    const discount = toCents(discountReais);
    if (discount > gross) throw new UserError('O desconto não pode ser maior que o valor bruto da venda.');
    const notes = typeof v.notes === 'string' ? v.notes.trim().slice(0, MAX_NOTES) : '';
    return { date: v.date, product, supplierId, categoryId, quantity: Math.round(quantity * 1000) / 1000, unit, gross, discount, net: gross - discount, notes };
  }

  function buildWhere(q: SalesQuery) {
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (q.query?.trim()) {
      where.push(`(s.product LIKE ? ESCAPE '\\' OR p.name LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR s.notes LIKE ? ESCAPE '\\')`);
      const like = `%${q.query.trim().replace(/[\\%_]/g, (m) => '\\' + m)}%`;
      args.push(like, like, like, like);
    }
    if (q.supplierId) { where.push('s.supplier_id = ?'); args.push(Number(q.supplierId)); }
    if (q.categoryId) { where.push('s.category_id = ?'); args.push(Number(q.categoryId)); }
    if (q.start && isValidDate(q.start)) { where.push('s.sale_date >= ?'); args.push(q.start); }
    if (q.end && isValidDate(q.end)) { where.push('s.sale_date <= ?'); args.push(q.end); }
    return { sql: where.length ? ` WHERE ${where.join(' AND ')}` : '', args };
  }

  const totalsBetween = (start: string, end: string): Totals =>
    db.prepare(`SELECT ${TOTALS_SELECT} FROM sales s WHERE s.sale_date BETWEEN ? AND ?`).get(start, end) as Totals;

  return {
    lookups() {
      const counts = (table: string, col: string) =>
        db.prepare(`SELECT t.id, t.name, t.active, (SELECT COUNT(*) FROM sales s WHERE s.${col} = t.id) sales_count FROM ${table} t ORDER BY t.name COLLATE NOCASE`).all() as Option[];
      return { suppliers: counts('suppliers', 'supplier_id'), categories: counts('categories', 'category_id') };
    },

    dashboard(now = new Date()): Dashboard {
      const today = localDate(now);
      const { start, end } = monthRange(localMonth(now));
      return {
        today: totalsBetween(today, today),
        month: totalsBetween(start, end),
        allTime: db.prepare(`SELECT ${TOTALS_SELECT} FROM sales s`).get() as Totals,
        monthBySupplier: db
          .prepare(`SELECT p.id supplier_id, p.name supplier_name, ${TOTALS_SELECT} FROM sales s JOIN suppliers p ON p.id = s.supplier_id
                    WHERE s.sale_date BETWEEN ? AND ? GROUP BY p.id ORDER BY net DESC`)
          .all(start, end) as SupplierTotal[],
        recent: db.prepare(`${SALE_SELECT} ORDER BY s.sale_date DESC, s.id DESC LIMIT 8`).all() as Sale[],
      };
    },

    listSales(q: SalesQuery = {}): SalesPage {
      const w = buildWhere(q);
      const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 1000);
      const offset = Math.max(Number(q.offset) || 0, 0);
      const rows = db.prepare(`${SALE_SELECT}${w.sql} ORDER BY s.sale_date DESC, s.id DESC LIMIT ? OFFSET ?`).all(...w.args, limit, offset) as Sale[];
      const totals = db
        .prepare(`SELECT ${TOTALS_SELECT} FROM sales s JOIN suppliers p ON p.id = s.supplier_id JOIN categories c ON c.id = s.category_id${w.sql}`)
        .get(...w.args) as Totals;
      return { rows, totals };
    },

    getSale(id: number) {
      return db.prepare(`${SALE_SELECT} WHERE s.id = ?`).get(id) as Sale | undefined;
    },

    saveSale(v: SaleInput, id?: number): { id: number } {
      const s = validateSale(v);
      if (id) {
        const info = db
          .prepare(`UPDATE sales SET sale_date=?, product=?, supplier_id=?, category_id=?, quantity=?, unit_price=?, gross=?, discount=?, net=?, notes=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`)
          .run(s.date, s.product, s.supplierId, s.categoryId, s.quantity, s.unit, s.gross, s.discount, s.net, s.notes, id);
        if (!info.changes) throw new UserError('Lançamento não encontrado. Ele pode ter sido excluído.');
        return { id };
      }
      const info = db
        .prepare(`INSERT INTO sales(sale_date, product, supplier_id, category_id, quantity, unit_price, gross, discount, net, notes) VALUES (?,?,?,?,?,?,?,?,?,?)`)
        .run(s.date, s.product, s.supplierId, s.categoryId, s.quantity, s.unit, s.gross, s.discount, s.net, s.notes);
      return { id: Number(info.lastInsertRowid) };
    },

    deleteSale(id: number) {
      db.prepare('DELETE FROM sales WHERE id = ?').run(id);
    },

    // ---- Cadastros (fornecedores e categorias) ----
    addLookup(table: 'suppliers' | 'categories', name: string) {
      const what = table === 'suppliers' ? 'fornecedor' : 'categoria';
      const n = cleanName(name, what);
      const dup = db.prepare(`SELECT id, active FROM ${table} WHERE name = ? COLLATE NOCASE`).get(n) as { id: number; active: number } | undefined;
      if (dup) {
        if (!dup.active) { db.prepare(`UPDATE ${table} SET active = 1 WHERE id = ?`).run(dup.id); return; }
        throw new UserError(`Já existe ${table === 'suppliers' ? 'um fornecedor' : 'uma categoria'} com esse nome.`);
      }
      db.prepare(`INSERT INTO ${table}(name) VALUES (?)`).run(n);
    },

    updateLookup(table: 'suppliers' | 'categories', id: number, patch: { name?: string; active?: boolean }) {
      if (!exists(table, id)) throw new UserError('Cadastro não encontrado.');
      if (patch.name !== undefined) {
        const n = cleanName(patch.name, table === 'suppliers' ? 'fornecedor' : 'categoria');
        const dup = db.prepare(`SELECT id FROM ${table} WHERE name = ? COLLATE NOCASE AND id <> ?`).get(n, id);
        if (dup) throw new UserError('Já existe um cadastro com esse nome.');
        db.prepare(`UPDATE ${table} SET name = ? WHERE id = ?`).run(n, id);
      }
      if (patch.active !== undefined) db.prepare(`UPDATE ${table} SET active = ? WHERE id = ?`).run(patch.active ? 1 : 0, id);
    },

    deleteLookup(table: 'suppliers' | 'categories', id: number) {
      const col = table === 'suppliers' ? 'supplier_id' : 'category_id';
      const used = db.prepare(`SELECT COUNT(*) n FROM sales WHERE ${col} = ?`).get(id) as { n: number };
      if (used.n) throw new UserError(`Este cadastro possui ${used.n} lançamento(s) e não pode ser excluído. Desative-o para ocultá-lo das novas vendas.`);
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    },

    // ---- Relatórios ----
    report(req: ReportRequest, now = new Date()): Report {
      let start: string, end: string, title: string;
      if (req.kind === 'daily') {
        start = end = isValidDate(req.date) ? req.date : localDate(now);
        title = 'Fechamento diário';
      } else if (req.kind === 'monthly') {
        const m = isValidMonth(req.month) ? req.month : localMonth(now);
        ({ start, end } = monthRange(m));
        title = `Fechamento mensal — ${monthLabel(m)}`;
      } else {
        if (!isValidDate(req.start) || !isValidDate(req.end)) throw new UserError('Informe datas inicial e final válidas.');
        if (req.start > req.end) throw new UserError('A data inicial deve ser anterior ou igual à data final.');
        start = req.start; end = req.end;
        title = 'Fechamento de vendas';
      }
      const args: (string | number)[] = [start, end];
      let extra = '';
      if (req.supplierId) { extra = ' AND s.supplier_id = ?'; args.push(Number(req.supplierId)); }
      const rows = db.prepare(`${SALE_SELECT} WHERE s.sale_date BETWEEN ? AND ?${extra}`).all(...args) as Sale[];
      if (req.supplierId && rows[0]) title += ` — ${rows[0].supplier_name}`;
      return buildReport(req.kind, start, end, title, rows);
    },
  };
}

export type Repository = ReturnType<typeof createRepository>;
