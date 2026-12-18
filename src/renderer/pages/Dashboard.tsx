import { useEffect, useState } from 'react';
import type { Dashboard as D } from '../../shared/types';
import { formatQty, monthLabel, localMonth, money } from '../../shared/format';
import { api } from '../api';
import { confirmDeleteSale, SalesTable, Stat } from '../components/ui';
import { Receipt } from '../components/Receipt';
import type { Ctx } from '../App';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function Dashboard({ ctx }: { ctx: Ctx }) {
  const [d, setD] = useState<D | null>(null);
  useEffect(() => {
    api.dashboard().then(setD).catch(ctx.fail);
  }, [ctx.version]);

  const month = monthLabel(localMonth());

  return (
    <>
      <div className="stats">
        <Stat label="Vendido hoje" value={money(d?.today.net ?? 0)} hint={plural(d?.today.count ?? 0, 'lançamento', 'lançamentos')} />
        <Stat label={`Vendido em ${month.split(' ')[0]}`} value={money(d?.month.net ?? 0)} hint={plural(d?.month.count ?? 0, 'lançamento', 'lançamentos')} />
        <Stat label="Itens vendidos" value={formatQty(d?.allTime.quantity ?? 0)} hint={`${plural(d?.allTime.count ?? 0, 'lançamento', 'lançamentos')} no total`} />
      </div>
      <div className="dashGrid">
        <section className="panel">
          <div className="panelHead">
            <div><h3>Vendas recentes</h3></div>
            <button className="textBtn" onClick={() => ctx.go('sales')}>Ver todos</button>
          </div>
          <SalesTable
            sales={d?.recent ?? []}
            compact
            onEdit={ctx.edit}
            onDelete={async (s) => {
              if (!confirmDeleteSale(s)) return;
              try { await api.deleteSale(s.id); ctx.changed(); ctx.notify('Lançamento excluído'); } catch (e) { ctx.fail(e); }
            }}
          />
        </section>
        <aside className="receiptCol">
          {d?.monthBySupplier.length ? (
            <Receipt
              title="Acerto de repasses"
              period={month.charAt(0).toUpperCase() + month.slice(1)}
              lines={d.monthBySupplier.map((s) => ({
                key: s.supplier_id,
                label: s.supplier_name,
                meta: `${plural(s.count, 'lançamento', 'lançamentos')} · ${formatQty(s.quantity)} ${s.quantity === 1 ? 'item' : 'itens'}`,
                cents: s.net,
              }))}
              total={d.month.net}
            />
          ) : (
            <div className="panel empty">Nenhuma venda em {month}</div>
          )}
          <button className="secondary full" onClick={() => ctx.go('report')}>Gerar fechamento</button>
        </aside>
      </div>
    </>
  );
}
