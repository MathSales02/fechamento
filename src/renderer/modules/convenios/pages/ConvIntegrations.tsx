import { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import type { IntegrationInfo, SyncError, SyncRun } from '../../../../shared/convenios/types';
import { brDate } from '../../../../shared/format';
import { api } from '../../../api';
import type { Ctx } from '../../../App';
import { platformName } from '../components/common';

const STATUS: Record<SyncRun['status'], string> = { running: 'Em andamento', success: 'Concluída', partial: 'Com avisos', error: 'Falhou' };
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

/** Situação das integrações, histórico de sincronizações e erros. */
export default function ConvIntegrations({ ctx }: { ctx: Ctx }) {
  const [list, setList] = useState<IntegrationInfo[]>([]);
  const [runs, setRuns] = useState<SyncRun[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [errors, setErrors] = useState<SyncError[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api.convenios.integrations().then(setList).catch(ctx.fail);
    api.convenios.syncRuns(null).then(setRuns).catch(ctx.fail);
  }, [ctx.version]);
  useEffect(() => {
    if (open) api.convenios.syncErrors(open).then(setErrors).catch(ctx.fail);
  }, [open]);

  const sync = async (i: IntegrationInfo) => {
    setBusy(i.platform_id);
    try {
      const r = await api.convenios.sync(i.platform_id);
      ctx.changed();
      ctx.notify(`${platformName(i.platform_id)}: ${r.message}`, r.status === 'error' ? 'error' : 'success');
    } catch (e) { ctx.fail(e); } finally { setBusy(null); }
  };

  return (
    <>
      <div className="integrationGrid">
        {list.map((i) => (
          <section className="panel" key={i.platform_id}>
            <div className="panelHead">
              <div>
                <h3>{i.platform_name}</h3>
                <p>{i.available ? (i.hasCredentials ? 'Pronta para sincronizar' : 'Faltam as credenciais de parceiro') : 'Não disponível'}</p>
              </div>
              <span className={`pill toggle ${i.available && i.hasCredentials ? 'on' : ''}`}>{i.available ? 'Disponível' : 'Manual'}</span>
            </div>
            {!i.available && <p className="hintText">{i.availability}</p>}
            <p className="meta">Última sincronização: {i.lastRun ? `${when(i.lastRun.started_at)} · ${STATUS[i.lastRun.status]}` : 'nunca'}</p>
            <div className="backupActions">
              <button className="secondary" disabled={!i.available || !i.hasCredentials || busy === i.platform_id} onClick={() => sync(i)}>
                <RefreshCw size={16} strokeWidth={1.75} /> Sincronizar agora
              </button>
            </div>
          </section>
        ))}
      </div>

      <section className="panel">
        <div className="panelHead">
          <div><h3>Histórico de sincronizações</h3><p>Cada consulta às plataformas fica registrada, com os erros e avisos</p></div>
        </div>
        {runs.length ? (
          <div className="tableWrap">
            <table>
              <thead><tr><th>Início</th><th>Plataforma</th><th>Período</th><th>Situação</th><th className="r">Recebidos</th><th className="r">Novos</th><th className="r">Atualizados</th><th className="r">Já existentes</th><th className="r">Erros</th></tr></thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="clickRow" onClick={() => setOpen(open === r.id ? null : r.id)}>
                    <td className="num muted">{when(r.started_at)}</td>
                    <td>{platformName(r.platform_id)}</td>
                    <td className="num muted">{r.range_start ? `${brDate(r.range_start)} a ${brDate(r.range_end ?? '')}` : '—'}</td>
                    <td className={r.status === 'error' ? 'neg' : ''}>{STATUS[r.status]}</td>
                    <td className="num r">{r.received}</td>
                    <td className="num r">{r.inserted}</td>
                    <td className="num r">{r.updated}</td>
                    <td className="num r">{r.duplicates}</td>
                    <td className="num r">{r.errors_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty"><b>Nenhuma sincronização ainda</b><span>Enquanto as integrações não estiverem disponíveis, os check-ins são lançados à mão</span></div>
        )}
        {open && (
          <div className="syncErrors">
            <h4>Erros e avisos da sincronização</h4>
            {errors.length ? errors.map((e) => (
              <div key={e.id} className={`syncError ${e.level}`}>
                <b>{e.level === 'error' ? 'Erro' : 'Aviso'}</b> {e.message}
                {e.detail && <code>{e.detail}</code>}
              </div>
            )) : <p className="meta">Nenhum erro registrado.</p>}
          </div>
        )}
      </section>

      <section className="panel securityNote">
        <ShieldCheck size={20} strokeWidth={1.5} />
        <div>
          <b>Credenciais protegidas</b>
          <p>Quando houver integração oficial, as credenciais de parceiro ficam criptografadas pelo Windows, num arquivo separado. Elas não entram nos backups e nunca aparecem no histórico de erros.</p>
        </div>
      </section>
    </>
  );
}
