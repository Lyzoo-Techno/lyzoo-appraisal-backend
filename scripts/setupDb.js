/**
 * One-command DB setup:   npm run db:setup
 *
 * Reads DB creds from .env, connects WITHOUT a DB name, runs schema.sql
 * (drops & recreates lyzoo_appraisal), then seed.sql.
 */
require('dotenv').config();
const fs    = require('fs');
const path  = require('path');
const mysql = require('mysql2/promise');

async function run() {
  const schema = fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8');
  const seed   = fs.readFileSync(path.join(__dirname, '..', 'database', 'seed.sql'),   'utf8');

  const conn = await mysql.createConnection({
    host:     process.env.DB_HOST     || 'localhost',
    port:     process.env.DB_PORT     || 3306,
    user:     process.env.DB_USER     || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
  });

  try {
    console.log('→ Running schema.sql…');
    await conn.query(schema);
    console.log('  ✓ schema loaded');

    console.log('→ Running seed.sql…');
    await conn.query(seed);
    console.log('  ✓ seed loaded');

    console.log('\n✅ Database ready. Login with any demo email + password "password123"');
    console.log('   Examples: hr@lyzoo.com · techhead@lyzoo.com · rohan@lyzoo.com\n');
  } catch (e) {
    console.error('❌ Setup failed:', e.message);
    process.exit(1);
  } finally {
    await conn.end();
  }
}
run();
