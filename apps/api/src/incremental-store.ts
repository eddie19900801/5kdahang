import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Change = { path: string; op: 'set' | 'delete'; value?: unknown };
const part = (key: string) => key.replace(/~/g, '~0').replace(/\//g, '~1');
const keys = (path: string) => path.split('/').slice(1).map(k => k.replace(/~1/g, '/').replace(/~0/g, '~'));
const own = (o: object, k: PropertyKey) => Object.prototype.hasOwnProperty.call(o, k);
const object = (v: unknown): v is Record<string, any> => v !== null && typeof v === 'object';

/**
 * SQLite is authoritative. The immutable, verified legacy baseline preserves every
 * historical field. Indexed overrides persist only modified paths, never rewrite
 * that baseline on a visitor event, and retain the original reporting semantics.
 * One application writer is required (the existing API deployment is single-writer).
 */
export class IncrementalStore<T extends object> {
  readonly sql: DatabaseSync;
  readonly data: T;
  private revision = 0;
  private busy = false;
  private closed = false;
  lastCommit = { changes: 0, bytes: 0, milliseconds: 0 };

  constructor(filename: string, seed?: () => T, private readonly readOnly = false) {
    this.sql = new DatabaseSync(filename, { readOnly });
    this.sql.exec('PRAGMA busy_timeout=5000;');
    if (!readOnly) {
      this.sql.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
        CREATE TABLE IF NOT EXISTS legacy_baseline(id INTEGER PRIMARY KEY CHECK(id=1), document TEXT NOT NULL, sha256 TEXT NOT NULL, imported_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS state_overrides(path TEXT PRIMARY KEY, revision INTEGER NOT NULL, operation TEXT NOT NULL CHECK(operation IN ('set','delete')), value TEXT);
        CREATE INDEX IF NOT EXISTS state_revision ON state_overrides(revision);
        CREATE TABLE IF NOT EXISTS storage_meta(name TEXT PRIMARY KEY, value TEXT NOT NULL);`);
    }
    let baseline = this.sql.prepare('SELECT document, sha256 FROM legacy_baseline WHERE id=1').get() as { document: string; sha256: string } | undefined;
    if (!baseline) {
      if (!seed || readOnly) throw new Error('Storage has not been migrated');
      const document = JSON.stringify(seed());
      const sha256 = createHash('sha256').update(document).digest('hex');
      this.sql.exec('BEGIN IMMEDIATE');
      try {
        this.sql.prepare('INSERT INTO legacy_baseline VALUES(1,?,?,?)').run(document, sha256, new Date().toISOString());
        this.sql.prepare("INSERT INTO storage_meta VALUES('schema','1')").run();
        this.sql.prepare("INSERT INTO storage_meta VALUES('revision','0')").run();
        this.sql.exec('COMMIT');
      } catch (e) { this.sql.exec('ROLLBACK'); throw e; }
      baseline = { document, sha256 };
    }
    if (createHash('sha256').update(baseline.document).digest('hex') !== baseline.sha256) throw new Error('Legacy baseline checksum mismatch');
    this.data = JSON.parse(baseline.document) as T;
    // Bounded replay in one read snapshot. Avoid old Node SQLite iterator GC bugs,
    // and do not mix revisions when a read-only verifier runs alongside the API.
    this.sql.exec('BEGIN');
    try {
      const replay = this.sql.prepare('SELECT path,operation,value,revision FROM state_overrides WHERE revision>? ORDER BY revision LIMIT 5000');
      let cursor = 0;
      for (;;) {
        const rows = replay.all(cursor);
        for (const row of rows) {
          this.apply({ path: String(row.path), op: row.operation as 'set' | 'delete', value: row.operation === 'set' ? JSON.parse(String(row.value)) : undefined });
          cursor = Number(row.revision);
        }
        if (rows.length < 5000) break;
      }
      this.revision = Number(this.sql.prepare("SELECT value FROM storage_meta WHERE name='revision'").get()?.value || 0);
      if (this.sql.prepare("SELECT value FROM storage_meta WHERE name='schema'").get()?.value !== '1') throw new Error('Unsupported storage schema');
      this.sql.exec('COMMIT');
    } catch (e) { this.sql.exec('ROLLBACK'); throw e; }
  }

  private apply(change: Change) {
    const path = keys(change.path), key = path.pop()!;
    let parent: any = this.data;
    for (const k of path) {
      if (!own(parent, k) || !object(parent[k])) throw new Error('Invalid persisted parent path');
      parent = parent[k];
    }
    if (change.op === 'delete') delete parent[key];
    else Object.defineProperty(parent, key, { value: change.value, enumerable: true, writable: true, configurable: true });
  }

  mutate<R>(mutator: (data: T) => R): R {
    if (this.closed || this.busy) throw new Error('Storage closed or nested transaction');
    this.busy = true;
    const changes: Change[] = [], undo: Array<() => void> = [], cache = new WeakMap<object, Map<string, object>>(), raw = new WeakMap<object, any>();
    let live = true;
    const unwrap = (v: any, seen = new WeakSet<object>()): any => {
      if (!object(v)) return v;
      if (raw.has(v)) return raw.get(v);
      if (seen.has(v)) return v;
      seen.add(v);
      // Array.filter/map can put transaction proxies inside a new container.
      // Never retain those proxies in the authoritative in-memory document.
      for (const k of Object.keys(v)) {
        const value = unwrap(v[k], seen);
        if (value !== v[k]) Object.defineProperty(v, k, { value, enumerable: true, writable: true, configurable: true });
      }
      return v;
    };
    const wrap = (target: any, path: string): any => {
      if (!object(target)) return target;
      let paths = cache.get(target); if (!paths) { paths = new Map(); cache.set(target, paths); }
      if (paths.has(path)) return paths.get(path);
      const proxy = new Proxy(target, {
        get: (o, k) => {
          // Primitive membership checks must not proxy millions of array positions.
          if (Array.isArray(o) && k === 'includes') return o.includes.bind(o);
          const v = Reflect.get(o, k); return typeof k === 'symbol' ? v : wrap(v, path + '/' + part(k));
        },
        set: (o, k, input) => {
          if (!live || typeof k !== 'string') throw new Error('Mutation outside transaction');
          const existed = own(o, k), previous = o[k];
          if (existed && Object.is(previous, input)) return true;
          const value = unwrap(input);
          if (existed && Object.is(previous, value)) return true;
          if (Array.isArray(o) && k === 'length') {
            const before = o.slice();
            undo.push(() => { o.length = 0; for (let i = 0; i < before.length; i++) if (own(before, i)) o[i] = before[i]; o.length = before.length; });
            Reflect.set(o, k, value);
            // Truncation must erase the legacy tail, including a later re-expansion.
            changes.push({ path, op: 'set', value: o });
          } else {
            const length = Array.isArray(o) ? o.length : undefined;
            undo.push(() => { if (existed) Object.defineProperty(o, k, { value: previous, enumerable: true, writable: true, configurable: true }); else delete o[k]; if (length !== undefined) o.length = length; });
            Object.defineProperty(o, k, { value, enumerable: true, writable: true, configurable: true });
            changes.push({ path: path + '/' + part(k), op: value === undefined ? 'delete' : 'set', value });
          }
          return true;
        },
        deleteProperty: (o, k) => {
          if (!live || typeof k !== 'string') throw new Error('Mutation outside transaction');
          if (!own(o, k)) return true;
          const previous = o[k]; undo.push(() => Object.defineProperty(o, k, { value: previous, enumerable: true, writable: true, configurable: true }));
          delete o[k]; changes.push({ path: path + '/' + part(k), op: 'delete' }); return true;
        },
      });
      paths.set(path, proxy); raw.set(proxy, target); return proxy;
    };
    try {
      const result = mutator(wrap(this.data, ''));
      if (result && typeof (result as any).then === 'function') throw new Error('Storage mutators must be synchronous');
      // Coalesce a request to its final changed paths. A parent replacement already
      // contains all final child changes, so those children must not be replayed twice.
      const final = new Map<string, Change>();
      for (const c of changes) final.set(c.path, c);
      const ordered = [...final.values()].filter(c => {
        for (let end = c.path.lastIndexOf('/'); end > 0; end = c.path.lastIndexOf('/', end - 1)) if (final.has(c.path.slice(0, end))) return false;
        return true;
      });
      this.commit(ordered);
      return unwrap(result);
    } catch (e) { for (let i = undo.length - 1; i >= 0; i--) undo[i](); throw e; }
    finally { live = false; this.busy = false; }
  }

  private commit(changes: Change[]) {
    const started = performance.now();
    // Serialization is limited to changed values, not the historical database.
    const rows = changes.map(c => ({ ...c, encoded: c.op === 'set' ? JSON.stringify(c.value) : null }));
    if (rows.some(r => r.op === 'set' && r.encoded === undefined)) throw new Error('Non-JSON storage value');
    if (!rows.length) { this.lastCommit = { changes: 0, bytes: 0, milliseconds: 0 }; return; }
    const remove = this.sql.prepare('DELETE FROM state_overrides WHERE path>=? AND path<?');
    const upsert = this.sql.prepare('INSERT INTO state_overrides VALUES(?,?,?,?) ON CONFLICT(path) DO UPDATE SET revision=excluded.revision,operation=excluded.operation,value=excluded.value');
    let revision = this.revision;
    this.sql.exec('BEGIN IMMEDIATE');
    try {
      for (const row of rows) {
        remove.run(row.path + '/', row.path + '0');
        upsert.run(row.path, ++revision, row.op, row.encoded ?? null);
      }
      this.sql.prepare("UPDATE storage_meta SET value=? WHERE name='revision'").run(String(revision));
      this.sql.exec('COMMIT'); this.revision = revision;
    } catch (e) { this.sql.exec('ROLLBACK'); throw e; }
    this.lastCommit = { changes: rows.length, bytes: rows.reduce((n, r) => n + Buffer.byteLength(r.path) + Buffer.byteLength(r.encoded || ''), 0), milliseconds: performance.now() - started };
  }

  /** Used offline at cutover to import only changes since the initial snapshot. */
  reconcile(snapshot: T) {
    const diff = (old: any, next: any, target: any) => {
      for (const key of Object.keys(old)) if (!own(next, key)) delete target[key];
      for (const key of Object.keys(next)) {
        const a = old[key], b = next[key];
        if (Object.is(a, b)) continue;
        if (object(a) && object(b) && Array.isArray(a) === Array.isArray(b)) {
          // Arrays in history mostly contain primitives. Compare raw values and
          // only access proxies for changed indices, avoiding a full proxy scan.
          diff(a, b, target[key]);
          if (Array.isArray(b) && a.length !== b.length) target[key].length = b.length;
        } else target[key] = b;
      }
    };
    this.mutate(target => diff(this.data, snapshot, target));
  }

  checkpoint() { if (!this.closed && !this.readOnly) this.sql.exec('PRAGMA wal_checkpoint(PASSIVE)'); }
  compact() {
    if (this.closed || this.readOnly || this.busy) throw new Error('Storage unavailable for compaction');
    this.busy = true;
    try {
      const document = JSON.stringify(this.data);
      const sha256 = createHash('sha256').update(document).digest('hex');
      this.sql.exec('BEGIN IMMEDIATE');
      try {
        this.sql.prepare('UPDATE legacy_baseline SET document=?,sha256=?,imported_at=? WHERE id=1').run(document, sha256, new Date().toISOString());
        this.sql.exec('DELETE FROM state_overrides');
        this.sql.prepare("UPDATE storage_meta SET value='0' WHERE name='revision'").run();
        this.sql.exec('COMMIT');
        this.revision = 0;
      } catch (error) { this.sql.exec('ROLLBACK'); throw error; }
      this.sql.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA incremental_vacuum;');
      return { bytes: Buffer.byteLength(document), sha256 };
    } finally { this.busy = false; }
  }
  stats() {
    const overrides = this.sql.prepare('SELECT count(*) rows,coalesce(sum(length(path)+length(value)),0) bytes FROM state_overrides').get() as {rows:number;bytes:number};
    return { overrides:Number(overrides.rows), overrideBytes:Number(overrides.bytes) };
  }
  close() { if (!this.closed) { this.checkpoint(); this.sql.close(); this.closed = true; } }
}
