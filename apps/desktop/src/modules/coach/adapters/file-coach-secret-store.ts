import { EncryptedFileStore, type StringEncryption } from '../../shared/encrypted-file-store';
import type { CoachSecretStore } from '../ports/coach-ports';

export type { StringEncryption };

/** Coach API keys, one encrypted file per profile (SECURITY.md §2.5). */
export class FileCoachSecretStore extends EncryptedFileStore implements CoachSecretStore {
  constructor(directory: string, encryption: StringEncryption) {
    super(directory, 'coach', encryption);
  }
}
