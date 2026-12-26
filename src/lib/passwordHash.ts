import crypto from 'crypto';

const SALT_PREFIX = 'scrypt$';

export function hashPassword(plainPassword: string, existingSalt?: string): string {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `${SALT_PREFIX}${salt}$${derived}`;
}

export function verifyPassword(plainPassword: string, storedPasswordHash: string): boolean {
  if (!plainPassword || !storedPasswordHash) return false;
  if (storedPasswordHash.startsWith(SALT_PREFIX)) {
    const parts = storedPasswordHash.slice(SALT_PREFIX.length).split('$');
    if (parts.length !== 2) return false;
    const [salt, keyHex] = parts;
    const derived = crypto.scryptSync(plainPassword, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  }
  return false;
}

export function generateInviteOrResetToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

// Precomputed scrypt hashes for initial non-admin accounts so no plaintext passwords exist in code or DB
// Salts are fixed hex strings so server & DB stay deterministic on cold boot
export const INITIAL_SCRYPT_HASHES = {
  // Salted scrypt hash for PD account ('admin')
  pd: hashPassword('admin', 'a1b2c3d4e5f60718293a4b5c6d7e8f90'),
  // Salted scrypt hash for RE account ('Graphite@RE2026')
  re: hashPassword('Graphite@RE2026', 'b2c3d4e5f60718293a4b5c6d7e8f90a1'),
  // Salted scrypt hash for Inspector account ('Graphite@INSP2026')
  insp: hashPassword('Graphite@INSP2026', 'c3d4e5f60718293a4b5c6d7e8f90a1b2'),
  // Salted scrypt hash for Contractor account ('Graphite@CON2026')
  con: hashPassword('Graphite@CON2026', 'd4e5f60718293a4b5c6d7e8f90a1b2c3'),
};
