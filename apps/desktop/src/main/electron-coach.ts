import { net, safeStorage } from 'electron';
import { FileCoachSecretStore } from '../modules/coach/adapters/file-coach-secret-store';
import { OpenAIProvider } from '../modules/coach/adapters/openai-provider';

/**
 * Evully Coach AI in main (README §21.5): the key is encrypted with
 * `safeStorage` (Windows DPAPI) and the provider is called with `net.fetch`,
 * from main only; the renderer stays without network (SECURITY.md §2.1).
 */
export function electronCoach(secretsDirectory: string) {
  return {
    secrets: new FileCoachSecretStore(secretsDirectory, safeStorage),
    provider: new OpenAIProvider((url, init) => net.fetch(url, init)),
  };
}
