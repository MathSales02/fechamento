import { useEffect, useState } from 'react';
import { Ban, Pencil, RotateCcw, Search, Trash2 } from 'lucide-react';
import type { Checkin, CheckinPage, CheckinSource, CheckinStatus, PlatformId, Unit } from '../../../../shared/convenios/types';
import { brDate, localDate, localMonth, monthRange } from '../../../../shared/format';
import { api } from '../../../api';
import type { Ctx } from '../../../App';
import { CheckinForm } from '../components/CheckinForm';
import { PlatformTag, PLATFORMS, SOURCE_LABEL, STATUS_LABEL } from '../components/common';

const PAGE = 50;
type Mode = 'day' | 'month' | 'range';

/** Consulta de check-ins por dia, mês ou período, unidade, plataforma, origem e situação. */
export default function ConvCheckins({ ctx }: { ctx: Ctx }) {
  const [units, setUnits] = useState<Unit[]>([]);
  const [mode, setMode] = useState<Mode>('day');
  const [day, setDay] = useState(localDate());
  const [month, setMonth] = useState(localMonth());
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [unitId, setUnitId] = useState('');
  const [platform, setPlatform] = useState<PlatformId | ''>('');
  const [source, setSource] = useState<CheckinSource | ''>('');
  const [status, setStatus] = useState<CheckinStatus | ''>('');
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<CheckinPage | null>(null);
  const [editing, setEditing] = useState<Checkin | null>(null);

  const range = mode === 'day' ? { start: day, end: day } : mode === 'month' ? monthRange(month) : { start: start || null, end: end || null };

  useEffect(() => { api.convenios.units().then(setUnits).catch(ctx.fail); }, [ctx.version]);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => setPage(0), [mode, day, month, start, end, unitId, platform, source, status, debounced]);
  useEffect(() => {
    api.convenios
      .listCheckins({ ...range, unitId: Number(unitId) || null, platformId: platform || null, source: source || null, status: status || null, query: debounced, limit: PAGE, offset: page * PAGE })
      .then(setData)
      .catch(ctx.fail);
  }, [mode, day, month, start, end, unitId, platform, source, status, debounced, page, ctx.version]);

  const act = async (fn: () => Promise<void>, ok: string) => {
    try { await fn(); ctx.changed(); ctx.notify(ok); } catch (e) { ctx.fail(e); }
  };
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE));
  const byPlatform = (id: PlatformId) => data?.byPlatform.find((p) => p.platform_id === id)?.valid ?? 0;

  return (
    <>
      {editing && (
        <section className="panel">
          <div className="panelHead"><div><h3>Editar check-in</h3><p>{editing.unit_name} · {brDate(editing.local_date)} às {editing.local_time}</p></div></div>
          <CheckinForm key={editing.id} ctx={ctx} units={units} editing={editing} full onDone={() => setEditing(null)} />
        </section>
      )}
      <section className="panel">
        <div className="panelHead">
          <div><h3>Check-ins</h3><p>Registros individuais das unidades. Cancelados continuam no histórico</p></div>
        </div>
        <div className="convPeriod">
          <div className="segmented small">
            {([['day', 'Dia'], ['month', 'Mês'], ['range', 'Período']] as const).map(([id, label]) => (
              <button key={id} className={mode === id ? 'active' : ''} onClick={() => setMode(id)}>{label}</button>
            ))}
          </div>
          {mode === 'day' && <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />}
          {mode === 'month' && <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />}
          {mode === 'range' && (
            <>
              <input type="date" title="De" value={start} onChange={(e) => setStart(e.target.value)} />
              <input type="date" title="Até" value={end} onChange={(e) => setEnd(e.target.value)} />
            </>
          )}
        </div>
        <div className="filters">
          <div className="search"><Search size={16} strokeWidth={1.75} /><input placeholder="Buscar aluno, código ou plano" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
          <select value={unitId} onChange={(e) => setUnitId(e.target.value)}>
            <option value="">Todas as unidades</option>
            {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select value={platform} onChange={(e) => setPlatform(e.target.value as PlatformId | '')}>
            <option value="">Todas as plataformas</option>
            {PLATFORMS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <select value={source} onChange={(e) => setSource(e.target.value as CheckinSource | '')}>
            <option value="">Qualquer origem</option>
            {Object.entries(SOURCE_LABEL).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value as CheckinStatus | '')}>
            <option value="">Qualquer situação</option>
            {Object.entries(STATUS_LABEL).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
        <div className="totalsBar">
          <span><small>Check-ins válidos</small><b className="figure">{data?.valid ?? 0}</b></span>
          <span><small>TotalPass</small><b className="figure">{byPlatform('totalpass')}</b></span>
          <span><small>Wellhub</small><b className="figure">{byPlatform('wellhub')}</b></span>
          <span><small>Cancelados</small><b className="figure">{data?.cancelled ?? 0}</b></span>
        </div>
        {data && data.rows.length ? (
          <div className="tableWrap">
            <table>
              <thead>
                <tr><th>Data</th><th>Hora</th><th>Unidade</th><th>Plataforma</th><th>Aluno</th><th>Identificação</th><th>Plano</th><th>Origem</th><th>Situação</th><th /></tr>
              </thead>
              <tbody>
                {data.rows.map((c) => (
                  <tr key={c.id} className={c.status === 'cancelled' ? 'cancelledRow' : ''}>
                    <td className="num muted">{brDate(c.local_date)}</td>
                    <td className="num">{c.local_time}</td>
                    <td>{c.unit_name}</td>
                    <td><PlatformTag id={c.platform_id} /></td>
                    <td className="strong">{c.member_name ? <span className="cut" title={c.member_name}>{c.member_name}</span> : <span className="muted">—</span>}</td>
                    <td className="num muted">{c.member_ref || '—'}</td>
                    <td className="muted">{c.plan || '—'}</td>
                    <td className="muted">{SOURCE_LABEL[c.source]}</td>
                    <td>{STATUS_LABEL[c.status]}</td>
                    <td className="actions">
                      {c.source === 'manual' && (
                        <button className="iconBtn" title="Editar" onClick={() => { setEditing(c); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><Pencil size={16} strokeWidth={1.75} /></button>
                      )}
                      {c.status === 'valid' ? (
                        <button className="iconBtn" title="Cancelar check-in" onClick={() => window.confirm('Cancelar este check-in? Ele continua no histórico como cancelado.') && act(() => api.convenios.setCheckinStatus(c.id, 'cancelled'), 'Check-in cancelado')}><Ban size={16} strokeWidth={1.75} /></button>
                      ) : (
                        <button className="iconBtn" title="Reativar check-in" onClick={() => act(() => api.convenios.setCheckinStatus(c.id, 'valid'), 'Check-in reativado')}><RotateCcw size={16} strokeWidth={1.75} /></button>
                      )}
                      {c.source === 'manual' && (
                        <button className="iconBtn danger" title="Excluir" onClick={() => window.confirm('Excluir este check-in definitivamente?') && act(() => api.convenios.deleteCheckin(c.id), 'Check-in excluído')}><Trash2 size={16} strokeWidth={1.75} /></button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty"><b>Nenhum check-in encontrado</b><span>Ajuste o período ou os filtros</span></div>
        )}
        {pages > 1 && (
          <div className="pager">
            <button className="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Anterior</button>
            <span>Página {page + 1} de {pages}</span>
            <button className="secondary" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Próxima</button>
          </div>
        )}
      </section>
    </>
  );
}
