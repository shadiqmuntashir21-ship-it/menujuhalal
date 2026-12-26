import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import handler from '../api/planner.js';
import { decryptBuffer, encryptBuffer, resetDbCacheForTest } from '../lib/db.js';

const tempDbPath = path.join(os.tmpdir(), `menujuhalal-test-${Date.now()}.sqlite`);
process.env.SQLITE_DB_PATH = tempDbPath;
delete process.env.CLOUDFLARE_D1_DATABASE_ID;
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.BLOB_STORE_ID;

test.after(() => {
  resetDbCacheForTest(tempDbPath);
  for (const suffix of ['', '-wal', '-shm']) {
    try { fs.unlinkSync(`${tempDbPath}${suffix}`); } catch {}
  }
});

async function callApi({ method = 'GET', body = null, query = '', cookie = '' }) {
  const headers = { host: 'localhost:3000' };
  if (cookie) headers.cookie = cookie;
  const req = {
    method,
    url: `/api/planner${query ? `?${query}` : ''}`,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    [Symbol.asyncIterator]: async function* () {},
  };
  let statusCode = 200;
  const resHeaders = {};
  let raw = '';
  const res = {
    set statusCode(v) { statusCode = v; },
    get statusCode() { return statusCode; },
    setHeader(k, v) { resHeaders[k.toLowerCase()] = v; },
    getHeader(k) { return resHeaders[k.toLowerCase()]; },
    json(data) { raw = JSON.stringify(data); },
    end(chunk) { raw = String(chunk || ''); },
  };
  await handler(req, res);
  const setCookie = resHeaders['set-cookie'] || '';
  const nextCookie = setCookie ? setCookie.split(';')[0] : cookie;
  return { status: statusCode, data: JSON.parse(raw || '{}'), cookie: nextCookie, setCookie };
}

test('Menuju Halal — 15 mandatory scenarios end-to-end', async (t) => {
  let ownerCookie = '';
  let partnerCookie = '';
  let intruderCookie = '';
  let woCookie = '';
  let projectId = '';
  let bandungId = '';
  let makassarId = '';
  let lamaranId = '';
  let akadId = '';
  let resepsiMksId = '';
  let ngunduhId = '';
  let vendorId = '';
  let vendorBudgetItemId = '';
  let initialReadiness = 0;

  // Scenario 1: User registers and creates 1 wedding project + onboarding
  await t.test('1–4. Register, onboard 2 cities, multiple events, distinct city budgets', async () => {
    const reg = await callApi({
      method: 'POST',
      body: { action: 'register', name: 'Aisyah', email: 'aisyah@test.id', password: 'password1234' },
    });
    assert.equal(reg.status, 200);
    assert.ok(reg.data.snapshot.project.id);
    assert.equal(reg.data.snapshot.member.role, 'owner');
    assert.equal(reg.data.snapshot.budgetCategories.length, 18);
    ownerCookie = reg.cookie;
    projectId = reg.data.snapshot.project.id;

    const ob = await callApi({
      method: 'POST',
      cookie: ownerCookie,
      body: {
        action: 'completeOnboarding',
        projectId,
        brideName: 'Aisyah',
        groomName: 'Shadiq',
        weddingDate: '2027-06-20',
        targetBudget: 300000000,
        estimatedGuests: 500,
        weddingConcept: 'Sage Garden Elegan',
        seedTasks: true,
        seedDocuments: true,
        cities: [
          {
            name: 'Bandung',
            sideLabel: 'Pihak Perempuan',
            timezone: 'Asia/Jakarta',
            budgetAllocation: 120000000,
            events: [
              { name: 'Lamaran', eventType: 'Lamaran', eventDate: '2027-04-10', targetGuests: 80 },
              { name: 'Akad Nikah', eventType: 'Akad Nikah', eventDate: '2027-06-20', targetGuests: 150 },
            ],
          },
          {
            name: 'Makassar',
            sideLabel: 'Pihak Laki-laki',
            timezone: 'Asia/Makassar',
            budgetAllocation: 150000000,
            events: [
              { name: 'Resepsi Makassar', eventType: 'Resepsi', eventDate: '2027-07-10', targetGuests: 300 },
              { name: 'Ngunduh Mantu', eventType: 'Ngunduh Mantu', eventDate: '2027-07-11', targetGuests: 150 },
            ],
          },
        ],
      },
    });
    assert.equal(ob.status, 200);
    const s = ob.data.snapshot;
    assert.equal(s.cities.length, 2);
    assert.equal(s.events.length, 4);
    assert.ok(s.tasks.length >= 25);
    assert.ok(s.documents.length >= 8);

    bandungId = s.cities.find((c) => c.name === 'Bandung').id;
    makassarId = s.cities.find((c) => c.name === 'Makassar').id;
    lamaranId = s.events.find((e) => e.name === 'Lamaran').id;
    akadId = s.events.find((e) => e.name === 'Akad Nikah').id;
    resepsiMksId = s.events.find((e) => e.name === 'Resepsi Makassar').id;
    ngunduhId = s.events.find((e) => e.name === 'Ngunduh Mantu').id;

    assert.equal(s.cities.find((c) => c.id === bandungId).budget_allocation, 120000000);
    assert.equal(s.cities.find((c) => c.id === makassarId).budget_allocation, 150000000);
    initialReadiness = s.metrics.readiness;
  });

  // Scenario 5: Record budget items per event AND shared (Kebutuhan Bersama)
  await t.test('5. Per-event budget items and shared project-wide items', async () => {
    const r1 = await callApi({
      method: 'POST',
      cookie: ownerCookie,
      body: {
        action: 'upsertBudgetItem',
        projectId,
        eventId: akadId,
        title: 'Sewa Gedung Akad Bandung',
        estimatedAmount: 35000000,
        agreedAmount: 30000000,
        dueDate: '2027-05-01',
      },
    });
    assert.equal(r1.status, 200);

    const r2 = await callApi({
      method: 'POST',
      cookie: ownerCookie,
      body: {
        action: 'upsertBudgetItem',
        projectId,
        cityId: null,
        eventId: null,
        title: 'Cincin Pernikahan (Bersama)',
        estimatedAmount: 15000000,
        agreedAmount: 14000000,
      },
    });
    assert.equal(r2.status, 200);

    const s = r2.data.snapshot;
    assert.equal(s.metrics.totalEstimated, 50000000);
    assert.equal(s.metrics.totalAgreed, 44000000);
    assert.equal(s.metrics.totalCommitment, 44000000);
    assert.equal(s.metrics.sharedCommitment, 14000000);
  });

  // Scenario 6: Vendor confirmation auto-syncs to budget (zero duplication) + staged payments
  await t.test('6. Vendor auto-sync to budget and staged payments (DP -> Lunas)', async () => {
    const vRes = await callApi({
      method: 'POST',
      cookie: ownerCookie,
      body: {
        action: 'upsertVendor',
        projectId,
        cityId: makassarId,
        eventIds: [resepsiMksId, ngunduhId],
        name: 'Maharani Catering Makassar',
        serviceType: 'Catering',
        quotedPrice: 55000000,
        agreedPrice: 50000000,
        status: 'Terkonfirmasi',
        syncBudget: true,
      },
    });
    assert.equal(vRes.status, 200);
    vendorId = vRes.data.id;
    vendorBudgetItemId = vRes.data.budgetItemId;
    assert.ok(vendorBudgetItemId, 'Vendor must auto-create linked budget item');
    assert.equal(vRes.data.snapshot.budgetItems.filter((b) => b.vendor_id === vendorId).length, 1);
    assert.equal(vRes.data.snapshot.metrics.totalCommitment, 94000000); // 30M + 14M + 50M (no double count!)

    // Staged payment 1: DP 20M
    const p1 = await callApi({
      method: 'POST',
      cookie: ownerCookie,
      body: {
        action: 'recordPayment',
        projectId,
        vendorId,
        amount: 20000000,
        paymentType: 'dp',
        paymentDate: '2026-12-26',
        reference: 'DP Catering',
      },
    });
    assert.equal(p1.status, 200);
    assert.equal(p1.data.snapshot.metrics.totalPaid, 20000000);
    assert.equal(p1.data.snapshot.metrics.totalRemaining, 74000000);
    assert.equal(p1.data.snapshot.vendors.find((v) => v.id === vendorId).status, 'DP dibayarkan');

    // Staged payment 2: Final 30M
    const p2 = await callApi({
      method: 'POST',
      cookie: ownerCookie,
      body: {
        action: 'recordPayment',
        projectId,
        budgetItemId: vendorBudgetItemId,
        amount: 30000000,
        paymentType: 'final',
        paymentDate: '2027-01-10',
        reference: 'Pelunasan Catering',
      },
    });
    assert.equal(p2.status, 200);
    assert.equal(p2.data.snapshot.metrics.totalPaid, 50000000);
    assert.equal(p2.data.snapshot.metrics.totalRemaining, 44000000);
    assert.equal(p2.data.snapshot.vendors.find((v) => v.id === vendorId).status, 'Lunas');
  });

  // Scenarios 7 & 8: Master Guest List without duplication across multiple events
  await t.test('7–8. Guest invited to 2 events (no duplication) and Guest 2 invited to 1 event', async () => {
    const g1 = await callApi({
      method: 'POST',
      cookie: ownerCookie,
      body: {
        action: 'upsertGuest',
        projectId,
        name: 'Bapak Ahmad',
        phone: '081234567890',
        guestGroup: 'Keluarga',
        side: 'Perempuan',
        defaultPax: 4,
        invitations: [
          { eventId: akadId, paxInvited: 4, invitationStatus: 'Terkirim', rsvpStatus: 'Hadir', paxEstimated: 4 },
          { eventId: resepsiMksId, paxInvited: 2, invitationStatus: 'Terkirim', rsvpStatus: 'Belum konfirmasi', paxEstimated: 0 },
        ],
      },
    });
    assert.equal(g1.status, 200);

    const g2 = await callApi({
      method: 'POST',
      cookie: ownerCookie,
      body: {
        action: 'upsertGuest',
        projectId,
        name: 'Ibu Sari',
        phone: '081299998888',
        guestGroup: 'Rekan kerja',
        side: 'Laki-laki',
        defaultPax: 2,
        invitations: [
          { eventId: resepsiMksId, paxInvited: 2, invitationStatus: 'Belum dikirim', rsvpStatus: 'Belum konfirmasi', paxEstimated: 0 },
        ],
      },
    });
    assert.equal(g2.status, 200);

    const s = g2.data.snapshot;
    assert.equal(s.metrics.uniqueGuests, 2); // Only 2 unique guest identities!
    assert.equal(s.metrics.totalInvitations, 3); // 2 events for Ahmad + 1 for Sari
    assert.equal(s.metrics.totalPaxInvited, 8); // 4 + 2 + 2
    assert.equal(s.metrics.totalPaxEstimated, 4); // Ahmad confirmed 4 pax at Akad
  });

  // Scenario 9: Context analytics accuracy per City & Event
  await t.test('9. Multi-city and multi-event budget & guest breakdown accuracy', async () => {
    const res = await callApi({ method: 'GET', cookie: ownerCookie, query: `projectId=${projectId}` });
    assert.equal(res.status, 200);
    const { insights, metrics } = res.data.snapshot;
    const bdg = insights.byCity.find((c) => c.id === bandungId);
    const mks = insights.byCity.find((c) => c.id === makassarId);
    assert.equal(bdg.commitment, 30000000);
    assert.equal(mks.commitment, 50000000);
    assert.equal(metrics.sharedCommitment, 14000000);
    assert.equal(bdg.commitment + mks.commitment + metrics.sharedCommitment, metrics.totalCommitment);
    const akad = insights.byEvent.find((e) => e.id === akadId);
    const rMks = insights.byEvent.find((e) => e.id === resepsiMksId);
    assert.equal(akad.invitations, 1);
    assert.equal(rMks.invitations, 2);
  });

  // Scenario 10: Checklist toggle updates Readiness score deterministically
  await t.test('10. Completing tasks increases checklist % and readiness %', async () => {
    const getRes = await callApi({ method: 'GET', cookie: ownerCookie, query: `projectId=${projectId}` });
    const tasks = getRes.data.snapshot.tasks.slice(0, 10);
    let lastSnap = getRes.data.snapshot;
    for (const task of tasks) {
      const r = await callApi({ method: 'POST', cookie: ownerCookie, body: { action: 'toggleTask', projectId, id: task.id } });
      assert.equal(r.status, 200);
      lastSnap = r.data.snapshot;
    }
    assert.equal(lastSnap.metrics.tasksDone, 10);
    assert.ok(lastSnap.metrics.readiness > initialReadiness, 'Readiness must increase after completing tasks');
  });

  // Scenario 12: Reload persistence
  await t.test('12. GET reload persists all entities accurately', async () => {
    const reload = await callApi({ method: 'GET', cookie: ownerCookie, query: `projectId=${projectId}` });
    assert.equal(reload.status, 200);
    assert.equal(reload.data.snapshot.cities.length, 2);
    assert.equal(reload.data.snapshot.events.length, 4);
    assert.equal(reload.data.snapshot.guests.length, 2);
    assert.equal(reload.data.snapshot.vendors.length, 1);
    assert.equal(reload.data.snapshot.payments.length, 2);
  });

  // Scenario 13: Partner joins via invite code and collaborates on the same project
  await t.test('13. Partner registers via invite code and mutates same project', async () => {
    const inv = await callApi({
      method: 'POST',
      cookie: ownerCookie,
      body: { action: 'createInvite', projectId, role: 'partner', label: 'Shadiq' },
    });
    assert.equal(inv.status, 200);
    assert.ok(inv.data.code);

    const pReg = await callApi({
      method: 'POST',
      body: { action: 'register', name: 'Shadiq', email: 'shadiq@test.id', password: 'password1234', inviteCode: inv.data.code },
    });
    assert.equal(pReg.status, 200);
    assert.equal(pReg.data.snapshot.project.id, projectId);
    assert.equal(pReg.data.snapshot.member.role, 'partner');
    partnerCookie = pReg.cookie;

    // Partner adds savings transaction
    const fsId = pReg.data.snapshot.fundingSources.find((f) => f.source_type === 'groom').id;
    const sav = await callApi({
      method: 'POST',
      cookie: partnerCookie,
      body: { action: 'addSavingsTransaction', projectId, fundingSourceId: fsId, direction: 'in', amount: 80000000, title: 'Tabungan Awal Shadiq' },
    });
    assert.equal(sav.status, 200);
    assert.equal(sav.data.snapshot.metrics.availableFunds, 80000000);
    assert.ok(sav.data.snapshot.activityLogs.some((l) => l.actor_email === 'shadiq@test.id'));
  });

  // Scenario 14: Unauthorized user strictly blocked from accessing Project 1
  await t.test('14. Unauthorized user rejected with 403 on GET and POST', async () => {
    const iReg = await callApi({
      method: 'POST',
      body: { action: 'register', name: 'Intruder', email: 'intruder@test.id', password: 'password1234' },
    });
    assert.equal(iReg.status, 200);
    intruderCookie = iReg.cookie;

    const badGet = await callApi({ method: 'GET', cookie: intruderCookie, query: `projectId=${projectId}` });
    assert.equal(badGet.status, 403);

    const badPost = await callApi({
      method: 'POST',
      cookie: intruderCookie,
      body: { action: 'upsertCity', projectId, name: 'Kota Ilegal' },
    });
    assert.equal(badPost.status, 403);
  });

  // Scenario 15: Mahar/Seserahan sync, Rundown, Moodboard, and Private Document isolation for WO role
  await t.test('15. Mahar sync, Rundown, Moodboard, and private document RBAC', async () => {
    const dw = await callApi({
      method: 'POST',
      cookie: partnerCookie,
      body: {
        action: 'upsertDowryItem',
        projectId,
        eventId: akadId,
        itemKind: 'mahar',
        title: 'Logam Mulia 10gr',
        estimatedPrice: 14000000,
        actualPrice: 14500000,
        purchaseStatus: 'Sudah dibeli',
        packagingStatus: 'Sudah dikemas',
        syncBudget: true,
      },
    });
    assert.equal(dw.status, 200);
    assert.ok(dw.data.snapshot.budgetItems.some((b) => b.dowry_item_id === dw.data.id));

    const rd = await callApi({
      method: 'POST',
      cookie: ownerCookie,
      body: { action: 'upsertRundown', projectId, eventId: akadId, startTime: '08:00', endTime: '09:00', durationMinutes: 60, title: 'Ijab Qabul', segment: 'Acara Utama', pic: 'Keluarga' },
    });
    assert.equal(rd.status, 200);
    assert.equal(rd.data.snapshot.eventRundowns.length, 1);

    const mb = await callApi({
      method: 'POST',
      cookie: ownerCookie,
      body: { action: 'upsertMoodboardItem', projectId, eventId: resepsiMksId, category: 'Dekorasi', title: 'Pelaminan Sage Ivory', colorPalette: '#4E6B58,#FAF7F2' },
    });
    assert.equal(mb.status, 200);
    assert.equal(mb.data.snapshot.moodboardItems.length, 1);

    // Invite WO and confirm private docs are hidden
    const woInv = await callApi({ method: 'POST', cookie: ownerCookie, body: { action: 'createInvite', projectId, role: 'wo', label: 'WO Bandung' } });
    const woReg = await callApi({ method: 'POST', body: { action: 'register', name: 'WO Team', email: 'wo@test.id', password: 'password1234', inviteCode: woInv.data.code } });
    woCookie = woReg.cookie;
    const woGet = await callApi({ method: 'GET', cookie: woCookie, query: `projectId=${projectId}` });
    assert.equal(woGet.status, 200);
    assert.equal(woGet.data.snapshot.documents.filter((d) => d.is_private).length, 0, 'Private documents must be hidden from WO');
    assert.equal(woGet.data.snapshot.budgetItems.length, 0, 'Budget must be hidden from WO');
  });

  // Scenario 16: AES-256-GCM encryption & cold-start SQLite snapshot roundtrip
  await t.test('16. Encrypted SQLite snapshot roundtrip preserves all data across cold start', async () => {
    const testKey = crypto.randomBytes(32).toString('hex');
    resetDbCacheForTest(tempDbPath);
    const plainBytes = fs.readFileSync(tempDbPath);
    const encrypted = encryptBuffer(plainBytes, testKey);
    assert.equal(encrypted.subarray(0, 6).toString(), 'MHENC1');
    assert.notDeepEqual(encrypted, plainBytes, 'Encrypted bytes must differ from plain SQLite bytes');

    // Wrong key must fail authentication tag verification
    assert.throws(() => decryptBuffer(encrypted, crypto.randomBytes(32).toString('hex')));

    const restoredPath = path.join(os.tmpdir(), `menujuhalal-restored-${Date.now()}.sqlite`);
    const decrypted = decryptBuffer(encrypted, testKey);
    fs.writeFileSync(restoredPath, decrypted);

    process.env.SQLITE_DB_PATH = restoredPath;
    try {
      const coldReload = await callApi({ method: 'GET', cookie: ownerCookie, query: `projectId=${projectId}` });
      assert.equal(coldReload.status, 200);
      assert.equal(coldReload.data.snapshot.cities.length, 2);
      assert.equal(coldReload.data.snapshot.events.length, 4);
      assert.equal(coldReload.data.snapshot.guests.length, 2);
      assert.equal(coldReload.data.snapshot.vendors.length, 1);
      assert.equal(coldReload.data.snapshot.payments.length, 2);
      assert.equal(coldReload.data.snapshot.dowryItems.length, 1);
      assert.equal(coldReload.data.snapshot.eventRundowns.length, 1);
      assert.equal(coldReload.data.snapshot.moodboardItems.length, 1);
    } finally {
      resetDbCacheForTest(restoredPath);
      process.env.SQLITE_DB_PATH = tempDbPath;
      for (const suffix of ['', '-wal', '-shm']) {
        try { fs.unlinkSync(`${restoredPath}${suffix}`); } catch {}
      }
    }
  });

  // Scenario 17: Simplified UX flows & non-destructive partial updates
  await t.test('17. Simplified agendas onboarding, 3-field Seserahan, 3-field Undangan, direct budget & non-destructive edits', async () => {
    const sReg = await callApi({
      method: 'POST',
      body: { action: 'register', name: 'Sadik', email: 'sadik-simple@test.id', password: 'password1234' },
    });
    assert.equal(sReg.status, 200);
    const sCookie = sReg.cookie;
    const sProj = sReg.data.snapshot.project.id;

    // Flat 3-agenda onboarding (no cities required)
    const sOb = await callApi({
      method: 'POST',
      cookie: sCookie,
      body: {
        action: 'completeOnboarding',
        projectId: sProj,
        brideName: 'Aisyah',
        groomName: 'Sadik',
        weddingDate: '2027-08-15',
        agendas: [
          { name: 'Akad Nikah', location: 'Masjid Agung, Bandung' },
          { name: 'Resepsi', location: 'Gedung Sate, Bandung' },
          { name: 'Maparola', location: 'Makassar' },
        ],
      },
    });
    assert.equal(sOb.status, 200);
    assert.equal(sOb.data.snapshot.events.length, 3);
    const akadEvId = sOb.data.snapshot.events[0].id;
    const resepsiEvId = sOb.data.snapshot.events[1].id;

    // City-less upsertEvent & clean deleteEvent
    const newEv = await callApi({
      method: 'POST',
      cookie: sCookie,
      body: { action: 'upsertEvent', projectId: sProj, name: 'Pengajian', location: 'Rumah Keluarga' },
    });
    assert.equal(newEv.status, 200);
    assert.equal(newEv.data.snapshot.events.length, 4);
    const delEv = await callApi({
      method: 'POST',
      cookie: sCookie,
      body: { action: 'deleteEvent', projectId: sProj, id: newEv.data.id },
    });
    assert.equal(delEv.status, 200);
    assert.equal(delEv.data.snapshot.events.length, 3);

    // 3-field Seserahan with auto-normalized Shopee link & auto-accumulation
    const dw1 = await callApi({
      method: 'POST',
      cookie: sCookie,
      body: { action: 'upsertDowryItem', projectId: sProj, title: 'Tas Pesta', shopUrl: 'shopee.co.id/tas-pesta', price: 750000, itemKind: 'seserahan' },
    });
    assert.equal(dw1.status, 200);
    assert.equal(dw1.data.snapshot.dowryItems[0].shop_url, 'https://shopee.co.id/tas-pesta');

    const dw2 = await callApi({
      method: 'POST',
      cookie: sCookie,
      body: { action: 'upsertDowryItem', projectId: sProj, title: 'Perlengkapan Ibadah', shopUrl: '', price: 500000, itemKind: 'seserahan' },
    });
    assert.equal(dw2.status, 200);
    const dowrySum = dw2.data.snapshot.dowryItems.reduce((n, d) => n + Number(d.actual_price ?? d.estimated_price ?? 0), 0);
    assert.equal(dowrySum, 1250000);

    // Toggle purchase status in 1 click without wiping shop_url or price
    const tog = await callApi({
      method: 'POST',
      cookie: sCookie,
      body: { action: 'toggleDowryStatus', projectId: sProj, id: dw1.data.id },
    });
    assert.equal(tog.status, 200);
    const toggledItem = tog.data.snapshot.dowryItems.find((d) => d.id === dw1.data.id);
    assert.equal(toggledItem.purchase_status, 'Sudah dibeli');
    assert.equal(toggledItem.shop_url, 'https://shopee.co.id/tas-pesta');

    // 3-field Undangan with optional empty phone + simple eventIds
    const sg = await callApi({
      method: 'POST',
      cookie: sCookie,
      body: { action: 'upsertGuest', projectId: sProj, name: 'Keluarga Budi', address: 'Jl. Merdeka 10', phone: '', eventIds: [akadEvId, resepsiEvId] },
    });
    assert.equal(sg.status, 200);
    assert.equal(sg.data.snapshot.guests.length, 1);
    assert.equal(sg.data.snapshot.guests[0].phone, '');
    assert.equal(sg.data.snapshot.guests[0].default_pax, 1);
    assert.equal(sg.data.snapshot.eventInvitations.length, 2);

    // Update guest phone only — preserves address & existing event invitations
    const sg2 = await callApi({
      method: 'POST',
      cookie: sCookie,
      body: { action: 'upsertGuest', projectId: sProj, id: sg.data.id, name: 'Keluarga Budi', phone: '08123456789' },
    });
    assert.equal(sg2.status, 200);
    assert.equal(sg2.data.snapshot.guests[0].address, 'Jl. Merdeka 10');
    assert.equal(sg2.data.snapshot.eventInvitations.length, 2);

    // Direct budget item amount & paidAmount + clean deletion
    const bi = await callApi({
      method: 'POST',
      cookie: sCookie,
      body: { action: 'upsertBudgetItem', projectId: sProj, title: 'Catering Akad', amount: 15000000, paidAmount: 5000000, eventId: akadEvId },
    });
    assert.equal(bi.status, 200);
    const biPaid = bi.data.snapshot.payments.filter((p) => p.budget_item_id === bi.data.id).reduce((n, p) => n + p.amount, 0);
    assert.equal(biPaid, 5000000);

    // Lunasi via direct paidAmount update
    const biFull = await callApi({
      method: 'POST',
      cookie: sCookie,
      body: { action: 'upsertBudgetItem', projectId: sProj, id: bi.data.id, title: 'Catering Akad', paidAmount: 15000000 },
    });
    assert.equal(biFull.status, 200);
    const biPaidFull = biFull.data.snapshot.payments.filter((p) => p.budget_item_id === bi.data.id).reduce((n, p) => n + p.amount, 0);
    assert.equal(biPaidFull, 15000000);

    // Clean delete even with payment history
    const biDel = await callApi({
      method: 'POST',
      cookie: sCookie,
      body: { action: 'deleteBudgetItem', projectId: sProj, id: bi.data.id },
    });
    assert.equal(biDel.status, 200);
    assert.ok(!biDel.data.snapshot.budgetItems.some((b) => b.id === bi.data.id));

    // Simple 10-item checklist template
    const st = await callApi({
      method: 'POST',
      cookie: sCookie,
      body: { action: 'seedTaskTemplates', projectId: sProj, simple: true },
    });
    assert.equal(st.status, 200);
    assert.equal(st.data.snapshot.tasks.length, 10);
  });
});
