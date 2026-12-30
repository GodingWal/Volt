import type { AccessProvider } from './AccessProvider';
import { KisiProvider } from './KisiProvider';
import { MockProvider } from './MockProvider';
import { VoltNodeProvider } from './VoltNodeProvider';

export class UnknownProviderError extends Error {
  code = 'PROVIDER_UNCONFIGURED' as const;
  constructor(name: string) {
    super(`Unknown access provider: ${name || '(empty)'}`);
    this.name = 'UnknownProviderError';
  }
}

const mockProvider = new MockProvider();
const kisiProvider = new KisiProvider();
const voltNodeProvider = new VoltNodeProvider();

/**
 * Resolve a door's access provider. Unknown provider names FAIL CLOSED:
 * they must never fall back to the mock provider, which reports success.
 */
export function getAccessProvider(name: string): AccessProvider {
  const normalized = (name || '').toUpperCase();
  if (normalized === 'MOCK') return mockProvider;
  if (normalized === 'KISI') return kisiProvider;
  if (normalized === 'VOLT_NODE') return voltNodeProvider;
  throw new UnknownProviderError(name);
}
