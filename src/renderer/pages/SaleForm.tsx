import { FormEvent, useRef, useState } from 'react';
import { PlusCircle, Save } from 'lucide-react';
import type { Option, Sale } from '../../shared/types';
import { grossCents, localDate, money, parseDecimal, toCents, toInputDecimal } from '../../shared/format';
import { api } from '../api';
import { Field } from '../components/ui';
import type { Ctx } from '../App';

type FormState = { date: string; product: string; supplierId: string; categoryId: string; quantity: string; unitPrice: string; discount: string; notes: string };

const fromSale = (s: Sale): FormState => ({
  date: s.sale_date,
  product: s.product,
  supplierId: String(s.supplier_id),
  categoryId: String(s.category_id),
  quantity: String(s.quantity).replace('.', ','),
  unitPrice: toInputDecimal(s.unit_price / 100),
  discount: s.discount ? toInputDecimal(s.discount / 100) : '',
  notes: s.notes || '',
});

const blank = (prev?: FormState): FormState => ({
  date: prev?.date ?? localDate(),
  product: '',
  supplierId: prev?.supplierId ?? '',
  categoryId: prev?.categoryId ?? '',
  quantity: '1',
  unitPrice: '',
  discount: '',
  notes: '',
});

/** Mostra só cadastros ativos, mas mantém o atual (caso a venda editada use um inativo). */
const visible = (list: Option[], current: string) => list.filter((o) => o.active || String(o.id) === current);

export default function SaleForm({ ctx, editing, onDone }: { ctx: Ctx; editing: Sale | null; onDone: () => void }) {
  const [form, setForm] = useState<FormState>(() => (editing ? fromSale(editing) : blank()));
  const [saving, setSaving] = useState(false);
  const productRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof FormState) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const qty = parseDecimal(form.quantity);
  const unit = parseDecimal(form.unitPrice);
  const disc = form.discount.trim() ? parseDecimal(form.discount) : 0;
  const gross = Number.isFinite(qty) && Number.isFinite(unit) ? grossCents(qty, toCents(unit)) : 0;
  const discount = Number.isFinite(disc) ? toCents(disc) : 0;
  const net = gross - discount;
  const invalid = !Number.isFinite(qty) || qty <= 0 ? 'Quantidade inválida.' : !Number.isFinite(unit) || unit < 0 ? 'Valor unitário inválido.' : !Number.isFinite(disc) || disc < 0 ? 'Desconto inválido.' : discount > gross ? 'O desconto é maior que o valor bruto.' : '';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (invalid) return ctx.notify(invalid, 'error');
    setSaving(true);
    try {
      await api.saveSale(
        { date: form.date, product: form.product, supplierId: Number(form.supplierId), categoryId: Number(form.categoryId), quantity: qty, unitPrice: unit, discount: disc, notes: form.notes },
        editing?.id,
      );
      ctx.changed();
      ctx.notify(editing ? 'Lançamento atualizado.' : 'Venda registrada com sucesso.');
      if (editing) onDone();
      else {
        setForm(blank(form)); // mantém data, fornecedor e categoria para agilizar lançamentos em sequência
        productRef.current?.focus();
      }
    } catch (err) {
      ctx.fail(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel formPanel">
      <div className="panelHead">
        <div>
          <h3>{editing ? 'Editar lançamento' : 'Novo lançamento'}</h3>
          <p>Informe os dados da venda. O total é calculado automaticamente. Use vírgula para centavos (ex.: 129,90).</p>
        </div>
        <span className="pill">{editing ? `Lançamento #${editing.id}` : 'Novo registro'}</span>
      </div>
      <form onSubmit={submit}>
        <div className="formGrid">
          <Field label="Data da venda"><input type="date" value={form.date} onChange={set('date')} required /></Field>
          <Field label="Nome do produto"><input ref={productRef} autoFocus placeholder="Ex.: Whey Protein 900g" maxLength={120} value={form.product} onChange={set('product')} required /></Field>
          <Field label="Fornecedor">
            <select value={form.supplierId} onChange={set('supplierId')} required>
              <option value="">Selecione o fornecedor</option>
              {visible(ctx.lookups.suppliers, form.supplierId).map((s) => <option key={s.id} value={s.id}>{s.name}{s.active ? '' : ' (inativo)'}</option>)}
            </select>
          </Field>
          <Field label="Tipo / categoria">
            <select value={form.categoryId} onChange={set('categoryId')} required>
              <option value="">Selecione a categoria</option>
              {visible(ctx.lookups.categories, form.categoryId).map((c) => <option key={c.id} value={c.id}>{c.name}{c.active ? '' : ' (inativa)'}</option>)}
            </select>
          </Field>
          <Field label="Quantidade"><input inputMode="decimal" value={form.quantity} onChange={set('quantity')} required /></Field>
          <Field label="Valor unitário (R$)"><input inputMode="decimal" placeholder="0,00" value={form.unitPrice} onChange={set('unitPrice')} required /></Field>
          <Field label="Desconto (R$)"><input inputMode="decimal" placeholder="0,00" value={form.discount} onChange={set('discount')} /></Field>
          <Field label="Observações (opcional)"><input placeholder="Detalhes adicionais" maxLength={500} value={form.notes} onChange={set('notes')} /></Field>
        </div>
        <div className="calc">
          <div><small>VALOR BRUTO</small><b>{money(gross)}</b></div>
          <div><small>DESCONTO</small><b className="discount">− {money(discount)}</b></div>
          <div className="net"><small>VALOR LÍQUIDO (A REPASSAR)</small><strong className={net < 0 ? 'neg' : ''}>{money(net)}</strong></div>
        </div>
        {invalid && (form.unitPrice || form.discount) && <p className="formError">{invalid}</p>}
        <div className="formActions">
          {editing ? (
            <button type="button" className="secondary" onClick={onDone}>Cancelar</button>
          ) : (
            <button type="button" className="secondary" onClick={() => setForm(blank())}>Limpar</button>
          )}
          <button className="primary" type="submit" disabled={saving}>
            {editing ? <><Save size={17} /> Salvar alterações</> : <><PlusCircle size={17} /> Salvar lançamento</>}
          </button>
        </div>
      </form>
    </section>
  );
}
