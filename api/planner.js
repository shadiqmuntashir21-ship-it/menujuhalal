import { AppError, DbNotConfiguredError, withDb } from '../lib/db.js';
import {
  clearSessionCookie,
  getSessionTokenFromReq,
  getSessionUser,
  setSessionCookie,
  verifyOrigin,
} from '../lib/auth.js';
import {
  acceptInviteExistingUser,
  getProjectSnapshot,
  loginUser,
  logoutUser,
  performProjectAction,
  registerUser,
} from '../lib/service.js';

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    return req.body ? JSON.parse(req.body) : {};
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (typeof res.json === 'function') {
    return res.json(data);
  }
  res.end(JSON.stringify(data));
}

export default async function handler(req, res) {
  try {
    if (req.method === 'POST') {
      verifyOrigin(req);
    }

    const urlObj = new URL(req.url || '/api/planner', `http://${req.headers?.host || 'localhost'}`);
    const body = req.method === 'POST' ? await readJsonBody(req) : {};
    const token = getSessionTokenFromReq(req);

    const response = await withDb(async (db) => {
      const sessionUser = await getSessionUser(db, token);

      if (req.method === 'GET') {
        if (!sessionUser) {
          return { status: 401, payload: { error: 'Silakan masuk terlebih dahulu' } };
        }
        const projectId = urlObj.searchParams.get('projectId') || '';
        const snapshot = await getProjectSnapshot(db, sessionUser, projectId);
        return { status: 200, payload: { ok: true, dbKind: db.kind, snapshot } };
      }

      if (req.method !== 'POST') {
        return { status: 405, payload: { error: 'Metode HTTP tidak didukung' } };
      }

      const action = String(body.action || '');

      if (action === 'register') {
        const reg = await registerUser(db, body);
        setSessionCookie(req, res, reg.token);
        const snapshot = await getProjectSnapshot(db, reg.user, reg.projectId);
        return { status: 200, payload: { ok: true, dbKind: db.kind, snapshot } };
      }

      if (action === 'login') {
        const login = await loginUser(db, body);
        setSessionCookie(req, res, login.token);
        const snapshot = await getProjectSnapshot(db, login.user, login.projectId);
        return { status: 200, payload: { ok: true, dbKind: db.kind, snapshot } };
      }

      if (!sessionUser) {
        return { status: 401, payload: { error: 'Sesi berakhir. Silakan masuk kembali.' } };
      }

      if (action === 'logout') {
        await logoutUser(db, token);
        clearSessionCookie(req, res);
        return { status: 200, payload: { ok: true } };
      }

      if (action === 'acceptInvite') {
        const accepted = await acceptInviteExistingUser(db, sessionUser, body.inviteCode || body.code);
        const snapshot = await getProjectSnapshot(db, sessionUser, accepted.projectId);
        return { status: 200, payload: { ok: true, dbKind: db.kind, snapshot } };
      }

      const outcome = await performProjectAction(db, sessionUser, body);
      return { status: 200, payload: { ...outcome, dbKind: db.kind } };
    });

    return sendJson(res, response.status, response.payload);
  } catch (err) {
    if (err instanceof DbNotConfiguredError) {
      return sendJson(res, 503, { error: err.message });
    }
    if (err instanceof AppError) {
      return sendJson(res, err.status, { error: err.message });
    }
    if (err instanceof SyntaxError) {
      return sendJson(res, 400, { error: 'Format JSON tidak valid' });
    }
    console.error('[api/planner error]', err?.message || err);
    return sendJson(res, 500, { error: 'Terjadi kesalahan pada server. Silakan coba kembali.' });
  }
}
