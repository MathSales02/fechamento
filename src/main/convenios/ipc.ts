import type { CheckinInput, CheckinQuery, CheckinStatus, IntegrationInfo, PlatformId, UnitInput } from '../../shared/convenios/types';
import { UserError } from '../db/repository';
import type { ConvRepository } from './repository';
import type { ProviderRegistry } from './providers/registry';
import { getCredentials, hasCredentials } from './credentials';
import { runSync } from './sync/engine';

type Handle = (channel: string, fn: (...args: any[]) => unknown) => void;

const asPlatform = (v: unknown): PlatformId => {
  if (v !== 'totalpass' && v !== 'wellhub') throw new UserError('Plataforma inválida.');
  return v;
};

/** Canais IPC do módulo Gestão de Convênios (prefixo "cv:"), separados dos de vendas. */
export function registerConvIpc(handle: Handle, repo: () => ConvRepository, registry: ProviderRegistry) {
  const running = new Set<PlatformId>();

  handle('cv:platforms', () => repo().platforms());
  handle('cv:units', () => repo().units());
  handle('cv:save-unit', (v: UnitInput, id?: number) => repo().saveUnit(v, id ? Number(id) : undefined));
  handle('cv:delete-unit', (id) => repo().deleteUnit(Number(id)));
  handle('cv:suggest-unit', (platformId, date) => repo().suggestUnit(asPlatform(platformId), String(date)));
  handle('cv:save-checkin', (v: CheckinInput, id?: number, opts?: { allowDuplicate?: boolean }) =>
    repo().saveCheckin(v, id ? Number(id) : undefined, { allowDuplicate: !!opts?.allowDuplicate }),
  );
  handle('cv:set-checkin-status', (id, status: CheckinStatus) => repo().setCheckinStatus(Number(id), status));
  handle('cv:delete-checkin', (id) => repo().deleteCheckin(Number(id)));
  handle('cv:list-checkins', (q: CheckinQuery) => repo().listCheckins(q || {}));
  handle('cv:dashboard', () => repo().dashboard());
  handle('cv:sync-runs', (platformId) => repo().syncRuns(platformId ? asPlatform(platformId) : null));
  handle('cv:sync-errors', (runId) => repo().syncErrors(Number(runId)));

  handle('cv:integrations', (): IntegrationInfo[] =>
    repo()
      .platforms()
      .map((p) => {
        const provider = registry[p.id];
        return {
          platform_id: p.id,
          platform_name: p.name,
          available: provider.available,
          availability: provider.availability,
          enabled: !!repo().integrationSettings(p.id)?.enabled,
          hasCredentials: hasCredentials(p.id),
          lastRun: repo().syncRuns(p.id, 1)[0] ?? null,
        };
      }),
  );

  handle('cv:sync', async (platformId) => {
    const id = asPlatform(platformId);
    const provider = registry[id];
    if (!provider.available) throw new UserError(provider.availability);
    if (running.has(id)) throw new UserError('Já existe uma sincronização em andamento para essa plataforma.');
    running.add(id);
    try {
      return await runSync(repo(), provider, id, { trigger: 'manual', credentials: getCredentials(id) });
    } finally {
      running.delete(id);
    }
  });
}
