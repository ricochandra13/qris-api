import { buildApp } from './app.js';

const { HOST = '127.0.0.1', PORT = '3000', RATE_LIMIT_MAX = '60', TRUST_PROXY = 'false' } = process.env;

const app = await buildApp({
  logger: true,
  trustProxy: TRUST_PROXY === 'true',
  rateLimitMax: Number(RATE_LIMIT_MAX),
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await app.close();
    process.exit(0);
  });
}

await app.listen({ host: HOST, port: Number(PORT) });
