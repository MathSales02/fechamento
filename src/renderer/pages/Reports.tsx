import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Copy, FileDown, FileSpreadsheet } from 'lucide-react';
import type { Report, ReportKind, ReportRequest } from '../../shared/types';
import { brDate, formatQty, localDate, localMonth, money } from '../../shared/format';
import { periodLabel, reportText } from '../../shared/report';
import { api } from '../api';
import { Field } from '../components/ui';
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
        <div><h3>Relatório de fechamento</h3><p>Consolidado por fornecedor e categoria. O valor líquido de cada fornecedor é o valor a repassar.</p></div>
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
          <div className="reportSummary">
            <div><small>TOTAL A REPASSAR</small><strong>{money(report.totals.net)}</strong></div>
            <div><small>BRUTO</small><b>{money(report.totals.gross)}</b></div>
            <div><small>DESCONTOS</small><b className="discount">{money(report.totals.discount)}</b></div>
            <div><small>LANÇAMENTOS</small><b>{report.totals.count}</b></div>
            <div><small>ITENS</small><b>{formatQty(report.totals.quantity)}</b></div>
            <div className="period"><small>PERÍODO</small><b>{periodLabel(report)}</b></div>
          </div>
          <div className="reportActions">
            <button className="primary" onClick={async () => { await navigator.clipboard.writeText(text); ctx.notify('Relatório copiado. Agora é só colar no WhatsApp.'); }}><Copy size={16} /> Copiar para WhatsApp</button>
            <button className="secondary" disabled={busy} onClick={() => run(() => api.exportPdf(req), 'PDF salvo.')}><FileDown size={16} /> Salvar PDF</button>
            <button className="secondary" disabled={busy} onClick={() => run(() => api.exportCsv(req), 'Planilha CSV salva.')}><FileSpreadsheet size={16} /> Exportar CSV (Excel)</button>
            <div className="spacer" />
            <div className="segmented small">
              <button className={view === 'detail' ? 'active' : ''} onClick={() => setView('detail')}>Detalhado</button>
              <button className={view === 'text' ? 'active' : ''} onClick={() => setView('text')}>Texto WhatsApp</button>
            </div>
          </div>
          {view === 'text' ? <pre className="reportPreview">{text}</pre> : <ReportDetail r={report} />}
        </>
      ) : (
        <div className="empty"><ClipboardList size={28} /><b>Nenhuma venda no período</b><span>Altere as datas ou o fornecedor selecionado.</span></div>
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
          <thead><tr><th>FORNECEDOR</th><th className="r">LANÇ.</th><th className="r">ITENS</th><th className="r">BRUTO</th><th className="r">DESCONTOS</th><th className="r">A REPASSAR</th></tr></thead>
          <tbody>
            {r.suppliers.map((s) => (
              <tr key={s.id}><td><b>{s.name}</b></td><td className="r">{s.count}</td><td className="r">{formatQty(s.quantity)}</td><td className="r">{money(s.gross)}</td><td className="r muted">{money(s.discount)}</td><td className="r amount">{money(s.net)}</td></tr>
            ))}
          </tbody>
          <tfoot><tr><td>TOTAL</td><td className="r">{r.totals.count}</td><td className="r">{formatQty(r.totals.quantity)}</td><td className="r">{money(r.totals.gross)}</td><td className="r">{money(r.totals.discount)}</td><td className="r amount">{money(r.totals.net)}</td></tr></tfoot>
        </table>
      </div>

      <div className="twoCols">
        <div>
          <h4>Por categoria</h4>
          <table>
            <thead><tr><th>CATEGORIA</th><th className="r">ITENS</th><th className="r">LÍQUIDO</th></tr></thead>
            <tbody>{r.byCategory.map((c) => <tr key={c.name}><td>{c.name}</td><td className="r">{formatQty(c.quantity)}</td><td className="r">{money(c.net)}</td></tr>)}</tbody>
          </table>
        </div>
        {r.byDay.length > 1 && (
          <div>
            <h4>Por dia</h4>
            <table>
              <thead><tr><th>DATA</th><th className="r">LANÇ.</th><th className="r">LÍQUIDO</th></tr></thead>
              <tbody>{r.byDay.map((d) => <tr key={d.date}><td>{brDate(d.date)}</td><td className="r">{d.count}</td><td className="r">{money(d.net)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </div>

      {r.suppliers.map((s) => (
        <div key={s.id} className="supBlock">
          <div className="supHead"><b>{s.name}</b><span>A repassar: <strong>{money(s.net)}</strong></span></div>
          <table>
            <thead><tr>{showDate && <th>DATA</th>}<th>CATEGORIA</th><th>PRODUTO</th><th className="r">QTD.</th><th className="r">UNITÁRIO</th><th className="r">DESCONTO</th><th className="r">LÍQUIDO</th></tr></thead>
            <tbody>
              {s.categories.flatMap((c) =>
                c.items.map((i) => (
                  <tr key={i.id}>{showDate && <td>{brDate(i.sale_date)}</td>}<td>{c.name}</td><td>{i.product}</td><td className="r">{formatQty(i.quantity)}</td><td className="r">{money(i.unit_price)}</td><td className="r muted">{i.discount ? money(i.discount) : '—'}</td><td className="r">{money(i.net)}</td></tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
