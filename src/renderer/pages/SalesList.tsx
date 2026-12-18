import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import type { SalesPage } from '../../shared/types';
import { formatQty, money } from '../../shared/format';
import { api } from '../api';
import { confirmDeleteSale, SalesTable } from '../components/ui';
import type { Ctx } from '../App';

const PAGE = 50;

export default function SalesList({ ctx }: { ctx: Ctx }) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<SalesPage | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => setPage(0), [debounced, supplierId, categoryId, start, end]);
  useEffect(() => {
    api
      .listSales({ query: debounced, supplierId: Number(supplierId) || null, categoryId: Number(categoryId) || null, start: start || null, end: end || null, limit: PAGE, offset: page * PAGE })
      .then(setData)
      .catch(ctx.fail);
  }, [debounced, supplierId, categoryId, start, end, page, ctx.version]);

  const total = data?.totals.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const hasFilter = query || supplierId || categoryId || start || end;

  return (
    <section className="panel">
      <div className="panelHead">
        <div><h3>Todos os lançamentos</h3><p>Consulte, filtre, edite e exclua registros.</p></div>
        {hasFilter && <button className="textBtn" onClick={() => { setQuery(''); setSupplierId(''); setCategoryId(''); setStart(''); setEnd(''); }}>Limpar filtros</button>}
      </div>
      <div className="filters">
        <div className="search"><Search size={16} /><input placeholder="Buscar produto, fornecedor, categoria ou observação..." value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
          <option value="">Todos fornecedores</option>
          {ctx.lookups.suppliers.map((s) => <option value={s.id} key={s.id}>{s.name}</option>)}
        </select>
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Todas categorias</option>
          {ctx.lookups.categories.map((c) => <option value={c.id} key={c.id}>{c.name}</option>)}
        </select>
        <input type="date" title="De" value={start} onChange={(e) => setStart(e.target.value)} />
        <input type="date" title="Até" value={end} onChange={(e) => setEnd(e.target.value)} />
      </div>
      <div className="totalsBar">
        <span><small>LANÇAMENTOS</small><b>{total}</b></span>
        <span><small>ITENS</small><b>{formatQty(data?.totals.quantity ?? 0)}</b></span>
        <span><small>BRUTO</small><b>{money(data?.totals.gross ?? 0)}</b></span>
        <span><small>DESCONTOS</small><b className="discount">{money(data?.totals.discount ?? 0)}</b></span>
        <span><small>LÍQUIDO</small><b className="green">{money(data?.totals.net ?? 0)}</b></span>
      </div>
      <SalesTable
        sales={data?.rows ?? []}
        showNotes
        onEdit={ctx.edit}
        onDelete={async (s) => {
          if (!confirmDeleteSale(s)) return;
          try { await api.deleteSale(s.id); ctx.changed(); ctx.notify('Lançamento excluído.'); } catch (e) { ctx.fail(e); }
        }}
      />
      {pages > 1 && (
        <div className="pager">
          <button className="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>← Anterior</button>
          <span>Página {page + 1} de {pages}</span>
          <button className="secondary" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Próxima →</button>
        </div>
      )}
    </section>
  );
}
