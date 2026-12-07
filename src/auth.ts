import { createHash, timingSafeEqual } from 'node:crypto';

/** Compare fixed-length hashes to avoid leaking a local MCP token via timing. */
export function authorized(authorizationHeader: string | undefined, expected: string): boolean {
  const match = /^Bearer ([^\s]+)$/.exec(authorizationHeader ?? '');
  if (!match || !expected) return false;
  const presentedHash = createHash('sha256').update(match[1]).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(presentedHash, expectedHash);
}
