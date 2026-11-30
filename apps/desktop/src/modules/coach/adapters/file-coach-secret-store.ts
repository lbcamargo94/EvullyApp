import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CoachSecretStore } from '../ports/coach-ports';

/** The part of Electron `safeStorage` the store uses (Windows DPAPI); tests pass a fake. */
export interface StringEncryption {
  isEncryptionAvailable(): boolean;
  encryptString(plain: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

const PROFILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One encrypted file per profile in the app's private `secrets` folder,
 * outside the database: backups and transfers never carry the key, and a
 * copy of the file is useless on another Windows account (SECURITY.md §2.5).
 */
export class FileCoachSecretStore implements CoachSecretStore {
  constructor(
    private readonly directory: string,
    private readonly encryption: StringEncryption,
  ) {}

  private file(profileId: string): string {
    if (!PROFILE_ID.test(profileId)) throw new Error('Invalid profile id');
    return join(this.directory, `coach-${profileId.toLowerCase()}.bin`);
  }

  available(): boolean {
    return this.encryption.isEncryptionAvailable();
  }

  async has(profileId: string): Promise<boolean> {
    return (await this.read(profileId)) !== null;
  }

  async save(profileId: string, apiKey: string): Promise<void> {
    if (!this.available()) throw new Error('Encryption unavailable');
    const file = this.file(profileId);
    await mkdir(this.directory, { recursive: true });
    const temp = `${file}.tmp`;
    await writeFile(temp, this.encryption.encryptString(apiKey));
    await rename(temp, file);
  }

  async read(profileId: string): Promise<string | null> {
    let encrypted: Buffer;
    try {
      encrypted = await readFile(this.file(profileId));
    } catch {
      return null;
    }
    if (!this.available()) return null;
    try {
      return this.encryption.decryptString(encrypted);
    } catch {
      // Encrypted by another Windows account or damaged: treated as no key.
      return null;
    }
  }

  async remove(profileId: string): Promise<void> {
    await rm(this.file(profileId), { force: true });
  }
}
