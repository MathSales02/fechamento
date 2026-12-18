import type { CheckinSource, CheckinStatus, PlatformId, Unit } from '../../../../shared/convenios/types';

export const PLATFORMS: [PlatformId, string][] = [
  ['totalpass', 'TotalPass'],
  ['wellhub', 'Wellhub'],
];

export const platformName = (id: PlatformId) => (id === 'totalpass' ? 'TotalPass' : 'Wellhub');

export const SOURCE_LABEL: Record<CheckinSource, string> = { manual: 'Manual', import: 'Importado', api: 'Integração' };
export const STATUS_LABEL: Record<CheckinStatus, string> = { valid: 'Válido', cancelled: 'Cancelado' };

/** "dias 1 a 15" ou "mês todo". */
export const dayRange = (u: Pick<Unit, 'day_from' | 'day_to'>) => (u.day_from ? `dias ${u.day_from} a ${u.day_to}` : 'mês todo');

/** A unidade recebe os check-ins da plataforma neste dia? */
export const receivesOn = (u: Pick<Unit, 'day_from' | 'day_to' | 'active'>, date: string) => {
  if (!u.active) return false;
  if (!u.day_from) return true;
  const d = Number(date.slice(8, 10));
  return d >= u.day_from && d <= (u.day_to ?? 31);
};

export function PlatformTag({ id }: { id: PlatformId }) {
  return <span className={`platformTag ${id}`}>{platformName(id)}</span>;
}
