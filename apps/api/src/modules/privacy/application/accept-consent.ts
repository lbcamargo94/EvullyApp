import type { ConsentInput } from '@evully/contracts';
import { assertCurrentLegalVersion, LEGAL_DOCUMENTS } from '@evully/domain';
import type { Actor } from '../../../common/actor';
import type { Clock, IdGenerator } from '../../../common/ports';
import type { PrivacyRepository } from '../ports/privacy-repository';

export interface ConsentDeps {
  repository: PrivacyRepository;
  clock: Clock;
  ids: IdGenerator;
}

/**
 * Accepts the terms of use and the privacy policy in force (LGPD art. 8,
 * BACKEND.md §14). Accepting the same version again changes nothing.
 */
export class AcceptConsent {
  constructor(private readonly deps: ConsentDeps) {}

  async execute(actor: Actor, input: ConsentInput): Promise<void> {
    assertCurrentLegalVersion(input.version);
    const { repository, clock, ids } = this.deps;
    const acceptedAt = clock.nowIso();
    await repository.acceptConsent(
      actor.id,
      input.version,
      LEGAL_DOCUMENTS.map((document) => ({
        id: ids.next(),
        document,
        version: input.version,
        acceptedAt,
      })),
    );
  }
}
