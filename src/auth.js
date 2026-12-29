import { createHash, timingSafeEqual } from 'node:crypto';

export const fingerprint = (key) => createHash('sha256').update(key).digest('hex');

// API_KEYS holds "name:fingerprint" pairs, so the keys themselves are never stored
export function parseKeys(text = '') {
  const entries = text.split(',').map((entry) => entry.trim()).filter(Boolean);
  return entries.map((entry, index) => {
    const match = /^([\w-]{1,40}):([0-9a-f]{64})$/i.exec(entry);
    if (!match) {
      throw new Error(`API_KEYS nomor ${index + 1} tidak sesuai bentuk nama:sidik. Buat dengan: npm run key -- nama`);
    }
    return { name: match[1], hash: Buffer.from(match[2], 'hex') };
  });
}

export function findClient(keys, authorization = '') {
  const key = /^Bearer (\S+)$/i.exec(authorization)?.[1];
  if (!key) return null;
  const hash = Buffer.from(fingerprint(key), 'hex');
  return keys.find((entry) => timingSafeEqual(entry.hash, hash))?.name ?? null;
}
