// Database tests: creates a fresh database, loads the Supabase stub and the real schema
// (twice, to check it can be run again safely), then runs the Row Level Security checks.
// Needs psql and a Postgres server; PG* environment variables say where (PGHOST, PGPORT, PGUSER…).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const db = process.env.TEST_DB || 'mis_sitios_test';
const file = (p) => fileURLToPath(new URL(p, import.meta.url));

function psql(database, args) {
  const r = spawnSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', database, ...args], {
    encoding: 'utf8',
  });
  process.stdout.write(r.stdout.replace(/^NOTICE:.*\n/gm, ''));
  const errors = r.stderr.replace(/^(psql:[^\n]*: )?NOTICE:.*\n/gm, '');
  if (r.status !== 0) {
    process.stderr.write(errors);
    process.exit(1);
  }
}

psql('postgres', ['-c', `drop database if exists ${db} with (force)`, '-c', `create database ${db}`]);
psql(db, ['-f', file('./supabase-stub.sql')]);
psql(db, ['-f', file('../../supabase/schema.sql')]);
psql(db, ['-f', file('../../supabase/schema.sql')]);
psql(db, ['-f', file('./rls.test.sql')]);
