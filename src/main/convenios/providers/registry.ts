import type { PlatformId } from '../../../shared/convenios/types';
import type { CheckinProvider } from './types';
import { TotalPassProvider } from './totalpass';
import { WellhubProvider } from './wellhub';

export type ProviderRegistry = Record<PlatformId, CheckinProvider>;

export const createRegistry = (): ProviderRegistry => ({
  totalpass: new TotalPassProvider(),
  wellhub: new WellhubProvider(),
});
