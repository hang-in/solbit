import Fastify from 'fastify';
import cors from '@fastify/cors';
import { Server } from 'socket.io';
import { ORBITAL_DATA, type PlanetElements } from '@solbit/shared';

const port = process.env.PORT ? Number(process.env.PORT) : 3001;
const host = process.env.HOST || '0.0.0.0';
const redisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

const REQUIRED_PLANETS = [
  'Sun',
  'Mercury',
  'Venus',
  'Earth',
  'Mars',
  'Jupiter',
  'Saturn',
  'Uranus',
  'Neptune',
  'Pluto',
] as const;

const PLUTO_FALLBACK: PlanetElements = {
  a: 39.48211675,
  e: 0.24882730,
  i: 17.14001206 * Math.PI / 180,
  L: 238.92903833 * Math.PI / 180,
  w: 224.06891629 * Math.PI / 180,
  period: 90560 * 86400,
  rotationPeriod: -153.293,
  axialTilt: 122.53,
};

function buildPlanetPayload() {
  const payload: Record<string, PlanetElements> = { ...(ORBITAL_DATA as Record<string, PlanetElements>) };
  if (!payload.Pluto) payload.Pluto = PLUTO_FALLBACK;
  return payload;
}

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
    const payload = buildPlanetPayload();
    const missing = REQUIRED_PLANETS.filter((name) => !payload[name]);
    if (missing.length > 0) {
      app.log?.warn?.({ missing }, 'Planet payload missing required entries');
    }
    return payload;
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
