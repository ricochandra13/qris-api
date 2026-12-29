import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { addApi, serverOptions } from '../src/api.js';
import { fingerprint, parseKeys } from '../src/auth.js';
import { parseQris } from '../src/qris.js';
import { STATIC_QRIS } from './sample.js';

async function start(t, options) {
  const app = Fastify(serverOptions);
  await addApi(app, options);
  t.after(() => app.close());
  return (url, payload, key) => {
    const headers = key ? { authorization: `Bearer ${key}` } : {};
    return app.inject(payload === undefined ? { url, headers } : { method: 'POST', url, payload, headers });
  };
}

test('GET /health', async (t) => {
  const call = await start(t);
  const response = await call('/health');
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: 'ok' });
});

test('POST /v1/qris/parse', async (t) => {
  const call = await start(t);
  const response = await call('/v1/qris/parse', { qris: STATIC_QRIS });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), parseQris(STATIC_QRIS));
});

test('POST /v1/qris/dynamic', async (t) => {
  const call = await start(t);
  const response = await call('/v1/qris/dynamic', {
    qris: STATIC_QRIS,
    amount: 15000,
    fee: { type: 'percent', value: 2.5 },
  });
  assert.equal(response.statusCode, 200);
  const { qris, ...details } = response.json();
  assert.equal(details.type, 'dynamic');
  assert.equal(details.amount, 15000);
  assert.deepEqual(details.fee, { type: 'percent', value: 2.5 });
  assert.deepEqual(details, parseQris(qris));
});

test('POST /v1/qris/image returns PNG by default and SVG on request', async (t) => {
  const call = await start(t);
  const png = await call('/v1/qris/image', { qris: STATIC_QRIS });
  assert.equal(png.statusCode, 200);
  assert.equal(png.headers['content-type'], 'image/png');
  assert.equal(png.rawPayload.subarray(1, 4).toString(), 'PNG');
  // every QR module must be exactly 8 pixels wide, or the image turns blurry
  assert.equal(png.rawPayload.readUInt32BE(16) % 8, 0);

  const svg = await call('/v1/qris/image', { qris: STATIC_QRIS, format: 'svg' });
  assert.equal(svg.statusCode, 200);
  assert.match(svg.headers['content-type'], /^image\/svg\+xml/);
  assert.match(svg.body, /^<svg /);
});

test('invalid requests get 400 and invalid QRIS gets 422', async (t) => {
  const call = await start(t);
  const cases = [
    ['/v1/qris/parse', {}, 400, 'INVALID_REQUEST'],
    ['/v1/qris/parse', { qris: 'hello' }, 422, 'MALFORMED_PAYLOAD'],
    ['/v1/qris/dynamic', { qris: STATIC_QRIS, amount: '15000' }, 400, 'INVALID_REQUEST'],
    ['/v1/qris/dynamic', { qris: STATIC_QRIS, amount: 10.5 }, 400, 'INVALID_REQUEST'],
    ['/v1/qris/dynamic', { qris: STATIC_QRIS, amount: 1000, nominal: 1 }, 400, 'INVALID_REQUEST'],
    ['/v1/qris/dynamic', { qris: STATIC_QRIS, amount: 1000, fee: { type: 'percent', value: 150 } }, 422, 'INVALID_FEE'],
    ['/v1/qris/image', { qris: STATIC_QRIS, scale: 999 }, 400, 'INVALID_REQUEST'],
    ['/v1/qris/image', { qris: STATIC_QRIS.replace('BEKASI', 'BEKASO') }, 422, 'INVALID_CHECKSUM'],
  ];
  for (const [url, payload, status, code] of cases) {
    const response = await call(url, payload);
    const label = `${url} ${JSON.stringify(payload).slice(-60)}`;
    assert.equal(response.statusCode, status, label);
    assert.equal(response.json().error.code, code, label);
  }
});

test('oversized bodies and unknown addresses use the same error shape', async (t) => {
  const call = await start(t);
  const large = await call('/v1/qris/parse', { qris: 'a'.repeat(9000) });
  assert.equal(large.statusCode, 413);
  assert.equal(large.json().error.code, 'INVALID_REQUEST');

  const missing = await call('/nothing');
  assert.equal(missing.statusCode, 404);
  assert.equal(missing.json().error.code, 'NOT_FOUND');
});

test('requests over the limit get 429, health checks do not', async (t) => {
  const call = await start(t, { rateLimitMax: 2 });
  for (let i = 0; i < 2; i++) {
    assert.equal((await call('/v1/qris/parse', { qris: STATIC_QRIS })).statusCode, 200);
  }
  const blocked = await call('/v1/qris/parse', { qris: STATIC_QRIS });
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.json().error.code, 'TOO_MANY_REQUESTS');
  assert.equal((await call('/health')).statusCode, 200);
});

test('the OpenAPI document lists every endpoint', async (t) => {
  const call = await start(t);
  const response = await call('/docs/json');
  assert.equal(response.statusCode, 200);
  assert.deepEqual(Object.keys(response.json().paths).sort(), [
    '/health',
    '/v1/qris/dynamic',
    '/v1/qris/image',
    '/v1/qris/parse',
  ]);
});

test('with keys configured, only a valid key gets through', async (t) => {
  const keys = parseKeys(`toko:${fingerprint('kunci-toko')}, bot:${fingerprint('kunci-bot')}`);
  const call = await start(t, { keys });

  for (const key of [undefined, 'salah', fingerprint('kunci-toko')]) {
    for (const url of ['/v1/qris/parse', '/v1/qris/dynamic', '/v1/qris/image']) {
      const response = await call(url, { qris: STATIC_QRIS, amount: 1000 }, key);
      assert.equal(response.statusCode, 401, `${url} ${key}`);
      assert.equal(response.json().error.code, 'UNAUTHORIZED');
      assert.equal(response.headers['www-authenticate'], 'Bearer');
    }
  }
  assert.equal((await call('/v1/qris/parse', { qris: STATIC_QRIS }, 'kunci-toko')).statusCode, 200);
  assert.equal((await call('/v1/qris/parse', { qris: STATIC_QRIS }, 'kunci-bot')).statusCode, 200);
  assert.equal((await call('/health')).statusCode, 200);
  assert.equal((await call('/docs/json')).statusCode, 200);
});

test('each key has its own limit, and guessing keys is limited by address', async (t) => {
  const keys = parseKeys(`toko:${fingerprint('kunci-toko')},bot:${fingerprint('kunci-bot')}`);
  const call = await start(t, { keys, rateLimitMax: 2 });
  const status = async (key) => (await call('/v1/qris/parse', { qris: STATIC_QRIS }, key)).statusCode;

  assert.deepEqual([await status('kunci-toko'), await status('kunci-toko'), await status('kunci-toko')], [200, 200, 429]);
  assert.equal(await status('kunci-bot'), 200);
  assert.deepEqual([await status('a'), await status('b'), await status('c')], [401, 401, 429]);
});

test('API_KEYS with a wrong shape is refused without printing it', () => {
  assert.deepEqual(parseKeys(''), []);
  for (const text of ['rahasia', 'toko:rahasia', `:${fingerprint('x')}`]) {
    assert.throws(() => parseKeys(text), (error) => /API_KEYS/.test(error.message) && !error.message.includes('rahasia'));
  }
});
