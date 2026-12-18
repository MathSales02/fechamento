import type { ReactNode } from 'react';
import { money } from '../../shared/format';
import logo from '../assets/logo.png';

export interface ReceiptLine {
  key: string | number;
  label: string;
  meta?: string;
  cents: number;
}

/**
 * Recibo de repasse: o "momento" da interface. Papel claro com borda serrilhada,
 * valores em mono e a linha pontilhada (assinatura visual) entre o nome e o valor.
 */
export function Receipt({ title, period, lines, totalLabel = 'Total a repassar', total, footer }: {
  title: string;
  period: string;
  lines: ReceiptLine[];
  totalLabel?: string;
  total: number;
  footer?: ReactNode;
}) {
  return (
    <div className="receipt" role="group" aria-label={title}>
      <div className="receiptHead">
        <img className="receiptLogo" src={logo} alt="" />
        <b>{title}</b>
        <span>{period}</span>
      </div>
      <div className="receiptLines">
        {lines.map((l) => (
          <div className="receiptLine" key={l.key}>
            <Leader label={l.label} value={money(l.cents)} />
            {l.meta && <small>{l.meta}</small>}
          </div>
        ))}
      </div>
      <div className="receiptTotal">
        <Leader label={totalLabel} value={money(total)} />
      </div>
      {footer && <div className="receiptFoot">{footer}</div>}
    </div>
  );
}

/** Nome ······ valor, como num cupom. */
export function Leader({ label, value }: { label: string; value: string }) {
  return (
    <div className="leader">
      <span className="leaderLabel">{label}</span>
      <i aria-hidden="true" />
      <span className="leaderValue">{value}</span>
    </div>
  );
}
