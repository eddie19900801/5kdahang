import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

const filename = process.argv[2] || '/app/data/db.json.sqlite';
const db = new DatabaseSync(filename, { readOnly: true });
const one = (sql) => db.prepare(sql).get();
const all = (sql) => db.prepare(sql).all();
const bytes = (value) => Buffer.byteLength(JSON.stringify(value));
const count = (value) => Array.isArray(value) ? value.length : value && typeof value === 'object' ? Object.keys(value).length : value == null ? 0 : 1;
const safePath = (value) => {
  const path = String(value);
  if (!path.startsWith('/traffic/rawIpDaily/')) return path;
  const parts = path.split('/');
  const raw = parts.at(-1) || '';
  parts[parts.length - 1] = `hash:${createHash('sha256').update(raw).digest('hex').slice(0, 10)}`;
  return parts.join('/');
};

const pageSize = Number(one('PRAGMA page_size').page_size);
const pageCount = Number(one('PRAGMA page_count').page_count);
const freePages = Number(one('PRAGMA freelist_count').freelist_count);
const baselineRow = one('SELECT document,sha256,imported_at FROM legacy_baseline WHERE id=1');
const baseline = JSON.parse(String(baselineRow.document));
const override = one('SELECT count(*) rows,coalesce(sum(length(path)),0) path_bytes,coalesce(sum(length(value)),0) value_bytes FROM state_overrides');
const roots = Object.entries(baseline).map(([name, value]) => ({ name, bytes: bytes(value), items: count(value) })).sort((a, b) => b.bytes - a.bytes);
const branches = ['analytics', 'traffic', 'channels', 'adCenter', 'appPackageDaily', 'searchAnalytics']
  .flatMap((root) => Object.entries(baseline[root] || {}).map(([name, value]) => ({ path: `/${root}/${name}`, bytes: bytes(value), items: count(value) })))
  .sort((a, b) => b.bytes - a.bytes);
const report = {
  generatedAt: new Date().toISOString(),
  filename,
  sqlite: {
    pageSize,
    pageCount,
    freePages,
    logicalBytes: pageSize * pageCount,
    reclaimableBytes: pageSize * freePages,
    baselineBytes: Buffer.byteLength(String(baselineRow.document)),
    baselineImportedAt: baselineRow.imported_at,
    overrideRows: Number(override.rows),
    overridePathBytes: Number(override.path_bytes),
    overrideValueBytes: Number(override.value_bytes),
  },
  baselineRoots: roots,
  largestBusinessBranches: branches.slice(0, 40),
  overrideFamilies: all(`SELECT
    CASE
      WHEN path LIKE '/analytics/iconDaily/%' THEN '/analytics/iconDaily'
      WHEN path LIKE '/analytics/iconHourly/%' THEN '/analytics/iconHourly'
      WHEN path LIKE '/analytics/elementDaily/%' THEN '/analytics/elementDaily'
      WHEN path LIKE '/traffic/rawIpDaily/%' THEN '/traffic/rawIpDaily'
      WHEN path LIKE '/traffic/channelDaily/%' THEN '/traffic/channelDaily'
      WHEN path LIKE '/traffic/daily/%' THEN '/traffic/daily'
      WHEN path LIKE '/channels/%' THEN '/channels'
      ELSE substr(path,1,CASE WHEN instr(substr(path,2),'/')=0 THEN length(path) ELSE instr(substr(path,2),'/') END)
    END family,
    count(*) rows,
    coalesce(sum(length(path)),0) path_bytes,
    coalesce(sum(length(value)),0) value_bytes
    FROM state_overrides GROUP BY family ORDER BY rows DESC LIMIT 40`),
  largestOverrides: all('SELECT path,operation,length(value) bytes,revision FROM state_overrides ORDER BY length(value) DESC LIMIT 30')
    .map((row) => ({ ...row, path: safePath(row.path) })),
  objectSizes: (() => {
    try { return all('SELECT name,sum(pgsize) bytes,sum(unused) unused,count(*) pages FROM dbstat GROUP BY name ORDER BY bytes DESC'); }
    catch { return []; }
  })(),
};

console.log(JSON.stringify(report, null, 2));
db.close();
