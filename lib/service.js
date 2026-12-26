import { randomBytes, randomUUID } from 'node:crypto';
import { AppError } from './db.js';
import {
  canManageMembers,
  canReadEntity,
  canViewPrivateDocs,
  canWriteEntity,
  createSession,
  deleteSession,
  hashPassword,
  isWithinMemberScope,
  sha256,
  verifyPassword,
} from './auth.js';
import {
  buildTaskTemplates,
  DEFAULT_BUDGET_CATEGORIES,
  DEFAULT_FUNDING_SOURCES,
  DOCUMENT_TEMPLATES,
  SIMPLE_CHECKLIST_TEMPLATES,
} from './templates.js';

const nowIso = () => new Date().toISOString();
const todayId = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const uid = () => randomUUID();

const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const optStr = (v, max = 2000) => (v === null || v === undefined ? '' : String(v).trim().slice(0, max));
const nullableId = (v) => {
  const s = String(v ?? '').trim();
  return !s || s === 'all' || s === 'shared' ? null : s;
};
const moneyInt = (v, fallback = 0) => {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || !Number.isSafeInteger(Math.round(n))) {
    throw new AppError('Nominal harus berupa angka bulat tidak negatif', 400);
  }
  return Math.round(n);
};
const nullableMoneyInt = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  return moneyInt(v, 0);
};
const posInt = (v, fallback = 1) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.round(n);
};
const nonNegInt = (v, fallback = 0) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.round(n);
};
const cleanUrlOrData = (v, max = 300000) => {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (s.length > max) throw new AppError('Ukuran tautan atau gambar melebihi batas (maks ~250KB)', 400);
  if (/^(https?:\/\/|data:image\/(jpeg|jpg|png|webp|gif);base64,|\/)/i.test(s)) return s;
  throw new AppError('Gunakan tautan http(s):// atau unggah gambar yang valid', 400);
};
const cleanLink = (v, max = 2000) => {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^(javascript|vbscript|data:text\/)/i.test(s)) {
    throw new AppError('Tautan tidak diizinkan', 400);
  }
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(s)) {
    if (s.length > 300000) throw new AppError('Ukuran gambar melebihi batas (maks ~250KB)', 400);
    return s;
  }
  if (s.length > max) throw new AppError('Tautan terlalu panjang', 400);
  if (/^(https?:\/\/|\/)/i.test(s)) return s;
  return `https://${s}`;
};
const safeDate = (v) => {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new AppError('Format tanggal harus YYYY-MM-DD', 400);
  return s;
};

const VALID_ROLES = new Set(['owner', 'partner', 'family', 'wo', 'treasurer', 'viewer']);
const INVITE_ROLES = new Set(['partner', 'family', 'wo', 'treasurer', 'viewer']);
const VENDOR_CONFIRMED_STATUSES = new Set(['Terkonfirmasi', 'DP dibayarkan', 'Lunas', 'Selesai']);
const VALID_TIMEZONES = new Set(['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura']);
const VALID_SOURCE_TYPES = new Set(['groom', 'bride', 'family', 'other']);
const VALID_PAYMENT_TYPES = new Set(['dp', 'installment', 'final', 'refund']);
const VALID_DOWRY_KINDS = new Set(['mahar', 'seserahan']);

async function logActivity(db, projectId, user, action, entityType, entityId, summary) {
  await db.run(
    `INSERT INTO activity_logs (id, project_id, user_id, actor_name, actor_email, action, entity_type, entity_id, summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [uid(), projectId, user?.id || null, user?.name || '', user?.email || '', action, entityType, entityId || '', str(summary, 300), nowIso()]
  );
}

async function seedDefaultProjectData(db, projectId) {
  const ts = nowIso();
  const stmts = [];
  DEFAULT_BUDGET_CATEGORIES.forEach((cat, idx) => {
    stmts.push({
      sql: `INSERT OR IGNORE INTO budget_categories (id, project_id, name, icon, budget_limit, sort_order, created_at)
            VALUES (?, ?, ?, ?, 0, ?, ?)`,
      params: [uid(), projectId, cat.name, cat.icon, idx, ts],
    });
  });
  DEFAULT_FUNDING_SOURCES.forEach((src) => {
    stmts.push({
      sql: `INSERT INTO funding_sources (id, project_id, name, source_type, target_amount, initial_balance, monthly_saving_target, notes, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?)`,
      params: [uid(), projectId, src.name, src.source_type, src.target_amount, src.initial_balance, src.monthly_saving_target, ts, ts],
    });
  });
  await db.batch(stmts);
}

async function verifyMembership(db, userId, projectId) {
  if (!projectId) {
    const first = await db.get(
      `SELECT m.* FROM wedding_members m
       JOIN wedding_projects p ON p.id = m.project_id
       WHERE m.user_id = ?
       ORDER BY p.created_at ASC
       LIMIT 1`,
      [userId]
    );
    if (!first) throw new AppError('Belum ada proyek pernikahan yang terhubung dengan akun Anda', 404);
    return first;
  }
  const member = await db.get(
    `SELECT * FROM wedding_members WHERE project_id = ? AND user_id = ?`,
    [projectId, userId]
  );
  if (!member) {
    throw new AppError('Anda tidak memiliki izin untuk mengakses proyek pernikahan ini', 403);
  }
  return member;
}

async function assertCityInProject(db, projectId, cityId) {
  if (!cityId) return null;
  const row = await db.get('SELECT * FROM cities WHERE id = ? AND project_id = ?', [cityId, projectId]);
  if (!row) throw new AppError('Kota tidak ditemukan pada proyek ini', 400);
  return row;
}

async function assertEventInProject(db, projectId, eventId) {
  if (!eventId) return null;
  const row = await db.get('SELECT * FROM events WHERE id = ? AND project_id = ?', [eventId, projectId]);
  if (!row) throw new AppError('Acara tidak ditemukan pada proyek ini', 400);
  return row;
}

async function syncVendorBudgetItem(db, projectId, vendor, user, { forceCreate = false } = {}) {
  const existing = await db.get(
    'SELECT * FROM budget_items WHERE project_id = ? AND vendor_id = ?',
    [projectId, vendor.id]
  );
  const shouldExist = forceCreate || existing || VENDOR_CONFIRMED_STATUSES.has(vendor.status);
  if (!shouldExist) return null;

  const ts = nowIso();
  const effectiveAgreed = vendor.agreed_price !== null && vendor.agreed_price !== undefined ? vendor.agreed_price : null;
  const estimated = vendor.quoted_price || effectiveAgreed || 0;

  if (existing) {
    await db.run(
      `UPDATE budget_items
       SET city_id = ?, event_id = ?, category_id = COALESCE(?, category_id),
           title = ?, estimated_amount = ?, agreed_amount = ?, due_date = ?, updated_at = ?
       WHERE id = ? AND project_id = ?`,
      [
        vendor.city_id,
        vendor.event_id,
        vendor.category_id,
        vendor.name,
        existing.estimated_amount > 0 && vendor.quoted_price === 0 ? existing.estimated_amount : estimated,
        effectiveAgreed,
        vendor.payment_due_date || existing.due_date || '',
        ts,
        existing.id,
        projectId,
      ]
    );
    return existing.id;
  }

  const newId = uid();
  await db.run(
    `INSERT INTO budget_items (id, project_id, city_id, event_id, category_id, vendor_id, dowry_item_id, title, estimated_amount, agreed_amount, due_date, pic, notes, proof_url, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`,
    [
      newId,
      projectId,
      vendor.city_id,
      vendor.event_id,
      vendor.category_id,
      vendor.id,
      vendor.name,
      estimated,
      effectiveAgreed,
      vendor.payment_due_date || '',
      vendor.contact_name || '',
      vendor.package_name ? `Paket: ${vendor.package_name}` : '',
      user?.id || null,
      ts,
      ts,
    ]
  );
  return newId;
}

async function recalculateVendorStatusFromBudget(db, projectId, budgetItemId) {
  const item = await db.get('SELECT * FROM budget_items WHERE id = ? AND project_id = ?', [budgetItemId, projectId]);
  if (!item || !item.vendor_id) return;

  const vendor = await db.get('SELECT * FROM vendors WHERE id = ? AND project_id = ?', [item.vendor_id, projectId]);
  if (!vendor || vendor.status === 'Dibatalkan' || vendor.status === 'Selesai') return;

  const sumRow = await db.get(
    `SELECT COALESCE(SUM(CASE WHEN payment_type = 'refund' THEN -amount ELSE amount END), 0) AS net_paid
     FROM payments WHERE project_id = ? AND budget_item_id = ?`,
    [projectId, budgetItemId]
  );
  const netPaid = Math.max(0, Number(sumRow?.net_paid || 0));
  const target = item.agreed_amount !== null && item.agreed_amount !== undefined
    ? Number(item.agreed_amount)
    : Number(item.estimated_amount || vendor.agreed_price || vendor.quoted_price || 0);

  let nextStatus = vendor.status;
  if (netPaid > 0 && target > 0 && netPaid >= target) {
    nextStatus = 'Lunas';
  } else if (netPaid > 0) {
    nextStatus = 'DP dibayarkan';
  } else if (vendor.status === 'DP dibayarkan' || vendor.status === 'Lunas') {
    nextStatus = 'Terkonfirmasi';
  }

  await db.run(
    'UPDATE vendors SET status = ?, dp_amount = ?, updated_at = ? WHERE id = ? AND project_id = ?',
    [nextStatus, netPaid, nowIso(), vendor.id, projectId]
  );
}

async function syncDowryBudgetItem(db, projectId, dowryItem, user) {
  const existing = await db.get(
    'SELECT * FROM budget_items WHERE project_id = ? AND dowry_item_id = ?',
    [projectId, dowryItem.id]
  );
  if (!dowryItem.sync_budget) return existing?.id || null;

  const catName = dowryItem.item_kind === 'mahar' ? 'Mahar' : 'Seserahan';
  const cat = await db.get(
    'SELECT id FROM budget_categories WHERE project_id = ? AND name = ?',
    [projectId, catName]
  );
  const prefix = dowryItem.item_kind === 'mahar' ? 'Mahar' : 'Seserahan';
  const title = `${prefix}: ${dowryItem.title}`;
  const ts = nowIso();

  if (existing) {
    await db.run(
      `UPDATE budget_items
       SET city_id = ?, event_id = ?, category_id = COALESCE(?, category_id),
           title = ?, estimated_amount = ?, agreed_amount = ?, pic = ?, notes = ?, updated_at = ?
       WHERE id = ? AND project_id = ?`,
      [
        dowryItem.city_id,
        dowryItem.event_id,
        cat?.id || null,
        title,
        dowryItem.estimated_price || 0,
        dowryItem.actual_price !== null && dowryItem.actual_price !== undefined ? dowryItem.actual_price : null,
        dowryItem.pic || '',
        dowryItem.notes || '',
        ts,
        existing.id,
        projectId,
      ]
    );
    return existing.id;
  }

  const newId = uid();
  await db.run(
    `INSERT INTO budget_items (id, project_id, city_id, event_id, category_id, vendor_id, dowry_item_id, title, estimated_amount, agreed_amount, due_date, pic, notes, proof_url, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, '', ?, ?, '', ?, ?, ?)`,
    [
      newId,
      projectId,
      dowryItem.city_id,
      dowryItem.event_id,
      cat?.id || null,
      dowryItem.id,
      title,
      dowryItem.estimated_price || 0,
      dowryItem.actual_price !== null && dowryItem.actual_price !== undefined ? dowryItem.actual_price : null,
      dowryItem.pic || '',
      dowryItem.notes || '',
      user?.id || null,
      ts,
      ts,
    ]
  );
  return newId;
}

// ---------- AUTH ----------
export async function registerUser(db, payload) {
  const email = str(payload.email, 160).toLowerCase();
  const password = String(payload.password || '');
  const name = str(payload.name, 100) || email.split('@')[0];
  const inviteCode = str(payload.inviteCode || payload.invite, 120);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AppError('Gunakan alamat email yang valid', 400);
  }
  if (password.length < 8 || password.length > 128) {
    throw new AppError('Kata sandi harus terdiri dari 8–128 karakter', 400);
  }

  const existing = await db.get('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) {
    throw new AppError('Email ini sudah terdaftar. Silakan masuk.', 409);
  }

  const userId = uid();
  const ts = nowIso();
  const pwHash = hashPassword(password);
  let targetProjectId;

  if (inviteCode) {
    const invite = await db.get(
      `SELECT * FROM wedding_invites WHERE code_hash = ? AND used_by IS NULL AND expires_at > ?`,
      [sha256(inviteCode), ts]
    );
    if (!invite) {
      throw new AppError('Kode undangan tidak valid atau sudah kedaluwarsa', 400);
    }
    targetProjectId = invite.project_id;
    await db.batch([
      {
        sql: `INSERT INTO users (id, email, name, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
        params: [userId, email, name, pwHash, ts, ts],
      },
      {
        sql: `INSERT INTO wedding_members (id, project_id, user_id, role, label, city_scope, event_scope, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [uid(), targetProjectId, userId, invite.role, invite.label || name, invite.city_scope || 'all', invite.event_scope || 'all', ts],
      },
      {
        sql: `UPDATE wedding_invites SET used_by = ? WHERE id = ?`,
        params: [userId, invite.id],
      },
    ]);
    await logActivity(db, targetProjectId, { id: userId, name, email }, 'join', 'member', userId, `${name} bergabung sebagai ${invite.role}`);
  } else {
    targetProjectId = uid();
    await db.batch([
      {
        sql: `INSERT INTO users (id, email, name, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
        params: [userId, email, name, pwHash, ts, ts],
      },
      {
        sql: `INSERT INTO wedding_projects (id, title, groom_name, bride_name, wedding_date, target_budget, estimated_guests, wedding_concept, story_notes, onboarded, created_by, created_at, updated_at)
              VALUES (?, 'Menuju Halal', '', '', '', 0, 0, '', '', 0, ?, ?, ?)`,
        params: [targetProjectId, userId, ts, ts],
      },
      {
        sql: `INSERT INTO wedding_members (id, project_id, user_id, role, label, city_scope, event_scope, created_at)
              VALUES (?, ?, ?, 'owner', ?, 'all', 'all', ?)`,
        params: [uid(), targetProjectId, userId, name, ts],
      },
    ]);
    await seedDefaultProjectData(db, targetProjectId);
    await logActivity(db, targetProjectId, { id: userId, name, email }, 'create', 'project', targetProjectId, `${name} membuat proyek pernikahan baru`);
  }

  const token = await createSession(db, userId);
  return { token, user: { id: userId, email, name }, projectId: targetProjectId };
}

export async function loginUser(db, payload) {
  const email = str(payload.email, 160).toLowerCase();
  const password = String(payload.password || '');
  if (!email || !password) throw new AppError('Email dan kata sandi wajib diisi', 400);

  const user = await db.get('SELECT * FROM users WHERE email = ?', [email]);
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new AppError('Email atau kata sandi tidak sesuai', 401);
  }
  const token = await createSession(db, user.id);
  const member = await verifyMembership(db, user.id, payload.projectId);
  return {
    token,
    user: { id: user.id, email: user.email, name: user.name },
    projectId: member.project_id,
  };
}

export async function acceptInviteExistingUser(db, user, inviteCode) {
  const code = str(inviteCode, 120);
  if (!code) throw new AppError('Kode undangan wajib diisi', 400);
  const ts = nowIso();
  const invite = await db.get(
    `SELECT * FROM wedding_invites WHERE code_hash = ? AND used_by IS NULL AND expires_at > ?`,
    [sha256(code), ts]
  );
  if (!invite) throw new AppError('Kode undangan tidak valid atau sudah kedaluwarsa', 400);

  const existing = await db.get(
    'SELECT id FROM wedding_members WHERE project_id = ? AND user_id = ?',
    [invite.project_id, user.id]
  );
  if (!existing) {
    await db.batch([
      {
        sql: `INSERT INTO wedding_members (id, project_id, user_id, role, label, city_scope, event_scope, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [uid(), invite.project_id, user.id, invite.role, invite.label || user.name, invite.city_scope || 'all', invite.event_scope || 'all', ts],
      },
      {
        sql: `UPDATE wedding_invites SET used_by = ? WHERE id = ?`,
        params: [user.id, invite.id],
      },
    ]);
    await logActivity(db, invite.project_id, user, 'join', 'member', user.id, `${user.name} bergabung ke proyek sebagai ${invite.role}`);
  }
  return { projectId: invite.project_id };
}

export async function logoutUser(db, token) {
  await deleteSession(db, token);
}

// ---------- COMPUTED INSIGHTS, READINESS & REMINDERS ----------
function daysBetween(fromDateStr, toDateStr) {
  if (!fromDateStr || !toDateStr) return null;
  const a = new Date(`${fromDateStr}T12:00:00Z`).getTime();
  const b = new Date(`${toDateStr}T12:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}

function computeInsightsAndReminders({
  project,
  cities,
  events,
  budgetCategories,
  budgetItems,
  payments,
  fundingSources,
  savingsTransactions,
  guests,
  eventInvitations,
  vendors,
  tasks,
  timelineActivities,
  documents,
  dismissedKeys,
}) {
  const today = todayId();

  // Payment totals per budget item
  const paidByItem = new Map();
  for (const p of payments) {
    const prev = paidByItem.get(p.budget_item_id) || 0;
    const delta = p.payment_type === 'refund' ? -Number(p.amount || 0) : Number(p.amount || 0);
    paidByItem.set(p.budget_item_id, prev + delta);
  }

  let totalEstimated = 0;
  let totalAgreed = 0;
  let totalCommitment = 0;
  let totalPaid = 0;
  let totalRemaining = 0;
  let dueNext30Days = 0;

  const byCategory = new Map();
  const byCity = new Map();
  const byEvent = new Map();
  let sharedCommitment = 0;
  let sharedPaid = 0;
  let sharedEstimated = 0;

  for (const cat of budgetCategories) {
    byCategory.set(cat.id, { id: cat.id, name: cat.name, icon: cat.icon, budgetLimit: Number(cat.budget_limit || 0), estimated: 0, commitment: 0, paid: 0, remaining: 0, count: 0 });
  }
  for (const c of cities) {
    byCity.set(c.id, { id: c.id, name: c.name, sideLabel: c.side_label, budgetAllocation: Number(c.budget_allocation || 0), estimated: 0, commitment: 0, paid: 0, remaining: 0, eventCount: 0 });
  }
  for (const ev of events) {
    byEvent.set(ev.id, { id: ev.id, name: ev.name, cityId: ev.city_id, budgetAllocation: Number(ev.budget_allocation || 0), estimated: 0, commitment: 0, paid: 0, remaining: 0, invitations: 0, paxInvited: 0, paxEstimated: 0, sent: 0, confirmed: 0, tasksTotal: 0, tasksDone: 0, vendorCount: 0 });
    const cObj = byCity.get(ev.city_id);
    if (cObj) cObj.eventCount += 1;
  }

  const eventsById = new Map(events.map((e) => [e.id, e]));

  for (const item of budgetItems) {
    const est = Number(item.estimated_amount || 0);
    const hasAgreed = item.agreed_amount !== null && item.agreed_amount !== undefined;
    const agreed = hasAgreed ? Number(item.agreed_amount) : 0;
    const commitment = hasAgreed ? agreed : est;
    const paid = Math.max(0, Number(paidByItem.get(item.id) || 0));
    const rem = Math.max(0, commitment - paid);

    totalEstimated += est;
    totalAgreed += agreed;
    totalCommitment += commitment;
    totalPaid += paid;
    totalRemaining += rem;

    if (rem > 0 && item.due_date) {
      const diff = daysBetween(today, item.due_date);
      if (diff !== null && diff <= 30) dueNext30Days += rem;
    }

    if (item.category_id && byCategory.has(item.category_id)) {
      const c = byCategory.get(item.category_id);
      c.estimated += est;
      c.commitment += commitment;
      c.paid += paid;
      c.remaining += rem;
      c.count += 1;
    }

    const ev = item.event_id ? eventsById.get(item.event_id) : null;
    const resolvedCityId = item.city_id || ev?.city_id || null;
    if (ev && byEvent.has(ev.id)) {
      const eObj = byEvent.get(ev.id);
      eObj.estimated += est;
      eObj.commitment += commitment;
      eObj.paid += paid;
      eObj.remaining += rem;
    }
    if (resolvedCityId && byCity.has(resolvedCityId)) {
      const cObj = byCity.get(resolvedCityId);
      cObj.estimated += est;
      cObj.commitment += commitment;
      cObj.paid += paid;
      cObj.remaining += rem;
    }
    if (!resolvedCityId && !ev) {
      sharedEstimated += est;
      sharedCommitment += commitment;
      sharedPaid += paid;
    }
  }

  // Funding totals
  let totalSavingsAvailable = 0;
  let totalMonthlyTarget = 0;
  const sourceBalances = new Map();
  for (const s of fundingSources) {
    sourceBalances.set(s.id, Number(s.initial_balance || 0));
    totalMonthlyTarget += Number(s.monthly_saving_target || 0);
  }
  for (const tx of savingsTransactions) {
    const prev = sourceBalances.get(tx.funding_source_id) || 0;
    const delta = tx.direction === 'out' ? -Number(tx.amount || 0) : Number(tx.amount || 0);
    sourceBalances.set(tx.funding_source_id, prev + delta);
  }
  for (const bal of sourceBalances.values()) {
    totalSavingsAvailable += bal;
  }
  const availableFunds = totalSavingsAvailable;
  const netCashRemainingAfterPaid = Math.max(0, availableFunds - totalPaid);
  const fundingGap = Math.max(0, totalCommitment - availableFunds);

  // Guest / invitation stats
  let totalPaxInvited = 0;
  let totalPaxEstimated = 0;
  let totalSent = 0;
  let totalConfirmed = 0;
  let totalUnconfirmed = 0;
  for (const inv of eventInvitations) {
    totalPaxInvited += Number(inv.pax_invited || 0);
    if (inv.rsvp_status === 'Hadir') {
      totalPaxEstimated += Number(inv.pax_estimated || inv.pax_invited || 0);
      totalConfirmed += 1;
    } else if (inv.rsvp_status === 'Belum konfirmasi') {
      totalUnconfirmed += 1;
    }
    if (inv.invitation_status === 'Terkirim') totalSent += 1;

    const eObj = byEvent.get(inv.event_id);
    if (eObj) {
      eObj.invitations += 1;
      eObj.paxInvited += Number(inv.pax_invited || 0);
      if (inv.invitation_status === 'Terkirim') eObj.sent += 1;
      if (inv.rsvp_status === 'Hadir') {
        eObj.confirmed += 1;
        eObj.paxEstimated += Number(inv.pax_estimated || inv.pax_invited || 0);
      }
    }
  }

  // Tasks stats
  const tasksDone = tasks.filter((t) => t.status === 'Selesai').length;
  const overdueTasks = tasks.filter((t) => t.status !== 'Selesai' && t.due_date && t.due_date < today);
  const urgentTasks = tasks.filter((t) => {
    if (t.status === 'Selesai' || !t.due_date) return false;
    const d = daysBetween(today, t.due_date);
    return d !== null && d >= 0 && d <= 7;
  });
  for (const t of tasks) {
    if (t.event_id && byEvent.has(t.event_id)) {
      const eObj = byEvent.get(t.event_id);
      eObj.tasksTotal += 1;
      if (t.status === 'Selesai') eObj.tasksDone += 1;
    }
  }

  // Vendor stats
  const activeVendors = vendors.filter((v) => v.status !== 'Dibatalkan');
  const confirmedVendors = activeVendors.filter((v) => VENDOR_CONFIRMED_STATUSES.has(v.status));
  for (const v of confirmedVendors) {
    if (v.event_id && byEvent.has(v.event_id)) {
      byEvent.get(v.event_id).vendorCount += 1;
    }
  }

  // Document stats
  const docsDone = documents.filter((d) => d.status === 'Selesai').length;

  // Transparent Readiness Score (weighted only across active dimensions — zero fake base score!)
  const dimensions = [];
  if (tasks.length > 0) {
    dimensions.push({ key: 'checklist', label: 'Checklist', weight: 35, score: (tasksDone / tasks.length) * 100 });
  }
  if (activeVendors.length > 0) {
    dimensions.push({ key: 'vendors', label: 'Vendor', weight: 25, score: (confirmedVendors.length / activeVendors.length) * 100 });
  }
  if (totalCommitment > 0 || Number(project?.target_budget || 0) > 0) {
    const denom = totalCommitment > 0 ? totalCommitment : Number(project.target_budget);
    const paidScore = Math.min(100, (totalPaid / denom) * 100);
    const fundScore = Math.min(100, (availableFunds / denom) * 100);
    dimensions.push({ key: 'budget', label: 'Anggaran & Dana', weight: 20, score: paidScore * 0.5 + fundScore * 0.5 });
  }
  if (documents.length > 0) {
    dimensions.push({ key: 'documents', label: 'Dokumen', weight: 10, score: (docsDone / documents.length) * 100 });
  }
  if (eventInvitations.length > 0) {
    const sentPct = (totalSent / eventInvitations.length) * 100;
    const rsvpPct = ((eventInvitations.length - totalUnconfirmed) / eventInvitations.length) * 100;
    dimensions.push({ key: 'guests', label: 'Undangan & RSVP', weight: 10, score: sentPct * 0.6 + rsvpPct * 0.4 });
  }
  const weightSum = dimensions.reduce((n, d) => n + d.weight, 0);
  const readiness = weightSum > 0
    ? Math.round(dimensions.reduce((n, d) => n + d.score * d.weight, 0) / weightSum)
    : 0;

  // Insights
  const catList = [...byCategory.values()].filter((c) => c.commitment > 0).sort((a, b) => b.commitment - a.commitment);
  const cityList = [...byCity.values()].sort((a, b) => b.commitment - a.commitment);
  const eventList = [...byEvent.values()].sort((a, b) => b.commitment - a.commitment);
  const daysToWedding = project?.wedding_date ? daysBetween(today, project.wedding_date) : null;
  const monthsToWedding = daysToWedding !== null && daysToWedding > 0 ? Math.max(1, Math.ceil(daysToWedding / 30)) : 1;
  const neededPerMonth = fundingGap > 0 ? Math.ceil(fundingGap / monthsToWedding) : 0;

  const cateringRecommendations = [...byEvent.values()]
    .filter((e) => e.paxInvited > 0 || e.paxEstimated > 0)
    .map((e) => {
      const basePax = e.paxEstimated > 0 ? e.paxEstimated : Math.round(e.paxInvited * 0.8);
      return {
        eventId: e.id,
        eventName: e.name,
        basePax,
        recommendedPortions: Math.ceil(basePax * 1.15),
      };
    });

  // Smart Reminders
  const reminders = [];
  const pushReminder = (key, severity, category, title, message, targetPage) => {
    if (dismissedKeys.has(key)) return;
    reminders.push({ key, severity, category, title, message, targetPage });
  };

  if (daysToWedding !== null && daysToWedding >= 0 && daysToWedding <= 30) {
    pushReminder(
      `countdown:${daysToWedding <= 7 ? '7d' : '30d'}`,
      daysToWedding <= 7 ? 'urgent' : 'info',
      'Countdown',
      daysToWedding === 0 ? 'Hari Bahagia Telah Tiba!' : `${daysToWedding} hari menuju hari pernikahan`,
      'Pastikan rundown, pelunasan akhir vendor, dan dokumen KUA sudah siap.',
      'overview'
    );
  }

  for (const item of budgetItems) {
    const hasAgreed = item.agreed_amount !== null && item.agreed_amount !== undefined;
    const commitment = hasAgreed ? Number(item.agreed_amount) : Number(item.estimated_amount || 0);
    const paid = Math.max(0, Number(paidByItem.get(item.id) || 0));
    const rem = Math.max(0, commitment - paid);
    if (rem > 0 && item.due_date) {
      const diff = daysBetween(today, item.due_date);
      if (diff !== null && diff < 0) {
        pushReminder(`pay-overdue:${item.id}:${item.due_date}`, 'urgent', 'Pembayaran', `Tagihan lewat jatuh tempo: ${item.title}`, `Sisa Rp ${rem.toLocaleString('id-ID')} (jatuh tempo ${item.due_date})`, 'finance');
      } else if (diff !== null && diff <= 14) {
        pushReminder(`pay-soon:${item.id}:${item.due_date}`, 'warning', 'Pembayaran', `Jatuh tempo ${diff === 0 ? 'hari ini' : `${diff} hari lagi`}: ${item.title}`, `Sisa kewajiban Rp ${rem.toLocaleString('id-ID')}`, 'finance');
      }
    }
  }

  const targetBudget = Number(project?.target_budget || 0);
  if (targetBudget > 0 && totalCommitment > targetBudget) {
    pushReminder(
      `overbudget:project:${Math.round(totalCommitment / 100000)}`,
      'urgent',
      'Anggaran',
      'Total anggaran melebihi target pernikahan',
      `Komitmen Rp ${totalCommitment.toLocaleString('id-ID')} melampaui target Rp ${targetBudget.toLocaleString('id-ID')}`,
      'finance'
    );
  }
  for (const c of byCity.values()) {
    if (c.budgetAllocation > 0 && c.commitment > c.budgetAllocation) {
      pushReminder(
        `overbudget:city:${c.id}:${Math.round(c.commitment / 100000)}`,
        'warning',
        'Anggaran Kota',
        `Anggaran kota ${c.name} terlampaui`,
        `Realisasi Rp ${c.commitment.toLocaleString('id-ID')} > alokasi Rp ${c.budgetAllocation.toLocaleString('id-ID')}`,
        'finance'
      );
    }
  }

  if (fundingGap > 0) {
    pushReminder(
      `funding-gap:${monthsToWedding}:${Math.round(fundingGap / 1000000)}`,
      'warning',
      'Keuangan',
      'Target dana masih kurang dari komitmen',
      `Kekurangan Rp ${fundingGap.toLocaleString('id-ID')} (butuh ±Rp ${neededPerMonth.toLocaleString('id-ID')}/bulan)`,
      'finance'
    );
  }

  if (overdueTasks.length > 0) {
    pushReminder(
      `tasks-overdue:${overdueTasks.length}`,
      'urgent',
      'Checklist',
      `${overdueTasks.length} tugas melewati tenggat waktu`,
      `Prioritas terdekat: ${overdueTasks[0].title}`,
      'tasks'
    );
  } else if (urgentTasks.length > 0) {
    pushReminder(
      `tasks-urgent:${urgentTasks.length}`,
      'warning',
      'Checklist',
      `${urgentTasks.length} tugas jatuh tempo dalam 7 hari`,
      `Contoh: ${urgentTasks[0].title}`,
      'tasks'
    );
  }

  const upcomingAgenda = timelineActivities.filter((a) => {
    if (a.status === 'Selesai' || !a.activity_date) return false;
    const d = daysBetween(today, a.activity_date);
    return d !== null && d >= 0 && d <= 7;
  });
  for (const a of upcomingAgenda.slice(0, 3)) {
    pushReminder(`agenda:${a.id}:${a.activity_date}`, 'info', 'Agenda', `Agenda terdekat: ${a.title}`, `${a.activity_date}${a.start_time ? ` • ${a.start_time}` : ''}`, 'timeline');
  }

  if (eventInvitations.length > 0 && totalSent < eventInvitations.length && daysToWedding !== null && daysToWedding <= 45) {
    pushReminder(
      `invites-unsent:${eventInvitations.length - totalSent}`,
      'warning',
      'Undangan',
      `${eventInvitations.length - totalSent} undangan acara belum dikirim`,
      'Segera kirim undangan agar konfirmasi RSVP cepat terkumpul.',
      'guests'
    );
  }

  const incompleteDocs = documents.filter((d) => d.status !== 'Selesai');
  if (incompleteDocs.length > 0 && daysToWedding !== null && daysToWedding <= 60) {
    pushReminder(
      `docs-incomplete:${incompleteDocs.length}`,
      'warning',
      'Dokumen',
      `${incompleteDocs.length} dokumen administrasi belum lengkap`,
      'Lengkapi berkas KUA dan kontrak vendor sebelum H-30.',
      'documents'
    );
  }

  return {
    metrics: {
      daysToWedding,
      readiness,
      readinessBreakdown: dimensions.map((d) => ({ ...d, score: Math.round(d.score) })),
      targetBudget,
      totalEstimated,
      totalAgreed,
      totalCommitment,
      totalPaid,
      totalRemaining,
      dueNext30Days,
      sharedEstimated,
      sharedCommitment,
      sharedPaid,
      availableFunds,
      netCashRemainingAfterPaid,
      fundingGap,
      totalMonthlyTarget,
      neededPerMonth,
      uniqueGuests: guests.length,
      totalInvitations: eventInvitations.length,
      totalPaxInvited,
      totalSent,
      totalConfirmed,
      totalUnconfirmed,
      totalPaxEstimated,
      vendorsTotal: activeVendors.length,
      vendorsConfirmed: confirmedVendors.length,
      tasksTotal: tasks.length,
      tasksDone,
      tasksOverdue: overdueTasks.length,
      tasksUrgent: urgentTasks.length,
      docsTotal: documents.length,
      docsDone,
    },
    insights: {
      topCategory: catList[0] || null,
      highestEvent: eventList[0]?.commitment > 0 ? eventList[0] : null,
      highestCity: cityList[0]?.commitment > 0 ? cityList[0] : null,
      varianceEstimatedVsCommitment: totalCommitment - totalEstimated,
      dueNext30Days,
      fundingSufficient: fundingGap === 0 && (totalCommitment > 0 || availableFunds > 0),
      byCategory: [...byCategory.values()],
      byCity: [...byCity.values()],
      byEvent: [...byEvent.values()],
      cateringRecommendations,
    },
    reminders: reminders.slice(0, 20),
  };
}

// ---------- SNAPSHOT ----------
export async function getProjectSnapshot(db, user, requestedProjectId = '') {
  const member = await verifyMembership(db, user.id, requestedProjectId);
  const projectId = member.project_id;
  const role = member.role;

  const projectsList = await db.query(
    `SELECT p.id, p.title, p.groom_name, p.bride_name, p.wedding_date, m.role
     FROM wedding_members m
     JOIN wedding_projects p ON p.id = m.project_id
     WHERE m.user_id = ?
     ORDER BY p.created_at ASC`,
    [user.id]
  );

  const project = await db.get('SELECT * FROM wedding_projects WHERE id = ?', [projectId]);
  const cities = (await db.query('SELECT * FROM cities WHERE project_id = ? ORDER BY sort_order ASC, created_at ASC', [projectId])).rows;
  const events = (await db.query('SELECT * FROM events WHERE project_id = ? ORDER BY event_date ASC, sort_order ASC, created_at ASC', [projectId])).rows;
  const eventsById = new Map(events.map((e) => [e.id, e]));

  const scopeFilter = (rows) => rows.filter((r) => isWithinMemberScope(member, r, eventsById));

  const budgetCategories = canReadEntity(role, 'budget_categories')
    ? (await db.query('SELECT * FROM budget_categories WHERE project_id = ? ORDER BY sort_order ASC, name ASC', [projectId])).rows
    : [];
  const budgetItems = canReadEntity(role, 'budget_items')
    ? scopeFilter((await db.query('SELECT * FROM budget_items WHERE project_id = ? ORDER BY due_date ASC, created_at DESC', [projectId])).rows)
    : [];
  const allowedItemIds = new Set(budgetItems.map((i) => i.id));
  const payments = canReadEntity(role, 'payments')
    ? (await db.query('SELECT * FROM payments WHERE project_id = ? ORDER BY payment_date DESC, created_at DESC', [projectId])).rows.filter((p) => allowedItemIds.has(p.budget_item_id))
    : [];
  const fundingSources = canReadEntity(role, 'funding_sources')
    ? (await db.query('SELECT * FROM funding_sources WHERE project_id = ? ORDER BY created_at ASC', [projectId])).rows
    : [];
  const savingsTransactions = canReadEntity(role, 'savings_transactions')
    ? (await db.query('SELECT * FROM savings_transactions WHERE project_id = ? ORDER BY transaction_date DESC, created_at DESC', [projectId])).rows
    : [];

  const guests = canReadEntity(role, 'guests')
    ? (await db.query('SELECT * FROM guests WHERE project_id = ? ORDER BY name ASC', [projectId])).rows
    : [];
  const eventInvitations = canReadEntity(role, 'event_invitations')
    ? scopeFilter((await db.query('SELECT * FROM event_invitations WHERE project_id = ? ORDER BY updated_at DESC', [projectId])).rows)
    : [];

  const vendors = canReadEntity(role, 'vendors')
    ? scopeFilter((await db.query('SELECT * FROM vendors WHERE project_id = ? ORDER BY created_at DESC', [projectId])).rows)
    : [];
  const vendorEvents = canReadEntity(role, 'vendor_events')
    ? (await db.query('SELECT * FROM vendor_events WHERE project_id = ?', [projectId])).rows
    : [];
  const vendorQuotations = canReadEntity(role, 'vendor_quotations')
    ? (await db.query('SELECT * FROM vendor_quotations WHERE project_id = ? ORDER BY price ASC, created_at ASC', [projectId])).rows
    : [];

  const tasks = canReadEntity(role, 'tasks')
    ? scopeFilter((await db.query('SELECT * FROM tasks WHERE project_id = ? ORDER BY due_date ASC, created_at ASC', [projectId])).rows)
    : [];
  const timelineActivities = canReadEntity(role, 'timeline_activities')
    ? scopeFilter((await db.query('SELECT * FROM timeline_activities WHERE project_id = ? ORDER BY activity_date ASC, start_time ASC', [projectId])).rows)
    : [];
  const eventRundowns = canReadEntity(role, 'event_rundowns')
    ? scopeFilter((await db.query('SELECT * FROM event_rundowns WHERE project_id = ? ORDER BY start_time ASC, sort_order ASC', [projectId])).rows)
    : [];
  const dowryItems = canReadEntity(role, 'dowry_items')
    ? scopeFilter((await db.query('SELECT * FROM dowry_items WHERE project_id = ? ORDER BY item_kind ASC, created_at DESC', [projectId])).rows)
    : [];

  let documents = canReadEntity(role, 'documents')
    ? scopeFilter((await db.query('SELECT * FROM documents WHERE project_id = ? ORDER BY doc_category ASC, created_at ASC', [projectId])).rows)
    : [];
  if (!canViewPrivateDocs(role)) {
    documents = documents.filter((d) => !d.is_private);
  }

  const moodboardItems = canReadEntity(role, 'moodboard_items')
    ? scopeFilter((await db.query('SELECT * FROM moodboard_items WHERE project_id = ? ORDER BY created_at DESC', [projectId])).rows)
    : [];

  const notifRows = (await db.query(
    'SELECT reminder_key FROM notification_states WHERE project_id = ? AND user_id = ? AND dismissed = 1',
    [projectId, user.id]
  )).rows;
  const dismissedKeys = new Set(notifRows.map((n) => n.reminder_key));

  const members = (await db.query(
    `SELECT m.id, m.user_id, m.role, m.label, m.city_scope, m.event_scope, m.created_at, u.name, u.email
     FROM wedding_members m
     JOIN users u ON u.id = m.user_id
     WHERE m.project_id = ?
     ORDER BY m.created_at ASC`,
    [projectId]
  )).rows;

  const invites = canManageMembers(role)
    ? (await db.query(
        `SELECT id, code_hint, invited_email, role, label, city_scope, event_scope, expires_at, used_by, created_at
         FROM wedding_invites
         WHERE project_id = ? AND used_by IS NULL AND expires_at > ?
         ORDER BY created_at DESC`,
        [projectId, nowIso()]
      )).rows
    : [];

  const activityLogs = canReadEntity(role, 'activity_logs')
    ? (await db.query(
        'SELECT * FROM activity_logs WHERE project_id = ? ORDER BY created_at DESC LIMIT 60',
        [projectId]
      )).rows
    : [];

  // Hide guest list rows outside scope for event-scoped roles
  const scopedGuestIds = member.role === 'owner' || member.role === 'partner' || (member.city_scope === 'all' && member.event_scope === 'all')
    ? null
    : new Set(eventInvitations.map((i) => i.guest_id));
  const visibleGuests = scopedGuestIds ? guests.filter((g) => scopedGuestIds.has(g.id)) : guests;

  const analytics = computeInsightsAndReminders({
    project,
    cities: scopeFilter(cities),
    events: scopeFilter(events),
    budgetCategories,
    budgetItems,
    payments,
    fundingSources,
    savingsTransactions,
    guests: visibleGuests,
    eventInvitations,
    vendors,
    tasks,
    timelineActivities,
    documents,
    dismissedKeys,
  });

  return {
    user: { id: user.id, email: user.email, name: user.name },
    member: {
      id: member.id,
      role: member.role,
      label: member.label,
      city_scope: member.city_scope || 'all',
      event_scope: member.event_scope || 'all',
    },
    projects: projectsList.rows,
    project,
    cities,
    events,
    budgetCategories,
    budgetItems,
    payments,
    fundingSources,
    savingsTransactions,
    guests: visibleGuests,
    eventInvitations,
    vendors,
    vendorEvents,
    vendorQuotations,
    tasks,
    timelineActivities,
    eventRundowns,
    dowryItems,
    documents,
    moodboardItems,
    members,
    invites,
    activityLogs,
    ...analytics,
  };
}

// ---------- ACTION DISPATCHER ----------
export async function performProjectAction(db, user, body) {
  const action = str(body.action, 80);
  const projectIdInput = str(body.projectId || '', 80);
  const member = await verifyMembership(db, user.id, projectIdInput);
  const projectId = member.project_id;
  const role = member.role;
  const ts = nowIso();

  const requireWrite = (entity) => {
    if (!canWriteEntity(role, entity)) {
      throw new AppError('Peran Anda tidak memiliki izin untuk mengubah data ini', 403);
    }
  };

  let result = { ok: true };

  switch (action) {
    // ---- ONBOARDING ----
    case 'completeOnboarding': {
      requireWrite('project');
      const coupleName = str(body.coupleName || body.title, 140);
      let groomName = str(body.groomName, 80);
      let brideName = str(body.brideName, 80);
      if (!groomName && !brideName && coupleName) {
        const parts = coupleName.split('&').map((s) => s.trim());
        brideName = parts[0] || coupleName;
        groomName = parts[1] || '';
      }
      if (!groomName && !brideName) {
        throw new AppError('Nama calon pengantin wajib diisi', 400);
      }
      const title = coupleName || (brideName && groomName ? `${brideName} & ${groomName}` : brideName || groomName);
      const weddingDate = safeDate(body.weddingDate);
      const targetBudget = moneyInt(body.targetBudget, 0);
      const estimatedGuests = nonNegInt(body.estimatedGuests, 0);
      const weddingConcept = str(body.weddingConcept, 160);
      const storyNotes = optStr(body.storyNotes, 1000);

      await db.run(
        `UPDATE wedding_projects
         SET title = ?, groom_name = ?, bride_name = ?, wedding_date = ?, target_budget = ?,
             estimated_guests = ?, wedding_concept = ?, story_notes = ?, onboarded = 1, updated_at = ?
         WHERE id = ?`,
        [title, groomName, brideName, weddingDate, targetBudget, estimatedGuests, weddingConcept, storyNotes, ts, projectId]
      );

      // Simplified flat agendas payload OR legacy cities payload
      const agendasPayload = Array.isArray(body.agendas) ? body.agendas : [];
      const citiesPayload = Array.isArray(body.cities) ? body.cities : [];
      const existingEventCount = Number((await db.get('SELECT COUNT(*) AS c FROM events WHERE project_id = ?', [projectId]))?.c || 0);
      const existingCityCount = Number((await db.get('SELECT COUNT(*) AS c FROM cities WHERE project_id = ?', [projectId]))?.c || 0);

      if (existingEventCount === 0 && agendasPayload.length > 0) {
        let defaultCity = await db.get('SELECT id FROM cities WHERE project_id = ? ORDER BY sort_order ASC, created_at ASC LIMIT 1', [projectId]);
        if (!defaultCity) {
          const cid = uid();
          await db.run(
            `INSERT INTO cities (id, project_id, name, side_label, budget_allocation, timezone, sort_order, notes, created_at, updated_at)
             VALUES (?, ?, 'Utama', 'Bersama', 0, 'Asia/Jakarta', 0, '', ?, ?)`,
            [cid, projectId, ts, ts]
          );
          defaultCity = { id: cid };
        }
        for (let ei = 0; ei < agendasPayload.length; ei += 1) {
          const ev = agendasPayload[ei];
          const evName = str(ev?.name, 100);
          if (!evName) continue;
          const loc = str(ev?.location || ev?.venueName, 160);
          await db.run(
            `INSERT INTO events (id, project_id, city_id, name, event_type, event_date, start_time, end_time, venue_name, venue_address, budget_allocation, target_guests, is_primary, sort_order, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, '', '', ?, '', 0, 0, ?, ?, '', ?, ?)`,
            [uid(), projectId, defaultCity.id, evName, evName, safeDate(ev?.eventDate || weddingDate), loc, ei === 0 ? 1 : 0, ei, ts, ts]
          );
        }
      } else if (existingCityCount === 0 && citiesPayload.length > 0) {
        for (let ci = 0; ci < citiesPayload.length; ci += 1) {
          const c = citiesPayload[ci];
          const cityName = str(c?.name, 80);
          if (!cityName) continue;
          const cityId = uid();
          const tz = VALID_TIMEZONES.has(c.timezone) ? c.timezone : 'Asia/Jakarta';
          await db.run(
            `INSERT INTO cities (id, project_id, name, side_label, budget_allocation, timezone, sort_order, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [cityId, projectId, cityName, str(c.sideLabel, 60) || 'Bersama', moneyInt(c.budgetAllocation, 0), tz, ci, optStr(c.notes, 500), ts, ts]
          );
          const evList = Array.isArray(c.events) ? c.events : [];
          for (let ei = 0; ei < evList.length; ei += 1) {
            const ev = evList[ei];
            const evName = str(ev?.name, 100);
            if (!evName) continue;
            await db.run(
              `INSERT INTO events (id, project_id, city_id, name, event_type, event_date, start_time, end_time, venue_name, venue_address, budget_allocation, target_guests, is_primary, sort_order, notes, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, '', ?, ?)`,
              [
                uid(),
                projectId,
                cityId,
                evName,
                str(ev.eventType, 60) || evName,
                safeDate(ev.eventDate || weddingDate),
                str(ev.startTime, 10),
                str(ev.endTime, 10),
                str(ev.venueName, 160),
                moneyInt(ev.budgetAllocation, 0),
                nonNegInt(ev.targetGuests, 0),
                ci === 0 && ei === 0 ? 1 : 0,
                ei,
                ts,
                ts,
              ]
            );
          }
        }
      }

      if (body.seedTasks) {
        const existingTasks = Number((await db.get('SELECT COUNT(*) AS c FROM tasks WHERE project_id = ?', [projectId]))?.c || 0);
        if (existingTasks === 0) {
          const templates = buildTaskTemplates(weddingDate);
          await db.batch(
            templates.map((t) => ({
              sql: `INSERT INTO tasks (id, project_id, city_id, event_id, title, category, timeline_phase, priority, due_date, assignee_role, assignee_name, status, completed_at, notes, created_at, updated_at)
                    VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, '', 'Belum mulai', '', '', ?, ?)`,
              params: [uid(), projectId, t.title, t.category, t.phase, t.priority, t.due_date, t.assignee_role, ts, ts],
            }))
          );
        }
      }

      if (body.seedDocuments) {
        const existingDocs = Number((await db.get('SELECT COUNT(*) AS c FROM documents WHERE project_id = ?', [projectId]))?.c || 0);
        if (existingDocs === 0) {
          await db.batch(
            DOCUMENT_TEMPLATES.map((d) => ({
              sql: `INSERT INTO documents (id, project_id, city_id, event_id, doc_category, owner_side, title, due_date, status, file_url, is_private, notes, created_at, updated_at)
                    VALUES (?, ?, NULL, NULL, ?, ?, ?, '', 'Belum mulai', '', ?, '', ?, ?)`,
              params: [uid(), projectId, d.doc_category, d.owner_side, d.title, d.is_private, ts, ts],
            }))
          );
        }
      }

      await logActivity(db, projectId, user, 'onboarding', 'project', projectId, `Menyelesaikan setup awal pernikahan ${title}`);
      break;
    }

    // ---- PROJECT PROFILE ----
    case 'updateProject': {
      requireWrite('project');
      const current = await db.get('SELECT * FROM wedding_projects WHERE id = ?', [projectId]);
      const groomName = str(body.groomName ?? current.groom_name, 80);
      const brideName = str(body.brideName ?? current.bride_name, 80);
      const title = str(body.title, 140) || (brideName && groomName ? `${brideName} & ${groomName}` : current.title);
      await db.run(
        `UPDATE wedding_projects
         SET title = ?, groom_name = ?, bride_name = ?, wedding_date = ?, target_budget = ?,
             estimated_guests = ?, wedding_concept = ?, story_notes = ?, onboarded = 1, updated_at = ?
         WHERE id = ?`,
        [
          title,
          groomName,
          brideName,
          safeDate(body.weddingDate ?? current.wedding_date),
          moneyInt(body.targetBudget ?? current.target_budget, 0),
          nonNegInt(body.estimatedGuests ?? current.estimated_guests, 0),
          str(body.weddingConcept ?? current.wedding_concept, 160),
          optStr(body.storyNotes ?? current.story_notes, 1000),
          ts,
          projectId,
        ]
      );
      await logActivity(db, projectId, user, 'update', 'project', projectId, `Memperbarui profil pernikahan (${title})`);
      break;
    }

    // ---- CITIES ----
    case 'upsertCity': {
      requireWrite('cities');
      const name = str(body.name, 80);
      if (!name) throw new AppError('Nama kota wajib diisi', 400);
      const tz = VALID_TIMEZONES.has(body.timezone) ? body.timezone : 'Asia/Jakarta';
      const id = str(body.id, 80) || uid();
      const existing = await db.get('SELECT id FROM cities WHERE id = ? AND project_id = ?', [id, projectId]);
      if (existing) {
        await db.run(
          `UPDATE cities SET name = ?, side_label = ?, budget_allocation = ?, timezone = ?, sort_order = ?, notes = ?, updated_at = ?
           WHERE id = ? AND project_id = ?`,
          [name, str(body.sideLabel, 60) || 'Bersama', moneyInt(body.budgetAllocation, 0), tz, nonNegInt(body.sortOrder, 0), optStr(body.notes, 500), ts, id, projectId]
        );
        await logActivity(db, projectId, user, 'update', 'city', id, `Memperbarui kota ${name}`);
      } else {
        await db.run(
          `INSERT INTO cities (id, project_id, name, side_label, budget_allocation, timezone, sort_order, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, projectId, name, str(body.sideLabel, 60) || 'Bersama', moneyInt(body.budgetAllocation, 0), tz, nonNegInt(body.sortOrder, 0), optStr(body.notes, 500), ts, ts]
        );
        await logActivity(db, projectId, user, 'create', 'city', id, `Menambahkan kota ${name}`);
      }
      result.id = id;
      break;
    }

    case 'deleteCity': {
      requireWrite('cities');
      const city = await assertCityInProject(db, projectId, body.id);
      if (!city) throw new AppError('Kota tidak ditemukan', 404);
      const evCount = Number((await db.get('SELECT COUNT(*) AS c FROM events WHERE project_id = ? AND city_id = ?', [projectId, city.id]))?.c || 0);
      if (evCount > 0) {
        throw new AppError('Hapus atau pindahkan seluruh acara di kota ini terlebih dahulu', 400);
      }
      await db.run('DELETE FROM cities WHERE id = ? AND project_id = ?', [city.id, projectId]);
      await logActivity(db, projectId, user, 'delete', 'city', city.id, `Menghapus kota ${city.name}`);
      break;
    }

    // ---- EVENTS / AGENDA ----
    case 'upsertEvent': {
      requireWrite('events');
      const name = str(body.name, 100);
      if (!name) throw new AppError('Nama agenda wajib diisi', 400);
      const id = str(body.id, 80) || uid();
      const existing = await db.get('SELECT * FROM events WHERE id = ? AND project_id = ?', [id, projectId]);
      let cityId = nullableId(body.cityId);
      if (cityId) {
        await assertCityInProject(db, projectId, cityId);
      } else if (existing) {
        cityId = existing.city_id;
      } else {
        const firstCity = await db.get('SELECT id FROM cities WHERE project_id = ? ORDER BY sort_order ASC, created_at ASC LIMIT 1', [projectId]);
        if (firstCity) {
          cityId = firstCity.id;
        } else {
          cityId = uid();
          await db.run(
            `INSERT INTO cities (id, project_id, name, side_label, budget_allocation, timezone, sort_order, notes, created_at, updated_at)
             VALUES (?, ?, ?, 'Bersama', 0, 'Asia/Jakarta', 0, '', ?, ?)`,
            [cityId, projectId, str(body.location, 80) || 'Utama', ts, ts]
          );
        }
      }
      const venueName = body.location !== undefined
        ? str(body.location, 160)
        : (body.venueName !== undefined ? str(body.venueName, 160) : (existing?.venue_name || ''));
      const params = [
        cityId,
        name,
        body.eventType !== undefined ? (str(body.eventType, 60) || name) : (existing?.event_type || name),
        body.eventDate !== undefined ? safeDate(body.eventDate) : (existing?.event_date || ''),
        body.startTime !== undefined ? str(body.startTime, 10) : (existing?.start_time || ''),
        body.endTime !== undefined ? str(body.endTime, 10) : (existing?.end_time || ''),
        venueName,
        body.venueAddress !== undefined ? optStr(body.venueAddress, 300) : (existing?.venue_address || ''),
        body.budgetAllocation !== undefined ? moneyInt(body.budgetAllocation, 0) : Number(existing?.budget_allocation || 0),
        body.targetGuests !== undefined ? nonNegInt(body.targetGuests, 0) : Number(existing?.target_guests || 0),
        body.isPrimary !== undefined ? (body.isPrimary ? 1 : 0) : Number(existing?.is_primary || 0),
        body.sortOrder !== undefined ? nonNegInt(body.sortOrder, 0) : Number(existing?.sort_order || 0),
        body.notes !== undefined ? optStr(body.notes, 1000) : (existing?.notes || ''),
        ts,
      ];
      if (existing) {
        await db.run(
          `UPDATE events SET city_id = ?, name = ?, event_type = ?, event_date = ?, start_time = ?, end_time = ?,
           venue_name = ?, venue_address = ?, budget_allocation = ?, target_guests = ?, is_primary = ?, sort_order = ?, notes = ?, updated_at = ?
           WHERE id = ? AND project_id = ?`,
          [...params, id, projectId]
        );
        await logActivity(db, projectId, user, 'update', 'event', id, `Memperbarui agenda ${name}`);
      } else {
        await db.run(
          `INSERT INTO events (id, project_id, city_id, name, event_type, event_date, start_time, end_time, venue_name, venue_address, budget_allocation, target_guests, is_primary, sort_order, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, projectId, ...params.slice(0, 13), ts, ts]
        );
        await logActivity(db, projectId, user, 'create', 'event', id, `Menambahkan agenda ${name}`);
      }
      result.id = id;
      break;
    }

    case 'deleteEvent': {
      requireWrite('events');
      const ev = await assertEventInProject(db, projectId, body.id);
      if (!ev) throw new AppError('Agenda tidak ditemukan', 404);
      await db.batch([
        { sql: 'UPDATE budget_items SET event_id = NULL WHERE project_id = ? AND event_id = ?', params: [projectId, ev.id] },
        { sql: 'UPDATE tasks SET event_id = NULL WHERE project_id = ? AND event_id = ?', params: [projectId, ev.id] },
        { sql: 'UPDATE dowry_items SET event_id = NULL WHERE project_id = ? AND event_id = ?', params: [projectId, ev.id] },
        { sql: 'UPDATE vendors SET event_id = NULL WHERE project_id = ? AND event_id = ?', params: [projectId, ev.id] },
        { sql: 'DELETE FROM events WHERE id = ? AND project_id = ?', params: [ev.id, projectId] },
      ]);
      await logActivity(db, projectId, user, 'delete', 'event', ev.id, `Menghapus agenda ${ev.name}`);
      break;
    }

    // ---- BUDGET CATEGORIES ----
    case 'upsertCategory': {
      requireWrite('budget_categories');
      const name = str(body.name, 80);
      if (!name) throw new AppError('Nama kategori wajib diisi', 400);
      const id = str(body.id, 80) || uid();
      const existing = await db.get('SELECT id FROM budget_categories WHERE id = ? AND project_id = ?', [id, projectId]);
      if (existing) {
        await db.run(
          'UPDATE budget_categories SET name = ?, icon = ?, budget_limit = ? WHERE id = ? AND project_id = ?',
          [name, str(body.icon, 8) || '◈', moneyInt(body.budgetLimit, 0), id, projectId]
        );
      } else {
        await db.run(
          'INSERT INTO budget_categories (id, project_id, name, icon, budget_limit, sort_order, created_at) VALUES (?, ?, ?, ?, ?, 99, ?)',
          [id, projectId, name, str(body.icon, 8) || '◈', moneyInt(body.budgetLimit, 0), ts]
        );
      }
      await logActivity(db, projectId, user, existing ? 'update' : 'create', 'category', id, `${existing ? 'Memperbarui' : 'Menambahkan'} kategori ${name}`);
      result.id = id;
      break;
    }

    case 'deleteCategory': {
      requireWrite('budget_categories');
      const id = str(body.id, 80);
      await db.run('DELETE FROM budget_categories WHERE id = ? AND project_id = ?', [id, projectId]);
      await logActivity(db, projectId, user, 'delete', 'category', id, 'Menghapus kategori anggaran');
      break;
    }

    // ---- BUDGET ITEMS ----
    case 'upsertBudgetItem': {
      requireWrite('budget_items');
      const title = str(body.title, 160);
      if (!title) throw new AppError('Nama kebutuhan anggaran wajib diisi', 400);
      const id = str(body.id, 80) || uid();
      const existing = await db.get('SELECT * FROM budget_items WHERE id = ? AND project_id = ?', [id, projectId]);

      let cityId = existing ? existing.city_id : null;
      let eventId = existing ? existing.event_id : null;
      if (body.eventId !== undefined) {
        eventId = nullableId(body.eventId);
        if (eventId) {
          const ev = await assertEventInProject(db, projectId, eventId);
          cityId = ev.city_id;
        } else {
          cityId = body.cityId !== undefined ? nullableId(body.cityId) : null;
        }
      } else if (body.cityId !== undefined) {
        cityId = nullableId(body.cityId);
        if (cityId) await assertCityInProject(db, projectId, cityId);
      }

      const categoryId = body.categoryId !== undefined ? nullableId(body.categoryId) : (existing?.category_id || null);
      const vendorId = body.vendorId !== undefined ? nullableId(body.vendorId) : (existing?.vendor_id || null);

      const hasSimpleAmount = body.amount !== undefined && body.amount !== null && body.amount !== '';
      const simpleAmount = hasSimpleAmount ? moneyInt(body.amount, 0) : null;
      const estimatedAmount = simpleAmount !== null
        ? simpleAmount
        : (body.estimatedAmount !== undefined ? moneyInt(body.estimatedAmount, 0) : Number(existing?.estimated_amount || 0));
      const agreedAmount = simpleAmount !== null
        ? simpleAmount
        : (body.agreedAmount !== undefined ? nullableMoneyInt(body.agreedAmount) : (existing ? existing.agreed_amount : null));

      const dueDate = body.dueDate !== undefined ? safeDate(body.dueDate) : (existing?.due_date || '');
      const pic = body.pic !== undefined ? str(body.pic, 80) : (existing?.pic || '');
      const notes = body.notes !== undefined ? optStr(body.notes, 1000) : (existing?.notes || '');
      const proofUrl = body.proofUrl !== undefined ? cleanLink(body.proofUrl) : (existing?.proof_url || '');

      if (existing) {
        await db.run(
          `UPDATE budget_items SET city_id = ?, event_id = ?, category_id = ?, vendor_id = ?, title = ?,
           estimated_amount = ?, agreed_amount = ?, due_date = ?, pic = ?, notes = ?, proof_url = ?, updated_at = ?
           WHERE id = ? AND project_id = ?`,
          [cityId, eventId, categoryId, vendorId, title, estimatedAmount, agreedAmount, dueDate, pic, notes, proofUrl, ts, id, projectId]
        );
        await logActivity(db, projectId, user, 'update', 'budget_item', id, `Memperbarui anggaran ${title}`);
      } else {
        await db.run(
          `INSERT INTO budget_items (id, project_id, city_id, event_id, category_id, vendor_id, dowry_item_id, title, estimated_amount, agreed_amount, due_date, pic, notes, proof_url, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, projectId, cityId, eventId, categoryId, vendorId, title, estimatedAmount, agreedAmount, dueDate, pic, notes, proofUrl, user.id, ts, ts]
        );
        await logActivity(db, projectId, user, 'create', 'budget_item', id, `Menambahkan anggaran ${title}`);
      }

      // Direct paidAmount reconciliation (simplifies payment tracking without forcing a second modal)
      if (body.paidAmount !== undefined && body.paidAmount !== null && body.paidAmount !== '') {
        const desiredPaid = moneyInt(body.paidAmount, 0);
        const sumRow = await db.get(
          `SELECT COALESCE(SUM(CASE WHEN payment_type = 'refund' THEN -amount ELSE amount END), 0) AS net_paid
           FROM payments WHERE project_id = ? AND budget_item_id = ?`,
          [projectId, id]
        );
        const currentPaid = Math.max(0, Number(sumRow?.net_paid || 0));
        const effectiveTarget = agreedAmount !== null ? agreedAmount : estimatedAmount;
        if (desiredPaid > currentPaid) {
          const delta = desiredPaid - currentPaid;
          await db.run(
            `INSERT INTO payments (id, project_id, budget_item_id, funding_source_id, amount, payment_type, payment_date, method, reference, proof_url, notes, created_by, created_at)
             VALUES (?, ?, ?, NULL, ?, ?, ?, 'Transfer / Tunai', 'Input langsung', '', '', ?, ?)`,
            [uid(), projectId, id, delta, desiredPaid >= effectiveTarget && effectiveTarget > 0 ? 'final' : 'installment', todayId(), user.id, ts]
          );
        } else if (desiredPaid < currentPaid) {
          await db.run('DELETE FROM payments WHERE project_id = ? AND budget_item_id = ?', [projectId, id]);
          if (desiredPaid > 0) {
            await db.run(
              `INSERT INTO payments (id, project_id, budget_item_id, funding_source_id, amount, payment_type, payment_date, method, reference, proof_url, notes, created_by, created_at)
               VALUES (?, ?, ?, NULL, ?, ?, ?, 'Transfer / Tunai', 'Penyesuaian', '', '', ?, ?)`,
              [uid(), projectId, id, desiredPaid, desiredPaid >= effectiveTarget && effectiveTarget > 0 ? 'final' : 'installment', todayId(), user.id, ts]
            );
          }
        }
      }
      if (vendorId) await recalculateVendorStatusFromBudget(db, projectId, id);
      result.id = id;
      break;
    }

    case 'deleteBudgetItem': {
      requireWrite('budget_items');
      const id = str(body.id, 80);
      const existing = await db.get('SELECT * FROM budget_items WHERE id = ? AND project_id = ?', [id, projectId]);
      if (!existing) throw new AppError('Item anggaran tidak ditemukan', 404);
      await db.run('DELETE FROM budget_items WHERE id = ? AND project_id = ?', [id, projectId]);
      await logActivity(db, projectId, user, 'delete', 'budget_item', id, `Menghapus item anggaran ${existing.title}`);
      break;
    }

    // ---- PAYMENTS (shared by Budget & Vendor!) ----
    case 'recordPayment': {
      requireWrite('payments');
      let budgetItemId = nullableId(body.budgetItemId);
      const vendorId = nullableId(body.vendorId);

      if (!budgetItemId && vendorId) {
        const vendor = await db.get('SELECT * FROM vendors WHERE id = ? AND project_id = ?', [vendorId, projectId]);
        if (!vendor) throw new AppError('Vendor tidak ditemukan', 404);
        budgetItemId = await syncVendorBudgetItem(db, projectId, vendor, user, { forceCreate: true });
      }
      if (!budgetItemId) throw new AppError('Pilih item anggaran atau vendor terkait', 400);
      const item = await db.get('SELECT * FROM budget_items WHERE id = ? AND project_id = ?', [budgetItemId, projectId]);
      if (!item) throw new AppError('Item anggaran tidak ditemukan', 404);

      const amount = moneyInt(body.amount, 0);
      if (amount <= 0) throw new AppError('Nominal pembayaran harus lebih dari 0', 400);
      const paymentType = VALID_PAYMENT_TYPES.has(body.paymentType) ? body.paymentType : 'installment';

      if (paymentType === 'refund') {
        const sumRow = await db.get(
          `SELECT COALESCE(SUM(CASE WHEN payment_type = 'refund' THEN -amount ELSE amount END), 0) AS net_paid
           FROM payments WHERE project_id = ? AND budget_item_id = ?`,
          [projectId, budgetItemId]
        );
        if (amount > Number(sumRow?.net_paid || 0)) {
          throw new AppError('Nominal pengembalian melebihi total yang telah dibayarkan', 400);
        }
      }

      const id = uid();
      await db.run(
        `INSERT INTO payments (id, project_id, budget_item_id, funding_source_id, amount, payment_type, payment_date, method, reference, proof_url, notes, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          projectId,
          budgetItemId,
          nullableId(body.fundingSourceId),
          amount,
          paymentType,
          safeDate(body.paymentDate) || todayId(),
          str(body.method, 60) || 'Transfer Bank',
          str(body.reference, 120),
          cleanUrlOrData(body.proofUrl),
          optStr(body.notes, 500),
          user.id,
          ts,
        ]
      );
      await recalculateVendorStatusFromBudget(db, projectId, budgetItemId);
      await logActivity(db, projectId, user, 'payment', 'payment', id, `${paymentType === 'refund' ? 'Pengembalian' : 'Pembayaran'} Rp ${amount.toLocaleString('id-ID')} untuk ${item.title}`);
      result.id = id;
      result.budgetItemId = budgetItemId;
      break;
    }

    case 'deletePayment': {
      requireWrite('payments');
      const id = str(body.id, 80);
      const p = await db.get('SELECT * FROM payments WHERE id = ? AND project_id = ?', [id, projectId]);
      if (!p) throw new AppError('Pembayaran tidak ditemukan', 404);
      await db.run('DELETE FROM payments WHERE id = ? AND project_id = ?', [id, projectId]);
      await recalculateVendorStatusFromBudget(db, projectId, p.budget_item_id);
      await logActivity(db, projectId, user, 'delete', 'payment', id, `Menghapus catatan pembayaran Rp ${Number(p.amount).toLocaleString('id-ID')}`);
      break;
    }

    // ---- FINANCIAL PLANNING ----
    case 'upsertFundingSource': {
      requireWrite('funding_sources');
      const name = str(body.name, 100);
      if (!name) throw new AppError('Nama sumber dana wajib diisi', 400);
      const sourceType = VALID_SOURCE_TYPES.has(body.sourceType) ? body.sourceType : 'other';
      const id = str(body.id, 80) || uid();
      const existing = await db.get('SELECT id FROM funding_sources WHERE id = ? AND project_id = ?', [id, projectId]);
      if (existing) {
        await db.run(
          `UPDATE funding_sources SET name = ?, source_type = ?, target_amount = ?, initial_balance = ?, monthly_saving_target = ?, notes = ?, updated_at = ?
           WHERE id = ? AND project_id = ?`,
          [name, sourceType, moneyInt(body.targetAmount, 0), moneyInt(body.initialBalance, 0), moneyInt(body.monthlySavingTarget, 0), optStr(body.notes, 500), ts, id, projectId]
        );
      } else {
        await db.run(
          `INSERT INTO funding_sources (id, project_id, name, source_type, target_amount, initial_balance, monthly_saving_target, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, projectId, name, sourceType, moneyInt(body.targetAmount, 0), moneyInt(body.initialBalance, 0), moneyInt(body.monthlySavingTarget, 0), optStr(body.notes, 500), ts, ts]
        );
      }
      await logActivity(db, projectId, user, existing ? 'update' : 'create', 'funding_source', id, `${existing ? 'Memperbarui' : 'Menambahkan'} sumber dana ${name}`);
      result.id = id;
      break;
    }

    case 'deleteFundingSource': {
      requireWrite('funding_sources');
      const id = str(body.id, 80);
      await db.run('DELETE FROM funding_sources WHERE id = ? AND project_id = ?', [id, projectId]);
      await logActivity(db, projectId, user, 'delete', 'funding_source', id, 'Menghapus sumber dana');
      break;
    }

    case 'addSavingsTransaction': {
      requireWrite('savings_transactions');
      const sourceId = str(body.fundingSourceId, 80);
      const src = await db.get('SELECT * FROM funding_sources WHERE id = ? AND project_id = ?', [sourceId, projectId]);
      if (!src) throw new AppError('Sumber dana tidak ditemukan', 404);
      const amount = moneyInt(body.amount, 0);
      if (amount <= 0) throw new AppError('Nominal transaksi harus lebih dari 0', 400);
      const direction = body.direction === 'out' ? 'out' : 'in';
      const id = uid();
      await db.run(
        `INSERT INTO savings_transactions (id, project_id, funding_source_id, amount, direction, transaction_date, title, notes, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, projectId, sourceId, amount, direction, safeDate(body.transactionDate) || todayId(), str(body.title, 120) || (direction === 'in' ? 'Setoran dana' : 'Penarikan dana'), optStr(body.notes, 500), user.id, ts]
      );
      await logActivity(db, projectId, user, 'create', 'savings_transaction', id, `${direction === 'in' ? 'Setoran' : 'Penarikan'} Rp ${amount.toLocaleString('id-ID')} (${src.name})`);
      result.id = id;
      break;
    }

    case 'deleteSavingsTransaction': {
      requireWrite('savings_transactions');
      const id = str(body.id, 80);
      await db.run('DELETE FROM savings_transactions WHERE id = ? AND project_id = ?', [id, projectId]);
      await logActivity(db, projectId, user, 'delete', 'savings_transaction', id, 'Menghapus riwayat tabungan');
      break;
    }

    // ---- GUESTS & MULTI-EVENT INVITATIONS ----
    case 'upsertGuest': {
      requireWrite('guests');
      const name = str(body.name, 140);
      if (!name) throw new AppError('Nama tamu wajib diisi', 400);
      const id = str(body.id, 80) || uid();
      const existing = await db.get('SELECT * FROM guests WHERE id = ? AND project_id = ?', [id, projectId]);
      const defaultPax = body.defaultPax !== undefined ? posInt(body.defaultPax, 1) : Number(existing?.default_pax || 1);
      const guestParams = [
        name,
        body.phone !== undefined ? str(body.phone, 40) : (existing?.phone || ''),
        body.address !== undefined ? optStr(body.address, 300) : (existing?.address || ''),
        body.originCity !== undefined ? str(body.originCity, 80) : (existing?.origin_city || ''),
        body.guestGroup !== undefined ? (str(body.guestGroup, 60) || 'Keluarga') : (existing?.guest_group || 'Keluarga'),
        body.side !== undefined ? (str(body.side, 40) || 'Bersama') : (existing?.side || 'Bersama'),
        body.relationship !== undefined ? str(body.relationship, 100) : (existing?.relationship || ''),
        defaultPax,
        body.isVip !== undefined ? (body.isVip ? 1 : 0) : Number(existing?.is_vip || 0),
        body.notes !== undefined ? optStr(body.notes, 500) : (existing?.notes || ''),
        ts,
      ];
      if (existing) {
        await db.run(
          `UPDATE guests SET name = ?, phone = ?, address = ?, origin_city = ?, guest_group = ?, side = ?,
           relationship = ?, default_pax = ?, is_vip = ?, notes = ?, updated_at = ?
           WHERE id = ? AND project_id = ?`,
          [...guestParams, id, projectId]
        );
      } else {
        await db.run(
          `INSERT INTO guests (id, project_id, name, phone, address, origin_city, guest_group, side, relationship, default_pax, is_vip, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, projectId, ...guestParams, ts]
        );
      }

      if (Array.isArray(body.invitations)) {
        const keepEventIds = [];
        for (const inv of body.invitations) {
          const evId = str(inv?.eventId, 80);
          if (!evId) continue;
          await assertEventInProject(db, projectId, evId);
          keepEventIds.push(evId);
          const paxInvited = posInt(inv.paxInvited, defaultPax);
          const rsvpStatus = str(inv.rsvpStatus, 40) || 'Belum konfirmasi';
          const paxEst = rsvpStatus === 'Hadir'
            ? Math.min(paxInvited, nonNegInt(inv.paxEstimated, paxInvited))
            : 0;
          const invStatus = str(inv.invitationStatus, 40) || 'Belum dikirim';
          const prevInv = await db.get(
            'SELECT id FROM event_invitations WHERE project_id = ? AND guest_id = ? AND event_id = ?',
            [projectId, id, evId]
          );
          if (prevInv) {
            await db.run(
              `UPDATE event_invitations SET pax_invited = ?, invitation_status = ?, rsvp_status = ?, pax_estimated = ?, notes = ?, updated_at = ?
               WHERE id = ?`,
              [paxInvited, invStatus, rsvpStatus, paxEst, optStr(inv.notes, 300), ts, prevInv.id]
            );
          } else {
            await db.run(
              `INSERT INTO event_invitations (id, project_id, guest_id, event_id, pax_invited, invitation_status, rsvp_status, pax_estimated, notes, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [uid(), projectId, id, evId, paxInvited, invStatus, rsvpStatus, paxEst, optStr(inv.notes, 300), ts]
            );
          }
        }
        if (keepEventIds.length > 0) {
          const placeholders = keepEventIds.map(() => '?').join(',');
          await db.run(
            `DELETE FROM event_invitations WHERE project_id = ? AND guest_id = ? AND event_id NOT IN (${placeholders})`,
            [projectId, id, ...keepEventIds]
          );
        } else {
          await db.run('DELETE FROM event_invitations WHERE project_id = ? AND guest_id = ?', [projectId, id]);
        }
      } else if (Array.isArray(body.eventIds)) {
        // Simple agenda selection preserving existing send/RSVP status
        const keepEventIds = [];
        for (const rawEvId of body.eventIds) {
          const evId = str(rawEvId, 80);
          if (!evId) continue;
          await assertEventInProject(db, projectId, evId);
          keepEventIds.push(evId);
          const prevInv = await db.get(
            'SELECT id FROM event_invitations WHERE project_id = ? AND guest_id = ? AND event_id = ?',
            [projectId, id, evId]
          );
          if (!prevInv) {
            await db.run(
              `INSERT INTO event_invitations (id, project_id, guest_id, event_id, pax_invited, invitation_status, rsvp_status, pax_estimated, notes, updated_at)
               VALUES (?, ?, ?, ?, ?, 'Belum dikirim', 'Belum konfirmasi', 0, '', ?)`,
              [uid(), projectId, id, evId, defaultPax, ts]
            );
          }
        }
        if (keepEventIds.length > 0) {
          const placeholders = keepEventIds.map(() => '?').join(',');
          await db.run(
            `DELETE FROM event_invitations WHERE project_id = ? AND guest_id = ? AND event_id NOT IN (${placeholders})`,
            [projectId, id, ...keepEventIds]
          );
        } else {
          await db.run('DELETE FROM event_invitations WHERE project_id = ? AND guest_id = ?', [projectId, id]);
        }
      }

      await logActivity(db, projectId, user, existing ? 'update' : 'create', 'guest', id, `${existing ? 'Memperbarui' : 'Menambahkan'} tamu ${name}`);
      result.id = id;
      break;
    }

    case 'updateInvitation': {
      requireWrite('event_invitations');
      const id = str(body.id, 80);
      const existing = await db.get('SELECT * FROM event_invitations WHERE id = ? AND project_id = ?', [id, projectId]);
      if (!existing) throw new AppError('Undangan acara tidak ditemukan', 404);
      const paxInvited = body.paxInvited !== undefined ? posInt(body.paxInvited, existing.pax_invited) : existing.pax_invited;
      const invitationStatus = body.invitationStatus !== undefined ? str(body.invitationStatus, 40) : existing.invitation_status;
      const rsvpStatus = body.rsvpStatus !== undefined ? str(body.rsvpStatus, 40) : existing.rsvp_status;
      const paxEstimated = rsvpStatus === 'Hadir'
        ? Math.min(paxInvited, nonNegInt(body.paxEstimated !== undefined ? body.paxEstimated : (existing.pax_estimated || paxInvited), paxInvited))
        : 0;
      await db.run(
        `UPDATE event_invitations SET pax_invited = ?, invitation_status = ?, rsvp_status = ?, pax_estimated = ?, notes = ?, updated_at = ?
         WHERE id = ? AND project_id = ?`,
        [paxInvited, invitationStatus, rsvpStatus, paxEstimated, body.notes !== undefined ? optStr(body.notes, 300) : existing.notes, ts, id, projectId]
      );
      result.id = id;
      break;
    }

    case 'deleteGuest': {
      requireWrite('guests');
      const id = str(body.id, 80);
      const g = await db.get('SELECT name FROM guests WHERE id = ? AND project_id = ?', [id, projectId]);
      if (!g) throw new AppError('Tamu tidak ditemukan', 404);
      await db.run('DELETE FROM guests WHERE id = ? AND project_id = ?', [id, projectId]);
      await logActivity(db, projectId, user, 'delete', 'guest', id, `Menghapus tamu ${g.name}`);
      break;
    }

    case 'importGuestsCsv': {
      requireWrite('guests');
      const rows = Array.isArray(body.rows) ? body.rows : [];
      if (rows.length === 0) throw new AppError('Tidak ada data tamu untuk diimpor', 400);
      const events = (await db.query('SELECT id, name FROM events WHERE project_id = ?', [projectId])).rows;
      const eventByName = new Map(events.map((e) => [e.name.trim().toLowerCase(), e.id]));
      const eventById = new Set(events.map((e) => e.id));
      const existingGuests = (await db.query('SELECT id, name, phone FROM guests WHERE project_id = ?', [projectId])).rows;
      const guestByKey = new Map(
        existingGuests.map((g) => [`${g.name.trim().toLowerCase()}|${(g.phone || '').replace(/\D/g, '')}`, g.id])
      );

      let createdGuests = 0;
      let attachedInvitations = 0;
      const defaultEventId = eventById.has(body.defaultEventId) ? body.defaultEventId : null;

      for (const raw of rows.slice(0, 500)) {
        const name = str(raw?.name, 140);
        if (!name) continue;
        const phone = str(raw?.phone, 40);
        const key = `${name.toLowerCase()}|${phone.replace(/\D/g, '')}`;
        let guestId = guestByKey.get(key);
        const defaultPax = posInt(raw?.pax || raw?.defaultPax, 2);

        if (!guestId) {
          guestId = uid();
          await db.run(
            `INSERT INTO guests (id, project_id, name, phone, address, origin_city, guest_group, side, relationship, default_pax, is_vip, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              guestId,
              projectId,
              name,
              phone,
              optStr(raw?.address, 300),
              str(raw?.originCity, 80),
              str(raw?.guestGroup, 60) || 'Keluarga',
              str(raw?.side, 40) || 'Bersama',
              str(raw?.relationship, 100),
              defaultPax,
              raw?.isVip ? 1 : 0,
              optStr(raw?.notes, 300),
              ts,
              ts,
            ]
          );
          guestByKey.set(key, guestId);
          createdGuests += 1;
        }

        // Resolve event names separated by ; or |
        const evNamesRaw = str(raw?.events || '', 300);
        const targetEvents = [];
        if (evNamesRaw) {
          for (const part of evNamesRaw.split(/[;|]/).map((s) => s.trim()).filter(Boolean)) {
            if (eventById.has(part)) targetEvents.push(part);
            else if (eventByName.has(part.toLowerCase())) targetEvents.push(eventByName.get(part.toLowerCase()));
          }
        }
        if (targetEvents.length === 0 && defaultEventId) targetEvents.push(defaultEventId);

        for (const evId of new Set(targetEvents)) {
          const existsInv = await db.get(
            'SELECT id FROM event_invitations WHERE project_id = ? AND guest_id = ? AND event_id = ?',
            [projectId, guestId, evId]
          );
          if (!existsInv) {
            const rsvp = str(raw?.rsvpStatus, 40) || 'Belum konfirmasi';
            const invSt = str(raw?.invitationStatus, 40) || 'Belum dikirim';
            await db.run(
              `INSERT INTO event_invitations (id, project_id, guest_id, event_id, pax_invited, invitation_status, rsvp_status, pax_estimated, notes, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?)`,
              [uid(), projectId, guestId, evId, defaultPax, invSt, rsvp, rsvp === 'Hadir' ? defaultPax : 0, ts]
            );
            attachedInvitations += 1;
          }
        }
      }
      await logActivity(db, projectId, user, 'import', 'guest', '', `Impor CSV: ${createdGuests} tamu baru & ${attachedInvitations} undangan acara`);
      result = { ok: true, createdGuests, attachedInvitations };
      break;
    }

    // ---- VENDORS & QUOTATIONS ----
    case 'upsertVendor': {
      requireWrite('vendors');
      const name = str(body.name, 140);
      if (!name) throw new AppError('Nama vendor wajib diisi', 400);
      const id = str(body.id, 80) || uid();
      const existing = await db.get('SELECT * FROM vendors WHERE id = ? AND project_id = ?', [id, projectId]);

      const hasEventUpdate = Array.isArray(body.eventIds) || body.eventId !== undefined;
      let eventIds = [];
      let primaryEventId = existing?.event_id || null;
      let cityId = existing?.city_id || null;
      if (hasEventUpdate) {
        eventIds = Array.isArray(body.eventIds)
          ? body.eventIds.filter((e) => e && e !== 'all' && e !== 'shared')
          : (nullableId(body.eventId) ? [nullableId(body.eventId)] : []);
        primaryEventId = eventIds[0] || nullableId(body.eventId);
        if (primaryEventId) {
          const ev = await assertEventInProject(db, projectId, primaryEventId);
          cityId = body.cityId !== undefined ? (nullableId(body.cityId) || ev.city_id) : ev.city_id;
        } else if (body.cityId !== undefined) {
          cityId = nullableId(body.cityId);
          if (cityId) await assertCityInProject(db, projectId, cityId);
        }
      } else if (body.cityId !== undefined) {
        cityId = nullableId(body.cityId);
        if (cityId) await assertCityInProject(db, projectId, cityId);
      }

      const hasSimplePrice = body.price !== undefined && body.price !== null && body.price !== '';
      const simplePrice = hasSimplePrice ? moneyInt(body.price, 0) : null;
      const quotedPrice = simplePrice !== null
        ? simplePrice
        : (body.quotedPrice !== undefined ? moneyInt(body.quotedPrice, 0) : Number(existing?.quoted_price || 0));
      const agreedPrice = simplePrice !== null
        ? simplePrice
        : (body.agreedPrice !== undefined ? nullableMoneyInt(body.agreedPrice) : (existing ? existing.agreed_price : null));

      const contactVal = body.contact !== undefined ? str(body.contact, 120) : undefined;
      const vendorData = {
        id,
        project_id: projectId,
        city_id: cityId,
        event_id: primaryEventId,
        category_id: body.categoryId !== undefined ? nullableId(body.categoryId) : (existing?.category_id || null),
        service_type: body.serviceType !== undefined ? (str(body.serviceType, 80) || 'Umum') : (existing?.service_type || 'Umum'),
        name,
        contact_name: body.contactName !== undefined ? str(body.contactName, 100) : (existing?.contact_name || ''),
        phone: contactVal !== undefined ? contactVal : (body.phone !== undefined ? str(body.phone, 50) : (existing?.phone || '')),
        social_media: body.socialMedia !== undefined ? str(body.socialMedia, 120) : (existing?.social_media || ''),
        package_name: body.packageName !== undefined ? str(body.packageName, 140) : (existing?.package_name || ''),
        quoted_price: quotedPrice,
        agreed_price: agreedPrice,
        dp_amount: existing ? existing.dp_amount : moneyInt(body.dpAmount, 0),
        payment_due_date: body.paymentDueDate !== undefined ? safeDate(body.paymentDueDate) : (existing?.payment_due_date || ''),
        contract_url: body.contractUrl !== undefined ? cleanLink(body.contractUrl) : (existing?.contract_url || ''),
        contract_status: body.contractStatus !== undefined ? (str(body.contractStatus, 40) || 'Belum ada') : (existing?.contract_status || 'Belum ada'),
        negotiation_notes: body.negotiationNotes !== undefined ? optStr(body.negotiationNotes, 1000) : (existing?.negotiation_notes || ''),
        rating: body.rating !== undefined ? Math.min(5, nonNegInt(body.rating, 0)) : Number(existing?.rating || 0),
        pros_notes: body.prosNotes !== undefined ? optStr(body.prosNotes, 500) : (existing?.pros_notes || ''),
        cons_notes: body.consNotes !== undefined ? optStr(body.consNotes, 500) : (existing?.cons_notes || ''),
        status: body.status !== undefined ? (str(body.status, 40) || 'Dalam pencarian') : (existing?.status || 'Dalam pencarian'),
      };

      if (existing) {
        await db.run(
          `UPDATE vendors SET city_id = ?, event_id = ?, category_id = ?, service_type = ?, name = ?,
           contact_name = ?, phone = ?, social_media = ?, package_name = ?, quoted_price = ?, agreed_price = ?,
           payment_due_date = ?, contract_url = ?, contract_status = ?, negotiation_notes = ?, rating = ?,
           pros_notes = ?, cons_notes = ?, status = ?, updated_at = ?
           WHERE id = ? AND project_id = ?`,
          [
            vendorData.city_id, vendorData.event_id, vendorData.category_id, vendorData.service_type, vendorData.name,
            vendorData.contact_name, vendorData.phone, vendorData.social_media, vendorData.package_name, vendorData.quoted_price, vendorData.agreed_price,
            vendorData.payment_due_date, vendorData.contract_url, vendorData.contract_status, vendorData.negotiation_notes, vendorData.rating,
            vendorData.pros_notes, vendorData.cons_notes, vendorData.status, ts, id, projectId,
          ]
        );
      } else {
        await db.run(
          `INSERT INTO vendors (id, project_id, city_id, event_id, category_id, service_type, name, contact_name, phone, social_media, package_name, quoted_price, agreed_price, dp_amount, payment_due_date, contract_url, contract_status, negotiation_notes, rating, pros_notes, cons_notes, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id, projectId, vendorData.city_id, vendorData.event_id, vendorData.category_id, vendorData.service_type, vendorData.name,
            vendorData.contact_name, vendorData.phone, vendorData.social_media, vendorData.package_name, vendorData.quoted_price, vendorData.agreed_price,
            vendorData.dp_amount, vendorData.payment_due_date, vendorData.contract_url, vendorData.contract_status, vendorData.negotiation_notes, vendorData.rating,
            vendorData.pros_notes, vendorData.cons_notes, vendorData.status, ts, ts,
          ]
        );
      }

      if (hasEventUpdate) {
        await db.run('DELETE FROM vendor_events WHERE vendor_id = ? AND project_id = ?', [id, projectId]);
        for (const evId of new Set(eventIds)) {
          await assertEventInProject(db, projectId, evId);
          await db.run(
            'INSERT OR IGNORE INTO vendor_events (vendor_id, event_id, project_id) VALUES (?, ?, ?)',
            [id, evId, projectId]
          );
        }
      }

      const budgetItemId = await syncVendorBudgetItem(db, projectId, vendorData, user, {
        forceCreate: Boolean(body.syncBudget),
      });
      await logActivity(db, projectId, user, existing ? 'update' : 'create', 'vendor', id, `${existing ? 'Memperbarui' : 'Menambahkan'} vendor ${name} (${vendorData.status})`);
      result.id = id;
      result.budgetItemId = budgetItemId;
      break;
    }

    case 'deleteVendor': {
      requireWrite('vendors');
      const id = str(body.id, 80);
      const v = await db.get('SELECT * FROM vendors WHERE id = ? AND project_id = ?', [id, projectId]);
      if (!v) throw new AppError('Vendor tidak ditemukan', 404);
      const linkedItem = await db.get('SELECT id FROM budget_items WHERE project_id = ? AND vendor_id = ?', [projectId, id]);
      if (linkedItem) {
        await db.run('DELETE FROM budget_items WHERE id = ? AND project_id = ?', [linkedItem.id, projectId]);
      }
      await db.run('DELETE FROM vendors WHERE id = ? AND project_id = ?', [id, projectId]);
      await logActivity(db, projectId, user, 'delete', 'vendor', id, `Menghapus vendor ${v.name}`);
      break;
    }

    case 'upsertVendorQuotation': {
      requireWrite('vendor_quotations');
      const vendorId = str(body.vendorId, 80);
      const vendor = await db.get('SELECT * FROM vendors WHERE id = ? AND project_id = ?', [vendorId, projectId]);
      if (!vendor) throw new AppError('Vendor tidak ditemukan', 404);
      const packageTitle = str(body.packageTitle, 140);
      if (!packageTitle) throw new AppError('Nama paket penawaran wajib diisi', 400);
      const price = moneyInt(body.price, 0);
      const id = str(body.id, 80) || uid();
      const existing = await db.get('SELECT id FROM vendor_quotations WHERE id = ? AND project_id = ?', [id, projectId]);
      if (existing) {
        await db.run(
          'UPDATE vendor_quotations SET package_title = ?, price = ?, inclusions = ?, notes = ? WHERE id = ? AND project_id = ?',
          [packageTitle, price, optStr(body.inclusions, 800), optStr(body.notes, 500), id, projectId]
        );
      } else {
        await db.run(
          `INSERT INTO vendor_quotations (id, project_id, vendor_id, package_title, price, inclusions, notes, is_selected, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
          [id, projectId, vendorId, packageTitle, price, optStr(body.inclusions, 800), optStr(body.notes, 500), ts]
        );
      }
      result.id = id;
      break;
    }

    case 'selectVendorQuotation': {
      requireWrite('vendors');
      const qId = str(body.id, 80);
      const q = await db.get('SELECT * FROM vendor_quotations WHERE id = ? AND project_id = ?', [qId, projectId]);
      if (!q) throw new AppError('Penawaran tidak ditemukan', 404);
      const vendor = await db.get('SELECT * FROM vendors WHERE id = ? AND project_id = ?', [q.vendor_id, projectId]);
      await db.run('UPDATE vendor_quotations SET is_selected = 0 WHERE vendor_id = ? AND project_id = ?', [q.vendor_id, projectId]);
      await db.run('UPDATE vendor_quotations SET is_selected = 1 WHERE id = ? AND project_id = ?', [qId, projectId]);
      const nextStatus = ['DP dibayarkan', 'Lunas', 'Selesai'].includes(vendor.status) ? vendor.status : 'Terkonfirmasi';
      await db.run(
        `UPDATE vendors SET package_name = ?, agreed_price = ?, status = ?, updated_at = ? WHERE id = ? AND project_id = ?`,
        [q.package_title, q.price, nextStatus, ts, vendor.id, projectId]
      );
      const updatedVendor = await db.get('SELECT * FROM vendors WHERE id = ?', [vendor.id]);
      await syncVendorBudgetItem(db, projectId, updatedVendor, user, { forceCreate: true });
      await logActivity(db, projectId, user, 'confirm', 'vendor', vendor.id, `Memilih paket ${q.package_title} dari ${vendor.name} (Rp ${Number(q.price).toLocaleString('id-ID')})`);
      break;
    }

    case 'deleteVendorQuotation': {
      requireWrite('vendor_quotations');
      await db.run('DELETE FROM vendor_quotations WHERE id = ? AND project_id = ?', [str(body.id, 80), projectId]);
      break;
    }

    // ---- TASKS / CHECKLIST ----
    case 'upsertTask': {
      requireWrite('tasks');
      const title = str(body.title, 200);
      if (!title) throw new AppError('Nama tugas wajib diisi', 400);
      const id = str(body.id, 80) || uid();
      const existing = await db.get('SELECT * FROM tasks WHERE id = ? AND project_id = ?', [id, projectId]);
      let cityId = existing ? existing.city_id : null;
      let eventId = existing ? existing.event_id : null;
      if (body.eventId !== undefined) {
        eventId = nullableId(body.eventId);
        if (eventId) {
          const ev = await assertEventInProject(db, projectId, eventId);
          cityId = ev.city_id;
        } else {
          cityId = body.cityId !== undefined ? nullableId(body.cityId) : null;
        }
      } else if (body.cityId !== undefined) {
        cityId = nullableId(body.cityId);
        if (cityId) await assertCityInProject(db, projectId, cityId);
      }
      const status = body.status !== undefined ? (str(body.status, 40) || 'Belum mulai') : (existing?.status || 'Belum mulai');
      const completedAt = status === 'Selesai' ? (str(body.completedAt, 40) || existing?.completed_at || ts) : '';
      const params = [
        cityId,
        eventId,
        title,
        body.category !== undefined ? (str(body.category, 60) || 'Umum') : (existing?.category || 'Umum'),
        body.timelinePhase !== undefined ? (str(body.timelinePhase, 60) || 'Persiapan Utama') : (existing?.timeline_phase || 'Persiapan Utama'),
        body.priority !== undefined ? (str(body.priority, 30) || 'Sedang') : (existing?.priority || 'Sedang'),
        body.dueDate !== undefined ? safeDate(body.dueDate) : (existing?.due_date || ''),
        body.assigneeRole !== undefined ? (str(body.assigneeRole, 60) || 'Bersama') : (existing?.assignee_role || 'Bersama'),
        body.assigneeName !== undefined ? str(body.assigneeName, 80) : (existing?.assignee_name || ''),
        status,
        completedAt,
        body.notes !== undefined ? optStr(body.notes, 800) : (existing?.notes || ''),
        ts,
      ];
      if (existing) {
        await db.run(
          `UPDATE tasks SET city_id = ?, event_id = ?, title = ?, category = ?, timeline_phase = ?, priority = ?,
           due_date = ?, assignee_role = ?, assignee_name = ?, status = ?, completed_at = ?, notes = ?, updated_at = ?
           WHERE id = ? AND project_id = ?`,
          [...params, id, projectId]
        );
      } else {
        await db.run(
          `INSERT INTO tasks (id, project_id, city_id, event_id, title, category, timeline_phase, priority, due_date, assignee_role, assignee_name, status, completed_at, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, projectId, ...params, ts]
        );
      }
      await logActivity(db, projectId, user, existing ? 'update' : 'create', 'task', id, `${status === 'Selesai' ? 'Menyelesaikan' : (existing ? 'Memperbarui' : 'Menambahkan')} tugas: ${title}`);
      result.id = id;
      break;
    }

    case 'toggleTask': {
      requireWrite('tasks');
      const id = str(body.id, 80);
      const t = await db.get('SELECT * FROM tasks WHERE id = ? AND project_id = ?', [id, projectId]);
      if (!t) throw new AppError('Tugas tidak ditemukan', 404);
      const nextStatus = t.status === 'Selesai' ? 'Belum mulai' : 'Selesai';
      await db.run(
        'UPDATE tasks SET status = ?, completed_at = ?, updated_at = ? WHERE id = ? AND project_id = ?',
        [nextStatus, nextStatus === 'Selesai' ? ts : '', ts, id, projectId]
      );
      await logActivity(db, projectId, user, 'update', 'task', id, `${nextStatus === 'Selesai' ? 'Menyelesaikan' : 'Membuka kembali'} tugas: ${t.title}`);
      break;
    }

    case 'deleteTask': {
      requireWrite('tasks');
      await db.run('DELETE FROM tasks WHERE id = ? AND project_id = ?', [str(body.id, 80), projectId]);
      break;
    }

    case 'seedTaskTemplates': {
      requireWrite('tasks');
      const project = await db.get('SELECT wedding_date FROM wedding_projects WHERE id = ?', [projectId]);
      const phases = Array.isArray(body.phases) && body.phases.length > 0 ? body.phases : null;
      const existingTitles = new Set(
        (await db.query('SELECT title FROM tasks WHERE project_id = ?', [projectId])).rows.map((r) => r.title.toLowerCase())
      );
      const source = body.simple
        ? SIMPLE_CHECKLIST_TEMPLATES.map((t) => ({ ...t, due_date: '' }))
        : buildTaskTemplates(project?.wedding_date || '', phases);
      const toAdd = source.filter((t) => !existingTitles.has(t.title.toLowerCase()));
      if (toAdd.length > 0) {
        await db.batch(
          toAdd.map((t) => ({
            sql: `INSERT INTO tasks (id, project_id, city_id, event_id, title, category, timeline_phase, priority, due_date, assignee_role, assignee_name, status, completed_at, notes, created_at, updated_at)
                  VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, '', 'Belum mulai', '', '', ?, ?)`,
            params: [uid(), projectId, nullableId(body.eventId), t.title, t.category, t.phase, t.priority, t.due_date, t.assignee_role, ts, ts],
          }))
        );
      }
      await logActivity(db, projectId, user, 'seed', 'task', '', `Menambahkan ${toAdd.length} template checklist`);
      result.added = toAdd.length;
      break;
    }

    // ---- TIMELINE ACTIVITIES ----
    case 'upsertActivity': {
      requireWrite('timeline_activities');
      const title = str(body.title, 160);
      const activityDate = safeDate(body.activityDate);
      if (!title || !activityDate) throw new AppError('Judul dan tanggal agenda wajib diisi', 400);
      let cityId = nullableId(body.cityId);
      const eventId = nullableId(body.eventId);
      if (eventId) {
        const ev = await assertEventInProject(db, projectId, eventId);
        cityId = ev.city_id;
      } else if (cityId) {
        await assertCityInProject(db, projectId, cityId);
      }
      const id = str(body.id, 80) || uid();
      const existing = await db.get('SELECT id FROM timeline_activities WHERE id = ? AND project_id = ?', [id, projectId]);
      const params = [
        cityId, eventId, title, str(body.activityType, 60) || 'Meeting Vendor',
        activityDate, str(body.startTime, 10), str(body.endTime, 10),
        str(body.location, 200), str(body.pic, 80), optStr(body.notes, 800),
        str(body.status, 40) || 'Terjadwal', ts,
      ];
      if (existing) {
        await db.run(
          `UPDATE timeline_activities SET city_id = ?, event_id = ?, title = ?, activity_type = ?, activity_date = ?,
           start_time = ?, end_time = ?, location = ?, pic = ?, notes = ?, status = ?, updated_at = ?
           WHERE id = ? AND project_id = ?`,
          [...params, id, projectId]
        );
      } else {
        await db.run(
          `INSERT INTO timeline_activities (id, project_id, city_id, event_id, title, activity_type, activity_date, start_time, end_time, location, pic, notes, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, projectId, ...params, ts]
        );
      }
      await logActivity(db, projectId, user, existing ? 'update' : 'create', 'timeline_activity', id, `${existing ? 'Memperbarui' : 'Menambahkan'} agenda: ${title}`);
      result.id = id;
      break;
    }

    case 'deleteActivity': {
      requireWrite('timeline_activities');
      await db.run('DELETE FROM timeline_activities WHERE id = ? AND project_id = ?', [str(body.id, 80), projectId]);
      break;
    }

    // ---- EVENT RUNDOWNS ----
    case 'upsertRundown': {
      requireWrite('event_rundowns');
      const eventId = str(body.eventId, 80);
      const startTime = str(body.startTime, 10);
      const title = str(body.title, 180);
      if (!eventId || !startTime || !title) throw new AppError('Acara, jam mulai, dan kegiatan wajib diisi', 400);
      await assertEventInProject(db, projectId, eventId);
      const id = str(body.id, 80) || uid();
      const existing = await db.get('SELECT id FROM event_rundowns WHERE id = ? AND project_id = ?', [id, projectId]);
      const params = [
        eventId, startTime, str(body.endTime, 10), posInt(body.durationMinutes, 30),
        title, str(body.segment, 60) || 'Acara Utama', str(body.pic, 80),
        str(body.locationArea, 120), optStr(body.technicalNotes, 800), nonNegInt(body.sortOrder, 0), ts,
      ];
      if (existing) {
        await db.run(
          `UPDATE event_rundowns SET event_id = ?, start_time = ?, end_time = ?, duration_minutes = ?, title = ?,
           segment = ?, pic = ?, location_area = ?, technical_notes = ?, sort_order = ?, updated_at = ?
           WHERE id = ? AND project_id = ?`,
          [...params, id, projectId]
        );
      } else {
        await db.run(
          `INSERT INTO event_rundowns (id, project_id, event_id, start_time, end_time, duration_minutes, title, segment, pic, location_area, technical_notes, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, projectId, ...params, ts]
        );
      }
      result.id = id;
      break;
    }

    case 'deleteRundown': {
      requireWrite('event_rundowns');
      await db.run('DELETE FROM event_rundowns WHERE id = ? AND project_id = ?', [str(body.id, 80), projectId]);
      break;
    }

    // ---- MAHAR & SESERAHAN ----
    case 'upsertDowryItem': {
      requireWrite('dowry_items');
      const title = str(body.title, 160);
      if (!title) throw new AppError('Nama barang wajib diisi', 400);
      const id = str(body.id, 80) || uid();
      const existing = await db.get('SELECT * FROM dowry_items WHERE id = ? AND project_id = ?', [id, projectId]);
      const itemKind = body.itemKind !== undefined
        ? (VALID_DOWRY_KINDS.has(body.itemKind) ? body.itemKind : 'seserahan')
        : (existing?.item_kind || 'seserahan');

      let cityId = existing ? existing.city_id : null;
      let eventId = existing ? existing.event_id : null;
      if (body.eventId !== undefined) {
        eventId = nullableId(body.eventId);
        if (eventId) {
          const ev = await assertEventInProject(db, projectId, eventId);
          cityId = ev.city_id;
        } else {
          cityId = body.cityId !== undefined ? nullableId(body.cityId) : null;
        }
      } else if (body.cityId !== undefined) {
        cityId = nullableId(body.cityId);
        if (cityId) await assertCityInProject(db, projectId, cityId);
      }

      const hasSimplePrice = body.price !== undefined && body.price !== null && body.price !== '';
      const simplePrice = hasSimplePrice ? moneyInt(body.price, 0) : null;
      const estimatedPrice = simplePrice !== null
        ? simplePrice
        : (body.estimatedPrice !== undefined ? moneyInt(body.estimatedPrice, 0) : Number(existing?.estimated_price || 0));
      const actualPrice = simplePrice !== null
        ? simplePrice
        : (body.actualPrice !== undefined ? nullableMoneyInt(body.actualPrice) : (existing ? existing.actual_price : null));

      const data = {
        id,
        city_id: cityId,
        event_id: eventId,
        item_kind: itemKind,
        title,
        quantity: body.quantity !== undefined ? posInt(body.quantity, 1) : Number(existing?.quantity || 1),
        photo_url: body.photoUrl !== undefined ? cleanLink(body.photoUrl) : (existing?.photo_url || ''),
        shop_url: body.shopUrl !== undefined ? cleanLink(body.shopUrl) : (existing?.shop_url || ''),
        estimated_price: estimatedPrice,
        actual_price: actualPrice,
        purchase_status: body.purchaseStatus !== undefined ? (str(body.purchaseStatus, 40) || 'Belum dibeli') : (existing?.purchase_status || 'Belum dibeli'),
        packaging_status: body.packagingStatus !== undefined ? (str(body.packagingStatus, 40) || 'Belum dikemas') : (existing?.packaging_status || 'Belum dikemas'),
        pic: body.pic !== undefined ? str(body.pic, 80) : (existing?.pic || ''),
        sync_budget: body.syncBudget !== undefined ? (body.syncBudget === false ? 0 : 1) : (existing ? Number(existing.sync_budget) : 1),
        notes: body.notes !== undefined ? optStr(body.notes, 800) : (existing?.notes || ''),
      };

      if (existing) {
        await db.run(
          `UPDATE dowry_items SET city_id = ?, event_id = ?, item_kind = ?, title = ?, quantity = ?, photo_url = ?, shop_url = ?,
           estimated_price = ?, actual_price = ?, purchase_status = ?, packaging_status = ?, pic = ?, sync_budget = ?, notes = ?, updated_at = ?
           WHERE id = ? AND project_id = ?`,
          [
            data.city_id, data.event_id, data.item_kind, data.title, data.quantity, data.photo_url, data.shop_url,
            data.estimated_price, data.actual_price, data.purchase_status, data.packaging_status, data.pic, data.sync_budget, data.notes, ts,
            id, projectId,
          ]
        );
      } else {
        await db.run(
          `INSERT INTO dowry_items (id, project_id, city_id, event_id, item_kind, title, quantity, photo_url, shop_url, estimated_price, actual_price, purchase_status, packaging_status, pic, sync_budget, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id, projectId, data.city_id, data.event_id, data.item_kind, data.title, data.quantity, data.photo_url, data.shop_url,
            data.estimated_price, data.actual_price, data.purchase_status, data.packaging_status, data.pic, data.sync_budget, data.notes, ts, ts,
          ]
        );
      }
      const budgetItemId = await syncDowryBudgetItem(db, projectId, data, user);
      if (body.markPaid && budgetItemId && data.purchase_status === 'Sudah dibeli') {
        const existingPayCount = Number((await db.get('SELECT COUNT(*) AS c FROM payments WHERE budget_item_id = ?', [budgetItemId]))?.c || 0);
        const payAmount = data.actual_price !== null ? data.actual_price : data.estimated_price;
        if (existingPayCount === 0 && payAmount > 0) {
          await db.run(
            `INSERT INTO payments (id, project_id, budget_item_id, funding_source_id, amount, payment_type, payment_date, method, reference, proof_url, notes, created_by, created_at)
             VALUES (?, ?, ?, NULL, ?, 'final', ?, 'Tunai / Transfer', 'Otomatis dari Mahar/Seserahan', '', '', ?, ?)`,
            [uid(), projectId, budgetItemId, payAmount, todayId(), user.id, ts]
          );
        }
      }
      await logActivity(db, projectId, user, existing ? 'update' : 'create', 'dowry_item', id, `${existing ? 'Memperbarui' : 'Menambahkan'} ${itemKind}: ${title}`);
      result.id = id;
      result.budgetItemId = budgetItemId;
      break;
    }

    case 'toggleDowryStatus': {
      requireWrite('dowry_items');
      const id = str(body.id, 80);
      const item = await db.get('SELECT * FROM dowry_items WHERE id = ? AND project_id = ?', [id, projectId]);
      if (!item) throw new AppError('Barang tidak ditemukan', 404);
      const nextStatus = item.purchase_status === 'Sudah dibeli' ? 'Belum dibeli' : 'Sudah dibeli';
      await db.run(
        'UPDATE dowry_items SET purchase_status = ?, updated_at = ? WHERE id = ? AND project_id = ?',
        [nextStatus, ts, id, projectId]
      );
      await logActivity(db, projectId, user, 'update', 'dowry_item', id, `${nextStatus === 'Sudah dibeli' ? 'Membeli' : 'Membatalkan status beli'} ${item.title}`);
      result.id = id;
      result.purchaseStatus = nextStatus;
      break;
    }

    case 'deleteDowryItem': {
      requireWrite('dowry_items');
      const id = str(body.id, 80);
      const linked = await db.get('SELECT id FROM budget_items WHERE project_id = ? AND dowry_item_id = ?', [projectId, id]);
      if (linked) {
        const pCount = Number((await db.get('SELECT COUNT(*) AS c FROM payments WHERE budget_item_id = ?', [linked.id]))?.c || 0);
        if (pCount === 0) await db.run('DELETE FROM budget_items WHERE id = ?', [linked.id]);
      }
      await db.run('DELETE FROM dowry_items WHERE id = ? AND project_id = ?', [id, projectId]);
      break;
    }

    // ---- DOCUMENTS ----
    case 'upsertDocument': {
      requireWrite('documents');
      const title = str(body.title, 180);
      if (!title) throw new AppError('Nama dokumen wajib diisi', 400);
      const id = str(body.id, 80) || uid();
      const existing = await db.get('SELECT * FROM documents WHERE id = ? AND project_id = ?', [id, projectId]);
      let cityId = existing ? existing.city_id : null;
      let eventId = existing ? existing.event_id : null;
      if (body.eventId !== undefined) {
        eventId = nullableId(body.eventId);
        if (eventId) {
          const ev = await assertEventInProject(db, projectId, eventId);
          cityId = ev.city_id;
        } else {
          cityId = body.cityId !== undefined ? nullableId(body.cityId) : null;
        }
      }
      const params = [
        cityId,
        eventId,
        body.docCategory !== undefined ? (str(body.docCategory, 60) || 'Administrasi KUA') : (existing?.doc_category || 'Administrasi KUA'),
        body.ownerSide !== undefined ? (str(body.ownerSide, 60) || 'Bersama') : (existing?.owner_side || 'Bersama'),
        title,
        body.dueDate !== undefined ? safeDate(body.dueDate) : (existing?.due_date || ''),
        body.status !== undefined ? (str(body.status, 40) || 'Belum mulai') : (existing?.status || 'Belum mulai'),
        body.fileUrl !== undefined ? cleanLink(body.fileUrl) : (existing?.file_url || ''),
        body.isPrivate !== undefined ? (body.isPrivate ? 1 : 0) : Number(existing?.is_private || 0),
        body.notes !== undefined ? optStr(body.notes, 800) : (existing?.notes || ''),
        ts,
      ];
      if (existing) {
        await db.run(
          `UPDATE documents SET city_id = ?, event_id = ?, doc_category = ?, owner_side = ?, title = ?,
           due_date = ?, status = ?, file_url = ?, is_private = ?, notes = ?, updated_at = ?
           WHERE id = ? AND project_id = ?`,
          [...params, id, projectId]
        );
      } else {
        await db.run(
          `INSERT INTO documents (id, project_id, city_id, event_id, doc_category, owner_side, title, due_date, status, file_url, is_private, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, projectId, ...params, ts]
        );
      }
      await logActivity(db, projectId, user, existing ? 'update' : 'create', 'document', id, `${existing ? 'Memperbarui' : 'Menambahkan'} dokumen: ${title}`);
      result.id = id;
      break;
    }

    case 'deleteDocument': {
      requireWrite('documents');
      await db.run('DELETE FROM documents WHERE id = ? AND project_id = ?', [str(body.id, 80), projectId]);
      break;
    }

    case 'seedDocumentTemplates': {
      requireWrite('documents');
      const existingTitles = new Set(
        (await db.query('SELECT title FROM documents WHERE project_id = ?', [projectId])).rows.map((r) => r.title.toLowerCase())
      );
      const toAdd = DOCUMENT_TEMPLATES.filter((d) => !existingTitles.has(d.title.toLowerCase()));
      if (toAdd.length > 0) {
        await db.batch(
          toAdd.map((d) => ({
            sql: `INSERT INTO documents (id, project_id, city_id, event_id, doc_category, owner_side, title, due_date, status, file_url, is_private, notes, created_at, updated_at)
                  VALUES (?, ?, NULL, NULL, ?, ?, ?, '', 'Belum mulai', '', ?, '', ?, ?)`,
            params: [uid(), projectId, d.doc_category, d.owner_side, d.title, d.is_private, ts, ts],
          }))
        );
      }
      result.added = toAdd.length;
      break;
    }

    // ---- MOODBOARD ----
    case 'upsertMoodboardItem': {
      requireWrite('moodboard_items');
      const title = str(body.title, 140);
      if (!title) throw new AppError('Judul inspirasi wajib diisi', 400);
      let cityId = nullableId(body.cityId);
      const eventId = nullableId(body.eventId);
      if (eventId) {
        const ev = await assertEventInProject(db, projectId, eventId);
        cityId = ev.city_id;
      } else if (cityId) {
        await assertCityInProject(db, projectId, cityId);
      }
      const id = str(body.id, 80) || uid();
      const existing = await db.get('SELECT id FROM moodboard_items WHERE id = ? AND project_id = ?', [id, projectId]);
      const params = [
        cityId, eventId, str(body.category, 60) || 'Dekorasi', title,
        cleanUrlOrData(body.imageUrl), str(body.colorPalette, 200),
        cleanUrlOrData(body.sourceLink, 1000), optStr(body.notes, 800), ts,
      ];
      if (existing) {
        await db.run(
          `UPDATE moodboard_items SET city_id = ?, event_id = ?, category = ?, title = ?, image_url = ?,
           color_palette = ?, source_link = ?, notes = ?, updated_at = ?
           WHERE id = ? AND project_id = ?`,
          [...params, id, projectId]
        );
      } else {
        await db.run(
          `INSERT INTO moodboard_items (id, project_id, city_id, event_id, category, title, image_url, color_palette, source_link, notes, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, projectId, ...params.slice(0, 8), user.id, ts, ts]
        );
      }
      await logActivity(db, projectId, user, existing ? 'update' : 'create', 'moodboard', id, `${existing ? 'Memperbarui' : 'Menambahkan'} moodboard: ${title}`);
      result.id = id;
      break;
    }

    case 'deleteMoodboardItem': {
      requireWrite('moodboard_items');
      await db.run('DELETE FROM moodboard_items WHERE id = ? AND project_id = ?', [str(body.id, 80), projectId]);
      break;
    }

    // ---- NOTIFICATIONS ----
    case 'dismissReminder': {
      const key = str(body.reminderKey, 160);
      if (!key) throw new AppError('Kunci pengingat tidak valid', 400);
      await db.run(
        `INSERT INTO notification_states (id, project_id, user_id, reminder_key, dismissed, updated_at)
         VALUES (?, ?, ?, ?, 1, ?)
         ON CONFLICT(project_id, user_id, reminder_key) DO UPDATE SET dismissed = 1, updated_at = excluded.updated_at`,
        [uid(), projectId, user.id, key, ts]
      );
      break;
    }

    case 'restoreReminders': {
      await db.run('DELETE FROM notification_states WHERE project_id = ? AND user_id = ?', [projectId, user.id]);
      break;
    }

    // ---- COLLABORATION / MEMBERS ----
    case 'createInvite': {
      if (!canManageMembers(role)) throw new AppError('Hanya pemilik proyek yang dapat mengundang anggota', 403);
      const inviteRole = str(body.role, 30);
      if (!INVITE_ROLES.has(inviteRole)) throw new AppError('Peran tidak valid', 400);
      const cityScope = nullableId(body.cityScope) || 'all';
      const eventScope = nullableId(body.eventScope) || 'all';
      const code = randomBytes(12).toString('hex');
      const expires = new Date(Date.now() + 7 * 86400 * 1000).toISOString();
      const id = uid();
      await db.run(
        `INSERT INTO wedding_invites (id, code_hash, code_hint, project_id, invited_email, role, label, city_scope, event_scope, expires_at, used_by, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        [id, sha256(code), `${code.slice(0, 4)}…${code.slice(-4)}`, projectId, str(body.email, 160).toLowerCase(), inviteRole, str(body.label, 80), cityScope, eventScope, expires, user.id, ts]
      );
      await logActivity(db, projectId, user, 'invite', 'member', id, `Membuat tautan undangan untuk peran ${inviteRole}`);
      result = { ok: true, code, expiresAt: expires };
      break;
    }

    case 'revokeMember': {
      if (!canManageMembers(role)) throw new AppError('Hanya pemilik proyek yang dapat mencabut akses', 403);
      const targetUserId = str(body.userId, 80);
      const target = await db.get(
        'SELECT * FROM wedding_members WHERE project_id = ? AND user_id = ?',
        [projectId, targetUserId]
      );
      if (!target) throw new AppError('Anggota tidak ditemukan', 404);
      if (target.role === 'owner') throw new AppError('Akses pemilik proyek tidak dapat dicabut', 400);
      await db.run('DELETE FROM wedding_members WHERE id = ?', [target.id]);
      await logActivity(db, projectId, user, 'revoke', 'member', targetUserId, `Mencabut akses anggota ${target.label || targetUserId}`);
      break;
    }

    case 'deleteInvite': {
      if (!canManageMembers(role)) throw new AppError('Hanya pemilik proyek yang dapat membatalkan undangan', 403);
      await db.run('DELETE FROM wedding_invites WHERE id = ? AND project_id = ?', [str(body.id, 80), projectId]);
      break;
    }

    default:
      throw new AppError(`Aksi "${action}" tidak dikenali`, 400);
  }

  const snapshot = await getProjectSnapshot(db, user, projectId);
  return { ...result, snapshot };
}
