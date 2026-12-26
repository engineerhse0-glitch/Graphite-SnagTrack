import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function isPostgresConfigured(): boolean {
  if (process.env.VERCEL) {
    return Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL);
  }
  return Boolean(
    process.env.DATABASE_URL ||
      process.env.POSTGRES_URL ||
      process.env.SQL_HOST
  );
}

export const createPool = () => {
  if (!global._postgresPool) {
    const connStr = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    global._postgresPool = connStr
      ? new Pool({
          connectionString: connStr,
          max: 10,
          connectionTimeoutMillis: 3000,
        })
      : new Pool({
          host: process.env.SQL_HOST || '127.0.0.1',
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
          max: 10,
          connectionTimeoutMillis: 3000,
        });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });

