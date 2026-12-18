import type { NormalizedCheckin, PlatformId } from '../../../shared/convenios/types';

/** Credenciais de uma plataforma. Só existem no processo principal e nunca vão para o banco ou para a interface. */
export type Credentials = Record<string, string>;

export interface FetchRequest {
  /** Códigos das unidades nesta plataforma (Unit.external_ref). */
  unitRefs: string[];
  since: string; // AAAA-MM-DD
  until: string; // AAAA-MM-DD
  cursor: string | null;
  credentials: Credentials | null;
  signal: AbortSignal;
}

export interface FetchPage {
  items: unknown[];
  nextCursor: string | null;
  done: boolean;
}

/**
 * Contrato de um provedor de check-ins. Cada plataforma tem o seu; o motor de sincronização
 * só conhece este contrato e a estrutura NormalizedCheckin.
 */
export interface CheckinProvider {
  readonly id: PlatformId;
  /** Verdadeiro só quando houver uma implementação real, feita a partir da documentação oficial. */
  readonly available: boolean;
  /** Explicação exibida na tela de Integrações. */
  readonly availability: string;
  /** Busca uma página de check-ins brutos no período. */
  fetchPage(req: FetchRequest): Promise<FetchPage>;
  /** Converte um item bruto da plataforma para a estrutura única do app. Lança erro se o item for inválido. */
  normalize(raw: unknown): NormalizedCheckin;
}

export class ProviderUnavailableError extends Error {}
