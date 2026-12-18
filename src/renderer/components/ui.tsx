import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Pencil, Trash2, X } from 'lucide-react';
import type { Sale } from '../../shared/types';
import { brDate, formatQty, money } from '../../shared/format';

export type ToastState = { kind: 'success' | 'error'; text: string } | null;

export function Toast({ toast, onClose }: { toast: ToastState; onClose: () => void }) {
  if (!toast) return null;
  return (
    <div className={`toast ${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'}>
      {toast.kind === 'error' ? <AlertTriangle size={16} strokeWidth={1.75} /> : <CheckCircle2 size={16} strokeWidth={1.75} />}
      <span>{toast.text}</span>
      <button className="iconBtn" onClick={onClose} title="Fechar"><X size={16} strokeWidth={1.75} /></button>
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="stat">
      <span className="statLabel">{label}</span>
      <strong className="figure">{value}</strong>
      <small>{hint}</small>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <em>{hint}</em>}
    </label>
  );
}

export function SalesTable({ sales, onEdit, onDelete, showNotes, compact }: { sales: Sale[]; onEdit?: (s: Sale) => void; onDelete?: (s: Sale) => void; showNotes?: boolean; compact?: boolean }) {
  return (
    <div className="tableWrap">
      <table>
        <thead>
          <tr>
            <th>Data</th><th>Produto</th><th>Fornecedor</th>{!compact && <th>Categoria</th>}
            <th className="r">Qtd.</th>{!compact && <><th className="r">Unitário</th><th className="r">Desconto</th></>}<th className="r">Líquido</th>
            {(onEdit || onDelete) && <th />}
          </tr>
        </thead>
        <tbody>
          {sales.map((s) => (
            <tr key={s.id}>
              <td className="num muted">{brDate(s.sale_date)}</td>
              <td>
                <span className="strong cut" title={s.product}>{s.product}</span>
                {showNotes && s.notes && <div className="note">{s.notes}</div>}
              </td>
              <td><span className="cut" title={s.supplier_name}>{s.supplier_name}</span></td>
              {!compact && <td><span className="category">{s.category_name}</span></td>}
              <td className="r num">{formatQty(s.quantity)}</td>
              {!compact && <td className="r num">{money(s.unit_price)}</td>}
              {!compact && <td className="r num muted">{s.discount ? `− ${money(s.discount)}` : '—'}</td>}
              <td className="r num strong">{money(s.net)}</td>
              {(onEdit || onDelete) && (
                <td className="actions">
                  {onEdit && <button className="iconBtn" title="Editar" onClick={() => onEdit(s)}><Pencil size={16} strokeWidth={1.75} /></button>}
                  {onDelete && <button className="iconBtn danger" title="Excluir" onClick={() => onDelete(s)}><Trash2 size={16} strokeWidth={1.75} /></button>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {sales.length === 0 && <div className="empty">Nenhum lançamento encontrado</div>}
    </div>
  );
}

export const confirmDeleteSale = (s: Sale) =>
  window.confirm(`Excluir o lançamento "${s.product}" de ${brDate(s.sale_date)} (${money(s.net)})?\n\nEsta ação não pode ser desfeita.`);
