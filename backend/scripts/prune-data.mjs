import { Pool } from 'pg';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required to prune retained data.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : undefined });
try {
  const consent = await pool.query('DELETE FROM vehicle_consent_audit WHERE expires_at <= NOW()');
  const rateWindows = await pool.query("DELETE FROM vehicle_provider_rate_windows WHERE window_start < NOW() - INTERVAL '1 day'");
  process.stdout.write(`Pruned ${consent.rowCount ?? 0} expired consent events and ${rateWindows.rowCount ?? 0} old provider rate windows.\n`);
} finally {
  await pool.end();
}
