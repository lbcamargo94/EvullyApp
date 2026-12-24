/** Random one-time codes and their keyed hashes. */
export interface SecretCodes {
  /** A new code of `length` decimal digits. */
  generate(length: number): string;
  /** Hash bound to the account, so a stored hash is useless for another one. */
  hash(userId: string, code: string): string;
  /** Compares in constant time. */
  matches(userId: string, code: string, hash: string): boolean;
}

export const SECRET_CODES = Symbol('SecretCodes');
