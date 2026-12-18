// Montagem do relatório de fechamento: agrupamento por fornecedor > categoria,
// resumos por categoria e por dia, e formatos de saída (texto WhatsApp, CSV, HTML/PDF).
import type { Report, ReportKind, ReportSupplier, Sale, Totals } from './types';
import { brDate, formatQty, money } from './format';
import { BRAND } from './brand';

export const emptyTotals = (): Totals => ({ count: 0, quantity: 0, gross: 0, discount: 0, net: 0 });

function add(t: Totals, s: Sale) {
  t.count += 1;
  t.quantity += s.quantity;
  t.gross += s.gross;
  t.discount += s.discount;
  t.net += s.net;
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'pt-BR');

export function buildReport(kind: ReportKind, start: string, end: string, title: string, rows: Sale[], generatedAt = new Date().toISOString()): Report {
  const suppliers = new Map<number, ReportSupplier>();
  const byCategory = new Map<string, Totals & { name: string }>();
  const byDay = new Map<string, Totals & { date: string }>();
  const totals = emptyTotals();

  for (const r of rows) {
    let sup = suppliers.get(r.supplier_id);
    if (!sup) {
      sup = { id: r.supplier_id, name: r.supplier_name, categories: [], ...emptyTotals() };
      suppliers.set(r.supplier_id, sup);
    }
    let cat = sup.categories.find((c) => c.name === r.category_name);
    if (!cat) {
      cat = { name: r.category_name, items: [], ...emptyTotals() };
      sup.categories.push(cat);
    }
    cat.items.push(r);
    add(cat, r);
    add(sup, r);
    add(totals, r);

    let c = byCategory.get(r.category_name);
    if (!c) byCategory.set(r.category_name, (c = { name: r.category_name, ...emptyTotals() }));
    add(c, r);

    let d = byDay.get(r.sale_date);
    if (!d) byDay.set(r.sale_date, (d = { date: r.sale_date, ...emptyTotals() }));
    add(d, r);
  }

  const sups = [...suppliers.values()].sort(byName);
  for (const s of sups) {
    s.categories.sort(byName);
    for (const c of s.categories) c.items.sort((a, b) => a.sale_date.localeCompare(b.sale_date) || a.product.localeCompare(b.product, 'pt-BR') || a.id - b.id);
  }

  return {
    kind,
    start,
    end,
    title,
    generatedAt,
    suppliers: sups,
    byCategory: [...byCategory.values()].sort(byName),
    byDay: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
    totals,
  };
}

export const periodLabel = (r: Pick<Report, 'start' | 'end'>) =>
  r.start === r.end ? brDate(r.start) : `${brDate(r.start)} a ${brDate(r.end)}`;

/** Texto para copiar e colar no WhatsApp. */
export function reportText(r: Report): string {
  const showDate = r.start !== r.end;
  const lines: string[] = [];
  lines.push(`*${r.title.toUpperCase()}*`);
  lines.push(`Período: ${periodLabel(r)}`);
  lines.push('');
  for (const s of r.suppliers) {
    lines.push(`*${s.name.toUpperCase()}*`);
    for (const c of s.categories) {
      lines.push(`  _${c.name}_`);
      for (const i of c.items) {
        const disc = i.discount ? ` — desc. ${money(i.discount)}` : '';
        const d = showDate ? `${brDate(i.sale_date).slice(0, 5)} ` : '';
        lines.push(`    ${d}${i.product} — ${formatQty(i.quantity)} × ${money(i.unit_price)}${disc} = ${money(i.net)}`);
      }
    }
    if (s.discount) lines.push(`  Bruto ${money(s.gross)} | Descontos ${money(s.discount)}`);
    lines.push(`  *A repassar a ${s.name}: ${money(s.net)}*`);
    lines.push('');
  }
  if (r.suppliers.length > 1) {
    lines.push('*RESUMO DE REPASSES*');
    for (const s of r.suppliers) lines.push(`  ${s.name}: ${money(s.net)}`);
    lines.push('');
  }
  lines.push(`Itens vendidos: ${formatQty(r.totals.quantity)} (${r.totals.count} lançamento(s))`);
  if (r.totals.discount) lines.push(`Bruto ${money(r.totals.gross)} | Descontos ${money(r.totals.discount)}`);
  lines.push(`*TOTAL GERAL: ${money(r.totals.net)}*`);
  return lines.join('\n');
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvMoney = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

/** CSV no padrão do Excel brasileiro (separador ";" e vírgula decimal). */
export function reportCsv(r: Report): string {
  const header = ['Data', 'Fornecedor', 'Categoria', 'Produto', 'Quantidade', 'Valor unitário', 'Bruto', 'Desconto', 'Líquido (a repassar)', 'Observações'];
  const out = [header.join(';')];
  for (const s of r.suppliers)
    for (const c of s.categories)
      for (const i of c.items)
        out.push([brDate(i.sale_date), s.name, c.name, i.product, String(i.quantity).replace('.', ','), csvMoney(i.unit_price), csvMoney(i.gross), csvMoney(i.discount), csvMoney(i.net), i.notes || ''].map(csvCell).join(';'));
  out.push('');
  out.push(['Resumo por fornecedor', '', '', '', 'Quantidade', '', 'Bruto', 'Desconto', 'A repassar'].join(';'));
  for (const s of r.suppliers) out.push(['', s.name, '', '', String(s.quantity).replace('.', ','), '', csvMoney(s.gross), csvMoney(s.discount), csvMoney(s.net)].map(csvCell).join(';'));
  out.push(['TOTAL', '', '', '', String(r.totals.quantity).replace('.', ','), '', csvMoney(r.totals.gross), csvMoney(r.totals.discount), csvMoney(r.totals.net)].join(';'));
  return '\uFEFF' + out.join('\r\n') + '\r\n';
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Documento HTML imprimível (usado para gerar o PDF). */
export function reportHtml(r: Report, opts: { logo?: string } = {}): string {
  const showDate = r.start !== r.end;
  const supplierBlocks = r.suppliers
    .map(
      (s) => `
  <section class="sup">
    <h2>${esc(s.name)}<span>A repassar: ${money(s.net)}</span></h2>
    <table>
      <thead><tr>${showDate ? '<th>Data</th>' : ''}<th>Categoria</th><th>Produto</th><th class="r">Qtd.</th><th class="r">Unitário</th><th class="r">Bruto</th><th class="r">Desconto</th><th class="r">Líquido</th></tr></thead>
      <tbody>
      ${s.categories
        .map((c) =>
          c.items
            .map(
              (i) => `<tr>${showDate ? `<td>${brDate(i.sale_date)}</td>` : ''}<td>${esc(c.name)}</td><td>${esc(i.product)}</td><td class="r">${formatQty(i.quantity)}</td><td class="r">${money(i.unit_price)}</td><td class="r">${money(i.gross)}</td><td class="r">${i.discount ? money(i.discount) : '—'}</td><td class="r">${money(i.net)}</td></tr>`,
            )
            .join(''),
        )
        .join('')}
      </tbody>
      <tfoot><tr><td colspan="${showDate ? 3 : 2}">Subtotal ${esc(s.name)}</td><td class="r">${formatQty(s.quantity)}</td><td></td><td class="r">${money(s.gross)}</td><td class="r">${money(s.discount)}</td><td class="r">${money(s.net)}</td></tr></tfoot>
    </table>
  </section>`,
    )
    .join('');

  const summary = r.suppliers.map((s) => `<tr><td>${esc(s.name)}</td><td class="r">${s.count}</td><td class="r">${formatQty(s.quantity)}</td><td class="r">${money(s.gross)}</td><td class="r">${money(s.discount)}</td><td class="r"><b>${money(s.net)}</b></td></tr>`).join('');
  const cats = r.byCategory.map((c) => `<tr><td>${esc(c.name)}</td><td class="r">${formatQty(c.quantity)}</td><td class="r">${money(c.net)}</td></tr>`).join('');
  const days = r.byDay.length > 1 ? `<div><h3>Por dia</h3><table><thead><tr><th>Data</th><th class="r">Lanç.</th><th class="r">Líquido</th></tr></thead><tbody>${r.byDay.map((d) => `<tr><td>${brDate(d.date)}</td><td class="r">${d.count}</td><td class="r">${money(d.net)}</td></tr>`).join('')}</tbody></table></div>` : '';

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(r.title)}</title><style>
  *{box-sizing:border-box}body{font-family:'Segoe UI',Arial,sans-serif;color:#1f2937;margin:0;font-size:11px}
  header{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #f97316;padding-bottom:10px;margin-bottom:16px}
  h1{font-size:20px;margin:0}.brand{display:flex;align-items:center;gap:12px}.brand img{width:52px;height:52px}.brand small{display:block;font-size:10px;color:#6b7280;margin-bottom:2px}header p{margin:4px 0 0;color:#6b7280}.total{text-align:right}.total b{display:block;font-size:20px;color:#15803d}
  h2{font-size:13px;margin:18px 0 6px;display:flex;justify-content:space-between;background:#fff7ed;padding:6px 8px;border-left:4px solid #f97316}h2 span{color:#15803d}
  h3{font-size:12px;margin:16px 0 6px}table{width:100%;border-collapse:collapse}th{text-align:left;font-size:10px;font-weight:500;color:#6b7280;border-bottom:1px solid #d1d5db;padding:5px 6px}
  td{padding:5px 6px;border-bottom:1px solid #eef0f3}tfoot td{font-weight:700;border-top:1px solid #9ca3af;background:#f9fafb}.r{text-align:right;white-space:nowrap}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}.sup{break-inside:auto}tr{break-inside:avoid}footer{margin-top:20px;color:#9ca3af;font-size:9px;text-align:center}
  </style></head><body>
  <header><div class="brand">${opts.logo ? `<img src="${opts.logo}" alt="">` : ''}<div><small>${esc(BRAND.name)} · ${esc(BRAND.place)}</small><h1>${esc(r.title)}</h1><p>Período: ${periodLabel(r)} · ${r.totals.count} lançamento(s) · ${formatQty(r.totals.quantity)} item(ns)</p></div></div>
  <div class="total">Total geral<b>${money(r.totals.net)}</b></div></header>
  <h3>Resumo de repasses por fornecedor</h3>
  <table><thead><tr><th>Fornecedor</th><th class="r">Lanç.</th><th class="r">Qtd.</th><th class="r">Bruto</th><th class="r">Descontos</th><th class="r">A repassar</th></tr></thead><tbody>${summary}</tbody>
  <tfoot><tr><td>Total</td><td class="r">${r.totals.count}</td><td class="r">${formatQty(r.totals.quantity)}</td><td class="r">${money(r.totals.gross)}</td><td class="r">${money(r.totals.discount)}</td><td class="r">${money(r.totals.net)}</td></tr></tfoot></table>
  <div class="grid"><div><h3>Por categoria</h3><table><thead><tr><th>Categoria</th><th class="r">Qtd.</th><th class="r">Líquido</th></tr></thead><tbody>${cats}</tbody></table></div>${days}</div>
  ${supplierBlocks}
  <footer>Gerado em ${new Date(r.generatedAt).toLocaleString('pt-BR')} · ${esc(BRAND.name)} · Fechamento de Vendas</footer>
  </body></html>`;
}
