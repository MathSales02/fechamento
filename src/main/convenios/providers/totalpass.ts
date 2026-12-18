import type { CheckinProvider, FetchPage } from './types';
import { ProviderUnavailableError } from './types';
import type { NormalizedCheckin } from '../../../shared/convenios/types';

/**
 * Provedor TotalPass.
 * Ainda sem implementação de rede: ela só será escrita a partir da documentação oficial de parceiros do
 * TotalPass e com credenciais emitidas por eles. Nenhum endereço ou formato é presumido aqui.
 * Para implementar: preencher fetchPage (consulta paginada de check-ins por período) e normalize
 * (conversão para NormalizedCheckin), e mudar `available` para true.
 */
export class TotalPassProvider implements CheckinProvider {
  readonly id = 'totalpass' as const;
  readonly available = false;
  readonly availability =
    'Integração ainda não disponível: depende da documentação oficial de parceiros do TotalPass e de credenciais emitidas por eles. Use o lançamento manual.';

  async fetchPage(): Promise<FetchPage> {
    throw new ProviderUnavailableError(this.availability);
  }

  normalize(): NormalizedCheckin {
    throw new ProviderUnavailableError(this.availability);
  }
}
