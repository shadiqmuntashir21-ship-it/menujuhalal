import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA_STATEMENTS } from '../lib/schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || 'a96d4a932eaede4194a26872b8ba89b1').trim();
const apiToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
const dbName = (process.env.CLOUDFLARE_D1_DATABASE_NAME || 'menujuhalal').trim();

if (!apiToken) {
  console.error('ERROR: CLOUDFLARE_API_TOKEN belum diset.');
  process.exit(1);
}

const cfBase = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database`;
const headers = {
  Authorization: `Bearer ${apiToken}`,
  'Content-Type': 'application/json',
};

async function cfJson(url, options = {}) {
  const res = await fetch(url, { ...options, headers: { ...headers, ...(options.headers || {}) } });
  const data = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok && Boolean(data?.success), data };
}

async function main() {
  console.log(`Checking Cloudflare D1 databases on account ${accountId}...`);
  const listRes = await cfJson(cfBase);
  if (!listRes.ok) {
    console.error(`CLOUDFLARE_D1_API_ERROR (HTTP ${listRes.status}):`, JSON.stringify(listRes.data?.errors || listRes.data));
    process.exit(2);
  }

  let databases = Array.isArray(listRes.data?.result) ? listRes.data.result : [];
  let target = process.env.CLOUDFLARE_D1_DATABASE_ID
    ? databases.find((d) => d.uuid === process.env.CLOUDFLARE_D1_DATABASE_ID)
    : databases.find((d) => d.name === dbName);

  if (!target) {
    console.log(`Database "${dbName}" belum ada. Membuat database D1 baru...`);
    const createRes = await cfJson(cfBase, {
      method: 'POST',
      body: JSON.stringify({ name: dbName }),
    });
    if (!createRes.ok) {
      console.error(`CREATE_D1_ERROR (HTTP ${createRes.status}):`, JSON.stringify(createRes.data?.errors || createRes.data));
      process.exit(2);
    }
    target = createRes.data.result;
    console.log(`Database D1 "${dbName}" dibuat: ${target.uuid}`);
  } else {
    console.log(`Menggunakan database D1 yang sudah ada: ${target.name} (${target.uuid})`);
  }

  const queryUrl = `${cfBase}/${target.uuid}/query`;
  const existingTablesRes = await cfJson(queryUrl, {
    method: 'POST',
    body: JSON.stringify({ sql: "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name" }),
  });
  const beforeTables = existingTablesRes.data?.result?.[0]?.results?.map((r) => r.name) || [];
  console.log(`Tabel sebelum migrasi (${beforeTables.length}):`, beforeTables.join(', ') || '(kosong)');

  // Execute migration safely statement by statement
  let applied = 0;
  for (const sql of SCHEMA_STATEMENTS) {
    const res = await cfJson(queryUrl, {
      method: 'POST',
      body: JSON.stringify({ sql }),
    });
    if (!res.ok) {
      console.error(`MIGRATION_STATEMENT_FAILED:`, sql.slice(0, 80), JSON.stringify(res.data?.errors || res.data));
      process.exit(3);
    }
    applied += 1;
  }

  const afterTablesRes = await cfJson(queryUrl, {
    method: 'POST',
    body: JSON.stringify({ sql: "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name" }),
  });
  const afterTables = afterTablesRes.data?.result?.[0]?.results?.map((r) => r.name) || [];
  console.log(`Migrasi selesai (${applied} statement dijalankan).`);
  console.log(`Tabel aktif (${afterTables.length}):`, afterTables.join(', '));
  console.log(`CLOUDFLARE_D1_DATABASE_ID=${target.uuid}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
