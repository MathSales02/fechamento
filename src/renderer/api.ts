import type { Api } from '../shared/types';

/** Remove o prefixo técnico do Electron ("Error invoking remote method ...") das mensagens. */
export function errorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const i = raw.indexOf('[user]');
  if (i >= 0) return raw.slice(i + 6);
  return 'Não foi possível concluir a operação. ' + raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

export const api: Api = window.api;
