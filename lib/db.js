import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { COLUMN_MIGRATIONS, SCHEMA_STATEMENTS } from './schema.js';

export class DbNotConfiguredError extends Error {
  constructor(message = 'Database cloud belum dikonfigurasi') {
    super(message);
    this.name = 'DbNotConfiguredError';
    this.status = 503;
  }
}

export class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'AppError';
    this.status = status;
  }
}

const normalizeParam = (val) => {
  if (val === undefined) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  return val;
};

const normalizeParams = (params = []) => params.map(normalizeParam);

// ---------- AES-256-GCM ENCRYPTION HELPERS ----------
const ENC_MAGIC = Buffer.from('MHENC1'); // 6 bytes
const SQLITE_MAGIC = Buffer.from('SQLite format 3');

function parseKeyHex(keyHex) {
  const clean = String(keyHex || '').trim();
  if (!clean) return null;
  if (!/^[a-f0-9]{64}$/i.test(clean)) {
    throw new Error('MH_DB_ENCRYPTION_KEY harus berupa 64 karakter hex (32 byte)');
  }
  return Buffer.from(clean, 'hex');
}

export function encryptBuffer(plainBuf, keyHex = process.env.MH_DB_ENCRYPTION_KEY) {
  const buf = Buffer.isBuffer(plainBuf) ? plainBuf : Buffer.from(plainBuf);
  const key = parseKeyHex(keyHex);
  if (!key) return buf;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(buf), cipher.final()]);
  const authTag = cipher.getAuthTag(); // 16 bytes
  return Buffer.concat([ENC_MAGIC, iv, authTag, encrypted]);
}

export function decryptBuffer(rawBuf, keyHex = process.env.MH_DB_ENCRYPTION_KEY) {
  const buf = Buffer.isBuffer(rawBuf) ? rawBuf : Buffer.from(rawBuf);
  if (buf.length >= ENC_MAGIC.length && buf.subarray(0, ENC_MAGIC.length).equals(ENC_MAGIC)) {
    const key = parseKeyHex(keyHex);
    if (!key) {
      throw new Error('MH_DB_ENCRYPTION_KEY wajib diset untuk membuka database terenkripsi');
    }
    const iv = buf.subarray(6, 18);
    const authTag = buf.subarray(18, 34);
    const ciphertext = buf.subarray(34);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  }
  if (buf.length >= SQLITE_MAGIC.length && buf.subarray(0, SQLITE_MAGIC.length).equals(SQLITE_MAGIC)) {
    return buf;
  }
  throw new Error('Format file database cloud tidak dikenali atau korup');
}

// ---------- CLOUDFLARE D1 DRIVER (OPTIONAL) ----------
function createD1Driver({ accountId, databaseId, apiToken }) {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;

  async function execSingle(sql, params = []) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sql, params: normalizeParams(params) }),
    });
    const text = await res.text();
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new AppError(`Respon Cloudflare D1 tidak valid (HTTP ${res.status})`, 502);
    }
    if (!res.ok || !payload.success) {
      const msg = payload?.errors?.[0]?.message || `Cloudflare D1 error (HTTP ${res.status})`;
      throw new Error(`D1_ERROR: ${msg}`);
    }
    const result = Array.isArray(payload.result) ? payload.result[0] : payload.result;
    return {
      rows: Array.isArray(result?.results) ? result.results : [],
      meta: result?.meta || {},
      changes: Number(result?.meta?.changes || 0),
    };
  }

  return {
    kind: 'cloudflare-d1',
    cacheKey: `d1:${accountId}:${databaseId}`,
    query: execSingle,
    async get(sql, params = []) {
      const { rows } = await execSingle(sql, params);
      return rows[0] || null;
    },
    async run(sql, params = []) {
      const { changes, meta } = await execSingle(sql, params);
      return { changes, meta };
    },
    async batch(statements) {
      const results = [];
      for (const stmt of statements) {
        if (typeof stmt === 'string') {
          results.push(await execSingle(stmt, []));
        } else {
          results.push(await execSingle(stmt.sql, stmt.params || []));
        }
      }
      return results;
    },
    async execDDL(ddlStatements) {
      const chunkSize = 10;
      for (let i = 0; i < ddlStatements.length; i += chunkSize) {
        const chunk = ddlStatements.slice(i, i + chunkSize).join(';\n') + ';';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ sql: chunk }),
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.success) {
          for (const s of ddlStatements.slice(i, i + chunkSize)) {
            await execSingle(s, []);
          }
        }
      }
      for (const m of COLUMN_MIGRATIONS) {
        try {
          await execSingle(m, []);
        } catch (err) {
          if (!/duplicate column/i.test(String(err?.message || ''))) throw err;
        }
      }
    },
  };
}

// ---------- LOCAL SQLITE DRIVER ----------
const sqliteInstances = new Map();

function wrapSqliteInstance(sqliteDb, { kind, cacheKey, onWrite = null }) {
  const runOne = (sql, params = []) => {
    const trimmed = sql.trim();
    const bound = normalizeParams(params);
    const stmt = sqliteDb.prepare(trimmed);
    const isRead = /^(SELECT|PRAGMA|WITH|EXPLAIN)\b/i.test(trimmed);
    if (isRead) {
      const rows = stmt.all(...bound);
      return { rows, meta: { changes: 0 }, changes: 0 };
    }
    const info = stmt.run(...bound);
    const changes = Number(info?.changes || 0);
    if (onWrite && changes >= 0) onWrite();
    return { rows: [], meta: { changes }, changes };
  };

  return {
    kind,
    cacheKey,
    async query(sql, params = []) {
      return runOne(sql, params);
    },
    async get(sql, params = []) {
      const stmt = sqliteDb.prepare(sql.trim());
      const row = stmt.get(...normalizeParams(params));
      return row || null;
    },
    async run(sql, params = []) {
      const { changes, meta } = runOne(sql, params);
      return { changes, meta };
    },
    async batch(statements) {
      sqliteDb.exec('BEGIN IMMEDIATE;');
      try {
        const results = [];
        for (const stmt of statements) {
          if (typeof stmt === 'string') {
            results.push(runOne(stmt, []));
          } else {
            results.push(runOne(stmt.sql, stmt.params || []));
          }
        }
        sqliteDb.exec('COMMIT;');
        if (onWrite) onWrite();
        return results;
      } catch (err) {
        sqliteDb.exec('ROLLBACK;');
        throw err;
      }
    },
    async execDDL(ddlStatements) {
      for (const s of ddlStatements) {
        sqliteDb.exec(s);
      }
      for (const m of COLUMN_MIGRATIONS) {
        try {
          sqliteDb.exec(m);
        } catch (err) {
          if (!/duplicate column/i.test(String(err?.message || ''))) throw err;
        }
      }
    },
  };
}

async function createSqliteDriver(dbPath) {
  const resolved = dbPath === ':memory:' ? ':memory:' : path.resolve(dbPath);
  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }
  let sqliteDb = sqliteInstances.get(resolved);
  if (!sqliteDb) {
    const { DatabaseSync } = await import('node:sqlite');
    sqliteDb = new DatabaseSync(resolved);
    sqliteDb.exec('PRAGMA foreign_keys = ON;');
    if (resolved !== ':memory:') {
      sqliteDb.exec('PRAGMA journal_mode = WAL;');
    }
    sqliteInstances.set(resolved, sqliteDb);
  }
  return wrapSqliteInstance(sqliteDb, { kind: 'sqlite', cacheKey: `sqlite:${resolved}` });
}

// ---------- VERCEL CLOUD SQLITE DRIVER (ENCRYPTED VERCEL BLOB) ----------
const CLOUD_BLOB_PATH = 'menujuhalal/db-v2.sqlite.enc';
const CLOUD_LOCAL_PATH = path.join(os.tmpdir(), 'menujuhalal-cloud.sqlite');

const cloudState = {
  sqliteDb: null,
  currentEtag: '',
  migrated: false,
  lockChain: Promise.resolve(),
};

function withDbLock(fn) {
  const next = cloudState.lockChain.then(fn, fn);
  cloudState.lockChain = next.catch(() => {});
  return next;
}

async function streamToBuffer(readableStream) {
  const reader = readableStream.getReader();
  const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

async function openCloudSqliteFile(DatabaseSync) {
  if (cloudState.sqliteDb) {
    try { cloudState.sqliteDb.close(); } catch {}
    cloudState.sqliteDb = null;
  }
  const db = new DatabaseSync(CLOUD_LOCAL_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = DELETE;');
  cloudState.sqliteDb = db;
  return db;
}

async function syncCloudDbBeforeRequest() {
  const { get } = await import('@vercel/blob');
  const { DatabaseSync } = await import('node:sqlite');
  const access = process.env.MH_BLOB_ACCESS === 'public' ? 'public' : 'private';

  const getOpts = {
    access,
    useCache: false,
    ...(cloudState.currentEtag && cloudState.sqliteDb ? { ifNoneMatch: cloudState.currentEtag } : {}),
  };

  let fetched = null;
  try {
    fetched = await get(CLOUD_BLOB_PATH, getOpts);
  } catch (err) {
    if (err?.name === 'BlobNotFoundError' || err?.status === 404) {
      fetched = null;
    } else {
      throw err;
    }
  }

  if (fetched && fetched.statusCode === 304 && cloudState.sqliteDb) {
    return; // Local warm SQLite copy matches remote ETag
  }

  if (fetched && fetched.statusCode === 200 && fetched.stream) {
    const raw = await streamToBuffer(fetched.stream);
    const plainSqlite = decryptBuffer(raw);
    if (cloudState.sqliteDb) {
      try { cloudState.sqliteDb.close(); } catch {}
      cloudState.sqliteDb = null;
    }
    const tmpPath = `${CLOUD_LOCAL_PATH}.tmp`;
    fs.writeFileSync(tmpPath, plainSqlite);
    fs.renameSync(tmpPath, CLOUD_LOCAL_PATH);
    await openCloudSqliteFile(DatabaseSync);
    cloudState.currentEtag = fetched.blob?.etag || '';
    cloudState.migrated = false;
  } else if (!cloudState.sqliteDb) {
    await openCloudSqliteFile(DatabaseSync);
    cloudState.currentEtag = '';
    cloudState.migrated = false;
  }
}

async function flushCloudDbAfterRequest() {
  const { put } = await import('@vercel/blob');
  const { DatabaseSync } = await import('node:sqlite');
  const access = process.env.MH_BLOB_ACCESS === 'public' ? 'public' : 'private';

  if (cloudState.sqliteDb) {
    try { cloudState.sqliteDb.close(); } catch {}
    cloudState.sqliteDb = null;
  }
  const plainBytes = fs.readFileSync(CLOUD_LOCAL_PATH);
  const encryptedBytes = encryptBuffer(plainBytes);
  const uploaded = await put(CLOUD_BLOB_PATH, encryptedBytes, {
    access,
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/octet-stream',
  });
  cloudState.currentEtag = uploaded?.etag || '';
  await openCloudSqliteFile(DatabaseSync);
}

function resolveDbMode() {
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const databaseId = (process.env.CLOUDFLARE_D1_DATABASE_ID || '').trim();
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  if (accountId && databaseId && apiToken) return 'cloudflare-d1';
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) return 'vercel-cloud-sqlite';
  if (process.env.SQLITE_DB_PATH) return 'sqlite';
  return 'none';
}

const migratedCache = new Set();

export async function getDb() {
  const mode = resolveDbMode();
  let db;
  if (mode === 'cloudflare-d1') {
    db = createD1Driver({
      accountId: process.env.CLOUDFLARE_ACCOUNT_ID.trim(),
      databaseId: process.env.CLOUDFLARE_D1_DATABASE_ID.trim(),
      apiToken: process.env.CLOUDFLARE_API_TOKEN.trim(),
    });
  } else if (mode === 'sqlite') {
    db = await createSqliteDriver(process.env.SQLITE_DB_PATH.trim());
  } else if (mode === 'vercel-cloud-sqlite') {
    await syncCloudDbBeforeRequest();
    db = wrapSqliteInstance(cloudState.sqliteDb, {
      kind: 'vercel-cloud-sqlite',
      cacheKey: `vercel-blob:${CLOUD_BLOB_PATH}`,
    });
    if (!cloudState.migrated) {
      await db.execDDL(SCHEMA_STATEMENTS);
      cloudState.migrated = true;
    }
    return db;
  } else {
    throw new DbNotConfiguredError();
  }

  if (!migratedCache.has(db.cacheKey)) {
    await db.execDDL(SCHEMA_STATEMENTS);
    migratedCache.add(db.cacheKey);
  }
  return db;
}

export async function withDb(fn) {
  const mode = resolveDbMode();
  if (mode === 'vercel-cloud-sqlite') {
    return withDbLock(async () => {
      await syncCloudDbBeforeRequest();
      let dirty = false;
      const db = wrapSqliteInstance(cloudState.sqliteDb, {
        kind: 'vercel-cloud-sqlite',
        cacheKey: `vercel-blob:${CLOUD_BLOB_PATH}`,
        onWrite: () => { dirty = true; },
      });
      if (!cloudState.migrated) {
        await db.execDDL(SCHEMA_STATEMENTS);
        cloudState.migrated = true;
      }
      const result = await fn(db);
      if (dirty) {
        await flushCloudDbAfterRequest();
      }
      return result;
    });
  }
  const db = await getDb();
  return fn(db);
}

export function resetDbCacheForTest(dbPath) {
  if (dbPath) {
    const resolved = dbPath === ':memory:' ? ':memory:' : path.resolve(dbPath);
    const existing = sqliteInstances.get(resolved);
    if (existing) {
      try {
        existing.close();
      } catch {}
      sqliteInstances.delete(resolved);
    }
    migratedCache.delete(`sqlite:${resolved}`);
  } else {
    migratedCache.clear();
  }
}
