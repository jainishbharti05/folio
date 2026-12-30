import { createHash, randomBytes } from 'node:crypto';

export function createInviteToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Fast is fine here, unlike for passwords: nobody can guess 32 random bytes. */
export function hashInviteToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}
