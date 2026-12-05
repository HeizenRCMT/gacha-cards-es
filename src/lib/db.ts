import 'dotenv/config';
import mongoose from 'mongoose';
import { ensureSeeded } from './seed';

declare global {
  // eslint-disable-next-line no-var
  var __mongoosePromise: Promise<typeof mongoose> | undefined;
  // eslint-disable-next-line no-var
  var __mongoMemoryServer: { getUri: () => string; stop: () => Promise<void> } | undefined;
  // eslint-disable-next-line no-var
  var __dbSeeded: boolean | undefined;
  // eslint-disable-next-line no-var
  var __dbMode: 'uri' | 'memory' | undefined;
}

export function getDbMode(): 'uri' | 'memory' {
  return globalThis.__dbMode || 'uri';
}

export async function connectDB(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    if (!globalThis.__dbSeeded) {
      globalThis.__dbSeeded = true;
      await ensureSeeded();
    }
    return mongoose;
  }

  if (!globalThis.__mongoosePromise) {
    globalThis.__mongoosePromise = (async () => {
      let uri = (process.env.MONGODB_URI || '').trim();

      if (!uri) {
        try {
          const { MongoMemoryServer } = await import('mongodb-memory-server');
          if (!globalThis.__mongoMemoryServer) {
            globalThis.__mongoMemoryServer = await MongoMemoryServer.create({
              instance: { dbName: 'gacha-cards-es' },
            });
          }
          uri = globalThis.__mongoMemoryServer.getUri();
          globalThis.__dbMode = 'memory';
          console.log('[DB] Conectado a MongoDB en memoria (vista previa local).');
        } catch (err) {
          console.warn(
            '[DB] mongodb-memory-server no disponible; intentando mongodb://127.0.0.1:27017/gacha-cards-es',
            err
          );
          uri = 'mongodb://127.0.0.1:27017/gacha-cards-es';
          globalThis.__dbMode = 'uri';
        }
      } else {
        globalThis.__dbMode = 'uri';
      }

      const conn = await mongoose.connect(uri, {
        bufferCommands: false,
      });

      return conn;
    })().catch((err) => {
      globalThis.__mongoosePromise = undefined;
      throw err;
    });
  }

  const conn = await globalThis.__mongoosePromise;

  if (!globalThis.__dbSeeded) {
    globalThis.__dbSeeded = true;
    await ensureSeeded();
  }

  return conn;
}
