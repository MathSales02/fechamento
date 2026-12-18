import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Copy, FileDown, FileSpreadsheet } from 'lucide-react';
import type { Report, ReportKind, ReportRequest } from '../../shared/types';
import { brDate, formatQty, localDate, localMonth, money } from '../../shared/format';
import { periodLabel, reportText } from '../../shared/report';
import { api } from '../api';
import { Field } from '../components/ui';
import { Receipt } from '../components/Receipt';
import type { Ctx } from '../App';

const KINDS: [ReportKind, string][] = [
  ['daily', 'Diário'],
  ['monthly', 'Mensal'],
  ['custom', 'Período'],
];

export default function Reports({ ctx }: { ctx: Ctx }) {
  const [kind, setKind] = useState<ReportKind>('daily');
  const [date, setDate] = useState(localDate());
  const [month, setMonth] = useState(localMonth());
  const [start, setStart] = useState(localMonth() + '-01');
  const [end, setEnd] = useState(localDate());
  const [supplierId, setSupplierId] = useState('');
  const [report, setReport] = useState<Report | null>(null);
  const [view, setView] = useState<'detail' | 'text'>('detail');
  const [busy, setBusy] = useState(false);

  const req: ReportRequest = useMemo(
    () => ({ kind, date, month, start, end, supplierId: Number(supplierId) || null }),
    [kind, date, month, start, end, supplierId],
  );

  useEffect(() => {
    if (kind === 'custom' && (!start || !end || start > end)) return;
    api.report(req).then(setReport).catch(ctx.fail);
  }, [req, ctx.version]);

  const text = useMemo(() => (report ? reportText(report) : ''), [report]);

  const run = async (fn: () => Promise<string | null>, ok: string) => {
    setBusy(true);
    try { if (await fn()) ctx.notify(ok); } catch (e) { ctx.fail(e); } finally { setBusy(false); }
  };

  return (
    <section className="panel">
      <div className="panelHead">
        <div><h3>Fechamento</h3><p>O líquido de cada fornecedor é o valor a repassar</p></div>
      </div>
      <div className="segmented">
        {KINDS.map(([k, label]) => <button key={k} className={kind === k ? 'active' : ''} onClick={() => setKind(k)}>{label}</button>)}
      </div>
      <div className="reportFilters">
        {kind === 'daily' && <Field label="Dia"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>}
        {kind === 'monthly' && <Field label="Mês"><input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></Field>}
        {kind === 'custom' && (
          <>
            <Field label="Data inicial"><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
            <Field label="Data final"><input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          </>
        )}
        <Field label="Fornecedor">
          <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">Todos os fornecedores</option>
            {ctx.lookups.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
      </div>
      {kind === 'custom' && start > end && <p className="formError">A data inicial deve ser anterior ou igual à data final.</p>}

      {report && report.totals.count > 0 ? (
        <>
          <div className="reportTop">
            <Receipt
              title={report.title.replace(/^Fechamento /, 'Fechamento ').split(' — ')[0]}
              period={periodLabel(report)}
              lines={report.suppliers.map((s) => ({ key: s.id, label: s.name, meta: `${s.count} ${s.count === 1 ? 'lançamento' : 'lançamentos'}${s.discount ? ` · descontos ${money(s.discount)}` : ''}`, cents: s.net }))}
              total={report.totals.net}
            />
            <dl className="facts">
              <div><dt>Bruto</dt><dd className="figure">{money(report.totals.gross)}</dd></div>
              <div><dt>Descontos</dt><dd className="figure">{money(report.totals.discount)}</dd></div>
              <div><dt>Lançamentos</dt><dd className="figure">{report.totals.count}</dd></div>
              <div><dt>Itens</dt><dd className="figure">{formatQty(report.totals.quantity)}</dd></div>
            </dl>
          </div>
          <div className="reportActions">
            <button className="primary" onClick={async () => { await navigator.clipboard.writeText(text); ctx.notify('Relatório copiado, é só colar no WhatsApp'); }}><Copy size={16} strokeWidth={1.75} /> Copiar para WhatsApp</button>
            <button className="secondary" disabled={busy} onClick={() => run(() => api.exportPdf(req), 'PDF salvo')}><FileDown size={16} strokeWidth={1.75} /> Salvar PDF</button>
            <button className="secondary" disabled={busy} onClick={() => run(() => api.exportCsv(req), 'Planilha CSV salva')}><FileSpreadsheet size={16} strokeWidth={1.75} /> Exportar CSV (Excel)</button>
            <div className="spacer" />
            <div className="segmented small">
              <button className={view === 'detail' ? 'active' : ''} onClick={() => setView('detail')}>Detalhado</button>
              <button className={view === 'text' ? 'active' : ''} onClick={() => setView('text')}>Texto WhatsApp</button>
            </div>
          </div>
          {view === 'text' ? <pre className="reportPreview">{text}</pre> : <ReportDetail r={report} />}
        </>
      ) : (
        <div className="empty"><ClipboardList size={20} strokeWidth={1.5} /><b>Nenhuma venda no período</b><span>Altere as datas ou o fornecedor</span></div>
      )}
    </section>
  );
}

function ReportDetail({ r }: { r: Report }) {
  const showDate = r.start !== r.end;
  return (
    <div className="reportDetail">
      <h4>Repasses por fornecedor</h4>
      <div className="tableWrap">
        <table>
          <thead><tr><th>Fornecedor</th><th className="r num">Lanç.</th><th className="r num">Itens</th><th className="r num">Bruto</th><th className="r num">Descontos</th><th className="r num">A repassar</th></tr></thead>
          <tbody>
            {r.suppliers.map((s) => (
              <tr key={s.id}><td className="strong">{s.name}</td><td className="r num">{s.count}</td><td className="r num">{formatQty(s.quantity)}</td><td className="r num">{money(s.gross)}</td><td className="r num muted">{money(s.discount)}</td><td className="r num strong">{money(s.net)}</td></tr>
            ))}
          </tbody>
          <tfoot><tr><td>Total</td><td className="r num">{r.totals.count}</td><td className="r num">{formatQty(r.totals.quantity)}</td><td className="r num">{money(r.totals.gross)}</td><td className="r num">{money(r.totals.discount)}</td><td className="r num strong">{money(r.totals.net)}</td></tr></tfoot>
        </table>
      </div>

      <div className="twoCols">
        <div>
          <h4>Por categoria</h4>
          <table>
            <thead><tr><th>Categoria</th><th className="r num">Itens</th><th className="r num">Líquido</th></tr></thead>
            <tbody>{r.byCategory.map((c) => <tr key={c.name}><td>{c.name}</td><td className="r num">{formatQty(c.quantity)}</td><td className="r num">{money(c.net)}</td></tr>)}</tbody>
          </table>
        </div>
        {r.byDay.length > 1 && (
          <div>
            <h4>Por dia</h4>
            <table>
              <thead><tr><th>Data</th><th className="r num">Lanç.</th><th className="r num">Líquido</th></tr></thead>
              <tbody>{r.byDay.map((d) => <tr key={d.date}><td>{brDate(d.date)}</td><td className="r num">{d.count}</td><td className="r num">{money(d.net)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </div>

      {r.suppliers.map((s) => (
        <div key={s.id} className="supBlock">
          <div className="supHead"><span className="strong">{s.name}</span><span>A repassar <b className="figure">{money(s.net)}</b></span></div>
          <table>
            <thead><tr>{showDate && <th>Data</th>}<th>Categoria</th><th>Produto</th><th className="r num">Qtd.</th><th className="r num">Unitário</th><th className="r num">Desconto</th><th className="r num">Líquido</th></tr></thead>
            <tbody>
              {s.categories.flatMap((c) =>
                c.items.map((i) => (
                  <tr key={i.id}>{showDate && <td>{brDate(i.sale_date)}</td>}<td>{c.name}</td><td>{i.product}</td><td className="r num">{formatQty(i.quantity)}</td><td className="r num">{money(i.unit_price)}</td><td className="r num muted">{i.discount ? money(i.discount) : '—'}</td><td className="r num">{money(i.net)}</td></tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
