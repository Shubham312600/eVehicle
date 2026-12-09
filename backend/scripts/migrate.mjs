import { readFile, readdir } from 'node:fs/promises';
import { Pool } from 'pg';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required to run migrations.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : undefined });
const client = await pool.connect();
try {
  await client.query(`CREATE TABLE IF NOT EXISTS evehicle_schema_migrations (
    migration_name TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await client.query("SELECT pg_advisory_lock(hashtext('evehicle.schema.migrations'))");
  try {
    const names = (await readdir(new URL('../migrations/', import.meta.url)))
      .filter((name) => /^\d+_[a-z0-9_-]+\.sql$/.test(name))
      .sort();
    for (const name of names) {
      await client.query('BEGIN');
      try {
        const alreadyApplied = await client.query('SELECT 1 FROM evehicle_schema_migrations WHERE migration_name = $1', [name]);
        if (alreadyApplied.rowCount) {
          await client.query('COMMIT');
          continue;
        }
        const sql = await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8');
        await client.query(sql);
        await client.query('INSERT INTO evehicle_schema_migrations(migration_name) VALUES ($1)', [name]);
        await client.query('COMMIT');
        process.stdout.write(`Applied ${name}.\n`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock(hashtext('evehicle.schema.migrations'))");
  }
} finally {
  client.release();
  await pool.end();
}
