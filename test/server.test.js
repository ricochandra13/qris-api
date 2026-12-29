import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('the server refuses to start in production without API keys', () => {
  const { API_KEYS, ...env } = process.env;
  const result = spawnSync(process.execPath, ['src/server.js'], {
    env: { ...env, NODE_ENV: 'production', PORT: '0' },
    encoding: 'utf8',
    timeout: 10_000,
  });
  assert.equal(result.status, 1, `API_KEYS: ${API_KEYS ? 'terisi' : 'kosong'}`);
  assert.match(result.stderr, /API_KEYS belum diisi/);
});
