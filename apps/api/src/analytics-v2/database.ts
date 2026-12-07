import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { analyticsV2Migrations } from './schema.js';

export interface AnalyticsV2Options {
  filename: string;
  readOnly?: boolean;
}

export class AnalyticsV2Database {
  readonly sql: DatabaseSync;

  constructor(readonly options: AnalyticsV2Options) {
    if (!options.readOnly) fs.mkdirSync(path.dirname(options.filename), { recursive: true });
    this.sql = new DatabaseSync(options.filename, { readOnly: options.readOnly });
    this.sql.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
    if (!options.readOnly) {
      this.sql.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA auto_vacuum=INCREMENTAL;');
      this.migrate();
    }
  }

  private migrate() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    ) STRICT;`);
    const applied = this.sql.prepare('SELECT version FROM schema_migrations').all()
      .map((row) => Number(row.version));
    for (const migration of analyticsV2Migrations) {
      if (applied.includes(migration.version)) continue;
      this.sql.exec('BEGIN IMMEDIATE');
      try {
        this.sql.exec(migration.sql);
        this.sql.prepare('INSERT INTO schema_migrations(version,name,applied_at) VALUES(?,?,?)')
          .run(migration.version, migration.name, new Date().toISOString());
        this.sql.exec('COMMIT');
      } catch (error) {
        this.sql.exec('ROLLBACK');
        throw error;
      }
    }
  }

  transaction<T>(work: () => T): T {
    this.sql.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.sql.exec('COMMIT');
      return result;
    } catch (error) {
      this.sql.exec('ROLLBACK');
      throw error;
    }
  }

  status() {
    const pageSize = Number(this.sql.prepare('PRAGMA page_size').get()?.page_size || 0);
    const pageCount = Number(this.sql.prepare('PRAGMA page_count').get()?.page_count || 0);
    const migration = this.sql.prepare('SELECT version,name,applied_at FROM schema_migrations ORDER BY version DESC LIMIT 1').get();
    return { engine: 'sqlite-normalized', schemaVersion: Number(migration?.version || 0), migration, bytes: pageSize * pageCount };
  }

  maintain() {
    this.sql.exec('PRAGMA optimize; PRAGMA incremental_vacuum(2000);');
    return this.status();
  }

  close() { this.sql.close(); }
}

export function analyticsV2Config(dataFile: string) {
  const enabled = process.env.ANALYTICS_V2_ENABLED === 'true';
  const dualWrite = enabled && process.env.ANALYTICS_V2_DUAL_WRITE === 'true';
  const filename = path.resolve(process.env.ANALYTICS_V2_SQLITE_FILE || path.join(path.dirname(dataFile), 'analytics-v2.sqlite'));
  return { enabled, dualWrite, filename };
}
