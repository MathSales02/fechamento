import { useEffect, useState } from 'react';
import type { ConvDashboard, Unit } from '../../../../shared/convenios/types';
import { brDate, monthLabel } from '../../../../shared/format';
import { api } from '../../../api';
import { Stat } from '../../../components/ui';
import type { Ctx } from '../../../App';
import { CheckinForm } from '../components/CheckinForm';
import { dayRange, PlatformTag, receivesOn } from '../components/common';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Painel consolidado das unidades: entrada rápida, colunas do dia e quadro do mês. */
export default function ConvPanel({ ctx }: { ctx: Ctx }) {
  const [d, setD] = useState<ConvDashboard | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);

  useEffect(() => {
    api.convenios.dashboard().then(setD).catch(ctx.fail);
    api.convenios.units().then(setUnits).catch(ctx.fail);
  }, [ctx.version]);

  if (!d) return null;
  const unitInfo = (id: number) => units.find((u) => u.id === id);
  const tp = d.byPlatform.find((p) => p.platform_id === 'totalpass');
  const wh = d.byPlatform.find((p) => p.platform_id === 'wellhub');
  const groups = (['totalpass', 'wellhub'] as const)
    .map((pid) => ({ pid, units: d.units.filter((u) => u.platform_id === pid) }))
    .filter((g) => g.units.length);
  const sumDay = (counts: Record<number, number>, ids: number[]) => ids.reduce((s, id) => s + (counts[id] ?? 0), 0);
  const monthName = monthLabel(d.month);

  return (
    <>
      <section className="panel">
        <div className="panelHead">
          <div>
            <h3>Registrar check-in</h3>
            <p>A unidade é escolhida pela data: no TotalPass, dias 1 a 15 na Arena Gym e 16 a 31 na Arena CrossFit</p>
          </div>
        </div>
        <CheckinForm ctx={ctx} units={units} />
      </section>

      <div className="stats four">
        <Stat label="Check-ins hoje" value={String(d.today)} hint="Todas as unidades" />
        <Stat label={`Check-ins em ${monthName.split(' ')[0]}`} value={String(d.monthTotal)} hint="Todas as unidades" />
        <Stat label="TotalPass" value={String(tp?.month ?? 0)} hint={`${plural(tp?.today ?? 0, 'check-in', 'check-ins')} hoje`} />
        <Stat label="Wellhub" value={String(wh?.month ?? 0)} hint={`${plural(wh?.today ?? 0, 'check-in', 'check-ins')} hoje`} />
      </div>

      <div className="unitBoard" style={{ gridTemplateColumns: `repeat(${Math.max(d.units.length, 1)}, minmax(0, 1fr))` }}>
        {d.units.map((u) => {
          const info = unitInfo(u.unit_id);
          const list = d.todayByUnit[u.unit_id] ?? [];
          const today = info ? receivesOn(info, d.date) : false;
          return (
            <section className={`panel unitCol ${today ? '' : 'off'}`} key={u.unit_id}>
              <div className="unitColHead">
                <div>
                  <h3>{u.unit_name}</h3>
                  <p><PlatformTag id={u.platform_id} />{info && <span className="meta">{dayRange(info)}</span>}</p>
                </div>
                <strong className="figure">{u.today}</strong>
              </div>
              <p className="unitColNote">{today ? 'Recebe check-ins hoje' : 'Não recebe check-ins hoje'} · {u.month} no mês</p>
              <ol className="checkinFeed">
                {list.map((c) => (
                  <li key={c.id}>
                    <span className="num muted">{c.local_time}</span>
                    <span className="cut" title={c.member_name}>{c.member_name || <i className="muted">Sem identificação</i>}</span>
                    {c.plan && <small>{c.plan}</small>}
                  </li>
                ))}
                {!list.length && <li className="emptyFeed">Nenhum check-in hoje</li>}
              </ol>
            </section>
          );
        })}
      </div>

      <section className="panel">
        <div className="panelHead">
          <div>
            <h3>Check-ins de {monthName}</h3>
            <p>Por dia e unidade, com TotalPass e Wellhub separados. Só check-ins válidos</p>
          </div>
        </div>
        <div className="tableWrap">
          <table className="monthGrid">
            <thead>
              <tr className="groupRow">
                <th />
                {groups.map((g) => <th key={g.pid} colSpan={g.units.length + (g.units.length > 1 ? 1 : 0)} className="r">{g.pid === 'totalpass' ? 'TotalPass' : 'Wellhub'}</th>)}
                <th />
              </tr>
              <tr>
                <th>Dia</th>
                {groups.map((g) => [
                  ...g.units.map((u) => <th key={u.unit_id} className="r">{u.unit_name}</th>),
                  g.units.length > 1 && <th key={`${g.pid}-t`} className="r sub">Total</th>,
                ])}
                <th className="r">Geral</th>
              </tr>
            </thead>
            <tbody>
              {d.days.map((day) => {
                const total = Object.values(day.counts).reduce((a, b) => a + b, 0);
                return (
                  <tr key={day.date} className={total ? '' : 'zero'}>
                    <td className="num muted">{brDate(day.date)}</td>
                    {groups.map((g) => [
                      ...g.units.map((u) => <td key={u.unit_id} className="num r">{day.counts[u.unit_id] ?? '—'}</td>),
                      g.units.length > 1 && <td key={`${g.pid}-t`} className="num r sub">{sumDay(day.counts, g.units.map((u) => u.unit_id))}</td>,
                    ])}
                    <td className="num r strong">{total}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                {groups.map((g) => [
                  ...g.units.map((u) => <td key={u.unit_id} className="num r">{u.month}</td>),
                  g.units.length > 1 && <td key={`${g.pid}-t`} className="num r sub">{g.units.reduce((s, u) => s + u.month, 0)}</td>,
                ])}
                <td className="num r">{d.monthTotal}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </>
  );
}
