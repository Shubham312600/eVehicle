import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required to run migrations.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : undefined });
try {
  const migration = await readFile(new URL('../migrations/001_provider_settings.sql', import.meta.url), 'utf8');
  await pool.query(migration);
  process.stdout.write('Provider configuration migration applied.\n');
} finally {
  await pool.end();
}
