import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { AppError } from './db.js';

export const SESSION_COOKIE_NAME = 'mh_session';
export const SESSION_TTL_DAYS = 14;

export const sha256 = (value) => createHash('sha256').update(String(value)).digest('hex');

export function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const derived = scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  try {
    const parts = String(storedHash || '').split(':');
    if (parts.length !== 2) return false;
    const [salt] = parts;
    const candidate = hashPassword(password, salt);
    const a = Buffer.from(candidate);
    const b = Buffer.from(storedHash);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function parseCookies(cookieHeader = '') {
  const out = {};
  for (const part of String(cookieHeader || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function getSessionTokenFromReq(req) {
  const cookies = parseCookies(req.headers?.cookie || '');
  const token = cookies[SESSION_COOKIE_NAME] || '';
  return /^[a-f0-9]{32,128}$/.test(token) ? token : '';
}

function isSecureRequest(req) {
  return (
    req.headers?.['x-forwarded-proto'] === 'https' ||
    Boolean(process.env.VERCEL) ||
    process.env.NODE_ENV === 'production'
  );
}

export function setSessionCookie(req, res, token) {
  const maxAge = SESSION_TTL_DAYS * 86400;
  const secure = isSecureRequest(req) ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`
  );
}

export function clearSessionCookie(req, res) {
  const secure = isSecureRequest(req) ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`
  );
}

export function verifyOrigin(req) {
  const origin = req.headers?.origin;
  if (!origin) return;
  try {
    const originHost = new URL(origin).host;
    const reqHost = req.headers?.['x-forwarded-host'] || req.headers?.host;
    if (reqHost && originHost !== reqHost) {
      throw new AppError('Asal permintaan tidak diizinkan (CSRF check)', 403);
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('Asal permintaan tidak valid', 403);
  }
}

export async function createSession(db, userId) {
  const token = randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 86400 * 1000);
  await db.run(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    [sha256(token), userId, expires.toISOString(), now.toISOString()]
  );
  return token;
}

export async function getSessionUser(db, token) {
  if (!token) return null;
  const nowIso = new Date().toISOString();
  const row = await db.get(
    `SELECT u.id, u.email, u.name, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
    [sha256(token), nowIso]
  );
  return row || null;
}

export async function deleteSession(db, token) {
  if (!token) return;
  await db.run('DELETE FROM sessions WHERE token_hash = ?', [sha256(token)]);
}

// Role & Scope authorization matrix
const ROLE_READ = {
  owner: 'ALL',
  partner: 'ALL',
  treasurer: new Set(['projects', 'cities', 'events', 'budget_categories', 'budget_items', 'payments', 'funding_sources', 'savings_transactions', 'vendors', 'vendor_events', 'vendor_quotations', 'dowry_items', 'documents', 'activity_logs']),
  family: new Set(['projects', 'cities', 'events', 'guests', 'event_invitations', 'tasks', 'timeline_activities', 'event_rundowns', 'dowry_items', 'moodboard_items', 'documents']),
  wo: new Set(['projects', 'cities', 'events', 'vendors', 'vendor_events', 'guests', 'event_invitations', 'tasks', 'timeline_activities', 'event_rundowns', 'documents', 'moodboard_items']),
  viewer: new Set(['projects', 'cities', 'events', 'tasks', 'timeline_activities', 'event_rundowns', 'moodboard_items']),
};

const ROLE_WRITE = {
  owner: 'ALL',
  partner: new Set(['project', 'cities', 'events', 'budget_categories', 'budget_items', 'payments', 'funding_sources', 'savings_transactions', 'guests', 'event_invitations', 'vendors', 'vendor_quotations', 'tasks', 'timeline_activities', 'event_rundowns', 'dowry_items', 'documents', 'moodboard_items']),
  treasurer: new Set(['budget_categories', 'budget_items', 'payments', 'funding_sources', 'savings_transactions', 'dowry_items']),
  family: new Set(['guests', 'event_invitations', 'tasks', 'timeline_activities', 'dowry_items', 'moodboard_items']),
  wo: new Set(['vendors', 'tasks', 'timeline_activities', 'event_rundowns']),
  viewer: new Set(),
};

export function canReadEntity(role, entity) {
  const perms = ROLE_READ[role];
  if (!perms) return false;
  return perms === 'ALL' || perms.has(entity);
}

export function canWriteEntity(role, entity) {
  const perms = ROLE_WRITE[role];
  if (!perms) return false;
  return perms === 'ALL' || perms.has(entity);
}

export function canManageMembers(role) {
  return role === 'owner';
}

export function canViewPrivateDocs(role) {
  return role === 'owner' || role === 'partner';
}

export function isWithinMemberScope(member, row, eventsById = new Map()) {
  if (!member) return false;
  if (member.role === 'owner' || member.role === 'partner') return true;
  const cityScope = member.city_scope || 'all';
  const eventScope = member.event_scope || 'all';
  if (cityScope === 'all' && eventScope === 'all') return true;

  if (eventScope !== 'all') {
    if (row.event_id === eventScope || row.id === eventScope) return true;
    return false;
  }
  if (cityScope !== 'all') {
    if (row.city_id === cityScope || row.id === cityScope) return true;
    if (row.event_id) {
      const ev = eventsById.get(row.event_id);
      return ev ? ev.city_id === cityScope : false;
    }
    return false;
  }
  return true;
}
