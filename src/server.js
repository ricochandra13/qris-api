import Fastify from 'fastify';
import { addApi, serverOptions } from './api.js';
import { parseKeys } from './auth.js';

const {
  API_KEYS,
  HOST = '127.0.0.1',
  NODE_ENV,
  PORT = '3000',
  RATE_LIMIT_MAX = '60',
  TRUST_PROXY = 'false',
} = process.env;

const keys = parseKeys(API_KEYS);
if (NODE_ENV === 'production' && keys.length === 0) {
  throw new Error('API_KEYS belum diisi. Di produksi, server tidak menyala tanpa kunci API.');
}

const app = Fastify({ ...serverOptions, logger: true, trustProxy: TRUST_PROXY === 'true' });
await addApi(app, {
  keys: keys.length > 0 ? keys : null,
  rateLimitMax: Number(RATE_LIMIT_MAX),
});

if (keys.length === 0) app.log.warn('API_KEYS kosong, jadi siapa pun yang bisa membuka server ini bisa memakainya');

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await app.close();
    process.exit(0);
  });
}

// not awaited: Vercel waits for this file to finish loading before the server starts listening
app.listen({ host: HOST, port: Number(PORT) }, (error) => {
  if (error) throw error;
});
