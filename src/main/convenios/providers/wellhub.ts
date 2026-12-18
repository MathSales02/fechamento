import type { CheckinProvider, FetchPage } from './types';
import { ProviderUnavailableError } from './types';
import type { NormalizedCheckin } from '../../../shared/convenios/types';

/**
 * Provedor Wellhub.
 * Ainda sem implementação de rede: ela só será escrita a partir da documentação oficial de parceiros do
 * Wellhub e com credenciais emitidas por eles. Nenhum endereço ou formato é presumido aqui.
 * Observação: se a plataforma só entregar check-ins por webhook (chamada para um endereço público),
 * um app de desktop sem servidor não consegue recebê-los; é preciso uma consulta por período.
 */
export class WellhubProvider implements CheckinProvider {
  readonly id = 'wellhub' as const;
  readonly available = false;
  readonly availability =
    'Integração ainda não disponível: depende da documentação oficial de parceiros do Wellhub e de credenciais emitidas por eles. Use o lançamento manual.';

  async fetchPage(): Promise<FetchPage> {
    throw new ProviderUnavailableError(this.availability);
  }

  normalize(): NormalizedCheckin {
    throw new ProviderUnavailableError(this.availability);
  }
}
