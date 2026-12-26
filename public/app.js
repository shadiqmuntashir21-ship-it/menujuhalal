import { $, $$, api, esc, toast } from './js/utils.js';
import { renderOnboarding } from './js/onboarding.js';
import { renderOverview } from './js/views-overview.js';
import { renderFinance } from './js/views-finance.js';
import { renderGuests } from './js/views-guests.js';
import { renderVendors } from './js/views-vendors.js';
import { renderTasks, renderTimeline } from './js/views-execution.js';
import { renderDowry, renderSettings } from './js/views-creative.js';

const NAV_ITEMS = [
  { id: 'overview', icon: '◈', label: 'Beranda' },
  { id: 'dowry', icon: '♡', label: 'Seserahan' },
  { id: 'guests', icon: '♙', label: 'Undangan' },
  { id: 'finance', icon: '▤', label: 'Anggaran' },
  { id: 'vendors', icon: '▧', label: 'Vendor' },
  { id: 'tasks', icon: '☑', label: 'Checklist' },
  { id: 'timeline', icon: '◷', label: 'Rundown' },
  { id: 'settings', icon: '⚙', label: 'Pengaturan' },
];

const MORE_ITEMS = NAV_ITEMS.filter((n) => ['vendors', 'tasks', 'timeline', 'settings'].includes(n.id));

let state = {
  snap: null,
  dbKind: '',
  projectId: localStorage.getItem('mh_project_id') || '',
  page: 'overview',
  filter: 'all', // 'all' or event.id (agenda-only!)
  authMode: 'login',
  inviteFromUrl: new URLSearchParams(window.location.search).get('invite') || '',
};

if (state.inviteFromUrl) state.authMode = 'register';

function renderAuth(errorMsg = '') {
  const app = $('#app');
  const isReg = state.authMode === 'register';
  app.innerHTML = `
    <div class="auth-screen">
      <aside class="auth-visual">
        <div class="brand">
          <span class="brand-title" style="color:#FFFFFF">Menuju Halal</span>
          <span class="brand-sub" style="color:#EBD2B0">Asisten Persiapan Pernikahan</span>
        </div>
        <div>
          <h1>Ringkas, rapi, tanpa ribet.</h1>
          <p>Catat seserahan, undangan, anggaran, vendor, checklist, dan rundown dalam satu tempat bersama pasangan — cukup isi yang penting, sisanya dihitung otomatis.</p>
          <div class="auth-points" style="margin-top:22px">
            <span>✦ Seserahan: nama, link Shopee, &amp; harga — total otomatis</span>
            <span>✦ Undangan: nama, alamat, &amp; no. HP opsional</span>
            <span>✦ Tampilan per agenda (Akad, Resepsi, dll.) tanpa bingung</span>
          </div>
        </div>
        <small style="opacity:0.75">Tersimpan aman di Cloud Database · Mobile-First</small>
      </aside>
      <main class="auth-form-side">
        <div class="auth-card">
          <div class="brand" style="margin-bottom:16px">
            <span class="brand-title" style="font-size:26px">Menuju Halal</span>
            <span class="brand-sub">Ruang Pasangan</span>
          </div>
          <h2>${isReg ? 'Buat Akun Baru' : 'Masuk'}</h2>
          <p class="card-sub" style="margin-bottom:16px">${isReg ? (state.inviteFromUrl ? 'Anda diundang bergabung ke ruang pernikahan pasangan.' : 'Mulai catat persiapan pernikahan Anda.') : 'Lanjutkan persiapan pernikahan Anda.'}</p>
          ${errorMsg ? `<div class="alert alert-danger" style="margin-bottom:12px">${esc(errorMsg)}</div>` : ''}
          <form id="auth-form" class="form-grid">
            ${isReg ? `<label class="field">Nama<input name="name" required placeholder="Mis. Aisyah / Shadiq" autocomplete="name"></label>` : ''}
            <label class="field">Email<input name="email" type="email" required placeholder="nama@email.com" autocomplete="email"></label>
            <label class="field">Kata Sandi<input name="password" type="password" minlength="8" required placeholder="Minimal 8 karakter" autocomplete="${isReg ? 'new-password' : 'current-password'}"></label>
            ${isReg && state.inviteFromUrl ? `<label class="field">Kode Undangan<input name="inviteCode" value="${esc(state.inviteFromUrl)}"></label>` : (isReg ? `<label class="field">Kode Undangan (opsional)<input name="inviteCode" placeholder="Kosongkan jika buat ruang baru"></label>` : '')}
            <button type="submit" class="btn btn-primary" style="width:100%;margin-top:4px">${isReg ? 'Daftar &amp; Mulai' : 'Masuk'}</button>
          </form>
          <div style="text-align:center;margin-top:14px">
            <button type="button" class="btn btn-ghost btn-sm" id="toggle-auth">
              ${isReg ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar gratis'}
            </button>
          </div>
        </div>
      </main>
    </div>
  `;

  $('#toggle-auth', app).onclick = () => {
    state.authMode = isReg ? 'login' : 'register';
    renderAuth();
  };
  $('#auth-form', app).onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const res = await api({
        action: isReg ? 'register' : 'login',
        name: fd.get('name') || '',
        email: fd.get('email'),
        password: fd.get('password'),
        inviteCode: fd.get('inviteCode') || '',
      });
      state.snap = res.snapshot;
      state.dbKind = res.dbKind || '';
      state.projectId = res.snapshot.project.id;
      localStorage.setItem('mh_project_id', state.projectId);
      if (state.inviteFromUrl) {
        window.history.replaceState({}, '', '/');
        state.inviteFromUrl = '';
      }
      renderApp();
    } catch (err) {
      renderAuth(err.message);
    }
  };
}

async function rawMutate(payload) {
  const res = await api({ ...payload, projectId: state.projectId });
  if (res.snapshot) {
    state.snap = res.snapshot;
    if (res.dbKind) state.dbKind = res.dbKind;
    // Reset agenda filter if selected agenda was deleted
    if (state.filter !== 'all' && !state.snap.events.some((e) => e.id === state.filter)) {
      state.filter = 'all';
    }
  }
  return res;
}

async function mutate(payload, successMsg = 'Tersimpan') {
  const res = await rawMutate(payload);
  renderApp();
  if (successMsg) toast(successMsg);
  return res;
}

function openMobileMenuSheet() {
  const sheet = $('#sheet');
  sheet.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center">
      <h3 style="font-size:23px">Menu Lainnya</h3>
      <button type="button" class="icon-btn" id="sheet-close">✕</button>
    </div>
    <div class="sheet-grid">
      ${MORE_ITEMS.map((n) => `
        <button type="button" class="sheet-tile" data-sheet-nav="${n.id}" style="${state.page === n.id ? 'border-color:var(--sage);background:var(--sage-soft)' : ''}">
          <span>${n.icon}</span>
          <span>${esc(n.label)}</span>
        </button>
      `).join('')}
    </div>
    <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">
      <div><strong style="font-size:13px">${esc(state.snap.user.name)}</strong><small style="display:block;color:var(--muted)">${esc(state.snap.member.role)}</small></div>
      <button type="button" class="btn btn-danger btn-sm" id="sheet-logout">Keluar</button>
    </div>
  `;
  sheet.showModal();
  $('#sheet-close', sheet).onclick = () => sheet.close();
  $$('[data-sheet-nav]', sheet).forEach((b) => {
    b.onclick = () => { sheet.close(); state.page = b.dataset.sheetNav; renderApp(); window.scrollTo(0, 0); };
  });
  $('#sheet-logout', sheet).onclick = async () => {
    sheet.close();
    await api({ action: 'logout' }).catch(() => {});
    state.snap = null;
    localStorage.removeItem('mh_project_id');
    renderAuth();
  };
}

function renderApp() {
  const app = $('#app');
  const snap = state.snap;
  if (!snap) return renderAuth();

  if (!snap.project.onboarded && snap.events.length === 0 && snap.member.role === 'owner') {
    return renderOnboarding(app, snap, async (draft) => {
      await mutate({ action: 'completeOnboarding', ...draft }, 'Ruang pernikahan siap digunakan ✨');
      window.scrollTo(0, 0);
    });
  }

  // Keep filter strictly agenda-only
  if (state.filter !== 'all' && !snap.events.some((e) => e.id === state.filter)) {
    state.filter = 'all';
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === state.page) || NAV_ITEMS[0];
  const coupleTitle = snap.project.bride_name && snap.project.groom_name
    ? `${snap.project.bride_name} & ${snap.project.groom_name}`
    : (snap.project.title || 'Menuju Halal');

  app.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand">
          <span class="brand-title">Menuju Halal</span>
          <span class="brand-sub">Wedding Planner</span>
        </div>
        <p class="sidebar-tagline">${esc(coupleTitle)}</p>
        <nav class="nav-list">
          ${NAV_ITEMS.map((n) => `
            <button class="nav-btn ${state.page === n.id ? 'active' : ''}" data-nav="${n.id}">
              <span class="nav-icon">${n.icon}</span>
              <span>${esc(n.label)}</span>
            </button>
          `).join('')}
        </nav>
        <div class="sidebar-footer">
          <div class="account-chip">
            <div class="account-chip-info">
              <strong>${esc(snap.user.name)}</strong>
              <small>${esc(snap.member.role)}</small>
            </div>
            <button class="btn btn-ghost btn-sm" id="btn-logout">Keluar</button>
          </div>
        </div>
      </aside>

      <div class="main-area">
        <header class="topbar">
          <div class="topbar-row">
            <div>
              <div class="topbar-eyebrow">${esc(coupleTitle)}</div>
              <h1 class="topbar-title">${esc(currentNav.label)}</h1>
            </div>
          </div>
          ${snap.events.length > 0 && state.page !== 'settings' ? `
            <div class="agenda-pills" role="tablist" aria-label="Pilih Agenda">
              <button type="button" class="agenda-pill ${state.filter === 'all' ? 'active' : ''}" data-agenda="all">Semua Agenda</button>
              ${snap.events.map((ev) => `
                <button type="button" class="agenda-pill ${state.filter === ev.id ? 'active' : ''}" data-agenda="${esc(ev.id)}">${esc(ev.name)}</button>
              `).join('')}
            </div>
          ` : ''}
        </header>

        <main id="page-root" class="page-content"></main>
      </div>
    </div>

    <nav class="bottom-nav" aria-label="Navigasi utama">
      <button class="${state.page === 'overview' ? 'active' : ''}" data-nav="overview"><span class="b-icon">◈</span><span>Beranda</span></button>
      <button class="${state.page === 'dowry' ? 'active' : ''}" data-nav="dowry"><span class="b-icon">♡</span><span>Seserahan</span></button>
      <button class="${state.page === 'guests' ? 'active' : ''}" data-nav="guests"><span class="b-icon">♙</span><span>Undangan</span></button>
      <button class="${state.page === 'finance' ? 'active' : ''}" data-nav="finance"><span class="b-icon">▤</span><span>Anggaran</span></button>
      <button id="btn-more-menu" class="${MORE_ITEMS.some((m) => m.id === state.page) ? 'active' : ''}"><span class="b-icon">☰</span><span>Lainnya</span></button>
    </nav>
  `;

  $$('[data-nav]', app).forEach((b) => {
    b.onclick = () => { state.page = b.dataset.nav; renderApp(); window.scrollTo(0, 0); };
  });
  $$('[data-agenda]', app).forEach((b) => {
    b.onclick = () => { state.filter = b.dataset.agenda; renderApp(); };
  });
  $('#btn-more-menu', app).onclick = openMobileMenuSheet;
  $('#btn-logout', app).onclick = async () => {
    await api({ action: 'logout' }).catch(() => {});
    state.snap = null;
    localStorage.removeItem('mh_project_id');
    renderAuth();
  };

  const root = $('#page-root', app);
  const ctx = {
    snap,
    dbKind: state.dbKind,
    filter: state.filter,
    setFilter: (f) => { state.filter = f; renderApp(); },
    navigate: (p) => { state.page = p; renderApp(); window.scrollTo(0, 0); },
    mutate,
    rawMutate,
  };

  if (state.page === 'overview') renderOverview(root, ctx);
  else if (state.page === 'dowry') renderDowry(root, ctx);
  else if (state.page === 'guests') renderGuests(root, ctx);
  else if (state.page === 'finance') renderFinance(root, ctx);
  else if (state.page === 'vendors') renderVendors(root, ctx);
  else if (state.page === 'tasks') renderTasks(root, ctx);
  else if (state.page === 'timeline') renderTimeline(root, ctx);
  else if (state.page === 'settings') renderSettings(root, ctx);
  else renderOverview(root, ctx);
}

async function boot() {
  try {
    const query = state.projectId ? `projectId=${encodeURIComponent(state.projectId)}` : '';
    const res = await api(null, query);
    state.snap = res.snapshot;
    state.dbKind = res.dbKind || '';
    state.projectId = res.snapshot.project.id;
    renderApp();
  } catch (err) {
    if (err.status === 503) renderAuth(err.message);
    else if (err.status === 403 && state.projectId) {
      localStorage.removeItem('mh_project_id');
      state.projectId = '';
      boot();
    } else renderAuth();
  }
}

boot();
