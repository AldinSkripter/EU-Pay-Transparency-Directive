import { migrateSchema } from './schema.js';
import pg from 'pg';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL_REQUIRED');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await migrateSchema(pool);
  console.log('Database migration complete.');
} finally { await pool.end(); }
