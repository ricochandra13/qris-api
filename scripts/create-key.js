import { randomBytes } from 'node:crypto';
import { fingerprint, parseKeys } from '../src/auth.js';

const name = process.argv[2] ?? '';
const key = `qris_${randomBytes(32).toString('base64url')}`;
const entry = `${name}:${fingerprint(key)}`;

try {
  parseKeys(entry);
} catch {
  console.error('Beri nama untuk kuncinya: huruf, angka, - atau _. Contoh: npm run key -- toko-saya');
  process.exit(1);
}

console.log(`Kunci untuk pemakai (hanya tampil sekali, simpan baik-baik):\n${key}\n`);
console.log(`Tambahkan ke API_KEYS di server:\n${entry}`);
