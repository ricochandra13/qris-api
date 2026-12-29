import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { fingerprint } from '../src/auth.js';

const env = { ...process.env, HOST: '127.0.0.1', PORT: '0', NODE_ENV: 'production', API_KEYS: '', NODE_OPTIONS: '' };

test('the server refuses to start in production without API keys', () => {
  const result = spawnSync(process.execPath, ['src/server.js'], { env, encoding: 'utf8', timeout: 10_000 });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /API_KEYS belum diisi/);
});

// Vercel turns this Node feature off, so a dependency that needs it only fails after deploying
test('the server runs without require() of ES modules', { timeout: 20_000 }, async (t) => {
  const server = spawn(process.execPath, ['--no-experimental-require-module', 'src/server.js'], {
    env: { ...env, API_KEYS: `uji:${fingerprint('kunci-uji')}` },
  });
  t.after(() => server.kill());

  const url = await new Promise((resolve, reject) => {
    let output = '';
    const read = (chunk) => {
      output += chunk;
      const address = /listening at (http:[^"\s]+)/.exec(output);
      if (address) resolve(address[1]);
    };
    server.stdout.on('data', read);
    server.stderr.on('data', read);
    server.on('exit', () => reject(new Error(output)));
  });

  assert.equal((await fetch(`${url}/health`)).status, 200);
  assert.equal((await fetch(`${url}/docs`)).status, 200);
  assert.equal((await fetch(`${url}/docs/static/swagger-ui.css`)).status, 200);
});
