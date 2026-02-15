import Fastify from 'fastify';
import cors from '@fastify/cors';
import { Server } from 'socket.io';
import { ORBITAL_DATA } from '@solbit/shared';

const port = process.env.PORT ? Number(process.env.PORT) : 3001;
const host = process.env.HOST || '0.0.0.0';
const redisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

async function main() {
  const app = Fastify({ logger: false });
  await app.register(cors, { origin: true });

  let redis: any = null;
  let systemStartTime = String(Date.now());
  if (process.env.USE_REDIS !== 'false') {
    try {
      const mod: any = await import('redis');
      redis = mod.createClient({ url: redisUrl });
      await redis.connect();
      const existing = await redis.get('systemStartTime');
      if (existing) {
        systemStartTime = existing;
      } else {
        await redis.set('systemStartTime', systemStartTime);
      }
    } catch (err) {
      app.log?.warn?.({ err }, 'Redis unavailable, using in-memory systemStartTime');
    }
  }

  app.get('/api/planets', async () => {
    return ORBITAL_DATA;
  });
  app.get('/api/system-start', async () => {
    return { systemStartTime: Number(systemStartTime) };
  });

  const server = await app.listen({ port, host });

  const io = new Server(app.server, {
    cors: { origin: '*' }
  });

  io.on('connection', (socket) => {
    socket.emit('solar-pulse', { t: Date.now() });
    socket.on('client-ping', (payload: { ct: number }) => {
      socket.emit('client-pong', { st: Date.now(), ct: payload?.ct ?? 0 });
    });
  });

  const timer = setInterval(() => {
    io.emit('solar-pulse', { t: Date.now() });
  }, 1000);

  process.on('SIGINT', async () => {
    clearInterval(timer);
    await app.close();
    if (redis) {
      await redis.disconnect();
    }
    io.close();
    process.exit(0);
  });

  return server;
}

main();
