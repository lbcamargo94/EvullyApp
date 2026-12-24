import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type { SecretCodes } from '../ports/secret-codes';

/** Codes from the system's secure random source, hashed with HMAC-SHA256 and the auth secret. */
export class HmacSecretCodes implements SecretCodes {
  constructor(private readonly secret: string) {}

  generate(length: number): string {
    let code = '';
    for (let i = 0; i < length; i += 1) code += String(randomInt(10));
    return code;
  }

  hash(userId: string, code: string): string {
    return createHmac('sha256', this.secret)
      .update(`account-deletion:${userId}:${code}`)
      .digest('base64url');
  }

  matches(userId: string, code: string, hash: string): boolean {
    const expected = Buffer.from(hash);
    const actual = Buffer.from(this.hash(userId, code));
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }
}
