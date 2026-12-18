import { useEffect, useState } from 'react';
import { Boxes, PlusCircle, TrendingUp, Truck, Wallet } from 'lucide-react';
import type { Dashboard as D } from '../../shared/types';
import { formatQty, monthLabel, localMonth, money } from '../../shared/format';
import { api } from '../api';
import { confirmDeleteSale, SalesTable, Stat } from '../components/ui';
import type { Ctx } from '../App';

export default function Dashboard({ ctx }: { ctx: Ctx }) {
  const [d, setD] = useState<D | null>(null);
  useEffect(() => {
    api.dashboard().then(setD).catch(ctx.fail);
  }, [ctx.version]);

  return (
    <>
      <section className="welcome">
        <div>
          <span className="eyebrow">ACOMPANHAMENTO</span>
          <h2>Seu fechamento, sem complicação.</h2>
          <p>Registre as vendas e acompanhe quanto repassar a cada fornecedor.</p>
        </div>
        <button className="primary" onClick={() => ctx.go('new')}><PlusCircle size={17} /> Registrar venda</button>
      </section>
      <div className="stats">
        <Stat icon={<Wallet />} label="VENDIDO HOJE" value={money(d?.today.net ?? 0)} hint={`${d?.today.count ?? 0} lançamento(s)`} />
        <Stat icon={<TrendingUp />} label="VENDIDO NO MÊS" value={money(d?.month.net ?? 0)} hint={`${d?.month.count ?? 0} lançamento(s)`} />
        <Stat icon={<Boxes />} label="ITENS NO HISTÓRICO" value={formatQty(d?.allTime.quantity ?? 0)} hint={`${d?.allTime.count ?? 0} lançamento(s) no total`} />
      </div>
      <div className="dashGrid">
        <section className="panel">
          <div className="panelHead">
            <div><h3>Vendas recentes</h3><p>Últimos lançamentos registrados</p></div>
            <button className="textBtn" onClick={() => ctx.go('sales')}>Ver todos →</button>
          </div>
          <SalesTable
            sales={d?.recent ?? []}
            compact
            onEdit={ctx.edit}
            onDelete={async (s) => {
              if (!confirmDeleteSale(s)) return;
              try { await api.deleteSale(s.id); ctx.changed(); ctx.notify('Lançamento excluído.'); } catch (e) { ctx.fail(e); }
            }}
          />
        </section>
        <section className="panel">
          <div className="panelHead">
            <div><h3>A repassar no mês</h3><p>{monthLabel(localMonth())}</p></div>
            <Truck size={18} className="accent" />
          </div>
          {d?.monthBySupplier.length ? (
            <div className="repasses">
              {d.monthBySupplier.map((s) => (
                <div key={s.supplier_id} className="repasse">
                  <div><b>{s.supplier_name}</b><small>{s.count} lançamento(s) · {formatQty(s.quantity)} item(ns)</small></div>
                  <strong>{money(s.net)}</strong>
                </div>
              ))}
              <button className="secondary full" onClick={() => ctx.go('report')}>Gerar fechamento</button>
            </div>
          ) : (
            <div className="empty">Nenhuma venda neste mês.</div>
          )}
        </section>
      </div>
    </>
  );
}
