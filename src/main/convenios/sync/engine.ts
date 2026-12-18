import type { PlatformId, SyncRun } from '../../../shared/convenios/types';
import { localDate } from '../../../shared/format';
import type { ConvRepository } from '../repository';
import type { CheckinProvider, Credentials } from '../providers/types';

export interface SyncOptions {
  trigger: 'manual' | 'scheduled';
  credentials: Credentials | null;
  /** Período consultado; padrão: últimos 7 dias. */
  since?: string;
  until?: string;
  maxPages?: number;
  signal?: AbortSignal;
}

/** Remove das mensagens qualquer valor de credencial, para que nunca chegue ao histórico. */
export function redact(text: string, credentials: Credentials | null): string {
  let out = String(text ?? '');
  for (const v of Object.values(credentials ?? {})) if (v && v.length >= 4) out = out.split(v).join('***');
  return out;
}

/**
 * Executa uma sincronização: busca as páginas no provedor, normaliza, grava sem duplicar
 * e registra tudo no histórico (cv_sync_runs / cv_sync_errors).
 */
export async function runSync(repo: ConvRepository, provider: CheckinProvider, platformId: PlatformId, opts: SyncOptions): Promise<SyncRun> {
  const until = opts.until ?? localDate();
  const since = opts.since ?? localDate(new Date(Date.now() - 6 * 86_400_000));
  const runId = repo.startRun(platformId, opts.trigger, { start: since, end: until });
  const totals = { received: 0, inserted: 0, updated: 0, duplicates: 0 };
  let warnings = 0;
  let failure: string | null = null;
  const unitRefs = repo.units().filter((u) => u.platform_id === platformId && u.external_ref).map((u) => u.external_ref);
  let cursor = repo.integrationSettings(platformId)?.last_cursor ?? null;
  const signal = opts.signal ?? new AbortController().signal;

  try {
    for (let page = 0; page < (opts.maxPages ?? 100); page++) {
      const res = await provider.fetchPage({ unitRefs, since, until, cursor, credentials: opts.credentials, signal });
      const normalized = [];
      for (const raw of res.items) {
        try {
          normalized.push(provider.normalize(raw));
        } catch (e) {
          totals.received++;
          warnings++;
          repo.addSyncError(runId, 'warning', 'normalize_failed', 'Um check-in recebido não pôde ser lido e foi ignorado.', redact((e as Error).message, opts.credentials));
        }
      }
      const { counts, problems } = repo.upsertNormalized(runId, normalized);
      totals.received += counts.received;
      totals.inserted += counts.inserted;
      totals.updated += counts.updated;
      totals.duplicates += counts.duplicates;
      for (const p of problems) {
        warnings++;
        repo.addSyncError(runId, 'warning', p.code, p.message, redact(p.detail, opts.credentials));
      }
      cursor = res.nextCursor;
      repo.setCursor(platformId, cursor);
      if (res.done || !res.nextCursor) break;
    }
  } catch (e) {
    failure = redact((e as Error)?.message || 'Erro desconhecido', opts.credentials);
    repo.addSyncError(runId, 'error', 'fetch_failed', 'A consulta à plataforma falhou.', failure);
  }

  const status = failure ? (totals.received ? 'partial' : 'error') : warnings ? 'partial' : 'success';
  const message = failure
    ? `Falha na consulta: ${failure}`
    : `${totals.inserted} novo(s), ${totals.updated} atualizado(s), ${totals.duplicates} já existente(s)${warnings ? `, ${warnings} aviso(s)` : ''}.`;
  repo.finishRun(runId, status, totals, message);
  return repo.syncRuns(platformId, 1)[0];
}
