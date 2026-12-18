import { FormEvent, useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import type { Checkin, CheckinInput, PlatformId, Unit } from '../../../../shared/convenios/types';
import { localDate, localTime } from '../../../../shared/format';
import { api } from '../../../api';
import { Field } from '../../../components/ui';
import type { Ctx } from '../../../App';
import { dayRange, PLATFORMS } from './common';

/**
 * Registro de check-in. A unidade é escolhida sozinha pela plataforma e pela data
 * (TotalPass: dias 1 a 15 na Arena Gym, 16 a 31 na Arena CrossFit), e pode ser trocada.
 */
export function CheckinForm({ ctx, units, editing, onDone, full }: {
  ctx: Ctx;
  units: Unit[];
  editing?: Checkin | null;
  onDone?: () => void;
  full?: boolean;
}) {
  const [platform, setPlatform] = useState<PlatformId>(editing?.platform_id ?? 'totalpass');
  const [date, setDate] = useState(editing?.local_date ?? localDate());
  const [time, setTime] = useState(editing?.local_time ?? localTime());
  const [timeTouched, setTimeTouched] = useState(!!editing);
  const [unitId, setUnitId] = useState<number | ''>(editing?.unit_id ?? '');
  const [memberName, setMemberName] = useState(editing?.member_name ?? '');
  const [memberRef, setMemberRef] = useState(editing?.member_ref ?? '');
  const [plan, setPlan] = useState(editing?.plan ?? '');
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const first = useRef(true);

  const options = units.filter((u) => u.platform_id === platform && (u.active || u.id === editing?.unit_id));

  // Sugere a unidade quando muda a plataforma ou a data (na edição, mantém a original na primeira carga).
  useEffect(() => {
    if (first.current && editing) { first.current = false; return; }
    first.current = false;
    let alive = true;
    api.convenios.suggestUnit(platform, date).then((id) => {
      if (!alive) return;
      const list = units.filter((u) => u.platform_id === platform && u.active);
      setUnitId(id ?? (list.length === 1 ? list[0].id : ''));
    }).catch(ctx.fail);
    return () => { alive = false; };
  }, [platform, date, units]);

  // Enquanto o horário não for alterado à mão, acompanha o relógio.
  useEffect(() => {
    if (timeTouched) return;
    const t = window.setInterval(() => setTime(localTime()), 20_000);
    return () => window.clearInterval(t);
  }, [timeTouched]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!unitId) { ctx.notify('Selecione a unidade.', 'error'); return; }
    const v: CheckinInput = { platformId: platform, unitId: Number(unitId), date, time, memberName, memberRef, plan, notes };
    setBusy(true);
    try {
      let r = await api.convenios.saveCheckin(v, editing?.id);
      if (!r.ok) {
        const d = r.duplicate;
        const again = window.confirm(`${d.member_name || 'Esse aluno'} já tem check-in nesse dia, às ${d.local_time} em ${d.unit_name}.\n\nRegistrar mesmo assim?`);
        if (!again) return;
        r = await api.convenios.saveCheckin(v, editing?.id, { allowDuplicate: true });
      }
      const unit = units.find((u) => u.id === Number(unitId));
      ctx.changed();
      ctx.notify(editing ? 'Check-in atualizado' : `Check-in registrado em ${unit?.name ?? 'unidade'}`);
      if (editing) { onDone?.(); return; }
      setMemberName(''); setMemberRef(''); setPlan(''); setNotes('');
      if (!timeTouched) setTime(localTime());
      nameRef.current?.focus();
    } catch (err) {
      ctx.fail(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={`checkinForm ${full ? 'full' : ''}`} onSubmit={submit}>
      <div className="segmented" role="radiogroup" aria-label="Plataforma">
        {PLATFORMS.map(([id, label]) => (
          <button type="button" key={id} role="radio" aria-checked={platform === id} className={platform === id ? 'active' : ''} onClick={() => setPlatform(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="checkinGrid">
        <Field label="Unidade">
          <select value={unitId} onChange={(e) => setUnitId(Number(e.target.value) || '')}>
            <option value="">Selecione</option>
            {options.map((u) => <option key={u.id} value={u.id}>{u.name} ({dayRange(u)})</option>)}
          </select>
        </Field>
        <Field label="Data"><input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></Field>
        <Field label="Hora"><input type="time" value={time} onChange={(e) => { setTime(e.target.value); setTimeTouched(true); }} /></Field>
        <Field label="Aluno"><input ref={nameRef} placeholder="Nome (opcional)" maxLength={80} value={memberName} onChange={(e) => setMemberName(e.target.value)} /></Field>
        <Field label="Identificação"><input placeholder="Código na plataforma" maxLength={60} value={memberRef} onChange={(e) => setMemberRef(e.target.value)} /></Field>
        <Field label="Plano"><input placeholder="Opcional" maxLength={40} value={plan} onChange={(e) => setPlan(e.target.value)} /></Field>
      </div>
      {full && (
        <Field label="Observações"><input maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      )}
      <div className="formActions">
        {editing && <button type="button" className="secondary" onClick={onDone}><X size={16} strokeWidth={1.75} /> Cancelar</button>}
        <button className="primary" disabled={busy}><Check size={16} strokeWidth={1.75} /> {editing ? 'Salvar alterações' : 'Registrar check-in'}</button>
      </div>
    </form>
  );
}
