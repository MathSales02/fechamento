import { FormEvent, useEffect, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { PlatformId, Unit, UnitInput } from '../../../../shared/convenios/types';
import { api } from '../../../api';
import type { Ctx } from '../../../App';
import { dayRange, PlatformTag, PLATFORMS } from '../components/common';

type Draft = { code: string; name: string; platformId: PlatformId; dayFrom: string; dayTo: string; externalRef: string };
const empty: Draft = { code: '', name: '', platformId: 'totalpass', dayFrom: '', dayTo: '', externalRef: '' };
const toDraft = (u: Unit): Draft => ({ code: u.code, name: u.name, platformId: u.platform_id, dayFrom: u.day_from ? String(u.day_from) : '', dayTo: u.day_to ? String(u.day_to) : '', externalRef: u.external_ref });
const toInput = (d: Draft, active = true): UnitInput => ({
  code: d.code,
  name: d.name,
  platformId: d.platformId,
  dayFrom: d.dayFrom ? Number(d.dayFrom) : null,
  dayTo: d.dayTo ? Number(d.dayTo) : null,
  externalRef: d.externalRef,
  active,
});

function UnitFields({ d, set }: { d: Draft; set: (d: Draft) => void }) {
  return (
    <>
      <input className="unitCode" placeholder="Cód." maxLength={10} value={d.code} onChange={(e) => set({ ...d, code: e.target.value })} />
      <input placeholder="Nome da unidade" maxLength={60} value={d.name} onChange={(e) => set({ ...d, name: e.target.value })} />
      <select value={d.platformId} onChange={(e) => set({ ...d, platformId: e.target.value as PlatformId })}>
        {PLATFORMS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      <span className="dayInputs">
        <input type="number" min={1} max={31} placeholder="De" value={d.dayFrom} onChange={(e) => set({ ...d, dayFrom: e.target.value })} />
        <input type="number" min={1} max={31} placeholder="Até" value={d.dayTo} onChange={(e) => set({ ...d, dayTo: e.target.value })} />
      </span>
      <input placeholder="Código na plataforma" maxLength={80} value={d.externalRef} onChange={(e) => set({ ...d, externalRef: e.target.value })} />
    </>
  );
}

/** Cadastro das unidades e da plataforma de cada uma. */
export default function ConvUnits({ ctx }: { ctx: Ctx }) {
  const [units, setUnits] = useState<Unit[]>([]);
  const [editId, setEditId] = useState<number | null>(null);
  const [edit, setEdit] = useState<Draft>(empty);
  const [draft, setDraft] = useState<Draft>(empty);

  useEffect(() => { api.convenios.units().then(setUnits).catch(ctx.fail); }, [ctx.version]);

  const save = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); ctx.changed(); ctx.notify(ok); return true; } catch (e) { ctx.fail(e); return false; }
  };
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await save(() => api.convenios.saveUnit(toInput(draft)), 'Unidade adicionada')) setDraft(empty);
  };

  return (
    <section className="panel">
      <div className="panelHead">
        <div>
          <h3>Unidades</h3>
          <p>Cada unidade atende por uma plataforma. A faixa de dias define qual unidade recebe os check-ins; em branco vale o mês todo</p>
        </div>
      </div>
      <div className="tableWrap">
        <table className="unitsTable">
          <thead>
            <tr><th>Cód.</th><th>Unidade</th><th>Plataforma</th><th>Recebe check-ins</th><th>Código na plataforma</th><th className="r">Check-ins</th><th>Situação</th><th /></tr>
          </thead>
          <tbody>
            {units.map((u) =>
              editId === u.id ? (
                <tr key={u.id} className="editRow">
                  <td colSpan={8}>
                    <form className="unitForm" onSubmit={async (e) => { e.preventDefault(); if (await save(() => api.convenios.saveUnit(toInput(edit, !!u.active), u.id), 'Unidade atualizada')) setEditId(null); }}>
                      <UnitFields d={edit} set={setEdit} />
                      <button className="iconBtn ok" title="Salvar"><Check size={16} strokeWidth={1.75} /></button>
                      <button type="button" className="iconBtn" title="Cancelar" onClick={() => setEditId(null)}><X size={16} strokeWidth={1.75} /></button>
                    </form>
                  </td>
                </tr>
              ) : (
                <tr key={u.id} className={u.active ? '' : 'cancelledRow'}>
                  <td className="num muted">{u.code}</td>
                  <td className="strong">{u.name}</td>
                  <td><PlatformTag id={u.platform_id} /></td>
                  <td>{dayRange(u)}</td>
                  <td className="num muted">{u.external_ref || '—'}</td>
                  <td className="num r">{u.checkins_count}</td>
                  <td>
                    <button className={`pill toggle ${u.active ? 'on' : ''}`} title="Clique para ativar/desativar" onClick={() => save(() => api.convenios.saveUnit(toInput(toDraft(u), !u.active), u.id), u.active ? 'Unidade desativada' : 'Unidade ativada')}>
                      {u.active ? 'Ativa' : 'Inativa'}
                    </button>
                  </td>
                  <td className="actions">
                    <button className="iconBtn" title="Editar" onClick={() => { setEditId(u.id); setEdit(toDraft(u)); }}><Pencil size={16} strokeWidth={1.75} /></button>
                    <button
                      className="iconBtn danger"
                      disabled={!!u.checkins_count}
                      title={u.checkins_count ? 'Tem check-ins: desative em vez de excluir' : 'Excluir'}
                      onClick={() => window.confirm(`Excluir a unidade "${u.name}"?`) && save(() => api.convenios.deleteUnit(u.id), 'Unidade excluída')}
                    >
                      <Trash2 size={16} strokeWidth={1.75} />
                    </button>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      <form className="unitForm addUnit" onSubmit={add}>
        <UnitFields d={draft} set={setDraft} />
        <button className="secondary" disabled={!draft.code.trim() || !draft.name.trim()}><Plus size={16} strokeWidth={1.75} /> Adicionar</button>
      </form>
      <p className="hintText">O código na plataforma é o identificador da academia no TotalPass ou no Wellhub. Só será usado quando a integração oficial estiver disponível.</p>
    </section>
  );
}
